import { createSlice } from "@reduxjs/toolkit";

const unreadSlice = createSlice({
    name: "unreadMessages",
    initialState: { userId: null, count: 0 },
    reducers: {
        countCleared() {
            return { userId: null, count: 0 };
        },
        countReceived(_state, { payload }) {
            return payload;
        },
    },
});

export const { countReceived, countCleared } = unreadSlice.actions;
export const selectUnreadSnapshot = (state) => state.unreadMessages;
export default unreadSlice.reducer;
