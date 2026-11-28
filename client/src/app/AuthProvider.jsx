import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authApi } from "../api/authApi";
import { configureSessionRecovery } from "../api/httpClient";
import styles from "./AuthProvider.module.css";

export const AuthContext = createContext(null);
const CHECK_MS = 30000;
const IDLE_MS = 60 * 60 * 1000;
const WARNING_MS = 2 * 60 * 1000;
const SIGNAL_KEY = "ichgram:session-change";
const EMPTY = {
    user: null,
    token: null,
    sessionId: null,
    idleDeadline: null,
    remainingMs: Infinity,
    absoluteRemainingMs: Infinity,
};

/** Извлекает sid только для сопоставления запросов, не для проверки подлинности JWT. */
function tokenSessionId(token) {
    try {
        const payload = token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
        return JSON.parse(atob(payload)).sid ?? null;
    } catch {
        return null;
    }
}

/** Передаёт вкладкам только уведомление, без токенов и пользовательских данных. */
function notifyTabs() {
    try {
        localStorage.setItem(SIGNAL_KEY, `${Date.now()}:${Math.random()}`);
    } catch {
        /* Без storage синхронизация продолжится при следующем запросе к серверу. */
    }
}

/** Восстанавливает сессию, хранит access JWT в памяти и контролирует неактивность. */
export function AuthProvider({ children }) {
    const [session, setState] = useState(EMPTY);
    const [phase, setPhase] = useState("restoring");
    const current = useRef(EMPTY);
    const generation = useRef(0);
    const inFlight = useRef(null);
    const pendingActivity = useRef(0);
    const lastActivityRequest = useRef(0);
    const loggingOut = useRef(false);
    const alive = useRef(false);

    /** Обновляет состояние и синхронную ссылку для API-запросов. */
    const apply = useCallback((next, nextPhase = "ready") => {
        current.current = next;
        if (alive.current) {
            setState(next);
            setPhase(nextPhase);
        }
    }, []);

    /** Объединяет параллельные refresh-запросы; старые ответы не меняют новую сессию. */
    const sync = useCallback(() => {
        if (loggingOut.current) return Promise.resolve(null);
        if (inFlight.current) return inFlight.current;
        const revision = generation.current;
        const previous = current.current;
        const activityAt = pendingActivity.current;
        const active = Boolean(
            previous.token && activityAt && Date.now() - activityAt <= CHECK_MS * 2,
        );
        pendingActivity.current = 0;
        if (active) lastActivityRequest.current = Date.now();
        const request = authApi
            .refresh(previous.token, active, previous.sessionId)
            .then((result) => {
                if (revision !== generation.current) return null;
                if (previous.sessionId && previous.sessionId !== result.sessionId)
                    pendingActivity.current = 0;
                apply({
                    user:
                        current.current.sessionId === result.sessionId &&
                        current.current.user !== previous.user
                            ? current.current.user
                            : result.user,
                    token: result.token,
                    sessionId: result.sessionId,
                    // Используем серверное время, чтобы часы устройства не влияли на срок сессии.
                    idleDeadline: Date.now() + Math.max(0, result.idleExpiresAt - result.serverNow),
                    remainingMs: Math.max(0, result.idleExpiresAt - result.serverNow),
                    absoluteRemainingMs: Math.max(0, result.expiresAt - result.serverNow),
                });
                return result;
            })
            .catch((error) => {
                if (revision !== generation.current) return null;
                if (error.status === 401) {
                    pendingActivity.current = 0;
                    apply(EMPTY);
                } else {
                    if (active)
                        pendingActivity.current = Math.max(pendingActivity.current, activityAt);
                    // Сбой сети не означает выход: скрываем закрытый UI, если срок уже истёк.
                    if (
                        !previous.token ||
                        (previous.idleDeadline && Date.now() >= previous.idleDeadline)
                    ) {
                        if (alive.current) setPhase("unavailable");
                    }
                }
                return null;
            })
            .finally(() => {
                if (inFlight.current === request) inFlight.current = null;
            });
        inFlight.current = request;
        return request;
    }, [apply]);

    /** Использует обновлённый JWT только для той же сессии, чтобы не повторить запрос другого аккаунта. */
    const recover = useCallback(
        async (oldToken) => {
            const sid = tokenSessionId(oldToken);
            if (!sid || sid !== current.current.sessionId || loggingOut.current) return null;
            if (current.current.token !== oldToken) return current.current.token;
            const result = await sync();
            return result?.sessionId === sid ? result.token : null;
        },
        [sync],
    );

    /** Сохраняет вход или обновлённый профиль без записи JWT в localStorage. */
    const setSession = useCallback(
        (user, token) => {
            const sid = tokenSessionId(token);
            const isNew = !current.current.token || current.current.sessionId !== sid;
            if (isNew) {
                generation.current++;
                inFlight.current = null;
                pendingActivity.current = 0;
                lastActivityRequest.current = 0;
            }
            apply(
                isNew
                    ? {
                          user,
                          token,
                          sessionId: sid,
                          idleDeadline: Date.now() + IDLE_MS,
                          remainingMs: IDLE_MS,
                          absoluteRemainingMs: 7 * 24 * IDLE_MS,
                      }
                    : { ...current.current, user },
            );
            if (isNew) notifyTabs();
        },
        [apply],
    );

    /** Выходит только после подтверждения от сервера; при ошибке позволяет повторить. */
    const clearSession = useCallback(async () => {
        if (loggingOut.current) return;
        loggingOut.current = true;
        generation.current++;
        inFlight.current = null;
        pendingActivity.current = 0;
        try {
            await authApi.logout();
            apply(EMPTY);
            notifyTabs();
        } finally {
            loggingOut.current = false;
        }
    }, [apply]);

    useEffect(() => {
        alive.current = true;
        const disconnectRecovery = configureSessionRecovery(recover);
        void sync();
        // Опрос сам по себе не продлевает сессию, даже в открытой вкладке.
        const timer = setInterval(() => {
            if (current.current.token || pendingActivity.current) void sync();
        }, CHECK_MS);
        const onActivity = (event) => {
            if (
                !event.isTrusted ||
                document.visibilityState !== "visible" ||
                !current.current.token ||
                loggingOut.current
            )
                return;
            pendingActivity.current = Date.now();
            if (Date.now() - lastActivityRequest.current >= CHECK_MS) void sync();
        };
        const onVisible = () => {
            if (document.visibilityState === "visible") void sync();
        };
        const onSignal = (event) => {
            if (event.key !== SIGNAL_KEY) return;
            // Отбрасываем ответы, начатые до смены сессии в соседней вкладке.
            generation.current++;
            inFlight.current = null;
            pendingActivity.current = 0;
            void sync();
        };
        const events = ["pointerdown", "keydown", "wheel", "touchstart"];
        events.forEach((name) =>
            window.addEventListener(name, onActivity, { passive: true, capture: true }),
        );
        window.addEventListener("storage", onSignal);
        window.addEventListener("online", sync);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            alive.current = false;
            disconnectRecovery();
            clearInterval(timer);
            events.forEach((name) => window.removeEventListener(name, onActivity, true));
            window.removeEventListener("storage", onSignal);
            window.removeEventListener("online", sync);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [recover, sync]);

    /** После смены пароля проверяет текущую сессию и уведомляет другие вкладки. */
    const recheckSession = useCallback(() => {
        notifyTabs();
        if (!current.current.token || loggingOut.current) return;
        generation.current++;
        inFlight.current = null;
        pendingActivity.current = 0;
        void sync();
    }, [sync]);

    const value = useMemo(
        () => ({ user: session.user, token: session.token, setSession, clearSession, recheckSession }),
        [session.user, session.token, setSession, clearSession, recheckSession],
    );
    const warning = phase === "ready" && session.token && session.remainingMs <= WARNING_MS;
    const absoluteWarning = session.absoluteRemainingMs <= WARNING_MS;

    return (
        <AuthContext.Provider value={value}>
            {phase === "restoring" ? (
                <p className={styles.status} role="status">
                    Restoring session...
                </p>
            ) : phase === "unavailable" ? (
                <div className={styles.status} role="alert">
                    <p>Could not verify your session. Check your connection.</p>
                    <button type="button" onClick={() => void sync()}>
                        Retry
                    </button>
                </div>
            ) : (
                <div key={session.sessionId ?? "guest"} className={styles.content}>
                    {children}
                </div>
            )}
            {warning && (
                <div className={styles.warning} role="status">
                    {absoluteWarning
                        ? "Your session will expire soon. You will need to sign in again."
                        : "Your session is about to expire. Stay active to continue."}
                    {!absoluteWarning && (
                        <button
                            type="button"
                            onClick={() => {
                                pendingActivity.current = Date.now();
                                void sync();
                            }}
                        >
                            Stay signed in
                        </button>
                    )}
                </div>
            )}
        </AuthContext.Provider>
    );
}
