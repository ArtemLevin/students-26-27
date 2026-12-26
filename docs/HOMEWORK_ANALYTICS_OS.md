# Homework Analytics OS (HAOS) — RFC, дорожная карта и журнал реализации

Дата: 2026-12-11. Статус: REVIEW — RFC на согласовании, синтетические прототипы HAOS-01–05.
Владелец продукта и утверждение педагогических правил: преподаватель.
Этот документ — живой план. Обновлять после каждого рабочего пакета; записывать PR, SHA, результаты CI, ограничения, миграции и проверку main. Не отмечать DONE до фактической проверки критериев приёмки и merge. Отдельно различать MERGED и DEPLOYED/VERIFIED.

## 1. Цель и границы

Единый педагогический цикл: назначение → сдача → проверка → подтверждение → аналитика → коррекция → повторная проверка → планирование. Система отвечает на вопросы о количестве, качестве, сроках, повторяемости ошибок и подтверждённом освоении компетенций. Первичный пользователь — преподаватель; вторичный — ученик, которому доступна только собственная разрешённая сводка. Родительские отчёты — опциональный поздний этап.

MVP: один преподаватель, один предмет, один пилотный кабинет, формирование назначений из тренировочного блока чек-листа с ручным вводом для исключений, приём структурированных черновиков HomeworkReviewOS, явное подтверждение, локальное защищённое хранилище, общая и индивидуальная страницы, метрики, экспорт/восстановление. Отдельный сквозной сценарий с корректировкой и повторной попыткой обязателен. Не строить на первом этапе ML-прогнозирование, чат, универсальную LMS, микросервисы или собственную систему OCR. Самостоятельность не выводить из стиля почерка или ответа; только явные сведения.

### Изменение от 12.12.2026

Основной маршрут — чек-лист → список назначений по дням → сдача → полная сверка HomeworkReviewOS → отбор замечаний для ученика → подтверждение → аналитика. Регистрация назначения совмещается с выдачей. Подтверждение проверенных строк можно совместить с публикацией ревью. Для работы без ошибок оно доступно и без публикации. Ручное заполнение дублирующего журнала исключаем из штатного сценария.

- [Аудит и правила сопоставления](homework/intake-audit.md)
- [Обзор преподавателя и автономная демонстрация](homework/dashboard.md)
- [Приём черновиков HomeworkReviewOS и подтверждение](homework/review-import.md)
- [Подготовка, выдача и миграция SQLite 002](homework/registration.md)
- [Сверка текста PDF, SQLite и восстановление](homework/local-runbook.md)
- [Проверка комплектности, досылки и перепроверка](homework/reconciliation.md)
- [Рабочие дополнения к двум промптам](../material_prompts/haos_intake.md)
- HAOS-05 показывает долю известных статусов отдельно от выполнения и охвата проверкой. HAOS-06 сравнивает первую попытку с последней проверенной.
- HAOS-13 предлагает преподавателю сочетание текущей темы, коррекции и интервального повторения. Пропорция 6/2/2 служит примером. Рекомендация становится назначением только после выдачи.

## 2. Проверенная база и ограничения совместимости

На 2026-12-11 просмотрены main и следующие файлы/каталоги:
- [teacher/README.md](../teacher/README.md): локальный статический навигатор; не входит в production student-static. Секретные URL кабинетов и STUDENT_URL_MAP нельзя коммитить.
- [Publication Pipeline v3](PUBLICATION_PIPELINE_V3.md): сохранять существующий процесс публикации, stable IDs, KTP, историю, мастерство; повышать mastery только через assessed + exact evidence. HAOS имеет отдельный namespace HAOS-xx и отдельный журнал.
- [practice-analytics-v1](../contracts/practice-analytics-v1/schema.json): существующий экспорт компетенций, не переопределять его для учёта ДЗ.
- [lesson-metadata-v1](../pipeline/schemas/lesson-metadata-v1.schema.json): studentId, date, topics, ktpRefs, outcomes, materials.
- [pipeline/practice](../pipeline/practice): stage 04, mastery-source, validation, transaction; адаптировать через существующие интерфейсы.
- Каталоги students/<slug>/review_docs содержат TEX, PDF, HTML и разнородные архивные ревью. В пилотной выборке обнаружено ревью с верным ответом при ошибочном решении. Количество назначенных упражнений из такого отчёта не следует.
- Репозиторий публичный. Полный аудит исторических данных, точных возможностей HomeworkReviewOS и инфраструктуры авторизации ещё не выполнен. До пилота подтвердить наличие права на обработку данных, источник условий и полный перечень назначений.

