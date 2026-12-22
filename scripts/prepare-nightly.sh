#!/bin/sh
set -eu

BASE_VERSION=$(node -p "require('./package.json').version")
TIMESTAMP=$(date -u +'%Y%m%d%H%M%S')
RUN_ID="${GITHUB_RUN_ID:?GITHUB_RUN_ID is required}"
ATTEMPT="${GITHUB_RUN_ATTEMPT:-1}"
NIGHTLY_VERSION="${BASE_VERSION}-nightly.${TIMESTAMP}.${RUN_ID}.${ATTEMPT}"

node scripts/check-nightly.mjs preflight "$NIGHTLY_VERSION"
npm --no-git-tag-version version "$NIGHTLY_VERSION"
