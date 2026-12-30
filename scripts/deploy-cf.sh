#!/usr/bin/env bash
# Deploy AI Nav to Cloudflare Workers + D1 + Workers AI with secrets from `.env.prod`.
# Plain `cf deploy` without `--secrets-file` does not upload secrets.
set -euo pipefail

cd "$(dirname "$0")/.."

env_file="${DEPLOY_ENV_FILE:-.env.prod}"
if [[ ! -f "$env_file" ]]; then
  echo "Missing $env_file. Create it with JWT_SECRET (>=32 chars) and BECOMEOPC_CLIENT_SECRET (or ADMIN_PASSWORD)." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$env_file"
set +a

if [[ -z "${JWT_SECRET:-}" ]]; then
  echo "JWT_SECRET must be set in $env_file." >&2
  exit 1
fi

if (( ${#JWT_SECRET} < 32 )); then
  echo "JWT_SECRET must be at least 32 characters long." >&2
  exit 1
fi

if [[ -z "${BECOMEOPC_CLIENT_SECRET:-}" && -z "${ADMIN_PASSWORD:-}" ]]; then
  echo "Set at least one of BECOMEOPC_CLIENT_SECRET or ADMIN_PASSWORD in $env_file." >&2
  exit 1
fi

CF_TARGET=1 bunx cf deploy --secrets-file "$env_file" "$@"
