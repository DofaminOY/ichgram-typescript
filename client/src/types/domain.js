/**
 * Описывает публичные данные пользователя без email и хеша пароля.
 * @typedef {Object} SafeUser
 * @property {string} id
 * @property {string} username
 * @property {string} fullName
 * @property {string} bio
 * @property {string|null} website
 * @property {string|null} profileImage
 */

/**
 * Описывает данные публикации, возвращаемые API.
 * @typedef {Object} Post
 * @property {string} id
 * @property {SafeUser} author
 * @property {string} caption
 * @property {string} image
 * @property {string} createdAt
 * @property {boolean} [isLiked]
 * @property {boolean} [isOwner]
 */

/**
 * Описывает комментарий к публикации.
 * @typedef {{ id: string, author: SafeUser, postId: string, text: string, createdAt: string, editedAt: string|null, parentCommentId: string|null, replyTo: {id: string, username: string}|null }} Comment
 */

/**
 * Описывает уведомление о лайке, комментарии или подписке.
 * @typedef {{ id: string, actor: SafeUser, type: "like" | "comment" | "follow" | "reply", postId?: string, readAt?: string | null, createdAt: string }} Notification
 */

export {};
