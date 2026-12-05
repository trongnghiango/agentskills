#!/usr/bin/env node
/**
 * test-sync-facts.mjs — self-test for scripts/sync-facts.mjs (pure helpers + real CLI wiring).
 *
 * The previous suite (bash, `scripts/test-sync-facts.sh`) tar-copied the whole repo for each of
 * its 17 fixtures and ran the full CLI, whose `computeFacts` re-runs `scripts/test-state-manager.sh`
 * (700+ child processes) just to obtain one number. That cost ~30s for a text-rewrite test.
 *
 * This suite drives the PURE exports directly with an explicit `facts` object — no tar, no repo
 * copy, no spawn, no shell-out — and keeps genuine end-to-end cases that run the real CLI binary
 * over a repo-SHAPED fixture tree (real `computeFacts`, real spawnSync + stdout parsing), with
 * ≤3-line stub leaf scripts so each spawn costs milliseconds. The real repo's own docs are the
 * adjacent CI gate `node scripts/sync-facts.mjs --check`; `--real-repo` re-checks them here on
 * demand (one `test-state-manager.sh` run, so it is opt-in and excluded from the fast gate).
 *
 * Regression pinned: `applyRules` must rewrite from the END backwards. A number can change width
 * ("9" -> "15"), so a left-to-right splice with the pre-edit offsets corrupts everything after the
 * match — it ate a space and duplicated a letter ('Dòng 2:Bộ 15 skilll mạnh.'). Every case below
 * asserts on exact bytes or on structured failure codes, never on an exit code alone.
 *
 * Node core only, temp dirs only, no network. Run: node scripts/test-sync-facts.mjs [--real-repo]
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyRules,
  guard,
  scanClaims,
  printReport,
  validateRoot,
  parseArgs,
  GUARD_DOCS,
  RULES,
} from './sync-facts.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'sync-facts.mjs');
const REPO_ROOT = join(HERE, '..');
const REAL_REPO = process.argv.slice(2).includes('--real-repo');

const startedAt = process.hrtime.bigint();
let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function assertEqual(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`);
}

function assertIncludes(haystack, needle, msg) {
  if (!String(haystack).includes(needle)) {
    throw new Error(`${msg}: expected to include ${JSON.stringify(needle)}, got ${JSON.stringify(String(haystack).slice(0, 400))}`);
  }
}

/** Run one test case; a throw is a failure, and the returned detail string is printed on PASS. */
function check(label, fn) {
  try {
    const detail = fn();
    passed++;
    console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${label} — ${err.message}`);
  }
}

const TMP = mkdtempSync(join(tmpdir(), 'sync-facts-test-'));

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures: a repo-SHAPED tree, not a repo copy. Only the files the rules read,
// plus three ≤3-line leaf scripts so `computeFacts` has something real to spawn.
// ─────────────────────────────────────────────────────────────────────────────
// `skills: 12` is deliberately TWO digits: the planted fixtures quote `Bộ 9 skill`, so the
// rewrite changes the number's WIDTH (1 -> 2). A same-width value would let a broken
// left-to-right splice pass — the regression must be able to fire.
const F = { skills: 12, evalCases: 7, catalog: 1234, tests: 42, pins: 5 };

const STUB_EVALS = `console.log('skills: ${F.skills} | eval cases: ${F.evalCases} | catalog: ~${F.catalog} tokens (4940 chars)');\n`;
const STUB_TSM = `#!/usr/bin/env bash\necho "state-manager tests: ${F.tests} passed, 0 failed"\n`;
const STUB_PINS = `print("rule pins: ${F.pins} checked, 0 error")\n`;

/**
 * A README that satisfies every README rule in RULES at its canonical value, optionally carrying
 * `extra` lines on which a case plants the text it wants rewritten. Because all eight canonical
 * patterns are present, `applyRules` reports NO missing-claim noise and a case can assert on
 * `failures === []` instead of silently tolerating unrelated failures.
 */
function readme({ skills = F.skills, evalCases = F.evalCases, catalog = F.catalog, tests = F.tests, pins = F.pins, extra = [] } = {}) {
  return [
    `# Bộ ${skills} skill`,
    `# ${skills} skill độc lập`,
    `# Lint ${skills} skills`,
    `# ${tests} bài test`,
    `${evalCases} eval cases, ~${catalog} catalog tokens, ${tests} runtime assertions, ${pins} rule pins.`,
    ...extra,
    '',
  ].join('\n');
}

/** A README with the given planted `extra` lines and every canonical line already correct. */
function readmeWithExtra(...extra) {
  return readme({ extra });
}

/** Docs that state every fact consistently (all canonical sentences + guard claims). */
function consistentDocs() {
  return {
    'README.md': readme(),
    'AGENTS.md': `Runtime Tests | ${F.tests} assertions.\n`,
    'NEW_PROJECT_SETUP.md': `Bộ ${F.skills} skill; toàn bộ ${F.skills} skill.\n`,
    'SKILL_THEME.md': 'Architecture overview. No numbers next to fact keywords here.\n',
    // "N host-agnostic skills" satisfies the RULES sentence; "N skills" is the bare claim the
    // drift guard checks (the keyword must follow the number directly, so the rule phrase alone
    // would NOT be seen as a claim by scanClaims).
    'docs/handoff/latest.md':
      `${F.skills} host-agnostic skills today; ${F.skills} skills, ${F.evalCases} eval cases, ~${F.catalog} catalog tokens, ${F.tests} runtime assertions, ${F.pins} rule pins.\n`,
  };
}

let fixtureSeq = 0;
/**
 * Build a repo-shaped fixture root. `docs` overrides doc bytes (null = omit the file);
 * `skills` is the number of `skills/<name>/SKILL.md` dirs (what `countSkills` counts).
 */
function makeRoot({ docs = consistentDocs(), skills = F.skills, skipScripts = [] } = {}) {
  const root = join(TMP, `root-${++fixtureSeq}`);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  if (!skipScripts.includes('run-evals.mjs')) writeFileSync(join(root, 'scripts', 'run-evals.mjs'), STUB_EVALS);
  if (!skipScripts.includes('test-state-manager.sh')) writeFileSync(join(root, 'scripts', 'test-state-manager.sh'), STUB_TSM);
  if (!skipScripts.includes('check-rule-pins.py')) writeFileSync(join(root, 'scripts', 'check-rule-pins.py'), STUB_PINS);
  for (let i = 1; i <= skills; i++) {
    const dir = join(root, 'skills', `skill-${i}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), `---\nname: skill-${i}\n---\n\n# skill-${i}\n`);
  }
  for (const [rel, body] of Object.entries(docs)) {
    if (body === null) continue;
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}

/** Run the real CLI binary (used by the end-to-end cases). */
function runCli(args, cwd = REPO_ROOT) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', timeout: 120000 });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. scanClaims — pure, no filesystem.
// ─────────────────────────────────────────────────────────────────────────────
check('scanClaims reads a bare "<n> <keyword>" claim', () => {
  const claims = scanClaims(`Repo has ${F.skills} skills today.`);
  assertEqual(claims.length, 1, 'claim count');
  assertEqual(
    { fact: claims[0].fact, value: claims[0].value, line: claims[0].line, snippet: claims[0].snippet },
    { fact: 'skills', value: F.skills, line: 1, snippet: `${F.skills} skills` },
    'claim shape',
  );
  return claims[0].snippet;
});

check('scanClaims maps every fact keyword family', () => {
  const text = `Bộ 15 skill | 85 eval cases | ~1454 catalog tokens | 123 runtime assertions | 21 rule pins`;
  assertEqual(
    scanClaims(text).map((c) => `${c.fact}=${c.value}`),
    ['skills=15', 'evalCases=85', 'catalog=1454', 'tests=123', 'pins=21'],
    'fact bindings',
  );
  return '5/5 fact families';
});

check('scanClaims keeps the right line number for multi-line docs', () => {
  assertEqual(scanClaims('line one\nline two: 15 skills\nline three\nline four: 85 eval cases\n').map((c) => c.line), [2, 4], 'claim lines');
  return 'lines 2 and 4';
});

check('scanClaims ignores fractions and percentages (15/15, 77/79 (97.5%))', () => {
  assertEqual(scanClaims('heuristic 77/79 (97.5%) | pass rate 15/15').length, 0, 'no claims in non-claim numbers');
  return '0 claims';
});

check('scanClaims ignores versions and decimals (v7.4.0, 1.2 tokens)', () => {
  assertEqual(scanClaims('version v7.4.0 shipped; yaml 1.2 tokens-file').length, 0, 'version/decimal numbers');
  return '0 claims';
});

check('scanClaims does not match a longer word (skillset/testable)', () => {
  assertEqual(scanClaims('15 skillset and 3 testable things').length, 0, 'word-boundary guard');
  return '0 claims';
});

check('scanClaims records the snippet with collapsed whitespace', () => {
  const [c] = scanClaims('catalog:\n~1454   catalog   tokens');
  assertEqual(c.snippet, '1454 catalog tokens', 'collapsed snippet');
  assertEqual(c.fact, 'catalog', 'fact');
  return c.snippet;
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. applyRules — the width-changing rewrite (the real bug), pure + structured.
// ─────────────────────────────────────────────────────────────────────────────
check('applyRules: TWO width-changing matches on one line keep surrounding bytes intact', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.') } });
  const res = applyRules(root, F, { check: false });
  const text = readFileSync(join(root, 'README.md'), 'utf8');
  assertEqual(res.failures, [], 'no failures');
  assertEqual(res.updates.length, 2, 'two updates');
  assertIncludes(text, `Dòng 1: Bộ ${F.skills} skill... Dòng 2: Bộ ${F.skills} skill mạnh.`, 'rewritten line');
  assert(!text.includes('skilll'), 'no doubled letter (skilll)');
  assert(!text.includes('Dòng 2:Bộ'), 'no swallowed space');
  assert(!text.includes('Bộ 9'), 'no stale digit');
  return '2 rewrites, tail byte-identical';
});

check('applyRules: THREE width-changing matches on one line keep separators intact', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('a Bộ 9 skill b Bộ 9 skill c Bộ 9 skill d') } });
  const res = applyRules(root, F, { check: false });
  assertEqual(res.updates.length, 3, 'three updates');
  const text = readFileSync(join(root, 'README.md'), 'utf8');
  assertIncludes(text, `a Bộ ${F.skills} skill b Bộ ${F.skills} skill c Bộ ${F.skills} skill d`, 'rewritten line');
  // Name the concrete corruptions a left-to-right splice produces, so a regression is obvious.
  assert(!text.includes('bBộ'), 'no swallowed space (bBộ)');
  assert(!/skilll/.test(text), 'no doubled/growing letters (skilll/skillll)');
  return '3 rewrites';
});

check('applyRules: two DIFFERENT rules on one line both land correctly', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('Bộ 9 skill và # Lint 9 skills.') } });
  const res = applyRules(root, F, { check: false });
  assertEqual(res.failures, [], 'no failures');
  assertEqual(res.updates.length, 2, 'two updates');
  assertIncludes(readFileSync(join(root, 'README.md'), 'utf8'), `Bộ ${F.skills} skill và # Lint ${F.skills} skills.`, 'rewritten line');
  return '2 rules, 1 line';
});

