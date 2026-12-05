#!/usr/bin/env node
/**
 * run-evals.mjs — kiểm tra cấu trúc và độ phân tách định tuyến (routing) cho bộ skill ka-*.
 *
 * Modes:
 *   static (mặc định, offline): kiểm tra cú pháp eval-cases.md, độ phủ, trùng lặp, slash-command lệch.
 *   heuristic (offline): chấm điểm khớp từ khoá + anti-trigger giữa prompt và description để đo độ chồng chéo catalog.
 *   llm: gọi endpoint OpenAI-compatible để đo routing thật trên model.
 *   --min-pct <n>: heuristic mode fails when accuracy drops below n% (CI floor).
 *   --root <dir>: đọc skills/ từ <dir> thay vì repo root (dùng cho self-test fixture; mặc định là repo root).
 *        Root không có thư mục skills/ sẽ exit 1 kèm lỗi rõ ràng, không lặng lẽ báo 0 skill.
 *        EVAL_BASE_URL=https://.../v1 EVAL_MODEL=... EVAL_API_KEY=... node scripts/run-evals.mjs --mode llm
 *
 * File này vừa là CLI vừa là module: các helper thuần được export và main() chỉ chạy khi
 * file được gọi trực tiếp (xem isMain). `scripts/test-run-evals.mjs` import trực tiếp để test.
 */
