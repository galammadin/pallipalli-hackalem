"""Build a self-contained dashboard using only files in this portable project."""
from pathlib import Path
import hashlib
import importlib.util
import json
import shutil

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "console-src"
OUT = ROOT / "dashboard"


def build():
    OUT.mkdir(exist_ok=True)
    data = json.loads((SOURCE / "replay-data.json").read_text(encoding="utf-8"))
    raw = (SOURCE / "recorded-run.txt").read_bytes()
    if hashlib.sha256(raw).hexdigest() != data["provenance"]["primary_source_sha256"]:
        raise ValueError("The recorded log does not match its provenance hash.")
    data["raw_log"] = raw.decode("utf-8")
    html = (SOURCE / "console_template.html").read_text(encoding="utf-8")
    replacements = {
        "__CONSOLE_DATA__": json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", r"<\/"),
        "__CAMPAIGN_MAP_CSS__": (SOURCE / "campaign_map.css").read_text(encoding="utf-8"),
        "__CAMPAIGN_MAP_JS__": (SOURCE / "campaign_map.js").read_text(encoding="utf-8"),
        "__CAMPAIGN_LAUNCH_CSS__": (SOURCE / "campaign_launch.css").read_text(encoding="utf-8"),
        "__LAUNCH_ENGINE_JS__": (SOURCE / "launch_engine.js").read_text(encoding="utf-8"),
        "__CAMPAIGN_LAUNCH_JS__": (SOURCE / "campaign_launch.js").read_text(encoding="utf-8"),
    }
    for marker, content in replacements.items():
        if marker not in html:
            raise ValueError("Missing template marker: " + marker)
        html = html.replace(marker, content)
    if any(marker in html for marker in replacements):
        raise ValueError("An unresolved template marker remains.")
    for name in ("index.html", "slide6.html"):
        (OUT / name).write_text(html, encoding="utf-8")
    (OUT / "replay-data.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    for name in ("recorded-run.txt", "agent-policy.txt", "console_server.py"):
        shutil.copyfile(SOURCE / name, OUT / name)
    shutil.copyfile(ROOT / "submission.csv", OUT / "submission.csv")
    # Curated demo answers only. Existing local runtime answers are never deleted.
    spec = importlib.util.spec_from_file_location("pallipalli_packaged_server", OUT / "console_server.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    service = module.ExplanationService(OUT, api_key="", model=module.DEFAULT_MODEL)
    check = module.ExplanationService(SOURCE, api_key="", model=module.DEFAULT_MODEL)
    check.cache_root = SOURCE / "demo-cache"
    for path in sorted((SOURCE / "demo-cache").glob("*.json")):
        saved = json.loads(path.read_text(encoding="utf-8"))
        request = module.checked_request(saved.get("request"))
        _, registry = service.facts(request)
        if check.cache_key(request) != path.stem or not check.cached(path.stem, request, set(registry)):
            raise ValueError("A saved answer no longer matches the recorded evidence.")
        cache = OUT / ".llm-cache"
        cache.mkdir(exist_ok=True)
        target = cache / path.name
        if not service.cached(path.stem, request, set(registry)):
            shutil.copyfile(path, target)
    (OUT / "README.txt").write_text(
        "PalliPalli dashboard\n"
        "Start from the project root with Start Dashboard.command, or:\n"
        "python3 scripts/start_dashboard.py\n\n"
        "Replay: 10 seconds at 1x. Plan: recorded campaign evidence and AI analyst.\n"
        "Execution: local simulation only; no messages, calls, uploads or charges.\n"
        "API keys are optional and are requested privately in Terminal.\n"
        "The editable files live in ../console-src. Build with ../scripts/build_dashboard.py.\n",
        encoding="utf-8",
    )
    print("Dashboard built:", OUT)
    print("Curated saved answers available:", len(list((SOURCE / "demo-cache").glob("*.json"))))
    return OUT


if __name__ == "__main__":
    build()
