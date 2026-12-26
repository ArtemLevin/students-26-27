# Heatmap Audit Pipeline

## Назначение

Пакетный полуавтоматический аудит фактического охвата учебного материала в Student Platform v2. Используется действующий каталог, canonical lesson metadata и штатный builder реестра. Данные об освоении и KTP защищены от записи. Накопительная карта читает реестр через shared/student-dashboard/learning-coverage-ui.js. Старые круговые карты могут потребовать отдельного UI-аудита.

## Quick start (Node.js 22+)

```sh
node scripts/heatmap-audit.mjs --limit 50 --sources --out audit-out
# Проверить audit-out/review-pack.json по pipeline/prompts/heatmap_audit.md.
# Заполнить manifest.draft.json, сохранить как reviewed.json.
node scripts/heatmap-validate.mjs --manifest reviewed.json
node scripts/heatmap-apply.mjs --manifest reviewed.json --dry-run
node scripts/heatmap-apply.mjs --manifest reviewed.json --apply
git diff --stat
node scripts/student.mjs validate
git add students pipeline/audit/progress.json pipeline/intents pipeline/publication-intents
git commit -m "Audit checklist coverage: reviewed batch"
```

Команда apply не делает commit, push или merge. Используйте отдельную ветку, проверяйте diff и создавайте PR. В git add включайте только фактически изменённые пути и проверенный манифест; при отсутствии перечисленных каталогов указывайте существующие пути из отчёта. Не применяйте поверх незакоммиченных изменений.

Для фокусной очереди: `--students xenia_klykova,sofya_kalney,nikol_sarkisyants,volodia_khachaturian,kirill_zinoviev --limit 50`. Опция --offset предназначена для неизменной очереди. После применения партии лучше пересчитать очередь с offset=0, чтобы не пропустить записи. --include-reviewed включает завершённые уроки. --new-only выделяет ещё не записанные в progress.json уроки; частичные и исторические проверки сохраняются в общей очереди. В CI артефакт frontier содержит отдельный пакет новых уроков. Поддерживаются девять расположений intent: pipeline/publication-intents/<student>/<date>.json, pipeline/intents/<student>-<date>.json, students/<student>/publication-intents/<date>.json, students/<student>/site/data/publication-intents/<date>.json, students/<student>/site/data/lesson-publication-intents/<date>.json students/<student>/<DD.MM.YY>.intent.json, students/<student>/review_docs/<DD.MM.YY>.lesson-publication-intent.json и два sidecar рядом с метаданными (.intent.json и .publication-intent.json). Все кандидаты защищены preconditions; конфликт нескольких intent блокирует применение. Без --sources исходники не включаются в пакет и полноценный семантический аудит невозможен без чтения оригиналов.

## Исполнение на GitHub Actions

Workflow **Heatmap Audit Pipeline** запускает unit-тесты и инвентаризацию в PR, затрагивающем конвейер. После попадания workflow в main запустите Actions → Heatmap Audit Pipeline → Run workflow, укажите фильтр учеников и размер пакета. Скачайте artifact heatmap-review-pack: inventory.json, review-pack.json, manifest.draft.json. В режиме plan укажите проверенный манифест из checkout (путь в pipeline/audit/manifests/); runner выполнит dry-run и apply в своём временном checkout, проверит весь изменённый пакет и выдаст patch/report. Изменения в GitHub автоматически не отправляются. Режим не требует секретов или LLM API; workflow имеет read-only token. Патч применяйте к тому же base SHA, через git apply --check и git apply, затем commit/PR и обычные CI. При изменении исходников повторить анализ.

В среде только с GitHub connector может потребоваться запуск workflow из браузера: текущий набор connector actions не предоставляет workflow_dispatch. После получения пакета можно работать с исходниками и манифестами пакетно. Не выдавать сформированный artifact за опубликованные данные.

## Connector-only: один манифест → один пакетный коммит

После слияния этого инструментария используйте отдельную ветку `audit/heatmap-batch-<id>`, созданную от актуального main. Сначала получите артефакт инвентаризации, скачайте ZIP и проведите семантический аудит. Загрузите один проверенный JSON в `pipeline/audit/manifests/<id>.json` на эту ветку. Это явный триггер workflow **Heatmap Apply Reviewed Batch**.

