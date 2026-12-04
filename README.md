# Library API

ДЗ №3 X5 Tech «Проектирование API-контрактов»: OpenAPI 3.1.0 для библиотеки. Подход **Contract-first**: сначала согласуются запросы, ответы и правила, затем реализуются сервер и клиенты. В проекте нет backend, базы данных и сервера выдачи JWT. `https://api.example.com/v1` — иллюстративный адрес.

## Файлы

```text
library-api/
├── openapi.yaml          # основной контракт
├── STYLE.md              # 10 правил API
├── REVIEW.md             # саморевью и рубрикатор
├── README.md
├── DEFENSE.md            # подготовка к защите
├── REPORT.md             # результат аудита
├── package.json          # инструменты проверки контракта
├── package-lock.json
├── scripts/validate.cjs
└── .gitignore
```

[Правила API](STYLE.md), [саморевью](REVIEW.md), [подготовка к защите](DEFENSE.md), [отчёт о проверках](REPORT.md).

## Ресурсы и операции

`Book`: id, title, author, isbn, published_year, total_copies, available_copies. `Reader`: id, full_name, email, registered_at. `Loan`: id, book_id, reader_id, loaned_at, due_date, returned_at. Идентификаторы — положительные целые int64; ISBN — строка. Временные метки имеют format date-time, срок возврата — date; returned_at допускает null.

| Метод | Путь относительно /v1 | Назначение | Успех |
| --- | --- | --- | --- |
| GET | /books | Список книг | 200 |
| POST | /books | Создать книгу | 201 + Location |
| GET | /books/{id} | Получить книгу | 200 |
| PUT | /books/{id} | Полностью заменить изменяемые поля | 200 |
| DELETE | /books/{id} | Удалить книгу | 204 |
| GET | /readers | Список читателей | 200 |
| POST | /readers | Зарегистрировать читателя | 201 + Location |
| GET | /readers/{id} | Получить читателя | 200 |
| PUT | /readers/{id} | Полностью заменить изменяемые поля | 200 |
| DELETE | /readers/{id} | Удалить читателя | 204 |
| GET | /loans | Список и история выдач | 200 |
| POST | /loans | Выдать книгу | 201 + Location |
| GET | /loans/{id} | Получить выдачу | 200 |
| POST | /loans/{id}/return | Вернуть книгу, без тела запроса | 200 |

PUT требует все поля input-схемы и не создаёт ресурс по неизвестному id. Серверные поля не входят в запросы. Все input-схемы запрещают неизвестные поля через additionalProperties: false. DELETE возвращает ответ без тела; отсутствующий ресурс — 404. Location содержит /v1, например `/v1/loans/100`.

## Семь бизнес-правил

1. Выдача возможна только при available_copies > 0.
2. Не более пяти активных выдач на читателя: returned_at == null. Просроченные тоже активны.
3. Возврат — POST /loans/{id}/return.
4. Просроченные — GET /loans?status=overdue.
5. Книгу или читателя с активными выдачами удалить нельзя (409).
6. При создании due_date строго позже текущей даты UTC (иначе 422).
7. Сервер вычисляет available_copies = total_copies - число активных выдач книги; клиент поле не передаёт.

Дополнительно: уменьшение total_copies ниже числа активных выдач запрещено (409 CONFLICT). Проверки экземпляров и лимита читателя должны быть атомарны с выдачей. Возврат освобождает ровно один экземпляр; повторный возврат — 409 CONFLICT. Удаление логическое: завершённые Loan и их book_id/reader_id сохраняются, удалённые ресурсы недоступны через GET, id не переиспользуются. ISBN уникален среди неудалённых книг по точной строке; email — без учёта регистра. Длина ISBN 10–17 не является проверкой контрольной суммы.

## Списки

| Коллекция | Фильтры | sort (первый — по умолчанию) |
| --- | --- | --- |
| books | title, author: подстрока без учёта регистра; isbn: точная строка; available_only=true: остаток > 0, false: все | title, author, published_year, total_copies, available_copies |
| readers | full_name: подстрока без учёта регистра; email: точное совпадение без учёта регистра | full_name, email, registered_at |
| loans | book_id, reader_id: точное совпадение; status: active, returned, overdue | loaned_at, due_date, returned_at |

Фильтры объединяются AND; затем сортировка, затем пагинация. order=asc|desc (default asc); при равенстве — id ASC. При сортировке returned_at значения null всегда последние. active — все невозвращённые, returned — возвращённые, overdue — невозвращённые с due_date раньше текущей даты UTC. День due_date включён в допустимый срок.

page >= 1 (default 1), 1 <= limit <= 100 (default 20). Ответ: data и pagination с page, limit, total_items, total_pages. total_items считается после фильтрации; total_pages = ceil(total_items/limit), для нуля записей — 0. Нет результатов или страница за пределами — 200 с data=[]; page остаётся запрошенным. Между запросами страниц данные могут измениться. Неизвестные и повторяющиеся query-параметры — 400.

