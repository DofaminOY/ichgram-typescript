import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), logout: vi.fn(), recovery: null }));
vi.mock("../../src/api/authApi", () => ({
    authApi: { refresh: mocks.refresh, logout: mocks.logout },
}));
vi.mock("../../src/api/httpClient", () => ({
    configureSessionRecovery(handler) {
        mocks.recovery = handler;
        return () => {
            if (mocks.recovery === handler) mocks.recovery = null;
        };
    },
}));
import { createAppStore } from "../../src/store/store";
import {
    startSession,
    refreshSession,
    saveSession,
    endSession,
    checkSession,
    extendSession,
} from "../../src/store/authRuntime";
import { emptySession } from "../../src/store/authSlice";
import { countReceived } from "../../src/store/unreadSlice";

const NOW = 1700000000000;
const MINUTE = 60000;
const SID_A = "aaaaaaaaaaaaaaaaaaaaaaaa";
const SID_B = "bbbbbbbbbbbbbbbbbbbbbbbb";
const SIGNAL = "ichgram:session-change";
const alice = { id: "alice", username: "alice" };
const bob = { id: "bob", username: "bob" };
// JWT здесь только имитирует формат sid; подпись проверяется в серверных тестах.
const token = (sid, suffix = "old") =>
    `header.${btoa(JSON.stringify({ sid })).replace(/=+$/, "")}.${suffix}`;
const restored = (sid = SID_A, user = alice, jwt = token(sid), overrides = {}) => ({
    user,
    token: jwt,
    sessionId: sid,
    serverNow: NOW,
    idleExpiresAt: NOW + 60 * MINUTE,
    expiresAt: NOW + 7 * 24 * 60 * MINUTE,
    ...overrides,
});
function deferred() {
    let resolve, reject;
    const promise = new Promise((ok, fail) => {
        resolve = ok;
        reject = fail;
    });
    return { promise, resolve, reject };
}
let store, stop;
const session = () => store.getState().auth.session;
const phase = () => store.getState().auth.phase;
const sync = () => store.dispatch(refreshSession());
const signal = (key = SIGNAL) => window.dispatchEvent(new StorageEvent("storage", { key }));
async function start(result = restored()) {
    mocks.refresh.mockResolvedValueOnce(result);
    stop = store.dispatch(startSession());
    await sync();
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    mocks.refresh.mockReset();
    mocks.logout.mockReset();
    mocks.recovery = null;
    localStorage.clear();
    store = createAppStore();
    stop = undefined;
});
afterEach(() => {
    stop?.();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
});