import { readFileSync, readdirSync, existsSync, realpathSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = join(HERE, '..')
const MIN_CASES = 3

// BOUNDARY giữa positive trigger và anti-trigger — dùng CHUNG cho cả split và tokenize
// để hai chỗ không thể lệch nhau. Phải khớp family anti-trigger mà `scripts/lint-skills.py`
// chấp nhận: ANTI = ("Do NOT use", "Không dùng", "NOT use for") — so khớp có phân biệt
// hoa/thường hay không ở linter là do tuple đó, còn ở đây cờ `/i` phủ luôn "Do NOT use",
// "NOT use for", "Không dùng", "KHÔNG DÙNG"... Nếu sửa regex này, sửa cả ANTI bên linter.
export const ANTI_TRIGGER = /\b(?:do not use|not use for)\b|không dùng/i

// Cùng một boundary, dạng "nuốt trọn mệnh đề" cho tokenizer. Phải bọc `(?:...)` quanh
// toàn bộ alternation, nếu không `[^.]*` chỉ dính vào nhánh cuối (`không dùng`) và nhánh
// tiếng Anh sẽ để sót negative clause.
const ANTI_TRIGGER_CLAUSE = new RegExp(`(?:${ANTI_TRIGGER.source})[^.]*\\.?`, 'gi')

/** Tách description thành phần positive và phần anti-trigger. */
export function splitAntiTrigger(desc) {
  const text = String(desc ?? '')
  const hit = ANTI_TRIGGER.exec(text)
  if (!hit) return { posPart: text, negPart: '' }
  ANTI_TRIGGER.lastIndex = 0
  return { posPart: text.slice(0, hit.index), negPart: text.slice(hit.index + hit[0].length) }
}

export function frontmatter(text) {
  const fm = text.split('---')[1] || ''
  const name = (fm.match(/^name:\s*(.+)$/m) || [])[1]?.trim()
  // Single-line quoted scalar is the norm; also accept YAML block scalars (> |)
  // and a description whose value starts on the following indented lines.
  const lines = fm.split('\n')
  const idx = lines.findIndex((line) => /^description:\s*/.test(line))
  let desc = ''
  if (idx !== -1) {
    const rest = lines[idx].replace(/^description:\s*/, '').trim()
    const collectIndented = (from) => {
      const parts = []
      for (let j = from + 1; j < lines.length; j++) {
        if (/^\s+\S/.test(lines[j])) parts.push(lines[j].trim())
        else if (lines[j].trim() === '') continue
        else break
      }
      return parts.join(' ')
    }
    if (/^[>|][+-]?$/.test(rest) || rest === '') desc = collectIndented(idx)
    else if (/^["']/.test(rest)) desc = rest.replace(/^["']|["']$/g, '')
    else desc = rest
  }
  return { name, desc }
}

export function parseCases(text) {
  const cases = []
  const fenced = [...text.matchAll(/```json\s*([\s\S]*?)```/g)]
  for (const block of fenced) {
    try {
      const arr = JSON.parse(block[1])
      if (Array.isArray(arr)) for (const c of arr) cases.push(normalize(c))
    } catch { /* ignore non-case JSON */ }
  }
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue
    const cells = line.split('|').slice(1, -1).map((c) => c.trim())
    if (cells.length < 3 || /^#?$/.test(cells[0]) || /^-+$/.test(cells[0])) continue
    const toggle = cells.find((c) => c === 'true' || c === 'false')
    if (!toggle) continue
    const promptCell = cells.find((c) => /["'`]/.test(c) && c !== toggle && !/^-+$/.test(c))
    if (!promptCell) continue
    cases.push(normalize({
      id: cells[0],
      prompt: promptCell.replace(/^["'`]|["'`]$/g, ''),
      should_trigger: toggle === 'true',
      description: cells[cells.length - 1],
    }))
  }
  return cases
}

export function normalize(c) {
  const hasKey = 'should_trigger' in c || 'shouldTrigger' in c
  const raw = c.should_trigger ?? c.shouldTrigger
  const isScenario = String(c.prompt ?? '').trim().startsWith('(')
  const should = isScenario ? null : (hasKey ? (raw === null ? null : Boolean(raw)) : true)
  return {
    id: String(c.id ?? ''),
    prompt: String(c.prompt ?? '').trim(),
    scenario: isScenario,
    should_trigger: should,
    description: String(c.description ?? c.expected_behavior ?? c.reason ?? '').trim(),
  }
}

export function loadSkills(root = DEFAULT_ROOT) {
  const skillsDir = join(root, 'skills')
  if (!existsSync(skillsDir)) {
    throw new Error(`không tìm thấy thư mục skills/ trong root: ${resolve(root)}`)
  }
  const skills = []
  for (const dir of readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!dir.isDirectory()) continue
    const file = join(skillsDir, dir.name, 'SKILL.md')
    if (!existsSync(file)) continue
    const { name, desc } = frontmatter(readFileSync(file, 'utf8'))
    const evalFile = join(skillsDir, dir.name, 'references', 'eval-cases.md')
    const cases = existsSync(evalFile) ? parseCases(readFileSync(evalFile, 'utf8')) : []
    skills.push({ dir: dir.name, name: name || dir.name, desc, cases })
  }
  return skills
}

export function staticMode(skills) {
  const errors = [], warns = []
  const seenPositive = new Map()
  for (const skill of skills) {
    if (skill.cases.length < MIN_CASES) warns.push(`${skill.name}: chỉ có ${skill.cases.length} eval case (khuyến nghị ≥ ${MIN_CASES})`)
    const triggerCases = skill.cases.filter((c) => !c.scenario)
    if (triggerCases.length === 0) warns.push(`${skill.name}: chưa có trigger eval case thực tế`)
    for (const c of skill.cases) {
      if (c.prompt.length < 6) errors.push(`${skill.name}#${c.id}: prompt rỗng/ngắn`)
      if (!c.scenario && c.should_trigger === null) warns.push(`${skill.name}#${c.id}: thiếu should_trigger`)
      const explicit = (c.prompt.match(/^\/([a-z0-9-]+)/) || [])[1]
      if (explicit && explicit !== skill.name && c.should_trigger === true) {
        warns.push(`${skill.name}#${c.id}: prompt gọi /${explicit} nhưng kỳ vọng ${skill.name}`)
      }
      if (!c.scenario && c.should_trigger === true) {
        const key = c.prompt.toLowerCase()
        if (seenPositive.has(key)) errors.push(`${skill.name}#${c.id}: trùng positive prompt với ${seenPositive.get(key)}`)
        else seenPositive.set(key, `${skill.name}#${c.id}`)
      }
    }
  }
  const total = skills.reduce((n, s) => n + s.cases.length, 0)
  const catalogChars = skills.reduce((n, s) => n + s.name.length + s.desc.length + 4, 0)
  console.log(`skills: ${skills.length} | eval cases: ${total} | catalog: ~${Math.round(catalogChars / 4)} tokens (${catalogChars} chars)`)
  for (const w of warns) console.log(`warn: ${w}`)
  for (const e of errors) console.error(`ERROR: ${e}`)
  console.log(`static: ${errors.length} error, ${warns.length} warn`)
  return errors.length ? 1 : 0
}

export function tokenize(str) {
  return String(str ?? '')
    .toLowerCase()
    // Cùng một boundary với splitAntiTrigger → không còn drift giữa hai chỗ.
    .replace(ANTI_TRIGGER_CLAUSE, ' ')
    .replace(/[^a-z0-9àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ-]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
}

export const STOP_WORDS = new Set(['khi', 'cần', 'cho', 'các', 'một', 'với', 'hoặc', 'hay', 'trong', 'của', 'trước', 'sau', 'the', 'and', 'for', 'with', 'when', 'use', 'from'])

export function buildProfiles(skills, stop = STOP_WORDS) {
  return skills.map((s) => {
    const { posPart, negPart } = splitAntiTrigger(s.desc)
    const aliasOnly = /^alias \(deprecated/i.test(s.desc)
    return {
      name: s.name,
      aliasOnly,
      pos: new Set(tokenize(posPart).filter((t) => !stop.has(t))),
      neg: new Set(tokenize(negPart).filter((t) => !stop.has(t) && !t.startsWith('ka-'))),
    }
  })
}

/** Điểm lexical của một prompt trên một profile; dùng chung bởi CLI và self-test. */
export function scoreProfile(profile, promptTokens) {
  let score = 0
  for (const t of promptTokens) {
    if (profile.pos.has(t)) score += 2
    if (profile.neg.has(t)) score -= 1.5
  }
  return score
}

export function heuristicMode(skills, { minPct = 0, verbose = false } = {}) {
  const stop = STOP_WORDS
  const profiles = buildProfiles(skills, stop)

  let ok = 0, total = 0
  for (const s of skills) {
    for (const c of s.cases) {
      if (c.scenario || c.should_trigger === null) continue
      total++
      const explicit = (c.prompt.match(/^\/([a-z0-9-]+)/) || [])[1]
      let best = 'NONE', bestScore = 0
      if (explicit) {
        best = explicit
        bestScore = 10
      } else {
        const pTokens = tokenize(c.prompt).filter((t) => !stop.has(t))
        for (const prof of profiles) {
          if (prof.aliasOnly) continue
          const score = scoreProfile(prof, pTokens)
          if (score > bestScore) { bestScore = score; best = prof.name }
        }
        if (bestScore < 2) best = 'NONE'
      }
      const pass = c.should_trigger ? best === s.name : best !== s.name
      if (pass) ok++
      if (verbose || !pass) {
        console.log(`${pass ? 'PASS' : 'MISS'} ${s.name}#${c.id} (should=${c.should_trigger}) -> picked=${best} (score=${bestScore}) :: "${c.prompt}"`)
      }
    }
  }
  const pctNum = total ? (ok / total) * 100 : 0
  const pct = pctNum.toFixed(1)
  console.log(`heuristic lexical baseline: ${ok}/${total} (${pct}%) — dùng --mode llm để đo semantic routing thật`)
  if (minPct && pctNum < minPct) {
    console.error(`ERROR: routing ${pct}% is below the ${minPct}% floor; fix the skill descriptions or eval cases before merging.`)
    return 1
  }
  return 0
}

export async function llmMode(skills, { limit = 0, verbose = false } = {}) {
  const base = process.env.EVAL_BASE_URL
  const model = process.env.EVAL_MODEL
  const key = process.env.EVAL_API_KEY
  if (!base || !model) {
    console.error('llm mode cần EVAL_BASE_URL, EVAL_MODEL (và EVAL_API_KEY nếu cần)')
    return 2
  }
  const catalog = skills.map((s) => `- ${s.name}: ${s.desc}`).join('\n')
  let all = skills.flatMap((s) => s.cases.filter((c) => !c.scenario && c.should_trigger !== null).map((c) => ({ owner: s.name, ...c })))
  if (limit > 0) all = all.slice(0, limit)

  let ok = 0, total = 0
  for (const c of all) {
    total++
    const body = {
      model,
      temperature: 0,
      max_tokens: 16,
      messages: [
        { role: 'system', content: `Bạn là router chọn skill phù hợp nhất cho yêu cầu của developer. Danh sách skill:\n${catalog}\nTrả lời DUY NHẤT tên 1 skill phù hợp nhất, hoặc NONE nếu không cần skill nào.` },
        { role: 'user', content: c.prompt },
      ],
    }
    let answer = 'ERROR'
    try {
      const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify(body),
      })
      const raw = await res.text()
      // Some OpenAI-compatible gateways append an SSE sentinel ("data: [DONE]") to
      // a non-streamed JSON body; keep only the JSON payload.
      const cut = raw.indexOf('data:')
      const json = JSON.parse(cut === -1 ? raw : raw.slice(0, cut).trim())
      answer = String(json?.choices?.[0]?.message?.content ?? '').trim().split(/\s+/)[0].replace(/[^a-z0-9-]/gi, '') || 'EMPTY'
    } catch (err) {
      answer = `ERROR:${err.message}`
    }
    const picked = answer.toLowerCase()
    const pass = c.should_trigger ? picked === c.owner.toLowerCase() : picked !== c.owner.toLowerCase()
    if (pass) ok++
    if (verbose || !pass) console.log(`${pass ? 'PASS' : 'FAIL'} ${c.owner}#${c.id} should=${c.should_trigger} got=${answer}`)
  }
  const acc = total ? ok / total : 0
  console.log(`llm: ${ok}/${total} (${(acc * 100).toFixed(1)}%)`)
  return acc >= 0.8 ? 0 : 1
}

function parseArgs(argv) {
  const get = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined)
  // Preserve the original fallback: an unknown/missing --mode value runs static mode.
  const mode = get('--mode') ?? 'static'
  const rawRoot = get('--root')
  if (rawRoot === undefined && argv.includes('--root')) {
    console.error('ERROR: --root cần một đường dẫn thư mục')
    process.exit(2)
  }
  return {
    mode,
    limit: argv.includes('--limit') ? Number(get('--limit')) : 0,
    verbose: argv.includes('--verbose'),
    minPct: argv.includes('--min-pct') ? Number(get('--min-pct')) : 0,
    root: rawRoot ? resolve(process.cwd(), rawRoot) : DEFAULT_ROOT,
  }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  let skills
  try {
    skills = loadSkills(opts.root)
  } catch (err) {
    console.error(`ERROR: ${err.message}`)
    return 1
  }
  if (skills.length === 0) {
    console.error(`ERROR: không có SKILL.md nào trong ${resolve(opts.root, 'skills')}`)
    return 1
  }
  if (opts.mode === 'llm') return llmMode(skills, opts)
  if (opts.mode === 'heuristic') return heuristicMode(skills, opts)
  return staticMode(skills)
}

const invokedDirectly = (() => {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
})()

if (invokedDirectly) process.exit(await main())
