#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_PROJECT="watched-test-$$-$RANDOM"

compose() {
  docker compose -p "$TEST_PROJECT" -f "$ROOT_DIR/compose.test.yml" "$@"
}

cleanup_test() {
  local status=$?
  trap - EXIT INT TERM
  compose down -v || status=1
  exit "$status"
}

trap cleanup_test EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ "${1:-}" == "--" ]]; then
  shift
fi

printf 'API E2E · %s\n' "$TEST_PROJECT"
compose build api
compose run --rm api pnpm exec jest --config ./test/jest-e2e.json "$@"
