import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import tool_usage as tu  # noqa: E402


class ResultSize(unittest.TestCase):
    def test_text_string(self):
        self.assertEqual(tu.result_size("abcd"), (4, 0))

    def test_picture_counts_once_not_by_base64(self):
        body = [{"type": "image", "source": {"type": "base64", "data": "x" * 1_000_000}}]
        self.assertEqual(tu.result_size(body), (0, 1))

    def test_mixed_blocks(self):
        body = [{"type": "text", "text": "hello"}, {"type": "image", "source": {}}]
        self.assertEqual(tu.result_size(body), (5, 1))


class LargeFilesInReport(unittest.TestCase):
    def test_markdown_lists_large_files(self):
        rep = {"date": "d", "days": 1, "local": {},
               "totals": {"files": 1, "assistant_messages": 1, "output_tokens": 1, "input_tokens": 0,
                          "cache_write_tokens": 0, "cache_read_tokens": 0},
               "categories": {"read: large file": {"calls": 2, "out_tokens": 0, "result_chars": 80000}},
               "large_files": [{"path": "src/big.js", "reads": 2, "tokens": 20000}]}
        md = tu.markdown(rep)
        self.assertIn("## Large files read whole", md)
        self.assertIn("| src/big.js | 2 | 20,000 |", md)


if __name__ == "__main__":
    unittest.main()
