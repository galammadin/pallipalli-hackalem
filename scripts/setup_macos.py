#!/usr/bin/env python3
"""Create the project's local Python environment; never run the submitted agent."""

import os
from pathlib import Path
import subprocess
import sys
import venv


ROOT = Path(__file__).resolve().parent.parent
MIN_PYTHON = (3, 11)


def main():
    if sys.version_info < MIN_PYTHON:
        print("PalliPalli setup needs Python 3.11 or newer.")
        print("Install Python for macOS: https://www.python.org/downloads/macos/")
        return 1
    requirements = ROOT / "requirements.txt"
    constraints = ROOT / "requirements-macos.lock"
    environment = ROOT / ".venv"
    python = environment / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    print("PalliPalli Mac setup")
    print("Project: " + str(ROOT))
    print("Python: " + sys.version.split()[0])
    print("Environment: " + str(environment))
    if not requirements.is_file():
        print("Missing requirements file: " + str(requirements))
        print("Keep the complete PalliPalli-Mac folder together and run setup again.")
        return 1
    try:
        if environment.exists():
            if not python.is_file():
                print("The existing environment is incomplete: " + str(environment))
                print("Rename that .venv folder, then run Setup Mac.command again.")
                return 1
            check = subprocess.run(
                [str(python), "-c", "import sys; raise SystemExit(sys.version_info < (3, 11))"],
                cwd=ROOT, check=False,
            )
            if check.returncode:
                print("The existing environment needs Python 3.11 or newer: " + str(python))
                print("Rename that .venv folder, then run Setup Mac.command again.")
                return 1
            print("Using the existing local environment.")
        else:
            print("Creating the local environment…")
            venv.EnvBuilder(with_pip=True).create(environment)
        command = [str(python), "-m", "pip", "install", "-r", str(requirements)]
        if constraints.is_file():
            command.extend(["-c", str(constraints)])
            print("Dependency constraints: " + str(constraints))
        print("Installing the project's Python dependencies…")
        subprocess.run(command, cwd=ROOT, check=True)
    except KeyboardInterrupt:
        print("\nSetup stopped. Run Setup Mac.command again when ready.")
        return 130
    except (OSError, subprocess.CalledProcessError) as error:
        print("\nSetup could not finish installing dependencies.")
        print("Project: " + str(ROOT))
        print("Environment Python: " + str(python))
        print("Check the installation output above, then run Setup Mac.command again.")
        if isinstance(error, OSError):
            print("Local error: " + str(error))
        return 1
    print("\nSetup complete.")
    print("Open: " + str(ROOT / "Start Dashboard.command"))
    print("Open the source project: " + str(ROOT / "Open in VS Code.command"))
    print("The submitted agent and submission.csv were preserved.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
