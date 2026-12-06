#!/bin/zsh
cd -- "${0:A:h}" || exit 1

if command -v code >/dev/null 2>&1; then
  code "$PWD"
  result=$?
else
  code_cli=""
  for candidate in "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" "$HOME/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" "$HOME/Downloads/Visual Studio Code.app/Contents/Resources/app/bin/code"; do
    if [[ -x "$candidate" ]]; then
      code_cli="$candidate"
      break
    fi
  done
  if [[ -n "$code_cli" ]]; then
    "$code_cli" "$PWD"
    result=$?
  else
    print "Visual Studio Code was not found."
    print "Download the official Mac app: https://code.visualstudio.com/download"
    print "Then open this project folder in Visual Studio Code:"
    print "$PWD"
    read -r "reply?Press Enter to close."
    exit 1
  fi
fi
if (( result != 0 )); then
  print "Visual Studio Code could not open the project."
  print "Open Visual Studio Code, choose File > Open Folder, and select:"
  print "$PWD"
  read -r "reply?Press Enter to close."
fi
exit "$result"