check('applyRules: a second run is byte-identical and reports zero updates', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.') } });
  applyRules(root, F, { check: false });
  const afterFirst = readFileSync(join(root, 'README.md'), 'utf8');
  const second = applyRules(root, F, { check: false });
  assertEqual(second.updates, [], 'no updates on the idempotent run');
  assertEqual(second.failures, [], 'no failures on the idempotent run');
  assertEqual(readFileSync(join(root, 'README.md'), 'utf8'), afterFirst, 'byte-identical second run');
  return 'idempotent';
});

check('applyRules: --check reports structured drift and writes NOTHING', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.') } });
  const before = readFileSync(join(root, 'README.md'), 'utf8');
  const res = applyRules(root, F, { check: true });
  assertEqual(readFileSync(join(root, 'README.md'), 'utf8'), before, 'doc untouched in check mode');
  assertEqual(res.updates, [], 'no updates in check mode');
  assertEqual(res.failures.length, 2, 'two drift failures');
  const [first] = res.failures;
  assertEqual({ code: first.code, file: first.file, line: first.line, actual: first.actual, expected: first.expected }, {
    code: 'rule-skills', file: 'README.md', line: 6, actual: 9, expected: F.skills,
  }, 'structured failure');
  assertEqual(first.message, `ERROR[rule-skills]: README.md:6: canonical sentence says 9, facts say ${F.skills}`, 'exact message');
  return '2 failures, 0 writes';
});

