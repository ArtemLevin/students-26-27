# HM-02 historical recovery

This is a dedicated migration of reviewed teaching coverage for an already registered lesson. Normal publication is unchanged. The initial implementation is deliberately narrow: one cabinet, one existing lesson, additive canonical outcomes, no existing competency reconciliation, no mastery claims, no new practice assignments.

## Review and apply

1. Examine the actual lesson and catalog. Record each competency, existing HTML anchor, relation, confidence, decision, basis, exact source and reason for leaving practice unassigned. Include a review ID. Keep the eight approved exclusions.
2. Record Git blob IDs for the exact contract, catalog, HTML, metadata and registry bytes in `expectedBefore`. Obtain these from GitHub or `git hash-object --no-filters <path>`; an altered checkout is intentionally rejected. The transaction additionally checks SHA-256 snapshots.
   For lessons rendered from reviewed external local scripts, opt in with `expectedDependencies`: a nonempty object mapping repository-relative script paths (for example `students/timofey/site/assets/lesson-data.js` and `students/timofey/site/assets/lesson.js`) to their exact Git blob IDs. It must include every directly referenced script; only quoted relative .js paths contained in the cabinet site are supported. These dependencies are checked before preview, apply and exact replay, and included in protected SHA-256 preconditions and postflight. They are never written by recovery. This is intentionally opt-in to preserve compatibility with previously sealed manifests; indirect imports and remote sources require additional design. Static evidence anchors and real browser navigation still need separate verification.
3. Preview (default is read-only):

   ```sh
   node scripts/recover-learning-coverage.mjs <manifest.json> --dry-run
   ```

4. Review the report and candidate changes. Copy its two `expectedAfter` Git blob IDs into the manifest only after reviewing the candidate. A manifest with unresolved review decisions is not executable. Commit the sealed manifest with the migration for traceability.
5. Apply on a dedicated clean branch and review the diff:

   ```sh
   node scripts/recover-learning-coverage.mjs <sealed-manifest.json> --apply
   node scripts/student.mjs validate
   node scripts/sync-learning-coverage.mjs --check
   node shared/student-dashboard/learning-coverage.browser.mjs
   ```

6. Repeat apply to verify idempotency before committing. A second run against the exact reviewed after state is a no-op; other registry or metadata changes invalidate the manifest. For subsequent lessons prepare a fresh manifest against the updated registry. Reconcile already-linked or legacy-ID evidence separately; the initial tool refuses it rather than silently duplicating or upgrading evidence.

The only intended writes are the existing metadata file and its registry record, in a rollback-capable transaction. Full cabinet validation runs before and after the write; protected authority inputs (including mastery, KTP and practice config) are checked. New canonical links have `masteryClaim: null`; new registry entries explicitly exclude assignment generation (`practiceDisposition: none`) with a rationale in the manifest. Existing practice enrichment, metadata and legacy records are preserved.

## First pilot

The preview manifest for Timofey's 2026-07-21 lesson contains five conservative `touched` links derived from the explanatory HTML sections. Training exercise completion and assessment were not inferred. The preview is tied to the initial registry revision; after real migration it is an archived evidence record and should not be replayed as an unsealed input on a later registry.

The original recovery CI applied a temporary sealed copy in a disposable checkout, confirming the exact two-file diff, 64 → 66 unique skills and a no-op replay. The actual pilot commits the sealed manifest and the exact reviewed candidate blobs together. Recovery CI now verifies newly added or modified `*.sealed.json` manifests against the PR checkout, requiring a no-op replay, runs the scoped structural audit and checks all coverage pages. Historical manifests are retained for traceability and are not replayed against later registry revisions. One lesson migration per PR is the initial workflow; do not combine multiple sequential manifests for the same registry in a single PR.

The current phase does not address unregistered lessons, catalog expansion, subject routing, historical mastery discrepancies, or pedagogical review of all material. Those belong to subsequent stages.

## Accelerated batch recovery

Use one manifest for two or more distinct lessons of one cabinet: `{version:1, studentId, reviewId, lessons:[...]}`. Each entry is an ordinary unsealed reviewed lesson manifest; all entries must name the same original registry hash. The dry-run independently validates each entry against the original state, composes the final registry in memory, checks final package parity and returns `expectedAfter: {registry, metadata: {"YYYY-MM-DD": hash, ...}}`. Seal only after reviewing the candidate. Run the same CLI with `--apply`; the entire batch updates one registry and all selected metadata in a single rollback-capable transaction. Exact final replay verifies every lesson and produces no writes. Partial state, duplicate dates, stale inputs, invalid anchors and unresolved review decisions fail closed. Commit one batch sealed manifest, not separate sequential seals. The existing CI automatically verifies the new batch manifest with the same replay gate. One cabinet per batch remains the limit; independent cabinets may be processed in parallel.
