#!/bin/sh
set -eu

npm run build
npm run check:package
npm run lint
npm run typecheck:test
npm test -- --runInBand
