#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
scope=(. ':(exclude)packages/client')

if [[ ${1:-} == --staged ]]; then
  git diff --cached --check -- "${scope[@]}"
  # A file moved out of the API must still trigger the dependency check.
  git diff --cached --no-renames --name-only -z -- "${scope[@]}" > "$tmp/paths"
  [[ -s "$tmp/paths" ]] || exit 0

  # Use Git's selected index, including partial commits and GIT_INDEX_FILE.
  mkdir "$tmp/tree"
  git ls-files -z -- "${scope[@]}" | git checkout-index -z --stdin --prefix="$tmp/tree/"
  cd "$tmp/tree"
else
  git ls-files --cached --others --exclude-standard -z -- "${scope[@]}" > "$tmp/paths"
fi

api=false
api_files=()
while IFS= read -r -d '' path; do
  case "$path" in
    packages/api/*.ts)
      api=true
      [[ ! -f "$path" ]] || api_files+=("./${path#packages/api/}")
      ;;
    packages/api/src/*|packages/api/test/*|packages/api/.dependency-cruiser.mjs) api=true ;;
    packages/api/package.json|packages/api/tsconfig*.json) api=true ;;
    package.json|pnpm-lock.yaml|pnpm-workspace.yaml) api=true ;;
    scripts/*.sh|.githooks/pre-commit)
      [[ ! -f "$path" ]] || bash -n "$path"
      ;;
  esac
done < "$tmp/paths"

$api || exit 0
cd packages/api
if [[ ${1:-} == --staged ]]; then
  ln -s "$root/packages/api/node_modules" node_modules
fi
if [[ ! -x node_modules/.bin/depcruise ]]; then
  echo 'Missing API dependencies. Run pnpm install in the repository root.' >&2
  exit 1
fi

status=0
echo 'API · Dependency Cruiser'
node_modules/.bin/depcruise --config .dependency-cruiser.mjs src test || status=1

echo 'API · TypeScript'
# The build config excludes tests. Avoid reporting source errors twice.
if node_modules/.bin/tsc --noEmit -p tsconfig.build.json; then
  node_modules/.bin/tsc --noEmit -p tsconfig.json || status=1
else
  status=1
fi

if (( ${#api_files[@]} )); then
  echo 'API · ESLint + Prettier'
  node_modules/.bin/eslint "${api_files[@]}" || status=1
fi

exit "$status"
