"""Run with: python3 watcher/test_watcher.py"""
import os
import tempfile
import unittest

import watcher


class SubfolderTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.addCleanup(setattr, watcher, "only_subfolder", None)
        self.match = os.path.join(tmp.name, "M1")
        self.add("ball_0001", "rpi")
        self.add("ball_0002", "rpi")
        self.add("ball_0002", "mp4")
        self.add("ball_0002", "mkv", ".mkv")
        os.makedirs(os.path.join(self.match, "ball_0003"))

    def add(self, ball, sub, ext=".mp4"):
        folder = os.path.join(self.match, ball, sub)
        os.makedirs(folder)
        open(os.path.join(folder, f"M1_cam1_20261228{ext}"), "w").close()

    def scan(self, sub, root=None):
        watcher.only_subfolder = sub
        return {b["ball_folder"]: b["video_id"]["camera1"] for b in watcher.scan_watch_directory(root or self.match)}

    def test_only_the_chosen_folder_is_reported(self):
        self.assertEqual(self.scan("mp4"), {"ball_0002": "M1/ball_0002/mp4/cam1.mp4"})
        self.assertEqual(self.scan("rpi"), {
            "ball_0001": "M1/ball_0001/rpi/cam1.mp4", "ball_0002": "M1/ball_0002/rpi/cam1.mp4"})

    def test_parent_folder_gives_the_same_paths(self):
        parent = os.path.dirname(self.match)
        for sub in ("mp4", "rpi"):
            self.assertEqual(self.scan(sub, parent), self.scan(sub))

    def test_auto_detect_still_prefers_mp4(self):
        self.assertEqual(self.scan(None)["ball_0002"], "M1/ball_0002/mp4/cam1.mp4")


if __name__ == "__main__":
    unittest.main()
