import type { Server, Socket } from "socket.io";
import { validateSessionToken } from "../services/sessionService.js";
import { sendPrivateMessage } from "../services/messageService.js";

/** Подключает защищённый чат: ID отправителя берётся только из JWT. */
export function registerSocketHandlers(io: Server): void {
    io.use(async (socket: Socket, next) => {
        try {
            const token: unknown = socket.handshake.auth?.token;
            const claims = typeof token === "string" ? await validateSessionToken(token) : null;
            if (!claims) {
                next(new Error("UNAUTHORIZED"));
                return;
            }
            socket.data.userId = claims.userId;
            socket.data.token = token;
            socket.data.sessionId = claims.sessionId;
            next();
        } catch {
            next(new Error("UNAUTHORIZED"));
        }
    });

    io.on("connection", (socket: Socket) => {
        const senderId: string = socket.data.userId as string;
        socket.join(`user:${senderId}`);
        socket.join(`session:${socket.data.sessionId as string}`);
        const token = socket.data.token as string;
        // Контролируем сессию открытого сокета; heartbeat не считается активностью.
        let checking = false;
        const timer = setInterval(() => {
            if (checking) return;
            checking = true;
            void validateSessionToken(token)
                .then((claims) => {
                    if (!claims) socket.disconnect(true);
                })
                .catch(() => socket.disconnect(true))
                .finally(() => {
                    checking = false;
                });
        }, 5000);
        socket.once("disconnect", () => clearInterval(timer));
        socket.on("sendMessage", async (payload: unknown, ack?: (response: unknown) => void) => {
            try {
                if (!(await validateSessionToken(token))) {
                    ack?.({
                        ok: false,
                        error: { code: "UNAUTHORIZED", message: "Session expired" },
                    });
                    socket.disconnect(true);
                    return;
                }
                const result = await sendPrivateMessage(senderId, payload);
                if (!result.ok) {
                    ack?.({ ok: false, error: { code: result.code, message: result.message } });
                    return;
                }
                if (result.isNew) {
                    io.to(`user:${senderId}`)
                        .to(`user:${result.message.recipientId}`)
                        .emit("receiveMessage", result.message);
                }
                ack?.({ ok: true, message: result.message });
            } catch {
                ack?.({
                    ok: false,
                    error: { code: "INTERNAL_ERROR", message: "Could not send message" },
                });
            }
        });
    });
}
