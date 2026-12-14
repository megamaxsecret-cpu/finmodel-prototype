# Хранение данных: браузер сейчас, БД в продукте

## Что значит «хранение в браузере»

Сейчас прототип сохраняет проекты и версии в `localStorage` браузера:

- данные лежат **только на этом устройстве и в этом браузере**;
- другой пользователь или другое устройство их не увидят;
- очистка кэша/данных сайта удалит проекты;
- лимит обычно около 5 МБ;
- нет авторизации, совместной работы и резервных копий.

Это удобно для прототипа, но не подходит для продукта.

## Целевая схема

```
React UI
   ↓
ProjectStorage (интерфейс)
   ↓
ApiProjectStorage  →  REST API  →  PostgreSQL
                                  →  S3/MinIO (документы)
```

В коде уже есть интерфейс `ProjectStorage` и браузерная реализация
`BrowserProjectStorage` (`src/storage.ts`). Для перехода на БД нужно
добавить `ApiProjectStorage` с теми же методами и подключить его в `App`.

## Таблицы

### `users`

`id, email, name, password_hash, created_at, updated_at`

### `projects`

`id, owner_id, name, scenario_id, data jsonb, portfolio jsonb, is_favorite,
created_at, updated_at, archived_at, lock_version`

- `data` — текущее состояние входных данных проекта (JSON);
- `portfolio` — паспорт, обзор, экономика, риски и план-график проекта;
- `scenario_id` — выбранный сценарий;
- `is_favorite` — закрепление в панели;
- `archived_at` — архив вместо безвозвратного удаления;
- `lock_version` — оптимистическая блокировка при совместном редактировании.

### `project_versions`

`id, project_id, label, scenario_id, data jsonb, metrics jsonb,
created_by, created_at`

- `data` — снимок входных данных;
- `metrics` — выручка, EBITDA, чистая прибыль, NPV, IRR на момент сохранения;
- версии не перезаписываются, только добавляются и удаляются.

### `project_documents`

`id, project_id, version_id, filename, mime_type, size_bytes,
storage_key, uploaded_at`

- файлы хранятся в S3/MinIO, а не в JSON и не в БД;
- `storage_key` — путь к объекту;
- при версионировании можно ссылаться на документы версии.

### `audit_log` (опционально)

`id, user_id, project_id, action, payload jsonb, created_at`

## Масштабирование на 100+ проектов

- Список проектов отдаёт только метаданные: `id, name, updated_at,
  version_count, is_favorite, archived_at`.
- Поиск и пагинация — на сервере:
  `GET /api/projects?q=&page=&limit=&sort=updated_at&archived=false`.
- Индексы: `lower(name)`, `updated_at`, `owner_id`, `is_favorite`.
- Версии грузятся лениво по активному проекту, а не вместе со списком.
- В UI: поиск, недавние, избранное, каталог проектов; дерево версий —
  только для активного проекта.
- Для тысяч проектов — виртуализация списка на клиенте.
- Удаление заменяется архивированием (`archived_at`).

## API

```
GET    /api/projects?q=&page=&limit=&sort=updated_at&archived=false
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id          # имя, сценарий, data, is_favorite
POST   /api/projects/:id/archive
DELETE /api/projects/:id

GET    /api/projects/:id/versions
POST   /api/projects/:id/versions
POST   /api/projects/:id/versions/:versionId/restore
DELETE /api/projects/:id/versions/:versionId

POST   /api/projects/:id/documents
GET    /api/projects/:id/documents
DELETE /api/projects/:id/documents/:documentId
```

## Что нужно при переходе

1. Добавить `ApiProjectStorage implements ProjectStorage`.
2. Заменить `projectStorage` на API-реализацию в `App`.
3. Добавить авторизацию и проверку прав на проект.
4. Перенести файлы в объектное хранилище.
5. Включить оптимистическую блокировку (`lock_version`).
6. Настроить резервное копирование и миграции схемы.

UI и версионирование при этом не меняются: они работают через
`ProjectStorage`, а не напрямую с `localStorage`.
