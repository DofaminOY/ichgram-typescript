import { io } from "socket.io-client";

const socketUrl = import.meta.env.VITE_SOCKET_URL ?? "http://localhost:5000";

/** Создаёт одно защищённое соединение чата на время жизни страницы. */
export function connectChat(token) {
    return io(socketUrl, {
        auth: { token },
        transports: ["websocket", "polling"],
        reconnectionAttempts: 5,
    });
}
