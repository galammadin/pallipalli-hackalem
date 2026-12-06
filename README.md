# PalliPalli for Mac

A portable copy of the official optimizer plus a local analyst dashboard.
The dashboard uses the existing recorded run; starting it does not run the optimizer.

## Open the dashboard

1. Keep this whole folder together after unzipping it.
2. Install **Python 3.11 or newer** if needed: [Python for macOS](https://www.python.org/downloads/macos/).
3. Double-click **Start Dashboard.command**.
4. At the hidden Terminal prompt, enter an OpenAI API key or press **Enter** to skip it.
5. Keep that Terminal window open. The browser opens at `http://127.0.0.1:8770`.

The dashboard needs only Python's standard library. Optimizer setup is optional.
To stop the server, focus its Terminal window and press **Control-C**.
If macOS blocks a launcher, use Finder's **Open** action or run the Terminal command below.

From a Terminal opened in this project folder:

```sh
/bin/zsh scripts/project_python.sh scripts/start_dashboard.py
```

The launcher finds a supported Python even when Finder uses a limited PATH.
It rebuilds `dashboard/` before starting the local server.
If port 8770 is occupied, stop the other dashboard or choose another port:

```sh
/bin/zsh scripts/project_python.sh scripts/start_dashboard.py --port 8771
```

Other flags: `--no-open` keeps the browser closed; `--no-key` skips the key prompt.
**`--no-key` still uses an existing `OPENAI_API_KEY` environment variable.**

## What to show

- **Replay:** a 10-second replay of the recorded pilots and final plan.
- **Plan:** campaign table, interactive evidence map, and OpenAI analyst explanations.
- **Execution demo:** queue and simulate the ten final campaigns, inspect draft messages,
  stop/resume progress, and export a local demo manifest.

The final batch contains **5 SMS, 3 digital-ad and 2 push campaigns; 0 call campaigns**.
It represents **11,275 contact events**, not a unique-recipient count.
The displayed final-batch cost is **81,644 synthetic case units**, with no actual spend.
The calling preview reads a sample script using browser speech; it makes no phone call.
No messages, ad audiences, calls, or payments are sent by the execution demo.

The recorded **5,301,006 net gain** is a synthetic full-run evaluation result,
including pilots. It is not real revenue, accounting profit, or a launch outcome.
The OpenAI layer explains the original optimizer's choices; it does not select a new plan.

## OpenAI and saved answers

An API key enables new explanations and questions; these need internet access.
The hidden prompt keeps the key in the server process rather than saving it to a file.
An existing `OPENAI_API_KEY` environment variable is also supported.
There is **no automatic `.env` loader**. Do not put a key in HTML or a shared archive.

Without a key, three curated saved OpenAI answers are available through the server:
the ten-campaign explanation, the result/rollout question, and campaign 10.
Saved answers display their original generation metadata; a source-reviewed draft is labeled.
Showing one does not make a new model request. New questions need a key.

OpenAI requests contain aggregate recorded evidence and the question, not customer CSVs.
Generated answers can be cached locally in `dashboard/.llm-cache/`.
The recorded dashboard itself can also be opened offline at `dashboard/index.html`;
AI explanations require the local server, including saved answers.

## Edit in Visual Studio Code

Double-click **Open in VS Code.command**, or open this folder in VS Code.
You can also open **PalliPalli.code-workspace**.

Use **Terminal → Run Task** for the six included tasks:

- Setup optimizer environment (optional)
- Build dashboard
- Start dashboard
- Test dashboard backend (offline)
- Test launch engine (Node, optional)
- Evaluate optimizer (manual)

Editable dashboard sources are in `console-src/`. Generated files are in `dashboard/`.
Edit the sources, then rebuild or restart the dashboard:

```sh
/bin/zsh scripts/project_python.sh scripts/build_dashboard.py
/bin/zsh scripts/project_python.sh console-src/test_console_server.py
node console-src/test_launch_engine.js
```

Node is needed only for the optional launch-engine test, not to use the dashboard.
Backend tests run offline and do not contact OpenAI.

## Run the official optimizer manually

Double-click **Setup Mac.command** once. It creates `.venv/` and installs the
official requirements with pinned versions from `requirements-macos.lock`.
Setup needs internet access to download dependencies.

Run evaluations **from this project root**, since the official code reads relative CSV paths:

```sh
.venv/bin/python local_eval.py
.venv/bin/python local_eval.py --runs 10
```

These commands execute the optimizer; dashboard startup and builds do not.
`make_submission.py` is a separate manual tool that **overwrites `submission.csv`**.
Run it only when you intend to regenerate that file.

## Share a clean Mac package

```sh
/bin/zsh scripts/project_python.sh scripts/package_macos.py
```

The output is `dist/PalliPalli-Mac.zip`. The package excludes `.venv/`, Git metadata,
real environment files, runtime caches and unapproved generated history; it includes
the curated answers in `console-src/demo-cache/`. Run setup again on the receiving Mac
if optimizer evaluation is needed.

The original hackathon README is preserved as `README-HACKATHON.md`.
`SOURCE.json` records the official repository, file hashes and commit
`3ae1e6d8ec990d7eb384a53414bfe92d8c3b16b9`.
This portable copy has no Git history; the original repository and remote were untouched.
