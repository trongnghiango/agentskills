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
 * Facts are computed, never hand-maintained (`computeFacts` is the ONLY function that shells out):
 *   skills           = directories under skills/ that contain a SKILL.md
 *   eval cases       = `eval cases: N` printed by scripts/run-evals.mjs
 *   catalog tokens   = `catalog: ~N tokens` printed by scripts/run-evals.mjs
 *   runtime asserts  = `N passed` printed by scripts/test-state-manager.sh
 *   rule pins        = `rule pins: N checked, 0 error` printed by scripts/check-rule-pins.py
 *
 * Dual shape (same pattern as scripts/run-evals.mjs): this file is BOTH the CLI and an ES module.
 * Every rule/guard helper is pure and takes `root` + an explicit `facts` object, so
 * `scripts/test-sync-facts.mjs` can assert on structure without spawning anything. Importing the
 * module has no side effects and shells out to nothing; `main()` only runs when invoked directly.
 *
 * Usage:
 *   node scripts/sync-facts.mjs              # rewrite the RULES numbers + print the facts line
 *   node scripts/sync-facts.mjs --check      # exit 1 when any documented number drifted (CI)
 *   node scripts/sync-facts.mjs --root <dir> # run against another repo copy (used by fixtures)
 *
 * Exit codes: 0 = docs match the repo, 1 = drift (or a check script failed / facts unreadable).
 */
