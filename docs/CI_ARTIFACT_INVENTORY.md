# PUB-CI-01B — artifact transfer inventory

Snapshot: main 64cb7e9c326f2200a5e1c2f3af4f980922fe47ba, 2026-12-08. All 42 workflow sources inspected for upload-artifact/download-artifact, gh run download, Pages artifact/deploy actions. This is a source inventory, not proof of absence of external/manual consumers. No download action found in this snapshot. No bulk changes to upload policy in this PR. Other branches (e.g. archived recovery #951) not included; re-scan current main before any policy change.

| Workflow | Artifact names | Classification |
|---|---|---|
| student-dashboard-tests.yml | student-migration-recovery-report | Required/reviewed inventory; retain |
| student-dashboard-tests.yml | volodia-statics-20261128, daniil-site-review-20261023, timofey-site-review-20261017, mark-browser-20261009, xenia-klykova-site-review-20261109, xenia-klykova-site-review-20261009, ekaterina-browser-20261009, nikol-site-review-20261023, xenia-browser-20261008 | Browser screenshots; diagnostic candidates, external consumers unverified |
| student-dashboard-tests.yml | practice-coverage-report | Review/diagnostic report; retain until consumers verified |
| mathml-layout-regression.yml | mathml-static-inventory, mathml-browser-<shard> | Diagnostic JSON; #953 separates upload from mandatory assertions |
| heatmap-browser-audit.yml | heatmap-browser-shard-<shard> | Browser parity reports/screenshots; retain until consumers verified |
| heatmap-audit.yml | heatmap-review-pack | Required reviewed write-set/reports; retain |
| heatmap-apply-reviewed.yml | heatmap-reviewed-write-set | Required reviewed patch/reports; retain |
| anna-math-browser-qa.yml | anna-math-browser | Browser QA diagnostic candidate |
| browser-jaroslav-20261012.yml | jaroslav-20261012-browser-screenshots | Diagnostic candidate |
| browser-jaroslav-vereschagin-editorial.yml | jaroslav-editorial-browser-screenshots | Diagnostic candidate |
| ekaterina-171026-review.yml | ekaterina-171026-review-screenshots | Diagnostic candidate |
| ekaterina-171126-review.yml | ekaterina-171126-review-screenshots | Diagnostic candidate |
| ekaterina-281026-review.yml | ekaterina-281026-review-screenshots | Diagnostic candidate |
| grisha-oct21-release-review.yml | grigory-21-oct-browser-review | Diagnostic candidate |
| ivan-kinematics-browser.yml | ivan-kinematics-screenshots | Diagnostic candidate |
| jaroslav-editorial-qa.yml | jaroslav-editorial-browser-screenshots | Diagnostic candidate |
| kirill-2026-10-31-geometry.yml | kirill-31-oct-browser-screenshots | Diagnostic candidate |
| kirill-2026-11-10-browser.yml | kirill-10-nov-screenshots | Diagnostic candidate |
| kirill-2026-11-28-browser.yml | kirill-28-nov-powers-screenshots | Diagnostic candidate |
| kirill-2026-11-29-browser.yml | kirill-29-nov-angles-screenshots | Diagnostic candidate |
| kirill-geometry-review.yml | kirill-geometry-review-screenshots | Diagnostic candidate |
| matvey-editorial-browser.yml | matvey-editorial-viewport-screenshots | Diagnostic candidate |
| nastya-editorial-browser.yml | nastya-editorial-qa | Diagnostic candidate |
| sofya-20261127-geometry.yml | sofya-20261127-browser-review | Diagnostic candidate |
| sofya-20261129-algebra.yml | sofya-20261129-browser-review | Diagnostic candidate |
| sofya-geometry-review.yml | sofya-geometry-browser-screenshots | Diagnostic candidate |

No artifact transfer action matched: anna-2026-12-02-publication.yml, denis-2026-11-30-publication.yml, denis-mathml-20261016.yml, deploy-student-static.yml (separate SSH release handoff), filipp-2026-12-01-publication.yml, jaroslav-2026-11-30-publication.yml, jaroslav-2026-12-03-publication.yml, learning-coverage-audit.yml, learning-coverage-recovery.yml, mark-2026-11-29-publication.yml, matvey-2026-12-03-publication.yml, nikol-historical-evidence.yml, teacher-navigation.yml, timofey-legacy-evidence.yml, unpack-sofya-31-07-26.yml, vereschagin-2026-11-30-publication.yml, vereschagin-2026-12-03-publication.yml, xenia-2026-12-01-publication.yml.

## Retry policy (initial bounded classifier)

`scripts/ci/retry-policy.mjs` accepts structured evidence for one failed job. Only the exact previously observed GitHub ArtifactService CreateArtifact timeout on an artifact upload step is eligible, at most two retries (30/60 seconds). Unknown, mixed, assertion, missing evidence, cancelled, and exhausted attempts are blocked. The Heatmap workflow has a narrowly scoped executor in `scripts/ci/retry-controller.mjs` and `publication-infrastructure-retry.yml`. It reads trusted GitHub run/PR/job metadata, requires an unchanged workflow and a successful functional step, and matches the exact timestamped upload error. It uses the GitHub attempt number for budgeting and rechecks run identity and current PR base/head immediately before re-running failed jobs. The dependent parity gate is re-run by GitHub as part of the same attempt. Extend signatures only after documented real failures and negative fixtures. Chromium cleanup is fixed at source, not whitelisted.

## Teardown

PR #949 job 147496990083 log shows PASS all 12 July evidence anchors then ENOTEMPTY removing /tmp/timofey-evidence-*/Default. New helper waits for owned child exit, escalates TERM to KILL after a bounded grace period, retries only transient filesystem cleanup errors using Node rm, retains primary assertion and cleanup errors in AggregateError. Tests spawn controlled children; no functional browser assertions are removed. A persistent cleanup failure remains a failing job.
