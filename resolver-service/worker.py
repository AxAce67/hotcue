"""Runs in the lookup processes. yt-dlp is imported there only, so that a new version needs no restart."""

from __future__ import annotations

from typing import Any


def extract_info(identifier: str, arguments: list[str]) -> tuple[dict[str, Any], str | None]:
    """Returns the result and an error message, because the errors of yt-dlp cannot cross processes."""
    import yt_dlp
    from yt_dlp.utils import YoutubeDLError

    # The command line options would hide errors by default.
    options = {**yt_dlp.parse_options(arguments).ydl_opts, "quiet": True, "ignoreerrors": False}
    try:
        with yt_dlp.YoutubeDL(options) as downloader:
            return downloader.sanitize_info(downloader.extract_info(identifier, download=False)) or {}, None
    except YoutubeDLError as error:
        return {}, str(error)


def get_version() -> str:
    from yt_dlp.version import __version__

    return __version__
