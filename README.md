# ICHgram

Учебный full-stack проект социальной сети для обмена фотографиями. Клиент и сервер разделены на самостоятельные приложения; проект включает REST API, обмен сообщениями в реальном времени, локальный запуск и контейнерную сборку.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black) ![Express](https://img.shields.io/badge/Express-5-000000?logo=express) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-8-47A248?logo=mongodb&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

## Возможности

- Регистрация, вход по имени пользователя или email, восстановление сессии, выход и восстановление пароля через SMTP.
- Лента публикаций, создание, просмотр, редактирование и удаление публикаций; лайки, комментарии и ответы на комментарии.
- Профили, изменение данных и аватара, подписки, списки подписчиков, поиск пользователей и Explore.
- Уведомления о действиях, счётчики непрочитанного, личные сообщения через REST и Socket.IO.
- Истории с ограничением доступности в 24 часа, отметками просмотра и удалением автором.
- Адаптивный интерфейс; прямые ссылки на профили и публикации, страницы ошибок, диалоги и боковые панели.

## Технологии

| Слой            | Стек                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| Клиент          | React 19, JavaScript/JSX, Vite 8, React Router 7, Redux Toolkit 2, React Hook Form, Axios, CSS Modules |
| Сервер          | Node.js, Express 5, TypeScript 5.9 (ESM), Mongoose, JWT, bcrypt, multer                                |
| Данные и медиа  | MongoDB 8 в локальном Compose; Base64 или Amazon S3 в зависимости от конфигурации                      |
| События и почта | Socket.IO 4, Nodemailer, SMTP; Mailpit для локальной проверки                                          |
| Инструменты     | ESLint, Prettier, Vitest, Testing Library, jsdom, node:test, Supertest, Docker Compose, Nginx          |
| Поставка        | GitHub Actions, GitHub Container Registry (GHCR), AWS EC2                                              |

## Структура репозитория

```text
ichgram/
├── .github/workflows/       # Сборка и публикация Docker-образов
├── client/
│   ├── src/                 # Клиентское приложение
│   ├── tests/               # Тесты клиента и вспомогательные файлы
│   ├── Dockerfile
│   └── package.json
├── server/
│   ├── src/                 # REST API, модели, сервисы, Socket.IO
│   ├── tests/               # Тесты сервера и вспомогательные файлы
│   ├── seed/                # Резерв для демонстрационных данных
│   ├── Dockerfile
│   └── package.json
├── docs/                    # Техническая документация
├── docker-compose.yml
├── docker-compose.mailpit.yml
└── README.md
```

У клиента и сервера отдельные `package.json` и `package-lock.json`. Корневой `npm install` не требуется. Папки `dist/`, `node_modules/` и локальные секреты не хранятся в Git.

## Быстрый старт

Требования: Node.js не ниже 22.12.0 (в Docker используется Node.js 24), npm, MongoDB, Git. Для контейнерного запуска — Docker Desktop или совместимый Docker Engine с Compose.

Все команды ниже выполняются из корня репозитория `ichgram`, а не из его родительской папки.

### 1. Установить зависимости

```powershell
npm --prefix client ci
npm --prefix server ci
```

### 2. Настроить окружение

```powershell
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (!(Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
```

Задайте действительный `MONGO_URL` и случайный `JWT_SECRET` в `server/.env`. Запустите локальную MongoDB. По умолчанию для разработки используется `STORAGE_PROVIDER=base64`; AWS для этого режима не требуется. Для генерации секрета можно использовать `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Не публикуйте полученное значение. Остальные настройки описаны в [руководстве по запуску](docs/deployment.md).

### 3. Запустить приложения в двух терминалах

```powershell
npm --prefix server run dev
```

```powershell
npm --prefix client run dev
```

| Сервис                             | Адрес                            |
| ---------------------------------- | -------------------------------- |
| Клиент Vite                        | http://localhost:5173            |
| Проверка HTTP API                  | http://localhost:5000/api/health |
| Клиент через Docker / Nginx        | http://localhost:8080            |
| Mailpit (при включении дополнения) | http://localhost:8025            |

### Запуск через Docker

Сначала подготовьте `server/.env.docker.local` по инструкции в [docs/deployment.md](docs/deployment.md).

```powershell
docker compose up --build -d
docker compose ps
```

Остановка без удаления базы данных: `docker compose stop`.

## Проверки и сборка

```powershell
npm --prefix client run test
npm --prefix server run test
npm --prefix server run check
npm --prefix client run build
npm --prefix server run build
```

Дополнительно: `npm --prefix client run check` (ESLint). Интеграционным тестам сервера нужна отдельная локальная MongoDB на `127.0.0.1:27017`; не подключайте их к production-базе.

На контрольной проверке 08.12.2026 успешно выполнены 158 клиентских и 58 серверных тестов, проверка типов сервера, обе сборки и локальная Docker-сборка. Это зафиксированный результат, а не постоянно обновляемый статус CI. Подробности и ограничения — в [документации тестирования](docs/testing.md).

## Документация

| Раздел                                         | Содержание                                                  |
| ---------------------------------------------- | ----------------------------------------------------------- |
| [Архитектура](docs/architecture.md)            | Слои, структура исходников, сессии, модели и хранение медиа |
| [REST API и Socket.IO](docs/api-contract.md)   | Действующие маршруты и основные правила обмена данными      |
| [Запуск и развёртывание](docs/deployment.md)   | Окружение, локальные режимы, Docker, Mailpit, AWS           |
| [Тестирование](docs/testing.md)                | Структура тестов, команды и критерии проверки               |
| [Дизайн и ресурсы](docs/design-system.md)      | CSS Modules, токены, шрифты, изображения и оптимизация      |
| [Требования и состояние](docs/requirements.md) | Учебное ТЗ, расширения и границы подтверждённой готовности  |
| [Архитектурные решения](docs/decisions.md)     | Принятые решения и их причины                               |

## Правила разработки

Изменения функциональности, рефакторинг и документация оформляются отдельными тематическими коммитами. Перед отправкой в `main` проверяются тесты, сборки и затронутые сценарии. Код использует четыре пробела, двойные кавычки и точки с запятой; поясняющие комментарии и документация — на русском языке. Настройки форматирования находятся в `.editorconfig` и `.prettierrc.json`.

Не добавляйте реальные `.env`, ключи, сертификаты, токены, пользовательские данные и сгенерированные сборки в репозиторий. Публикация в `main` может запустить автоматическую поставку. Перед распространением проекта отдельно проверяются права на ресурсы и условия лицензирования.
