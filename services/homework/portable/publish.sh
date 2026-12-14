#!/usr/bin/env bash
# CI-only. Build committed main, never rebase an HTML snapshot over newer data.
set -euo pipefail
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
auth=$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)
echo "::add-mask::$auth"
unset GH_TOKEN
for attempt in 1 2 3 4; do
  npm ci --prefix services/homework/portable --ignore-scripts --no-audit --no-fund
  node services/homework/portable/build.mjs
  if git diff --quiet HEAD -- homework.html && git ls-files --error-unmatch homework.html >/dev/null; then
    echo 'HAOS · homework.html already current' >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
  git add -- homework.html
  git commit --only -m 'HAOS: refresh offline homework.html' -- homework.html
  if git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $auth" push origin HEAD:main; then
    echo "HAOS · homework.html · $(git rev-parse HEAD)" >> "$GITHUB_STEP_SUMMARY"
    exit 0
  fi
  if [ "$attempt" = 4 ]; then exit 1; fi
  git fetch --no-tags --depth=1 --filter=blob:none origin main
  git checkout --detach FETCH_HEAD
done
