#!/usr/bin/env sh
# Runs Playwright tests in the Linux image that CI uses, so that text renders the same in both and all three browsers
# are there. The first argument is the config, the others go to `playwright test`. package.json has the calls:
#   npm run test:visual -- -g ui-modal          only the tests whose title matches
#   npm run test:visual:update -- -g ui-modal   rewrite their baselines
#   npm run test:sound -- --project webkit      one browser
set -eu
cd "$(dirname "$0")/.."
config=$1
shift

# The image must hold the browsers of the installed @playwright/test, so its tag follows that version.
version=$(node -p "require('@playwright/test/package.json').version")

tty=""
[ -t 1 ] && tty="-t"
# shellcheck disable=SC2086
exec docker run --rm --init --ipc=host $tty \
  --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/work -w /work \
  "mcr.microsoft.com/playwright:v$version-noble" \
  npx playwright test -c "$config" "$@"
