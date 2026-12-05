#!/usr/bin/env node
/**
 * test-run-evals.mjs — self-test for the run-evals heuristic parser and CLI contract.
 *
 * Proves, with hard-coded expectations (no silent passes):
 *   1. frontmatter() parses `description: >`, `description: |`, quoted and bare scalars.
 *   2. The single shared anti-trigger regex splits "Do NOT use", "NOT use for" and
 *      "Không dùng" descriptions into the SAME pos/neg token sets, and the negative
 *      clause really costs points (-1.5 per token) while the positive one gains (+2).
 *   3. `--min-pct` is a real gate: the real repo fails at 99% and passes at 95%,
 *      a 100%-accurate fixture repo passes 99% (via `--root`), a broken fixture fails,
 *      and a bogus `--root` exits non-zero with a clear error.
 *   4. Regression: the OLD `/do not use/i`-only split is re-implemented locally and
 *      shown to produce a DIFFERENT (wrong) positive token set for the "NOT use for"
 *      and "Không dùng" spellings — the exact bug this change fixes.
 *
 * Node core only, temp dirs only, no network. Run: node scripts/test-run-evals.mjs
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ANTI_TRIGGER,
  STOP_WORDS,
  frontmatter,
  parseCases,
  tokenize,
  splitAntiTrigger,
  buildProfiles,
  scoreProfile,
  loadSkills,
} from './run-evals.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, 'run-evals.mjs')
const REPO_ROOT = join(HERE, '..')

const startedAt = process.hrtime.bigint()
let passed = 0
let failed = 0

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

function assertEqual(actual, expected, msg) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`)
}

function check(label, fn) {
  try {
    const detail = fn()
    passed++
    console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`)
  } catch (err) {
    failed++
    console.log(`FAIL ${label} — ${err.message}`)
  }
}

function runCli(args, cwd = REPO_ROOT) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', timeout: 20000 })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' }
}

/** Tokens exactly as buildProfiles derives them for a clause. */
function clauseTokens(clause) {
  return [...new Set(tokenize(clause).filter((t) => !STOP_WORDS.has(t)))].sort()
}

function skillMd(name, descriptionLine, body = '') {
  return `---\nname: ${name}\n${descriptionLine}\nversion: 1.0.0\n---\n\n${body || `# ${name}\n`}`
}

