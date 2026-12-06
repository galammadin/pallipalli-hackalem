#!/bin/zsh
cd -- "${0:A:h}" || exit 1

/bin/zsh scripts/project_python.sh scripts/start_dashboard.py "$@"
result=$?
print ""
read -r "reply?Press Enter to close."
exit "$result"
