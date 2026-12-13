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

`id, owner_id, name, scenario_id, data jsonb, created_at, updated_at,
deleted_at, lock_version`

- `data` — текущее состояние входных данных проекта (JSON);
- `scenario_id` — выбранный сценарий;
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

## API

```
GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id          # имя, сценарий, data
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
