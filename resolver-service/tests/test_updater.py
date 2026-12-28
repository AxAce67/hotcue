import unittest
from datetime import UTC, datetime

from errors import ResolverError
from lookups import LookupPool
from updater import find_latest, parse_version

NOW = datetime(2026, 12, 28, tzinfo=UTC)


def release(day: int, yanked: bool = False) -> list[dict]:
    return [{"yanked": yanked, "upload_time_iso_8601": f"2026-12-{day:02}T00:00:00.000000Z"}]


class FindLatestTest(unittest.TestCase):
    def test_skips_fresh_yanked_and_unusual_releases(self) -> None:
        releases = {
            "2026.9.30": release(1),
            "2026.12.12": release(12),
            "2026.12.20": release(20, yanked=True),
            "2026.12.21.dev0": release(21),
            "2026.12.22": [],
            "2026.12.28": release(28),
        }
        self.assertEqual(find_latest(releases, NOW), "2026.12.12")
        self.assertIsNone(find_latest({}, NOW))

    def test_compares_numbers_and_not_text(self) -> None:
        self.assertGreater(parse_version("2026.12.12"), parse_version("2026.9.30"))
        self.assertEqual(parse_version("2026.03.08"), parse_version("2026.3.8"))


class LookupPoolTest(unittest.TestCase):
    def test_answers_after_a_replacement_and_after_a_crash(self) -> None:
        pool = LookupPool()
        self.assertRegex(pool.get_version(), r"^\d{4}\.")
        pool.replace()
        self.assertRegex(pool.get_version(), r"^\d{4}\.")
        for process in list(pool._pool._processes.values()):
            process.kill()
            process.join()
        try:
            pool.get_version()
        except ResolverError:
            pass
        self.assertRegex(pool.get_version(), r"^\d{4}\.")
        pool.replace()

    def test_reports_errors_as_text(self) -> None:
        pool = LookupPool()
        result, error = pool.extract("not-a-site://x", ["--no-warnings"], 30)
        self.assertEqual(result, {})
        self.assertTrue(error)
        pool.replace()


if __name__ == "__main__":
    unittest.main()
