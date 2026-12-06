import { createSlice } from "@reduxjs/toolkit";

const navigationSlice = createSlice({
    name: "navigation",
    initialState: { overlay: null, feedRevision: 0 },
    reducers: {
        overlayClosed(state) {
            state.overlay = null;
        },
        overlayToggled(state, { payload }) {
            state.overlay = state.overlay === payload ? null : payload;
        },
        postCreated(state) {
            state.overlay = null;
            state.feedRevision += 1;
        },
        navigationReset() {
            return { overlay: null, feedRevision: 0 };
        },
    },
});

export const { overlayClosed, overlayToggled, postCreated, navigationReset } =
    navigationSlice.actions;
export const selectOverlay = (state) => state.navigation.overlay;
export const selectFeedRevision = (state) => state.navigation.feedRevision;
export const selectMessagesCanRead = (state) => state.navigation.overlay === null;
export default navigationSlice.reducer;
