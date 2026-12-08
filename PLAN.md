# PLAN — Student Platform v2: актуальные направления развития

> **Актуализация 2026-12-06 — Heatmap 2.1 / Quality & Functional Parity.**
> Этот верхний раздел определяет текущую очередь работ по Heatmap. Исторический roadmap интервального повторения ниже сохранён как самостоятельное направление; его задачи и статус не переопределяются этим обновлением.

## H0. Исходная точка и границы

Baseline: `main@7870e0b5e25fd34028f690a31149438788cc9472`, [PR #921](https://github.com/ArtemLevin/students-26-27/pull/921), [PR #922](https://github.com/ArtemLevin/students-26-27/pull/922) — merged. [Финальный Chromium CI](https://github.com/ArtemLevin/students-26-27/actions/runs/47675375286) и [регрессионный CI](https://github.com/ArtemLevin/students-26-27/actions/runs/47675375375) — success. В #922 прошли все 22 workflows; итоговые merge gate и parity-gate зелёные.

Подтверждённое исходное состояние:
- 23/23 главных страниц используют Heatmap 2.0; 92/92 комбинации coverage/mastery × radial/matrix проверены.
- 7 095 идентификаторов каталога (сумма по кабинетам), 1 901 уникальная компетенция с canonical evidence (1 902 с учётом одной исторической отметки); это snapshot, будущие публикации изменяют показатели.
- Прежние карты скрыты в резервном режиме, их DOM и runtime сохранены. Филипп Лузянин имеет отдельную страницу `site/heatmap.html` с прежним адаптером. Отсутствие видимого дубля на index не означает устранения всех реализаций.
- Педагогический охват и подтверждённое освоение разделены. Историческая отметка обозначает охват с ограниченной provenance. Нулевой уровень и отсутствие оценки различаются.
- Полнота семантического исторического аудита остаётся отдельной задачей: статус partial/blocked не закрывается в результате исправления UI.

### H0.1. Объём работ и запреты

Включены Canonical Statistics, Feature Parity, Mobile First, Legacy Cleanup, Final Quality Gate. **Production Deployment исключён по решению преподавателя от 2026-12-06**: не менять deployment workflows, VPS, DNS, хостинг, секреты, публикационные маршруты инфраструктуры; не запускать отдельный деплой и не включать публичную доступность в DoD этой версии. Приёмка — по содержимому main, локальному HTTP-рендерингу CI и артефактам. Обычные существующие workflows остаются неизменными.

Целевой список (23 кабинета):
```text
anna_bannova anna_trapeznikova daniil_khriastov denis_ermolaev
ekaterina ekaterina_gnedkova filipp_luzianin jaroslav_gavrilov
jaroslav_vereschagin kirill_zinoviev mark_gukin matvey_gorbachev
nadya_klimenko nastya_pavlova nikol_sarkisyants sofya_kalney
sofya_khomenko sofya_luzianina timofey volodia_khachaturian
volodia_khachaturian_math xenia_klykova xenia_vasilchenko
```
Исключения сохраняются согласно [Heatmap Audit Pipeline](pipeline/audit/README.md): danil_kichuk, darya_savenkova, grisha_antipov, grisha_arkhipov, ivan_petrachenkov, kiril_zinoviev_physics, kristina, marina, xenia_klykova/chemistry. Общие тесты контрактов всех кабинетов продолжают работать; исключённые сайты не мигрировать и не изменять. Математические и физические данные разных кабинетов не объединять. Список изменяется только по согласованию.

**Инварианты всех PR:**
1. `student-contract.json` определяет источники, `competencyId` — стабильный ключ. Использовать текущие каталоги, canonical lesson metadata/registry и authority mastery (JSON или JS). Не создавать ID и оценки из эвристик.
2. Coverage = факт учебной работы (historical/touched/practiced/assessed), mastery = отдельно подтверждённый уровень 0–4 или unknown. `assessed` означает факт оценивания; автоматическая конверсия в уровень запрещена. Retention и review flags — самостоятельные сущности.
3. Каталоги, metadata, registry, mastery authority, KTP, intents, PracticeState/config, материалы уроков и исторические manifests/progress защищены от непреднамеренных записей. Сверять diff и хэши защищённых данных. Если найден дефект первичных данных, оформить отдельный педагогический review/PR с доказательствами, не чинить его скрыто в UI-PR.
4. Локальные пользовательские заметки и состояние сохранять под существующим per-student namespace или через проверенную идемпотентную миграцию. Не экспортировать localStorage/личные записи в публичные файлы или CI-артефакты. Сбой хранения не блокирует чтение карты.
5. Сохранять фирменную композицию, light/dark, доступность, офлайн-работу без внешних CDN, MathML, архивы, KTP и ссылки на уроки. Shared logic + минимальные адаптеры. Не изменять практику интервального повторения и не создавать backend в рамках 2.1.

## H1. Подготовка измеримого baseline (P0, первый PR)

Статус: planned. Зависимостей нет. Результат — зафиксированный аудит, из которого формируются задачи H2–H5; общие CI-гейты из H6 вводятся постепенно уже здесь.

- Снять инвентарь 23 кабинетов по contract: источник mastery, тип каталога, legacy map/container, отдельные страницы и входящие ссылки, KPI/hero, навигация, диагностика, review controls, localStorage keys/schema, KTP/practice links, theme/print behavior, legacy dialog/deep links. Отдельно учесть native maps Анны Банновой, Дениса Ермолаева и Софьи Лузяниной, отдельную карту Филиппа, editable state Екатерины и dialog Матвея. Проверять реализацию, не предполагать одинаковый набор функций.
- Сохранить машиночитаемый инвентарь (предлагаемый путь `docs/heatmap-review/feature-inventory.json`) и краткий audit report. По каждому feature: source path, scope, user-visible behavior, canonical/local ownership, migration target, test ID, status (required/migrated/verified/retired-with-approval), blocker. Не включать реальные приватные localStorage значения; тестировать синтетическими fixtures.
- Измерить 360, 390, 768, 1440 px, свежая загрузка и resize. Дождаться fonts.ready (с ограниченным таймаутом), двух animation frames и устойчивого scrollWidth. Записать clientWidth, scrollWidth, bounding boxes offending nodes, screenshot, mode/view/theme. Сравнить новую карту и legacy fallback; не скрывать страницу через overflow-x:hidden.
- Перепроверить временные overflow из предыдущего прогона: filipp_luzianin +964, ekaterina +286, volodia_khachaturian_math +143, jaroslav_vereschagin +140, daniil_khriastov +21 px сразу после resize. По сохранённым PNG четыре страницы имели 390 px, volodia_khachaturian_math — 533 px. Считать эти цифры диагностикой до стабильного повторного замера.
- Снять canonical counts независимо от UI, локальные и legacy KPI, фактические статусы оценок, свежие ID, unlinked count, lesson href/date/title и evidence anchors. Протоколировать известные исключения и пробелы исторического аудита, не менять данные.
- Расширить `scripts/heatmap-browser-audit.mjs`: diagnostic mode, проверка ненулевых размеров, settled overflow, список ошибок и полный отчёт; baseline exceptions только явные, ограниченные student+check+reason, без глобального игнорирования. Никаких новых регрессий относительно baseline.

Gate H1: инвентарь 23/23 + все найденные map routes; stable mobile measurements и screenshots, перечень KPI/функций, классификация ошибок; существующие тесты green. PR содержит tooling/документацию, без изменения педагогических данных.

## H2. Canonical Statistics (P1)

Статус: planned. Зависит от H1. Владелец данных — shared read-only projection; основной модуль `shared/student-dashboard/learning-coverage.js`, адаптер `learning-coverage-ui.js`, UI `heatmap-v2.js`. Предлагаемый pure helper `heatmap-statistics.js` с unit tests; названия уточнить в implementation PR.

- Определить единый snapshot из нормализованного каталога, `cumulativeCoverage` и `readMastery`: total, covered, canonicalCovered, historicalOnly, unlinked, byRelation, newIds/latest lesson, rated, unknown, levelCounts[0..4], освоено (уровень 4), отдельно уверенно (3), count/percentage с явным знаменателем total. Процент оценённых = rated/total, не процент освоения. Empty catalog — безопасное состояние без NaN; уровни 0/unknown видимы отдельно.
- Охват использует уникальные ID, strongest relation и реальный урок; повторное изучение не повышает число навыков. Проверить latest date и исключение будущих/плановых записей согласно существующим contract semantics; не внедрять произвольное правило без fixture и проверки источников.
- Сводки hero/KPI и карточки навыков потребляют один snapshot; каждый legacy KPI классифицировать: заменить семантически эквивалентным, уточнить подпись для другого смысла, либо оставить обоснованный отдельный показатель. Например, у Екатерины прежние 23 и canonical охват 69/235 не сравнивать как одну величину. Дату, округление, легенды и подписанные знаменатели согласовать.
- Пилот 3–4 разных реализаций: ekaterina, anna_bannova, denis_ermolaev, filipp_luzianin. После успешного CI применить ко всем остальным. Не обновлять mastery автоматически и не считать legacy local edits подтверждёнными.
- Тесты: empty, level0, unknown, mixed relations, repeated lesson, historical-only, duplicate/out-of-catalog handling, partial metadata; обе authority формы, равенство KPI/legend/center/detail независимому расчёту.

Gate H2: 23/23 KPI adapters, отсутствуют неоднозначные подписи и противоречия при одинаковом смысле, все counts воспроизводимы по текущим источникам; protected diff пуст. Snapshot не фиксируется как вечные числовые константы.

## H3. Feature Parity (P1)

Статус: planned. H1 обязателен, H2 snapshot служит общим read model. Пилот и rollout разными PR.

- По инвентарю перенести только реально существующие полезные функции: список/фильтр «На повторение», диагностика и критерии, полная история/основания подтверждённой оценки, ссылки на учебные материалы, KTP/practice, переходы по skill/group/deep link, поиск. Сохранить необходимые специфичные функции конфигурационным адаптером.
- Локальные review flags / self-assessment маркировать отдельно от authority mastery. Если прежний интерфейс позволял менять локальный level, сохранить значение и сценарий как явно локальную отметку с миграцией или оставить compatibility path до согласованного решения. Teacher-owned mastery readonly, без записи в repository; не создавать новую write authority.
- Определить минимальный versioned контракт локального состояния с studentId + competencyId, безопасным парсингом, идемпотентной миграцией legacy keys, handling corrupted/unavailable/quota storage, повторной загрузкой, отменой/сбросом только явным действием. Сохранять старые bytes до успешного readback; не удалять ключи автоматически. Идентификаторы, которых больше нет, пометить orphan и сохранить для восстановления.
- Проверить `aria-expanded`, `aria-controls`, roving tabindex, Enter/Space/Escape, восстановление фокуса, выбор при смене режима/вида, фильтрацию и поиск. Открытая карточка показывает обе независимые оси, source date/basis и точные evidence links. Различать отсутствие материалов и отсутствие оценок.
- Пилот: Екатерина (local state), Матвей (dialog и repeat filter), Денис (native catalog + authority JS), Софья Лузянина (diagnostics), Филипп (отдельный route). В synthetic fixtures проверить реальные старые ключи без доступа к персональным данным. Проверять новые функции напрямую, не только открывая fallback.

Gate H3: feature inventory закрыт для всех 23 (verified / явно согласованное исключение); нет потери state, ссылок, диагностики или управления повторением; одинаковая canonical authority до/после; legacy toggle пока сохранён. Feature blocker останавливает H5 для соответствующего кабинета.

## H4. Mobile First и доступность (P1)

Статус: planned. H1 → H4; можно начать CSS/диагностику параллельно H2, интегрировать после H3 для повторной проверки новых контролов.

- Исправить первопричину settled overflow, вначале volodia_khachaturian_math и остальные подтверждённые случаи. Использовать minmax(0,1fr), min-width:0, адаптивную ширину, перенос текста, отдельные scroll areas для действительно широкого контента; избегать глобальных правил, влияющих на исключённые кабинеты.
- Круговая карта сохраняет ориентацию по разделам, но маленькие SVG-сектора дополняются доступным списком/матрицей и выбором раздела/поиском. Показать выбранный навык и карточку без длинной прокрутки к невидимой области; обеспечить читаемость legend/center и состояния. Touch targets: основные контролы минимум 44×44 CSS px; для плотных ячеек предусмотреть доступный альтернативный выбор с крупными кнопками. Цвет дополнить символами/текстовыми статусами и контрастным focus.
- Проверить адаптивную сетку, длинные русские названия, 200% zoom/reflow, keyboard-only, reduced motion, светлую/тёмную тему, печать. Не полагаться на hover. Сохранить индивидуальные палитры через semantic CSS tokens, а не переписывать общую композицию каждого сайта.
- Проверять 360/390/768/1440, свежую загрузку и resize, четыре сочетания mode/view, открытые карточки, search/no results, длинные исторические ссылки. Отдельно проверять весь документ и границы host/shadow subtree; screenshot actual viewport, full page. Измерять после стабилизации, допуск 2 CSS px на округление. При невозможности устойчивого измерения — fail с diagnostics, а не молчаливый PASS.

Gate H4: 23/23 × 4 ширины × 2 темы × 4 mode/view = 736 базовых проверок layout (без учёта дополнительных сценариев). Весь документ scrollWidth <= clientWidth + 2; карта имеет положительные размеры и помещается в viewport, доступна альтернативная крупная навигация, нет обрезания значимой информации. Любой подтверждённый overflow блокирует завершение этапа.

## H5. Legacy Cleanup (P1 после H2/H3/H4)

Статус: planned. Удаление прежнего runtime только после функционального паритета и строгих тестов; выполнять партиями, не одним массовым удалением.

- Инвентаризировать все точки входа: index, standalone map/catalog, in-page hashes, header/sidebar/hero actions, внешние относительные ссылки из уроков. Отдельную страницу `filipp_luzianin/site/heatmap.html` перевести на тот же компонент/совместимый route с сохранением URL, query/hash и доступных ссылок. Не оставлять второй независимый renderer; допустим единый компонент на двух совместимых маршрутах.
- В каждом кабинете перевести оставшиеся обращения к старым DOM ID и API на shared adapter (например, открытие выбранного навыка). Проверить KTP, архив, lesson cards, teacher/diagnostic actions. Удалять только map-specific код, не общие функции сайта. Никаких удалений localStorage или исторических данных.
- Выпустить пилот cleanup 3 разнородных кабинетов, затем 2–3 партии остальных. Перевести специализированные QA с legacy selector на новый функциональный контракт после эквивалентной проверки. Тесты не ослаблять удалением assert.
- Убрать `data-heatmap-legacy-toggle`, скрытые legacy projections, их ненужные JS/CSS listeners и дублирующие legacy adapter только после доказанного паритета конкретного кабинета. Сохранять возможность rollback через Git revert конкретной партии и совместимость local state; не держать скрытый старый runtime как постоянную архитектуру.
- Обновить syncCoverage/contract tests так, чтобы 23 target cabinets и их map routes требовали единого адаптера; исключённые кабинеты продолжали использовать разрешённый legacy/native path. Не распространять удаление общего legacy-кода на потребителей вне целевой области.

Gate H5: один активный и один поддерживаемый renderer для Heatmap в каждом целевом кабинете, отсутствует скрытая дублирующая реализация; ссылки/исторические anchors сохранены; 23/23 feature tests и rollback rehearsal на pilot. Если feature не перенесён, прежний код остаётся с открытым blocker; H5 не объявляется complete.

## H6. Final Quality Gate (P0 для приёмки)

Статус: planned. Начать улучшение проверок в H1, закрыть после H5. Инструменты: `scripts/heatmap-browser-audit.mjs`, `.github/workflows/heatmap-browser-audit.yml`, `shared/student-dashboard/learning-coverage.browser.mjs`, unit tests, existing cabinet QA и Student dashboard regression. Не изменять deployment workflows.

| Проверка | Строгий критерий |
|---|---|
| Catalog / coverage / mastery | Каждый ID ровно один раз в каждой активной проекции, все статусы и newIds совпадают с независимым расчётом, различение 0/unknown; 23×4=92 комбинации данных |
| Colors / accessibility | Каждый rendered fill/glyph соответствует semantic palette; focus/selection, accessible names, keyboard, alternative touch path |
| KPI / card | Counts, percentages, denominators, date и обе оси соответствуют canonical snapshot; test nonempty and empty mastery |
| Evidence | Для всех canonical relation tuples проверить local href и точный HTML id (в т.ч. динамические anchors после рендера); проверять каждый уникальный URL/fragment, кешировать результаты; сверить title/date/relation и точность ссылок в карточках; historical links без anchor отдельно |
| Search & filters | Поиск ID/title/group, all/covered/new/status/unknown/0 и no-result, сохранение/сброс выбранной карточки по правилам |
| Feature parity / storage | Inventory features, migration replay, corrupted storage, reload, namespace isolation, no writes to mastery |
| Responsive | 736 базовых layout checks H4, устойчивый документ/host overflow <=2, positive bounds, обе темы; screenshots для всех 23 |
| Runtime | 0 необработанных pageerror и неожиданных console.error/локальных HTTP failures; точечно классифицированные внешние блокировки отдельно, без broad ignore |
| Scope / security | Protected file hashes, no private data in artifacts, excluded cabinets unchanged, offline/no CDN; existing student contract + practice + MathML regression green |

Реализация тестов: независимый expected oracle от metadata, registry, catalog и mastery, а не чтение UI-вычислений для ожидаемого результата. Добавить fixtures с ненулевыми оценками и explicit 0 для JSON/JS authority, даже если реальные levels пусты. Проверять all outcomes/links, а не один первый skill. Сделать unit tests для pure helpers и negative tests (неверный ID, неверный уровень, потерянный anchor, неправильный цвет, дубликат, overflow, ошибка JS) с гарантированным падением. Проверка count без проверки всех status недостаточна.

Browser matrix: Chromium на всех 23; Firefox/WebKit smoke на разнородном пилоте и затем расширение при наличии engine-specific дефектов. Шардирование без дублирования кабинетов и assert точного множества итоговых результатов; fail-fast:false, общий parity-gate собирает все shards, при пропущенном/пустом отчёте fail. Сохранить JSON, скриншоты, trace для ошибок, base/head SHA, browser version и test config. Оптимизировать через reuse context/unique URL cache, не через пропуск проверок. Post-merge проверить actual main tree и сверить результаты с протестированным head/merge tree. Все обязательные CI успешны на актуальном head/base.

## H7. Очередь реализации и управление изменениями

Порядок по зависимостям: H1 → H2 pilot → H2 rollout → H3 pilot → H3 rollout → H4 layout/UX → H5 pilot → H5 rollout → H6 final. H4 диагностику/CSS можно начать после H1; его итоговый gate выполняется после H3. H6 strict rules готовятся с H1, временные исключения закрываются до финальной приёмки.

| PR / work package | Результат | Зависимость | Статус |
|---|---|---|---|
| HM21-01 baseline & test observability | inventory, stable screenshots, baseline report, no-regression gate | — | planned |
| HM21-02 canonical statistics core + pilot | pure snapshot, tests, 4 KPI adapters | HM21-01 | planned |
| HM21-03 canonical statistics rollout | остальные KPI, terminology audit | HM21-02 | planned |
| HM21-04 feature parity pilot | локальные flags/state migration, history/diagnostics/navigation | HM21-01–03 | planned |
| HM21-05 feature parity rollout | 23-cabinet inventory verification | HM21-04 | planned |
| HM21-06 responsive & accessibility | fixes, alternative navigation, 736 layout checks | HM21-01, HM21-05 для итогового gate | planned |
| HM21-07 legacy cleanup pilot | old runtime removed only after parity; route compatibility | HM21-03,05,06 | planned |
| HM21-08 legacy cleanup batches | remaining cabinets + standalone routes | HM21-07 | planned |
| HM21-09 final QA / closeout | strict CI, full evidence audit, visual review, final report | HM21-08 | planned |

Каждая партия — отдельная ветка от актуального main, например `heatmap/hm21-01-baseline`. Перед изменениями сверять head, overlapping PRs и scope. Один coherent diff, без правок соседних учеников. PR содержит цель, изменённые пути, fixture/инварианты, before/after metrics, regression tests, rollback и known limitations. Проверять все applicable workflows, обязательные gates, отсутствие конфликтов и актуальный head; merge только после success. После squash merge следующую ветку синхронизировать с main и заново проверять CI. Не форсировать ref и не обходить гейты. План обновлять после каждого merged PR: номер, merge SHA, CI run, фактический статус, blocker, следующий шаг. Не отмечать complete по факту написания кода.

Риски: разные legacy API и local state (inventory + fixtures + pilot); конфликт со свежими публикациями (head lease и protected diff); ложный overflow после resize (settled measurement); косметический PASS при неполном UI (feature parity и negative tests); случайное изменение mastery (readonly + hashes); удаление используемых routes (link inventory + compatibility). При любом blocker сохранить работоспособный fallback до согласования.

## H8. Definition of Done — Heatmap 2.1

- [x] Heatmap 2.0 интегрирован в main для всех 23 кабинетов (#921, #922).
- [x] Исходный CI подтвердил 92 комбинации coverage/mastery × radial/matrix.
- [ ] Инвентарь всех 23 кабинетов и standalone routes завершён, baseline воспроизводим.
- [ ] Canonical KPI/legend/card согласованы; нет двусмысленных метрик, уровень 0 отличается от unknown.
- [ ] Все необходимые legacy-функции перенесены и проверены; локальное состояние сохранено, mastery authority защищён.
- [ ] Все 736 базовых layout checks и дополнительные сценарии проходят; нет подтверждённого горизонтального переполнения.
- [ ] Удалены дублирующие реализации в целевом scope после подтверждения feature parity; совместимые маршруты сохранены.
- [ ] Все canonical evidence links/anchors, фильтры, palette, keyboard/touch, runtime проверены; нет необоснованных exceptions.
- [ ] Protected files / исключённые кабинеты не изменены вне явно согласованных работ.
- [ ] Final CI и post-merge проверка main успешны; audit report, artifacts и PR/SHA записаны в план.

Production Deployment, серверная синхронизация, расширение каталога и глубокий исторический педагогический аудит остаются вне DoD 2.1. Никакой вывод о публичной доступности не делается на основании локального CI.

**Следующее действие:** HM21-01 — инвентаризация функций и стабилизированный baseline-аудит. Реализация других work packages начинается только после фиксации его результатов.

---

# Исторический roadmap интервального повторения (отдельное направление)

# PLAN — post-MVP развитие интервального повторения

> **Current implementation state — 2026-10-02**
>
> - обязательный исполняемый Stage 04 реализован и включён в CI;
> - Student Platform v2 migration wave завершена: **24 / 24** кабинетов;
> - `legacy-structured=0`, `legacy-ktp=0`, `non-v2=0`;
> - финальный migration case `darya_savenkova` завершён после отдельного design-reference gate;
> - pre-migration audit выявил скрытый repository-authored progress в `site/lesson-14.09.26-progress.js`; inspector и Student Platform contracts расширены provenance kind `linked-progress-overlay`;
> - migration result Дарьи: **1/1 historical lesson, 356/356 competencies, 7/7 repository-authored mastery**, распределение **5×2 + 2×3**, материалы 1 HTML / 1 PDF / 1 TeX / 1 lab;
> - conflicts/orphans=0, warnings/reviewItems/blockers=[], protectedFilesChanged=[];
> - role `student-dashboard-design-reference` защищена отдельным SHA-256 snapshot contract: **13 reference files** в `site/` и `images/`;
> - hash guard прошёл до и после transactional apply; migration добавила только v2 sidecars и не изменила reference surface;
> - architecture ratchet: **v2=24 / non-v2=0**, `byArchitecture={v2:24}`;
> - post-migration consolidation реализована: steady-state audit фиксирует invariant 24/24 v2 и отсутствие временных migration workflows;
> - публикация новых уроков в штатном режиме v2-only и требует reviewed publication intent; legacy publication доступна только через явный recovery opt-in;
> - Stage 04 работает от canonical v2 catalog / lesson metadata / mastery state, сохраняет practice enrichment и применяет registry + practice + mastery транзакционно с rollback и stale-plan guards;
> - migration tooling сохранён как recovery/historical path; CI классифицирует migration-recovery отдельно от обычного steady-state gate;
> - следующий продуктовый этап по operational roadmap — автоматизация жизненного цикла новых уроков, серверная синхронизация и педагогическая аналитика;
> - разделы ниже сохраняют исторический operational roadmap от 2026-08-31; при расхождении с текущим кодом и этим status block фактический `main` имеет приоритет.


Статус: **MVP Practice Engine реализован; следующий этап — автоматический жизненный цикл новых уроков, серверная синхронизация и педагогическая аналитика**

Дата актуализации: 2026-08-31  
Базовое состояние при перепланировании: `main@a948d9e421a6b40fce3a91271503521c8cfe19de`

Этот документ заменяет первоначальный implementation-plan MVP актуальным operational roadmap. Подробности реализованного MVP сохраняются в Git history до этой ревизии.

---

## 0. Текущее состояние

К 31.08.2026 в репозитории уже существует рабочий общий Practice Engine:

- отдельный `PracticeState v1`;
- scheduler с интервалами `[1, 3, 7, 14, 30, 60, 120]`;
- daily selector с due/overdue/manual priority и interleaving;
- deterministic generators и seed contract;
- Answer Engine;
- hints, rating, remediation, stable daily session и reload recovery;
- отдельные storage keys на ученика;
- `lessonAutoActivation`;
- `reviewQueue` как teacher/manual override;
- central validation student config → competency catalog → generator registry;
- native MathML renderer для математического контента Practice UI;
- GitHub Actions regression matrix;
- Practice Engine подключён к семи основным кабинетам: `kirill_zinoviev`, `sofya_kalney`, `timofey`, `volodia_khachaturian`, `xenia_klykova`, `nastya_pavlova`, `nikol_sarkisyants`.

Текущая граница автоматизации проходит после создания материалов урока. `pipeline/prompts/04_spaced_practice.md` описывает безопасную привязку, однако исполняемого обязательного Stage 04 пока нет. Новый урок может появиться в `tex_docs` и других материалах без обновления `lesson-registry.js`, без machine-readable `competencyId` и без generator coverage.

Коммит `Xenia 31 08 26` является полезным реальным regression-case: новый материал занятия появился в репозитории, а `students/xenia_klykova/site/lesson-registry.js` на момент планирования заканчивается уроком 28.08.2026. Будущий Stage 04 должен автоматически обнаруживать такую рассинхронизацию.

Текущее PracticeState хранится в `localStorage`. Поэтому история повторения остаётся привязанной к конкретному браузеру и устройству. Teacher analytics пока не имеет централизованного источника событий.

---

## 1. Целевой operational flow

После завершения этого roadmap жизненный цикл занятия должен выглядеть так:

```text
проведено занятие
    ↓
созданы transcript / lesson JSON / TeX / PDF / web-материалы
    ↓
Stage 04 автоматически анализирует результаты урока
    ↓
lesson outcomes получают проверенные competencyId
    ↓
каждый practice-eligible outcome классифицируется:
    generator | curated bank | manual | no-practice | coverage-gap
    ↓
lesson-registry и practice-config получают migration-safe update
    ↓
CI проверяет lesson → competency → practice coverage
    ↓
после даты урока competency активируется в Practice Engine
    ↓
ученик проходит ежедневные повторения
    ↓
Practice events синхронизируются с сервером
    ↓
retention aggregates и teacher analytics обновляются
    ↓
следующее занятие начинается с актуального pre-lesson brief
```

Ключевая эксплуатационная цель: **рост банка занятий не создаёт пропорционально растущую ручную работу по сопровождению интервального повторения**.

---

## 2. Архитектурные инварианты

Следующие решения остаются обязательными во всех пяти направлениях.

### 2.1. `competencyId` — главный foreign key

Связь уроков, heatmap, practice schedule, generators, curated banks, server state и analytics строится вокруг стабильного `competencyId`.

Новый ID создаётся только в каталоге компетенций. Stage 04 не генерирует произвольные идентификаторы.

### 2.2. Mastery и retention/scheduling остаются разными состояниями

`studentLevels` 0–4 остаётся педагогической оценкой освоения. Practice events и интервалы описывают сохранность навыка во времени.

Practice Engine не меняет heatmap level автоматически. Teacher analytics может формировать рекомендацию на пересмотр mastery, решение остаётся отдельным педагогическим действием.

### 2.3. Runtime generators остаются deterministic

Упражнение воспроизводится по `studentId + competencyId + date + ordinal + generatorVersion`.

Runtime LLM не требуется для ежедневной сессии. LLM допускается в offline/pipeline для классификации содержания урока и подготовки curated material при обязательной deterministic validation.

### 2.4. Student-specific code остаётся конфигурационным

Scheduler, selector, sync, coverage audit, MathML, analytics contracts и generator registry живут в shared/backend слоях. Каталоги учеников содержат lesson registry, competence data и mapping/config.

### 2.5. Локальная работа сохраняется при недоступности API

Server sync расширяет persistence. Practice session должна продолжать работать при временной сетевой ошибке. Локальный durable cache остаётся обязательным.

### 2.6. Любая автоматизация должна быть идемпотентной

Повторный запуск Stage 04, lesson activation, sync или analytics aggregation на одинаковых входах не создаёт дублей и не сбрасывает интервалы.

---

# TRACK A — обязательный автоматический Stage 04 после каждого занятия

## 3. Цель Track A

Перевести `pipeline/prompts/04_spaced_practice.md` из advisory prompt в обязательный исполняемый post-lesson stage.

Stage 04 отвечает только за metadata/integration. Историю попыток, текущие интервалы, `studentLevels` и `reviewQueue` он не редактирует.

## 4. Новый machine-readable контракт Stage 04

Добавить JSON Schema:

```text
pipeline/schemas/spaced-practice-stage-v1.schema.json
```

Предлагаемый результат:

```json
{
  "schemaVersion": 1,
  "studentId": "xenia_klykova",
  "lessonDate": "2026-08-31",
  "lessonHref": "31.08.26.html",
  "outcomes": [
    {
      "label": "Обозначения стереометрии",
      "practiceDisposition": "generator",
      "competencyId": "...",
      "generatorKey": "...",
      "confidence": "exact",
      "evidence": ["..."],
      "reason": "..."
    }
  ],
  "gaps": [],
  "warnings": []
}
```

Допустимые `practiceDisposition`:

- `generator` — существует точный competency и registered generator;
- `curated` — competency существует, procedural generator педагогически нежелателен, требуется curated bank;
- `manual` — навык проверяется преподавателем/развёрнутым решением;
- `none` — outcome информационный или организационный и не требует spaced practice;
- `coverage-gap` — practice уместен, однако подходящего generator/bank пока нет;
- `competency-gap` — в каталоге отсутствует точный competency;
- `ambiguous` — несколько допустимых соответствий, auto-apply запрещён.

`confidence=exact` является единственным режимом, разрешающим автоматическое изменение mapping.

## 5. Исполняемый Stage 04

Добавить:

```text
pipeline/practice/
├── run-stage-04.mjs
├── validate-stage-result.mjs
├── build-practice-patch.mjs
├── apply-practice-patch.mjs
├── discover-student-contracts.mjs
└── test/
```

CLI:

```bash
node pipeline/practice/run-stage-04.mjs \
  --student xenia_klykova \
  --date 2026-08-31 \
  --analysis path/to/stage-04-result.json
```

### 5.1. Inputs

Stage runner загружает:

1. lesson artifact/lesson JSON текущего занятия;
2. `students/<student>/site/lesson-registry.js`;
3. полный competency catalog ученика;
4. `students/<student>/site/practice-config.js`;
5. `shared/practice/generators/index.js`;
6. registry curated banks;
7. текущий `pipeline/prompts/04_spaced_practice.md`.

### 5.2. Deterministic validation перед apply

Для каждого предложенного outcome проверяется:

- competency ID существует в каталоге ученика;
- generator key существует в registry;
- generator декларирует данный competency ID;
- difficulty contract валиден;
- lesson date валидна;
- существующий mapping не заменяется несовместимым generator без явной migration directive;
- существующая lesson metadata не теряется;
- state/storage files не затронуты.

### 5.3. Auto-apply policy

Автоматически разрешены только изменения следующих классов:

- добавление `competencyId` к outcome при `confidence=exact`;
- добавление нового mapping в `practice-config.js`, когда generator уже зарегистрирован и declares competency;
- добавление lesson record в `lesson-registry.js` из уже созданного lesson artifact;
- добавление explicit `practiceDisposition` для CI audit.

`coverage-gap`, `competency-gap`, `ambiguous`, новая geometry/chemistry generator logic и смена generator существующей competency формируют отчёт для ручного решения.

### 5.4. Idempotence

Повторный запуск на одинаковом уроке должен давать zero diff.

Уникальность урока задаётся `studentId + lessonDate`. При повторной генерации с тем же `lessonDate` stage обновляет только разрешённые metadata-поля существующей записи.

## 6. Интеграция Stage 04 в production lesson workflow

Добавить единую точку входа:

```text
pipeline/practice/post-lesson-practice.mjs
```

Она должна запускаться после появления финального lesson metadata и до публикации/merge student dashboard.

Если текущий внешний pipeline запускается из другого приложения, этот script становится обязательным contract endpoint: внешний orchestrator передаёт student/date/result и получает `applied | blocked | gaps`.

Exit codes:

- `0` — stage валиден, apply выполнен или изменений нет;
- `2` — обнаружен coverage gap, публикация допускается только при explicit waiver policy;
- `3` — structural contract error, публикация блокируется;
- `4` — ambiguous mapping, требуется review.

## 7. Acceptance criteria Track A

- новый lesson artifact невозможно тихо опубликовать без Stage 04 result;
- реальный сценарий `Xenia 31.08.26 material exists / registry missing` обнаруживается автоматически;
- exact mapping обновляется без ручного редактирования двух файлов;
- повторный запуск не создаёт diff;
- arbitrary competency ID отклоняется;
- existing practice state byte-for-byte не участвует в patch;
- CI тестирует schema и patch builder.

---

# TRACK B — activation-by-lesson и future-date guard

## 8. Цель Track B

Новые skills должны становиться активными в интервальном повторении после фактической даты изучения. Legacy `active:true` постепенно остаётся только для явных always-on/migration cases.

## 9. Исправление future-date bug

В `syncLessonActivations(...)` добавить обязательный guard:

```js
if (!lesson.date || lesson.date > today) continue;
```

Дополнительные правила:

- malformed date отклоняется validation до runtime;
- timezone сравнение выполняется на calendar-date `YYYY-MM-DD`;
- будущий lesson record может присутствовать в registry для планирования, его outcomes до даты урока не активируются;
- наступление даты урока приводит к idempotent activation при следующей инициализации.

Unit tests:

1. yesterday lesson activates;
2. today lesson activates;
3. tomorrow lesson stays inactive;
4. repeated sync preserves `dueAt`, attempts и interval step;
5. переход injected `todayProvider` с D-1 на D активирует skill ровно один раз.

## 10. Явная activation policy

Расширить mapping contract без резкого breaking change:

```js
{
  generator: 'algebra.powers',
  difficulty: [1, 2],
  activation: 'lesson'
}
```

Режимы:

- `lesson` — стандарт для новых mappings;
- `always` — migration/always-on skill;
- `manual` — только `reviewQueue` или explicit `startFocused`;
- `disabled` — mapping существует, selection выключен.

Backward compatibility:

```text
active:true  → legacy alias activation:'always'
active:false → legacy alias activation:'lesson' до завершения миграции
```

После миграции всех семи кабинетов boolean `active` помечается deprecated, удаление возможно только в следующей major schema revision.

## 11. Миграция существующих кабинетов

Миграция выполняется student-by-student.

### 11.1. Перед переключением на `activation:'lesson'`

Для каждого mapping определить:

- существует ли исторический lesson outcome с этим competencyId;
- существует ли current PracticeState entry, уже активированная ранее;
- является ли skill фундаментальным always-on навыком;
- есть ли legacy lesson без machine-readable outcomes, который требуется backfill.

### 11.2. Правило сохранения истории

Уже активированная competency остаётся активной при смене config policy. Накопленные `dueAt`, `intervalStep`, `attempts`, `lapses`, sessions/events сохраняются.

### 11.3. Migration order

1. Xenia — наиболее развитый lesson registry и probability mappings;
2. Nastya — один свежий lesson с точными `calc_*` outcomes;
3. Nikol — сначала backfill точных historical outcomes, потому что часть уроков содержит labels без competencyId;
4. Timofey;
5. Sofya;
6. Kirill;
7. Volodia.

Migration commit каждого ученика проходит central coverage audit до merge.

## 12. Activation provenance

Для будущей analytics желательно добавить в PracticeState следующей schema revision:

```js
activation: {
  source: 'lesson' | 'manual' | 'config',
  lessonDate: '2026-08-31' | null,
  firstActivatedAt: '...'
}
```

Это поле не используется scheduler для расчёта интервалов. Оно обеспечивает аудит происхождения skill и объяснимость teacher UI.

## 13. Acceptance criteria Track B

- future lesson никогда не создаёт due item раньше даты занятия;
- новые mappings по умолчанию используют lesson activation;
- миграция config не сбрасывает существующую историю;
- manual queue продолжает иметь максимальный приоритет;
- legacy dashboards работают через тот же shared contract;
- tests покрывают date boundary и idempotence.

---

# TRACK C — CI-аудит `lesson → competency → generator coverage`

## 14. Цель Track C

CI должен отвечать на два разных вопроса:

1. **структурная корректность** — все ссылки существуют и совместимы;
2. **педагогическое покрытие** — каждый новый practice-eligible outcome имеет generator/curated/manual disposition либо explicit waiver.

Существующий `validate-configs.mjs` сохраняется как structural validator и расширяется отдельным coverage layer.

## 15. Coverage audit utility

Добавить:

```text
shared/practice/audit-lesson-coverage.mjs
shared/practice/coverage-policy.js
shared/practice/test/coverage-audit.test.mjs
```

CLI:

```bash
node shared/practice/audit-lesson-coverage.mjs
node shared/practice/audit-lesson-coverage.mjs --student xenia_klykova --format json
```

## 16. Coverage model

Для каждого outcome формируется статус:

- `covered-generator`;
- `covered-curated`;
- `manual-assessment`;
- `excluded-explicitly`;
- `missing-competency`;
- `missing-practice-mapping`;
- `missing-generator`;
- `generator-does-not-declare-competency`;
- `ambiguous`.

Отчёт ученика:

```text
Xenia
lessons: 11
practice-eligible outcomes: 24
generator-covered: 18
curated-covered: 2
manual: 2
gaps: 2
coverage: 91.7%
```

Процент используется как observability metric. Merge gate опирается на конкретные gap statuses.

## 17. Policy для старой и новой истории

Полный historical backfill может выполняться постепенно. Поэтому CI вводится через ratchet policy.

### 17.1. Hard gate для нового урока

У самого свежего добавленного/изменённого lesson каждый outcome обязан иметь один из explicit dispositions:

```text
generator | curated | manual | none
```

Статус `coverage-gap` допустим только с отдельным machine-readable waiver, например:

```js
practiceGap: {
  reason: 'generator-missing',
  issue: 'planned:geometry-curated-bank'
}
```

### 17.2. Historical baseline

Существующие gaps фиксируются baseline-report и постепенно уменьшаются. PR не может увеличивать количество unexplained historical gaps.

После backfill конкретного ученика baseline для него переводится в strict mode.

## 18. GitHub Actions integration

В `.github/workflows/student-dashboard-tests.yml` добавить отдельный job:

```text
practice coverage audit
```

Шаги:

1. validate configs;
2. validate lesson outcome schema;
3. run coverage audit;
4. fail on structural error;
5. fail on uncovered new outcome without waiver;
6. записать Markdown summary в GitHub Actions job summary;
7. при необходимости сохранять JSON report как artifact.

CI должен запускаться при изменениях:

- `students/**/lesson-registry.js`;
- `students/**/practice-config.js`;
- competency catalogs;
- `shared/practice/generators/**`;
- curated banks;
- Stage 04 schema/policy.

## 19. Coverage audit в developer workflow

Добавить одну команду проверки перед commit/merge:

```bash
node shared/practice/validate-configs.mjs && \
node shared/practice/audit-lesson-coverage.mjs && \
node --test shared/practice/test/*.test.mjs
```

Опционально создать `npm`/`make`-подобный wrapper script, если в репозитории появится общий task runner.

## 20. Acceptance criteria Track C

- новая тема не может исчезнуть из Practice lifecycle без явного статуса;
- CI различает отсутствие competency и отсутствие generator;
- intentional manual/none outcome не создаёт ложную ошибку;
- historical gaps видимы и ratchet не допускает ухудшения;
- coverage report понятен без чтения source code;
- Stage 04 и CI используют один schema/policy module.

---

# TRACK D — серверная синхронизация PracticeState

## 21. Цель Track D

Сделать историю повторения устойчивой к смене браузера/устройства и создать центральный источник данных для teacher analytics.

Рекомендуемый backend: существующий `ArtemLevin/tutor-assistant-web`.

Он уже содержит:

- FastAPI;
- SQLAlchemy;
- PostgreSQL driver;
- Alembic;
- identity module с ролями `student`, `parent`, `tutor`, `admin`;
- student domain/module;
- audit infrastructure;
- production deployment/CI контур.

Это позволяет реализовать sync как отдельный доменный модуль без появления второго backend-проекта.

## 22. Cross-repo boundary

`students-26-27` остаётся владельцем:

- scheduler rules;
- generator registry;
- browser Practice Engine;
- lesson/competency metadata;
- local fallback;
- client sync contract tests.

`tutor-assistant-web` становится владельцем:

- authentication/authorization;
- canonical remote persistence;
- event ingestion;
- optimistic concurrency;
- teacher analytics aggregation/API/UI;
- server audit trail.

Создать версионированный контракт `practice-sync-v1` и fixture tests в обоих репозиториях.

## 23. Backend module

В `tutor-assistant-web` добавить:

```text
src/tutor_assistant_web/modules/practice/
├── __init__.py
├── module.py
├── models.py
├── schemas.py
├── repository.py
├── application.py
├── routes.py
└── analytics.py
```

Плюс Alembic migration и tests.

## 24. Data model v1

### 24.1. `practice_profiles`

Одна canonical snapshot на student:

```text
id
organization_id
student_id
schema_version
revision
state_jsonb
created_at
updated_at
```

Unique constraint:

```text
(organization_id, student_id)
```

`revision` увеличивается при каждом accepted mutation.

### 24.2. `practice_events`

Immutable/queryable event log:

```text
id
event_id              unique idempotency key
organization_id
student_id
session_id
exercise_id
competency_id
generator_key
generator_version
difficulty
attempt_count
hints_used
outcome
rating
duration_ms
occurred_at
received_at
client_instance_id
payload_version
```

Indexes минимум:

```text
(student_id, occurred_at desc)
(student_id, competency_id, occurred_at desc)
(student_id, outcome, occurred_at desc)
(event_id unique)
```

### 24.3. Почему нужны snapshot + events

Snapshot обеспечивает быстрый bootstrap daily practice. Event log обеспечивает idempotent sync, teacher analytics, аудит и будущую миграцию scheduler/retention model.

## 25. PracticeState v2 для sync

Добавить additive fields:

```js
{
  schemaVersion: 2,
  revision: 17,
  clientInstanceId: 'uuid',
  competencies: {...},
  sessions: {...},
  events: [
    {
      eventVersion: 2,
      eventId: 'uuid-or-stable-id',
      ...
    }
  ]
}
```

Migration `v1 → v2`:

- сохраняет competencies/sessions;
- существующим локальным events присваивает deterministic migration IDs;
- повторная миграция идемпотентна;
- storage key можно оставить прежним при корректной schema migration либо перейти на `*-practice-state-v2` через explicit migration; предпочтительно сохранить key и мигрировать содержимое.

## 26. API contract v1

Предпочтительные endpoints:

```text
GET  /api/v1/practice/me/bootstrap
POST /api/v1/practice/me/events:batch
PUT  /api/v1/practice/me/state
GET  /api/v1/practice/me/state
```

Teacher endpoints добавляются Track E.

### 26.1. Bootstrap

Response:

```json
{
  "contractVersion": 1,
  "studentId": "...",
  "revision": 17,
  "state": {...},
  "serverTime": "..."
}
```

### 26.2. Event batch

- принимает до bounded N events;
- `eventId` обеспечивает idempotence;
- повторная доставка одинакового batch безопасна;
- неизвестный student/tenant отклоняется server-side;
- payload validation запрещает произвольные fields вне версии контракта.

### 26.3. Optimistic snapshot update

Client отправляет `baseRevision`. Несовпадение возвращает `409 Conflict` и canonical latest snapshot.

## 27. Client architecture: local-first sync

Синхронный API текущего `PracticeEngine` сохраняется. Async network logic выносится рядом:

```text
shared/practice/practice-sync.js
shared/practice/practice-sync-merge.js
shared/practice/practice-sync-client.js
```

Flow:

1. кабинет мгновенно загружает local state;
2. sync coordinator запрашивает remote bootstrap;
3. remote/local state reconciliation выполняется pure function;
4. engine получает reconciled snapshot/state через controlled rehydrate path;
5. новые completed events складываются в local outbox;
6. outbox отправляется batch-ами с retry/backoff;
7. accepted revision сохраняется локально;
8. offline session продолжает работать.

Никакой network request не выполняется внутри generators/scheduler.

## 28. Conflict policy

Merge должен быть детерминированным и покрытым property tests.

### 28.1. Events

Union по `eventId`.

### 28.2. Competency schedule

Canonical server state имеет приоритет после успешного event replay. Если реализуется snapshot merge до server replay, более свежий `lastAttemptAt` побеждает только при совместимой event ancestry.

### 28.3. Sessions

- `completed` имеет приоритет над `active` той же даты;
- одинаковый `exerciseIds` допускает merge progress;
- разные exercise lists для одной даты считаются conflict, canonical server session сохраняется, локальный вариант остаётся diagnostic record до ack;
- ни одна completed attempt не удаляется из event log.

### 28.4. Clock

Ordering опирается на server revision/event receipt плюс `occurredAt` как учебный metadata. Клиентское время не является единственным источником истины.

## 29. Authentication and hosting decision

Секреты нельзя встраивать в публичный `students-26-27`.

Предпочтительный production topology: student dashboard доступен через authenticated `tutor-assistant-web` portal/same-origin route либо через контролируемый portal handoff с short-lived scoped credential.

Для первого production rollout рекомендуется same-origin путь, потому что в `tutor-assistant-web` уже существует student login/session model. Это упрощает HttpOnly session, CSRF/CORS policy и tenant isolation.

Если GitHub Pages остаётся отдельным origin на переходном этапе, требуется отдельный security review для token handoff. Long-lived bearer token в repository source запрещён.

## 30. LocalStorage migration rollout

Порядок для каждого student:

1. backend profile отсутствует;
2. client обнаруживает local PracticeState;
3. authenticated first sync создаёт remote profile из local snapshot + events;
4. server возвращает revision;
5. client помечает migration complete;
6. далее local storage используется как cache/outbox;
7. teacher analytics включается только после успешной server binding.

Rollback: feature flag `serverSync:false` возвращает local-only режим без потери локальной истории.

## 31. Reliability и observability Track D

Metrics/logging:

- sync success/failure count;
- conflict rate;
- outbox size;
- bootstrap latency;
- event ingestion duplicates;
- schema validation failures;
- last successful sync per student;
- profiles with stale sync > policy threshold.

Server audit должен фиксировать administrative access/export, при этом обычные practice events остаются в domain event table.

## 32. Acceptance criteria Track D

- один student открывает кабинет на двух устройствах и видит одну canonical history;
- offline completion позже синхронизируется без потери events;
- duplicate batch не увеличивает attempts дважды;
- 409 conflict восстанавливается автоматически или показывает безопасный retry state;
- tenant isolation тестируется server-side;
- local-only fallback сохраняется;
- corrupted remote payload не ломает student dashboard;
- migration v1 → v2 сохраняет интервалы и history;
- backend backup/restore включает practice tables.

---

# TRACK E — retention + teacher analytics

## 33. Цель Track E

Сделать накопленные practice events полезными для подготовки преподавателя к следующему занятию и для оценки устойчивости навыков во времени.

Analytics использует server event log после Track D. Локальные diagnostics остаются вспомогательными.

## 34. Терминология

Ввести два отдельных показателя:

### `masteryLevel`

Педагогическая оценка 0–4 из competence map.

### `retentionIndex`

Операционный индекс устойчивости retrieval practice 0–100. Он не называется вероятностью воспоминания и не подменяет mastery.

Индекс используется для сортировки рисков и trend analytics.

## 35. Retention Index v1

Первую версию делать прозрачной и детерминированной. Inputs per competency:

- последние N practice events;
- correctness;
- attempts;
- hints;
- rating;
- duration relative to expected time, если generator предоставляет baseline;
- current interval step/days;
- lapses и repeated lapse;
- overdue status.

Предлагаемая decomposition:

```text
retrievalSuccess   0..1
independence       0..1
spacingStrength    0..1
lapsePenalty       0..1
```

Стартовая формула должна жить в отдельном pure module и иметь version:

```text
retentionIndexVersion = 1
```

Пример весов для пилота:

```text
45% retrieval success
25% independence from hints/retries
20% spacing strength
10% lapse/overdue adjustment
```

Конкретные коэффициенты утверждаются только вместе с unit tests и real-data review. Изменение весов требует version bump, чтобы historical charts оставались объяснимыми.

## 36. Retention categories

Teacher UI показывает также категорию, чтобы число 0–100 не воспринималось как абсолютная истина:

```text
stable      — устойчиво
watch       — стоит проверить
fragile     — высокий риск забывания
rebuild     — повторные провалы
insufficient-data — мало наблюдений
```

Минимум 2–3 retrieval events рекомендуется до показа числового индекса; до этого выводится `insufficient-data`.

## 37. Analytics aggregates

На ученика:

- due today;
- overdue count;
- overdue days distribution;
- repeated lapses;
- fragile competencies;
- hint dependence;
- first-attempt accuracy;
- completion rate daily sessions;
- median/percentile duration;
- practice consistency по календарным дням;
- generator coverage gaps;
- last successful sync;
- retention trend 7/30 practice events или calendar window.

На competency:

- mastery 0–4;
- retention category/index;
- current due date;
- current interval;
- attempts/correct/lapses/streak;
- last N outcomes;
- hints/retries trend;
- average duration;
- source lesson/date;
- current generator/bank;
- recommended teacher action.

## 38. Teacher action rules v1

Rules должны быть explainable:

```text
repeatedLapse >= 2
→ «Разобрать навык на ближайшем занятии»

overdueDays >= 7
→ «Вернуть в обязательный короткий блок»

masteryLevel >= 3 + retention fragile
→ «Проверить сохранность: уровень освоения высокий, retrieval просел»

masteryLevel <= 2 + retention stable
→ «Есть положительная динамика, рассмотреть teacher reassessment»

high hint dependence
→ «Проверить самостоятельность решения»
```

Rules формируют recommendation, heatmap level автоматически не изменяется.

## 39. Teacher UI в `tutor-assistant-web`

Добавить student page section:

```text
/students/{student_id}/practice
```

Блоки:

1. **Сегодня** — due/overdue/backlog;
2. **Требуют внимания** — repeated lapse/fragile;
3. **Устойчивые навыки** — контрольные long-interval skills;
4. **Последние сессии**;
5. **Retention × Mastery matrix**;
6. **Generator coverage**;
7. **Sync health**.

## 40. Pre-lesson brief

Отдельный aggregate endpoint/service:

```text
build_pre_lesson_practice_brief(student_id)
```

Результат содержит максимум педагогически полезной информации без длинного event log:

```text
3 skills requiring attention
2 overdue
1 repeated lapse
1 mastery/retention mismatch
last practice session summary
recommended warm-up competencies
```

Позднее этот brief может использоваться desktop Tutor Assistant или lesson generation pipeline.

## 41. Privacy / access control analytics

- student видит только собственные practice data;
- parent — только связанных students согласно существующей identity model;
- tutor/admin — students своей organization;
- raw answer strings по возможности не сохраняются server-side, достаточно normalized event metadata;
- public Git repository не содержит personal practice history;
- export/delete policy добавляется вместе с backend module.

## 42. Acceptance criteria Track E

- teacher page строится из canonical server data;
- retentionIndex versioned и deterministic;
- mastery/retention отображаются как разные оси;
- рекомендация объясняет, какие события её вызвали;
- insufficient-data корректно обрабатывается;
- analytics не требует чтения raw student input;
- pre-lesson brief покрыт snapshot tests;
- изменение retention formula не переписывает historical event log.

---

## 43. Общая последовательность реализации

Порядок выбран по зависимостям и blast radius.

### Milestone 1 — Lesson automation foundation

1. future-date guard + tests;
2. Stage 04 JSON schema;
3. Stage 04 validator/patch builder;
4. executable post-lesson entrypoint;
5. Xenia 31.08 regression fixture.

**Gate:** новый урок проходит end-to-end metadata update idempotently.

### Milestone 2 — Activation migration

1. `activation` policy contract;
2. backward compatibility aliases;
3. Xenia/Nastya pilot migration;
4. Nikol historical outcome backfill;
5. остальные кабинеты;
6. deprecation warning для new `active:true` mappings.

**Gate:** future lessons safe, новые skills активируются по фактической дате.

### Milestone 3 — Coverage quality gate

1. coverage audit utility;
2. dispositions/waivers contract;
3. historical baseline;
4. GitHub Actions job;
5. strict latest-lesson rule;
6. ratchet to strict per student.

**Gate:** CI исключает silent practice coverage drift.

### Milestone 4 — Practice sync contract/backend

Работа затрагивает два репозитория.

`students-26-27`:

- PracticeState v2;
- event IDs;
- sync client/coordinator;
- merge/outbox tests;
- feature flag.

`tutor-assistant-web`:

- practice module;
- DB migration;
- API contract;
- authz;
- event idempotence;
- optimistic concurrency;
- backup/restore coverage.

**Gate:** multi-device test и offline replay проходят.

### Milestone 5 — Retention & teacher analytics

1. analytics aggregation layer;
2. retentionIndex v1;
3. teacher student-practice page;
4. pre-lesson brief;
5. mastery/retention mismatch rules;
6. trend/coverage/sync health.

**Gate:** преподаватель перед занятием получает короткий объяснимый список skills requiring attention.

---

## 44. Предлагаемая серия PR

Чтобы review оставался локальным и понятным:

1. `practice: guard lesson activation by lesson date`
2. `pipeline: define spaced-practice stage result schema`
3. `pipeline: add deterministic stage-04 validator and patch builder`
4. `pipeline: require post-lesson practice stage`
5. `practice: introduce explicit activation policy`
6. `students: migrate lesson-based activation in pilot dashboards`
7. `students: complete activation migration across dashboards`
8. `practice: add lesson coverage audit`
9. `ci: enforce new-lesson practice coverage`
10. `practice: add state-v2 event identity and sync contracts`
11. `practice: add local-first sync coordinator`
12. cross-repo `tutor-assistant-web: add practice persistence API`
13. cross-repo `practice: enable authenticated server sync pilot`
14. cross-repo `practice: roll out sync to students`
15. `tutor-assistant-web: add retention aggregates`
16. `tutor-assistant-web: add teacher practice analytics`
17. `practice: add pre-lesson brief integration`

Каждый PR должен сохранять green current dashboard matrix.

---

## 45. Test strategy

### 45.1. Stage 04

- valid exact mapping;
- unknown competency;
- unknown generator;
- generator competency mismatch;
- ambiguous mapping;
- curated/manual/none dispositions;
- repeated run zero diff;
- lesson exists, registry entry missing;
- registry entry exists, metadata partial;
- state/history files untouched.

### 45.2. Activation

- past/today/future boundary;
- timezone-independent calendar date;
- migration preserving interval;
- manual override;
- existing active state with new lesson policy;
- future planned lesson.

### 45.3. Coverage

- strict current lesson;
- historical baseline ratchet;
- explicit waiver;
- curated coverage;
- intentional no-practice;
- unknown ID hard failure;
- report deterministic ordering.

### 45.4. Sync

- v1→v2 migration;
- eventId idempotence;
- duplicate batch;
- offline outbox;
- device A/device B bootstrap;
- 409 reconciliation;
- same-day session conflict;
- server unavailable;
- auth expired;
- tenant isolation;
- corrupted payload;
- retry/backoff bounded;
- local session remains usable.

### 45.5. Analytics

- empty history;
- insufficient data;
- stable skill;
- repeated lapse;
- hint dependence;
- mastery/retention mismatch;
- versioned retention calculation;
- aggregate timezone boundaries;
- teacher authz;
- pre-lesson brief deterministic ranking.

---

## 46. CI architecture after roadmap

`students-26-27` minimum jobs:

```text
student dashboard regression
shared practice engine
practice config validation
lesson practice coverage audit
pipeline Stage 04 contract tests
MathML contract tests
index inventory
```

`tutor-assistant-web` minimum additions:

```text
practice API unit/integration tests
Alembic migration test
practice authz tests
idempotency/concurrency tests
analytics tests
cross-repo contract fixtures
```

Cross-repo contract version mismatch должен обнаруживаться fixture/schema tests до production deployment.

---

## 47. Rollout flags

Student config/shared config должен позволять независимое включение:

```js
features: {
  remediation: true,
  competencyDialogStatus: true,
  lessonAutoActivation: true,
  serverSync: false,
  retentionStudentView: false
}
```

Backend/teacher analytics feature flags:

```text
PRACTICE_SYNC_ENABLED
PRACTICE_ANALYTICS_ENABLED
PRACTICE_RETENTION_INDEX_VERSION
```

Это обеспечивает rollback одного слоя без отключения daily Practice Engine.

---

## 48. Risks and mitigations

### Риск: Stage 04 ошибочно связывает outcome с похожим skill

Меры:

- auto-apply только `confidence=exact`;
- существующие IDs/registry как whitelist;
- ambiguous status;
- evidence в stage result;
- CI structural validation.

### Риск: planned future lesson активирует задания заранее

Меры:

- calendar-date guard в shared activation function;
- dedicated future-date tests;
- config policy `activation:'lesson'`.

### Риск: historical lesson data неполно

Меры:

- baseline + ratchet;
- strict policy сначала для новых уроков;
- student-by-student backfill;
- explicit manual/none dispositions.

### Риск: две версии состояния на разных устройствах

Меры:

- event IDs;
- canonical server revision;
- local outbox;
- deterministic conflict policy;
- immutable event ingestion.

### Риск: сервер становится single point of failure

Меры:

- local-first session;
- cached state;
- retry/backoff;
- feature-flag rollback;
- backend backup/restore.

### Риск: retentionIndex воспринимается как абсолютная педагогическая оценка

Меры:

- отдельный термин `retentionIndex`;
- category + explanation;
- `insufficient-data`;
- mastery остаётся отдельной teacher-owned величиной;
- versioned formula.

### Риск: cross-repo contract drift

Меры:

- versioned contract;
- shared JSON fixtures/schema;
- compatibility tests в обоих CI;
- API versioning.

---

## 49. Definition of Done всего post-MVP roadmap

### Lesson lifecycle

- [ ] каждый новый урок проходит mandatory Stage 04;
- [ ] exact mappings применяются idempotently;
- [ ] gaps классифицируются machine-readably;
- [ ] future lesson guard покрыт tests;
- [ ] new mappings используют lesson activation;
- [ ] семь основных кабинетов мигрированы без потери history.

### Coverage

- [ ] CI показывает coverage per student;
- [ ] новый practice-eligible outcome не может остаться unexplained;
- [ ] historical gaps имеют baseline/waiver;
- [ ] generator/curated/manual/none различаются явно.

### Sync

- [ ] PracticeState v2 мигрирует v1 без потерь;
- [ ] server profile и immutable events реализованы;
- [ ] duplicate delivery idempotent;
- [ ] optimistic concurrency работает;
- [ ] offline outbox работает;
- [ ] multi-device сценарий протестирован;
- [ ] local fallback сохраняется;
- [ ] security/tenant isolation tests green.

### Analytics

- [ ] retentionIndex v1 versioned;
- [ ] teacher analytics page доступна по student;
- [ ] mastery и retention отображаются раздельно;
- [ ] repeated lapses/overdue/hint dependence видны;
- [ ] pre-lesson brief генерируется автоматически;
- [ ] recommendations объяснимы по underlying events.

### Operations

- [ ] оба репозитория имеют совместимые contract tests;
- [ ] backup/restore включает practice persistence;
- [ ] observability показывает sync health;
- [ ] feature flags позволяют безопасный rollback;
- [ ] документация отражает фактический production flow.

---

## 50. Что остаётся за пределами этого roadmap

После выполнения пяти tracks отдельно рассматриваются:

- FSRS или другая calibrated memory model;
- push/email reminders;
- gamification;
- автоматическая symbolic проверка сложных доказательств;
- runtime LLM exercise generation;
- автоматическое изменение mastery level по practice events;
- глобальная оптимизация scheduler parameters по cohort data.

Эти направления не требуются для того, чтобы система уже сейчас масштабировалась вместе с растущим банком уроков.

---

## 51. Следующий инженерный шаг

Начать с одного небольшого correctness PR:

```text
future-date guard
→ unit tests past/today/future
→ activation policy contract tests
→ full shared Practice Engine suite
→ full student dashboard matrix
```

После зелёного gate переходить к Stage 04 schema/runner. Так сначала устраняется известная runtime-ошибка, затем строится автоматизация поверх исправленного activation contract.
