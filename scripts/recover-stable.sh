#!/bin/sh
set -eu

: "${GITHUB_REPOSITORY:?Set GITHUB_REPOSITORY to the owning repository}"
SCRIPT_DIR=$(dirname "$0")
VERSION=$(node -p "require('./package.json').version")
TARBALL=$(node "$SCRIPT_DIR/check-release-artifact.mjs")

if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "Refusing recovery: tracked changes exist or Git could not inspect them" >&2
    exit 1
fi
COMMIT=$(git rev-parse --verify "HEAD^{commit}")
TAG_COMMIT=$(git rev-parse --verify "refs/tags/v$VERSION^{commit}")
if [ "$TAG_COMMIT" != "$COMMIT" ]; then
    echo "Local release tag does not identify HEAD" >&2
    exit 1
fi

BRANCH=$(gh api "repos/${GITHUB_REPOSITORY}" --jq .default_branch)
git fetch --quiet origin "refs/tags/v$VERSION"
if [ "$(git rev-parse 'FETCH_HEAD^{commit}')" != "$COMMIT" ]; then
    echo "Remote release tag does not identify the retained release commit" >&2
    exit 1
fi
git fetch --quiet origin "refs/heads/$BRANCH"
if ! git merge-base --is-ancestor "$COMMIT" FETCH_HEAD; then
    echo "Remote default branch does not contain the release commit" >&2
    exit 1
fi

STATUS=$(node "$SCRIPT_DIR/check-stable.mjs" status "$VERSION")
case "$STATUS" in
    absent)
        node "$SCRIPT_DIR/check-stable.mjs" "$VERSION"
        npm publish "$TARBALL" --tag latest --access public
        ;;
    published) ;;
    *) echo "Unexpected registry status: $STATUS" >&2; exit 1 ;;
esac
node "$SCRIPT_DIR/check-stable.mjs" verify "$VERSION" "$TARBALL"
