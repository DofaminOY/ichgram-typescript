import { combineReducers, configureStore } from "@reduxjs/toolkit";
import auth, { sessionApplied } from "./authSlice";
import { createAuthRuntime } from "./authRuntime";
import navigation from "./navigationSlice";
import unreadMessages from "./unreadSlice";
import { viewReducers } from "./viewSlices";

const reducer = combineReducers({ auth, navigation, unreadMessages, ...viewReducers });

/** Сбрасывает закрытые данные при выходе или смене аккаунта, но не при refresh JWT. */
function rootReducer(state, action) {
    if (state && sessionApplied.match(action)) {
        const previous = state.auth.session;
        const next = action.payload.session;
        if (
            previous.sessionId !== next.sessionId ||
            previous.user?.id !== next.user?.id ||
            Boolean(previous.token) !== Boolean(next.token)
        ) {
            state = { auth: state.auth };
        }
    }
    return reducer(state, action);
}

/** Создаёт отдельный store для приложения или теста; не сохраняет его на диске. */
export function createAppStore() {
    const authRuntime = createAuthRuntime();
    const store = configureStore({
        reducer: rootReducer,
        // В состоянии есть JWT и личные сообщения: не передаём их расширению браузера.
        devTools: false,
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ thunk: { extraArgument: { authRuntime } } }),
    });
    authRuntime.attach(store);
    return store;
}
