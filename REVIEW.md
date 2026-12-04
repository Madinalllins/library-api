# Саморевью API-контракта

Проверка выполнена 5 декабря 2026 года по исходному DOCX и чек-листу слайдов 31–35, приведённому в пользовательском промпте. Доступная копия PPTX не содержит извлекаемого текста этих слайдов, другая копия занята процессом; точное визуальное сравнение со слайдами не выполнено. Ниже указаны проверяемые свидетельства, а не оценка преподавателя.

## Слайд 31 — общее ревью

| Пункт | Статус | Свидетельство в openapi.yaml и результат |
| --- | --- | --- |
| Ресурсы | Выполнено | paths: Books, Readers, Loans, 14 операций; программно проверено количество и уникальные operationId |
| HTTP-коды | Выполнено | createBook/createReader/createLoan: 201 + Location; deleteBook/deleteReader: 204 без content; ошибки 400/401/404/409/422 |
| Списки | Выполнено | listBooks/listReaders/listLoans: filters, sort/order, page/limit; data и pagination |
| Схемы | Выполнено | 12 components.schemas; отдельные BookInput, ReaderInput, LoanCreateRequest; негативные проверки обязательных и неизвестных полей |
| Ошибки | Выполнено | ErrorResponse и переиспользуемые responses; все шесть обязательных code есть в enum и examples |
| Бизнес-правила | Описано | createLoan, returnLoan, deleteBook/deleteReader, Book.available_copies; поведение будущего сервера не тестировалось |
| Повторы | Описано | createLoan.description: replay, mismatch, ожидание конкурентов, TTL, атомарность и восстановление |
| Документация | Выполнено | tags, summary/description во всех 14 операциях; examples, README, STYLE, DEFENSE |

## Слайд 32 — ресурсы и URL

| Пункт | Статус | Свидетельство |
| --- | --- | --- |
| Существительные во множественном числе | Выполнено | /books, /readers, /loans |
| kebab-case | Выполнено | Все сегменты URL в нижнем регистре; многословных сегментов нет; JSON snake_case |
| Глагольные URL | Выполнено | Единственное действие /loans/{id}/return явно требуется заданием |
| id в path | Выполнено | Общий ResourceId: required, integer/int64, minimum 1; неверный id — 400 |
| Фильтры в query | Выполнено | parameters всех трёх list-операций; правила поиска описаны в description |
| Версия в servers | Выполнено | https://api.example.com/v1; в paths не дублируется; Location начинается с /v1/ |

## Слайд 33 — методы и коды

| Пункт | Статус | Свидетельство |
| --- | --- | --- |
| POST создания: 201 и Location | Выполнено | createBook/createReader/createLoan; автоматическая проверка префикса /v1/ |
| DELETE: 204 без тела | Выполнено | deleteBook/deleteReader; проверено отсутствие content |
| Пустой список: 200 | Выполнено | examples empty и beyond_last_page всех коллекций |
| Бизнес-конфликт: 409 | Выполнено | BusinessRuleViolation, LoanConflict, Conflict, ReturnConflict |
| Валидация тела: 422 | Выполнено | BookValidationError, ReaderValidationError, ValidationError с заполненным details |

## Слайд 34 — ошибки и списки

| Пункт | Статус | Свидетельство |
| --- | --- | --- |
| Единый ErrorResponse | Выполнено | Все описанные 4xx/503 через общую схему; request_id UUID |
| Пример 422 с details | Выполнено | title, email, due_date в соответствующих responses |
| Фильтрация всех коллекций | Выполнено | listBooks: title/author/isbn/available_only; listReaders: full_name/email; listLoans: book_id/reader_id/status |
| Сортировка всех коллекций | Выполнено | sort enum и SortOrder; default, id ASC при равенстве, returned_at null последними |
| Пагинация всех коллекций | Выполнено | Page, Limit и три List-схемы; порядок фильтрация → сортировка → пагинация |
| limit default и maximum | Выполнено | default 20, minimum 1, maximum 100; негативная проверка limit=101 |

## Слайд 35 — документация

