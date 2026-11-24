import { loadEnv } from "./config/env.js";
import { connectToDatabase } from "./config/db.js";
import { storyModel } from "./models/storyModel.js";
import { createApp } from "./app.js";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { registerSocketHandlers } from "./sockets/registerSocketHandlers.js";

// Сначала проверяем конфигурацию, затем подключаем базу и запускаем сервер.
const env = loadEnv();
await connectToDatabase(env.MONGO_URL);
// Индекс TTL должен существовать даже при отключённом autoIndex.
await storyModel.createIndexes();
const app = createApp(env.CLIENT_URL);
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: env.CLIENT_URL } });
registerSocketHandlers(io);
app.set("socketIo", io);
// Выводим адрес сервера только после начала прослушивания порта.
httpServer.listen(env.PORT, () => {
    console.info(`ICHgram API: http://localhost:${env.PORT}/api/health`);
});