## Ошибки и JWT

Единый ErrorResponse: обязательные code, message, request_id (UUID); необязательный массив details, элементы которого содержат message и, при необходимости, field. Внутренние ошибки сервера не раскрываются.

| HTTP | code | Причина |
| --- | --- | --- |
| 400 | INVALID_REQUEST | Невалидный JSON, path/query, Idempotency-Key |
| 401 | UNAUTHORIZED | JWT отсутствует, неверен или просрочен; WWW-Authenticate: Bearer |
| 404 | NOT_FOUND | Конкретный ресурс отсутствует |
| 409 | CONFLICT | Дубликат ISBN/email, повторный возврат, недостаточный total_copies |
| 409 | BUSINESS_RULE_VIOLATION | Нет экземпляров, пять активных выдач, удаление при активных выдачах |
| 409 | IDEMPOTENCY_MISMATCH | Тот же ключ с другим телом |
| 422 | VALIDATION_ERROR | Разобранное тело нарушает схему или правило due_date |
| 503 | SERVICE_UNAVAILABLE | Временный сбой ожидания/восстановления выдачи |

Дополнительное задание: components/securitySchemes/BearerAuth — HTTP bearer, bearerFormat JWT и глобальный security для всех 14 операций. JWT описан на уровне контракта. Роли, сервер аутентификации и рабочие токены в проект не входят.

## Idempotency-Key

Обязателен для POST /loans, формат UUID. Область: стабильный клиент (issuer + subject JWT), метод, путь и ключ. После аутентификации, проверки ключа и разбора JSON сервер резервирует ключ и сравнивает нормализованное тело: порядок свойств и пробелы незначимы, типы и значения значимы, 1 и 1.0 эквивалентны. Повторяющиеся имена свойств JSON запрещены.

Эквивалентный повтор получает исходные статус, тело и значимые заголовки, включая Location. Бизнес-проверки при replay не повторяются. Другое тело — 409 IDEMPOTENCY_MISMATCH, даже пока первый запрос выполняется. Эквивалентные конкурентные запросы ждут единственного исполнителя.

Финальные 201, 404, бизнес-409 и 422 хранятся 24 часа от фиксации финального результата. Предварительные 400/401, mismatch и временные 5xx не сохраняются как финальный результат. Незавершённая запись не истекает по TTL готового ответа. После TTL ключ считается новым и может создать новую выдачу. Запись Loan, изменение доступности и результат идемпотентности фиксируются атомарно; после сбоя сначала восстанавливается исход операции. При временном сбое — 503 и повтор с тем же ключом. Полная политика — description операции createLoan.

## Примеры HTTP

Это шаблоны запросов к будущему серверу; `<JWT>` — место для токена.

```http
GET /v1/books?available_only=true&page=1&limit=20&sort=title&order=asc HTTP/1.1
Host: api.example.com
Authorization: Bearer <JWT>
```

```http
POST /v1/loans HTTP/1.1
Host: api.example.com
Authorization: Bearer <JWT>
Content-Type: application/json
Idempotency-Key: 7e7f2bc9-919c-4422-9de3-98c76af79013

{"book_id":1,"reader_id":10,"due_date":"2026-11-21"}
```

Дата example относится к фиксированному сценарию: создание 7 ноября 2026 года UTC, due_date 21 ноября, возврат 18 ноября. Для реального нового запроса замени due_date датой позже текущей даты UTC. Это демонстрационные данные, не результат работы сервера.

```http
POST /v1/loans/100/return HTTP/1.1
Host: api.example.com
Authorization: Bearer <JWT>
```

## Проверка и просмотр

Нужны Node.js 22.19+ и npm. Из корня проекта в PowerShell:

```powershell
npm.cmd ci
npm.cmd run validate
git diff --check
```

Проверяются YAML с контролем дублирующихся ключей, OpenAPI и ссылки, examples по JSON Schema 2020-12 и форматы, 14 операций, запрет серверных полей и негативные случаи. Бизнес-правила, гонки, JWT и replay требуют будущих серверных тестов: статическая проверка их не доказывает.

Для визуального просмотра открой [Swagger Editor](https://editor.swagger.io/) с поддержкой OpenAPI 3.1 и выбери File → Import file → openapi.yaml. Проверь теги, схемы, обязательный заголовок createLoan и варианты ошибок. Try it out требует сервер. Программная проверка выполнена отдельно; ручная проверка Swagger Editor в этом аудите не выполнялась.

## Сдача

Работа находится в ветке homework-3-api-contracts существующего репозитория. Преподавателю передай ссылку на эту ветку или Pull Request в main. Не сливай PR до проверки, если на курсе принято сдавать через feature-ветки. Материалы преподавателя, node_modules и временные файлы в репозиторий не входят.
