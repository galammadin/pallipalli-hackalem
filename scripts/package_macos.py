"""Export a portable Mac project without Git metadata, keys or runtime state."""
from pathlib import Path
import importlib.util
import json
import zipfile

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = ROOT / "dist" / "PalliPalli-Mac.zip"
EXCLUDED_PARTS = {".git", ".venv", "__pycache__", "node_modules", ".local", "runs", "dist", ".llm-cache"}


def allowed(path):
    relative = path.relative_to(ROOT)
    if any(part in EXCLUDED_PARTS for part in relative.parts):
        return False
    if path.is_symlink() or path.name == ".DS_Store" or path.suffix in (".pyc", ".pyo"):
        return False
    if path.name.startswith(".env") and path.name != ".env.example":
        return False
    return True


def package():
    spec = importlib.util.spec_from_file_location("portable_dashboard_build", ROOT / "scripts" / "build_dashboard.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.build()
    ARCHIVE.parent.mkdir(exist_ok=True)
    roots = [ROOT / part for part in ("data", "docs", "scripts", ".vscode", "console-src", "dashboard")]
    files = [path for path in ROOT.iterdir() if path.is_file() and allowed(path)]
    for folder in roots:
        files.extend(path for path in folder.rglob("*") if path.is_file() and allowed(path))
    with zipfile.ZipFile(ARCHIVE, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(set(files)):
            archive.write(path, "PalliPalli-Mac/" + path.relative_to(ROOT).as_posix())
        # A fresh Mac can use only these curated answers without an API key.
        for path in sorted((ROOT / "console-src" / "demo-cache").glob("*.json")):
            archive.write(path, "PalliPalli-Mac/dashboard/.llm-cache/" + path.name)
    print("Portable archive:", ARCHIVE)
    print("No Git repository, virtual environment, API keys or runtime history is included.")
    return ARCHIVE


if __name__ == "__main__":
    package()
