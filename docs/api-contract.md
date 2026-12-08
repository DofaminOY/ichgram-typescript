# REST API и Socket.IO

[К README](../README.md) · [Архитектура](architecture.md)

Префикс REST: `/api`. Ниже перечислены маршруты из `server/src/app.ts` и `server/src/routes/`. Это справочник действующей реализации, не полная OpenAPI-спецификация. Точный состав DTO и валидации определяется контроллерами, валидаторами и тестами.

Успех обычно возвращается как `{ "data": ... }`, для списков может присутствовать `meta`. Ошибка обычно имеет формат `{ "error": { "code": "...", "message": "...", "fields": ... } }`. Маршрут выдачи S3-медиа возвращает перенаправление или 404 без обычной JSON-оболочки. Для защищённых запросов используется `Authorization: Bearer <access-token>`.

| Метод | Путь (после `/api`) | Назначение |
| --- | --- | --- |
| GET | `/health` | Проверка HTTP-сервера, без запроса к БД |
| POST | `/auth/register` | Регистрация |
| POST | `/auth/login` | Вход |
| GET | `/auth/me` | Текущий пользователь |
| POST | `/auth/refresh` | Восстановление сессии |
| POST | `/auth/logout` | Выход и отзыв сессии |
| POST | `/auth/forgot-password` | Запрос письма восстановления |
| POST | `/auth/reset-password` | Новый пароль по токену |
| GET | `/users/:userId` | Профиль |
| PATCH | `/users/me` | Редактирование своего профиля/аватара |
| GET | `/users/:userId/posts` | Публикации автора |
| PUT / DELETE | `/users/:userId/follow` | Подписка / отписка |
| GET | `/users/:userId/followers` | Подписчики |
| GET | `/users/:userId/following` | Подписки |
| GET | `/search/users` | Поиск пользователей (`q`, `page`, `limit`) |
| GET / POST | `/posts` | Лента / создание публикации |
| GET | `/posts/explore` | Случайная выборка публикаций |
| GET / PATCH / DELETE | `/posts/:postId` | Просмотр / изменение / удаление |
| PUT / DELETE | `/posts/:postId/like` | Добавление / снятие лайка |
| GET | `/posts/:postId/likes` | Список поставивших лайк |
| GET / POST | `/posts/:postId/comments` | Список / создание комментария |
| GET / PATCH / DELETE | `/posts/:postId/comments/:commentId` | Чтение / изменение / удаление комментария |
| PUT / DELETE | `/posts/:postId/comments/:commentId/like` | Установка / снятие лайка комментария |
| GET / POST | `/stories` | Доступные истории / создание |
| GET / DELETE | `/stories/:storyId` | Просмотр / удаление истории |
| PUT | `/stories/:storyId/view` | Отметка просмотра |
| GET | `/notifications` | Уведомления |
| GET | `/notifications/unread-count` | Число непрочитанных |
| PATCH | `/notifications/read-all` | Прочитать все |
| PATCH | `/notifications/:id/read` | Прочитать одно |
| GET | `/messages/conversations` | Список диалогов |
| GET | `/messages/unread-count` | Число непрочитанных сообщений |
| PUT | `/messages/:userId/read` | Отметить сообщения прочитанными |
| GET / POST / DELETE | `/messages/:userId` | История / отправка / удаление диалога |
| GET | `/media/:kind/:ownerId/:file` | Выдача актуальной ссылки на пост или аватар в S3 |

Профили, публикации автора и списки подписчиков доступны публично (профили и публикации автора поддерживают необязательную авторизацию). Операции с лентой, постами, реакциями, историями, поиском, уведомлениями и перепиской требуют JWT. Изменение данных ограничивается правами пользователя. Публичный маршрут медиа не выдаёт Stories.

## Форматы запросов и ограничения

- Регистрация: JSON `email`, `username`, `fullName`, `password`. Вход: `identifier` (email или username), `password`. Пароль регистрации — 8–72 байта UTF-8, не обрезается по краям.
- Refresh и logout: cookie сессии и `X-Session-Request: 1`. Для обновления явной активности refresh принимает `active` и `sessionId`.
- Создание публикации и истории: multipart FormData, поле файла `image`. Подпись публикации `caption` — до 2200 символов. Изменение аватара: multipart `profile_image`, удаление — `remove_profile_image=true`.
- Комментарии: `text` от 1 до 1000 символов; при создании ответа — `replyToCommentId`. Изменение/удаление контролируется авторством и правилами контроллера.
- Обычная пагинация ленты, поиска и уведомлений: `page` (по умолчанию 1), `limit` (20, максимум 50). Explore поддерживает `limit` и исключение уже показанных идентификаторов. Уведомления с `includePreviews=true` ограничены 8 элементами.
- Восстановление пароля: одноразовый токен на 15 минут; при отсутствии SMTP сервер возвращает 503, при превышении лимита — 429 с `Retry-After`. Не подтверждается существование аккаунта.

## Реакции и превью комментариев

`GET /posts` дополнительно возвращает `previewComment` для каждого поста (`null`, если нет корневых комментариев). Поля: `id`, `text`, `createdAt`, публичные `author.id`, `author.username`, `author.fullName` (либо `author: null`), `likesCount`, `isLiked`. Рейтинг: число реакций, дата создания, ObjectId, все по убыванию. Ответы в рейтинг не входят. Список и отдельный комментарий содержат `likesCount` и `isLiked`. PUT и DELETE реакции идемпотентны, пользователь берётся только из сессии JWT; ответ содержит `commentId`, `likesCount`, `isLiked`, `commentsCount`, `previewComment`. Создание, изменение и удаление комментария сохраняют прежние поля и добавляют `commentsCount`, `previewComment`. Счётчик включает ответы. Уведомления о лайках комментариев не создаются.

## Socket.IO

Клиент подключается с `auth: { token }`. Сервер проверяет JWT и сессию, идентификатор отправителя получает из сессии, а не из доверенного поля клиента.

| Событие | Направление | Назначение |
| --- | --- | --- |
| `sendMessage` | Клиент → сервер | Отправка сообщения с подтверждением (ack) |
| `receiveMessage` | Сервер → участники | Получение нового сообщения |
| `notificationsChanged` | Сервер → получатель | Сигнал обновить данные уведомлений |

История и счётчики доступны также через REST; события не заменяют постоянное хранение. При отзыве/истечении сессии соединение закрывается. Для точных форм payload см. `server/src/services/messageService.ts`, `server/src/sockets/registerSocketHandlers.ts` и `client/src/api/`.
