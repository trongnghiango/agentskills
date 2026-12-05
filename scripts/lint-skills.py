#!/usr/bin/env python3
"""Lint bộ skill ka-*:
- YAML frontmatter hợp lệ, không trùng lặp key, name khớp thư mục, kebab-case, có metadata.version
- description ≤ 500 ký tự, có trigger + anti-trigger
- SKILL.md ≤ 150 dòng (cảnh báo mềm), ≤ 300 dòng (lỗi cứng) — giữ progressive disclosure
- Mọi đường dẫn cục bộ (backtick ref + markdown link) trong TOÀN BỘ skills/**/*.md phải tồn tại BÊN TRONG skills/
  * `references/...`, `templates/...`, `examples/...`, `assets/...` giải theo skill root (skills/<name>/) rồi tới thư mục chứa file
  * `./...`, `../...` giải theo thư mục chứa file; mọi kết quả trỏ ra ngoài skills/ đều là lỗi
  * Kiểm tra containment bằng os.path.realpath để symlink trỏ ra ngoài skills/ cũng là lỗi
- Cấm tham chiếu trực tiếp standards/ từ bất kỳ file nào trong skills/ (đảm bảo symlink skills/ độc lập)
- Cấm rò rỉ tên dự án nội bộ riêng tư (danh sách tại scripts/private-leak-terms.txt) vào repo skill chung
"""
import argparse
import glob
import os
import re
import sys

import yaml

MAX_DESC = 500
WARN_LINES = 150
MAX_LINES = 300
TRIGGER = ("Use when", "Dùng khi", "Triggers:", "Trigger:")
ANTI = ("Do NOT use", "Không dùng", "NOT use for")
KEBAB = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
# Path segments may contain any non-space, non-backtick character: an ASCII-only
# class would silently skip `references/ghi-chú.md`, and a ref that never matches is
# a check that can never fail (silent pass).
SEG = r"[^\s`/]+"
SLUG = r"[^\s`/]+"
LOCAL_REF = re.compile(
    rf"`((?:\.\./{SLUG}/)?(?:references|templates|examples|assets)/{SEG}(?:/{SEG})*\.[^\s`/.]+|\.\./{SLUG}/SKILL\.md)`"
)
# Any other backticked path starting with './' or '../' (e.g. './b.md', '../other/references/c.md').
ESCAPE_REF = re.compile(rf"`((?:\.\.?/)+{SEG}(?:/{SEG})*\.[^\s`/.]+)`")
ROOT_ONLY_REF = re.compile(rf"`(standards/{SEG}(?:/{SEG})*)`")
MD_LINK = re.compile(r"\]\((\.\.?/[^)#\s]+)\)")
LEAK_TERMS_FILE = os.path.join("scripts", "private-leak-terms.txt")

errors, warns, rows = [], [], []
reported = set()


def report(rel: str, kind: str, ref: str, message: str) -> None:
    """Deduplicate (file, kind, ref) so one bad ref cannot spam N identical lines."""
    key = (rel, kind, ref)
    if key in reported:
        return
    reported.add(key)
    errors.append(message)


def is_inside(path: str, root: str) -> bool:
    """Lexical containment test on already-normalised absolute paths."""
    return path == root or path.startswith(root + os.sep)


def realpath_inside(path: str, root_real: str) -> bool:
    """Symlink-aware containment test: a symlink inside skills/ pointing outside must fail."""
    real = os.path.realpath(path)
    return real == root_real or real.startswith(root_real + os.sep)


def ref_candidates(md_path: str, ref: str, owning_root: str) -> list[str]:
    """Resolutions to try, in order: owning skill root, then the file's own directory.

    Both spellings are legitimate and mean different things:
      * `../<skill>/x.md` from a skill's own tree is written relative to the SKILL ROOT
        (`skills/ka-workflow/references/gates.md` -> `../ka-plan/templates/ADR.md`).
      * `../../<skill>/x.md` is written relative to the FILE (`skills/alpha/references/from.md`
        -> `../../beta/references/target.md`).
    So neither resolution may be treated as the only truth; a ref is valid when ANY
    candidate exists inside skills/. The caller judges escape-vs-missing only when no
    candidate is valid, otherwise the unused candidate would raise a false positive.
    """
    return [
        os.path.normpath(os.path.join(owning_root, ref)),
        os.path.normpath(os.path.join(os.path.dirname(md_path), ref)),
    ]