import { readFileSync, readdirSync, existsSync, writeFileSync, realpathSync } from 'node:fs';
import { join, dirname, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = join(HERE, '..');

/** Files a usable --root must carry: computeFacts shells out to exactly these. */
export const REQUIRED_SCRIPTS = ['run-evals.mjs', 'test-state-manager.sh', 'check-rule-pins.py'];

/** Sentences that canonically state a fact. Write mode rewrites them; --check reports drift. */
export const RULES = [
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
export const GUARD_DOCS = [
  'README.md',
  'AGENTS.md',
  'NEW_PROJECT_SETUP.md',
  'SKILL_THEME.md',
  'docs/handoff/latest.md',
];

export const REQUIRED = [
  { file: 'README.md', facts: ['skills', 'evalCases', 'catalog', 'tests', 'pins'] },
  { file: 'AGENTS.md', facts: ['tests'] },
  { file: 'NEW_PROJECT_SETUP.md', facts: ['skills'] },
  { file: 'docs/handoff/latest.md', facts: ['skills', 'evalCases', 'catalog', 'tests', 'pins'] },
];

export const FACT_LABEL = {
  skills: 'skills',
  evalCases: 'eval cases',
  catalog: 'catalog tokens',
  tests: 'runtime assertions',
  pins: 'rule pins',
};

/**
 * A bare `<number> <keyword>` claim. Numeric forms that are not claims (`15/15`, `77/79 (97.5%)`,
 * years, versions) never match because the keyword must follow the number directly.
 */
export function claimPattern() {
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

export function factOfKeyword(keyword) {
  return FACT_OF_KEYWORD[String(keyword).toLowerCase().replace(/\s+/g, ' ')] || null;
}

/** Scan one document for bare numeric claims; returns [{fact, value, line, snippet}] . */
export function scanClaims(text) {
  const claims = [];
  for (const m of String(text ?? '').matchAll(claimPattern())) {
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

/**
 * A failure raised by a child script (or by facts that could not be parsed). Carries the exact
 * stderr text the CLI must reproduce, instead of calling process.exit() deep inside a helper.
 */
export class SyncFactsError extends Error {
  constructor(message, detail = '') {
    super(message);
    this.name = 'SyncFactsError';
    this.detail = detail;
  }
}

function shellOut(cmd, args, root) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' });
  if (r.error) throw new SyncFactsError(`ERROR: could not run ${cmd}: ${r.error.message}`);
  if (r.status !== 0) {
    throw new SyncFactsError(
      `ERROR: ${cmd} ${args.join(' ')} exited ${r.status}`,
      `${r.stdout || ''}${r.stderr || ''}`,
    );
  }
  return `${r.stdout || ''}${r.stderr || ''}`;
}

/** Directories under <root>/skills that contain a SKILL.md. Pure read, no shell-out. */
export function countSkills(root) {
  const dir = join(root, 'skills');
  if (!existsSync(dir)) throw new SyncFactsError(`ERROR: không tìm thấy thư mục skills/ trong root: ${root}`);
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))).length;
}

export function readRulePins(root) {
  const out = shellOut('python3', [join(root, 'scripts', 'check-rule-pins.py')], root);
  const m = out.match(/rule pins: (\d+) checked, (\d+) error/);
  if (!m) throw new SyncFactsError('ERROR: check-rule-pins.py did not print "rule pins: N checked, M error"');
  const pins = Number(m[1]);
  const errors = Number(m[2]);
  if (!pins || errors !== 0) {
    throw new SyncFactsError(
      `ERROR: rule pins reported ${pins} checked / ${errors} error — refusing to quote an unverified pin count`,
    );
  }
  return pins;
}

/** The ONLY function that shells out. Everything else takes the returned facts object. */
export function computeFacts(root = DEFAULT_ROOT) {
  const evals = shellOut(process.execPath, [join(root, 'scripts', 'run-evals.mjs')], root);
  const evalCases = Number((evals.match(/eval cases: (\d+)/) || [])[1]);
  const catalog = Number((evals.match(/catalog: ~(\d+) tokens/) || [])[1]);
  const testsOut = shellOut('bash', [join(root, 'scripts', 'test-state-manager.sh')], root);
  const tests = Number((testsOut.match(/(\d+) passed/) || [])[1]);
  const pins = readRulePins(root);
  if (!evalCases || !catalog || !tests) throw new SyncFactsError(FACTS_UNREADABLE);
  return { skills: countSkills(root), evalCases, catalog, tests, pins };
}

/** Historical wording for "the check scripts did not yield parsable numbers" (CI may quote it). */
export const FACTS_UNREADABLE = 'ERROR: could not read facts from the check scripts';

/**
 * Sync / verify the RULES sentences against an explicit facts object.
 *
 * Returns { failures, updates, missing, events }: failures carry a stable `code`
 * (`rule-<fact>` | `missing-claim` | `missing-file`), updates carry the exact message the CLI
 * prints in write mode, missing is the subset of failures caused by a vanished sentence, and
 * `events` replays both in the ORIGINAL emission order (rule by rule, matches reversed) so the
 * CLI keeps its old interleaving of stdout and stderr byte-for-byte, not only per stream.
 * Never prints and never computes facts, so tests assert on structure only.
 */
export function applyRules(root, facts, { check = false } = {}) {
  const failures = [];
  const updates = [];
  const missing = [];
  const events = [];
  const factLabels = FACT_LABEL;
  for (const rule of RULES) {
    const path = join(root, rule.file);
    if (!existsSync(path)) {
      const entry = { code: 'missing-file', file: rule.file, fact: rule.fact, message: `ERROR: ${rule.file} is missing` };
      failures.push(entry);
      events.push({ kind: 'failure', entry });
      continue;
    }
    let text = readFileSync(path, 'utf8');
    let dirty = false;
    const matches = [...text.matchAll(rule.pattern)];
    if (matches.length === 0) {
      const entry = {
        code: 'missing-claim',
        file: rule.file,
        fact: rule.fact,
        pattern: String(rule.pattern),
        message: `ERROR[missing-claim]: ${rule.file}: expected pattern ${rule.pattern} not found`,
      };
      failures.push(entry);
      missing.push(entry);
      events.push({ kind: 'failure', entry });
      continue;
    }
    // Rewrite from the END backwards. A number can change width ("9" -> "15"), so every
    // edit shifts the offsets of everything after it; splicing left-to-right with the
    // pre-edit `m.index` corrupts the text (it ate a space and duplicated a letter).
    for (const m of [...matches].reverse()) {
      const actual = Number(m[1]);
      if (actual === facts[rule.fact]) continue;
      if (check) {
        const line = text.slice(0, m.index).split('\n').length;
        const failure = {
          code: `rule-${rule.fact}`,
          file: rule.file,
          line,
          fact: rule.fact,
          actual,
          expected: facts[rule.fact],
          message: `ERROR[rule-${rule.fact}]: ${rule.file}:${line}: canonical sentence says ${actual}, facts say ${facts[rule.fact]}`,
        };
        failures.push(failure);
        events.push({ kind: 'failure', entry: failure });
      } else {
        // Replace only the captured digit run, keeping the rest of the sentence byte-identical.
        const digitAt = m[1].length ? m[0].indexOf(m[1]) : 0;
        const next = m[0].slice(0, digitAt) + String(facts[rule.fact]) + m[0].slice(digitAt + m[1].length);
        const line = text.slice(0, m.index).split('\n').length;
        const updated = text.slice(0, m.index) + next + text.slice(m.index + m[0].length);
        text = updated;
        dirty = true;
        const update = {
          file: rule.file,
          line,
          fact: rule.fact,
          actual,
          expected: facts[rule.fact],
          message: `updated ${rule.file}: ${actual} -> ${facts[rule.fact]} (${factLabels[rule.fact]})`,
        };
        updates.push(update);
        events.push({ kind: 'update', entry: update });
      }
    }
    if (!check && dirty) writeFileSync(path, text, 'utf8');
  }
  return { failures, updates, missing, events, rulesChecked: RULES.length };
}

/**
 * Drift guard: every bare numeric claim in GUARD_DOCS must equal the computed fact, and docs that
 * claim to state a fact must still contain at least one canonical claim for it. One error code per
 * fact (`ERROR[drift-pins]`, ...) so a planted fixture proves each detector fires on its own.
 *
 * Returns { failures, docsScanned, drift }. Pure: takes root + facts, never prints.
 */
export function guard(root, facts) {
  const failures = [];
  for (const doc of GUARD_DOCS) {
    const path = join(root, doc);
    if (!existsSync(path)) {
      failures.push({ code: 'missing-doc', doc, message: `ERROR: ${doc} is missing` });
      continue;
    }
    const text = readFileSync(path, 'utf8');
    const claims = scanClaims(text);
    for (const c of claims) {
      if (c.value === facts[c.fact]) continue;
      failures.push({
        code: `drift-${c.fact}`,
        doc,
        line: c.line,
        fact: c.fact,
        value: c.value,
        expected: facts[c.fact],
        snippet: c.snippet,
        message: `ERROR[drift-${c.fact}]: ${doc}:${c.line}: "${c.snippet}" says ${c.value}, facts say ${facts[c.fact]} (${FACT_LABEL[c.fact]})`,
      });
    }
    const required = REQUIRED.find((r) => r.file === doc);
    if (!required) continue;
    for (const fact of required.facts) {
      if (claims.some((c) => c.fact === fact)) continue;
      failures.push({
        code: `missing-${fact}`,
        doc,
        fact,
        message: `ERROR[missing-${fact}]: ${doc}: states no ${FACT_LABEL[fact]} number; add a sentence quoting ${facts[fact]} (${FACT_LABEL[fact]})`,
      });
    }
  }
  return { failures, docsScanned: GUARD_DOCS.length, drift: failures.length };
}

/**
 * Print the CLI report (updates on stdout, failures on stderr) and return the total failure count.
 * This is the only printing path; the pure helpers above stay silent so tests never parse stdout.
 */
export function printReport({ rules, guard: guardResult }, facts, out = console) {
  // Replay in emission order so a merged `2>&1` stream matches the pre-refactor CLI exactly.
  // `events` is absent only for hand-built result objects; fall back to updates-then-failures.
  const events = rules.events ?? [
    ...rules.updates.map((entry) => ({ kind: 'update', entry })),
    ...rules.failures.map((entry) => ({ kind: 'failure', entry })),
  ];
  for (const { kind, entry } of events) (kind === 'update' ? out.log : out.error)(entry.message);
  for (const failure of guardResult.failures) out.error(failure.message);
  out.log(
    `facts: ${facts.skills} skills | ${facts.evalCases} eval cases | ~${facts.catalog} catalog tokens | ${facts.tests} runtime assertions | ${facts.pins} rule pins`,
  );
  out.log(`drift guard: ${guardResult.docsScanned} docs scanned, ${guardResult.drift} drift`);
  return rules.failures.length + guardResult.failures.length;
}

/** Return the first missing required script, or null when <root> is a repository root. */
export function validateRoot(root) {
  for (const s of REQUIRED_SCRIPTS) {
    if (!existsSync(join(root, 'scripts', s))) return s;
  }
  return null;
}

export function parseArgs(argv = process.argv.slice(2)) {
  const value = (flag) => {
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === flag) return argv[i + 1] ?? '';
      if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
    }
    return null;
  };
  const rootArg = value('--root');
  return {
    root: resolve(
      rootArg === null || rootArg === '' ? DEFAULT_ROOT : isAbsolute(rootArg) ? rootArg : resolve(process.cwd(), rootArg),
    ),
    check: argv.includes('--check'),
  };
}

/** CLI entrypoint. Returns 0/1 instead of calling process.exit so it stays testable. */
export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const missingScript = validateRoot(opts.root);
  if (missingScript) {
    console.error(`ERROR[bad-root]: ${opts.root} is not a repository root — missing scripts/${missingScript}`);
    return 1;
  }
  let facts;
  try {
    facts = computeFacts(opts.root);
  } catch (err) {
    if (!(err instanceof SyncFactsError)) throw err;
    console.error(err.message === FACTS_UNREADABLE ? FACTS_UNREADABLE : err.message);
    if (err.detail) process.stderr.write(err.detail);
    return 1;
  }
  const rules = applyRules(opts.root, facts, { check: opts.check });
  const guardResult = guard(opts.root, facts);
  const failures = printReport({ rules, guard: guardResult }, facts);
  if (opts.check && failures) {
    console.error(`ERROR: ${failures} documented number(s) drifted from the repo`);
    return 1;
  }
  return 0;
}

const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (invokedDirectly) process.exit(main());
