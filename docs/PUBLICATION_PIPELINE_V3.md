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
| PUB-CI-02 | Impact manifest и динамические матрицы | 01A | Режим одного кабинета для канонических публикаций, полный прогон для общих изменений |
| PUB-CI-03 | Universal date-aware publication QA, единый browser harness | 02 | PILOT VERIFIED — #958, #969, #970; исторические проверки сохранены |
| PUB-CI-04 | Единый агрегированный gate, release orchestration, auto-merge | 02,03 | IN PROGRESS — #959, #960, #963–#965 merged; сквозной пилот #970, обязательный статус впереди |
| PUB-CI-05 | Deployment verification, atomic activation + rollback | 04 | TODO |
| PUB-CI-06 | Prompt integration, rollout, handover | 04,05 | TODO |

### PUB-CI-01A — первый безопасный срез

1. Сохранить название текущего merge gate и полный набор heavy jobs. Вынести оценку результатов в unit-testable helper. Scope должен завершиться успешно и выдать валидное heavy/migration_recovery. Для heavy каждый ожидаемый job обязан быть success; light — только success/skipped; failure, cancelled, missing, неизвестный результат всегда fail. Проверить несовместимый migration=true, heavy=false.
2. Учитывать pipeline/fs/**, тестировать классификацию, включить push path filters. Новые gate scripts также классифицировать как CI changes.
3. MathML: оставить static CSS gate и все browser assertions обязательными. Только передача вспомогательных JSON (тесты пишут результаты в лог и локальный файл) получает step-level continue-on-e…1769 tokens truncated…вный прогон (2026-12-08) использовал 12 реальных base/head из #953, #952, #950, #949, #947, #946, #945, #944, #943, #942, #939 и #938. Сверены фактические workflow runs на каждом HEAD. Три PR потребовали полного scope, девять дали scope кабинетов. Разница с Dashboard зафиксирована у #945 и #938: только материалы, legacy Dashboard light (48040434253, 48040086710), новый manifest сохраняет dashboard, Heatmap и проверки урока. Replay проверяет разбор diff и предложения групп. Эквивалентность динамических browser matrices требует отдельного прогона и сравнения покрытия до включения. Тесты дополнительно покрывают Git merge-base, push before, rename/copy/delete, устаревшие кабинеты и некорректный SHA.

#### Сверка матриц по фактическим запускам 09.12.2026

Повторили классификацию на 19 парах base/head и сверили 54 фактических запуска Dashboard, Heatmap и MathML с их заданиями. В выборке были 12 PR с областью изменённых кабинетов и 7 PR с полным набором проверок. Смоделировали сокращение существующих списков до изменённых кабинетов, включая обе стороны переноса между кабинетами.

| Группа | Наблюдение |
|---|---|
| Dashboard | В девяти PR с областью кабинетов запустилась полная матрица из 14 заданий. Отбор по затронутым кабинетам убрал бы 12–14 заданий на PR, всего 119. В трёх случаях текущий Dashboard работал в light-режиме: #938, #945, #967. |
| Heatmap | Все 12 PR с областью кабинетов запустили четыре шарда. Модель отбора оставила бы один или два кабинета из 23 и пропустила бы 263 проверки кабинетов по выборке. Логи #966 и #970 отдельно подтвердили успешную проверку всех 23 кабинетов. |
| MathML | Во всех 19 PR прошли шесть браузерных шардов. Действующий исполнитель уже выбирает страницы по diff, а для общих CSS/JS и инструментов берёт полный инвентарь. Эквивалентность иному списку страниц пока не проверялась. |

Контрольные случаи: #942 меняет два кабинета при переносе урока. У #962 область ограничена кабинетом Филиппа, но его Dashboard run 48123103377 зафиксировал сбой готовности Chromium в задании `dashboard / nikol_sarkisyants` (job 147680194531); модель сужения удалила бы это задание. У #970 общий fallback вызвали reviewed intent и браузерный сценарий вне дерева ученика. Для следующего эксперимента требуется отдельный способ сохранять глобальные регрессии кабинетов и проверку материалов. Действующие матрицы продолжают использовать текущие правила.

Проверенные PR: #938 (`a85fde54` → `35a2afdc`), #939 (`f5081d20` → `1c6da17f`), #942 (`c68640ca` → `02170773`), #943 (`30f2fa15` → `2e8b97e2`), #944 (`72856040` → `09a62b51`), #945 (`d769df62` → `b47f252a`), #946 (`d769df62` → `169a822e`), #947 (`d769df62` → `db17b4db`), #949 (`59462b77` → `e657c38d`), #950 (`8f455a3b` → `40cf07da`), #952 (`a53af511` → `120b6df3`), #953 (`a53af511` → `49c5f9e4`), #958 (`57ea7404` → `731f29f3`), #962 (`60acb63c` → `55c649a9`), #965 (`4971adca` → `4f396698`), #966 (`3d1b3152` → `33af5336`), #967 (`b83cdc3a` → `e7fd99fc`), #969 (`b83cdc3a` → `c58e1645`), #970 (`a7554674` → `040b9851`).

#### Общие проверки и план шардов MathML

| Проверка | Как сохраняем покрытие |
|---|---|
| Dashboard, контракты кабинетов и Practice | Текущие light/heavy-правила и полный состав заданий на heavy. Тесты общих контрактов, файловых транзакций, learning coverage и миграции по её условиям сохраняются. |
| Heatmap | При срабатывании workflow проверяются все 23 кабинета и итоговый parity gate. |
| MathML | Статический CSS-аудит просматривает весь инвентарь. Каждый выбранный HTML сохраняет проверки на двух ширинах и двух темах. Chromium и положительный и отрицательный контроль выполняет как минимум один шард. |
| Браузерный QA уроков | Reviewed intent определяет точный кабинет и дату нового кандидата. Исторические и специализированные проверки применяются по действующим правилам. |

Из журналов 120 успешных браузерных заданий на 20 PR получены размеры шардов и число фактических проверок страниц. Каждый открытый HTML проверили в четырёх сочетаниях ширины и темы. Модель предлагает прежние номера всех непустых шардов. При нуле страниц предлагает шард 0 для двух контрольных проверок Chromium. Во всей выборке сохраняются 771 запуск страницы и 3 084 проверки. У десяти PR модель убирает в сумме 42 из 120 заданий (35%); шесть PR без страниц сохраняют по одному контрольному запуску. Это расчёт числа заданий, экономию времени предстоит измерить.

| PR | MathML run | Число страниц в шардах 0–5 | Предлагаемые шарды |
|---|---:|---|---|
| #939 | 47829744666 | 1, 1, 0, 0, 0, 0 | 0, 1 |
| #945 | 48040434241 | 0, 0, 0, 0, 0, 0 | 0 |
| #946 | 48061931062 | 1, 1, 0, 0, 0, 0 | 0, 1 |
| #952 | 48095857504 | 1, 1, 1, 1, 1, 0 | 0, 1, 2, 3, 4 |
| #953 | 48096796997 | 73, 73, 73, 73, 73, 73 | 0, 1, 2, 3, 4, 5 |
| #962 | 48123102830 | 1, 1, 1, 0, 0, 0 | 0, 1, 2 |
| #966 | 48249783709 | 9, 8, 8, 8, 8, 8 | 0, 1, 2, 3, 4, 5 |
| #970 | 48299583988 | 1, 1, 1, 1, 1, 1 | 0, 1, 2, 3, 4, 5 |
| #972 | 48309385839 | 0, 0, 0, 0, 0, 0 | 0 |

Статический MathML job теперь использует ту же функцию отбора страниц, что и браузерный исполнитель, и пишет теневой `browserPlan` в лог и инвентарь. Он показывает объём полного прогона и предлагаемую матрицу. Все шесть браузерных шардов продолжают запускаться.

Workflow `MathML shard benchmark` выполняет обе матрицы в одном запуске на одинаковых версиях Node, Playwright и Ubuntu. Входы закреплены по base/HEAD: #974 даёт изменение журнала без HTML, #946 — две HTML-страницы. Проверяется хеш списка страниц каждого шарда и фактическое число браузерных проверок. По каждой матрице отчёт показывает сумму времени раннеров от первого шага до браузерного результата и окно от старта первого до окончания последнего шарда; общая подготовка и доставка артефактов в эти показатели не входят. Сравнение запускается при изменении собственных файлов или вручную, а действующий workflow MathML выполняет прежнюю матрицу.

Замер в [PR №975](https://github.com/ArtemLevin/students-26-27/pull/975) подтвердил выбранные страницы по хешам и числу проверок. Во всех сокращённых запусках сохранились контрольные примеры Chromium. [Итоговый отчёт](https://github.com/ArtemLevin/students-26-27/actions/runs/48320169731/job/148362926151).

| Снимок | Задания, полная → сокращённая | Проверки страниц | Сумма времени раннеров, с | Окно параллельного запуска, с |
|---|---:|---:|---:|---:|
| Документация #974 | 6 → 1 | 0 → 0 | 534,3 → 110,9 | 139,8 → 110,9 |
| Урок #946 | 6 → 2 | 8 → 8 | 583,6 → 188,8 | 131,5 → 130,1 |

Общий планировщик этого экспериментального запуска занял около 63 секунд по журналу. Экономия времени раннеров на этой паре составила около 73%. На пользовательском ожидании результат заметно отразился только в случае документации. Перед изменением штатного CI нужно измерить время, добавляемое зависимостью от планировщика, и повторить сравнение на более широкой выборке. Матрица действующего workflow пока содержит шесть шардов.

В расширенном протоколе сравниваются пять снимков: документация #974, вложения #945, исправление двух страниц #946, пять страниц #952 и перенос между кабинетами #942. Полная матрица стартует независимо. Сокращённая получает список шардов от планировщика своего случая. Отчёт измеряет время обеих матриц от общего начала случая до последнего браузерного результата. Для сокращённой матрицы этот интервал включает ожидание планировщика, публикацию его артефакта и очередь. Хеши страниц и число проверок по-прежнему сравниваются автоматически.

Расширенный прогон [№977](https://github.com/ArtemLevin/students-26-27/pull/977) выполнил 55 заданий. Обе матрицы получили одинаковые хеши шардов и выполнили 136 проверок на 34 страницах. Во всех пяти случаях штатная матрица стартовала до окончания планирования. [Запуск бенчмарка](https://github.com/ArtemLevin/students-26-27/actions/runs/48356487685).

| Снимок | Проверки страниц | Планировщик, с | Сумма времени раннеров с планом, полная → сокращённая, с | Время до браузерного результата, полная → сокращённая, с |
|---|---:|---:|---:|---:|
| Документация #974 | 0 | 76,8 | 558,5 → 157,5 | 142,0 → 168,9 |
| Вложения #945 | 0 | 55,6 | 507,6 → 151,8 | 144,5 → 231,8 |
| Две страницы #946 | 8 | 54,2 | 521,2 → 163,2 | 107,5 → 122,0 |
| Пять страниц #952 | 20 | 49,2 | 639,5 → 564,3 | 118,5 → 164,3 |
| Два кабинета #942 | 108 | 58,2 | 520,4 → 642,2 | 121,5 → 192,3 |

По пяти случаям суммарное время раннеров с учётом планировщиков снизилось с 2747,2 до 1679,1 секунды (38,9%). Время до результата выросло во всех случаях, на 14,5–87,3 секунды. В случае переноса между кабинетами требовались все шесть шардов, и сокращённая схема израсходовала больше времени раннеров. Штатный merge gate продолжает запускать полную матрицу сразу. Следующая проверка — дешёвое определение пустой области по Git diff до полноценной инвентаризации, с безопасным полным прогоном при любой неоднозначности.

Быстрый режим `diff` в отдельном эксперименте получает Git-деревья двух закреплённых ревизий с `--filter=blob:none` и читает имена изменённых путей без checkout материалов ученика. Один контрольный шард предлагается только для пустого diff, Markdown-документации и известных папок вложений. При затронутом HTML, CSS/JS кабинета, общем коде, неизвестном пути или недоступном diff запускаются все шесть шардов. Переименование раскрывается в старый и новый пути. Сравнение отклоняет ошибочное предложение одного шарда, если полная матрица нашла страницы. Вручную можно повторить прежний замер в режиме `inventory`.

Замер Git diff в [PR №979](https://github.com/ArtemLevin/students-26-27/pull/979) прошёл все 32 экспериментальных задания. [Запуск бенчмарка](https://github.com/ArtemLevin/students-26-27/actions/runs/48364263489).

| Снимок | Шарды, полная → экспериментальная | Проверки страниц | Планировщик, с | Время раннеров с планом, с | Время до браузерного результата, с |
|---|---:|---:|---:|---:|---:|
| Документация #974 | 6 → 1 | 0 | 3,2 | 584,4 → 89,3 | 139,4 → 128,8 |
| Вложения #945 | 6 → 1 | 0 | 4,7 | 569,1 → 94,1 | 124,1 → 153,9 |
| Изменённый HTML #946 | 6 → 6 | 8 | 11,7 | 642,8 → 521,2 | 133,0 → 131,0 |

Для двух случаев без страниц расход времени раннеров с учётом плана упал на 84%. Документация получила результат на 10,6 секунды раньше, вложения — на 29,8 секунды позже. В случае с HTML сохранились два файла, восемь проверок и все шесть шардов. Штатный merge gate продолжает запускать полную матрицу сразу. Следующий эксперимент — проверить точный checkout внутри уже запущенных заданий и при подтверждённом отсутствии страниц пропускать установку Chromium в шардах 1–5, сохраняя контрольный запуск в шарде 0.

Граница применимости подтверждена по [историческому CI №938](https://github.com/ArtemLevin/students-26-27/actions/runs/48040086575/job/147386826999). При одной базе `a85fde54` исходный HEAD `35a2afdc` даёт один путь и предлагает контрольный шард. Фактически браузер проверял временный merge-коммит `e515ae24`: относительно той же базы он даёт 65 путей и требует всю матрицу. В штатном запуске было 117 страниц. Планировщик и исполнитель должны использовать ровно те же base и SHA checkout. На фактически проверенных парах #945, #967 и #974 Git diff подтвердил контрольный режим.

Отдельный workflow `MathML inline shard benchmark` одновременно запускает полную и экспериментальную матрицы, по шесть заданий для трёх уже проверенных снимков. Обе стороны подготавливают один и тот же checkout. Экспериментальный шард сверяет HEAD с закреплённой ревизией и при доказанном отсутствии страниц пропускает установку Chromium и его запуск, если номер шарда отличен от нуля. Шард 0 выполняет браузерные контрольные примеры. При возможном влиянии на страницы или недостатке сведений все шарды выполняют прежние браузерные шаги. Итоговый отчёт проверяет base, HEAD, хеши назначенных страниц и число проверок каждого шарда. Время учтено от первого шага задания до результата; загрузка артефакта и удаление checkout идут отдельно. Полная матрица штатного workflow продолжает работать по прежней схеме.

Замер в [PR №981](https://github.com/ArtemLevin/students-26-27/pull/981) прошёл 36 шардов и итоговое сравнение. Для каждого снимка обе матрицы содержали по шесть заданий. [Отчёт сравнения](https://github.com/ArtemLevin/students-26-27/actions/runs/48482580721/job/148935463284).

| Снимок | Установки и запуски Chromium, полная → экспериментальная | Страницы / проверки в каждой матрице | Сумма времени раннеров, с | Время до результата матрицы, с |
|---|---:|---:|---:|---:|
| Документация #974 | 6 → 1 | 0 / 0 | 566,7 → 326,8 | 262,4 → 208,4 |
| Вложения #945 | 6 → 1 | 0 / 0 | 407,3 → 278,6 | 180,6 → 182,2 |
| Изменённый HTML #946 | 6 → 6 | 2 / 8 | 491,3 → 401,1 | 243,7 → 189,4 |

В двух случаях без страниц израсходовано 605,4 секунды времени раннеров вместо 974,0 секунды (−37,8%). Документация завершилась на 54,0 секунды раньше, вложения — на 1,5 секунды позже. Для HTML обе матрицы установили и запустили Chromium во всех шардах. Разница во времени HTML-прогона показывает разброс измерения при одинаковой браузерной работе. Время до результата считается от первого старта в обеих матрицах до последнего отчёта каждой матрицы и зависит от очереди заданий. Эти три снимка подтверждают сохранение покрытия и экономию времени раннеров при пустой области. Стабильное сокращение ожидания потребует повторных замеров. Штатный merge gate продолжает выполнять полную матрицу.

#### Три последовательных повтора

В [черновике №983](https://github.com/ArtemLevin/students-26-27/pull/983) трижды прогнали те же закреплённые снимки и тот же код сравнения. Каждый повтор начинался после сравнения предыдущего. Внутри повтора обе матрицы запускались без зависимости от планировщика. Первоначальный замер №981 остался отдельной контрольной точкой. Серия прошла 111 заданий из 111. [Повтор 1](https://github.com/ArtemLevin/students-26-27/actions/runs/48496148322/job/148980538227) · [Повтор 2](https://github.com/ArtemLevin/students-26-27/actions/runs/48496148322/job/148982183118) · [Повтор 3](https://github.com/ArtemLevin/students-26-27/actions/runs/48496148322/job/148983818461).

| Снимок | Запуски Chromium в каждом повторе, полная → экспериментальная | Медиана суммарного времени раннеров, полная → экспериментальная, с | Медиана парной разницы времени до результата, с | Диапазон парных разниц, с |
|---|---:|---:|---:|---:|
| Документация #974 | 6 → 1 | 480,2 → 354,9 | −24,5 | −70,4 … −6,2 |
| Вложения #945 | 6 → 1 | 490,8 → 333,9 | +4,8 | −49,0 … +32,0 |
| Изменённый HTML #946 | 6 → 6 | 475,0 → 464,9 | +3,0 | −11,9 … +38,1 |

Парная разница считается внутри каждого повтора как время экспериментальной матрицы минус время полной от общего старта до последнего отчёта. Отрицательное значение означает более ранний результат. Для документации и вложений вместе медианная экономия времени раннеров составила 36,1% при диапазоне 24,0–36,9%. На обоих снимках всегда исполнялся контрольный шард 0. На HTML в каждой матрице совпали хеши назначенных страниц и сохранились восемь проверок на двух страницах.

Документация получила результат быстрее во всех трёх повторах. По вложениям один повтор дал выигрыш, два — задержку. На HTML, где браузерная работа совпадала, разница тоже меняла знак. Серия подтверждает экономию времени раннеров при пустой области. Для решения о включении в штатный CI остаётся проверить эффект на ожидание на живой выборке PR. Штатный MathML-прогон использует шесть браузерных шардов.

#### Парный замер на открытом PR

`MathML live PR shadow` запускается вручную из Actions по номеру открытого PR в `main`. Он пригоден и для вызова из отдельного экспериментального workflow. Сначала фиксируются SHA текущего `main`, головы PR и временного merge-коммита. Если GitHub ещё не опубликовал merge-коммит для этих родителей, выборка останавливается. Оба плеча скачивают закреплённый merge SHA и проверяют его родителей. При обновлении PR отчёт продолжает описывать конкретный закреплённый снимок.

Две матрицы из шести шардов стартуют после общего разрешения ревизии. Этот шаг находится за пределами парного замера. В экспериментальном плече решение об установке Chromium принимает сам шард. Шард 0 всегда запускает контрольные проверки. Если diff затрагивает страницы или его область неоднозначна, Chromium выполняется во всех шардах. Сравнение принимает отчёт только при совпадении идентичности PR, назначенных страниц и числа проверок. Время считается от первого шага самой ранней задачи до последнего отчёта каждого плеча.

Обычные PR по-прежнему проверяет штатный MathML workflow. Отчёт отдельного замера хранит PR, три SHA, число браузерных запусков и интервалы. Результат пилота относится к конкретному отсчёту и очереди; повтор на нескольких новых PR нужен для вывода о задержке.

Первый замер на открытом [PR №967 с материалами](https://github.com/ArtemLevin/students-26-27/pull/967) прошёл 14 заданий. Обе матрицы получили пустую область страниц. Экспериментальная матрица запустила Chromium один раз вместо шести. Суммарное время раннеров составило 379,8 с вместо 599,3 с (−36,6%). До последнего отчёта прошло 262,1 с вместо 297,3 с, разница 35,1 с по неокруглённым данным. Использован временный merge-коммит `5afce5d5651b3568e007c7cbe192c0f50386ea7a`. [Отчёт сравнения](https://github.com/ArtemLevin/students-26-27/actions/runs/48562838816/job/149213486453).

#### Проверки одного кабинета при публикации урока

Dashboard, Heatmap, MathML и браузерный QA читают область из фактически проверяемого Git-коммита. Для PR проверьте, что у merge-коммита родители совпадают с base и головой PR. Для обновления `main` нужна проверяемая база в истории. Режим одного кабинета применяется к одному датированному уроку существующего кабинета v2, когда всё изменение укладывается в разрешённые материалы и проекции этого урока. Канонический intent подтверждает дату и кабинет. Для каждого дополнительного HTML нужен сценарий.

В этом режиме выполняются контракт, локальные тесты и аудит практики одного ученика. Браузер проверяет ссылку в кабинете или архиве, урок, связанные страницы и материалы. Heatmap проверяет каталог, покрытие и уровни его кабинета. MathML проверяет CSS и страницы его кабинета в одном браузерном задании с контрольными примерами. Стабильные итоговые проверки требуют успеха выбранных заданий.

Общий код, новый кабинет, удаление или перенос файлов, неоднозначный diff и отсутствие обязательных файлов ведут к прежней матрице. У каждого из четырёх workflow отдельный отчёт области. Publisher v2 проверяет в postflight индекс и оформление целевого кабинета. Полные проверки индексов, контрактов и оформления продолжают выполняться при общих изменениях.

### PUB-CI-03 — universal publication QA

Параметризованный scripts/ci/lesson-browser-qa.mjs --student STUDENT --date YYYY-MM-DD. Использовать metadata/contract и reviewed intent. Generic checks: materials, registry parity, unique dates/IDs, anchors, MathML, network/console, responsive, themes, keyboard/focus. Интерактивность требует явных проверяемых сценариев из manifest (не угадывать selectors или ответы). Если нет сценария для уникальной lab, блокировать заявленную проверку до подготовки сценария. Единый pinned Playwright harness/cache; не пропускать браузер при отсутствии зависимости. Перенести dated workflow в fixtures/scheduled regression только после эквивалентности покрытия; не удалять при первом переходе. Verify publisher dry-run/apply/replay в disposable checkout, dry-run executable=true, no unresolved reviewItems/conflicts, явная политика warnings; idempotency, protected-data checks; Stage 04 только если применим и reviewed. Acceptance: два разных ученика, минимум один урок с lab и один без, позитивный/негативный browser fixture, no data mutations in CI, evidence/mastery guard.

Первый срез универсального QA проверяет канонический пакет, evidence anchors, совпадение reviewed intent с опубликованными outcomes/KTP, загрузку материалов, локальные ссылки, уникальные HTML IDs, адаптивность при 390 и 1440 px, native MathML, light/dark, клавиатуру и ошибки JavaScript/HTTP. Для дополнительных HTML-материалов требуется явный сценарий с проверяемым результатом. Формат сценариев и примеры лежат в `scripts/ci/lesson-browser-scenarios`; исторические dated workflows продолжают работать по прежним правилам.

Пилот (2026-12-08) локально проверен с Playwright 1.56.1. `jaroslav_gavrilov/2026-12-03` включает reviewed intent, страницу, лабораторию и шесть сценариев. `xenia_vasilchenko/2026-12-08` включает страницу и сценарий клавиатурной навигации. У этого исторического урока файл reviewed intent не найден, режим `--require-intent` доступен для новых публикаций. Синтетическая проверка ловит дубликат ID и сломанный MathML. Canonical dry-run, apply и replay на Ярославе прошли в отдельном checkout, включая общий dashboard inventory. Рабочее дерево осталось чистым после повторов.

На PR #958 пилот GitHub Actions 48111600436 прошёл. Dashboard run 48111601002 остановился на ENOTEMPTY при очистке закрывающегося Chromium в существующем тесте от 11.11.26. Тест теперь использует общий bounded cleanup из #954 и сохраняет исходную ошибку, если teardown тоже упал. Сценарий Екатерины проверен локально. Ожидается CI исправленного HEAD.

Исправленный PR #958 на head 5f9720840df5ea953d80a4b74860b850b9b73bcf прошёл Dashboard 48113085174, Heatmap 48113085134, MathML 48113085144 и Lesson QA 48113085291. После интеграции #957 ветка обновлена от актуальной main для окончательной совместной проверки.

### PUB-CI-04 — orchestration + unified gate

- scripts/release-lesson.mjs или reusable release workflow: взять fresh main, isolated worktree/branch, validate inputs/intent, dry-run, apply, postflight, Stage 04 if applicable, scoped preflight, one atomic commit, PR. Повторный запуск идемпотентен по student/date/intent digest; stale plan — rebuild, no overwrite newer data. Connector-only fallback переносит подготовленные candidate inputs в проверяемый runner; не объявлять publish completed, если runner не выполнил publisher.
- Предварительный вход `node scripts/release-lesson.mjs --manifest FILE` читает пакет версии 1 с `studentId`, `date`, относительным путём к `intent` и массивом `files` (`source`, `destination`, опциональный `replaceFrom` SHA-256). Для интерактива и Stage 04 пакет может содержать пути к reviewed `browserScenarios` и `stage04`. Команда берёт свежий `origin/main`, готовит временный worktree и возвращает точные base/intent/input hashes вместе со штатным dry-run. Режим `--validate` выполняет apply, postflight, применимый Stage 04, браузерный QA и проверку идемпотентности в том же worktree. Режим `--validate` проверен на историческом уроке с выключенной практикой и двух уроках с активным Stage 04. Оба прогона Stage 04 завершились `noop`, browser QA прошёл, повторный dry-run пуст. Режим `--commit` проходит полную валидацию и создаёт один локальный commit от проверенной базы. Он сверяет фактические изменения с манифестом и отчётами обеих канонических транзакций, отклоняет удаления и повторно проверяет main. Та же база и входные данные переиспользуют идентичный commit. Режим `--open-pr` включает эту проверку, отправляет точный commit в новую ветку GitHub и открывает PR в main. Он требует авторизованный Git push и `GH_TOKEN` или `GITHUB_TOKEN` для REST. Повтор с совпадающими base и HEAD переиспользует существующий PR. При продвинувшейся main сначала требуется пересобрать кандидат. Merge остаётся отдельной фазой. При предупреждениях dry-run возвращает `status: blocked`, завершает CLI кодом 1 и сохраняет причины в JSON. Stage 04 принимает уровень мастерства только для совпадающих competency ID и evidence anchor с reviewed exact assessed/apply evidence.
- Режим `--wait-ci` включает `--open-pr` и наблюдает за CI того же PR, HEAD и base до 30 минут. Успех возвращает `ready`, ошибку или смену SHA — `blocked`, истечение времени — `pending` с причиной `ci-timeout`. JSON сохраняет ссылку на PR. Для анализа workflow используется тот же YAML-парсер, что и у отдельной команды evidence (`PUBLICATION_YAML_MODULE` либо установленный `yaml`). Повтор с неизменившейся base переиспользует существующий PR.
- Единый always-reported required check на каждом PR, включая material-only/docs; объединить scoped dashboard, contract, MathML, Heatmap и lesson browser + применимые specialized checks. Validate manifest, required exact jobs and SHA, planned skips only; failure/cancel/unknown block. Shadow/new gate сначала одновременно с legacy; миграция required contexts только после эквивалентности. No bypass. Проверка актуальности base и expected head SHA; если same-student conflicts — stop/rebuild with publisher, разные — обновить ветку, повторно CI. Не force push main.
- Native auto-merge после отдельного owner setup: Settings → Allow auto-merge; protect main, require PR, stable unified check, up-to-date branch, no bypass; проверить approvals policy и разрешения. Для personal repo использовать Auto-merge + безопасный branch updater, не обещать native Merge Queue. Использовать минимально привилегированную GitHub App для PR/update, read-only untrusted PR CI; release controller только trusted metadata, no arbitrary checkout/execution, проверенный same-repo head, ограничение scope/approved actor. Не применять pull_request_target с кодом PR. Не записывать токены в logs. Если админ-доступ недоступен, явный BLOCKED_ADMIN, не заявлять авто-merge работающим.
- Acceptance: green pilot merges without user intervention, failing/unknown/cancelled never merges, concurrent PR test, head changes reject stale authorization, merge confirms page + metadata + registry in main. Existing recovery remains separate.

Первый срез общего gate собирает свидетельства в режиме чтения. `scripts/ci/publication-gate-evidence.mjs` читает pull_request filters из Git-дерева актуального base, учитывает оба пути rename через add/delete и сверяет применимые workflow и фактические GitHub Actions jobs с тем же PR, base, head и номером попытки. Отсутствие результата, новое состояние в ходе проверки и неизвестные статусы блокируют положительный вывод. Dashboard использует действующий merge gate, MathML и Heatmap требуют имена всех шардов. Наблюдаемые специализированные CI тоже входят в проверку. Допустимые исключения ограничены существующим light gate, ожидаемым результатом отрицательной диагностической fixture и пропуском VPS deploy на PR.

Read-only запуск `Publication gate evidence` собирает метаданные кодом из main и загружает Git-объекты PR без checkout исходной ветки. Первые прогоны CLI на #957 (708e09d9b085465fe86d7ead3ed6c9ae09c4f098) и #958 (5f9720840df5ea953d80a4b74860b850b9b73bcf) вернули pending, пока MathML ещё работал. Для автоматической интеграции остаются единый required context, release orchestration, прогоны эквивалентности и настройка репозитория. Текущий срез предназначен для проверки свидетельств CI.

Положительный прогон CLI на #958 (head 731f29f34940ae744d850612feac561263fdb650, base 57ea7404b92b4bf80485d99b2182d25a0c894f57) подтвердил все пять workflow и вернул success. Этот PR менял workflow, поэтому automationEligible=false.

Проверка также читает живые Git refs main и исходной ветки до и после сбора CI. Несовпадение с PR API блокирует положительный результат.

В workflow `Lesson publication QA pilot` релизная ветка `publication/…` передаёт точные HEAD и base в `scripts/ci/publication-candidate-browser-qa.mjs`. Скрипт проверяет один commit над переданной базой, наличие изменения reviewed intent для даты в имени ветки и запускает общий браузерный QA именно для этого урока. Исторические контрольные уроки и синтетические сценарии также выполняются.

Теневой наблюдатель `Publication gate shadow` получает событие завершения `Publication impact shadow`, открывает код из основной ветки и читает Git-объекты PR. Для точного same-repository PR он записывает `success`, `blocked`, `pending` или `unavailable` вместе с наблюдаемыми CI. Смена редакции, неоднозначная связь PR с запуском и отсутствие доказательств успеха не дают положительного результата. Настройки обязательных проверок и слияния в этот шаг не входят.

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
| 2026-12-09 | PUB-CI-04 release preflight merged and verified | PR #960, head 2c8d431c0d3716d882aa0b047cb6d661844cc2e1, merge bf0c6798756020d8b70a768547fe8edbe52ca53d. Dashboard 48238721934 (23/23), MathML 48238721911 (7/7), shadow 48238722214 PASS. CLI confirmed all three workflows and live refs. |
| 2026-12-09 | Validated release commit pilot | Исходная база 8a92de87c698ff4224529fca6b1e17b2a28e1a8b. Изолированный повтор Хачатуряна 10.10.26 создал локальный commit 874a9be27e0d353f552b83bc5947f3b6c8e8d529 и вернул его на повторном запуске. Урок Ярослава 03.12.26 завершился noop без ветки. CI unit-тесты покрывают состав одного commit, повтор без дубликата, конфликт дерева, неожиданные изменения, удаления и грязный index. |
| 2026-12-09 | Validated release commit merged and verified | PR #963, head cd995f34bd05024e2c39c8f21756c957e4b68fad, merge 951a7ec793402e4f7dbdedf5fe509641a8596a46. Dashboard 48239563447 (23/23), MathML 48239563356 (7/7), shadow 48239563252 PASS. CLI confirmed three workflows and live refs. |
| 2026-12-09 | Release PR orchestration proposed | Mocked GitHub tests cover initial PR, repeat, stale base before and after branch creation, conflicting remote ref and concurrent duplicate. Bare Git confirmed the empty lease rejects overwriting an existing branch. Replay of a published lesson on main finished with commit=noop and pullRequest=noop. A live authenticated lesson PR pilot remains pending. |
| 2026-12-09 | Stabilized Chromium startup in the existing Xenia MathML test | Dashboard 48240253045 on #964 failed when Chromium exposed an incomplete DevToolsActivePort file. The browser test now waits for a complete in-range port line. Three process-lifetime tests and the local seven-viewport, two-theme MathML browser test passed. |

| 2026-12-09 | Release PR orchestration merged and verified | PR #964, head 526ee199ed9a1c74d5e397130e929f56575ce06f, merge 4971adcad3c7ae4ece60f1fe43a64aacc8722cdf. Dashboard 48240983817 (23/23), MathML 48240983896 (7/7), Heatmap 48240983809 (5/5), Lesson QA 48240983946, Xenia QA 48240983824 and shadow 48240983933 PASS. Read-only evidence confirmed all six workflows and both live refs. |
| 2026-12-09 | Release CI observer and scope proposed | Обсервер проверяет одного кандидата до success, blocked либо тайм-аута. `releaseScope` требует настроенного `PUBLICATION_RELEASE_ACTOR`, один commit от live main, совпадающие хеши reviewed intent и публикационного пакета, разрешённые обычные файлы одного кабинета и одного урока. Workflow работает на чтение. Автоматический merge, настройка actor и credentialed pilot остаются отдельными этапами. |

| 2026-12-09 | PUB-CI-04 release observer integrated | PR #965, head 4f396698ab09f391a702d8f8de1971ecd7014352, merge 94d3bd931f59ddca573641a3980f832afb49238d. CLI independently observed pending → success. Dashboard 48241799706 (23/23), MathML 48241799702 (7/7), Impact shadow 48241799668 PASS. |
| 2026-12-09 | PUB-CI-03 targeted release QA confirmed | PR #969 added candidate-lesson selection from exact HEAD/base. PR #970, head 040b9851c79ad685dc29f4e03492a10dd07b5e36, merge bce32e11e94452be3b049d8c2e6b3df71bd6659f, passed 38 CI jobs. Job 148287989154 ran all nine Filipp 08.12 scenarios. Existing registry entries preserved and the new date appears once. |
| 2026-12-09 | PUB-CI-02 / 04 coverage replay and shadow merged | PR #971, head 6aacb5d76d751dded011d0756cd18ddd6452deb0, merge 779c9242d204e44b84405ce059969b88d97e7d00. 19 PR and 54 workflow observations documented above. Dashboard 48308601170 (23/23), MathML 48308601519 (7/7) and impact 48308601413 PASS. Теневой наблюдатель установлен в main, чтобы проверить агрегирование на PR, который меняет только журнал. |

| 2026-12-09 | PUB-CI-02 теневой план шардов MathML интегрирован | PR #973, head 61759d85290e0e57d57ee8e64a7d62220ff56d99, merge 862c1041186ea5498eadb04b9da838665c9d1779. MathML 48315691345: в полном прогоне план и исполнитель совпали по всем шести шардам, 443 страницы и 1 772 проверки. Dashboard 48315691467 (23/23), Lesson QA 48315691428, Impact shadow 48315691342 и fixture 48315691515 завершились успешно. Теневой наблюдатель 48315740892 подтвердил `success` для того же PR. Следующая проверка журнала воспроизводит режим без страниц. |

| 2026-12-09 | PUB-CI-02 параллельный бенчмарк MathML интегрирован | PR #975, head b2194a688c699eec5f6b20cd24a8b14ad619ba51, merge e4f47f404835cf69ce4b5ddcccab6031bbf2072f. Benchmark 48320169731: обе матрицы на двух снимках, 15 браузерных заданий, 17 заданий workflow. Compare job 148362926151 подтвердил эквивалентное покрытие страниц и рассчитанные интервалы. Действующие CI и observer 48320262582 завершились успешно. |

| 2026-12-09 | PUB-CI-02 замер зависимости от планировщика на пяти снимках | PR #977, head b9317faafd1e717e38fbadf23ab09a802ad8468f, merge 8ba589096eee558030226316fe94e5999c46a284. Benchmark 48356487685: 55 заданий, 136 проверок на 34 страницах. Теневой наблюдатель 48356798019 подтвердил успех всех четырёх workflow. Результат с учётом планировщика и очереди фиксируется выше. |

| 2026-12-09 | PUB-CI-02 Git diff для матрицы MathML проверен | PR #979, head f8cfefcd75a9d4c70deee8903944d026569dc6d5, merge eda439475d79f9db30b3cf084391110fc27ad150. Benchmark 48364263489: 32 задания, в двух пустых случаях один контрольный шард, при двух изменённых страницах полная матрица и восемь проверок. Теневой наблюдатель 48364314296 подтвердил успех пяти workflow. |
| 2026-12-10 | PUB-CI-02 условный запуск Chromium внутри шардов проверен | [PR #981](https://github.com/ArtemLevin/students-26-27/pull/981), head `c8ecc8371d6397678c9be5c1ac90b8f984ece6dd`, merge `9ea202195bac43342c02e5e8920c00800244df9c`. Benchmark 48482580721 (37/37), Dashboard 48482580612, MathML 48482580513 и Impact shadow 48482580518 завершились успешно. [Теневой наблюдатель](https://github.com/ArtemLevin/students-26-27/actions/runs/48482608474) подтвердил `success` на этих base и head. Все четыре изменённых файла сопоставлены с `main`. |
| 2026-12-10 | PUB-CI-02 завершена серия повторов бенчмарка MathML | [Черновик #983](https://github.com/ArtemLevin/students-26-27/pull/983), head `b14f7f81ca8f54e54f2a0776c949cd0432c8cb6f`, base `3784fd3a19871f45406874d30f103ef34383dbcf`. [Серия 48496148322](https://github.com/ArtemLevin/students-26-27/actions/runs/48496148322) — 111/111 заданий с совпавшим покрытием. Черновик закрыт без слияния. Штатный workflow сохраняет полную браузерную матрицу. |
| 2026-12-10 | PUB-CI-02 первый парный замер на открытом PR | [PR #988](https://github.com/ArtemLevin/students-26-27/pull/988), пилотный head `342b7494249992d792331eb55a77c4ae2b81e9f0`. [Прогон 48562838816](https://github.com/ArtemLevin/students-26-27/actions/runs/48562838816) прошёл 14/14 заданий на PR #967. Локально ветка с HTML из #986 сохранила Chromium и выполнила 28 проверок на семи страницах в шарде 1. Временный workflow прогона исключён из итогового diff. |

При каждой итерации добавлять строку: точный PR/head, фактические команды/CI, PASS/FAIL/SKIPPED, blockers, merge SHA и результат проверки main. Обновлять статусы только по доказательствам; фиксировать decisions, не удалять историю.
