"""Keeps yt-dlp up to date, because it stops working whenever YouTube changes something."""

from __future__ import annotations

import logging
import os
import re
import shutil
import subprocess
import sys
import threading
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

from lookups import lookups

logger = logging.getLogger("resolver.updater")

RELEASES_URL = "https://pypi.org/pypi/yt-dlp/json"
FIRST_CHECK_SECONDS = 60
CHECK_INTERVAL_SECONDS = 12 * 3600
# Gives others the time to notice a broken or malicious release.
MINIMUM_AGE = timedelta(days=1)


class Updater:
    """Installs into a folder that Python searches before its own packages: <folder>/current."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.current = folder / "current"

    def start(self) -> None:
        threading.Thread(target=self._run, name="yt-dlp-updater", daemon=True).start()

    def _run(self) -> None:
        delay = FIRST_CHECK_SECONDS
        while True:
            threading.Event().wait(delay)
            delay = CHECK_INTERVAL_SECONDS
            try:
                self.update()
            except Exception as error:  # The old version keeps working.
                logger.warning("Could not update yt-dlp: %s", error)

    def drop_outdated(self) -> None:
        """A newly built image can bring a newer version than the one installed here."""
        if self.current.exists() and parse_version(read_version(None)) >= parse_version(read_version(self.current)):
            self.current.unlink()

    def update(self) -> bool:
        response = httpx.get(RELEASES_URL, timeout=20)
        response.raise_for_status()
        latest = find_latest(response.json()["releases"], datetime.now(UTC))
        installed = lookups.get_version()
        if latest is None or parse_version(latest) <= parse_version(installed):
            logger.info("yt-dlp %s is up to date", installed)
            return False

        self.install(latest)
        lookups.replace()
        logger.info("Updated yt-dlp from %s to %s", installed, lookups.get_version())
        return True

    def install(self, version: str) -> None:
        target = self.folder / version
        shutil.rmtree(target, ignore_errors=True)
        subprocess.run(
            [
                *(sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "--no-cache-dir", "--no-deps"),
                *("--only-binary", ":all:", "--target", str(target), f"yt-dlp=={version}"),
            ],
            check=True,
            timeout=300,
        )
        if parse_version(read_version(target)) != parse_version(version):
            raise RuntimeError(f"yt-dlp {version} does not start")

        previous = self.current.resolve()
        link = self.folder / "next"
        link.unlink(missing_ok=True)
        link.symlink_to(target.name)
        link.replace(self.current)
        for old in self.folder.iterdir():
            # Lookups that are still running may need the previous one.
            if not old.is_symlink() and old not in {target, previous}:
                shutil.rmtree(old, ignore_errors=True)


def find_latest(releases: dict[str, list[dict]], now: datetime) -> str | None:
    usable = [
        version
        for version, files in releases.items()
        if re.fullmatch(r"\d+(\.\d+)+", version)
        and files
        and not any(file["yanked"] for file in files)
        and now - datetime.fromisoformat(files[0]["upload_time_iso_8601"]) >= MINIMUM_AGE
    ]
    return max(usable, key=parse_version, default=None)


def parse_version(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.strip().split("."))


def read_version(folder: Path | None) -> str:
    """Starts yt-dlp from the folder, or the one of the image, to see that it works."""
    code = "import yt_dlp; yt_dlp.YoutubeDL({'quiet': True}).close(); print(yt_dlp.version.__version__)"
    environment = {**os.environ, "PYTHONPATH": str(folder or "")}
    completed = subprocess.run(
        [sys.executable, "-c", code], env=environment, capture_output=True, text=True, timeout=60, check=True
    )
    return completed.stdout.strip()


def start_updater() -> None:
    folder = os.getenv("YTDLP_UPDATE_DIR")
    if folder:
        updater = Updater(Path(folder))
        updater.drop_outdated()
        updater.start()
