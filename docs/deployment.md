# Запуск и развёртывание

[К README](../README.md) · [Тестирование](testing.md)

## Режимы работы

| Режим                | Клиент                         | Сервер               | Данные                                       |
| -------------------- | ------------------------------ | -------------------- | -------------------------------------------- |
| Локальная разработка | Vite, порт 5173                | tsx watch, порт 5000 | Локальная MongoDB; Base64 по умолчанию       |
| Локальный Docker     | Nginx, порт 8080               | Node.js в контейнере | MongoDB 8 в Compose; отдельный том           |
| Production           | Nginx, HTTPS на внешнем прокси | Docker-образ Node.js | MongoDB и S3 согласно серверной конфигурации |

Команды выполняются из корня `ichgram`. Клиент и сервер устанавливаются раздельно через `npm ci`; lock-файлы не редактируются вручную. Минимальная версия Node.js по `engines` — 22.12.0; Docker использует Node.js 24.

## Переменные окружения

Основные шаблоны находятся в `client/.env.example` и `server/.env.example`. Создавайте локальные файлы только при их отсутствии; не заменяйте существующие секреты.

| Переменная сервера                      | Назначение                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `PORT`                                  | Порт HTTP, по умолчанию 5000                                                 |
| `MONGO_URL`                             | Обязательный URI MongoDB                                                     |
| `JWT_SECRET`                            | Обязательный случайный секрет, не значение из шаблона                        |
| `CLIENT_URL`                            | Разрешённый origin клиента; при прямом запуске `http://localhost:5173`       |
| `MAX_UPLOAD_BYTES`                      | Лимит загрузки, по умолчанию 5242880 байт (не выше 5 МиБ в middleware)       |
| `TRUST_PROXY_HOPS`                      | 0 при прямом доступе; 1 или 2 только при известной и защищённой схеме прокси |
| `NODE_ENV`                              | В production включает Secure для cookie сессии                               |
| `STORAGE_PROVIDER`                      | `base64` (по умолчанию) или `s3`                                             |
| `AWS_REGION`, `S3_BUCKET`               | Обязательны вместе при S3; реальные значения задаются вне Git                |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Настройки почтового транспорта                                               |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`   | Авторизация SMTP и адрес отправителя                                         |

Клиент: `VITE_API_URL` (локально `http://localhost:5000/api`) и `VITE_SOCKET_URL` (локально `http://localhost:5000`). В Dockerfile значения по умолчанию `/api` и `/` задаются при сборке, обеспечивая same-origin через Nginx. Переменные `VITE_*` доступны браузеру — секреты в них запрещены.

При `SMTP_SECURE=false` транспорт требует STARTTLS; при `true` используется TLS при соединении. Без полной SMTP-конфигурации функция восстановления не имитирует успешную отправку.

## Прямой запуск

Подготовьте `server/.env`, `client/.env`, доступную MongoDB и установите зависимости по [README](../README.md). Запустите в разных терминалах:

```powershell
npm --prefix server run dev
npm --prefix client run dev # выполнить во втором терминале
```

Проверка: `http://localhost:5000/api/health` и `http://localhost:5173`. Остановка — Ctrl+C в каждом терминале.

## Локальный Docker Compose

Создайте `server/.env.docker.local`, только если его ещё нет:

```powershell
if (!(Test-Path server/.env.docker.local)) {
    Copy-Item server/.env.example server/.env.docker.local
}
```

В этом файле задайте безопасный `JWT_SECRET`, `STORAGE_PROVIDER=base64`, `TRUST_PROXY_HOPS=1` для известной локальной схемы Nginx; проверьте, что нет конфликтующих настроек. `docker-compose.yml` переопределяет `NODE_ENV=development`, `PORT=5000`, `MONGO_URL=mongodb://mongo:27017/ichgram`, `CLIENT_URL=http://localhost:8080` и `MAX_UPLOAD_BYTES=5242880`. Изменять Compose или существующие рабочие env-файлы ради документации не требуется.

```powershell
docker info
docker compose up --build -d
docker compose ps
```

Проверка клиента: http://localhost:8080. Проверка API через прокси: http://localhost:8080/api/health. Сервер и MongoDB имеют healthchecks; клиент зависит от здорового сервера. Healthcheck API проверяет HTTP, а не все функции базы данных.

Диагностика:

```powershell
docker compose logs --tail 100 server
docker compose logs --tail 100 client
docker compose exec server node -e "console.log(require('fs').existsSync('/app/dist/tests'))"
```

Последняя команда должна вернуть `false` после чистой сборки. Остановка без удаления тома — `docker compose stop`. Не используйте `down -v`, `system prune --volumes` или удаление контейнера MongoDB с томом без отдельного решения и резервной копии. Локальный запуск не отправляет образы на GHCR и не обновляет AWS.

## Mailpit (дополнительный режим)

`docker-compose.mailpit.yml` дополняет базовый Compose сервисом Mailpit и SMTP-настройками сервера. Требуются локальные файлы `.mailpit-local/smtp.env`, `ca.crt`, `mailpit.crt`, `mailpit.key`, `smtp-auth` с согласованными учётными данными и сертификатами. Они не входят в Git. Используйте уже подготовленные локальные сертификаты; не отключайте проверку TLS для обхода ошибок.

```powershell
docker compose -f docker-compose.yml -f docker-compose.mailpit.yml up --build -d
```

Интерфейс Mailpit: http://localhost:8025. Проверяется получение письма и переход по ссылке. Предупреждение Compose об orphan-контейнере Mailpit при запуске только базовой конфигурации не означает ошибку сборки; не удаляйте его автоматически. Для прямого SMTP-запуска параметры и доверие сертификату задаются отдельно.

## Production и CI/CD

```mermaid
flowchart LR
    G[GitHub: main] --> A[GitHub Actions]
    A --> R[GHCR: образы с тегом SHA]
    R --> E[AWS EC2: получение новой версии]
    E --> H[Проверка работоспособности]
```

В `.github/workflows/build.yml` подтверждены триггеры push в `main` и ручной запуск, сборка двух Docker-образов и публикация в GHCR с тегом `${{ github.sha }}`. Сам workflow не содержит запуска тестов и команд SSH на EC2. Поэтому тесты выполняются до push. По описанию действующей инфраструктуры EC2 отдельно получает новую версию, проверяет её и предусматривает откат; механизм на хосте не содержится в предоставленных исходниках и требует независимой проверки.

Клиентский Dockerfile: Node.js build → Nginx со статической сборкой. Серверный Dockerfile: Node.js build, удаление dev-зависимостей, перенос только production-зависимостей и `dist/`, запуск от пользователя `node`. Серверные тесты не копируются в build-стадию. Production-конфигурация должна использовать HTTPS, приватный S3, IAM Role с минимальными правами и закрытую БД. Настройки доверенных прокси определяются реальной сетевой схемой, а не копируются из примера без проверки.

Перед публикацией: [проверки](testing.md), `git status --short`, просмотр diff, подтверждение изменения и push. После push: проверить GitHub Actions, соответствие SHA образов активной версии на EC2, доступность API и пользовательские сценарии. Не считать успешную сборку образов доказательством завершённого деплоя.

Ссылки: [репозиторий](https://github.com/DofaminOY/ichgram-typescript), [GitHub Actions](https://github.com/DofaminOY/ichgram-typescript/actions). Адрес production, значения переменных, пароли и детали доступа хранятся отдельно от публичной документации. Состояние AWS и SMTP, настройки S3 lifecycle, резервное копирование БД и откат не подтверждены текущим локальным аудитом.