def scan_md_file(md_path: str, root: str, skills_root: str) -> None:
    """Check every backtick path ref and markdown link in one markdown file."""
    rel = os.path.relpath(md_path, root)
    parts = os.path.relpath(md_path, skills_root).split(os.sep)
    # Owning skill root = skills/<first component under skills_root>; a file sitting
    # directly in skills/ owns itself.
    owning_root = os.path.join(skills_root, parts[0]) if len(parts) > 1 else os.path.dirname(md_path)
    skills_root_real = os.path.realpath(skills_root)
    file_dir = os.path.dirname(md_path)
    text = open(md_path, encoding="utf-8").read()

    for bad in sorted(set(ROOT_ONLY_REF.findall(text))):
        report(
            rel,
            "root-only",
            bad,
            f"{rel}: tham chiếu '{bad}' nằm ngoài skills/ (sẽ hỏng khi symlink global)",
        )

    local_refs = set(LOCAL_REF.findall(text))
    for ref in sorted(local_refs):
        if any(c in ref for c in "<>*{}"):
            continue
        existing = [c for c in ref_candidates(md_path, ref, owning_root) if os.path.exists(c)]
        if not existing:
            report(
                rel,
                "local-missing",
                ref,
                f"{rel}: đường dẫn nội bộ không tồn tại trong skills/: '{ref}'",
            )
        elif not any(realpath_inside(c, skills_root_real) for c in existing):
            report(
                rel,
                "local-escape",
                ref,
                f"{rel}: đường dẫn nội bộ trỏ ra ngoài skills/: '{ref}'",
            )

    for ref in sorted(set(ESCAPE_REF.findall(text)) - local_refs):
        if any(c in ref for c in "<>*{}"):
            continue
        candidates = ref_candidates(md_path, ref, owning_root)
        # A ref is accepted as soon as ONE candidate resolves to a real file inside skills/.
        # Only when none does is the failure classified. Judging each candidate in isolation
        # raised a false `dot-escape` on valid sibling refs, because the candidate built from
        # the "wrong" base escapes skills/ even though the other one is perfectly fine.
        good = [c for c in candidates if os.path.exists(c) and realpath_inside(c, skills_root_real)]
        if good:
            continue
        if not any(os.path.exists(c) for c in candidates):
            report(
                rel,
                "dot-missing",
                ref,
                f"{rel}: đường dẫn nội bộ không tồn tại trong skills/: '{ref}'",
            )
        else:
            report(rel, "dot-escape", ref, f"{rel}: đường dẫn nội bộ trỏ ra ngoài skills/: '{ref}'")

    # Relative Markdown links must resolve inside skills/ too, or a global
    # symlink of skills/ breaks them.
    for ref in sorted(set(MD_LINK.findall(text))):
        if any(c in ref for c in "<>*{}"):
            continue
        resolved = os.path.normpath(os.path.join(file_dir, ref))
        if os.path.exists(resolved) and realpath_inside(resolved, skills_root_real):
            continue
        if os.path.exists(resolved):
            report(rel, "md-escape", ref, f"{rel}: link '{ref}' trỏ ra ngoài skills/")
        else:
            report(rel, "md-missing", ref, f"{rel}: link '{ref}' không tồn tại trong skills/")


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
        elif lines > WARN_LINES:
            warns.append(f"{rel}: {lines} dòng > {WARN_LINES} (cân nhắc tách sang references/)")
        if not version:
            warns.append(f"{rel}: thiếu metadata.version")
        if desc and not any(t in desc for t in TRIGGER):
            warns.append(f"{rel}: description thiếu trigger ('Use when'/'Dùng khi')")
        if desc and not any(t in desc for t in ANTI):
            warns.append(f"{rel}: description thiếu anti-trigger")

    # Recursive scan: a path ref is just as broken in references/x.md as in SKILL.md.
    for md_path in sorted(glob.glob(os.path.join(skills_root, "**", "*.md"), recursive=True)):
        scan_md_file(md_path, root, skills_root)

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
