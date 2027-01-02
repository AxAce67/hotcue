from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.background import BackgroundTask
from starlette.responses import Response, StreamingResponse

from errors import ResolverError
from lookups import lookups
from models import HealthResponse, PlaylistTracksResponse, ResolvePlaylistRequest, ResolveRequest, SearchRequest, TracksResponse
from streams import get_playback_source
from updater import start_updater
from youtube import get_stream_command, resolve_playlist, resolve_track, search_tracks


def configure_logging() -> None:
    level_name = os.getenv("RESOLVER_LOG_LEVEL", "info").upper()
    level = getattr(logging, level_name, logging.INFO)
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # It would write the full audio addresses to the log.
    logging.getLogger("httpx").setLevel(logging.WARNING)


configure_logging()

# Two short tries to connect fit into the ten seconds after which the player gives up on a silent track.
UPSTREAM_TIMEOUT = httpx.Timeout(10, connect=3)
CONNECT_RETRIES = 1


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.to_thread(start_updater)
    # Also starts the first lookup process, so that the first track does not have to wait for it.
    version = await asyncio.to_thread(lookups.get_version)
    logging.getLogger("resolver").info("Using yt-dlp %s", version)
    yield


app = FastAPI(title="HotCue Resolver Service", version="0.1.0", lifespan=lifespan)


@app.exception_handler(ResolverError)
async def handle_resolver_error(_request: Request, error: ResolverError) -> JSONResponse:
    return JSONResponse(status_code=error.status_code, content=error.to_payload())


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok")


# yt-dlp blocks, so these are plain functions that FastAPI runs in worker threads.
@app.post("/v1/search", response_model=TracksResponse)
def search(payload: SearchRequest) -> TracksResponse:
    return TracksResponse(tracks=search_tracks(payload.query, payload.limit))


@app.post("/v1/resolve", response_model=TracksResponse)
def resolve(payload: ResolveRequest) -> TracksResponse:
    return TracksResponse(tracks=resolve_track(str(payload.url)))


@app.post("/v1/resolve-playlist", response_model=PlaylistTracksResponse)
def resolve_playlist_endpoint(payload: ResolvePlaylistRequest) -> PlaylistTracksResponse:
    tracks, total_count, next_offset = resolve_playlist(str(payload.url), offset=payload.offset, limit=payload.limit)
    return PlaylistTracksResponse(tracks=tracks, totalCount=total_count, nextOffset=next_offset)


@app.api_route("/v1/stream/{token}", methods=["GET", "HEAD"])
async def stream_media(token: str, request: Request) -> Response:
    source = get_playback_source(token)
    if source is None:
        return JSONResponse(status_code=404, content={"error": {"code": "STREAM_NOT_FOUND", "message": "Stream not found"}})

    direct_response = await try_open_upstream_stream(source, request)
    if direct_response is not None:
        return direct_response

    return await stream_via_yt_dlp(source.source_url, request)


async def try_open_upstream_stream(source, request: Request) -> Response | None:
    """Passes the audio on as it is. This starts fast and lets the player seek, unlike a yt-dlp process."""
    if not source.upstream_url:
        return None

    headers = dict(source.headers)
    requested_range = request.headers.get("range")
    # YouTube answers several times faster when a range is given, even if it is the whole file.
    headers["Range"] = requested_range or "bytes=0-"

    client = httpx.AsyncClient(
        follow_redirects=True,
        timeout=UPSTREAM_TIMEOUT,
        transport=httpx.AsyncHTTPTransport(retries=CONNECT_RETRIES),
    )
    upstream = await open_upstream(client, request.method, source.upstream_url, headers)
    if upstream is None:
        await client.aclose()
        return None

    response_headers = {
        header: value
        for header, value in upstream.headers.items()
        if header.lower()
        in {"accept-ranges", "cache-control", "content-length", "content-range", "content-type", "etag", "last-modified"}
    }
    status_code = upstream.status_code
    if status_code == 206 and not requested_range:
        status_code = 200
        response_headers.pop("content-range", None)

    if request.method == "HEAD":
        await upstream.aclose()
        await client.aclose()
        return Response(status_code=status_code, headers=response_headers)

    # YouTube sends slowly, so waiting for full chunks would delay the start.
    byte_iterator = upstream.aiter_raw()
    try:
        first_chunk = await asyncio.wait_for(anext(byte_iterator), timeout=5)
    except StopAsyncIteration:
        await upstream.aclose()
        await client.aclose()
        return Response(status_code=status_code, headers=response_headers)
    except Exception:
        await upstream.aclose()
        await client.aclose()
        return None

    return StreamingResponse(
        chain_stream_chunks(first_chunk, byte_iterator),
        status_code=status_code,
        headers=response_headers,
        background=BackgroundTask(close_upstream_stream, upstream, client),
    )