Workflow допускает только нефорсированный push в специальную audit-ветку, в которой относительно merge base main добавлен ровно один файл манифеста. Он проверяет ожидаемый head, запускает тесты, dry-run, apply и штатную валидацию, сохраняет отчёты и только затем создаёт один commit со всеми изменениями. Push осуществляется в ту же ветку, без force. Main и PR автоматически не меняются. После успешного запуска проверьте head, diff и создайте PR вручную или через connector — CI сработает на открытии PR, поскольку push с GITHUB_TOKEN сам по себе не запускает новые workflows. Не открывайте PR до завершения пакетного коммита. Если автоматический push запрещён настройками репозитория, используйте артефакт write-set/patch. При неуспехе создать новую audit-ветку от актуального main и повторно сформировать пакет.

Резервная атомарная публикация через GitHub Git Data API: режим plan выдаёт write-set.json с baseCommitSha, baseTreeSha и полными содержимыми изменённых файлов, их mode и baseBlobSha. Сверить head целевой ветки с baseCommitSha, построить tree на baseTreeSha (entries path, mode, type, content), создать commit с parent=baseCommitSha, обновить audit-ветку только fast-forward с expected_sha. Сверить diff и SHA после push. Никогда не создавать tree с пустым base_tree для этой операции. Не отправлять write-set поверх изменившегося head. Этот путь требует доступности файла артефакта для чтения.

## Гарантии и границы

- По утверждённому преподавателем списку из восстановления исключены danil_kichuk, darya_savenkova, grisha_antipov, grisha_arkhipov, ivan_petrachenkov, kiril_zinoviev_physics, kristina, marina и xenia_klykova/chemistry. Математические кабинеты kirill_zinoviev и xenia_klykova остаются в работе. Исключения действуют в очереди и apply; общая проверка контрактов репозитория остаётся включённой. Изменять список только по прямому указанию преподавателя.

- Канонические v2 кабинеты обнаруживаются по контракту. Остальные и вложенные предметные кабинеты отмечаются outsideV2; их требуется проверять вручную/отдельным адаптером. Отсутствие TeX или HTML — blocker, без автоматического изменения.
- Пакет сохраняет SHA-256 исходных TeX, HTML, каталога и метаданных. Apply отклоняет stale inputs, дубли, неизвестные ID, отсутствующие якоря, цитаты вне источника, нерассмотренные черновики. Семантическую правильность подтверждает проверяющий, не алгоритм поиска слов.
- Новые canonical outcomes: touched, masteryClaim=null. Существующие outcomes, legacyOutcomes, KTP и mastery сохраняются. Registry строится штатным builder; существующие публикационные intent и practice sidecar при наличии синхронизируются; конфликт останавливает пакет. Для новых исходов поддерживается явно выбранный manual. Генераторы, каталоги, HTML и уровни автоматически не меняются.
- Каждый ученик валидируется до и после в overlay. Dry-run не пишет файлы. Apply защищён локальной блокировкой, проверяет preconditions, при ошибке пытается откатить все уже записанные файлы. Git-коммит остаётся единицей атомарной публикации. Падение процесса/питания требует восстановления из Git и удаления оставшегося lock после проверки.
- complete означает заявленную проверяющим полноту; не автоматическое доказательство педагогической полноты. partial сохраняется в очереди. Исторические 24 урока помечены historical-recovery; это восстановленные привязки, не сертифицированный полный аудит. Изменение любого из четырёх fingerprints повторно открывает complete запись. Повторный запуск идентичного batchId — no-op; для нового аудита используйте новый ID. 
- Известные ограничения: текущая версия ориентирована на top-level v2, требует готовых HTML-якорей, не расширяет каталог и не исправляет устаревшие визуальные реализации автоматически. Ключевые слова дают только кандидатов. Производительность ещё требуется измерить на реальном пакете. Целевой размер 30–50 уроков.

## Тесты

```sh
node --test pipeline/audit/heatmap-audit.test.mjs
```

PR должен пройти штатные regression checks. Тест экспортера использует отдельный временный Git-репозиторий. CI не заменяет проверку корректности математических привязок.