check('applyRules: a vanished canonical sentence is missing-claim, not silence', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': 'No canonical numbers at all.\n' } });
  const res = applyRules(root, F, { check: true });
  const readmeRules = RULES.filter((r) => r.file === 'README.md').length;
  assertEqual(res.failures.length, readmeRules, 'one failure per README rule');
  assert(res.failures.every((f) => f.code === 'missing-claim'), 'all failures are missing-claim');
  assertEqual(res.missing.length, readmeRules, 'missing[] mirrors missing-claim failures');
  assertIncludes(res.failures[0].message, 'ERROR[missing-claim]: README.md: expected pattern', 'exact message');
  return `${readmeRules} missing claims`;
});

check('applyRules: a missing doc file is reported by name', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'AGENTS.md': null } });
  const res = applyRules(root, F, { check: true });
  const [failure] = res.failures.filter((f) => f.code === 'missing-file');
  assertEqual({ code: failure.code, file: failure.file }, { code: 'missing-file', file: 'AGENTS.md' }, 'missing file failure');
  assertEqual(failure.message, 'ERROR: AGENTS.md is missing', 'exact message');
  return 'ERROR: AGENTS.md is missing';
});

check('applyRules: an EMPTY file yields missing-claim, never a crash', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': '' } });
  const res = applyRules(root, F, { check: false });
  assert(res.failures.length > 0, 'empty file cannot satisfy any rule');
  assert(res.failures.every((f) => f.code === 'missing-claim'), 'all failures are missing-claim');
  assertEqual(readFileSync(join(root, 'README.md'), 'utf8'), '', 'empty file left empty');
  return `${res.failures.length} missing claims, no crash`;
});

