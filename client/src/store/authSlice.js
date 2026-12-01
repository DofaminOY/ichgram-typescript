import { createSlice } from "@reduxjs/toolkit";

// Только сериализуемые данные сессии. JWT не записывается в постоянное хранилище.
export const emptySession = {
    user: null,
    token: null,
    sessionId: null,
    idleDeadline: null,
    remainingMs: Number.MAX_SAFE_INTEGER,
    absoluteRemainingMs: Number.MAX_SAFE_INTEGER,
};

const authSlice = createSlice({
    name: "auth",
    initialState: { session: emptySession, phase: "restoring" },
    reducers: {
        sessionApplied(state, { payload }) {
            state.session = payload.session;
            state.phase = payload.phase;
        },
        phaseChanged(state, { payload }) {
            state.phase = payload;
        },
    },
});

export const { sessionApplied, phaseChanged } = authSlice.actions;
export const selectSession = (state) => state.auth.session;
export const selectUser = (state) => state.auth.session.user;
export const selectToken = (state) => state.auth.session.token;
export const selectAuthPhase = (state) => state.auth.phase;
export default authSlice.reducer;
