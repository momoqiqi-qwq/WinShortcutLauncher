#!/usr/bin/env bash
# Same result as examples/build_dev_group.py, but through the console script.
# Usage: ./examples/dev_group.sh [target.json]
set -euo pipefail

CFG="${1:-yue-launcher-config.json}"
CLI="cli-anything-yue-launcher"

"$CLI" project init -p "$CFG"
"$CLI" group add 开发 -p "$CFG"
"$CLI" directory add 脚本 --group 开发 -p "$CFG"

"$CLI" item add "C:/Windows/System32/notepad.exe" --name 记事本 --group 开发 --directory 脚本 -p "$CFG"
"$CLI" item add "C:/Windows/System32/calc.exe"    --name 计算器 --group 开发 --directory 脚本 -p "$CFG"
"$CLI" item add "https://github.com"               --name GitHub --group 开发 --directory 脚本 -p "$CFG"
"$CLI" item add "cmd:echo hello"                   --name 回显测试 --group 开发 --directory 脚本 -p "$CFG"

"$CLI" item sort --directory 脚本 --mode name -p "$CFG"
"$CLI" item pin 记事本 -p "$CFG"

"$CLI" project info -p "$CFG" --json
"$CLI" project check -p "$CFG"