describe("authRuntime: восстановление и сроки сессии", () => {
    it("coalesces startup and parallel refresh calls into one request", async () => {
        const pending = deferred();
        mocks.refresh.mockReturnValue(pending.promise);
        stop = store.dispatch(startSession());
        const a = sync();
        const b = sync();
        expect(a).toBe(b);
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
        expect(mocks.refresh).toHaveBeenCalledWith(null, false, null);
        pending.resolve(restored());
        await Promise.all([a, b]);
        expect(phase()).toBe("ready");
    });
    it("derives both deadlines from server time rather than the client clock", async () => {
        await start(
            restored(SID_A, alice, token(SID_A), {
                serverNow: 1000,
                idleExpiresAt: 61000,
                expiresAt: 121000,
            }),
        );
        expect(session()).toMatchObject({
            idleDeadline: NOW + MINUTE,
            remainingMs: MINUTE,
            absoluteRemainingMs: 2 * MINUTE,
        });
    });
    it("clamps negative remaining intervals to zero", async () => {
        await start(
            restored(SID_A, alice, token(SID_A), { idleExpiresAt: NOW - 1, expiresAt: NOW - 1 }),
        );
        expect(session()).toMatchObject({
            idleDeadline: NOW,
            remainingMs: 0,
            absoluteRemainingMs: 0,
        });
    });
    it("does not extend idle time during background polling", async () => {
        await start();
        mocks.refresh.mockResolvedValue(restored());
        await vi.advanceTimersByTimeAsync(90000);
        expect(mocks.refresh).toHaveBeenCalledTimes(4);
        for (const call of mocks.refresh.mock.calls.slice(1))
            expect(call).toEqual([token(SID_A), false, SID_A]);
    });
    it("does not poll repeatedly for a signed-out user", async () => {
        mocks.refresh.mockRejectedValue({ status: 401 });
        stop = store.dispatch(startSession());
        await sync();
        await vi.advanceTimersByTimeAsync(90000);
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
        expect(session()).toEqual(emptySession);
    });
    it("ignores synthetic activity events", async () => {
        await start();
        mocks.refresh.mockClear();
        for (const name of ["pointerdown", "keydown", "wheel", "touchstart"])
            window.dispatchEvent(new Event(name));
        expect(mocks.refresh).not.toHaveBeenCalled();
    });
    it("sends explicit stay-signed-in activity only for the current session", async () => {
        await start();
        mocks.refresh.mockResolvedValue(restored());
        await store.dispatch(extendSession());
        expect(mocks.refresh).toHaveBeenLastCalledWith(token(SID_A), true, SID_A);
    });
    it("retries recent activity after a failed network request", async () => {
        await start();
        mocks.refresh.mockRejectedValueOnce({ status: 0 }).mockResolvedValueOnce(restored());
        await store.dispatch(extendSession());
        await sync();
        expect(mocks.refresh.mock.calls.slice(1)).toEqual([
            [token(SID_A), true, SID_A],
            [token(SID_A), true, SID_A],
        ]);
    });
    it("does not replay activity that is older than two polling intervals", async () => {
        await start();
        mocks.refresh.mockRejectedValueOnce({ status: 0 }).mockResolvedValueOnce(restored());
        await store.dispatch(extendSession());
        vi.setSystemTime(NOW + 61000);
        await sync();
        expect(mocks.refresh).toHaveBeenLastCalledWith(token(SID_A), false, SID_A);
    });
    it("preserves a still-valid session during a transient outage", async () => {
        await start();
        mocks.refresh.mockRejectedValueOnce({ status: 503 });
        await sync();
        expect(phase()).toBe("ready");
        expect(session().token).toBe(token(SID_A));
    });
    it("hides protected UI state when verification fails after the idle deadline", async () => {
        await start(restored(SID_A, alice, token(SID_A), { idleExpiresAt: NOW + 1000 }));
        vi.setSystemTime(NOW + 1001);
        mocks.refresh.mockRejectedValueOnce({ status: 0 });
        await sync();
        expect(phase()).toBe("unavailable");
        expect(session().token).toBe(token(SID_A));
    });
    it("clears private unread state when an established session receives 401", async () => {
        await start();
        store.dispatch(countReceived({ userId: alice.id, count: 8 }));
        mocks.refresh.mockRejectedValueOnce({ status: 401 });
        await sync();
        expect(session()).toEqual(emptySession);
        expect(store.getState().unreadMessages).toEqual({ userId: null, count: 0 });
    });
});

