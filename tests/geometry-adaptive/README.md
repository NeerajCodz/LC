# GEO-006 paired CPU experiment

This opt-in test compares uniform vs stage-aware axial sampling of one Rose
petal and two Borage surfaces. It checks equal output counts, the full
source-evaluation ledger, semantic UVs, periodic wrap, and direct held-out
bloom geometry at 5/16. It does not measure physical dimensions or renderer
performance, certify a flower, approve a release, or close issue #80.

## Run

Use the repository's locked dependencies: Node 24, tsx 4.23.13 and Three
0.185.0. The test uses Git objects, not branch names or a copy of another PR's
code. Imported worktree sources must match the pinned blob exactly or use its
Git-converted CRLF representation. The test does not fetch objects, write
report files or modify the worktree.

From the repository root, provision any **missing** pins yourself. The PR
ref is public but can move. If its tip differs from the pinned commit,
stop rather than testing a replacement.

```sh
(
  set -eu
  export GIT_NO_LAZY_FETCH=1 GIT_NO_REPLACE_OBJECTS=1
  lc=https://github.com/NeerajCodz/LC.git
  base=d0d365e56b837539a27552d880d9fbaa3a5e09e8
  rose=80ebe6ab172f152fc0486e2028834d9051b38ac1

  if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
    git fetch --no-tags --depth=1 "$lc" "$base"
    test "$(git rev-parse --verify FETCH_HEAD)" = "$base"
  fi
  if ! git cat-file -e "$rose^{commit}" 2>/dev/null; then
    git fetch --no-tags --depth=1 "$lc" refs/pull/609/head
    test "$(git rev-parse --verify FETCH_HEAD)" = "$rose" || {
      printf '%s\n' 'PR #609 changed: expected pinned 80ebe6ab.' >&2
      exit 1
    }
  fi
  git cat-file -e "$base^{commit}"
  git cat-file -e "$rose^{commit}"
  TSX_DISABLE_CACHE=1 node --import tsx --test tests/geometry-adaptive/paired.test.ts
)
```

The nested entry is not selected by the default `tests/*.test.ts` glob.
Keep uniform as the baseline if a candidate trades away quality or spends
more work. Equal sample counts alone are not equal work. In particular,
retaining uniform does not certify its surface normals.
