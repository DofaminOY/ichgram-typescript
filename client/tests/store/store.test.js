import { describe, expect, it, vi } from "vitest";
import { createAppStore } from "../../src/store/store";
import { emptySession, sessionApplied } from "../../src/store/authSlice";
import { countReceived } from "../../src/store/unreadSlice";
import { overlayToggled, postCreated } from "../../src/store/navigationSlice";
import {
    commentsSlice,
    feedSlice,
    messagesSlice,
    profileSlice,
    viewReducers,
} from "../../src/store/viewSlices";
import { changeViewField } from "../../src/store/createViewSlice";

const session = (id, token = "token") => ({
    ...emptySession,
    user: { id },
    token,
    sessionId: `sid-${id}`,
});
const open = (store, slice, scope, initial) =>
    store.dispatch(slice.actions.opened({ scope, initial }));
const change = (store, slice, scope, field, update) =>
    store.dispatch(changeViewField(slice, scope, field, update));

describe("Redux store", () => {
    it("uses separate domains, and preserves synchronous functional updates", () => {
        const store = createAppStore();
        open(store, feedSlice, "home", { feed: { posts: [], page: 1 } });
        change(store, feedSlice, "home", "feed", (previous) => ({
            ...previous,
            page: previous.page + 1,
        }));
        change(store, feedSlice, "home", "feed", (previous) => ({
            ...previous,
            page: previous.page + 1,
        }));
        expect(store.getState().feed.home.feed.page).toBe(3);
        expect(store.getState().profile).toEqual({});
        expect(JSON.parse(JSON.stringify(store.getState()))).toEqual(store.getState());
    });

    it("keeps independent comment views and drops late updates after unmount", () => {
        const store = createAppStore();
        open(store, commentsSlice, "one", { comments: [] });
        open(store, commentsSlice, "two", { comments: [] });
        change(store, commentsSlice, "one", "comments", [{ id: "a" }]);
        expect(store.getState().comments.one.comments).toEqual([{ id: "a" }]);
        expect(store.getState().comments.two.comments).toEqual([]);
        store.dispatch(commentsSlice.actions.closed("one"));
        const late = vi.fn(() => [{ id: "late" }]);
        change(store, commentsSlice, "one", "comments", late);
        expect(late).not.toHaveBeenCalled();
        expect(store.getState().comments.one).toBeUndefined();
        expect(store.getState().comments.two.comments).toEqual([]);
    });

    it("keeps private data on token refresh and clears every domain on logout or account switch", () => {
        const store = createAppStore();
        store.dispatch(sessionApplied({ session: session("alice"), phase: "ready" }));
        open(store, messagesSlice, "messages", { history: { items: [{ text: "private" }] } });
        open(store, profileSlice, "profile", { view: { username: "alice" } });
        store.dispatch(countReceived({ userId: "alice", count: 5 }));
        store.dispatch(overlayToggled("search"));
        store.dispatch(sessionApplied({ session: session("alice", "refreshed"), phase: "ready" }));
        expect(store.getState().unreadMessages.count).toBe(5);
        expect(store.getState().messages.messages.history.items[0].text).toBe("private");
        store.dispatch(sessionApplied({ session: session("bob"), phase: "ready" }));
        for (const domain of Object.keys(viewReducers))
            expect(store.getState()[domain]).toEqual({});
        expect(store.getState().unreadMessages).toEqual({ userId: null, count: 0 });
        expect(store.getState().navigation.overlay).toBeNull();
        expect(store.getState().auth.session.user.id).toBe("bob");
        open(store, messagesSlice, "bob", { history: { items: [{ text: "private bob" }] } });
        store.dispatch(sessionApplied({ session: emptySession, phase: "ready" }));
        expect(store.getState().messages).toEqual({});
        expect(store.getState().auth.session.token).toBeNull();
    });

    it("updates shared navigation and feed revision without a second context", () => {
        const store = createAppStore();
        store.dispatch(overlayToggled("create"));
        expect(store.getState().navigation.overlay).toBe("create");
        store.dispatch(postCreated());
        expect(store.getState().navigation).toEqual({ overlay: null, feedRevision: 1 });
        store.dispatch(overlayToggled("notifications"));
        store.dispatch(overlayToggled("notifications"));
        expect(store.getState().navigation.overlay).toBeNull();
    });

    it("does not share state between app stores", () => {
        const first = createAppStore();
        const second = createAppStore();
        first.dispatch(countReceived({ userId: "alice", count: 3 }));
        expect(second.getState().unreadMessages.count).toBe(0);
    });
});
