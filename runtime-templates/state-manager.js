#!/usr/bin/env node
'use strict';

/**
 * state-manager.js — lifecycle state store for ka-workflow / ka-plan.
 * Node.js core modules only.
 *
 * What it enforces (the parts an agent cannot talk its way past):
 *   - Only transitions declared in workflow.json are accepted.
 *   - Human gates (`"approval": "human"`) require --approved-by-user "<verbatim user reply>";
 *     every approval is appended to .agents/memory/approvals.log for audit.
 *   - TEST_EVIDENCE_GATE (`"verify": "test_runs"`) only passes on test runs that THIS script
 *     executed itself (`test --phase red|green`), never on agent-written JSON.
 *   - State is scoped per feature (--feature <slug>) so parallel features do not collide.
 *
 * Exit codes: 0 ok | 1 usage / invalid transition | 2 missing test evidence |
 *             3 test run did not match its phase | 4 human approval missing |
 *             5 pickup verdict DIVERGED (stop and repair) | 6 pickup NO_HANDOFF
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const AGENTS_DIR = path.resolve('.agents');
const MEMORY_DIR = path.join(AGENTS_DIR, 'memory');
const FEATURES_DIR = path.join(MEMORY_DIR, 'features');
const RUNS_DIR = path.join(MEMORY_DIR, 'test-runs');
const APPROVAL_LOG = path.join(MEMORY_DIR, 'approvals.log');
const LEGACY_STATE_FILE = path.join(MEMORY_DIR, 'state.json');
const WORKFLOW_FILE = path.join(AGENTS_DIR, 'config', 'workflow.json');

const RETRY_LIMIT = 3;
const RESET_LIMIT = 3;
const OUTPUT_TAIL = 4000;
const SLUG = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const VALUE_FLAGS = new Set([
  'feature', 'proposal', 'route', 'completed-file', 'approved-by-user',
  'skip-red', 'cases', 'phase', 'cmd', 'timeout', 'evidence', 'expect', 'expect-regex',
  'decision', 'why', 'result',
]);
const BOOL_FLAGS = new Set(['dry-run', 'reset-retries', 'json']);

const USAGE = `
Usage:
  node state-manager.js get    [--feature <slug>]
  node state-manager.js list
  node state-manager.js test   --phase red|green --cmd "<test command>" [--expect "<literal>"] [--expect-regex "<regex>"] [--feature <slug>] [--timeout <sec>] [--dry-run]
  node state-manager.js note   --decision "<what>" [--why "<reason>"] [--evidence "<pointer>"] [--result "<state>"] [--feature <slug>]
  node state-manager.js update --proposal <KEY> [--feature <slug>] [--route <ROUTE>] [--completed-file <PATH>]
                               [--approved-by-user "<user reply, verbatim>"] [--skip-red "<reason>"]
                               [--cases "case a; case b"] [--reset-retries] [--dry-run]
  node state-manager.js pickup [--feature <slug>] [--json]
                               (READ-ONLY cold-start resume check: verifies docs/handoff/latest.md
                                against the real git HEAD / Tree SHA. Verdicts: CLEAN_MATCH |
                                FORWARD_DRIFT | DIVERGED | NO_HANDOFF. Never writes memory.)
`;

function die(message, code = 1) {
  console.error(`❌ ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const flags = {};
  for (let i = 1; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw.startsWith('--')) die(`Unexpected argument: ${raw}\n${USAGE}`);
    const name = raw.slice(2);
    if (BOOL_FLAGS.has(name)) {
      flags[name] = true;
    } else if (VALUE_FLAGS.has(name)) {
      if (i + 1 >= argv.length) die(`Flag --${name} needs a value.`);
      flags[name] = argv[++i];
    } else {
      die(`Unknown flag: --${name}\n${USAGE}`);
    }
  }
  return { command: argv[0], flags };
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
}

function loadWorkflow() {
  if (!fs.existsSync(WORKFLOW_FILE)) {
    die(`Workflow file not found at ${WORKFLOW_FILE}\n   Copy runtime-templates/workflow.json (or workflow.lite.json) to .agents/config/workflow.json`);
  }
  try {
    return JSON.parse(fs.readFileSync(WORKFLOW_FILE, 'utf8'));
  } catch (err) {
    return die(`Cannot parse workflow.json: ${err.message}`);
  }
}

function featureSlug(flags) {
  if (!flags.feature) return null;
  if (!SLUG.test(flags.feature)) die(`Invalid --feature '${flags.feature}'. Use letters, digits, '.', '_' or '-'.`);
  return flags.feature;
}

function stateFile(feature) {
  return feature ? path.join(FEATURES_DIR, `${feature}.json`) : LEGACY_STATE_FILE;
}

function freshState(workflow, feature) {
  return {
    feature: feature || 'default',
    profile: workflow.profile || 'full',
    current_state: workflow.initial || 'DESIGN_NEEDED',
    route: null,
    completed_file: null,
    retries: {},
    resets: {},
    test_runs: {},
    history: [],
  };
}

function loadState(workflow, feature) {
  const file = stateFile(feature);
  if (!fs.existsSync(file)) return freshState(workflow, feature);
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    // Never silently start fresh: that would erase gate progress and history.
    return die(`Cannot parse ${file}: ${err.message}\n   Fix or remove the file manually.`);
  }
  return { ...freshState(workflow, feature), ...state };
}

function saveState(state, feature) {
  const file = stateFile(feature);
  ensureDir(path.dirname(file));
  state.updated_at = new Date().toISOString();
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function gitHead() {
  const r = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

// ---------- commands ----------

function cmdGet(flags) {
  const workflow = loadWorkflow();
  console.log(JSON.stringify(loadState(workflow, featureSlug(flags)), null, 2));
}

function cmdList() {
  const rows = [];
  if (fs.existsSync(LEGACY_STATE_FILE)) rows.push(['(default)', LEGACY_STATE_FILE]);
  if (fs.existsSync(FEATURES_DIR)) {
    for (const f of fs.readdirSync(FEATURES_DIR).filter((n) => n.endsWith('.json')).sort()) {
      rows.push([f.replace(/\.json$/, ''), path.join(FEATURES_DIR, f)]);
    }
  }
  if (rows.length === 0) {
    console.log('No feature state yet.');
    return;
  }
  for (const [name, file] of rows) {
    try {
      const s = JSON.parse(fs.readFileSync(file, 'utf8'));
      console.log(`${name.padEnd(28)} ${String(s.current_state).padEnd(20)} ${s.updated_at || ''}`);
    } catch {
      console.log(`${name.padEnd(28)} <unreadable>`);
    }
  }
}


function tsvCell(value) {
  const text = String(value || '').replace(/[\t\r\n]+/g, ' ').trim();
  // Spreadsheet formula injection guard: = + - @ and a leading quote are neutralized.
  return /^[=+\-@"]/.test(text) ? `'${text}` : text;
}

function cmdNote(flags) {
  const decision = (flags.decision || '').trim();
  if (!decision) die(`--decision "<what was decided>" is required.\n${USAGE}`);
  const feature = featureSlug(flags) || 'default';
  const workflow = loadWorkflow();
  const state = loadState(workflow, feature);
  const file = path.join(MEMORY_DIR, 'decisions.tsv');
  ensureDir(MEMORY_DIR);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, 'ts\tfeature\tstate\tdecision\twhy\tevidence\tresult\n', 'utf8');
  }
  const row = [
    new Date().toISOString(), feature, state.current_state, decision,
    flags.why || '', flags.evidence || '', flags.result || '',
  ].map(tsvCell).join('\t');
  fs.appendFileSync(file, `${row}\n`, 'utf8');
  console.log(`📝 Logged decision → ${file}`);
}

function cmdTest(flags) {
  const phase = flags.phase;
  if (phase !== 'red' && phase !== 'green') die('--phase must be "red" or "green".');
  if (!flags.cmd || !flags.cmd.trim()) die('--cmd "<test command>" is required.');
  const feature = featureSlug(flags);
  const workflow = loadWorkflow();
  const state = loadState(workflow, feature);
  const timeoutSec = Number(flags.timeout || 600);

  console.log(`🧪 Running ${phase.toUpperCase()} phase: ${flags.cmd}`);
  const r = spawnSync(flags.cmd, {
    shell: true, encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${r.stdout || ''}${r.stderr || ''}`;
  let exitCode = typeof r.status === 'number' ? r.status : 1;
  if (r.error && r.error.code === 'ETIMEDOUT') exitCode = 124;
  const tail = output.slice(-OUTPUT_TAIL);
  const at = new Date().toISOString();

  // Match on the full, ANSI-stripped output: long logs lose the assertion line in the tail.
  const plain = output.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
  const expect = (flags.expect || '').trim();
  const expectRe = (flags['expect-regex'] || '').trim();
  let probeOk = true;
  if (expect) probeOk = plain.includes(expect);
  if (expectRe) {
    try { probeOk = probeOk && new RegExp(expectRe).test(plain); }
    catch (err) { die(`Invalid --expect-regex: ${err.message}`); }
  }
  const currentCfg = (workflow.states || {})[state.current_state] || {};
  const requireExpect = currentCfg.require_expect === true;
  const infrastructureExit = [124, 125, 126, 127].includes(exitCode);

  const expectedOk = phase === 'green';
  const matched = expectedOk ? exitCode === 0 && probeOk : exitCode !== 0 && !infrastructureExit && probeOk;
  console.log(tail.split('\n').slice(-15).join('\n'));

  if (!matched) {
    if (!flags['dry-run'] && phase === 'green' && state.test_runs.green) {
      delete state.test_runs.green; // latest green run failed: earlier green no longer counts
      saveState(state, feature);
    }
    const why = phase === 'red'
      ? (infrastructureExit
        ? `RED phase exited ${exitCode}, which looks like infrastructure (timeout / not executable / command not found), not a failing assertion.`
        : (expect || expectRe)
          ? 'RED phase failed but the --expect probe did not match its output; the test may be failing for another reason.'
          : 'RED phase must FAIL, but the command exited 0. Write a failing test first (or justify --skip-red at PASS with user approval).')
      : `GREEN phase must pass, but the command exited ${exitCode}.`;
    die(why, 3);
  }

  if (phase === 'red' && requireExpect && !expect && !expectRe) {
    die(`This profile requires an --expect or --expect-regex probe for RED runs (state '${state.current_state}', require_expect: true).`, 2);
  }

  const record = {
    phase, command: flags.cmd, exit_code: exitCode, at, git_head: gitHead(),
    expect: expect || null, expect_regex: expectRe || null,
    output_sha256: sha256(output), output_tail: tail, log_file: null,
  };
  if (flags['dry-run']) {
    console.log(`🧪 Dry run: ${phase} run matched (exit ${exitCode}); nothing recorded.`);
    return;
  }
  ensureDir(RUNS_DIR);
  record.log_file = path.join(RUNS_DIR, `${state.feature}-${phase}-${at.replace(/[:.]/g, '-')}.log`);
  fs.writeFileSync(record.log_file, output, 'utf8');
  state.test_runs = state.test_runs || {};
  state.test_runs[phase] = record;
  if (phase === 'red') delete state.test_runs.green; // GREEN must come after RED
  saveState(state, feature);
  console.log(`✅ Recorded ${phase.toUpperCase()} run (exit ${exitCode}, sha256:${record.output_sha256}) → ${record.log_file}`);
}

function needsHumanApproval(cfg, key) {
  if (cfg.approval !== 'human') return false;
  if (Array.isArray(cfg.approval_for)) return cfg.approval_for.map((k) => k.toUpperCase()).includes(key);
  return key !== 'FAILURE' && key !== 'FAIL';
}

function requireApproval(flags, gateName) {
  const quote = (flags['approved-by-user'] || '').trim();
  if (quote.length < 2) {
    die(`Gate '${gateName}' requires human approval.\n   Ask the user, then re-run with --approved-by-user "<their reply, verbatim>".\n   Never invent this value.`, 4);
  }
  return quote;
}

function verifyTestRuns(state, flags, gateName) {
  const runs = state.test_runs || {};
  if (!runs.green) {
    die(`Gate '${gateName}' needs a GREEN run recorded by this script:\n   node .agents/scripts/state-manager.js test --phase green --cmd "<test command>"`, 2);
  }
  const skipRed = (flags['skip-red'] || '').trim();
  let approval = null;
  if (!runs.red) {
    if (!skipRed) {
      die(`Gate '${gateName}' needs a RED run (test failing before the change):\n   node .agents/scripts/state-manager.js test --phase red --cmd "<test command>"\n   No RED possible (pure refactor, config, docs)? Use --skip-red "<reason>" with --approved-by-user.`, 2);
    }
    approval = requireApproval(flags, `${gateName} (skip RED)`);
  } else if (Date.parse(runs.green.at) < Date.parse(runs.red.at)) {
    die('GREEN run is older than RED run. Re-run the GREEN phase after the fix.', 2);
  }
  const cases = (flags.cases || '').split(';').map((c) => c.trim()).filter(Boolean);
  return {
    gate: gateName,
    red: runs.red || null,
    green: runs.green,
    skip_red_reason: skipRed || null,
    cases,
    approval,
    accepted_at: new Date().toISOString(),
  };
}

function appendApproval(entry) {
  ensureDir(MEMORY_DIR);
  fs.appendFileSync(APPROVAL_LOG, `${JSON.stringify(entry)}\n`, 'utf8');
}

function handleFailure(state, feature, failedState) {
  const retries = (state.retries[failedState] || 0) + 1;
  state.retries[failedState] = retries;
  console.log(`⚠️ Failure reported in state '${failedState}' (retry ${retries}/${RETRY_LIMIT})`);
  if (retries >= RETRY_LIMIT) {
    console.log(`🛑 Max retries exceeded in '${failedState}'. Transitioning to BLOCKED.`);
    state.last_blocked_state = failedState;
    state.current_state = 'BLOCKED';
    state.history.push({ timestamp: new Date().toISOString(), from: failedState, to: 'BLOCKED', trigger: 'MAX_RETRIES_EXCEEDED' });
  }
  saveState(state, feature);
}

function cmdUpdate(flags) {
  if (flags.evidence) {
    die('--evidence is no longer accepted: agent-written evidence cannot be trusted.\n   Record runs with: state-manager.js test --phase red|green --cmd "<test command>"', 2);
  }
  if (!flags.proposal) die(`--proposal <KEY> is required.\n${USAGE}`);
  const feature = featureSlug(flags);
  const dryRun = Boolean(flags['dry-run']);
  const workflow = loadWorkflow();
  const state = loadState(workflow, feature);
  const key = flags.proposal.toUpperCase();
  const now = () => new Date().toISOString();

  if (key === 'INIT') {
    const old = state.current_state;
    const next = freshState(workflow, feature);
    next.history = [...state.history, { timestamp: now(), from: old, to: next.current_state, trigger: 'INIT' }];
    if (dryRun) return console.log(`🧪 Dry run: [${old}] -> [${next.current_state}] (INIT, no write)`);
    saveState(next, feature);
    return console.log(`🔔 TRANSITION: [${old}] -> [${next.current_state}] (INIT)`);
  }

  const from = state.current_state;
  const cfg = workflow.states[from];
  if (!cfg) die(`Current state '${from}' is not defined in workflow.json.`);
  const transitions = cfg.transitions || {};
  const matched = Object.keys(transitions).find((k) => k.toUpperCase() === key);

  if (!matched) {
    if (key === 'FAILURE') {
      if (dryRun) return console.log(`🧪 Dry run: FAILURE would count a retry in '${from}' (no write)`);
      return handleFailure(state, feature, from);
    }
    die(`Proposal '${flags.proposal}' is not a valid transition from '${from}'.\n   Available: ${Object.keys(transitions).join(', ') || '(none — terminal state)'}`);
  }

  const gateName = cfg.gate || from;
  let to = transitions[matched];
  let approval = null;
  let evidence = null;

  if (needsHumanApproval(cfg, matched.toUpperCase())) approval = requireApproval(flags, gateName);
  if (cfg.verify === 'test_runs' && matched.toUpperCase() === 'PASS') {
    evidence = verifyTestRuns(state, flags, gateName);
    approval = approval || evidence.approval;
  }

  if (from === 'BLOCKED' && flags['reset-retries']) {
    const blocked = state.last_blocked_state;
    const resets = state.resets[blocked] || 0;
    if (resets >= RESET_LIMIT) {
      console.log(`⚠️ Max resets (${RESET_LIMIT}/${RESET_LIMIT}) reached for '${blocked}'. Returning to the initial state instead of retrying.`);
      to = workflow.initial || 'DESIGN_NEEDED';
      state.retries = {};
      state.resets = {};
    } else {
      state.resets[blocked] = resets + 1;
      state.retries[blocked] = 0;
      console.log(`🔄 Resetting retries for '${blocked}' (reset ${resets + 1}/${RESET_LIMIT})`);
    }
  }

  if (dryRun) {
    return console.log(`🧪 Dry run: [${from}] -> [${to}] via '${matched}'${approval ? ' (approval present)' : ''} (no write)`);
  }

  if (approval) {
    appendApproval({ timestamp: now(), feature: state.feature, gate: gateName, transition: matched, from, to, user_reply: approval });
  }
  if (evidence) {
    state.last_evidence = evidence;
    state.evidence_history = [...(state.evidence_history || []), { ...evidence, from, to, at: now() }].slice(-50);
    state.test_runs = {};
  }
  if (to === 'BLOCKED') state.last_blocked_state = from;
  if (flags.route) state.route = flags.route;
  if (flags['completed-file']) state.completed_file = flags['completed-file'];
  if (from !== to) state.retries[from] = 0;
  state.current_state = to;
  state.history.push({
    timestamp: now(),
    from,
    to,
    trigger: matched,
    route: flags.route || undefined,
    completed_file: flags['completed-file'] || undefined,
    approved_by_user: approval || undefined,
    evidence_sha256: evidence ? evidence.green.output_sha256 : undefined,
  });
  saveState(state, feature);
  console.log(`🔔 TRANSITION: [${from}] -> [${to}]`);
}

// ---------- pickup: READ-ONLY cold-start resume check ----------
//
// The question a fresh session must answer without guessing: may I write?
//   CLEAN_MATCH   → yes, disk == the state the handoff recorded.
//   FORWARD_DRIFT → yes, but catch up first (clean fast-forward, nothing deleted).
//   DIVERGED      → NO. Evidence is ambiguous or work is missing; repair or ask.
//   NO_HANDOFF    → nothing to verify against; do not invent progress.
//
// Biased deliberately toward DIVERGED: a false DIVERGED costs one question, a
// false CLEAN_MATCH lets an agent overwrite work that only exists in the tree.
// This command never writes: no state save, no mkdir, no log append.

const HANDOFF_REL = 'docs/handoff/latest.md';
const PICKUP_EXIT = { CLEAN_MATCH: 0, FORWARD_DRIFT: 0, DIVERGED: 5, NO_HANDOFF: 6 };

// Any of these in the diff since the handoff means content disappeared → DIVERGED.
// ('R'/'C' keep the bytes, so a rename is progress, not loss.)
const LOSSY_STATUSES = new Set(['D', 'T', 'U']);

function runGit(args) {
  const r = spawnSync('git', args, { encoding: 'utf8', cwd: process.cwd(), maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { ok: false, out: '', err: String(r.error.message || r.error), status: null };
  return { ok: r.status === 0, out: r.stdout || '', err: r.stderr || '', status: r.status };
}

// `git status --porcelain -z` → tokens: "XY <path>\0" (+ "<old-path>\0" for R/C).
// Never split on spaces: paths contain spaces and Vietnamese diacritics.
function parseStatusZ(raw) {
  const tokens = raw.split('\0');
  const entries = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token || token.length < 4) continue;
    const status = token.slice(0, 2);
    const entry = { status: status.trim(), path: token.slice(3) };
    if (status[0] === 'R' || status[0] === 'C') entry.from = tokens[++i] || '';
    entries.push(entry);
  }
  return entries;
}

// `git diff --name-status -z` → tokens: "<status>\0<path>\0" (+ "<old>\0<new>\0" for R/C).
function parseNameStatusZ(raw) {
  const tokens = raw.split('\0');
  const entries = [];
  for (let i = 0; i < tokens.length; i++) {
    const head = tokens[i];
    if (!head) continue;
    const m = /^([A-Z])(\d*)$/.exec(head);
    if (!m) continue;
    const status = `${m[1]}${m[2]}`;
    if (m[1] === 'R' || m[1] === 'C') {
      entries.push({ status, from: tokens[i + 1] || '', path: tokens[i + 2] || '' });
      i += 2;
    } else {
      entries.push({ status, path: tokens[i + 1] || '' });
      i += 1;
    }
  }
  return entries;
}

function handoffSection(text, name) {
  const lines = text.split(/\r?\n/);
  const heading = new RegExp(`^\\s{0,3}#{1,6}\\s*${name}\\b`, 'i');
  const start = lines.findIndex((l) => heading.test(l));
  if (start === -1) return null;
  const body = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s{0,3}#{1,6}\s+\S/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n');
}

function firstLine(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).find((l) => l) || '';
}

// Remove a `#` comment that starts outside any quote, e.g.
//   python3 scripts/lint-skills.py   # 15 skill | 0 error | 0 warn
// -> python3 scripts/lint-skills.py
// A `#` inside '...' or "..." is data, not a comment, so it is preserved.
function stripTrailingComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    // A bare '#' only begins a comment at a token boundary (start, or after whitespace).
    if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).trim();
    }
  }
  return line;
}

function indentOf(line) {
  const m = /^[ \t]*/.exec(String(line || ''));
  return m ? m[0].length : 0;
}