| Пункт | Статус | Свидетельство |
| --- | --- | --- |
| summary, description, tags | Выполнено | Скрипт проверяет все 14 операций |
| Примеры успеха и ошибок | Выполнено | 36 именованных examples и 41 одиночный example в исходном YAML; все проверены по схемам |
| Переиспользование $ref | Выполнено | components.schemas/parameters/responses; ссылки разрешаются swagger-parser |
| Успешная валидация | Выполнено программно | npm.cmd run validate: PASS; YAML/OpenAPI/refs, форматы и негативные случаи |
| Swagger Editor | Не выполнялось в этом аудите | Исходная пользовательская правка сообщала об успешном открытии; независимое повторение не выполнено, поэтому не выдаётся за результат текущей проверки |

## Семь бизнес-правил задания

| Правило | Где отражено |
| --- | --- |
| available_copies > 0 | createLoan и LoanConflict.no_available_copies |
| Не более пяти активных | createLoan и LoanConflict.active_loan_limit; просроченные включены |
| Возврат через POST | returnLoan; повторный возврат — 409 CONFLICT |
| status=overdue | listLoans; due_date < текущая дата UTC, returned_at == null |
| Запрет удаления при активных | deleteBook/deleteReader и BusinessRuleViolation |
| due_date позже текущей даты | LoanCreateRequest, createLoan, 422 ValidationError |
| available_copies вычисляет сервер | Book.available_copies readOnly; в BookInput поля нет |

Дополнительные инженерные решения: логическое удаление сохраняет завершённые выдачи; нельзя снизить total_copies ниже числа активных; проверки остатков и лимита атомарны. Эти решения уточняют контракт, а не добавляют реализацию backend.

## Идемпотентность и JWT

- [x] UUID Idempotency-Key обязателен в createLoan; область — клиент, метод и путь.
- [x] Нормализованный JSON, полный replay, другое тело → 409 IDEMPOTENCY_MISMATCH.
- [x] Эквивалентные конкуренты ждут одного исполнителя; иной JSON конфликтует сразу.
- [x] Финальные 201/404/бизнес-409/422 хранятся 24 часа от фиксации; предварительные ошибки и временные 5xx не фиксируются как финальные.
- [x] Описаны истечение TTL, атомарная фиксация и восстановление после сбоя; временная недоступность — 503.
- [x] BearerAuth: http/bearer/JWT, глобальный security, 401 и WWW-Authenticate у всех операций.
- [ ] Выполнение этих правил сервером: вне объёма ДЗ, backend отсутствует.

## Рубрикатор

| № | Критерий | Самооценка | Основание |
| --- | --- | --- | --- |
| 1 | REST: ресурсы, методы, коды | Выполнено | 14 операций, /v1, 201/Location, 204, 404/409/422 |
| 2 | Схемы запросов/ответов | Выполнено | 12 схем; readOnly; input без серверных полей; additionalProperties: false |
| 3 | Ошибки, списки | Выполнено | Единая схема, шесть code, три коллекции, overdue |
| 4 | Идемпотентность и бизнес-правила | Описано полностью | createLoan/returnLoan/удаление; семь правил; replay/mismatch/concurrency/24 часа |
| 5 | Документация | Выполнено | tags, summary/description, 36 именованных examples |
| 6 | STYLE, REVIEW, README | Выполнено | 10 правил, содержательное саморевью, завершённый README |
| 7 | Дополнительное задание | Выполнено на уровне контракта | Bearer JWT с global security и 401 |

## Воспроизводимость и Git

Команды: npm.cmd ci; npm.cmd run validate; git diff --check. Node.js 22.19+; версии зависимостей фиксируются package-lock.json. В ходе проверки установка в песочнице сначала столкнулась с запретом доступа к npm-cache; повторная чистая установка с разрешённым доступом завершилась успешно.

Существующая ветка homework-3-api-contracts сохранена. Исходные учебные материалы, node_modules, кэши и временные скрипты исключены. Результат публикации и ссылка на сдачу сообщаются в итоговом ответе; merge и отправка преподавателю не выполняются.
