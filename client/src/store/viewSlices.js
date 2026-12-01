import { createViewSlice } from "./createViewSlice";

// Снимки серверных данных разделены по предметным областям и экземплярам экранов.
export const feedSlice = createViewSlice("feed", () => ({
    feed: {
        feedKey: null,
        posts: [],
        page: 1,
        hasMore: false,
        loadingMore: false,
        error: "",
    },
}));

export const exploreSlice = createViewSlice("explore", () => ({
    selection: { token: null, postId: null },
    explore: {
        sessionToken: null,
        posts: [],
        hasMore: false,
        loadingMore: false,
        error: "",
    },
}));

export const postSlice = createViewSlice("post", () => ({
    view: { key: null, post: null, error: "" },
}));

export const profileSlice = createViewSlice("profile", () => ({
    selected: { key: null, postId: null },
    view: {
        key: null,
        profile: null,
        counts: null,
        posts: [],
        page: 1,
        hasMore: false,
        loadingMore: false,
        followPending: false,
        isFollowing: false,
        error: "",
        actionError: "",
    },
}));

export const editProfileSlice = createViewSlice("editProfile", () => ({
    state: { key: null, profile: null, error: "" },
}));

export const connectionsSlice = createViewSlice("connections", () => ({
    view: { items: [], page: 0, hasMore: true, loading: true, error: "" },
    requestPage: 1,
    retry: 0,
}));

export const commentsSlice = createViewSlice("comments", () => ({
    likePending: false,
    likeError: "",
    commentsOpen: false,
    comments: [],
    commentsPage: 0,
    commentsCursor: null,
    replyTarget: null,
    commentsHasMore: false,
    commentsLoading: false,
    commentsError: "",
    sendingComment: false,
    submitError: "",
    deletingPost: false,
    deleteError: "",
}));

export const searchSlice = createViewSlice("search", () => ({
    term: "",
    recent: [],
    hydrated: {},
    request: { query: "", page: 1, revision: 0 },
    view: { request: null, items: [], hasMore: false, error: "" },
}));

export const storiesSlice = createViewSlice("stories", () => ({
    revision: 0,
    state: { key: null, groups: [], error: "" },
}));

export const storyMediaSlice = createViewSlice("storyMedia", () => ({
    media: null,
    error: "",
    deleting: false,
}));

export const notificationsSlice = createViewSlice("notifications", () => ({
    view: { items: [], page: 0, hasMore: false, loading: true, error: "" },
    request: { page: 1 },
    pending: false,
    actionError: "",
}));

export const messagesSlice = createViewSlice("messages", () => ({
    historyRefresh: 0,
    connected: false,
    connectionRevision: 0,
    dialogs: { key: null, items: [], page: 1, hasMore: false, error: "" },
    history: {
        key: null,
        peerId: null,
        items: [],
        page: 1,
        hasMore: false,
        user: null,
        error: "",
        loadingMore: false,
    },
    searchTerm: "",
    search: { query: "", items: [], error: "" },
}));

export const viewReducers = Object.fromEntries(
    [
        feedSlice,
        exploreSlice,
        postSlice,
        profileSlice,
        editProfileSlice,
        connectionsSlice,
        commentsSlice,
        searchSlice,
        storiesSlice,
        storyMediaSlice,
        notificationsSlice,
        messagesSlice,
    ].map((slice) => [slice.name, slice.reducer]),
);