function collapse(text, max = 400) {
  const one = String(text || '').replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

function shaAfterLabel(lines, labelRe) {
  for (const line of lines) {
    const core = line.replace(/^[\s|>*_#-]+/, '');
    if (!labelRe.test(core)) continue;
    const m = /\b[0-9a-fA-F]{40}\b/.exec(line);
    if (m) return m[0].toLowerCase();
  }
  return null;
}

function readHandoff(file) {
  const out = {
    path: HANDOFF_REL, found: false, head: null, tree_sha: null,
    focus: null, verification: [], next_step_1: null, reason: null,
  };
  if (!fs.existsSync(file)) {
    out.reason = `${HANDOFF_REL} not found in ${process.cwd()}`;
    return out;
  }
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    out.reason = `cannot read ${HANDOFF_REL}: ${err.message}`;
    return out;
  }
  out.found = true;
  const lines = text.split(/\r?\n/);
  out.head = shaAfterLabel(lines, /^head\b/i);
  out.tree_sha = shaAfterLabel(lines, /^tree\s*sha\b/i);

  const focus = handoffSection(text, 'Focus');
  out.focus = focus ? collapse(focus.split(/\r?\n/).find((l) => l.trim()) || '', 300) : null;

  const verification = handoffSection(text, 'Verification');
  if (verification) {
    const cmds = [];
    let inFence = false;
    for (const line of verification.split(/\r?\n/)) {
      if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
      if (inFence) {
        // Strip a trailing `# ...` comment OUTSIDE quotes. A handoff annotates each gate
        // with its expected result (`python3 scripts/lint-skills.py  # 15 skill | 0 error`),
        // and joining commands with `&&` would let that `#` comment out every command after
        // it — the session then "verifies" by running one command and silently skipping the
        // rest. Quoted `#` (e.g. --approved-by-user "#42 ok") must survive.
        const cmd = stripTrailingComment(line.trim());
        if (cmd && !cmd.startsWith('#')) cmds.push(cmd);
      }
    }
    if (cmds.length === 0) {
      // No fence: accept inline-code bullets such as "- Command: `npm test`".
      for (const line of verification.split(/\r?\n/)) {
        const m = /`([^`]+)`/.exec(line);
        if (m && /test|verify|check|build|lint/i.test(line)) cmds.push(m[1].trim());
      }
    }
    out.verification = cmds.slice(0, 10);
  }

  const nextSteps = handoffSection(text, 'Next steps');
  if (nextSteps) {
    const stepLines = nextSteps.split(/\r?\n/);
    const start = stepLines.findIndex((l) => /^\s*(\d+)[.)]\s+/.test(l));
    if (start !== -1) {
      const baseIndent = indentOf(stepLines[start]);
      const chunks = [stepLines[start].replace(/^\s*\d+[.)]\s+/, '')];
      for (let i = start + 1; i < stepLines.length; i++) {
        const line = stepLines[i];
        if (line.trim() === '') break;
        // A step's sub-bullets are the indented lines that belong to it (Target files /
        // Action / Verify command / Risk Tier). Breaking on ANY `- ` bullet discarded those
        // and left `next #1` as the bare heading, so stop only on a sibling *number* at the
        // same level or a dedent back to the step's own indentation.
        if (/^\s*\d+[.)]\s+/.test(line) && indentOf(line) <= baseIndent) break;
        if (indentOf(line) <= baseIndent) break;
        chunks.push(line.trim());
      }
      out.next_step_1 = collapse(chunks.join(' '), 1200);
    }
  }

  if (!out.head || !out.tree_sha) {
    out.reason = `${HANDOFF_REL} has no 40-hex HEAD / Tree SHA anchor (v2.0 handoff shape required)`;
  }
  return out;
}

