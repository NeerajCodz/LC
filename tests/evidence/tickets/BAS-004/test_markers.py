import unittest
from inventory import marker


class MarkerTests(unittest.TestCase):
    def test_standalone_markers(self):
        for line in (b"CC0", b"(CC0-1.0)", b"CC BY 4.0", b"cc-by-sa"):
            with self.subTest(line=line):
                self.assertIsNotNone(marker.search(line))

    def test_nonmarkers(self):
        for line in (b"XCC0", b"CC0XYZ", b"myCC-BY", b"cc-byline", b"plain text"):
            with self.subTest(line=line):
                self.assertIsNone(marker.search(line))


if __name__ == "__main__":
    unittest.main()
