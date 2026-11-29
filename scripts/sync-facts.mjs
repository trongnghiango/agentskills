#!/usr/bin/env node
/**
 * sync-facts.mjs — keep the numbers quoted in docs equal to the repository's real numbers.
 *
 * Facts are computed, never hand-maintained:
 *   skills       = directories under skills/ with a SKILL.md
 *   eval cases   = parsed by scripts/run-evals.mjs
 *   catalog      = token estimate printed by scripts/run-evals.mjs
 *   tests        = passed assertions printed by scripts/test-state-manager.sh
 *
 * Usage:
 *   node scripts/sync-facts.mjs          # rewrite the doc numbers
 *   node scripts/sync-facts.mjs --check  # fail when a doc number drifts (CI)
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

const RULES = [
  { file: 'README.md', pattern: /Bộ (\d+) skill/g, fact: 'skills' },
  { file: 'README.md', pattern: /# (\d+) bài test/g, fact: 'tests' },
  { file: 'README.md', pattern: /Chạy (\d+) tests/g, fact: 'tests' },
  { file: 'AGENTS.md', pattern: /(\d+) assertions/g, fact: 'tests' },
  { file: 'NEW_PROJECT_SETUP.md', pattern: /Bộ (\d+) skill/g, fact: 'skills' },
];

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`ERROR: ${cmd} ${args.join(' ')} exited ${r.status}`);
    process.exit(1);
  }
  return `${r.stdout || ''}${r.stderr || ''}`;
}

function countSkills() {
  return readdirSync(join(ROOT, 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(ROOT, 'skills', e.name, 'SKILL.md'))).length;
}

function facts() {
  const evals = run(process.execPath, ['scripts/run-evals.mjs']);
  const evalCases = Number((evals.match(/eval cases: (\d+)/) || [])[1]);
  const catalog = Number((evals.match(/catalog: ~(\d+) tokens/) || [])[1]);
  const testsOut = run('bash', ['scripts/test-state-manager.sh']);
  const tests = Number((testsOut.match(/(\d+) passed/) || [])[1]);
  if (!evalCases || !catalog || !tests) {
    console.error('ERROR: could not read facts from the check scripts');
    process.exit(1);
  }
  return { skills: countSkills(), evalCases, catalog, tests };
}

const f = facts();
let failures = 0;
for (const rule of RULES) {
  const path = join(ROOT, rule.file);
  if (!existsSync(path)) {
    console.error(`ERROR: ${rule.file} is missing`);
    failures++;
    continue;
  }
  const text = readFileSync(path, 'utf8');
  const matches = [...text.matchAll(rule.pattern)];
  if (matches.length === 0) {
    console.error(`ERROR: ${rule.file}: expected pattern ${rule.pattern} not found`);
    failures++;
    continue;
  }
  for (const m of matches) {
    const actual = Number(m[1]);
    if (actual === f[rule.fact]) continue;
    if (check) {
      const line = text.slice(0, m.index).split('\n').length;
      console.error(`ERROR: ${rule.file}:${line}: says ${actual}, facts say ${f[rule.fact]}`);
      failures++;
    } else {
      const next = m[0].replace(String(actual), String(f[rule.fact]));
      writeFileSync(path, text.replace(m[0], next), 'utf8');
      console.log(`updated ${rule.file}: ${actual} -> ${f[rule.fact]}`);
    }
  }
}

console.log(
  `facts: ${f.skills} skills | ${f.evalCases} eval cases | ~${f.catalog} catalog tokens | ${f.tests} runtime assertions`,
);
if (check && failures) process.exit(1);