function writeFixtureSkill(root, dir, md, cases) {
  const base = join(root, 'skills', dir)
  mkdirSync(join(base, 'references'), { recursive: true })
  writeFileSync(join(base, 'SKILL.md'), md)
  if (cases) writeFileSync(join(base, 'references', 'eval-cases.md'), `# Eval cases\n\n\`\`\`json\n${JSON.stringify(cases, null, 2)}\n\`\`\`\n`)
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Frontmatter scalars: folded `>`, literal `|`, quoted, bare.
// ─────────────────────────────────────────────────────────────────────────────
const FOLDED_MD = skillMd('folded-skill', 'description: >\n  Folded description text\n  continues on the next line.')
const LITERAL_MD = skillMd('literal-skill', 'description: |\n  Literal line one.\n  Literal line two.')
const QUOTED_MD = skillMd('quoted-skill', 'description: "Quoted single-line description."')
const SINGLE_QUOTED_MD = skillMd('squote-skill', "description: 'Single-quoted description.'")
const BARE_MD = skillMd('bare-skill', 'description: Bare single line description.')

check('frontmatter folds `description: >` block scalar', () => {
  const { name, desc } = frontmatter(FOLDED_MD)
  assertEqual(name, 'folded-skill', 'name')
  assertEqual(desc, 'Folded description text continues on the next line.', 'folded desc')
  return JSON.stringify(desc)
})

check('frontmatter joins `description: |` block scalar lines', () => {
  const { desc } = frontmatter(LITERAL_MD)
  assertEqual(desc, 'Literal line one. Literal line two.', 'literal desc')
  return JSON.stringify(desc)
})

check('frontmatter strips double quotes on single-line description', () => {
  assertEqual(frontmatter(QUOTED_MD).desc, 'Quoted single-line description.', 'quoted desc')
  return 'double-quoted'
})

check('frontmatter strips single quotes on single-line description', () => {
  assertEqual(frontmatter(SINGLE_QUOTED_MD).desc, 'Single-quoted description.', 'single-quoted desc')
  return 'single-quoted'
})

check('frontmatter keeps bare single-line description verbatim', () => {
  assertEqual(frontmatter(BARE_MD).desc, 'Bare single line description.', 'bare desc')
  return 'bare'
})

check('frontmatter block scalar stops at the next YAML key', () => {
  const md = '---\nname: stop-skill\ndescription: >\n  Only this line.\nversion: 9.9.9\n---\nbody\n'
  assertEqual(frontmatter(md).desc, 'Only this line.', 'desc must not swallow version line')
  return 'stopped before version'
})

// ─────────────────────────────────────────────────────────────────────────────
// 2. Anti-trigger spellings: identical splits, real numeric penalty.
// ─────────────────────────────────────────────────────────────────────────────
const POS_CLAUSE = 'Database schema migration architect.'
const NEG_CLAUSE = 'business service logic (ka-be).'
// The regex match stops at the word boundary, so the connector word ("for" / "cho")
// lands at the head of the raw negative clause. That is expected and harmless: it is a
// stop word and buildProfiles filters it out.
const SPELLINGS = [
  { id: 'do-not', desc: `${POS_CLAUSE} Do NOT use for ${NEG_CLAUSE}`, rawNeg: `for ${NEG_CLAUSE}` },
  { id: 'not-use-for', desc: `${POS_CLAUSE} NOT use for ${NEG_CLAUSE}`, rawNeg: NEG_CLAUSE },
  { id: 'vietnamese', desc: `${POS_CLAUSE} Không dùng cho ${NEG_CLAUSE}`, rawNeg: `cho ${NEG_CLAUSE}` },
]

// Hard-coded: what a correct split MUST produce (sorted token lists).
const EXPECTED_POS = ['architect', 'database', 'migration', 'schema']
const EXPECTED_NEG = ['business', 'logic', 'service']
const EXPECTED_POS_PROMPT_SCORE = 8 // 4 tokens × +2
const EXPECTED_NEG_PROMPT_SCORE = -4.5 // 3 tokens × -1.5

check('ANTI_TRIGGER matches all three linter-accepted spellings', () => {
  for (const { id, desc } of SPELLINGS) {
    assert(ANTI_TRIGGER.test(desc), `ANTI_TRIGGER must match ${id}: ${JSON.stringify(desc)}`)
    ANTI_TRIGGER.lastIndex = 0
  }
  // Negative control: a description with no anti-trigger must not split.
  assert(!ANTI_TRIGGER.test('Only builds widgets.'), 'ANTI_TRIGGER must not match a plain description')
  return 'do-not / not-use-for / vietnamese (+ negative control)'
})

const profilesBySpelling = new Map()
for (const { id, desc } of SPELLINGS) {
  const skills = [{ dir: id, name: `skill-${id}`, desc, cases: [] }]
  profilesBySpelling.set(id, { desc, profile: buildProfiles(skills)[0] })
}

check('splitAntiTrigger keeps the positive clause identical for all spellings', () => {
  for (const { id, desc, rawNeg } of SPELLINGS) {
    const { posPart, negPart } = splitAntiTrigger(desc)
    assertEqual(posPart.trim(), POS_CLAUSE, `${id} posPart`)
    assertEqual(negPart.trim(), rawNeg.trim(), `${id} negPart`)
  }
  return 'posPart equal; raw negPart equal modulo the connector stop word'
})

check('buildProfiles yields identical pos token sets for all spellings', () => {
  for (const [id, { profile }] of profilesBySpelling) {
    assertEqual([...profile.pos].sort(), EXPECTED_POS, `${id} pos token set`)
  }
  return `pos = ${JSON.stringify(EXPECTED_POS)}`
})

check('buildProfiles yields identical neg token sets for all spellings', () => {
  for (const [id, { profile }] of profilesBySpelling) {
    assertEqual([...profile.neg].sort(), EXPECTED_NEG, `${id} neg token set`)
  }
  return `neg = ${JSON.stringify(EXPECTED_NEG)}`
})

check('negative-clause tokens carry the penalty (numeric, not just inequality)', () => {
  const posPrompt = tokenize('database schema migration architect').filter((t) => !STOP_WORDS.has(t))
  const negPrompt = tokenize('business service logic').filter((t) => !STOP_WORDS.has(t))
  for (const [id, { profile }] of profilesBySpelling) {
    const posScore = scoreProfile(profile, posPrompt)
    const negScore = scoreProfile(profile, negPrompt)
    assertEqual(posScore, EXPECTED_POS_PROMPT_SCORE, `${id} positive prompt score`)
    assertEqual(negScore, EXPECTED_NEG_PROMPT_SCORE, `${id} negative prompt score`)
    assert(negScore < 0, `${id}: negative prompt must score below zero, got ${negScore}`)
    assert(posScore - negScore === 12.5, `${id}: penalty gap must be 12.5, got ${posScore - negScore}`)
  }
  return `pos ${EXPECTED_POS_PROMPT_SCORE} vs neg ${EXPECTED_NEG_PROMPT_SCORE} (gap 12.5) for all 3`
})

// Old-tokenizer cross-check: tokenize() must strip the *matched* spelling from text too.
check('tokenize strips every anti-trigger spelling from raw text', () => {
  for (const { id, desc } of SPELLINGS) {
    const tokens = tokenize(desc).filter((t) => !STOP_WORDS.has(t))
    assert(!tokens.includes('business'), `${id}: negative clause survived tokenize: ${JSON.stringify(tokens)}`)
    assert(!tokens.includes('not'), `${id}: anti-trigger word 'not' survived: ${JSON.stringify(tokens)}`)
    assert(tokens.includes('database'), `${id}: positive token lost: ${JSON.stringify(tokens)}`)
  }
  return 'negative clause removed, positive clause kept'
})

// ─────────────────────────────────────────────────────────────────────────────
// 4. Regression: the OLD `/do not use/i`-only parser was wrong.
//
// This is a faithful in-memory re-implementation of the pre-fix pipeline
// (split on /do not use/i only + the old tokenize that stripped the clause
// globally). Its outputs are hard-coded below, so an empty or broken match
// cannot make the assertion pass.
// ─────────────────────────────────────────────────────────────────────────────
const OLD_ANTI_SPLIT = /do not use/i
const OLD_STOP = STOP_WORDS

function oldSplit(desc) {
  return { posPart: desc.split(OLD_ANTI_SPLIT)[0] || desc, negPart: desc.split(OLD_ANTI_SPLIT)[1] || '' }
}

function oldTokenize(str) {
  return str
    .toLowerCase()
    .replace(/do not use[^.]*\.?/gi, ' ')
    .replace(/không dùng[^.]*\.?/gi, ' ')
    .replace(/[^a-z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ-]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
}

function oldProfile(desc) {
  const { posPart, negPart } = oldSplit(desc)
  return {
    pos: new Set(oldTokenize(posPart).filter((t) => !OLD_STOP.has(t))),
    neg: new Set(oldTokenize(negPart).filter((t) => !OLD_STOP.has(t) && !t.startsWith('ka-'))),
  }
}

// Hard-coded OLD outputs (what the shipped buggy parser actually produced).
const OLD_POS_DO_NOT = ['architect', 'database', 'migration', 'schema']
const OLD_NEG_DO_NOT = ['business', 'logic', 'service'] // 'ka-be' is dropped by the `ka-` filter
const OLD_POS_NOT_USE_FOR = ['architect', 'business', 'database', 'ka-be', 'logic', 'migration', 'not', 'schema', 'service']
const OLD_POS_VIETNAMESE = ['architect', 'database', 'migration', 'schema'] // clause wiped globally by old tokenize

const POS_PROMPT = ['database', 'schema', 'migration', 'architect']
const NEG_PROMPT = ['business', 'service', 'logic']

check('regression: old `/do not use/i` split still works for "Do NOT use" (control)', () => {
  const old = oldProfile(SPELLINGS[0].desc)
  assertEqual([...old.pos].sort(), OLD_POS_DO_NOT, 'old pos tokens for the supported spelling')
  assertEqual([...old.neg].sort(), OLD_NEG_DO_NOT, 'old neg tokens for the supported spelling')
  const { profile } = profilesBySpelling.get('do-not')
  assertEqual([...profile.neg].sort(), EXPECTED_NEG, 'new neg tokens')
  assertEqual(scoreProfile(profile, NEG_PROMPT), EXPECTED_NEG_PROMPT_SCORE, 'new neg score')
  return 'old == new for "Do NOT use" (baseline that hid the bug)'
})

check('regression: old split MISCLASSIFIES "NOT use for" (hard-coded wrong tokens)', () => {
  const old = oldProfile(SPELLINGS[1].desc)
  assertEqual([...old.neg].sort(), [], 'old split finds no anti-trigger clause → no penalty possible')
  assertEqual([...old.pos].sort(), OLD_POS_NOT_USE_FOR, 'old parser positive token set')
  const newProfile = profilesBySpelling.get('not-use-for').profile
  assertEqual([...newProfile.pos].sort(), EXPECTED_POS, 'new parser positive token set')
  assertEqual([...newProfile.neg].sort(), EXPECTED_NEG, 'new parser negative token set')
  assert(
    JSON.stringify([...old.pos].sort()) !== JSON.stringify([...newProfile.pos].sort()),
    'old and new pos token sets must differ',
  )
  // The measurable consequence: the negative clause is a *reward* under the old parser.
  const oldNegScore = scoreProfile(old, NEG_PROMPT)
  assertEqual(oldNegScore, 6, 'old parser scores the negative clause positive (the bug)')
  assertEqual(scoreProfile(newProfile, NEG_PROMPT), EXPECTED_NEG_PROMPT_SCORE, 'new parser penalises it')
  assert(oldNegScore > 0 && EXPECTED_NEG_PROMPT_SCORE < 0, 'sign flip must be visible')
  return `old ${JSON.stringify([...old.pos].sort())} → new ${JSON.stringify(EXPECTED_POS)}; neg score ${oldNegScore} → ${EXPECTED_NEG_PROMPT_SCORE}`
})

check('regression: old split MISCLASSIFIES "Không dùng cho" (hard-coded wrong tokens)', () => {
  const old = oldProfile(SPELLINGS[2].desc)
  assertEqual([...old.neg].sort(), [], 'old split finds no anti-trigger clause → no penalty possible')
  assertEqual([...old.pos].sort(), OLD_POS_VIETNAMESE, 'old parser positive token set')
  const newProfile = profilesBySpelling.get('vietnamese').profile
  assertEqual([...newProfile.pos].sort(), EXPECTED_POS, 'new parser positive token set')
  assertEqual([...newProfile.neg].sort(), EXPECTED_NEG, 'new parser negative token set')
  // Same pos set here, but the old parser drops the negative clause entirely:
  // the anti-trigger penalty silently disappears (score 0 instead of -4.5).
  const oldNegScore = scoreProfile(old, NEG_PROMPT)
  assertEqual(oldNegScore, 0, 'old parser gives the negative clause no penalty (the bug)')
  assertEqual(scoreProfile(newProfile, NEG_PROMPT), EXPECTED_NEG_PROMPT_SCORE, 'new parser penalises it')
  assertEqual([...old.neg].length, 0, 'old negative set empty')
  assertEqual([...newProfile.neg].length, EXPECTED_NEG.length, 'new negative set populated')
  return `old neg tokens 0 → new ${EXPECTED_NEG.length}; neg score ${oldNegScore} → ${EXPECTED_NEG_PROMPT_SCORE}`
})

// Greenfield assertion: the same three SKILL.md files on disk split identically.
check('on-disk fixture SKILL.md files split identically via loadSkills', () => {
  const root = mkdtempSync(join(tmpdir(), 'evals-self-split-'))
  try {
    SPELLINGS.forEach(({ id, desc }, i) => writeFixtureSkill(root, `skill-${i}`, skillMd(`skill-${id}`, `description: "${desc}"`)))
    const skills = loadSkills(root)
    assertEqual(skills.length, 3, 'fixture skill count')
    const profiles = buildProfiles(skills)
    for (const p of profiles) {
      assertEqual([...p.pos].sort(), EXPECTED_POS, `${p.name} pos token set`)
      assertEqual([...p.neg].sort(), EXPECTED_NEG, `${p.name} neg token set`)
    }
    return '3 fixtures → identical pos/neg sets'
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// 3. CLI contract: --min-pct floor, --root fixtures, bogus root.
// ─────────────────────────────────────────────────────────────────────────────
check('real repo: static mode exits 0 and keeps the sync-facts summary format', () => {
  const res = runCli([])
  assertEqual(res.status, 0, 'static exit code')
  const line = res.stdout.split('\n').find((l) => l.includes('eval cases:'))
  assert(line, `summary line missing, stdout=${JSON.stringify(res.stdout)}`)
  assert(/skills: \d+ \| eval cases: \d+ \| catalog: ~\d+ tokens \(\d+ chars\)/.test(line), `summary format drifted: ${JSON.stringify(line)}`)
  assert(res.stdout.includes('static: 0 error, 0 warn'), `static summary drifted: ${JSON.stringify(res.stdout)}`)
  return line
})

check('real repo: heuristic --min-pct 95 exits 0 at the 82/84 (97.6%) baseline', () => {
  const res = runCli(['--mode', 'heuristic', '--min-pct', '95'])
  assertEqual(res.status, 0, 'exit code at the CI floor')
  // The exact fraction is asserted on purpose: a description edit that silently changes
  // routing accuracy must break this test rather than slide through CI.
  assert(/heuristic lexical baseline: 82\/84 \(97\.6%\)/.test(res.stdout), `baseline drifted: ${JSON.stringify(res.stdout.split('\n').slice(-2))}`)
  return '82/84 (97.6%) exit 0'
})

// Cold-start pickup is the point of v7.5: a brand-new session saying "continue" must land
// on ka-workflow, while "summarize for the next session" must still land on ka-handoff.
// Hard-coded expectations, because a routing regression here is invisible otherwise.
check('real repo: cold-start phrases resolve to ka-workflow', () => {
  const skills = loadSkills(REPO_ROOT)
  const profiles = buildProfiles(skills)
  const stop = new Set(['khi', 'cần', 'cho', 'các', 'một', 'với', 'hoặc', 'hay', 'trong', 'của', 'trước', 'sau', 'the', 'and', 'for', 'with', 'when', 'use', 'from'])
  const route = (prompt) => {
    const toks = tokenize(prompt).filter((t) => !stop.has(t))
    let best = 'NONE', bs = 0
    for (const p of profiles) {
      if (p.aliasOnly) continue
      let sc = 0
      for (const t of toks) { if (p.pos.has(t)) sc += 2; if (p.neg.has(t)) sc -= 1.5 }
      if (sc > bs) { bs = sc; best = p.name }
    }
    return bs < 2 ? 'NONE' : best
  }
  const got = {}
  for (const q of ['tiếp tục', 'làm tiếp', 'tiếp tục công việc phiên trước', 'continue', 'resume feature auth đang làm dở']) {
    got[q] = route(q)
    assertEqual(got[q], 'ka-workflow', `cold-start prompt ${JSON.stringify(q)}`)
  }
  assertEqual(route('tóm tắt để session sau tiếp tục'), 'ka-handoff', 'handoff summary prompt must stay on ka-handoff')
  return `5 cold-start -> ka-workflow, handoff summary -> ka-handoff (${JSON.stringify(got)})`
})

check('real repo: heuristic --min-pct 99 exits 1 (floor actually gates)', () => {
  const res = runCli(['--mode', 'heuristic', '--min-pct', '99'])
  assertEqual(res.status, 1, 'exit code above the real accuracy')
  assert(res.stderr.includes('below the 99% floor'), `missing floor error: ${JSON.stringify(res.stderr)}`)
  return 'exit 1 with floor error'
})

check('fixture repo at 100% accuracy passes --min-pct 99 via --root', () => {
  const root = mkdtempSync(join(tmpdir(), 'evals-self-pass-'))
  try {
    writeFixtureSkill(
      root,
      'alpha',
      skillMd('alpha', 'description: "Widget alpha builder. Use when building alpha widgets."'),
      [
        { id: '1', prompt: 'building alpha widgets', should_trigger: true },
        { id: '2', prompt: 'alpha builder', should_trigger: true },
        { id: '3', prompt: 'lunch menu ideas', should_trigger: false },
      ],
    )
    const res = runCli(['--mode', 'heuristic', '--min-pct', '99', '--root', root])
    assertEqual(res.status, 0, `exit code (stdout=${JSON.stringify(res.stdout)} stderr=${JSON.stringify(res.stderr)})`)
    assert(res.stdout.includes('heuristic lexical baseline: 3/3 (100.0%)'), `fixture accuracy wrong: ${JSON.stringify(res.stdout)}`)
    return '3/3 (100.0%) exit 0 with --root'
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

check('broken fixture repo fails --min-pct 99 via --root', () => {
  const root = mkdtempSync(join(tmpdir(), 'evals-self-fail-'))
  try {
    writeFixtureSkill(
      root,
      'alpha',
      skillMd('alpha', 'description: "Widget alpha builder. Use when building alpha widgets."'),
      [
        { id: '1', prompt: 'building alpha widgets', should_trigger: true },
        { id: '2', prompt: 'totally unrelated question about cats', should_trigger: true },
        { id: '3', prompt: 'lunch menu ideas', should_trigger: false },
      ],
    )
    const res = runCli(['--mode', 'heuristic', '--min-pct', '99', '--root', root])
    assertEqual(res.status, 1, `broken fixture must fail (stdout=${JSON.stringify(res.stdout)})`)
    assert(res.stdout.includes('heuristic lexical baseline: 2/3 (66.7%)'), `broken accuracy wrong: ${JSON.stringify(res.stdout)}`)
    return '2/3 (66.7%) exit 1 with --root'
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

check('bogus --root exits non-zero with a clear error (never 0 skills)', () => {
  const res = runCli(['--root', join(tmpdir(), 'definitely-not-a-skills-repo-v74')])
  assertEqual(res.status, 1, `bogus root exit code (stdout=${JSON.stringify(res.stdout)})`)
  assert(res.stderr.includes('không tìm thấy thư mục skills/'), `missing clear error: ${JSON.stringify(res.stderr)}`)
  assert(!/skills: 0 \|/.test(res.stdout), `must not silently report 0 skills: ${JSON.stringify(res.stdout)}`)
  return res.stderr.trim().split('\n')[0]
})

check('parseCases still reads fenced JSON cases from eval-cases.md', () => {
  const cases = parseCases('```json\n[{"id":"a","prompt":"build thing","should_trigger":true}]\n```\n')
  assertEqual(cases.length, 1, 'case count')
  assertEqual(cases[0].prompt, 'build thing', 'prompt')
  assertEqual(cases[0].should_trigger, true, 'should_trigger')
  return '1 fenced JSON case'
})

const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6
console.log(`evals self-test elapsed: ${elapsedMs.toFixed(0)}ms`)
console.log(`evals self-test: ${passed} passed, ${failed} failed`)
if (elapsedMs >= 1000) console.log(`WARN self-test took ${elapsedMs.toFixed(0)}ms (budget < 1000ms)`)
process.exit(failed > 0 ? 1 : 0)
