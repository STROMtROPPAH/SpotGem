#!/usr/bin/env bash
set -e
mkdir -p bin
echo "[1/2] Compiling verification suite..."
javac -encoding UTF-8 -d bin src/Main.java src/exceptions/*.java src/models/*.java src/services/*.java src/server/*.java src/test/*.java
echo "[2/2] Running ExceptionAndArrayDemo..."
java -Dfile.encoding=UTF-8 -cp bin test.ExceptionAndArrayDemo
