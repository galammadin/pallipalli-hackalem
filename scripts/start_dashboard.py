#!/usr/bin/env python3
"""Build and start the portable local dashboard using Python's standard library."""

import argparse
import errno
from pathlib import Path
import runpy
import socket
import subprocess
import sys


ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser(description="Build and start the local PalliPalli dashboard.")
    parser.add_argument("--port", type=int, default=8770, help="Local port; default 8770.")
    parser.add_argument("--no-open", action="store_true", help="Keep the default browser closed.")
    parser.add_argument("--no-key", action="store_true", help="Skip the hidden key prompt; an existing OPENAI_API_KEY environment variable can still be used.")
    args = parser.parse_args()
    if sys.version_info < (3, 11):
        print("PalliPalli Dashboard needs Python 3.11 or newer.")
        print("Install Python for macOS: https://www.python.org/downloads/macos/")
        return 1
    if not 1 <= args.port <= 65535:
        parser.error("port must be between 1 and 65535")
    builder = ROOT / "scripts" / "build_dashboard.py"
    dashboard = ROOT / "dashboard"
    server = dashboard / "console_server.py"
    print("PalliPalli Dashboard")
    print("Project: " + str(ROOT))
    if not builder.is_file():
        print("Missing dashboard builder: " + str(builder))
        print("Keep the complete PalliPalli-Mac folder together and try again.")
        return 1
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            probe.bind(("127.0.0.1", args.port))
    except OSError as error:
        if error.errno == errno.EADDRINUSE:
            print("Port " + str(args.port) + " is already in use.")
            print("Close the Terminal running that dashboard, or choose another port:")
            print('  python3 "' + str(Path(__file__).resolve()) + '" --port ' + str(8771 if args.port == 8770 else 8770))
        else:
            print("Could not open the local port: " + str(error))
        return 1
    try:
        print("Preparing dashboard files…", flush=True)
        subprocess.run([sys.executable, str(builder)], cwd=ROOT, check=True)
    except KeyboardInterrupt:
        print("\nDashboard preparation stopped.")
        return 130
    except (OSError, subprocess.CalledProcessError):
        print("The dashboard could not be prepared. Check the output above.")
        print("Builder: " + str(builder))
        return 1
    if not server.is_file():
        print("The dashboard server is missing after building: " + str(server))
        return 1
    server_argv = [str(server), "--root", str(dashboard), "--port", str(args.port)]
    if not args.no_key:
        server_argv.append("--prompt-key")
    if not args.no_open:
        server_argv.append("--open")
    previous_argv = sys.argv
    try:
        sys.argv = server_argv
        runpy.run_path(str(server), run_name="__main__")
    except SystemExit as error:
        return error.code if isinstance(error.code, int) else (0 if error.code is None else 1)
    except KeyboardInterrupt:
        print("\nDashboard stopped.")
        return 130
    except OSError as error:
        print("The dashboard could not start: " + str(error))
        return 1
    finally:
        sys.argv = previous_argv
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
