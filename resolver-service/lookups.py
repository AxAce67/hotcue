from __future__ import annotations

import multiprocessing
import threading
from concurrent.futures import Future, ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from typing import Any

import worker
from errors import ResolverError

MAX_WORKERS = 3


class LookupPool:
    """Keeps yt-dlp running, because starting it anew takes more than a second each time."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pool = self._create()

    def extract(self, identifier: str, arguments: list[str], timeout: float) -> tuple[dict[str, Any], str | None]:
        return self._run(timeout, worker.extract_info, identifier, arguments)

    def get_version(self) -> str:
        return self._run(30, worker.get_version)

    def replace(self) -> None:
        """New lookups get fresh processes. Those that are running finish in the old ones."""
        with self._lock:
            old, self._pool = self._pool, self._create()
        old.shutdown(wait=False)

    def _run(self, timeout: float, function, *arguments):
        with self._lock:
            pool = self._pool
            future: Future = self._submit(pool, function, *arguments)
        try:
            return future.result(timeout=timeout)
        except BrokenProcessPool as error:
            with self._lock:
                if self._pool is pool:
                    self._pool = self._create()
            raise ResolverError("UPSTREAM_FAILED", "yt-dlp stopped unexpectedly", 502) from error

    def _submit(self, pool: ProcessPoolExecutor, function, *arguments) -> Future:
        try:
            return pool.submit(function, *arguments)
        except BrokenProcessPool:
            self._pool = self._create()
            return self._pool.submit(function, *arguments)

    @staticmethod
    def _create() -> ProcessPoolExecutor:
        return ProcessPoolExecutor(MAX_WORKERS, mp_context=multiprocessing.get_context("spawn"))


lookups = LookupPool()
