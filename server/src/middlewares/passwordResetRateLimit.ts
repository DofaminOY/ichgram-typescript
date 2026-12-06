import type { RequestHandler } from "express";

/** Ограничивает частоту запросов в одном процессе. Не доверяет заголовкам X-Forwarded-For. */
export function passwordResetRateLimit(limit: number): RequestHandler {
    const buckets = new Map<string, { count: number; expiresAt: number }>();
    const windowMs = 15 * 60 * 1000;
    let nextCleanup = 0;
    return (req, res, next) => {
        const now = Date.now();
        if (now >= nextCleanup) {
            for (const [key, bucket] of buckets) if (bucket.expiresAt <= now) buckets.delete(key);
            nextCleanup = now + 60_000;
        }
        const key = req.ip ?? req.socket.remoteAddress ?? "unknown";
        let bucket = buckets.get(key);
        if (!bucket || bucket.expiresAt <= now) {
            if (!bucket && buckets.size >= 10_000) {
                res.status(429)
                    .set("Retry-After", "60")
                    .json({ error: { code: "RATE_LIMITED", message: "Try again later" } });
                return;
            }
            bucket = { count: 0, expiresAt: now + windowMs };
            buckets.set(key, bucket);
        }
        if (bucket.count >= limit) {
            res.status(429)
                .set("Retry-After", String(Math.ceil((bucket.expiresAt - now) / 1000)))
                .json({
                    error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." },
                });
            return;
        }
        bucket.count++;
        next();
    };
}
