import type { Request } from "express";
import type { Server } from "socket.io";

/** Сигнал только владельцу уведомлений; клиент сам перечитывает счётчик. */
export function notifyNotificationsChanged(req: Request, recipientId: string): void {
    const io = req.app.get("socketIo") as Server | undefined;
    io?.to(`user:${recipientId}`).emit("notificationsChanged");
}
