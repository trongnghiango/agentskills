#!/usr/bin/env python3
"""Lint bộ skill ka-*:
- YAML frontmatter hợp lệ, không trùng lặp key, name khớp thư mục, kebab-case, có metadata.version
- description ≤ 500 ký tự, có trigger + anti-trigger
- SKILL.md ≤ 300 dòng (giữ progressive disclosure)
- Mọi đường dẫn cục bộ tới references/, templates/, examples/, assets/, ../<skill>/ đều tồn tại BÊN TRONG skills/
- Cấm tham chiếu trực tiếp standards/ từ trong SKILL.md (đảm bảo symlink skills/ độc lập)
- Cấm rò rỉ tên dự án nội bộ riêng tư (danh sách tại scripts/private-leak-terms.txt) vào repo skill chung
"""
import argparse
import glob
import os
import re
import sys

import yaml

MAX_DESC = 500
MAX_LINES = 300
TRIGGER = ("Use when", "Dùng khi", "Triggers:", "Trigger:")
ANTI = ("Do NOT use", "Không dùng", "NOT use for")
KEBAB = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
LOCAL_REF = re.compile(
    r"`((?:\.\./[a-z0-9-]+/)?(?:references|templates|examples|assets)/[A-Za-z0-9._/-]+\.[A-Za-z0-9]+|\.\./[a-z0-9-]+/SKILL\.md)`"
)
ROOT_ONLY_REF = re.compile(r"`(standards/[A-Za-z0-9._/-]+)`")
MD_LINK = re.compile(r"\]\((\.\.?/[^)#\s]+)\)")
LEAK_TERMS_FILE = os.path.join("scripts", "private-leak-terms.txt")

errors, warns, rows = [], [], []


def compile_leak_patterns(term: str) -> list[re.Pattern[str]]:
    """Boundary-aware literal matcher; works for terms that start with '@' or '-'.

    \\b only exists next to a word character, so a term like '@org' needs (?<!\\w)
    on that side. The positive/negative self-checks below fail the lint loudly when
    the boundary logic itself is wrong, instead of silently matching nothing.
    """
    left = r"\b" if re.match(r"\w", term[0]) else r"(?<!\w)"
    right = r"\b" if re.match(r"\w", term[-1]) else r"(?!\w)"
    pattern = re.compile(left + re.escape(term) + right, re.IGNORECASE)
    positives = [f'"{term}/pkg"', f"dep {term} usage"]
    negatives = [f"x{term}", f"{term}x"]
    for sample in positives:
        if not pattern.search(sample):
            errors.append(f"{LEAK_TERMS_FILE}: term '{term}' không khớp mẫu dương '{sample}' (lỗi biên regex)")
    for sample in negatives:
        if pattern.search(sample):
            errors.append(f"{LEAK_TERMS_FILE}: term '{term}' khớp oan mẫu âm '{sample}' (biên quá rộng)")
    return [pattern]


def load_leak_patterns(root: str) -> list[re.Pattern[str]]:
    path = os.path.join(root, LEAK_TERMS_FILE)
    if not os.path.exists(path):
        errors.append(f"{LEAK_TERMS_FILE}: thiếu file danh sách từ khoá cấm (không được coi là 0 leak)")
        return []
    terms = [
        line.strip()
        for line in open(path, encoding="utf-8")
        if line.strip() and not line.lstrip().startswith("#")
    ]
    if not terms:
        errors.append(f"{LEAK_TERMS_FILE}: danh sách từ khoá cấm rỗng")
        return []
    patterns = []
    for term in terms:
        patterns.extend(compile_leak_patterns(term))
    return patterns


def check_private_leaks(root: str) -> None:
    patterns = load_leak_patterns(root)
    scan_dirs = ["skills", "standards", "runtime-templates", "templates"]
    scan_files = ["README.md", "AGENTS.md", "NEW_PROJECT_SETUP.md", "SKILL_THEME.md"]
    targets = [os.path.join(root, f) for f in scan_files if os.path.exists(os.path.join(root, f))]
    for d in scan_dirs:
        base = os.path.join(root, d)
        if not os.path.isdir(base):
            continue
        for dirpath, _, filenames in os.walk(base):
            for fn in filenames:
                if fn.endswith((".md", ".json", ".js", ".ts", ".mermaid", ".snippet")):
                    targets.append(os.path.join(dirpath, fn))
    for path in sorted(targets):
        rel = os.path.relpath(path, root)
        text = open(path, encoding="utf-8").read()
        if any(p.search(text) for p in patterns):
            errors.append(f"{rel}: phát hiện tên dự án riêng tư bị rò rỉ vào bộ skill chung")


