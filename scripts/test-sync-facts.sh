#!/usr/bin/env bash
# Fact-sync fixture tests for scripts/sync-facts.mjs.
#
# The rewrite path used to splice each match using the pre-edit offset while iterating
# left-to-right. When a number changed width ("9" -> "15") and appeared more than once in
# the same file, every later offset was stale and the text after the match was corrupted:
#   'Dòng 1: Bộ 9 skill... Dòng 2: Bộ 9 skill mạnh.'
#   -> 'Dòng 1: Bộ 15 skill... Dòng 2:Bộ 15 skilll mạnh.'
# This suite pins that shut: it rewrites a fixture with >= 2 width-changing matches on one
# line and asserts the surrounding text survives byte-for-byte.
#
# Historically this file built a full repo copy (tar) per fixture and ran the whole CLI, whose
# computeFacts re-runs test-state-manager.sh — ~30s to test a text-rewrite function. The suite
# now drives sync-facts.mjs's pure exports directly (no tar, no copy, no shell-out) and keeps
# end-to-end cases that run the real CLI over a repo-SHAPED fixture tree; see
# scripts/test-sync-facts.mjs. This wrapper stays so CI, AGENTS.md and the gate table keep
# calling `bash scripts/test-sync-facts.sh`.
#
# Usage:
#   bash scripts/test-sync-facts.sh              # fast suite (~0.5s)
#   bash scripts/test-sync-facts.sh --real-repo  # + real repo via the real children (~5s)
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$HERE/test-sync-facts.mjs" "$@"
