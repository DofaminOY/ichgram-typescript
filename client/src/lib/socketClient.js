import { io } from "socket.io-client";

const socketUrl = import.meta.env.VITE_SOCKET_URL ?? "http://localhost:5000";
const connections = new Map();

/** Один сокет на access token для оболочки и страницы чата. */
export function connectChat(token) {
    let entry = connections.get(token);
    if (!entry) {
        entry = {
            socket: io(socketUrl, {
                auth: { token },
                transports: ["websocket", "polling"],
                reconnectionAttempts: 5,
            }),
            users: 0,
        };
        connections.set(token, entry);
    }
    entry.users += 1;
    return entry.socket;
}

/** Отключает сокет только когда последний подписчик покинул оболочку. */
export function releaseChat(token, socket) {
    const entry = connections.get(token);
    if (!entry || entry.socket !== socket) return;
    entry.users -= 1;
    if (entry.users === 0) {
        connections.delete(token);
        socket.disconnect();
    }
}

// Сигнал обновления после успешной REST-отметки, даже без соединения Socket.io.
export const MESSAGES_READ_EVENT = "ichgram:messages-read";