check('applyRules: already-correct numbers produce no failure and no write', () => {
  const root = makeRoot();
  const res = applyRules(root, F, { check: false });
  assertEqual(res.failures, [], 'no failures');
  assertEqual(res.updates, [], 'no updates');
  assertEqual(readFileSync(join(root, 'README.md'), 'utf8'), readme(), 'doc unchanged');
  return 'no-op on consistent docs';
});

check('applyRules: Vietnamese/unicode text survives the rewrite byte-for-byte', () => {
  const planted = 'Ghi chú: ưu tiên — Bộ 9 skill (đã đo) ✓; không đổi 日本語 hay emoji 🚀.';
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra(planted) } });
  applyRules(root, F, { check: false });
  assertIncludes(readFileSync(join(root, 'README.md'), 'utf8'), planted.replace('Bộ 9 skill', `Bộ ${F.skills} skill`), 'diacritics/emoji preserved');
  return 'UTF-8 preserved';
});

check('applyRules: a --root path containing spaces works', () => {
  const root = join(TMP, 'root with spaces', 'nested dir');
  mkdirSync(join(root, 'docs', 'handoff'), { recursive: true });
  writeFileSync(join(root, 'README.md'), 'Bộ 9 skill.\n');
  const res = applyRules(root, F, { check: false });
  assert(res.updates.length >= 1, 'rewrote inside a spaced path');
  assertEqual(readFileSync(join(root, 'README.md'), 'utf8'), `Bộ ${F.skills} skill.\n`, 'rewritten bytes');
  return 'spaced root ok';
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. guard — the drift guard, pure + structured.
// ─────────────────────────────────────────────────────────────────────────────
check('guard: consistent docs report 0 drift and the real doc count', () => {
  const root = makeRoot();
  const res = guard(root, F);
  assertEqual(res.failures, [], 'no failures');
  assertEqual(res.drift, 0, 'drift 0');
  assertEqual(res.docsScanned, GUARD_DOCS.length, 'docs scanned');
  return `${res.docsScanned} docs scanned, 0 drift`;
});

check("guard: one drifted number fires that fact's error code only", () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'SKILL_THEME.md': 'We run 999 runtime assertions here.\n' } });
  const res = guard(root, F);
  assertEqual(res.failures.length, 1, 'exactly one failure');
  const [failure] = res.failures;
  assertEqual({ code: failure.code, doc: failure.doc, line: failure.line, value: failure.value, expected: failure.expected }, {
    code: 'drift-tests', doc: 'SKILL_THEME.md', line: 1, value: 999, expected: F.tests,
  }, 'structured drift');
  assertEqual(failure.message, `ERROR[drift-tests]: SKILL_THEME.md:1: "999 runtime assertions" says 999, facts say ${F.tests} (runtime assertions)`, 'exact message');
  return 'ERROR[drift-tests]';
});

