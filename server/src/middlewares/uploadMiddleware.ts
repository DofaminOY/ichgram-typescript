import multer from "multer";
const limit = Number(process.env.MAX_UPLOAD_BYTES ?? 5242880);
// Не подключать к маршрутам до проверки сигнатуры файла и фактического MIME.
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: limit, files: 1 } });
