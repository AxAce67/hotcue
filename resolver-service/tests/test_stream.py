import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from fastapi.testclient import TestClient

from app import app
from streams import register_playback_source

AUDIO = bytes(range(256)) * 400


class AudioHandler(BaseHTTPRequestHandler):
    """Answers like YouTube: 206 whenever a range was asked for."""

    def do_GET(self) -> None:
        start = int(self.headers.get("Range", "bytes=0-").removeprefix("bytes=").split("-")[0])
        body = AUDIO[start:]
        self.send_response(206 if "Range" in self.headers else 200)
        self.send_header("Content-Range", f"bytes {start}-{len(AUDIO) - 1}/{len(AUDIO)}")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args) -> None:
        pass


class StreamTest(unittest.TestCase):
    def test_passes_the_audio_on_and_supports_seeking(self) -> None:
        server = HTTPServer(("127.0.0.1", 0), AudioHandler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = register_playback_source("https://www.youtube.com/watch?v=x", f"http://127.0.0.1:{server.server_port}/a")
        path = url[url.index("/v1/") :]

        client = TestClient(app)
        whole = client.get(path)
        self.assertEqual((whole.status_code, whole.content), (200, AUDIO))
        self.assertEqual(whole.headers["accept-ranges"], "bytes")
        self.assertNotIn("content-range", whole.headers)
        part = client.get(path, headers={"Range": "bytes=1000-"})
        self.assertEqual((part.status_code, part.content), (206, AUDIO[1000:]))


if __name__ == "__main__":
    unittest.main()
