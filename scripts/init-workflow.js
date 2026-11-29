#!/usr/bin/env node
'use strict';

/**
 * init-workflow.js — Optional 1-command Tier-2 runtime initializer for a target project.
 * (Skills already work with zero setup in Tier-1 mode; run this only when a repo wants
 * mechanical gate enforcement via .agents/scripts/state-manager.js.)
 *
 * Usage:
 *   node scripts/init-workflow.js <target-repo> [--profile lite|full] [--with-skills] [--dry-run]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const START = '<!-- ka:intake-rule:start -->';
const END = '<!-- ka:intake-rule:end -->';

const INTAKE_BLOCK = `${START}
## Intake & Safety Rules (always active)

1. **Requirement Check (\`ka-intake\`)**: Before implementing non-trivial requests, check business completeness (actor, trigger, input, output, success criteria, edge cases, constraints, scope). Ask material gaps in **one batched message**; skip for typos/cosmetic/read-only requests. Never guess destructive, auth, or billing rules even under urgency.
2. **Git Safety (\`git-guardian\`)**: Inspect \`git status\` before mutating git state; never run \`reset --hard\`, \`push --force\`, \`clean -fd\`, or unprompted branch/commit mutations.
3. **Language Mirroring**: Keep code, commands, commits, and state payloads in English; reply in the user's prompt language (Vietnamese or English).
${END}`;

function parseArgs(argv) {
  let target = null;
  let profile = 'lite';
  let withSkills = false;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--profile' && argv[i + 1]) { profile = argv[++i]; }
    else if (a === '--with-skills') { withSkills = true; }
    else if (a === '--dry-run') { dryRun = true; }
    else if (!a.startsWith('--') && !target) { target = a; }
    else {
      console.error(`Usage: node scripts/init-workflow.js <target-repo> [--profile lite|full] [--with-skills] [--dry-run]`);
      process.exit(1);
    }
  }
  if (!target || !['lite', 'full'].includes(profile)) {
    console.error(`Usage: node scripts/init-workflow.js <target-repo> [--profile lite|full] [--with-skills] [--dry-run]`);
    process.exit(1);
  }
  return { target: path.resolve(target), profile, withSkills, dryRun };
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

const { target, profile, withSkills, dryRun } = parseArgs(process.argv.slice(2));
if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
  console.error(`❌ Target directory not found: ${target}`);
  process.exit(1);
}

const wfSrc = path.join(ROOT, 'runtime-templates', profile === 'lite' ? 'workflow.lite.json' : 'workflow.json');
const smSrc = path.join(ROOT, 'runtime-templates', 'state-manager.js');

if (dryRun) {
  console.log(`[dry-run] Would initialize Tier-2 (${profile}) runtime in ${target}${withSkills ? ' + copy skills/' : ''}`);
  process.exit(0);
}

fs.mkdirSync(path.join(target, '.agents', 'scripts'), { recursive: true });
fs.mkdirSync(path.join(target, '.agents', 'config'), { recursive: true });
fs.mkdirSync(path.join(target, '.agents', 'memory'), { recursive: true });

const smDest = path.join(target, '.agents', 'scripts', 'state-manager.js');
fs.copyFileSync(smSrc, smDest);
fs.chmodSync(smDest, 0o755);
fs.copyFileSync(wfSrc, path.join(target, '.agents', 'config', 'workflow.json'));

if (withSkills) {
  copyDir(path.join(ROOT, 'skills'), path.join(target, '.agents', 'skills'));
}

const gitignorePath = path.join(target, '.gitignore');
const gi = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
if (!gi.includes('.agents/memory')) {
  fs.writeFileSync(gitignorePath, `${gi.replace(/\s*$/, '')}\n.agents/memory/\n`.replace(/^\n/, ''), 'utf8');
}

const agentsMdPath = path.join(target, 'AGENTS.md');
let md = fs.existsSync(agentsMdPath) ? fs.readFileSync(agentsMdPath, 'utf8') : '# AGENTS.md\n';
if (md.includes(START) && md.includes(END)) {
  const s = md.indexOf(START);
  const e = md.indexOf(END) + END.length;
  md = `${md.slice(0, s)}${INTAKE_BLOCK}${md.slice(e)}`;
} else {
  md = `${md.replace(/\s*$/, '')}\n\n${INTAKE_BLOCK}\n`;
}
fs.writeFileSync(agentsMdPath, md, 'utf8');

console.log(`✅ Initialized Tier-2 (${profile}) workflow runtime in ${target}`);
if (withSkills) console.log(`✅ Copied skills/ into ${path.join(target, '.agents', 'skills')}`);
