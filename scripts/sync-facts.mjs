#!/usr/bin/env node
/**
 * sync-facts.mjs — keep every number quoted in the docs equal to the repository's real numbers.
 *
 * Two independent mechanisms, both offline (node core + python3 + bash only, no network, no deps):
 *
 *   1. RULES — documented sentences that canonically state a fact. Write mode rewrites the
 *      number inside them; `--check` fails when it drifted.
 *   2. DRIFT GUARD — scans the docs for *any other* number sitting next to a fact keyword
 *      (`skill(s) | eval case(s)/cases | token(s) | assertion(s) | test(s) | pin(s)`) and fails
 *      with a distinct error code per fact when that bare number disagrees with the computed
 *      fact. This is what catches hand-written statistics that no RULES sentence covers.
 *
 * Facts are computed, never hand-maintained:
 *   skills           = directories under skills/ that contain a SKILL.md
 *   eval cases       = `eval cases: N` printed by scripts/run-evals.mjs
 *   catalog tokens   = `catalog: ~N tokens` printed by scripts/run-evals.mjs
 *   runtime asserts  = `N passed` printed by scripts/test-state-manager.sh
 *   rule pins        = `rule pins: N checked, 0 error` printed by scripts/check-rule-pins.py
 *
 * Usage:
 *   node scripts/sync-facts.mjs              # rewrite the RULES numbers + print the facts line
 *   node scripts/sync-facts.mjs --check      # exit 1 when any documented number drifted (CI)
 *   node scripts/sync-facts.mjs --root <dir> # run against another repo copy (used by fixtures)
 *
 * Exit codes: 0 = docs match the repo, 1 = drift (or a check script failed / facts unreadable).
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = join(HERE, '..');

function argValue(flag) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === flag) return argv[i + 1] ?? '';
    if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
  }
  return null;
}

const rootArg = argValue('--root');
const ROOT = resolve(
  rootArg === null || rootArg === '' ? DEFAULT_ROOT : isAbsolute(rootArg) ? rootArg : resolve(process.cwd(), rootArg),
);
const check = process.argv.includes('--check');

const REQUIRED_SCRIPTS = ['run-evals.mjs', 'test-state-manager.sh', 'check-rule-pins.py'];
for (const s of REQUIRED_SCRIPTS) {
  const p = join(ROOT, 'scripts', s);
  if (!existsSync(p)) {
    fail(`ERROR[bad-root]: ${ROOT} is not a repository root — missing scripts/${s}`);
    process.exit(1);
  }
}

/** Sentences that canonically state a fact. Write mode rewrites them; --check reports drift. */
const RULES = [
  { file: 'README.md', pattern: /Bộ (\d+) skill/g, fact: 'skills' },
  { file: 'README.md', pattern: /# (\d+) skill độc lập/g, fact: 'skills' },
  { file: 'README.md', pattern: /# Lint (\d+) skills/g, fact: 'skills' },
  { file: 'README.md', pattern: /# (\d+) bài test/g, fact: 'tests' },
  { file: 'README.md', pattern: /(\d+) eval cases/g, fact: 'evalCases' },
  { file: 'README.md', pattern: /~(\d+) catalog tokens/g, fact: 'catalog' },
  { file: 'README.md', pattern: /(\d+) runtime assertions/g, fact: 'tests' },
  { file: 'README.md', pattern: /(\d+) rule pins/g, fact: 'pins' },
  { file: 'AGENTS.md', pattern: /(\d+) assertions/g, fact: 'tests' },
  { file: 'NEW_PROJECT_SETUP.md', pattern: /Bộ (\d+) skill/g, fact: 'skills' },
  { file: 'NEW_PROJECT_SETUP.md', pattern: /toàn bộ (\d+) skill/g, fact: 'skills' },
  { file: 'docs/handoff/latest.md', pattern: /(\d+) host-agnostic skills/g, fact: 'skills' },
  { file: 'docs/handoff/latest.md', pattern: /(\d+) eval cases/g, fact: 'evalCases' },
  { file: 'docs/handoff/latest.md', pattern: /~(\d+) catalog tokens/g, fact: 'catalog' },
  { file: 'docs/handoff/latest.md', pattern: /(\d+) runtime assertions/g, fact: 'tests' },
  { file: 'docs/handoff/latest.md', pattern: /(\d+) rule pins/g, fact: 'pins' },
];

/**
 * Files the drift guard scans. Every doc listed in REQUIRED must exist and must state the facts
 * it claims to state, so "the sentence disappeared" is a failure too — not only "the number moved".
 */
const GUARD_DOCS = [
  'README.md',
  'AGENTS.md',
  'NEW_PROJECT_SETUP.md',
  'SKILL_THEME.md',
  'docs/handoff/latest.md',
];

const REQUIRED = [
  { file: 'README.md', facts: ['skills', 'evalCases', 'catalog', 'tests', 'pins'] },
  { file: 'AGENTS.md', facts: ['tests'] },
  { file: 'NEW_PROJECT_SETUP.md', facts: ['skills'] },
  { file: 'docs/handoff/latest.md', facts: ['skills', 'evalCases', 'catalog', 'tests', 'pins'] },
];

/**
 * A bare `<number> <keyword>` claim. Numeric forms that are not claims (`15/15`, `77/79 (97.5%)`,
 * years, versions) never match because the keyword must follow the number directly.
 */
function claimPattern() {
  return /(?<![0-9A-Za-z/.])(?:Bộ\s+)?(\d+)\s+(?:(?:catalog|runtime|rule)\s+)?(skills?(?![A-Za-z])|eval\s+cases?(?![A-Za-z])|cases?(?![A-Za-z])|tokens?(?![A-Za-z])|assertions?(?![A-Za-z])|tests?(?![A-Za-z])|pins?(?![A-Za-z]))/gi;
}

const FACT_OF_KEYWORD = {
  skill: 'skills',
  skills: 'skills',
  'eval case': 'evalCases',
  'eval cases': 'evalCases',
  case: 'evalCases',
  cases: 'evalCases',
  token: 'catalog',
  tokens: 'catalog',
  assertion: 'tests',
  assertions: 'tests',
  test: 'tests',
  tests: 'tests',
  pin: 'pins',
  pins: 'pins',
};

function factOfKeyword(keyword) {
  return FACT_OF_KEYWORD[String(keyword).toLowerCase().replace(/\s+/g, ' ')] || null;
}

/** Scan one document for bare numeric claims; returns [{fact, value, line, snippet}] . */
export function scanClaims(text) {
  const claims = [];
  for (const m of text.matchAll(claimPattern())) {
    const fact = factOfKeyword(m[2]);
    if (!fact) continue;
    claims.push({
      fact,
      value: Number(m[1]),
      line: text.slice(0, m.index).split('\n').length,
      snippet: m[0].replace(/\s+/g, ' ').trim(),
    });
  }
  return claims;
}

function fail(msg) {
  console.error(msg);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  if (r.error) {
    fail(`ERROR: could not run ${cmd}: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) {
    fail(`ERROR: ${cmd} ${args.join(' ')} exited ${r.status}`);
    if (r.stdout) process.stderr.write(String(r.stdout));
    if (r.stderr) process.stderr.write(String(r.stderr));
    process.exit(1);
  }
  return `${r.stdout || ''}${r.stderr || ''}`;
}

function countSkills() {
  const dir = join(ROOT, 'skills');
  if (!existsSync(dir)) {
    fail(`ERROR: không tìm thấy thư mục skills/ trong root: ${ROOT}`);
    process.exit(1);
  }
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))).length;
}

function readRulePins() {
  const out = run('python3', [join(ROOT, 'scripts', 'check-rule-pins.py')]);
  const m = out.match(/rule pins: (\d+) checked, (\d+) error/);
  if (!m) {
    fail('ERROR: check-rule-pins.py did not print "rule pins: N checked, M error"');
    process.exit(1);
  }
  const pins = Number(m[1]);
  const errors = Number(m[2]);
  if (!pins || errors !== 0) {
    fail(`ERROR: rule pins reported ${pins} checked / ${errors} error — refusing to quote an unverified pin count`);
    process.exit(1);
  }
  return pins;
}

function facts() {
  const evals = run(process.execPath, [join(ROOT, 'scripts', 'run-evals.mjs')]);
  const evalCases = Number((evals.match(/eval cases: (\d+)/) || [])[1]);
  const catalog = Number((evals.match(/catalog: ~(\d+) tokens/) || [])[1]);
  const testsOut = run('bash', [join(ROOT, 'scripts', 'test-state-manager.sh')]);
  const tests = Number((testsOut.match(/(\d+) passed/) || [])[1]);
  const pins = readRulePins();
  if (!evalCases || !catalog || !tests) {
    fail('ERROR: could not read facts from the check scripts');
    process.exit(1);
  }
  return { skills: countSkills(), evalCases, catalog, tests, pins };
}

const FACT_LABEL = {
  skills: 'skills',
  evalCases: 'eval cases',
  catalog: 'catalog tokens',
  tests: 'runtime assertions',
  pins: 'rule pins',
};

/** Sync / verify the RULES sentences. Returns the number of drift failures. */
function applyRules(f) {
  let failures = 0;
  for (const rule of RULES) {
    const path = join(ROOT, rule.file);
    if (!existsSync(path)) {
      fail(`ERROR: ${rule.file} is missing`);
      failures++;
      continue;
    }
    let text = readFileSync(path, 'utf8');
    const matches = [...text.matchAll(rule.pattern)];
    if (matches.length === 0) {
      fail(`ERROR[missing-claim]: ${rule.file}: expected pattern ${rule.pattern} not found`);
      failures++;
      continue;
    }
    // Rewrite from the END backwards. A number can change width ("9" -> "15"), so every
    // edit shifts the offsets of everything after it; splicing left-to-right with the
    // pre-edit `m.index` corrupts the text (it ate a space and duplicated a letter).
    for (const m of [...matches].reverse()) {
      const actual = Number(m[1]);
      if (actual === f[rule.fact]) continue;
      if (check) {
        const line = text.slice(0, m.index).split('\n').length;
        fail(`ERROR[rule-${rule.fact}]: ${rule.file}:${line}: canonical sentence says ${actual}, facts say ${f[rule.fact]}`);
        failures++;
      } else {
        // Replace only the captured digit run, keeping the rest of the sentence byte-identical.
        const next = m[0].slice(0, m[1].length ? m[0].indexOf(m[1]) : 0)
          + String(f[rule.fact])
          + m[0].slice((m[1].length ? m[0].indexOf(m[1]) : 0) + m[1].length);
        const updated = text.slice(0, m.index) + next + text.slice(m.index + m[0].length);
        writeFileSync(path, updated, 'utf8');
        text = updated;
        console.log(`updated ${rule.file}: ${actual} -> ${f[rule.fact]} (${FACT_LABEL[rule.fact]})`);
      }
    }
  }
  return failures;
}

/**
 * Drift guard: every bare numeric claim in GUARD_DOCS must equal the computed fact, and docs that
 * claim to state a fact must still contain at least one canonical claim for it. One error code per
 * fact (`ERROR[drift-pins]`, ...) so a planted fixture proves each detector fires on its own.
 */
function guard(f) {
  let failures = 0;
  for (const doc of GUARD_DOCS) {
    const path = join(ROOT, doc);
    if (!existsSync(path)) {
      fail(`ERROR: ${doc} is missing`);
      failures++;
      continue;
    }
    const text = readFileSync(path, 'utf8');
    const claims = scanClaims(text);
    for (const c of claims) {
      if (c.value === f[c.fact]) continue;
      fail(
        `ERROR[drift-${c.fact}]: ${doc}:${c.line}: "${c.snippet}" says ${c.value}, facts say ${f[c.fact]} (${FACT_LABEL[c.fact]})`,
      );
      failures++;
    }
    const required = REQUIRED.find((r) => r.file === doc);
    if (!required) continue;
    for (const fact of required.facts) {
      if (claims.some((c) => c.fact === fact)) continue;
      fail(
        `ERROR[missing-${fact}]: ${doc}: states no ${FACT_LABEL[fact]} number; add a sentence quoting ${f[fact]} (${FACT_LABEL[fact]})`,
      );
      failures++;
    }
  }
  return failures;
}

const f = facts();
const ruleFailures = applyRules(f);
const guardFailures = guard(f);

console.log(
  `facts: ${f.skills} skills | ${f.evalCases} eval cases | ~${f.catalog} catalog tokens | ${f.tests} runtime assertions | ${f.pins} rule pins`,
);
console.log(`drift guard: ${GUARD_DOCS.length} docs scanned, ${guardFailures} drift`);

const failures = ruleFailures + guardFailures;
if (check && failures) {
  console.error(`ERROR: ${failures} documented number(s) drifted from the repo`);
  process.exit(1);
}
