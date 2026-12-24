#!/usr/bin/env sh
# Runs the story screenshot tests in the Playwright Linux image that CI uses, so that text renders the same
# in both. Builds Storybook on the host first. Arguments go to `playwright test`:
#   npm run test:visual -- -g ui-modal          only the tests whose title matches
#   npm run test:visual:update -- -g ui-modal   rewrite their baselines
set -eu
cd "$(dirname "$0")/.."

# The image must hold the browsers of the installed @playwright/test, so its tag follows that version.
version=$(node -p "require('@playwright/test/package.json').version")

npm run build-storybook

tty=""
[ -t 1 ] && tty="-t"
# shellcheck disable=SC2086
exec docker run --rm --init --ipc=host $tty \
  --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/work -w /work \
  "mcr.microsoft.com/playwright:v$version-noble" \
  npx playwright test -c playwright-storybook.config.ts "$@"
