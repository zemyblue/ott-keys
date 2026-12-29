#!/bin/sh
# 신호 해석 시험. 기기를 열지 않는다. main.swift도 컴파일되는지 함께 본다.
set -e
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
swiftc Decoder.swift Models.swift test.swift -o "$out/test"
"$out/test" ../docs/beauty-r1-signals.txt
swiftc -typecheck Decoder.swift Models.swift main.swift
swiftc -typecheck ../tools/hid-listen.swift
swiftc -typecheck focus.swift
