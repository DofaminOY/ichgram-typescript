import nodemailer from "nodemailer";

export type PasswordResetMailer = (email: string, link: string) => Promise<void>;

/** Формирует ссылку только из доверенной конфигурации, а не из HTTP Host. */
export function createPasswordResetLink(token: string): string {
    const url = new URL(process.env.CLIENT_URL ?? "http://localhost:5173");
    if (
        url.username ||
        url.password ||
        (url.protocol !== "https:" &&
            !(
                url.protocol === "http:" &&
                process.env.NODE_ENV !== "production" &&
                ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
            ))
    ) {
        throw new Error("Invalid CLIENT_URL for password reset");
    }
    const link = new URL("/reset-password/new", url.origin);
    // Фрагмент не отправляется HTTP-серверу и не попадает в обычные access logs.
    link.hash = new URLSearchParams({ token }).toString();
    return link.toString();
}

/** Без SMTP не имитируем отправку: возвращаем отсутствие конфигурации. */
export function configuredPasswordResetMailer(): PasswordResetMailer | null {
    const host = process.env.SMTP_HOST?.trim();
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS;
    const from = process.env.SMTP_FROM?.trim();
    const secureValue = process.env.SMTP_SECURE ?? "false";
    const secure = secureValue === "true";
    const port = Number(process.env.SMTP_PORT ?? (secure ? "465" : "587"));
    if (
        !host ||
        !user ||
        !pass ||
        !from ||
        /[\r\n]/.test(from) ||
        !["true", "false"].includes(secureValue) ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535
    )
        return null;
    return async (email, link) => {
        const transport = nodemailer.createTransport({
            host,
            port,
            secure,
            requireTLS: !secure,
            auth: { user, pass },
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 20_000,
        });
        try {
            const result = await transport.sendMail({
                from,
                to: email,
                subject: "Reset your ICHgram password",
                text: `To choose a new password, open this link within 15 minutes:\n\n${link}\n\nIf you did not request this, ignore this email.`,
                disableFileAccess: true,
                disableUrlAccess: true,
            });
            if (!result.accepted.length) throw new Error("SMTP rejected recipient");
        } finally {
            transport.close();
        }
    };
}