async def open_upstream(client: httpx.AsyncClient, method: str, url: str, headers: dict[str, str]) -> httpx.Response | None:
    log = logging.getLogger("resolver.stream")
    try:
        response = await client.send(client.build_request(method, url, headers=headers), stream=True)
    except httpx.HTTPError as error:
        log.warning("Direct stream failed: %s", type(error).__name__)
        return None
    if response.status_code < 400:
        return response
    log.warning("Direct stream was refused with %s", response.status_code)
    await response.aclose()
    return None


async def stream_via_yt_dlp(source_url: str, request: Request) -> Response:
    if request.method == "HEAD":
        return Response(status_code=200, headers={"content-type": "application/octet-stream"})

    process = await asyncio.create_subprocess_exec(
        *get_stream_command(source_url),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    if process.stdout is None or process.stderr is None:
        raise ResolverError("UPSTREAM_FAILED", "yt-dlp stream could not be opened", 502)

    try:
        first_chunk = await asyncio.wait_for(process.stdout.read(65536), timeout=10)
    except TimeoutError as error:
        await close_process_stream(process)
        raise ResolverError("UPSTREAM_FAILED", "yt-dlp stream startup timed out", 504) from error

    if not first_chunk:
        stderr_output = b""
        try:
            stderr_output = await asyncio.wait_for(process.stderr.read(), timeout=1)
        except TimeoutError:
            stderr_output = b""
        await close_process_stream(process)
        logging.getLogger("resolver.stream").warning(
            "yt-dlp stream produced no output for %s: %s",
            source_url,
            stderr_output.decode("utf-8", errors="ignore").strip(),
        )
        raise ResolverError("UPSTREAM_FAILED", "yt-dlp stream produced no output", 502)

    return StreamingResponse(
        stream_process_stdout(first_chunk, process),
        status_code=200,
        media_type="application/octet-stream",
    )


async def close_upstream_stream(response: httpx.Response, client: httpx.AsyncClient) -> None:
    await response.aclose()
    await client.aclose()


async def chain_stream_chunks(first_chunk: bytes, iterator):
    if first_chunk:
        yield first_chunk

    async for chunk in iterator:
        yield chunk


async def stream_process_stdout(first_chunk: bytes, process: asyncio.subprocess.Process):
    try:
        chunk = first_chunk
        while chunk:
            yield chunk
            chunk = await process.stdout.read(65536)
    finally:
        # Also reached when the listener goes away in the middle of a track.
        await close_process_stream(process)


async def close_process_stream(process: asyncio.subprocess.Process) -> None:
    if process.returncode is None and not process.stdout.at_eof():
        process.kill()

    # Reads what is left in the pipes, because waiting alone can hang while they are full.
    _, stderr_output = await process.communicate()
    if process.returncode > 0:
        logging.getLogger("resolver.stream").warning(
            "yt-dlp stream process exited with code %s: %s",
            process.returncode,
            stderr_output.decode("utf-8", errors="ignore").strip(),
        )
