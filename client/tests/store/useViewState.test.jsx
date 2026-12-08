import { act } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderHookWithStore } from "../helpers/renderWithStore";
import { useViewState } from "../../src/store/useViewState";
import { commentsSlice } from "../../src/store/viewSlices";

const initial = () => ({ comments: [] });

describe("Redux view scope", () => {
    it("renders actual Redux updates and releases the snapshot on unmount", () => {
        const { result, store, unmount } = renderHookWithStore(() => {
            const first = useViewState(commentsSlice, initial);
            const second = useViewState(commentsSlice, initial);
            return [first, second];
        });
        const update = result.current[0][1].setComments;
        act(() => update((old) => [...old, { id: "a" }]));
        expect(result.current[0][0].comments).toEqual([{ id: "a" }]);
        expect(result.current[1][0].comments).toEqual([]);
        expect(Object.values(store.getState().comments)).toHaveLength(2);
        unmount();
        expect(store.getState().comments).toEqual({});
        update([{ id: "stale" }]);
        expect(store.getState().comments).toEqual({});
    });
});