describe("authRuntime: изоляция аккаунтов и повтор запросов", () => {
    it("ignores a successful refresh started before a new login", async () => {
        await start();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const old = sync();
        store.dispatch(saveSession(bob, token(SID_B)));
        pending.resolve(restored());
        await old;
        expect(session()).toMatchObject({ user: bob, sessionId: SID_B });
    });
    it("ignores an obsolete 401 after another account logs in", async () => {
        await start();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const old = sync();
        store.dispatch(saveSession(bob, token(SID_B)));
        pending.reject({ status: 401 });
        await old;
        expect(session().user).toEqual(bob);
    });
    it("preserves profile edits made while a same-session refresh was pending", async () => {
        await start();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const old = sync();
        const edited = { ...alice, username: "alice_new" };
        store.dispatch(saveSession(edited, token(SID_A)));
        pending.resolve(restored(SID_A, alice, token(SID_A, "new")));
        await old;
        expect(session()).toMatchObject({ user: edited, token: token(SID_A, "new") });
    });
    it("updates profile without replacing a newer access token or deadlines", async () => {
        await start(restored(SID_A, alice, token(SID_A, "new")));
        const previous = session();
        const edited = { ...alice, username: "changed" };
        store.dispatch(saveSession(edited, token(SID_A)));
        expect(session()).toEqual({ ...previous, user: edited });
    });
    it("notifies other tabs without storing JWT or private profile data", async () => {
        await start();
        localStorage.clear();
        store.dispatch(saveSession(bob, token(SID_B)));
        expect(localStorage.length).toBe(1);
        expect(localStorage.key(0)).toBe(SIGNAL);
        expect(localStorage.getItem(SIGNAL)).not.toContain(token(SID_B));
        expect(localStorage.getItem(SIGNAL)).not.toContain(bob.username);
    });
    it("rejects recovery for malformed tokens and a different session", async () => {
        await start();
        mocks.refresh.mockClear();
        for (const invalid of ["bad-token", token(SID_B), "x.e30.y"])
            expect(await mocks.recovery(invalid)).toBeNull();
        expect(mocks.refresh).not.toHaveBeenCalled();
    });
    it("returns the already-renewed JWT without a second refresh", async () => {
        await start(restored(SID_A, alice, token(SID_A, "new")));
        mocks.refresh.mockClear();
        expect(await mocks.recovery(token(SID_A))).toBe(token(SID_A, "new"));
        expect(mocks.refresh).not.toHaveBeenCalled();
    });
    it("does not replay an old-account request with another account's JWT", async () => {
        await start();
        mocks.refresh.mockResolvedValueOnce(restored(SID_B, bob));
        expect(await mocks.recovery(token(SID_A))).toBeNull();
        expect(session().sessionId).toBe(SID_B);
    });
    it("coalesces concurrent JWT recovery calls", async () => {
        await start();
        mocks.refresh.mockClear();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const a = mocks.recovery(token(SID_A));
        const b = mocks.recovery(token(SID_A));
        pending.resolve(restored(SID_A, alice, token(SID_A, "new")));
        expect(await Promise.all([a, b])).toEqual([token(SID_A, "new"), token(SID_A, "new")]);
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
    });
    it("discards pre-signal refresh results when another tab changes session", async () => {
        await start();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const old = sync();
        mocks.refresh.mockResolvedValueOnce(restored(SID_B, bob));
        signal();
        await sync();
        pending.resolve(restored());
        await old;
        expect(session().user).toEqual(bob);
    });
    it("ignores unrelated storage events and rechecks on reconnect", async () => {
        await start();
        mocks.refresh.mockClear();
        signal("unrelated");
        expect(mocks.refresh).not.toHaveBeenCalled();
        mocks.refresh.mockResolvedValueOnce(restored());
        window.dispatchEvent(new Event("online"));
        await sync();
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
    });
    it("invalidates an in-flight response when password change triggers recheck", async () => {
        await start();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const old = sync();
        mocks.refresh.mockRejectedValueOnce({ status: 401 });
        store.dispatch(checkSession());
        await sync();
        pending.resolve(restored());
        await old;
        expect(session()).toEqual(emptySession);
        expect(localStorage.getItem(SIGNAL)).not.toBeNull();
    });
    it("keeps the session after failed logout and permits retry", async () => {
        await start();
        mocks.logout.mockRejectedValueOnce({ status: 0 }).mockResolvedValueOnce({ success: true });
        await expect(store.dispatch(endSession())).rejects.toMatchObject({ status: 0 });
        expect(session().user).toEqual(alice);
        await store.dispatch(endSession());
        expect(session()).toEqual(emptySession);
        expect(mocks.logout).toHaveBeenCalledTimes(2);
    });
    it("blocks concurrent logout and refresh while revocation is pending", async () => {
        await start();
        mocks.refresh.mockClear();
        const pending = deferred();
        mocks.logout.mockReturnValueOnce(pending.promise);
        const first = store.dispatch(endSession());
        await store.dispatch(endSession());
        expect(await sync()).toBeNull();
        expect(await mocks.recovery(token(SID_A))).toBeNull();
        expect(mocks.logout).toHaveBeenCalledTimes(1);
        expect(mocks.refresh).not.toHaveBeenCalled();
        pending.resolve({ success: true });
        await first;
        expect(session()).toEqual(emptySession);
    });
    it("removes polling, listeners and recovery handler on cleanup", async () => {
        await start();
        mocks.refresh.mockClear();
        stop();
        stop = undefined;
        expect(mocks.recovery).toBeNull();
        window.dispatchEvent(new Event("online"));
        signal();
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(90000);
        expect(mocks.refresh).not.toHaveBeenCalled();
    });
    it("does not apply an in-flight response after final unmount", async () => {
        await start();
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        const old = sync();
        stop();
        stop = undefined;
        pending.resolve(restored(SID_B, bob));
        await old;
        expect(session().user).toEqual(alice);
    });
});