check('guard: every fact has its own drift code (skills/evalCases/catalog/tests/pins)', () => {
  const root = makeRoot({
    docs: { ...consistentDocs(), 'SKILL_THEME.md': '41 skills | 42 eval cases | 43 catalog tokens | 44 assertions | 45 pins\n' },
  });
  const res = guard(root, F);
  assertEqual(
    res.failures.map((f) => f.code).sort(),
    ['drift-catalog', 'drift-evalCases', 'drift-pins', 'drift-skills', 'drift-tests'],
    'one code per fact',
  );
  return '5 distinct drift codes';
});

check('guard: a doc that states no required number fails with missing-<fact>', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'docs/handoff/latest.md': 'No numbers at all here.\n' } });
  const res = guard(root, F);
  const missing = res.failures.filter((f) => f.code.startsWith('missing-'));
  assertEqual(
    missing.map((f) => f.code).sort(),
    ['missing-catalog', 'missing-evalCases', 'missing-pins', 'missing-skills', 'missing-tests'],
    'all five required facts',
  );
  assertIncludes(missing[0].message, 'states no ', 'message names the absent claim');
  assertIncludes(missing[0].message, `quoting ${F[missing[0].fact]}`, 'message quotes the real fact');
  return `${missing.length} missing-fact failures`;
});

check('guard: a missing guard doc is reported by name', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'docs/handoff/latest.md': null } });
  const res = guard(root, F);
  assertEqual(res.failures.length, 1, 'single failure');
  assertEqual(
    { code: res.failures[0].code, doc: res.failures[0].doc, message: res.failures[0].message },
    { code: 'missing-doc', doc: 'docs/handoff/latest.md', message: 'ERROR: docs/handoff/latest.md is missing' },
    'missing doc failure',
  );
  return 'ERROR: <doc> is missing';
});

check('guard: non-claim numbers (97.5%, 15/15) are not drift', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'SKILL_THEME.md': 'heuristic 77/79 (97.5%) and 15/15 green\n' } });
  assertEqual(guard(root, F).failures, [], 'percentages/fractions are not claims');
  return '0 drift';
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. printReport — the one printing path; CLI text must stay byte-compatible.
// ─────────────────────────────────────────────────────────────────────────────
check('printReport prints the exact facts + drift-guard summary lines', () => {
  const out = [];
  const sink = { log: (m) => out.push(m), error: (m) => out.push(`ERR ${m}`) };
  const root = makeRoot();
  const total = printReport({ rules: applyRules(root, F, { check: false }), guard: guard(root, F) }, F, sink);
  assertEqual(total, 0, 'zero failures');
  assertEqual(
    out,
    [
      `facts: ${F.skills} skills | ${F.evalCases} eval cases | ~${F.catalog} catalog tokens | ${F.tests} runtime assertions | ${F.pins} rule pins`,
      `drift guard: ${GUARD_DOCS.length} docs scanned, 0 drift`,
    ],
    'summary lines',
  );
  return out[0];
});

check('applyRules: events replay updates/failures in emission order (merged-stream fidelity)', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readme({ skills: 9 }), 'AGENTS.md': null } });
  const res = applyRules(root, F, { check: true });
  assert(res.events.length > 0, 'events recorded');
  assertEqual(res.events.length, res.failures.length, 'one event per failure in check mode');
  // Missing-file for AGENTS.md is emitted when its rule is reached, i.e. after the README rules.
  const codes = res.events.map((e) => e.entry.code);
  assertEqual(codes.lastIndexOf('rule-skills') < codes.indexOf('missing-file'), true, 'README failures precede the AGENTS.md missing-file');
  const write = applyRules(makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('Bộ 9 skill.') } }), F, { check: false });
  assertEqual(write.events.map((e) => e.kind), ['update'], 'write mode emits the update event');
  return `${res.events.length} ordered events`;
});

