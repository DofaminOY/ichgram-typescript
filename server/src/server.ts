import { loadMediaConfig } from "./services/mediaStorageService.js";
import { loadEnv } from "./config/env.js";
import { connectToDatabase } from "./config/db.js";
import { storyModel } from "./models/storyModel.js";
import { reconcileReactionNotifications } from "./services/reactionNotificationService.js";
import { messageModel } from "./models/messageModel.js";
import { deletedMessageReceiptModel } from "./models/deletedMessageReceiptModel.js";
import { scheduleDeletedMessagePurge } from "./services/conversationDeletionService.js";
import { commentLikeModel } from "./models/commentLikeModel.js";
import { likeModel } from "./models/likeModel.js";
import { followModel } from "./models/followModel.js";
import { notificationModel } from "./models/notificationModel.js";
import { createApp } from "./app.js";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { registerSocketHandlers } from "./sockets/registerSocketHandlers.js";

// Сначала проверяем конфигурацию, затем подключаем базу и запускаем сервер.
const env = loadEnv();
loadMediaConfig();
await connectToDatabase(env.MONGO_URL);
// Индекс TTL должен существовать даже при отключённом autoIndex.
await storyModel.createIndexes();
// Уникальные индексы связей и очистка старых уведомлений до приёма запросов.
await Promise.all([
    likeModel.createIndexes(),
    commentLikeModel.createIndexes(),
    followModel.createIndexes(),
    notificationModel.createIndexes(),
    messageModel.createIndexes(),
    deletedMessageReceiptModel.createIndexes(),
]);
await scheduleDeletedMessagePurge();
const removedNotices = await reconcileReactionNotifications();
console.info(`Reaction notifications reconciled: ${removedNotices} legacy/stale records removed`);
const app = createApp(env.CLIENT_URL, env.TRUST_PROXY_HOPS);
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: env.CLIENT_URL } });
registerSocketHandlers(io);
app.set("socketIo", io);
// Выводим адрес сервера только после начала прослушивания порта.
httpServer.listen(env.PORT, () => {
    console.info(`ICHgram API: http://localhost:${env.PORT}/api/health`);
});
