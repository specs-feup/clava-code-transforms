#!/bin/sh
set -eu

: "${GITHUB_REPOSITORY:?Set GITHUB_REPOSITORY to the owning repository}"
SCRIPT_DIR=$(dirname "$0")
VERSION=$(node -p "require('./release-artifacts/pack.json')[0].version")
TARBALL=$(node "$SCRIPT_DIR/check-release-artifact.mjs" "$VERSION")
SOURCE=$(cat release-artifacts/source-commit.txt)

if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "Refusing recovery: tracked changes exist or Git could not inspect them" >&2
    exit 1
fi
if [ "$(git rev-parse --verify 'HEAD^{commit}')" != "$SOURCE" ]; then
    echo "HEAD does not match the retained nightly source commit" >&2
    exit 1
fi
BRANCH=$(gh api "repos/${GITHUB_REPOSITORY}" --jq .default_branch)
git fetch --quiet origin "refs/heads/$BRANCH"
if [ "$(git rev-parse FETCH_HEAD)" != "$SOURCE" ]; then
    echo "Refusing to recover a nightly from an outdated default branch" >&2
    exit 1
fi

STATUS=$(node "$SCRIPT_DIR/check-nightly.mjs" status "$VERSION")
case "$STATUS" in
    absent)
        node "$SCRIPT_DIR/check-nightly.mjs" preflight "$VERSION"
        npm publish "$TARBALL" --tag nightly --access public
        ;;
    published) ;;
    *) echo "Unexpected registry status: $STATUS" >&2; exit 1 ;;
esac
node "$SCRIPT_DIR/check-nightly.mjs" verify "$VERSION" "$TARBALL"
