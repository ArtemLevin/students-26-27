# Publication Pipeline v3 — план реализации и журнал работ

Статус: IN PROGRESS | 2026-12-08 | Ответственность: репозиторий students-26-27.
Источник истины о прогрессе: этот документ, ссылки на PR и проверяемые CI runs. Обновлять в каждом рабочем пакете; не отмечать DONE до merge и проверки main.

## Цель и границы

Одна команда «дополни сайт»: исходные материалы → HTML/intent → проверяемая каноническая публикация → CI → автоматический merge → подтверждённая доставка. Student Platform v2 остаётся доменным источником истины; v3 — слой orchestration, не миграция данных. Не изменять оценку mastery без assessed + exact evidence; touched/practiced не повышают уровень. Сохранять историю, стабильные IDs, KTP, существующие registry, практику, ресурсы и уникальность дат. Не обходить failing CI или branch protection. Не использовать привилегированный workflow для исполнения произвольного кода PR. Не вводить настройки/секреты в репозиторий.

Программа именуется PUB-CI-xx, чтобы не пересекаться с параллельной archived-lesson recovery (#948, #951). Не переписывать и не включать в эти PR student data или recovery-проекты. Проверять актуальный main и пересечения до каждого нового PR и merge.

## Подтверждённая база (2026-12-08)

- main на момент создания плана: a53af511d91010164268772cbd94b7d4995a6b89; PR #949 merged=true.
- 42 workflow-файла; 14 student dashboard matrix entries; 23 кабинета в heatmap parity; MathML 6 browser shards + static. Размер по GitHub API 1 541 339 KB (не измерение clone size).
- PR #949 создан 13:35:54 UTC, merge 15:33:05 UTC: 117 мин 11 с. Три цикла CI; 2 устаревшие assertions, отдельный Chromium cleanup сбой и тайм-аут загрузки артефакта MathML. Последний dashboard run 48075281093: 6 мин 24 с; MathML retry 48075281083: 3 мин 06 с, задержка до повторного запуска более часа. Heatmap 48075281078 и Xenia QA 48075281125 успешно.
- Реальные опоры: scripts/publish-lesson.mjs, scripts/student.mjs, pipeline/student/publish/{plan,transaction,verify}.mjs, pipeline/practice, scripts/ci/student-dashboard-scope.mjs, docs/CI_MERGE_GATE.md.
- Документ CI_MERGE_GATE.md рекомендует обязательный контекст merge gate; фактически он не агрегирует отдельные MathML/Heatmap workflows. Branch API сообщает protected=false; чтение protection возвращает 403, rulesets=[]; нативный auto-merge выключен. Не считать административные настройки проверенными полностью. Требуется отдельная настройка владельцем после подтверждения полного gate.
- Deployment run 48094944638: builder PASS, deploy to VPS SKIPPED. Не считать это подтверждённой доставкой.
- Контролируемый fallback через GitHub connector допускается prompt, но канонический intent/publisher должен стать нормальным путём. Не выдавать fallback за реально запущенный CLI.

## Рабочие пакеты и зависимости

| ID | Содержание | Зависит | Статус |
|---|---|---|---|
| PUB-CI-00 | План, baseline, журнал, границы параллельной recovery | — | DONE — #953 |
| PUB-CI-01A | Fail-closed dashboard gate, диагностические MathML uploads, scope для fs | 00 | DONE — #953 |
| PUB-CI-01B | Chromium cleanup, классификация retry, полный реестр artifact producers/consumers | 01A | DONE — #954, #955, #956 merged; live retry evidence pending |
| PUB-CI-02 | Impact manifest + shadow mode; динамические матрицы | 01A | SHADOW ACTIVE — #957 merged, матрицы ожидают проверки покрытия |
| PUB-CI-03 | Universal date-aware publication QA, единый browser harness | 02 | PILOT MERGED — #958 |
| PUB-CI-04 | Единый агрегированный gate, release orchestration, auto-merge | 02,03 | IN PROGRESS — #959 merged, release preflight #960 |
| PUB-CI-05 | Deployment verification, atomic activation + rollback | 04 | TODO |
| PUB-CI-06 | Prompt integration, rollout, handover | 04,05 | TODO |

### PUB-CI-01A — первый безопасный срез

1. Сохранить название текущего merge gate и полный набор heavy jobs. Вынести оценку результатов в unit-testable helper. Scope должен завершиться успешно и выдать валидное heavy/migration_recovery. Для heavy каждый ожидаемый job обязан быть success; light — только success/skipped; failure, cancelled, missing, неизвестный результат всегда fail. Проверить несовместимый migration=true, heavy=false.
2. Учитывать pipeline/fs/**, тестировать классификацию, включить push path filters. Новые gate scripts также классифицировать как CI changes.
3. MathML: оставить static CSS gate и все browser assertions обязательными. Только передача вспомогательных JSON (тесты пишут результаты в лог и локальный файл) получает step-level continue-on-error и видимое warning. Не распространять на обязательный функциональный результат, на artifacts, являющиеся входом другого job, или на reviewed recovery outputs.
4. Acceptance: unit tests heavy/light/missing/cancelled/skip; полная CI регрессия для инфраструктурного PR; сравнение diff; никаких изменений students/**. Реальный timeout не требуется искусственно вызывать в production; по отдельной безопасной fixture проверить semantics upload failure в 01B.

### PUB-CI-01B — стабилизация

Инвентаризировать все upload/download пары в 42 workflow-файлах, определить diagnostic vs handoff/required evidence; не ослаблять handoff. Исправить только воспроизводимый Chromium cleanup: дождаться exit/close, закрыть sockets/contexts, ограниченные retries удаления временного каталога, не проглатывать assertions. Retry policy: только однозначные infrastructure signatures (runner setup/network/artifact service), максимум 2 повторные попытки, exponential backoff; неизвестный/функциональный failure требует диагностики; не перезапускать весь workflow без необходимости. Проверить fixture tests на timeout, assertion, cancellation, mixed failure и исчерпание бюджета.

### PUB-CI-02 — impact-aware CI

- Новый scripts/ci/impact-classifier.mjs: нормализованный diff включая old/new paths при rename/delete, merge-base для PR, event.before для push; валидировать SHA, fail closed или full при отсутствующем base, неизвестном пути, изменениях CI/shared/contracts/pipeline. Не использовать число изменённых файлов как критерий безопасности.
- Manifest version, base/head SHA, paths, students, dates, affected modules, required jobs, reason for each skip. Источник roster/contract, а не только hard-coded 14/23; учитывать chemistry и legacy paths. Материалы, уже связанные с уроком, проверять; удаления/переименования не считать безвредными.
- Shadow mode: вывод нового manifest в summary при сохранении старого CI. Fixture corpus: локальный урок, материалы, локальный CSS/JS, shared runtime, schema, multi-student, delete/rename, no base, unknown, migration, CI; любые расхождения анализировать.
- Динамические dashboard/Heatmap/MathML matrices только после shadow proof; при пустой выборке явный planned skip, при shared change full. MathML уже умеет выбирать impacted pages — переиспользовать до allocation.
- Acceptance: минимум 10 репрезентативных PR, без false-negative required checks; branch policy ещё не меняется. Full regression регулярно и на shared changes; сохранить исторические suites.

Первый срез запускает отдельный read-only workflow `Publication impact shadow` на PR и push в main. Он пишет manifest v1 в лог и сводку в GitHub Actions. Manifest содержит исходный base и фактическую базу сравнения, HEAD, new/old paths, типы изменений, кабинеты из Git-деревьев и контрактов, распознанные даты, подсистемы, рекомендуемые группы проверок и причины пропусков. Название `specialized` в manifest означает сохранение применимых dated suites по их нынешним правилам. Сценарий с именованным материалом получает дату, материал без распознаваемой даты сохраняет полный набор проверок кабинета. Изменения кабинета и полный fallback сохраняют все группы. Рекомендации о пропусках есть только для пустого diff и двух явно перечисленных документов программы. Существующие jobs и gate остаются источником решения о merge.

Предварительный ретроспективный прогон (2026-12-08) использовал 12 реальных base/head из #953, #952, #950, #949, #947, #946, #945, #944, #943, #942, #939 и #938. Сверены фактические workflow runs на каждом HEAD. Три PR потребовали полного scope, девять дали scope кабинетов. Разница с Dashboard зафиксирована у #945 и #938: только материалы, legacy Dashboard light (48040434253, 48040086710), новый manifest сохраняет dashboard, Heatmap и проверки урока. Replay проверяет разбор diff и предложения групп. Эквивалентность динамических browser matrices требует отдельного прогона и сравнения покрытия до включения. Тесты дополнительно покрывают Git merge-base, push before, rename/copy/delete, устаревшие кабинеты и некорректный SHA.

### PUB-CI-03 — universal publication QA

Параметризованный scripts/ci/lesson-browser-qa.mjs --student STUDENT --date YYYY-MM-DD. Использовать metadata/contract и reviewed intent. Generic checks: materials, registry parity, unique dates/IDs, anchors, MathML, network/console, responsive, themes, keyboard/focus. Интерактивность требует явных проверяемых сценариев из manifest (не угадывать selectors или ответы). Если нет сценария для уникальной lab, блокировать заявленную проверку до подготовки сценария. Единый pinned Playwright harness/cache; не пропускать браузер при отсутствии зависимости. Перенести dated workflow в fixtures/scheduled regression только после эквивалентности покрытия; не удалять при первом переходе. Verify publisher dry-run/apply/replay в disposable checkout, dry-run executable=true, no unresolved reviewItems/conflicts, явная политика warnings; idempotency, protected-data checks; Stage 04 только если применим и reviewed. Acceptance: два разных ученика, минимум один урок с lab и один без, позитивный/негативный browser fixture, no data mutations in CI, evidence/mastery guard.

Первый срез универсального QA проверяет канонический пакет, evidence anchors, совпадение reviewed intent с опубликованными outcomes/KTP, загрузку материалов, локальные ссылки, уникальные HTML IDs, адаптивность при 390 и 1440 px, native MathML, light/dark, клавиатуру и ошибки JavaScript/HTTP. Для дополнительных HTML-материалов требуется явный сценарий с проверяемым результатом. Формат сценариев и примеры лежат в `scripts/ci/lesson-browser-scenarios`; исторические dated workflows продолжают работать по прежним правилам.

Пилот (2026-12-08) локально проверен с Playwright 1.56.1. `jaroslav_gavrilov/2026-12-03` включает reviewed intent, страницу, лабораторию и шесть сценариев. `xenia_vasilchenko/2026-12-08` включает страницу и сценарий клавиатурной навигации. У этого исторического урока файл reviewed intent не найден, режим `--require-intent` доступен для новых публикаций. Синтетическая проверка ловит дубликат ID и сломанный MathML. Canonical dry-run, apply и replay на Ярославе прошли в отдельном checkout, включая общий dashboard inventory. Рабочее дерево осталось чистым после повторов.

На PR #958 пилот GitHub Actions 48111600436 прошёл. Dashboard run 48111601002 остановился на ENOTEMPTY при очистке закрывающегося Chromium в существующем тесте от 11.11.26. Тест теперь использует общий bounded cleanup из #954 и сохраняет исходную ошибку, если teardown тоже упал. Сценарий Екатерины проверен локально. Ожидается CI исправленного HEAD.

Исправленный PR #958 на head 5f9720840df5ea953d80a4b74860b850b9b73bcf прошёл Dashboard 48113085174, Heatmap 48113085134, MathML 48113085144 и Lesson QA 48113085291. После интеграции #957 ветка обновлена от актуальной main для окончательной совместной проверки.

### PUB-CI-04 — orchestration + unified gate

- scripts/release-lesson.mjs или reusable release workflow: взять fresh main, isolated worktree/branch, validate inputs/intent, dry-run, apply, postflight, Stage 04 if applicable, scoped preflight, one atomic commit, PR. Повторный запуск идемпотентен по student/date/intent digest; stale plan — rebuild, no overwrite newer data. Connector-only fallback переносит подготовленные candidate inputs в проверяемый runner; не объявлять publish completed, если runner не выполнил publisher.
- Предварительный вход `node scripts/release-lesson.mjs --manifest FILE` читает пакет версии 1 с `studentId`, `date`, относительным путём к `intent` и массивом `files` (`source`, `destination`, опциональный `replaceFrom` SHA-256). Для интерактива и Stage 04 пакет может содержать пути к reviewed `browserScenarios` и `stage04`. Команда берёт свежий `origin/main`, готовит временный worktree и возвращает точные base/intent/input hashes вместе со штатным dry-run. Режим `--validate` выполняет apply, postflight, применимый Stage 04, браузерный QA и проверку идемпотентности в том же worktree. Режим `--validate` проверен на историческом уроке с выключенной практикой и двух уроках с активным Stage 04. Оба прогона Stage 04 завершились `noop`, browser QA прошёл, повторный dry-run пуст. В этом срезе внешний commit, PR и merge в оркестратор ещё не подключены. При предупреждениях dry-run возвращает `status: blocked`, завершает CLI кодом 1 и сохраняет причины в JSON. Stage 04 принимает уровень мастерства только для совпадающих competency ID и evidence anchor с reviewed exact assessed/apply evidence.
- Единый always-reported required check на каждом PR, включая material-only/docs; объединить scoped dashboard, contract, MathML, Heatmap и lesson browser + применимые specialized checks. Validate manifest, required exact jobs and SHA, planned skips only; failure/cancel/unknown block. Shadow/new gate сначала одновременно с legacy; миграция required contexts только после эквивалентности. No bypass. Проверка актуальности base и expected head SHA; если same-student conflicts — stop/rebuild with publisher, разные — обновить ветку, повторно CI. Не force push main.
- Native auto-merge после отдельного owner setup: Settings → Allow auto-merge; protect main, require PR, stable unified check, up-to-date branch, no bypass; проверить approvals policy и разрешения. Для personal repo использовать Auto-merge + безопасный branch updater, не обещать native Merge Queue. Использовать минимально привилегированную GitHub App для PR/update, read-only untrusted PR CI; release controller только trusted metadata, no arbitrary checkout/execution, проверенный same-repo head, ограничение scope/approved actor. Не применять pull_request_target с кодом PR. Не записывать токены в logs. Если админ-доступ недоступен, явный BLOCKED_ADMIN, не заявлять авто-merge работающим.
- Acceptance: green pilot merges without user intervention, failing/unknown/cancelled never merges, concurrent PR test, head changes reject stale authorization, merge confirms page + metadata + registry in main. Existing recovery remains separate.

Первый срез общего gate собирает свидетельства в режиме чтения. `scripts/ci/publication-gate-evidence.mjs` читает pull_request filters из Git-дерева актуального base, учитывает оба пути rename через add/delete и сверяет применимые workflow и фактические GitHub Actions jobs с тем же PR, base, head и номером попытки. Отсутствие результата, новое состояние в ходе проверки и неизвестные статусы блокируют положительный вывод. Dashboard использует действующий merge gate, MathML и Heatmap требуют имена всех шардов. Наблюдаемые специализированные CI тоже входят в проверку. Допустимые исключения ограничены существующим light gate, ожидаемым результатом отрицательной диагностической fixture и пропуском VPS deploy на PR.

Read-only запуск `Publication gate evidence` собирает метаданные кодом из main и загружает Git-объекты PR без checkout исходной ветки. Первые прогоны CLI на #957 (708e09d9b085465fe86d7ead3ed6c9ae09c4f098) и #958 (5f9720840df5ea953d80a4b74860b850b9b73bcf) вернули pending, пока MathML ещё работал. Для автоматической интеграции остаются единый required context, release orchestration, прогоны эквивалентности и настройка репозитория. Текущий срез предназначен для проверки свидетельств CI.

Положительный прогон CLI на #958 (head 731f29f34940ae744d850612feac561263fdb650, base 57ea7404b92b4bf80485d99b2182d25a0c894f57) подтвердил все пять workflow и вернул success. Этот PR менял workflow, поэтому automationEligible=false.

Проверка также читает живые Git refs main и исходной ветки до и после сбора CI. Несовпадение с PR API блокирует положительный результат.

### PUB-CI-05 — deployment

Проверить реальную модель deployment (Pages vs VPS, ENABLE_VPS_DEPLOY, production approvals) владельцем; не раскрывать token map, secrets или URL tokens. Deploy exact merged SHA, validate builder output and allowlist, release manifest, atomic current symlink, verify HTTP status/content, material refs, post-activation smoke, rollback предыдущего release при failed health check. Избегать гонок между PR verify и prod deploy: раздельная concurrency; активировать только актуальный проверенный release, не прерывать критическую секцию. Отдельные states MERGED/DEPLOYED/NOT_DEPLOYED; skipped не PASS. Acceptance: staging successful, forced smoke failure rolls back, prod verified via safe health endpoint, no token exposure.

### PUB-CI-06 — prompts and rollout

Обновить pipeline/prompts/web_page_design.md и canonical material_prompts/site_addon.md (и отдельно синхронизировать проектный Google Drive после проверки источника); единый интерфейс «дополни сайт». Runbook для repair/recovery, точный machine-readable отчет: student/date, intent hash, preflight, applicable jobs, PR/head/merge SHA, deployment SHA/state, blockers. Pilot на Ксении и ещё одном кабинете, затем контролируемый rollout. Не отменять проверку учебного содержания, evidence и ручной review, когда требуется.

## Метрики и критерии завершения

Измерять per release: queued-to-start, runtime, time-to-green, green-to-merge, merge-to-deploy, number of attempts/failed jobs, runner-minutes, false-negative scope, manual interventions. Baseline #949 не является репрезентативным p95; собрать >=10 типовых PR (и >=2 shared changes). SLO обычного чистого PR 5–10 мин до merge; оценивать p50/p95 отдельно, цель 0 ручных операций при green, 0 bypass, 0 потерь данных; не гарантировать при реальных ошибках, infrastructure outage или approvals. Доставка подтверждается только успешным smoke. Rollback каждого WP: revert своего PR, сохранить stable gate and old coverage; не откатывать чужие commits или student data.

## Журнал

| Дата UTC | Событие | Доказательство / следующая проверка |
|---|---|---|
| 2026-12-08 | Audit baseline + plan; PUB-CI-00/01A proposed | PR #949, runs 48075281093 / 48075281083 / 48094944638. Этот PR: gate helper/tests, fs scope, diagnostic-only MathML uploads. CI и merge ещё не подтверждены. |
| 2026-12-08 | PUB-CI-00/01A merged; main verified | PR #953, head 49c5f9e4bf14fb2e8826fc09df8e19066d5d7bd4, merge 64cb7e9c326f2200a5e1c2f3af4f980922fe47ba. Dashboard run 48096796903 (23/23), MathML 48096796997 (7/7), merge gate success; main files verified. |
| 2026-12-08 | PUB-CI-01B proposed | Artifact transfer inventory at merged snapshot; confirmed #949 Timofey ENOTEMPTY after 12 PASS anchors; bounded teardown, retry classifier + tests. Advisory only; controller, retry integration and safe upload-failure fixture still pending. No student data changes (one existing test teardown). |
| 2026-12-08 | PUB-CI-01B cleanup, inventory and advisory policy merged | PR #954, head 042a7a2656e584dc785f95041c8c35cf56aac154, merge f94436d053ded04e598803cd51759e480cd7b60c. Dashboard 48103523839 (23/23, merge gate PASS), MathML 48103523998 (7/7), Heatmap 48103524048 (5/5, parity gate PASS). All 10 changed paths verified in main. |
| 2026-12-08 | Diagnostic upload fixture proposed | Real upload-artifact action against an intentionally missing synthetic file. Require both the passing and failing functional cases to preserve their original status. Live retry controller pending. |
| 2026-12-08 | Diagnostic upload fixture merged and verified | PR #955, head 0a4cf6c8b38dd124cd799220ce75277497fad5d6, merge 8734b5af0266bf25d19787e55c5cea9d951a9597. Fixture run 48106866162 PASS (the intentional negative job failed, fixture gate PASS), dashboard 48106865963 light gate PASS, MathML 48106865986 (7/7). Both changed paths verified in main. |
| 2026-12-08 | Heatmap retry executor proposed | Trusted default-branch workflow, only same-repository open PRs and an unchanged Heatmap workflow. Validate run attempt, PR base/head, job and functional results, time-scoped ArtifactService error. Re-run failed jobs and dependent gate, 30/60 s backoff, no token/log disclosure, no merge permissions. Tests cover eligibility, cancellation, mixed failures, stale inputs and retry budget. Live network timeout exercise pending an eligible incident. |
| 2026-12-08 | Heatmap retry executor merged and verified | PR #956, head 2515d4d5cf8e6de8e7dc6576360c02b481fadaef, merge 0290ad8b1a96c2e70b6a44953ad7d584f9a6835a. Dashboard 48109084483 (23/23, merge gate PASS), MathML 48109084536 (7/7). All changed paths verified in main. First eligible live retry remains to be observed. |
| 2026-12-08 | PUB-CI-02 shadow workflow proposed | PR #957, initial head 7d68c9439559d22f81e056479459f50564f4dcd5, shadow run 48109284518 PASS and dashboard 48109284196 PASS. Compare against freshly merged 01B and verify refreshed HEAD before merge. |
| 2026-12-08 | PUB-CI-02 shadow merged and verified | PR #957, head 708e09d9b085465fe86d7ead3ed6c9ae09c4f098, merge 57ea7404b92b4bf80485d99b2182d25a0c894f57. Dashboard 48112903371 (23/23), MathML 48112903170 (7/7), shadow 48112903172 PASS. Main verified and push shadow 48115763798 PASS. |
| 2026-12-08 | Heatmap retry workflow observed on main | Run 48113694610 correctly skipped on successful Heatmap parity. A live eligible rerun has not occurred. |
| 2026-12-08 | PUB-CI-03 pilot merged and verified | PR #958, head 731f29f34940ae744d850612feac561263fdb650, merge a1e70731b2df17d98e8c08541cb330c660dbbdca. Dashboard 48116412659 (23/23), Heatmap 48116412596 (5/5), MathML 48116412751 (7/7), lesson QA 48116412666 and shadow 48116412622 PASS. All seven changed paths verified in main. |
| 2026-12-08 | PUB-CI-04 evidence and release preparation proposed | #959 initial head 87cf219a14c9ff0ef7f430d231da82b19932e22e passed Dashboard 48115219829 and MathML 48115219751. Gate CLI verified all five #958 workflows. #960 head 53a5fdf06d9a7796f80804b9bf0ef00ef7e18e69 passed local canonical dry-run, apply/postflight, six browser scenarios and no-op replay against main a1e70731b2df17d98e8c08541cb330c660dbbdca. Stage 04 was disabled by the pilot contract. |
| 2026-12-09 | PUB-CI-04 read-only evidence merged and verified | PR #959, head e460de8a368a8dd35f5a7b962fb5e97e7d731b6a, merge 8a92de87c698ff4224529fca6b1e17b2a28e1a8b. Dashboard 48238123912 (23/23), MathML 48238123820 (7/7), shadow 48238123837 PASS. CLI confirmed all three workflows and compared PR data to live refs. |
| 2026-12-09 | Release-preflight validation expanded | PR #960. Two isolated active Stage 04 replays returned noop with successful browser QA (Хачатурян 10.10.26, Клыкова 22.10.26). A historic lesson Клыкова 17.10.26 failed on horizontal overflow at 390 px. Кальней 06.12.26 returned blocked before apply due to two canonical warnings. Stage 04 mastery requires reviewed exact assessed/apply evidence at the same competency and anchor. |

При каждой итерации добавлять строку: точный PR/head, фактические команды/CI, PASS/FAIL/SKIPPED, blockers, merge SHA и результат проверки main. Обновлять статусы только по доказательствам; фиксировать decisions, не удалять историю.
