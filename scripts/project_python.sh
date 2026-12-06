#!/bin/zsh
# Finder opens Terminal with a smaller PATH than an interactive developer shell.
# Resolve a project-compatible Python without changing the user's PATH or files.

project_root="${0:A:h:h}"
if (( $# == 0 )); then
  print "Usage: scripts/project_python.sh <Python script or Python options>"
  exit 2
fi

for candidate in "$project_root/.venv/bin/python" python3 python3.14 python3.13 python3.12 python3.11 /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/Current/bin/python3; do
  if [[ "$candidate" == */* ]]; then
    [[ -x "$candidate" ]] || continue
  else
    command -v "$candidate" >/dev/null 2>&1 || continue
  fi
  if "$candidate" -c 'import sys; raise SystemExit(sys.version_info < (3, 11))' >/dev/null 2>&1; then
    exec "$candidate" "$@"
  fi
done

print "PalliPalli needs Python 3.11 or newer."
print "A compatible Python was not found in the project, PATH, Homebrew, or the official framework location."
print "Install Python for macOS: https://www.python.org/downloads/macos/"
print "Then run Setup Mac.command again from:"
print "$project_root"
exit 1