def main() -> int:
    ap = argparse.ArgumentParser(description="Lint the ka-* skill suite.")
    ap.add_argument("--root", default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    root = os.path.abspath(ap.parse_args().root)
    skills_root = os.path.join(root, "skills")
    check_private_leaks(root)

    for path in sorted(glob.glob(os.path.join(skills_root, "*", "SKILL.md"))):
        name = os.path.basename(os.path.dirname(path))
        rel = os.path.relpath(path, root)
        text = open(path, encoding="utf-8").read()
        lines = len(text.splitlines())
        if not text.startswith("---"):
            errors.append(f"{rel}: thiếu frontmatter")
            continue
        fm_raw = text.split("---")[1]
        seen_keys = set()
        for key_match in re.finditer(r"^([ \t]*[a-zA-Z0-9_-]+)[ \t]*:", fm_raw, re.M):
            k = key_match.group(1).strip()
            if k in seen_keys:
                errors.append(f"{rel}: trùng lặp YAML key '{k.strip()}' trong frontmatter")
            seen_keys.add(k)
        try:
            fm = yaml.safe_load(fm_raw) or {}
        except yaml.YAMLError as exc:
            errors.append(f"{rel}: YAML lỗi: {str(exc).splitlines()[0]}")
            continue

        desc = str(fm.get("description", "")).strip()
        version = (fm.get("metadata") or {}).get("version")
        rows.append((name, len(desc), lines, bool(version)))

        if fm.get("name") != name:
            errors.append(f"{rel}: name '{fm.get('name')}' != thư mục '{name}'")
        if not KEBAB.match(str(fm.get("name", ""))):
            errors.append(f"{rel}: name không phải kebab-case")
        if not desc:
            errors.append(f"{rel}: thiếu description")
        elif len(desc) > MAX_DESC:
            errors.append(f"{rel}: description {len(desc)} > {MAX_DESC}")
        if lines > MAX_LINES:
            errors.append(f"{rel}: {lines} dòng > {MAX_LINES} (tách bớt sang references/)")
        if not version:
            warns.append(f"{rel}: thiếu metadata.version")
        if desc and not any(t in desc for t in TRIGGER):
            warns.append(f"{rel}: description thiếu trigger ('Use when'/'Dùng khi')")
        if desc and not any(t in desc for t in ANTI):
            warns.append(f"{rel}: description thiếu anti-trigger")

        base = os.path.dirname(path)
        for bad in set(ROOT_ONLY_REF.findall(text)):
            errors.append(f"{rel}: tham chiếu '{bad}' nằm ngoài skills/ (sẽ hỏng khi symlink global)")

        for ref in set(LOCAL_REF.findall(text)):
            if "<" in ref or "*" in ref or "{" in ref:
                continue
            resolved = os.path.normpath(os.path.join(base, ref))
            if not resolved.startswith(skills_root + os.sep) or not os.path.exists(resolved):
                errors.append(f"{rel}: đường dẫn nội bộ không tồn tại trong skills/: '{ref}'")

        # Relative Markdown links must resolve inside skills/ too, or a global
        # symlink of skills/ breaks them.
        for md_path in glob.glob(os.path.join(base, "**", "*.md"), recursive=True):
            md_rel = os.path.relpath(md_path, root)
            md_text = open(md_path, encoding="utf-8").read()
            for ref in set(MD_LINK.findall(md_text)):
                if any(c in ref for c in "<>*{}"):
                    continue
                resolved = os.path.normpath(os.path.join(os.path.dirname(md_path), ref))
                if not resolved.startswith(skills_root + os.sep) or not os.path.exists(resolved):
                    errors.append(f"{md_rel}: link '{ref}' không tồn tại trong skills/")

    print(f"{'skill':16} {'desc':>5} {'lines':>6}  ver")
    for name, length, lines, has_ver in rows:
        print(f"{name:16} {length:5} {lines:6}  {'ok' if has_ver else '-'}")

    for w in warns:
        print(f"warn: {w}")
    for e in errors:
        print(f"ERROR: {e}", file=sys.stderr)

    print(f"\n{len(rows)} skill | {len(errors)} error | {len(warns)} warn")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
