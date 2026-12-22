#!/bin/sh
set -eu

VERSION=$(node -p "require('./package.json').version")
node "$(dirname "$0")/check-release-artifact.mjs" >/dev/null
BRANCH=$(gh api "repos/${GITHUB_REPOSITORY}" --jq .default_branch)
if [ "$GITHUB_REF" != "refs/heads/$BRANCH" ]; then
    echo "Refusing to release from outside the default branch" >&2
    exit 1
fi

COMMIT=$(git rev-parse --verify "HEAD^{commit}")
PARENT=$(git rev-parse --verify "HEAD^")
TAG_COMMIT=$(git rev-parse --verify "refs/tags/v$VERSION^{commit}")
if [ "$TAG_COMMIT" != "$COMMIT" ]; then
    echo "Release tag does not identify the validated commit" >&2
    exit 1
fi

git fetch --quiet origin "refs/heads/$BRANCH"
if [ "$(git rev-parse FETCH_HEAD)" != "$PARENT" ]; then
    echo "Refusing to push: the default branch advanced since validation" >&2
    exit 1
fi

node "$(dirname "$0")/check-stable.mjs" "$VERSION"
git push --atomic \
    "--force-with-lease=refs/heads/$BRANCH:$PARENT" \
    "--force-with-lease=refs/tags/v$VERSION:" \
    origin "$COMMIT:refs/heads/$BRANCH" "refs/tags/v$VERSION:refs/tags/v$VERSION"
