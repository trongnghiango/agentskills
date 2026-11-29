#!/usr/bin/env python3
"""Verify that pinned safety sentences still exist verbatim.

A pin is one line in scripts/rule-pins.txt: `<repo-relative file> :: <exact phrase>`.
This is a regression test for the instructions themselves: deleting or rewording a
Tier 3-4 confirmation rule must fail CI instead of disappearing quietly.
"""
import argparse
import os
import sys

SEPARATOR = " :: "


def default_root() -> str:
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main() -> int:
    ap = argparse.ArgumentParser(description="Check pinned safety sentences.")
    ap.add_argument("--root", default=default_root(), help="Repository root")
    args = ap.parse_args()
    root = os.path.abspath(args.root)

    pins_path = os.path.join(root, "scripts", "rule-pins.txt")
    if not os.path.isfile(pins_path):
        print(f"ERROR: missing {pins_path}", file=sys.stderr)
        return 1

    errors = []
    pins = 0
    with open(pins_path, encoding="utf-8") as fh:
        for lineno, raw in enumerate(fh, 1):
            line = raw.rstrip("\n")
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if SEPARATOR not in line:
                errors.append(f"scripts/rule-pins.txt:{lineno}: expected '<file>{SEPARATOR}<phrase>'")
                continue
            rel, phrase = line.split(SEPARATOR, 1)
            rel, phrase = rel.strip(), phrase.strip()
            if not rel or not phrase:
                errors.append(f"scripts/rule-pins.txt:{lineno}: empty file or phrase")
                continue
            pins += 1
            target = os.path.join(root, rel)
            if not os.path.isfile(target):
                errors.append(f"{rel}: pinned file does not exist")
                continue
            text = open(target, encoding="utf-8").read()
            if phrase not in text:
                errors.append(f"{rel}: pinned phrase missing -> {phrase!r}")

    for err in errors:
        print(f"ERROR: {err}", file=sys.stderr)
    print(f"rule pins: {pins} checked, {len(errors)} error")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
