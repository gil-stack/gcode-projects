#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../work/t3code"
test -d .git && test -f apps/server/src/orchestration-v2/projectArchitect.ts || {
  echo "Prepara la copia con node scripts/prepare.mjs" >&2
  exit 1
}
umask 077
sandbox="$PWD/.git/gcode-pilot"
mkdir -p "$sandbox"/{codex,claude,data}
unset OPENAI_API_KEY ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN CODEX_API_KEY
export CODEX_HOME="$sandbox/codex" CLAUDE_CONFIG_DIR="$sandbox/claude"
export T3CODE_TELEMETRY_ENABLED=0 T3CODE_DEV_SEED=0 T3CODE_PORT_OFFSET=462 T3CODE_PROJECT_ARCHITECT="${T3CODE_PROJECT_ARCHITECT:-1}"
exec pnpm exec vp run dev --no-seed --home-dir "$sandbox/data" --host 127.0.0.1
