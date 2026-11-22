import type { Server, Socket } from "socket.io";
import { verifyAccessToken } from "../config/jwt.js";
import { sendPrivateMessage } from "../services/messageService.js";
import { userModel } from "../models/userModel.js";

/** Подключает защищённый чат: ID отправителя берётся только из JWT. */
export function registerSocketHandlers(io: Server): void {
    io.use(async (socket: Socket, next) => {
        try {
            const token: unknown = socket.handshake.auth?.token;
            const userId = typeof token === "string" ? verifyAccessToken(token) : null;
            if (!userId || !await userModel.exists({ _id: userId })) {
                next(new Error("UNAUTHORIZED"));
                return;
            }
            socket.data.userId = userId;
            next();
        } catch {
            next(new Error("UNAUTHORIZED"));
        }
    });

    io.on("connection", (socket: Socket) => {
        const senderId: string = socket.data.userId as string;
        socket.join(`user:${senderId}`);
        socket.on("sendMessage", async (payload: unknown, ack?: (response: unknown) => void) => {
            try {
                const result = await sendPrivateMessage(senderId, payload);
                if (!result.ok) {
                    ack?.({ ok: false, error: { code: result.code, message: result.message } });
                    return;
                }
                if (result.isNew) {
                    io.to(`user:${senderId}`).to(`user:${result.message.recipientId}`)
                        .emit("receiveMessage", result.message);
                }
                ack?.({ ok: true, message: result.message });
            } catch {
                ack?.({ ok: false, error: { code: "INTERNAL_ERROR", message: "Could not send message" } });
            }
        });
    });
}
