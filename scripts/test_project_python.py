"""Offline resolver checks, including Finder's restricted macOS PATH."""

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


HELPER = Path(__file__).resolve().with_name("project_python.sh")
FINDER_PATH = "/usr/bin:/bin"


@unittest.skipUnless(Path("/bin/zsh").is_file(), "macOS zsh resolver")
class ResolverTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="pallipalli-python-")
        self.project = Path(self.temp.name).resolve()
        scripts = self.project / "scripts"
        scripts.mkdir()
        self.helper = scripts / "project_python.sh"
        shutil.copyfile(HELPER, self.helper)

    def tearDown(self):
        self.temp.cleanup()

    def run_helper(self, *args):
        # A tiny environment also ensures the test cannot print an inherited key.
        return subprocess.run(
            ["/bin/zsh", str(self.helper), *args], cwd=self.project,
            env={"PATH": FINDER_PATH, "HOME": str(self.project)},
            text=True, capture_output=True, timeout=10,
        )

    def resolved(self):
        result = self.run_helper(
            "-c", "import json,sys; print(json.dumps({'version':list(sys.version_info[:2]),'executable':sys.executable}))",
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        value = json.loads(result.stdout)
        self.assertGreaterEqual(tuple(value["version"]), (3, 11))
        return value

    def test_minimal_finder_path_finds_compatible_absolute_installation(self):
        value = self.resolved()
        self.assertTrue(Path(value["executable"]).is_absolute())
        self.assertNotIn(str(self.project / ".venv"), value["executable"])

    def test_project_venv_has_priority(self):
        if sys.version_info < (3, 11):
            self.skipTest("test interpreter must be compatible")
        binary = self.project / ".venv" / "bin" / "python"
        binary.parent.mkdir(parents=True)
        binary.symlink_to(sys.executable)
        self.assertEqual(Path(self.resolved()["executable"]), binary)

    def test_old_project_venv_is_skipped(self):
        old_python = Path("/usr/bin/python3")
        if not old_python.is_file():
            self.skipTest("macOS system Python is absent")
        check = subprocess.run([str(old_python), "-c", "import sys; raise SystemExit(sys.version_info >= (3,11))"], capture_output=True, timeout=10)
        if check.returncode != 0:
            self.skipTest("system Python is already compatible")
        binary = self.project / ".venv" / "bin" / "python"
        binary.parent.mkdir(parents=True)
        binary.symlink_to(old_python)
        self.assertNotEqual(Path(self.resolved()["executable"]), binary)

    def test_missing_arguments_returns_usage_without_interactive_python(self):
        result = self.run_helper()
        self.assertEqual(result.returncode, 2)
        self.assertIn("Usage:", result.stdout)


if __name__ == "__main__":
    unittest.main()