check('printReport sends failures to stderr and counts them', () => {
  const out = [];
  const sink = { log: (m) => out.push(`OUT ${m}`), error: (m) => out.push(`ERR ${m}`) };
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readme({ skills: 9 }), 'SKILL_THEME.md': '999 runtime assertions\n' } });
  const total = printReport({ rules: applyRules(root, F, { check: true }), guard: guard(root, F) }, F, sink);
  assert(total > 0, 'counts failures');
  assert(out.some((l) => l.startsWith('ERR ERROR[rule-skills]')), 'rule drift on stderr');
  assert(out.some((l) => l.startsWith('ERR ERROR[drift-tests]')), 'guard drift on stderr');
  assert(out.every((l) => !l.startsWith('OUT ERROR[')), 'no ERROR lines on stdout');
  return `${total} failures routed to stderr`;
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. validateRoot / parseArgs — bad root and flag handling.
// ─────────────────────────────────────────────────────────────────────────────
check('validateRoot names the first missing required script', () => {
  const empty = join(TMP, 'not-a-repo');
  mkdirSync(empty, { recursive: true });
  assertEqual(validateRoot(empty), 'run-evals.mjs', 'first missing script');
  assertEqual(validateRoot(makeRoot({ skipScripts: ['test-state-manager.sh', 'check-rule-pins.py'] })), 'test-state-manager.sh', 'second missing script');
  assertEqual(validateRoot(makeRoot()), null, 'valid root');
  return 'missing-script detection';
});

check('parseArgs accepts --root <dir>, --root=<dir> and --check', () => {
  assertEqual(parseArgs(['--check', '--root', '/tmp/x']).root, '/tmp/x', 'space form');
  assertEqual(parseArgs(['--root=/tmp/y']).root, '/tmp/y', 'equals form');
  assertEqual(parseArgs(['--root=/tmp/y']).check, false, 'no --check');
  assertEqual(parseArgs(['--check']).root, REPO_ROOT, 'default root is the repo root');
  assertEqual(parseArgs(['--check']).check, true, '--check parsed');
  return 'flag parsing';
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. END-TO-END: the real CLI binary over a repo-shaped tree (real computeFacts,
//    real spawnSync, real stdout parsing). Stubs make each spawn cost milliseconds.
// ─────────────────────────────────────────────────────────────────────────────
check('E2E: CLI --check on a consistent repo-shaped tree exits 0 with the exact summary', () => {
  const root = makeRoot();
  const { status, stdout, stderr } = runCli(['--root', root, '--check']);
  assertEqual(status, 0, `exit code (stderr: ${stderr.slice(0, 300)})`);
  assertEqual(stderr, '', 'no stderr output');
  assertIncludes(stdout, `facts: ${F.skills} skills | ${F.evalCases} eval cases | ~${F.catalog} catalog tokens | ${F.tests} runtime assertions | ${F.pins} rule pins`, 'facts line');
  assertIncludes(stdout, `drift guard: ${GUARD_DOCS.length} docs scanned, 0 drift`, 'drift guard line');
  return 'exit 0, both summary lines';
});

check('E2E: CLI write mode rewrites the doc and prints the update line', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readmeWithExtra('Bộ 9 skill.') } });
  const { status, stdout, stderr } = runCli(['--root', root]);
  assertEqual(status, 0, `exit code (stderr: ${stderr.slice(0, 300)})`);
  assertEqual(stderr, '', 'no stderr output');
  assertEqual(stdout.split('\n')[0], `updated README.md: 9 -> ${F.skills} (skills)`, 'update line');
  assertIncludes(readFileSync(join(root, 'README.md'), 'utf8'), `Bộ ${F.skills} skill.`, 'rewritten doc');
  return `updated README.md: 9 -> ${F.skills} (skills)`;
});

