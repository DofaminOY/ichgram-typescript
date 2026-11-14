import { httpClient } from "./httpClient";
// Транспортный модуль: реальные методы и DTO появятся при реализации функции.
/** Хранит будущие вызовы API; текущий метод нужен только для проверки соединения. */
export const notificationsApi = {
    /** Отправляет пробный запрос к заглушке API; реальный метод ещё не реализован. */
    checkConnection: () => httpClient("/notifications"),
};
