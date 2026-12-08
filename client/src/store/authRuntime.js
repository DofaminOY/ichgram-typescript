import { authApi } from "../api/authApi";
import { configureSessionRecovery } from "../api/httpClient";
import { emptySession, phaseChanged, selectSession, sessionApplied } from "./authSlice";

const CHECK_MS = 30000;
const IDLE_MS = 60 * 60 * 1000;
const SIGNAL_KEY = "ichgram:session-change";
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

/** Таймеры, Promise и слушатели принадлежат конкретному store, а не его данным. */
export function createAuthRuntime() {
    let store;
    let generation = 0;
    let inFlight = null;
    let pendingActivity = 0;
    let lastActivityRequest = 0;
    let loggingOut = false;
    let alive = false;

    /** Обновляет единственный источник состояния авторизации. */
    function apply(next, nextPhase = "ready") {
        if (alive) store.dispatch(sessionApplied({ session: next, phase: nextPhase }));
    }

    /** Объединяет параллельные refresh-запросы; старые ответы не меняют новую сессию. */
    function sync() {
        if (loggingOut) return Promise.resolve(null);
        if (inFlight) return inFlight;
        const revision = generation;
        const previous = selectSession(store.getState());
        const activityAt = pendingActivity;
        const active = Boolean(
            previous.token && activityAt && Date.now() - activityAt <= CHECK_MS * 2,
        );
        pendingActivity = 0;
        if (active) lastActivityRequest = Date.now();
        const request = authApi
            .refresh(previous.token, active, previous.sessionId)
            .then((result) => {
                if (revision !== generation) return null;
                if (previous.sessionId && previous.sessionId !== result.sessionId)
                    pendingActivity = 0;
                const current = selectSession(store.getState());
                apply({
                    user:
                        current.sessionId === result.sessionId && current.user !== previous.user
                            ? current.user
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
                if (revision !== generation) return null;
                if (error.status === 401) {
                    pendingActivity = 0;
                    apply(emptySession);
                } else {
                    if (active) pendingActivity = Math.max(pendingActivity, activityAt);
                    // Сбой сети не означает выход: скрываем закрытый UI, если срок уже истёк.
                    if (
                        !previous.token ||
                        (previous.idleDeadline && Date.now() >= previous.idleDeadline)
                    ) {
                        if (alive) store.dispatch(phaseChanged("unavailable"));
                    }
                }
                return null;
            })
            .finally(() => {
                if (inFlight === request) inFlight = null;
            });
        inFlight = request;
        return request;
    }

    /** Использует обновлённый JWT только для той же сессии, чтобы не повторить запрос другого аккаунта. */
    async function recover(oldToken) {
        const sid = tokenSessionId(oldToken);
        const current = selectSession(store.getState());
        if (!sid || sid !== current.sessionId || loggingOut) return null;
        if (current.token !== oldToken) return current.token;
        const result = await sync();
        return result?.sessionId === sid ? result.token : null;
    }

    /** Сохраняет вход или обновлённый профиль без записи JWT в localStorage. */
    function setSession(user, token) {
        const sid = tokenSessionId(token);
        const current = selectSession(store.getState());
        const isNew = !current.token || current.sessionId !== sid;
        if (isNew) {
            generation++;
            inFlight = null;
            pendingActivity = 0;
            lastActivityRequest = 0;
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
                : { ...current, user },
        );
        if (isNew) notifyTabs();
    }

    /** Выходит только после подтверждения от сервера; при ошибке позволяет повторить. */
    async function clearSession() {
        if (loggingOut) return;
        loggingOut = true;
        const revision = ++generation;
        const sessionId = selectSession(store.getState()).sessionId;
        inFlight = null;
        pendingActivity = 0;
        try {
            await authApi.logout();
            // Ответ выхода не должен очищать сессию, появившуюся после начала запроса.
            if (revision === generation) {
                apply(emptySession);
                notifyTabs();
            }
        } finally {
            loggingOut = false;
            // Перезапуск или сигнал другой вкладки могли отложить проверку до завершения выхода.
            if (
                alive &&
                revision !== generation &&
                selectSession(store.getState()).sessionId === sessionId
            ) {
                void sync();
            }
        }
    }

    function start() {
        alive = true;
        const disconnectRecovery = configureSessionRecovery(recover);
        void sync();
        // Опрос сам по себе не продлевает сессию, даже в открытой вкладке.
        const timer = setInterval(() => {
            if (selectSession(store.getState()).token || pendingActivity) void sync();
        }, CHECK_MS);
        const onActivity = (event) => {
            if (
                !event.isTrusted ||
                document.visibilityState !== "visible" ||
                !selectSession(store.getState()).token ||
                loggingOut
            )
                return;
            pendingActivity = Date.now();
            if (Date.now() - lastActivityRequest >= CHECK_MS) void sync();
        };
        const onVisible = () => {
            if (document.visibilityState === "visible") void sync();
        };
        const onSignal = (event) => {
            if (event.key !== SIGNAL_KEY) return;
            // Отбрасываем ответы, начатые до смены сессии в соседней вкладке.
            generation++;
            inFlight = null;
            pendingActivity = 0;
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
            alive = false;
            // Следующий запуск не должен использовать запрос предыдущего жизненного цикла.
            generation++;
            inFlight = null;
            pendingActivity = 0;
            disconnectRecovery();
            clearInterval(timer);
            events.forEach((name) => window.removeEventListener(name, onActivity, true));
            window.removeEventListener("storage", onSignal);
            window.removeEventListener("online", sync);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }

    /** После смены пароля проверяет текущую сессию и уведомляет другие вкладки. */
    function recheckSession() {
        notifyTabs();
        if (!selectSession(store.getState()).token || loggingOut) return;
        generation++;
        inFlight = null;
        pendingActivity = 0;
        void sync();
    }

    function staySignedIn() {
        pendingActivity = Date.now();
        return sync();
    }

    return {
        attach(nextStore) {
            store = nextStore;
        },
        start,
        sync,
        setSession,
        clearSession,
        recheckSession,
        staySignedIn,
    };
}

// Thunk middleware передаёт экземпляр сервиса, не помещая его в Redux state.
export const startSession =
    () =>
    (_dispatch, _getState, { authRuntime }) =>
        authRuntime.start();
export const refreshSession =
    () =>
    (_dispatch, _getState, { authRuntime }) =>
        authRuntime.sync();
export const saveSession =
    (user, token) =>
    (_dispatch, _getState, { authRuntime }) =>
        authRuntime.setSession(user, token);
export const endSession =
    () =>
    (_dispatch, _getState, { authRuntime }) =>
        authRuntime.clearSession();
export const checkSession =
    () =>
    (_dispatch, _getState, { authRuntime }) =>
        authRuntime.recheckSession();
export const extendSession =
    () =>
    (_dispatch, _getState, { authRuntime }) =>
        authRuntime.staySignedIn();
