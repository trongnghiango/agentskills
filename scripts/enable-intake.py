#!/usr/bin/env python3
"""Bật Intake Rule (ka-intake) cho một dự án cụ thể.

Chèn block có marker vào <project>/AGENTS.md. Chạy lại không nhân đôi.
Gỡ: xoá mọi thứ giữa hai marker.

Nội dung block được trích từ templates/AGENTS.md.snippet — cùng một nguồn với
scripts/init-workflow.js, nên repo Tier-1 và Tier-2 không bị lệch câu chữ.
"""
import argparse
import os
import sys

START = "<!-- ka:intake-rule:start -->"
END = "<!-- ka:intake-rule:end -->"
SNIPPET = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "templates",
    "AGENTS.md.snippet",
)


def load_block() -> str:
    if not os.path.isfile(SNIPPET):
        raise SystemExit(f"error: missing snippet: {SNIPPET}")
    with open(SNIPPET, encoding="utf-8") as fh:
        text = fh.read()
    start = text.find(START)
    end = text.find(END)
    if start == -1 or end == -1 or end < start:
        raise SystemExit(f"error: snippet is missing the intake section markers: {SNIPPET}")
    return text[start : end + len(END)]


def main() -> int:
    ap = argparse.ArgumentParser(description="Enable the ka-intake rule for one project.")
    ap.add_argument("project", help="Project root (contains AGENTS.md)")
    ap.add_argument("--dry-run", action="store_true", help="Print the plan, write nothing")
    args = ap.parse_args()

    root = os.path.abspath(os.path.expanduser(args.project))
    if not os.path.isdir(root):
        print(f"error: not a directory: {root}", file=sys.stderr)
        return 2
    target = os.path.join(root, "AGENTS.md")

    if not os.path.isdir(os.path.join(root, ".agents")):
        print(f"warning: {root}/.agents missing; ka-* state (decisions.json) may not work")

    text = ""
    if os.path.isfile(target):
        with open(target, encoding="utf-8") as fh:
            text = fh.read()

    block = load_block()

    if START in text:
        if END in text and text.index(START) < text.index(END):
            print(f"already enabled: {target}")
            return 0
        print(f"error: broken markers in {target}; fix by hand", file=sys.stderr)
        return 3

    if text.strip():
        new = text.rstrip("\n") + "\n\n" + block + "\n"
    else:
        new = "# AGENTS.md\n\n" + block + "\n"

    if args.dry_run:
        print(f"would write {target} (+{len(block.splitlines())} lines)")
        return 0

    with open(target, "w", encoding="utf-8") as fh:
        fh.write(new)
    print(f"enabled: {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
