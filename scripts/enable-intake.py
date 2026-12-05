#!/usr/bin/env python3
"""Bật Intake Rule (ka-intake) cho một dự án cụ thể.

Chèn block có marker vào <project>/AGENTS.md và giữ cho nó luôn khớp snippet.
Chạy lại không nhân đôi; nội dung cũ (stale) được thay đúng phần giữa hai marker,
mọi byte ngoài marker giữ nguyên. Gỡ: xoá mọi thứ giữa hai marker.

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


def load_block(snippet_path: str = SNIPPET) -> str:
    """Trả về block nguyên byte: START + phần giữa + END, trích từ snippet."""
    if not os.path.isfile(snippet_path):
        print(f"error: missing snippet: {snippet_path}", file=sys.stderr)
        raise SystemExit(3)
    with open(snippet_path, encoding="utf-8") as fh:
        text = fh.read()
    start = text.find(START)
    end = text.find(END, start + len(START)) if start != -1 else -1
    if start == -1 or end == -1:
        print(
            f"error: snippet is missing the intake section markers: {snippet_path}",
            file=sys.stderr,
        )
        raise SystemExit(3)
    return text[start : end + len(END)]


def count_lines(text: str) -> int:
    """Đếm theo wc -l quy ước: số newline, đường cuối không có newline thì không tính."""
    return text.count("\n")


def main() -> int:
    ap = argparse.ArgumentParser(description="Enable the ka-intake rule for one project.")
    ap.add_argument("project", help="Project root (contains AGENTS.md)")
    ap.add_argument(
        "--snippet",
        default=SNIPPET,
        help="Snippet to copy the intake block from (default: templates/AGENTS.md.snippet)",
    )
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
        with open(target, encoding="utf-8", newline="") as fh:
            text = fh.read()

    block = load_block(os.path.abspath(os.path.expanduser(args.snippet)))

    start_idx = text.find(START)
    end_idx = text.find(END)

    if start_idx != -1 or end_idx != -1:
        # Marker hỏng (thiếu cặp / sai thứ tự) -> báo lỗi, tuyệt đối không sửa tay.
        if start_idx == -1 or end_idx == -1 or end_idx < start_idx:
            print(f"error: broken markers in {target}; fix by hand", file=sys.stderr)
            return 3

        prefix = text[:start_idx]
        suffix = text[end_idx + len(END) :]
        new = prefix + block + suffix
        if text == new:
            if args.dry_run:
                print(f"would leave unchanged: {target}")
            else:
                print(f"already up to date: {target}")
            return 0
        if args.dry_run:
            print(f"would update {count_lines(block)} lines between markers in {target}")
            return 0
        with open(target, "w", encoding="utf-8", newline="") as fh:
            fh.write(new)
        print(f"updated: {target}")
        return 0

    if text == "":
        new = "# AGENTS.md\n\n" + block + "\n"
    else:
        if text.endswith("\n\n"):
            new = text + block + "\n"
        elif text.endswith("\n"):
            new = text + "\n" + block + "\n"
        else:
            new = text + "\n\n" + block + "\n"

    if args.dry_run:
        print(f"would append {count_lines(new) - count_lines(text)} lines to {target}")
        return 0

    with open(target, "w", encoding="utf-8", newline="") as fh:
        fh.write(new)
    print(f"enabled: {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