function readFeatures(slug) {
  const rows = [];
  if (!fs.existsSync(FEATURES_DIR)) return rows;
  for (const file of fs.readdirSync(FEATURES_DIR).filter((n) => n.endsWith('.json')).sort()) {
    const feature = file.replace(/\.json$/, '');
    if (slug && feature !== slug) continue;
    let current = null;
    try {
      current = JSON.parse(fs.readFileSync(path.join(FEATURES_DIR, file), 'utf8')).current_state || null;
    } catch {
      current = '<unreadable>';
    }
    rows.push({ slug: feature, current_state: current });
  }
  return rows;
}

function readDecisionsTail(limit = 5) {
  const file = path.join(MEMORY_DIR, 'decisions.tsv');
  if (!fs.existsSync(file)) return [];
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() !== '');
    const rows = lines[0] && lines[0].startsWith('ts\t') ? lines.slice(1) : lines;
    return rows.slice(-limit);
  } catch {
    return [];
  }
}

function gatherGit() {
  const state = { is_repo: false, head: null, tree_sha: null, clean: null, error: null, entries: [] };
  const inside = runGit(['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.out.trim() !== 'true') {
    state.error = inside.ok ? 'not inside a git work tree' : firstLine(inside.err) || 'git rev-parse failed';
    return state;
  }
  state.is_repo = true;
  const head = runGit(['rev-parse', 'HEAD']);
  if (!head.ok) {
    state.error = firstLine(head.err) || 'git rev-parse HEAD failed';
    return state;
  }
  state.head = head.out.trim().toLowerCase();
  const tree = runGit(['rev-parse', 'HEAD^{tree}']);
  state.tree_sha = tree.ok ? tree.out.trim().toLowerCase() : null;
  const status = runGit(['status', '--porcelain', '-z', '--untracked-files=all']);
  state.entries = status.ok ? parseStatusZ(status.out) : [];
  state.clean = status.ok && state.entries.length === 0;
  if (!status.ok) {
    state.error = firstLine(status.err) || 'git status failed';
    return state;
  }
  // A handoff is written AFTER the commit it records, so the handoff file itself
  // (and the memory it summarises) is expected to differ. Treat it as bookkeeping
  // and look at whether any SOURCE path is dirty — otherwise CLEAN_MATCH would be
  // unreachable in practice and agents would learn to ignore the verdict.
  state.substantive = state.entries.filter((e) => !isBookkeepingPath(e.path) && !isBookkeepingPath(e.from));
  state.bookkeeping_dirty = state.entries.length - state.substantive.length;
  return state;
}

// Handoff documents and the memory dir are written by the resume machinery
// itself; they never represent source code that could be lost.
const BOOKKEEPING_PREFIXES = ['docs/handoff/', '.agents/memory/'];

function isBookkeepingPath(p) {
  if (!p) return false;
  const norm = String(p).replace(/\\/g, '/');
  return BOOKKEEPING_PREFIXES.some((prefix) => norm === prefix.slice(0, -1) || norm.startsWith(prefix));
}

// Fingerprint of the tree we would be writing on top of: committed HEAD plus any
// uncommitted source changes. Equal fingerprints + clean source = nothing to lose.
function decideVerdict(handoff, git) {
  if (!handoff.found || !handoff.head || !handoff.tree_sha) {
    return { verdict: 'NO_HANDOFF', reason: handoff.reason || `no usable anchor in ${HANDOFF_REL}` };
  }
  if (!git.is_repo || !git.head) {
    return { verdict: 'DIVERGED', reason: `cannot verify handoff: ${git.error || 'no git HEAD'}` };
  }
  const dirtySource = git.substantive || [];
  const listPaths = (entries) => entries.slice(0, 5).map((e) => `${e.status.trim() || '??'} ${e.path}`).join(', ');
  const dirtyNote = dirtySource.length
    ? `: ${listPaths(dirtySource)}${dirtySource.length > 5 ? `, … ${dirtySource.length - 5} more` : ''}`
    : '';

  // The strongest signal, independent of commit identity: does the tree on disk
  // still contain exactly what the handoff recorded?
  if (git.head === handoff.head) {
    if (git.tree_sha === handoff.tree_sha && dirtySource.length === 0) {
      return { verdict: 'CLEAN_MATCH', reason: 'handoff HEAD + Tree SHA match the working tree exactly' };
    }
    if (git.tree_sha !== handoff.tree_sha) {
      return { verdict: 'DIVERGED', reason: `HEAD matches the handoff but the tree fingerprint does not (recorded ${handoff.tree_sha}, now ${git.tree_sha})` };
    }
    return { verdict: 'DIVERGED', reason: `HEAD and tree match the handoff, but uncommitted source changes exist${dirtyNote} — commit or restore them deliberately before writing` };
  }

  // The recorded commit must still exist here; a shallow clone or a rewritten
  // history that dropped it cannot be verified, so it is never a match.
  const known = runGit(['cat-file', '-e', `${handoff.head}^{commit}`]);
  if (!known.ok) {
    return { verdict: 'DIVERGED', reason: `handoff HEAD ${handoff.head} does not exist in this repository (shallow clone, branch switch, or rewritten history)` };
  }
  const ancestor = runGit(['merge-base', '--is-ancestor', handoff.head, git.head]);
  if (ancestor.status !== 0) {
    return { verdict: 'DIVERGED', reason: `current HEAD is not a descendant of handoff HEAD ${handoff.head} (branch switch or history rewrite)` };
  }
  const count = runGit(['rev-list', '--count', `${handoff.head}..${git.head}`]);
  const ahead = count.ok ? Number(count.out.trim()) : 0;
  if (!ahead) {
    return { verdict: 'DIVERGED', reason: 'HEAD differs from the handoff but no commits separate them — history is inconsistent' };
  }
  if (dirtySource.length) {
    return { verdict: 'DIVERGED', reason: `${ahead} commit(s) ahead of the handoff, and uncommitted source changes exist${dirtyNote} — not a clean fast-forward` };
  }
  return { verdict: 'FORWARD_DRIFT', reason: `clean fast-forward: ${ahead} commit${ahead === 1 ? '' : 's'} after handoff HEAD`, ahead };
}

function cmdPickup(flags) {
  const feature = featureSlug(flags);
  const handoff = readHandoff(path.join(process.cwd(), 'docs', 'handoff', 'latest.md'));
  const git = gatherGit();
  const decision = decideVerdict(handoff, git);

  // Diff the recorded commit against the working tree (committed + uncommitted
  // tracked changes). This is what a fresh session would have to reconcile.
  // Bookkeeping paths are excluded: a handoff is always written after the commit
  // it records, so it always differs from its own anchor.
  let drift = [];
  if (handoff.head && git.is_repo && git.head) {
    const diff = runGit(['diff', '--name-status', '-z', handoff.head, '--', '.']);
    if (diff.ok) drift = parseNameStatusZ(diff.out).filter((d) => !isBookkeepingPath(d.path) && !isBookkeepingPath(d.from));
  }
  const untracked = (git.entries || [])
    .filter((e) => e.status === '??' && !isBookkeepingPath(e.path))
    .map((e) => e.path);
  const bookkeepingDirty = (git.entries || [])
    .filter((e) => isBookkeepingPath(e.path) || isBookkeepingPath(e.from))
    .map((e) => ({ status: e.status, path: e.path }));

  let verdict = decision.verdict;
  let reason = decision.reason;
  if (verdict === 'FORWARD_DRIFT') {
    const lost = drift.filter((d) => LOSSY_STATUSES.has(d.status[0]));
    if (lost.length) {
      verdict = 'DIVERGED';
      reason = `${decision.ahead} commit(s) ahead, but ${lost.length} path(s) were deleted or type-changed since the handoff — treat as lost work`;
    }
  }

  let aheadSubjects = [];
  let ahead = decision.ahead || 0;
  if (verdict !== 'NO_HANDOFF' && handoff.head && git.is_repo && git.head && git.head !== handoff.head) {
    const log = runGit(['log', '--reverse', '--format=%s', `${handoff.head}..${git.head}`]);
    if (log.ok) aheadSubjects = log.out.split(/\r?\n/).filter((l) => l.trim() !== '');
    ahead = aheadSubjects.length || ahead;
  }

  const result = {
    verdict,
    reason,
    checked_at: new Date().toISOString(),
    handoff_path: HANDOFF_REL,
    handoff_found: handoff.found,
    handoff_head: handoff.head,
    handoff_tree_sha: handoff.tree_sha,
    current_head: git.head,
    current_tree_sha: git.tree_sha,
    head_match: Boolean(handoff.head && git.head && handoff.head === git.head),
    tree_match: Boolean(handoff.tree_sha && git.tree_sha && handoff.tree_sha === git.tree_sha),
    is_git_repo: git.is_repo,
    clean: Boolean(git.clean),
    source_clean: (git.substantive || []).length === 0,
    bookkeeping_dirty: bookkeepingDirty,
    commits_ahead: ahead,
    ahead_subjects: aheadSubjects,
    drift,
    untracked,
    focus: handoff.focus,
    verification: handoff.verification,
    next_step_1: handoff.next_step_1,
    feature_filter: feature || null,
    features: readFeatures(feature),
    decisions_tail: readDecisionsTail(5),
    // The recovery recipe is a separate field from the warning about the
    // destructive alternative, so a test can assert each independently.
    recovery: verdict === 'DIVERGED' && git.is_repo
      ? `git restore --source=${handoff.head || '<handoff HEAD>'} -- <path>`
      : null,
    recovery_note: verdict === 'DIVERGED' && git.is_repo
      ? 'restore from the recorded commit; never git reset --hard (it rewrites history and can drop uncommitted work)'
      : null,
  };

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printPickup(result);
  }
  process.exit(PICKUP_EXIT[verdict]);
}