Никаких изменений существующих student data, Heatmap, CI gate, recovery (#948) или publication orchestration одним большим PR. Перед каждой веткой проверять текущий main и пересечение файлов с открытыми PR. Не обходить действующие required checks. Никаких секретов, персональных результатов, фотографий или реальных тестовых фикстур в новых публичных файлах.

## 3. Архитектурные решения (предлагаемые, подлежат утверждению)

ADR-01: модульный монолит. Переиспользовать ES modules / Node.js (совместимая версия определяется действующим CI), существующий дизайн и vanilla HTML/CSS/JS. Один локальный процесс обслуживает UI и API; SQLite через проверенный совместимый драйвер. PostgreSQL — только при необходимости сетевого доступа и конкурентных записей, через адаптер persistence. Сначала подтвердить runtime/driver и эксплуатационные ограничения; без лишних зависимостей.

ADR-02: код, схемы, синтетические fixtures и документация в public Git; приватная БД, вложения, резервные копии, отображение studentId↔внутренний UUID, результаты и производные JSON вне Git/публичного web-root. Локально bind 127.0.0.1, проверка Host/Origin для мутаций, защита от CSRF и произвольного чтения файлов. В сети обязательны auth, TLS, per-object ACL, роль teacher/student, истечение сессии, CSRF, rate limits и audit. Секретный URL сам по себе не даёт прав на HAOS. Публичный сборщик не должен видеть закрытое хранилище. Отдельный security audit уже существующих открытых материалов — за рамками нового PR; никаких массовых удалений.

ADR-03: канонические записи в БД, ревизии immutable, подтверждённые версии являются источником аналитики. Derived read models не редактируются руками. Изменение оценивания создаёт revision; superseded версии доступны аудитору. Approval + пересчёт dirty flags в одной транзакции; сбой агрегации не теряет событие, статус stale видим; повторный пересчёт идемпотентен.

ADR-04: интеграция с текущими системами через контракт/адаптеры, без автоматического изменения mastery в MVP. Позднее evidence proposals с явным approval, existing stage 04 / canonical mastery writer; никакой второй authority. Homework assignment связан с lesson/student/competency, но может существовать независимо от урока. Публикация урока и приватная запись ДЗ имеют разные транзакционные границы: outbox с идемпотентным импортом, reconciliation, ручное восстановление. Сбой приватного контура не стирает опубликованный урок; не выдавать его за успешный импорт.

ADR-05: не передавать приватные данные в GitHub Actions, публичные logs/artifacts, URL query, сторонние библиотеки или аналитические сервисы. Реальные интеграционные тесты — на доверенном локальном/серверном окружении, в Git CI — только синтетика. Ограничить срок хранения сырья; определить политику удаления, экспорта, резервирования и права доступа до сбора. При удалении учитывать вложения, производные данные и срок ротации backup. Логи содержат технические opaque IDs, не содержимое решений.

## 4. Модель данных и инварианты

Предлагаемые таблицы/сущности (нормализованное хранение; схемы транспорта JSON Schema Draft 2020-12):

| Entity | Поля и связи |
|---|---|
| StudentRef | opaque studentKey, private repoSlug mapping, subject, active; read-only adapter |
| Assignment | id, studentKey, subject, lessonRef?, issuedAt, dueAt?, timezone, state, revision, createdBy, sourceRef |
| AssignmentItem | id, assignmentId, externalTaskRef?, ordinal, title/ref, required, maxPoints?, difficulty band?, competencyIds[], rubricVersion, cancelledAt? |
| Submission | id, assignmentId, submittedAt?, receivedAt, source, idempotencyKey, attachmentRefs[], coverageDeclaration |
| Attempt | id, itemId, submissionId, attemptNo, workState, aidLevel, independenceEvidence, timestamp? |
| Review | id, attemptId, revision, rubricVersion, status, answerVerdict, solutionVerdict, criterionScores[], reviewer, approvedAt?, supersedes?, evidenceRefs[], officialScore? |
| ErrorOccurrence | id, reviewId, taxonomyCode, competencyIds[], evidenceRef, stepLocator, rootCause?, severity, note, confidence, dedupeKey |
| Remediation | id, studentKey, errorOccurrenceRefs[], targetCompetency, assignedItemRefs[], status, followupEvidenceRefs[], reviewDecision |
| Evidence | id, private storage reference, checksum, artifactKind, sourceRevision, locator, capturedAt?, extractionVersion |
| AuditEvent | eventId, entityId, actor, kind, occurredAt, priorRevision, nextRevision, correlationId |
| Aggregate | studentKey, subject, period, metricVersion, sourceWatermark, computedAt, coverage, values |

Stable opaque IDs (UUID), not date/number alone. Task ordinal is display metadata. Date-time ISO 8601 with offset; store UTC, preserve teacher timezone; local-date grouping explicit. No fake submission times. Separate assignment due date from review date and submission date. Foreign keys; unique attemptNo per item; unique external import key per source+revision; unique active approved review per attempt. Reject cross-student refs, negative points, zero denominators without null handling, inconsistent status/score combinations, future/contradictory chronology unless explicitly corrected. Optional tasks reported separately. Cancelled or excused items excluded from obligations with auditable reason. Changes of due date and obligations retain history. Multiple subparts defined at assignment time, avoid double counting parent and children.

Orthogonal states:
- Assignment: draft / active / closed / cancelled.
- Item obligation: required / optional / excused / cancelled.
- Work evidence: unknown / not_attempted_confirmed / attempted_partial / completed / unreadable.
- Review workflow: draft / needs_clarification / approved / superseded / voided.
- Answer: correct / incorrect / missing / unknown / not_applicable; solution: correct / partial / incorrect / unknown / not_applicable.
- Assistance: unknown / independent_confirmed / hint / guided / external_solution. Evidence + reason required for known assessment.
- Remediation: open / assigned / awaiting_recheck / resolved / recurring / waived. Reopening retains earlier evidence.

Absence of submission after due date means no recorded submission, not proof of no work. Explicit missing submission, no due date, pending review and unreadable are distinct. A draft can be mathematically uncertain and must not enter confirmed metrics. Corrections supersede old review instead of creating a second counted exercise. Retain all attempts. First-attempt and latest-approved views separately; default first submitted attempt (unknown score remains null if that attempt unreviewed), latest-approved view explicitly labelled. A later correction never changes first submission punctuality.

## 5. Metric contract v1 (proposed, freeze before pilot)

Period cohorts are explicit: assigned during period for assignment dashboard, due during period for deadline dashboard, first attempt or review during period for activity dashboard. Filters: student, subject, date interval [start,end), curriculum/exam/topic, required/optional, attempt view. All ratios return numerator, denominator, unknown count, excluded count, asOf and metricVersion. Never substitute 0 for null; show n/a and sample size. Use exact counts internally, round display only.

| Metric | Definition |
|---|---|
| Assigned | count unique required items in selected assignment cohort, not cancelled/excused asOf |
| Documented completion | confirmed completed items / assigned; lower bound if unknown exist; show completion unknown count and possible interval [completed/N,(completed+unknown)/N] |
| Attempted | distinct items with partial or complete documented attempt / assigned |
| Confirmed uncompleted | explicit not attempted or incomplete at cutoff, displayed separately; partial attempts remain partial |
| Overdue | required dueAt < asOf without recorded qualifying complete submission by asOf; distinguish unknown evidence / confirmed not submitted |
| Punctuality | required due in cohort, completed by due / all due; unknown timestamp or coverage explicit; no due excluded |
| Answer accuracy | correct / (correct + incorrect) in selected confirmed attempts; missing and unknown separate |
| Fully correct solution | correct solution verdict / assessable confirmed solution verdicts; partial and incorrect count in denominator |
| Quality | sum earned / sum possible for applicable scored criteria in approved selected attempts; unscored excluded; coverage shown; optional per-item-normalized mean distinct |
| Yield | earned / possible over required items with known rubric and confirmed outcome (verified omitted items zero); unknown/ungraded not zero, show coverage and full-assignment bounds when possible |
| Review coverage | distinct assessable approved reviewed attempted items / documented attempted items |
| Recurrence | repeat root error in a later distinct approved task/attempt / comparable follow-up opportunities with that competency/error opportunity; if denominator unavailable show count only |
| Remediation success | resolved via approved independent/assistance-labelled followup / cases assigned for correction, with pending/waived separately |
| Trend | compare equal-length comparable cohorts, same metric/rubric policy, show pp and n; small n flag (initial threshold 5), no forecasting from sparse data |

Rubric v1 defaults: method 30, reasoning 25, calculation/transformation 25, answer 10, presentation 10. Anchors 0,25,50,75,100 per criterion, explicit reasons. For nonapplicable criteria normalize applicable weights; for unknown required criteria mark unscored/partial assessment, no silent normalization. Score = sum(w*s)/sum(w) for applicable known set only when full required assessment available. Separate official exam points and rubric score, never sum unlike scales without normalization policy. Template by subject/task type, immutable version + anchor descriptions; difficulty and aids are filters, no arbitrary multipliers in MVP. For aggregate rubric quality define each item max as applicable normalized 100 by default; official-score analytics separate.

Golden test: 10 required, 7 documented completed, 1 partial, 1 confirmed not attempted, 1 unknown; completion 70% with bounds 70–80%; attempted 8/10; 6 of 8 reviewed → coverage 75%; 5 fully scorable items scores 100,75,50,75,100 → quality 80% with score coverage 5/6 approved. 2 optional and 1 excused outside required denominator. Correct answer with wrong derivation remains correct in answer accuracy but not fully correct solution. Re-review, multiple photos and duplicate uploads must not increase item counts. Compare timezones, deadline equality, zero denominator, out-of-order review, mixed rubric versions and attempt views. Define explicitly whether a partial submission satisfies deadlines: v1 complete-only, partial timely tracked separately.

## 6. Taxonomy & pedagogical evidence

Versioned taxonomy independent of competency IDs, hierarchical family/code/name/description/examples/nonexamples/deprecation/aliases. Initial codes (examples): ALG-SIGN, ALG-DISTRIBUTION, ALG-EQUIVALENCE, ALG-CANCEL, ALG-DOMAIN, CALC-ARITH, FORM-RECALL, GEO-JUSTIFY, GEO-THEOREM, PROB-ENUMERATION, PROB-DENOMINATOR, LOGIC-INFERENCE, NOTATION, UNKNOWN. Map earlier draft codes ALG-01 etc. via alias table; stable code after release. Multiple tags on a task allowed, distinct occurrences require distinct evidence; count root cause separately from consequential slips. Attach subject and canonical competencyIds (or unresolved mapping queue). Severity is pedagogical, configurable, not evidence of ability. Teacher may merge/split/reclassify draft observations; reviewed corrections preserve provenance.

Remediation: observed → reviewed → targeted practice assigned → follow-up attempted → approved evidence of correction / recurrence. Distinguish correction with hint and independently demonstrated transfer. Proposed rule for durable resolution: two correctly solved comparable follow-ups on different occasions, at least one independently confirmed when available; rule configurable and approved before rollout. Lack of follow-up is pending. Recommendations cite observations, expose sample size and rule version, require human acceptance.

## 7. Interface and UX

Teacher / Homework: overview with KPI cards (assigned/attempted/completed/quality/punctuality/coverage), date and subject filters, sortable student table, awaiting approval, overdue unknown vs confirmed, repeated errors, follow-up queue. Click metric opens exact numerator/denominator and contributing records. No public ranking or punitive labels. Filters, accessible tables, keyboard, mobile, contrast, status text in addition to color, empty/loading/stale/error views. No third-party analytics/scripts.

Individual detail: timeline by assignment date, state and deadlines; drill-down into assignment and task evidence; first vs latest attempt toggle; weekly trends with n and gap for missing data; calendar quantity/quality/punctuality, distinct no-data vs zero vs no-assignment; competency and error heatmaps; correction queue; review and source links accessible only to authorized user; evidence anchored to page/task/step. Support print/export without hidden private fields.

Write workflow: create assignment from lesson ref or manual source; quick bulk item entry, due date, rubric, required/optional; receive submission, attach multiple images as one attempt; import review draft, match IDs, show evidence/uncertainty; batch confirm reviewed items only, with revision conflict detection; edit via new revision; assign remediation; register recheck. Optimise teacher time: record assignment once; no redundant copying review findings.

Student projection later: own assignments, completion, constructive feedback, corrections and next steps; omit teacher-only notes/other students, aggregate comparison and private storage paths. Teacher UI is local first; student publication only after auth/privacy acceptance; never add private JSON into current static build.

## 8. Proposed code layout and API

- contracts/homework-analytics-v1/{assignment,submission,review,remediation,aggregate}.schema.json; taxonomy.json; fixtures/ (synthetic only).
- teacher/homework/{index.html,dashboard.mjs,style.css}; integrate navigation without publishing private content.
- shared/homework/{metrics.mjs,taxonomy.mjs,view-model.mjs}; deterministic pure functions.
- pipeline/homework/{validate.mjs,import-review.mjs,import-legacy.mjs,reconcile.mjs,aggregate.mjs}; adapters for lesson catalog and HomeworkReviewOS.
- services/homework/{domain,application,persistence,http,migrations,test}/; private runtime config via env and ignored/local paths outside repo.
- docs/HOMEWORK_ANALYTICS_OS.md (this RFC); docs/homework/metric-contract.md, security.md, runbook.md, ADRs.
- scripts/ci/ integration following current gates after audit; no parallel source-of-truth pipelines.

API proposed: GET /api/homework/students, /overview, /students/:id/assignments, /assignments/:id, /errors, /remediation; POST /assignments, /submissions, /review-imports, /reviews/:id/approve, /remediations; corrections via explicit revision endpoint. Every request scoped by actor authorization; validated payload, pagination, version/ETag or expectedRevision for writes, 409 on conflict, consistent error shape, no internal storage paths. Import idempotency key and checksum; payload mismatch on same key → conflict. Private attachments served only through authorization, MIME/type/size checks, no executable content; HTML review sandbox or safe rendering, TeX as data, no shell escape, path traversal protection. Use parameterized SQL, transactions, migrations with backup and forward/rollback plan. No execution of content from reviews or untrusted PRs.

## 9. Development backlog and acceptance gates

Statuses TODO → IN PROGRESS → REVIEW → MERGED → VERIFIED → DONE; BLOCKED records reason and next action. Plan-only commit is not feature delivery. Dependencies are hard gates unless documented waiver by owner. Work packages sized to separately reviewable PRs; split if necessary. MVP = HAOS-00 through 07; 08–13 expand after pilot. HAOS-11 production deployment independent of pilot-only local operation.

| ID | Deliverable | Depends | Acceptance (summary) | Status |
|---|---|---|---|---|
| HAOS-00 | RFC, baseline, ADR decisions, pilot inventory | — | owner confirms scope, data boundary, rubric proposal and pilot eligibility | REVIEW |
| HAOS-00.1 | Аудит чек-листов, ревью и сопоставимости | 00 (проект RFC) | Инвентаризация, выборка пар, ограничения восстановления | REVIEW |
| HAOS-01 | Schemas, domain model, taxonomy, metric spec | 00 | valid/invalid synthetic fixtures; stable IDs; unknown vs zero; golden metrics | IN PROGRESS |
| HAOS-01.1 | Тренировочный блок | 00.1,01 | Дни, потоки, подпункты, сверка текста PDF и заданного объёма | REVIEW |
| HAOS-01.2 | Черновик до отбора замечаний | 01.1 | Все девять статусов, случай без PDF, привязка свидетельств | REVIEW |
| HAOS-01.3 | Сверка пакетов и попыток | 01.2 | Несколько назначений, досылки, повторы, конфликты версий | REVIEW |
| HAOS-02 | Private SQLite store, migrations, audit, backup | 01,01.3 | atomic writes, restore drill, foreign keys, no public exposure | IN PROGRESS |
| HAOS-03 | Checklist integration, submission capture, manual fallback | 02 | create/edit/cancel/optional/late/partial scenarios; duplicate import safe | IN PROGRESS |
| HAOS-04 | HomeworkReviewOS structured draft, approval | 01,02,03 | source linking, mathematical recheck, unknowns, idempotency and conflicts | IN PROGRESS |
| HAOS-05 | Aggregator and teacher MVP | 03,04 | exact metrics, drill-down, filters, accessible UI, stale state | IN PROGRESS |
| HAOS-06 | Individual detail + basic remediation | 05 | first/latest views, timeline, error lifecycle, follow-up evidence | TODO |
| HAOS-07 | End-to-end pilot + go/no-go | 06 | prospective cycles, manual reconciliation, no leak, recovery verified | TODO |
| HAOS-08 | Historical importer with coverage audit | 07 (только запись) | dry run, dedupe, provenance, reviewed import, unknown denominators | IN PROGRESS |
| HAOS-09 | Extended calendar and error analytics | 07,08 | cohort consistency, no-data cells, recurrence and drilldown | TODO |
| HAOS-10 | KTP/mastery/practice adapters | 07,09 | no implicit mastery mutation; explicit evidence proposal, parity tests | TODO |
| HAOS-11 | Protected deployment + student projection | 07 | auth/ACL, TLS, backup/restore, rollback, private student-only view | TODO |
| HAOS-12 | Rollout and parent exports | 08,09,10,11 | cohort acceptance, consent/access, export privacy, support runbook | TODO |
| HAOS-13 | Optional adaptive practice/recommendations | 12 | explainable rules, teacher approval, evaluation of impact | TODO |

### HAOS-00 — discovery / decisions
- Inventory real review formats and assignment sources in a private environment, determine HomeworkReviewOS output contract ownership and integration point; examine lesson intent and student contract variants.
- Confirm teacher timezone, grading templates, due semantics, number of active students, pilot permission, data retention and where protected runtime will live; establish baseline of current manual workflow duration.
- Publish ADRs, threat model, metric specification and pilot acceptance checklist; record known gaps. Do not copy real data into tickets or public documents.

### HAOS-01–02 — foundation
- Implement schema validation incl. format checking, bounds and cross-entity invariants; synthetic valid, invalid and adversarial examples; taxonomy mapping/version migrations. Pure metric functions with golden and property tests.
- Implement SQLite migrations, foreign keys, indexes by student/period/item, repository interfaces, transaction + audit and outbox, import dedupe. CLI init/status/backup/restore; local data path outside repo. Test interrupted transaction, duplicate import, stale revision, wrong student IDs, backup integrity and restore to new directory.
- Acceptance: same input/metric version/asOf gives same aggregate, full rebuild equals incremental, no changes to existing curriculum or mastery files.

### HAOS-03–04 — capture and review
- Generate the private manifest during checklist creation. Activate on confirmed issue. Capture all review observations before PDF filtering, including a fully correct submission with no report. Retain unmatched evidence in a private queue.
- Assignment form and machine-readable import linked to lesson date + stable source refs, preview and confirm; revision for due changes; record optional/excused and absence evidence. Submission and attempts separately, attachments hash and link.
- Extend HomeworkReviewOS via versioned output sidecar in private workspace: every reviewed item includes id/ref, answer/solution verdict, rubric evidence, first incorrect step, error tags, provenance and uncertainty. Prompt accepts assignment manifest; unmatched items queued for teacher matching. No data invented where source unreadable; teacher may request clarification. Revalidate math before approval; record reviewer decision.
- Draft → approval transaction, explicit confirmation; duplicates/changed hashes/conflicts; batch approval preview. Keep current PDF/TEX/PNG production independent; failure does not alter original document. Never parse sidecar as executable code.

### HAOS-05–07 — MVP and pilot
- Read-model builder and incremental dirty student/subject/period invalidation, teacher overview with drilldowns, pending approvals and coverage. Serve via local protected app. Individual detail and remediation record + basic recheck. Use synthetic UI datasets, empty and stale states.
- Pilot candidate: one existing cabinet with substantial review history, selected privately by teacher; begin prospective (new assignments) before reconstructing past. Public docs contain no personal identifier or assessment. Minimum proposed: three full assignment/submission/review cycles, at least one partial or late, one wrong solution with correct answer, one repeat/corrected error, one revision, one no-data case (synthetic if not naturally occurring). For real pilot do not manufacture outcomes.
- Reconcile 100% of pilot item counts and scores against manual register; discrepancies tracked and corrected; verify no data in Git/build/artifacts, restore backup, accessibility smoke and cross-student access test (synthetic). Compare manual minutes vs current flow; proposed target <=2 minutes added teacher effort per routine review (measure, don't promise). Owner signs go/no-go; otherwise fix scope and repeat.

### HAOS-08–10 — legacy, analytics, curriculum
Приватный [предпросмотр исторического импорта](homework/legacy.md) запущен раньше этапа 07. Решение о записи остаётся отдельным.
- Inventory source hashes, parse TEX/HTML as inert text, PDF text extraction only as appropriate; no executing TeX or embedded scripts. Dry-run report per file: extracted, ambiguous, unsupported, duplicate, no assignment denominator. Link to evidence and source revision; human review before import. Import in batches transactionally, checkpoint and reversible by batch, compare rerun idempotency. Never infer total assigned from error-only review.
- Historical coverage view, date uncertainty and first/latest caveats; trend/heatmap, repeated error groups, n/a denominators. Compare cohorts by comparable difficulty/rubrics only; no automated ranking. Audit recurrence opportunities.
- Read canonical competency catalog / KTP through adapters; resolve unmapped concepts. Build teacher-approved assessed+exact evidence proposals, invoke existing canonical writer only when valid. No changes for touched/practiced, no independent HAOS mastery scale overriding 0–4. Test no-op, idempotency, history and parity. Practice recommendation/export via existing contract extension or new version, no breaking changes to practice-analytics-v1.

### HAOS-11–13 — release and expansion
- Decide deployment ADR after local pilot; if server, configure authenticated route separate from student-static. Bind data server-side; validate role/student isolation for endpoints, attachments and exports; TLS, secret storage, logs and restore drills. PostgreSQL migration only if required, compare row counts/checksums and metrics. Rollback app/version and restore snapshot tested.
- Student-safe projection opt-in; privacy review and acceptance; staged rollout small cohort then all active students with teacher approval. Parent reports private, per-student, no unsupported scores, export and retention audited.
- Rule-based adaptive recommendations (e.g. recurring sign errors → targeted review) with traceable evidence and teacher override. Evaluate remediation and follow-up outcomes on comparable samples before considering prediction. No promise of causal impact or exam results.

## 10. Test strategy / CI / release engineering

Unit: state transitions, permissions, rubric/rounding, timezones and cohorts, denominator zero/null, unknown, excused/optional, cross-student reference, review supersession, error deduplication, historical missing data.
Integration: schema + store migration, transaction rollback, source hash, concurrency, idempotent imports/outbox retry, full vs incremental equivalence, exact evidence + adapter, backup restore.
Browser: overview, filters, drilldown, screen sizes, keyboard, loading/empty/stale, API error, status independent of color, safe escaping of notes, no public private links, unauthorized actor.
Security: IDOR, CSRF, XSS, SQL injection, path traversal, upload limits, auth/session, cache headers/no-store, private bundle and logs, malicious source text treated as data.
Performance: synthetic 50 students × 200 assignments × 10 items as stress fixture; benchmark on documented machine, target overview p95 <= 500 ms after warm aggregate, per-student incremental update <= 2 s (provisional; record baseline and optimize after measurement). Correctness first, no invented timings.
Scope: pure HAOS changes run HAOS tests and affected existing navigation/design tests; private student update local targeted tests + aggregate reconciliation. Shared contracts/integrations/deploy/CI changes trigger affected existing suite or full scope as appropriate. Integrate with v3 impact manifest only after current policy review; fail closed on unknown scope. Never silently skip existing required checks. CI uses synthetic fixtures only. PR review includes acceptance checklist and reproducible commands. Post-merge verify main, then protected release separately. A rollback must not discard confirmed data; backup before migrations, restore drill, forward-fix policy.

## 11. Operations & observability

Commands to design: haos init, validate, import --dry-run, approve, reconcile, rebuild --student, backup, restore --verify, health. Names illustrative; choose one documented CLI interface. Operator runbook: first start, config, daily assignment/review workflow, data export/delete, stale aggregate repair, duplicate/conflict recovery, upgrade, backup restore, rollback, incident response. Status view shows last successful import/aggregate, pending drafts, stale watermark, invalid refs, failure counts. Alerts contain no student names or work content. Backups encrypted where applicable and stored separately, periodic restore test; retention agreed in HAOS-00. No data in .tmp_upload, git history, test snapshots, browser persistent cache or public deployment artifacts. Assess legal/privacy requirements with owner before production; this RFC is not legal advice.

## 12. Risks, open decisions and measurable success

| Risk | Mitigation |
|---|---|
| Reviews contain only errors | prospective assignment manifest; unknown denominators, coverage report |
| Overcount due to retries/photos | stable IDs, unique keys, revision and attempt semantics |
| Correct answer with bad reasoning | separate verdicts and versioned rubric |
| Sensitive data in public repo | private store, synthetic fixtures, leak check, authorization |
| Parallel Pipeline v3 changes | small isolated PRs, no authority duplication, scope validation |
| Misleading trends | cohort definitions, sample size, unknown, rubric compatibility |
| Added teacher workload | capture once, batch drafts/approval, measured pilot |
| LLM extraction/classification mistakes | source anchors, recheck, approval; never auto-credit uncertain work |
| Loss/corruption | atomic transactions, migration tests, backup/restore and reconciliation |

Owner decisions before implementation: approved rubric/anchors; completion and deadline policy; pilot selection; privacy/retention/access; local runtime and future hosting; student-facing fields. Proposed defaults in this RFC are not yet approved. Exact effort/schedule to estimate after discovery; dependencies determine sequence, not arbitrary dates. No automatic rollout or deployment authorised by this planning document.

MVP exit: 100% reconciliation on pilot, no duplicate counted tasks, no unapproved metrics, no unknown→zero coercion, no private data in public artifacts, 100% passing required checks, documented restore, teacher sign-off. Later success: improve completeness of assignment capture, reduce repetitive review work and measure supported follow-up resolution; avoid comparisons of students by raw workload or unadjusted scores.

## 13. Live journal

| Date | Package | Evidence | Status / next |
|---|---|---|---|
| 2026-12-11 | HAOS-00 | RFC prepared from main repository structure; no implementation | REVIEW — review PR, agree ADR defaults, start private inventory |
| 2026-12-12 | HAOS-01 | Draft based on #1001 (8abd3cc), feat/haos-01-contracts. [Metric contract and pilot checklist](homework/metric-contract.md). Node 24, 26/26 unit tests. Existing teacher directory contract fails on an unlisted navigator. | Synthetic prototype only. HAOS-00 approval pending. No migration, deployment or main verification. |
| 2026-12-12 | HAOS-00.1, 01.1–01.3 | feat/haos-01-intake, base #1005 (4e191f3). Source audit, two draft schemas, matching preview, prompt supplements. 45/45 local Node tests. | Draft only. No live prompt switch, ingestion, migration or deployment. Confirm policy and complete intake gates before SQLite. |
| 2026-12-12 | HAOS-01.1–01.3 | feat/haos-01-reconciliation, base #1006 (94ad208), 3 successful baseline Actions runs. Plan counts and parts, draft reconciliation, scoped supplements, immutable re-review. Node 24 local 76/76, eight schemas checked. | REVIEW for in-memory matching. PDF parity, approval policy and persistence pending. No migration or deployment. |
| 2026-12-12 | HAOS-01.1, 02 | feat/haos-foundation, integration 915bf0d of #1001, #1005, #1006, #1007 onto f5864ec. PDF text verification, migration 001, audit, outbox, backup and restore. 90/90 local tests on Node 24, Linux. | Synthetic prototype only. PDF visual acceptance, Windows, attachment backup, access and retention pending. No production migration or deployment. |
| 2026-12-12 | HAOS-01–02 | #1008 merged at 2d1cc87. Local tests 90/90, PR 3/3, push 2/2. | Foundation in main. No deployment or real data. |
| 2026-12-12 | HAOS-02–03 | feat/haos-03-registration from 2d1cc87. SQLite migration 002, private PDF drafts, atomic multi-day issue, CLI, retry and restore. 103/103 Linux tests. | Live generator, amendments after issue, private photo storage and approval UI pending. |
| 2026-12-12 | HAOS-02–03 | #1009 merged at 3a7d008. Post-merge Linux 103/103, Windows subset 82/82. | Local registration in main. |
| 2026-12-12 | HAOS-04 | feat/haos-04-review from 4de3a6a. Migration 003, review context, import, approval, scoring, conflict and restore tests. 127/127 local Linux. | Synthetic only. Trusted local interface, no live prompt switch or deployment. |
| 2026-12-12 | HAOS-04 | #1010 merged at 7e2cf62. Linux 127/127, Windows subset 82/82. | Local approval flow in main. |
| 2026-12-12 | HAOS-05 | feat/haos-05-dashboard from 7e2cf62. Read-only loopback dashboard, isolated synthetic export, weighted metrics and drill-down. 132 local tests. | Live pilot, incremental aggregation and teacher navigation pending. No deployment. |

Update template: package; branch/PR; base/head/merged SHA; scope and files; tests and actual results; security evidence; known defects; next task; owner decision needed. Record deployment status separately. Do not mark historical import, pilot, deployment or any CI success without actual evidence.
| 2026-12-12 | HAOS-08 | Read-only archive pilot, synthetic tests and private review queue. | No database writes or production changes. |
| 2026-12-12 | HAOS-08 | Historical layouts, separate SQLite evidence snapshots, repeat and undo tests. | Private preview only. Teacher acceptance and production import pending. |
| 2026-12-12 | HAOS-03, 04, 08 | Private attachment instructions in both working prompts, checklist binding, complete worksheets, expanded archive preflight. | File-based exchange. Unbound review needs evidence linking. No public student data or production rollout. |
| 2026-12-12 | HAOS-05 | Read-only local folder dashboard, privacy exclusions and matching tests. | Preliminary only. No student upload, approval or database writes. |
| 2026-12-13 | HAOS-09–15 | Material marker, main push ingestion, constrained legacy recovery, separate attempts, validation and pilot. | Incomplete legacy evidence remains in Actions summary. |
| 2026-12-13 | HAOS-05 | Folder analytics, coverage, student profiles, separate answer and solution counts, retry comparison and private offline snapshot. | Historical omissions stay unknown. |

### HAOS-16 · 13.12.2026

Восстановлены 6 ревью по совпадениям условий и номеров, 21 статус. Два варианта августовского разбора совместной работы учтены однократно. Для двухдневной работы от 09.09 сохранены даты и локальные номера, в locator указан сквозной номер из ревью. Добавлена [аналитика математических задач](homework/dashboard.md) с переходом к источникам оценок. Следующий шаг — сверка автоматических меток с предметными каталогами учеников.

### HAOS-17 · 13.12.2026

Включено [сопоставление математических задач с Heatmap](homework/dashboard.md) для локального дашборда и HTML. На архиве из 537 работ распознаны 2 638 из 4 817 математических задач. Из них 476 имеют предполагаемую связь с картой конкретного ученика, у 52 есть разбор. Результаты зависят от состава архива и доступности каталогов. Следующий шаг — сверка кандидатов преподавателем перед применением в рекомендациях.

### HAOS-18 · 13.12.2026

Реализована [панель подготовки к следующему занятию](homework/dashboard.md) с переходом к конкретным пунктам и попыткам. Правила разделяют повторные и единичные наблюдения, исправления того же пункта и успех в последующей работе. На контрольном архиве из 537 работ обнаружены 23 повтора у семи учеников. Для пересдач и прерывания серии добавлены отдельные тестовые примеры. Данные учеников и оценки Heatmap остаются без изменений.

### HAOS-19 · 13.12.2026

[Контроль полноты, распознавание и привязка ревью](homework/dashboard.md). Добавлены строгий блок ревью v2, сопоставление по полному составу, повторная обработка ранее загруженного TeX v2 при создании чек-листа из материалов и локальная проверка архивных кандидатов без записи статусов. Исторический импорт добавил 11 новых ведомостей и дополнил 24 существующие. Восстановлен 61 статус с указанием источника. Из 537 чек-листов у 403 отсутствует JSON ревью, у 132 статус известен частично, у двух известны все статусы. Из 5 300 пунктов определены 422. Остальные требуют новых свидетельств. Дата файла и отсутствие замечаний не используются для присвоения оценки.

Дополнительная сверка 13.12.2026 после поступления нового ревью. Добавлено распознавание заголовков условий с макросом `\topic` и аналогичных вариантов. Сверены три пункта из новой работы, остальные семь оставлены без статуса. В архиве теперь 135 ведомостей и 425 известных статусов. Из 537 чек-листов у 402 нет JSON ревью, у 133 данные частичные, у двух полные.

### HAOS-20 · 13.12.2026

[Начало эксплуатации](homework/dashboard.md). Отдельная выборка по дате занятия с 13 декабря, фильтр архива и общая очередь проверки. Датированные материалы отслеживаются отдельно от статистики заданий. Для обычной команды «ревью» предусмотрено сопоставление фото условий и решений без даты занятия. Исходные данные архива неизменны.

### HAOS-28 · 14.12.2026

[Контроль данных и план дальнейшего развития](homework/haos-28.md). Основа — автоматическая сборка HAOS-27.

### HAOS-29 · 14.12.2026

[Аудит ревью, проверка до отправки и поиск источников](homework/haos-29.md).

### HAOS-29.4 · 14.12.2026

[Регистрация внешних работ и раздельный учёт качества](homework/haos-29-4.md). Исторические результаты оставлены без изменений.

### HAOS-30 · 15.12.2026 · Навигация преподавателя

В автономном homework.html общие фильтры сохраняются при переходах. «Сбросить» возвращает текущий период и первую попытку.

- **Обзор** показывает результаты по чек-листам. Доля верных вычисляется среди проверенных пунктов. Индикатор возле ученика показывает долю пунктов с известным статусом. Для поиска по имени используйте поле над списком. Выберите ученика, затем предмет, чтобы открыть его работы.
- **Работы** позволяют искать по дате, имени или условию. Из очереди открывается конкретная работа. Кнопка возврата ведёт в исходный раздел.
- **Аналитика** объединяет динамику, полноту данных, повторяющиеся трудности, подготовку к занятию и карту навыков.
- **Внешние** показывает качество по внешним источникам и сравнение с чек-листами.
- **Файлы** содержит сверку с репозиторием. Число у названия показывает, сколько файлов требуют проверки. В режиме архива сверка и внешние работы скрыты.

### HAOS-31 · 15.12.2026 · Карточка ученика

Выбор имени в списке или фильтре открывает персональный обзор. «Все ученики» возвращает к общему списку.

- Календарь группирует чек-листы по дате занятия, в том числе по нескольким предметам за день. Символы ✓, ◐ и ○ обозначают полные, частичные и отсутствующие данные о статусах. Месяц календаря можно сменить в пределах выборки без изменения общего периода.
- В динамику входят до шести последних дат с оценёнными решениями. Полоса показывает долю верных среди проверенных по выбранной попытке. Даты без проверок видны в календаре. В выборочном архиве оценка относится только к разобранным решениям.
- До трёх рекомендаций опираются на последние оценённые решения, включая пересдачи. Повторы по одному навыку в разные даты имеют приоритет. При неизвестной теме предложена проверка работы. Нажатие открывает подтверждающие задания.
- Внешние работы доступны отдельно. Они исключены из календаря и динамики чек-листов.

### HAOS-32 · 15.12.2026 · Журнал работ

В разделе «Работы» быстрые фильтры считают пункты в текущей выборке с учётом строки поиска. «Неверно» и «Частично» относятся к оценке решения по выбранной попытке. «Нет сведений» и «Не предъявлено» показаны раздельно. Число работ и число отобранных пунктов указаны под фильтрами.

- При переходе из календаря, рекомендаций или очереди можно снять ограничение выборки, оставив запрос и статус. «Сбросить отбор» очищает локальные условия журнала. Общие фильтры сохраняются.
- «Весь чек-лист» раскрывает соседние задания. Пункты, найденные по фильтру, помечены текстом. «Только отобранные пункты» возвращает сокращённый вид.
- При переключении разделов без смены общих фильтров сохраняются поиск, открытые работы и положение в журнале. «Показать ещё» добавляет следующие работы. При возврате из карточки к общему списку восстанавливается фокус на выбранном ученике. Состояние хранится в текущей вкладке до перезагрузки.

### HAOS-33 · 15.12.2026 · Ежедневный обзор

- **Ближайшие действия** показывают первые три задачи преподавателя. Вначале идут работы с личной отметкой «Получено», затем ошибки регистрации, нечитаемые фото, пропуски в ревью и уточнение сдачи. Подтверждённое невыполнение вынесено в конец очереди для обсуждения. Если есть разные типы действий, доступен фильтр. Нажатие открывает работу. Счётчик отражает действия, поэтому у одного чек-листа их может быть несколько. Личные отметки действуют до перезагрузки вкладки.
- **Ученики** позволяют сравнить дату последнего занятия, число чек-листов с ревью, охват и результаты. Охват показывает долю пунктов с известным статусом. «Верно из проверенных» учитывает только оценённые решения. Сортировка по ошибкам использует число неверных решений, без частично верных. В профиле строки соответствуют предметам.
- **Динамика** сравнивает долю верных решений за две последние полностью оценённые даты в выбранном периоде с 13.12.2026 по одному предмету. Чек-листы одной даты объединяются. Значение выражено в процентных пунктах. Под стрелкой указаны оба отношения. При смешении предметов выберите предмет. Если двух сопоставимых дат нет, отображается прочерк. Внешние работы и выборочный архив в сравнение не входят.

## Стабилизация HAOS-34–37 · 15.12.2026

До повторной проверки этих правил приоритет у исправлений. Постоянные личные отметки о сдаче и разбор исторических материалов отложены.

- **HAOS-34.** При поступлении пропущенной попытки повторно проверяются связанные исходники пересдач. В расчёт входит непрерывная цепочка подтверждённых попыток с первой. Старый результат при сбое сверки служит справкой. Ревью из одних UNKNOWN не подтверждает проверку. Ручную привязку сверяем с актуальным JSON.
- **HAOS-35.** Автономное издание использует ограниченный набор математических макросов и MathML. Команды оформления старых пособий за пределами формул могут остаться текстом. Сверяйте такие фрагменты с исходным PDF.
- **HAOS-36.** Дата первой проверки внешней работы совпадает с датой файла. Будущие даты отклоняются по московскому времени. В открытом наборе учитывается только явный публичный срок. Из даты занятия срок не выводится. Изменения профиля, карты компетенций и кода могут требовать повторного скачивания HTML.
- **HAOS-37.** Сборки используют явные модули проверки и отдельные точки запуска для локального, сетевого и автономного режимов. Отсутствие или повтор обязательной метки шаблона останавливает сборку.

Для регрессии из корня выполните штатные тесты и сборку, затем запустите `node services/homework/test/portable.browser.mjs` с playwright-core и установленным Chrome. Проверка открывает готовый файл без сети, сверяет число пунктов журнала со снимком и требует ноль переходов на исходную запись формулы. Это проверка рендеринга, математическая эквивалентность требует отдельной сверки. Общий файл содержит данные всех учеников.
