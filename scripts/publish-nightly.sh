#!/bin/sh
set -eu

DEFAULT_BRANCH=$(gh api "repos/${GITHUB_REPOSITORY}" --jq .default_branch)
if [ "$GITHUB_REF" != "refs/heads/$DEFAULT_BRANCH" ]; then
    echo "Refusing to publish from outside the default branch" >&2
    exit 1
fi

git fetch --quiet origin "refs/heads/$DEFAULT_BRANCH"
if [ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ]; then
    echo "Refusing to publish an outdated default-branch revision" >&2
    exit 1
fi

VERSION=$(node -p "require('./package.json').version")
TARBALL=$(node scripts/check-release-artifact.mjs)
node scripts/check-nightly.mjs preflight "$VERSION"
npm publish "$TARBALL" --tag nightly --access public
node scripts/check-nightly.mjs verify "$VERSION" "$TARBALL"
