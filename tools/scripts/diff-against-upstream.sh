#!/usr/bin/env bash
# Proves the built packages carry the same code as upstream @ts-rest/*@<upstreamVersion>.
# Packs each upstream package from the public npm registry, normalises version and
# package-name strings in both trees, then diffs every .js/.mjs/.cjs/.d.ts file.
# Usage: bash tools/scripts/diff-against-upstream.sh 3.53.0-rc.1
# Exits 0 when identical; prints the differences and exits 1 otherwise.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: $0 <upstreamVersion>" >&2
  exit 2
fi

upstream_version="$1"
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
dist_root="$repo_root/dist/libs/ts-rest"
fork_version="$(node -p "require('$dist_root/core/package.json').version")"
work_dir="$(mktemp -d "${TMPDIR:-/tmp}/ts-rest-upstream-diff.XXXXXX")"
trap 'rm -rf "$work_dir"' EXIT

escape_regex() {
  printf '%s' "$1" | sed -e 's/[][\.*^$/]/\\&/g'
}
upstream_re="$(escape_regex "$upstream_version")"
fork_re="$(escape_regex "$fork_version")"

# Copy the code files of $1 into $2, normalising version and package-name strings.
normalise_tree() {
  local source_dir="$1" target_dir="$2"
  mkdir -p "$target_dir"
  (cd "$source_dir" && find . -type f \( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' -o -name '*.d.ts' \)) |
    while IFS= read -r file; do
      mkdir -p "$target_dir/$(dirname "$file")"
      sed -e "s/$upstream_re/VERSION/g" \
        -e "s/$fork_re/VERSION/g" \
        -e 's#@orchid-security/ts-rest-#@ts-rest/#g' \
        "$source_dir/$file" >"$target_dir/$file"
    done
}

status=0
for pkg in core nest open-api; do
  if [ ! -d "$dist_root/$pkg" ]; then
    echo "missing $dist_root/$pkg; build first" >&2
    exit 1
  fi

  pack_dir="$work_dir/pack/$pkg"
  mkdir -p "$pack_dir"
  tarball="$(cd "$pack_dir" && npm pack "@ts-rest/$pkg@$upstream_version" --registry=https://registry.npmjs.org --silent)"
  tar -xzf "$pack_dir/$tarball" -C "$pack_dir"

  normalise_tree "$pack_dir/package" "$work_dir/upstream/$pkg"
  normalise_tree "$dist_root/$pkg" "$work_dir/fork/$pkg"

  file_count="$(find "$work_dir/upstream/$pkg" -type f | wc -l | tr -d ' ')"
  if diff -ru "$work_dir/upstream/$pkg" "$work_dir/fork/$pkg"; then
    echo "[$pkg] identical to @ts-rest/$pkg@$upstream_version ($file_count code files)"
  else
    echo "[$pkg] DIFFERS from @ts-rest/$pkg@$upstream_version" >&2
    status=1
  fi
done

exit "$status"