check('E2E: CLI --check on planted drift exits 1 with both codes and the real tally', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readme({ skills: 9 }), 'SKILL_THEME.md': '999 runtime assertions\n' } });
  const before = readFileSync(join(root, 'README.md'), 'utf8');
  const { status, stdout, stderr } = runCli(['--root', root, '--check']);
  assertEqual(status, 1, 'exit code');
  assertIncludes(stderr, `ERROR[rule-skills]: README.md:1: canonical sentence says 9, facts say ${F.skills}`, 'rule drift code');
  assertIncludes(stderr, `ERROR[drift-tests]: SKILL_THEME.md:1: "999 runtime assertions" says 999, facts say ${F.tests}`, 'guard drift code');
  assertIncludes(stderr, 'ERROR: 7 documented number(s) drifted from the repo', 'tally line');
  assertIncludes(stdout, `drift guard: ${GUARD_DOCS.length} docs scanned, 4 drift`, 'guard summary still printed');
  assertEqual(readFileSync(join(root, 'README.md'), 'utf8'), before, '--check never writes');
  return 'exit 1 + both codes';
});

check('E2E: CLI bad --root exits 1 with ERROR[bad-root] naming the missing script', () => {
  const bogus = join(TMP, 'definitely-not-a-repo');
  const first = runCli(['--root', bogus, '--check']);
  assertEqual(first.status, 1, 'exit code for a nonexistent dir');
  assertEqual(first.stderr, `ERROR[bad-root]: ${bogus} is not a repository root — missing scripts/run-evals.mjs\n`, 'exact bad-root message');
  mkdirSync(bogus, { recursive: true });
  const second = runCli(['--root', bogus, '--check']);
  assertEqual(second.status, 1, 'exit code for an empty dir');
  assertIncludes(second.stderr, 'ERROR[bad-root]', 'bad-root on empty dir');
  return 'ERROR[bad-root]';
});

check('E2E: a failing child script is surfaced, not silently defaulted', () => {
  const root = makeRoot();
  writeFileSync(join(root, 'scripts', 'check-rule-pins.py'), 'import sys\nprint("rule pins: 5 checked, 1 error")\nsys.exit(1)\n');
  const { status, stderr } = runCli(['--root', root, '--check']);
  assertEqual(status, 1, 'exit code');
  assertIncludes(stderr, 'ERROR: python3 ', 'names the command');
  assertIncludes(stderr, 'exited 1', 'names the exit status');
  return 'child failure surfaced';
});

check('E2E: merged 2>&1 stream keeps rule failures ahead of the guard summary', () => {
  const root = makeRoot({ docs: { ...consistentDocs(), 'README.md': readme({ skills: 9 }), 'SKILL_THEME.md': '999 runtime assertions\n' } });
  const r = spawnSync(process.execPath, [SCRIPT, '--root', root, '--check'], { encoding: 'utf8' });
  const merged = `${r.stdout}${r.stderr}`.split('\n');
  const ruleAt = merged.findIndex((l) => l.startsWith('ERROR[rule-skills]'));
  const factsAt = merged.findIndex((l) => l.startsWith('facts: '));
  const guardSummaryAt = merged.findIndex((l) => l.startsWith('drift guard: '));
  const tallyAt = merged.findIndex((l) => /^ERROR: \d+ documented number\(s\) drifted from the repo$/.test(l));
  assert(ruleAt !== -1, 'rule failure present');
  assert(guardSummaryAt > factsAt, 'facts line precedes the drift summary');
  assert(tallyAt > guardSummaryAt, 'tally is the last line');
  return 'ordered: rule failures, facts, drift guard, tally';
});

