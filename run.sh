#!/usr/bin/env bash
set -e
mkdir -p bin
echo "[1/3] Compiling Java backend classes..."
javac -encoding UTF-8 -d bin src/Main.java src/exceptions/*.java src/models/*.java src/services/*.java src/server/*.java src/test/*.java
echo "[2/3] Compilation successful!"
echo "[3/3] Launching SpotGem Server at http://localhost:8080 ..."
java -Dfile.encoding=UTF-8 -cp bin Main