function printPickup(r) {
  const marker = { CLEAN_MATCH: '✅', FORWARD_DRIFT: '➡️ ', DIVERGED: '⛔', NO_HANDOFF: '❔' }[r.verdict];
  console.log(`${marker} pickup: ${r.verdict}`);
  console.log(`   reason:  ${r.reason}`);
  console.log(`   handoff: ${r.handoff_path}${r.handoff_found ? '' : ' (missing)'}`);
  if (r.handoff_head) console.log(`   recorded HEAD: ${r.handoff_head} (match: ${r.head_match ? 'yes' : 'no'})`);
  if (r.handoff_tree_sha) console.log(`   recorded tree: ${r.handoff_tree_sha} (match: ${r.tree_match ? 'yes' : 'no'})`);
  if (r.current_head && r.is_git_repo) {
    const src = r.source_clean ? 'clean' : 'DIRTY';
    console.log(`   current HEAD:  ${r.current_head} (source: ${src})`);
  }
  if (r.focus) console.log(`   focus:   ${r.focus}`);
  if (r.commits_ahead) {
    console.log(`   ahead:   ${r.commits_ahead} commit(s) — read these before writing:`);
    for (const subject of r.ahead_subjects) console.log(`            - ${subject}`);
  }
  if (r.feature_filter) console.log(`   feature: ${r.feature_filter} (filtered)`);
  if (r.features.length) {
    console.log(`   states:  ${r.features.map((f) => `${f.slug}=${f.current_state}`).join(', ')}`);
  }
  if (r.verification.length) console.log(`   verify:  ${r.verification.join('  &&  ')}`);
  if (r.next_step_1) console.log(`   next #1: ${r.next_step_1}`);
  if (r.decisions_tail.length) {
    const last = r.decisions_tail[r.decisions_tail.length - 1].split('\t')[3] || r.decisions_tail[r.decisions_tail.length - 1];
    console.log(`   last decision: ${collapse(last, 160)}`);
  }
  if (r.drift.length) {
    console.log(`   drift vs handoff (${r.drift.length}):`);
    for (const d of r.drift.slice(0, 20)) {
      const extra = d.from ? ` (was ${d.from})` : '';
      console.log(`            ${d.status.padEnd(4)} ${d.path}${extra}`);
    }
    if (r.drift.length > 20) console.log(`            … ${r.drift.length - 20} more`);
  }
  if (r.untracked.length) {
    console.log(`   untracked (${r.untracked.length}):`);
    for (const p of r.untracked.slice(0, 10)) console.log(`            ??   ${p}`);
  }
  if (r.bookkeeping_dirty.length) {
    console.log(`   bookkeeping (${r.bookkeeping_dirty.length}, does not affect the verdict):`);
    for (const e of r.bookkeeping_dirty.slice(0, 5)) console.log(`            ${e.status.padEnd(4)} ${e.path}`);
  }
  if (r.verdict === 'DIVERGED') {
    console.log('   → stop. Do not write over the tree; restore or ask the user.');
    if (r.recovery) console.log(`   → safe recovery: ${r.recovery}`);
    if (r.recovery_note) console.log(`   → ${r.recovery_note}`);
  } else if (r.verdict === 'NO_HANDOFF') {
    console.log('   → no anchor to verify against; write a handoff (ka-handoff) before resuming.');
  } else if (r.verdict === 'FORWARD_DRIFT') {
    console.log('   → catch up: read the commits above, re-run verification, then continue.');
  }
}

// ---------- main ----------

const { command, flags } = parseArgs(process.argv.slice(2));
switch (command) {
  case 'get': cmdGet(flags); break;
  case 'list': cmdList(); break;
  case 'test': cmdTest(flags); break;
  case 'note': cmdNote(flags); break;
  case 'update': cmdUpdate(flags); break;
  case 'pickup': cmdPickup(flags); break;
  default:
    console.log(USAGE);
    process.exit(1);
}