describe("authRuntime: регрессии жизненного цикла и выхода", () => {
    it("does not reuse a pre-cleanup refresh when the provider starts again", async () => {
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        stop = store.dispatch(startSession());
        const old = sync();
        stop();
        mocks.refresh.mockResolvedValueOnce(restored(SID_B, bob));
        stop = store.dispatch(startSession());
        const current = sync();
        pending.resolve(restored());
        expect(await old).toBeNull();
        await current;
        expect(mocks.refresh).toHaveBeenCalledTimes(2);
        expect(session().user).toEqual(bob);
    });
    it("does not clear a newly applied session when an earlier logout resolves", async () => {
        await start();
        const pending = deferred();
        mocks.logout.mockReturnValueOnce(pending.promise);
        const old = store.dispatch(endSession());
        store.dispatch(saveSession(bob, token(SID_B)));
        localStorage.clear();
        pending.resolve({ success: true });
        await old;
        expect(session()).toMatchObject({ user: bob, sessionId: SID_B, token: token(SID_B) });
        expect(localStorage.getItem(SIGNAL)).toBeNull();
    });
    it("ignores a stale 401 from a previous provider lifecycle", async () => {
        const pending = deferred();
        mocks.refresh.mockReturnValueOnce(pending.promise);
        stop = store.dispatch(startSession());
        const old = sync();
        stop();
        mocks.refresh.mockResolvedValueOnce(restored(SID_B, bob));
        stop = store.dispatch(startSession());
        await sync();
        pending.reject({ status: 401 });
        expect(await old).toBeNull();
        expect(session().user).toEqual(bob);
        expect(phase()).toBe("ready");
    });
    it("does not let completion of an old refresh release a newer in-flight request", async () => {
        const first = deferred();
        const second = deferred();
        mocks.refresh.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        stop = store.dispatch(startSession());
        const old = sync();
        stop();
        stop = store.dispatch(startSession());
        const current = sync();
        first.resolve(restored());
        expect(await old).toBeNull();
        expect(sync()).toBe(current);
        expect(mocks.refresh).toHaveBeenCalledTimes(2);
        second.resolve(restored(SID_B, bob));
        await current;
        expect(session().user).toEqual(bob);
    });
    it("rechecks the server after logout finishes during a provider restart", async () => {
        await start();
        const pending = deferred();
        const verification = deferred();
        mocks.logout.mockReturnValueOnce(pending.promise);
        mocks.refresh.mockReturnValueOnce(verification.promise);
        const old = store.dispatch(endSession());
        stop();
        stop = store.dispatch(startSession());
        expect(await sync()).toBeNull();
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
        pending.resolve({ success: true });
        await old;
        expect(mocks.refresh).toHaveBeenCalledTimes(2);
        const current = sync();
        verification.reject({ status: 401 });
        await current;
        expect(session()).toEqual(emptySession);
    });
    it("rechecks a cross-tab session signal deferred while logout is pending", async () => {
        await start();
        const pending = deferred();
        const verification = deferred();
        mocks.logout.mockReturnValueOnce(pending.promise);
        mocks.refresh.mockReturnValueOnce(verification.promise);
        const old = store.dispatch(endSession());
        signal();
        expect(mocks.refresh).toHaveBeenCalledTimes(1);
        pending.resolve({ success: true });
        await old;
        expect(mocks.refresh).toHaveBeenCalledTimes(2);
        const current = sync();
        verification.resolve(restored(SID_B, bob));
        await current;
        expect(session().user).toEqual(bob);
    });
    it("retains a new session after an obsolete logout fails and permits a later logout", async () => {
        await start();
        const pending = deferred();
        mocks.logout.mockReturnValueOnce(pending.promise);
        const old = store.dispatch(endSession());
        store.dispatch(saveSession(bob, token(SID_B)));
        const rejected = expect(old).rejects.toMatchObject({ status: 0 });
        pending.reject({ status: 0 });
        await rejected;
        expect(session().user).toEqual(bob);
        mocks.logout.mockResolvedValueOnce({ success: true });
        await store.dispatch(endSession());
        expect(session()).toEqual(emptySession);
        expect(mocks.logout).toHaveBeenCalledTimes(2);
    });
});
