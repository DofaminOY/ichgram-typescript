import { loadEnv } from "./config/env.js";
import { connectToDatabase } from "./config/db.js";
import { createApp } from "./app.js";

// Сначала проверяем конфигурацию, затем подключаем базу и запускаем сервер.
const env = loadEnv();
await connectToDatabase(env.MONGO_URL);
const app = createApp(env.CLIENT_URL);
// Выводим адрес сервера только после начала прослушивания порта.
app.listen(env.PORT, () => {
    console.info(`ICHgram API: http://localhost:${env.PORT}/api/health`);
});