// ─────────────────────────────────────────────────────────────────────────────
// 6b. REAL INPUT INTEGRATION: the real CLI against a CHEAP targeted copy of this
//     repo (real skills/, real run-evals.mjs, real check-rule-pins.py, real docs).
//     Only test-state-manager.sh is stubbed — it is the 4.3s child and its own suite
//     owns it — so this proves the assembled CLI + real computeFacts on real,
//     hand-written docs without paying for 700 child processes. Facts are READ from
//     the copy's own scripts, never hardcoded, so the case survives doc churn.
// ─────────────────────────────────────────────────────────────────────────────
check('REAL COPY: CLI --check/--write on a targeted repo copy agrees with real facts', () => {
  const copy = join(TMP, 'real-copy');
  mkdirSync(copy, { recursive: true });
  for (const entry of ['scripts', 'skills', 'docs', 'standards', 'templates', 'runtime-templates', 'README.md', 'AGENTS.md', 'NEW_PROJECT_SETUP.md', 'SKILL_THEME.md']) {
    const from = join(REPO_ROOT, entry);
    if (!existsSync(from)) continue;
    // One retry: a concurrent writer touching a file mid-copy is a transient ENOENT, not a
    // behaviour change, and this case must not go red for someone else's in-flight edit.
    try {
      cpSync(from, join(copy, entry), { recursive: true });
    } catch {
      cpSync(from, join(copy, entry), { recursive: true });
    }
  }
  // The one expensive child: keep its real output SHAPE, skip its 700 child processes.
  writeFileSync(join(copy, 'scripts', 'test-state-manager.sh'), '#!/usr/bin/env bash\necho "state-manager tests: 4242 passed, 0 failed"\n');

  const first = runCli(['--root', copy]);
  assertEqual(first.status, 0, `write-mode exit (stderr: ${first.stderr.slice(0, 400)})`);
  const factsLine = first.stdout.split('\n').find((l) => l.startsWith('facts: '));
  assert(factsLine, 'write mode prints the facts line');
  // Real computeFacts: real skills/ count (15), real eval cases + catalog from the real
  // run-evals.mjs, real rule pins from the real check-rule-pins.py, stubbed assertion count.
  const parsed = factsLine.match(/^facts: (\d+) skills \| (\d+) eval cases \| ~(\d+) catalog tokens \| (\d+) runtime assertions \| (\d+) rule pins$/);
  assert(parsed, `facts line matches the documented shape exactly, got ${JSON.stringify(factsLine)}`);
  const [, skills, evalCases, catalog, tests, pins] = parsed.map(Number);
  assertEqual(tests, 4242, 'runtime assertions came from the stubbed child');
  assert(skills > 0 && evalCases > 0 && catalog > 0 && pins > 0, 'every other fact was computed for real');
  assertEqual(
    readFileSync(join(copy, 'README.md'), 'utf8').includes(`${evalCases} eval cases`),
    true,
    'write mode synced README to the REAL eval-case count',
  );
  // Second write run must change no canonical sentence. (The real docs may still carry a
  // drift-guard-only shorthand claim — e.g. "85 cases" — that no RULES sentence owns, so the
  // assertion is "no rule rewrites left", not "the whole repo is drift-free": that end state
  // belongs to the repo's own `--check` gate, not to a copy with a stubbed child count.)
  const second = runCli(['--root', copy]);
  assertEqual(second.status, 0, 'idempotent write-mode exit');
  assertEqual(second.stdout.split('\n').filter((l) => l.startsWith('updated ')), [], 'second write run rewrites nothing');
  const checked = runCli(['--root', copy, '--check']);
  assertEqual(
    checked.stderr.split('\n').filter((l) => l.startsWith('ERROR[rule-')),
    [],
    'post-sync --check reports no canonical-sentence drift',
  );
  assertIncludes(checked.stdout, 'drift guard: 5 docs scanned, ', 'drift guard summary still printed');
  return factsLine.slice('facts: '.length);
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. OPTIONAL (--real-repo): the actual repo through the actual children.
//    Costs one test-state-manager.sh run (~4-5s), so it is NOT part of the fast gate;
//    CI already gates this path via `node scripts/sync-facts.mjs --check`.
// ─────────────────────────────────────────────────────────────────────────────
if (REAL_REPO) {
  check('REAL: CLI --check on this checkout exits 0 with 0 drift', () => {
    const { status, stdout, stderr } = runCli(['--check']);
    assertEqual(status, 0, `exit code (stderr: ${stderr.slice(0, 500)})`);
    assertIncludes(stdout, 'facts: ', 'facts line');
    assertIncludes(stdout, 'drift guard: 5 docs scanned, 0 drift', 'drift guard line');
    return stdout.split('\n')[0];
  });
}

// ─────────────────────────────────────────────────────────────────────────────
try {
  rmSync(TMP, { recursive: true, force: true });
} catch {
  /* best effort */
}

const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
console.log(`sync-facts tests: ${passed} passed, ${failed} failed`);
console.log(`sync-facts tests elapsed: ${(elapsedMs / 1000).toFixed(2)}s`);
process.exit(failed === 0 ? 0 : 1);
