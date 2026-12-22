#!/bin/sh
set -eu

TARBALL=$(node "$(dirname "$0")/check-release-artifact.mjs")
VERSION=$(node -p "require('./package.json').version")
node "$(dirname "$0")/check-stable.mjs" "$VERSION"
npm publish "$TARBALL" --tag latest --access public
node "$(dirname "$0")/check-stable.mjs" verify "$VERSION" "$TARBALL"
