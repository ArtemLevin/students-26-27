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

Для фокусной очереди: `--students xenia_klykova,sofya_kalney,nikol_sarkisyants,volodia_khachaturian,kirill_zinoviev --limit 50`. Опция --offset предназначена для неизменной очереди. После применения партии лучше пересчитать очередь с offset=0, чтобы не пропустить записи. --include-reviewed включает завершённые уроки. Без --sources исходники не включаются в пакет и полноценный семантический аудит невозможен без чтения оригиналов.

## Исполнение на GitHub Actions

Workflow **Heatmap Audit Pipeline** запускает unit-тесты и инвентаризацию в PR, затрагивающем конвейер. После попадания workflow в main запустите Actions → Heatmap Audit Pipeline → Run workflow, укажите фильтр учеников и размер пакета. Скачайте artifact heatmap-review-pack: inventory.json, review-pack.json, manifest.draft.json. В режиме plan укажите проверенный манифест из checkout (путь в pipeline/audit/manifests/); runner выполнит dry-run и apply в своём временном checkout, проверит весь изменённый пакет и выдаст patch/report. Изменения в GitHub автоматически не отправляются. Режим не требует секретов или LLM API; workflow имеет read-only token. Патч применяйте к тому же base SHA, через git apply --check и git apply, затем commit/PR и обычные CI. При изменении исходников повторить анализ.

В среде только с GitHub connector может потребоваться запуск workflow из браузера: текущий набор connector actions не предоставляет workflow_dispatch. После получения пакета можно работать с исходниками и манифестами пакетно. Не выдавать сформированный artifact за опубликованные данные.

## Гарантии и границы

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

PR должен пройти штатные regression checks. CI не заменяет проверку корректности математических привязок.
