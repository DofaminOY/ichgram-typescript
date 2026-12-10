import { describe, expect, it } from "vitest";
import {
    activeGroups,
    firstStoryIndex,
    storyRing,
} from "../../../src/components/stories/storyState";

const now = 100_000;
const story = (id, viewed, expires = now + 1000) => ({
    id,
    viewed,
    expiresAt: new Date(expires).toISOString(),
});

describe("story state", () => {
    it("has no ring when there are no active stories", () => {
        expect(storyRing(undefined)).toBe("none");
        expect(storyRing({ stories: [] })).toBe("none");
    });
    it("turns gray only after all stories are viewed", () => {
        expect(storyRing({ stories: [story("1", true), story("2", false)] })).toBe("new");
        expect(storyRing({ stories: [story("1", true), story("2", true)] })).toBe("viewed");
    });
    it("filters expired records exactly at expiration", () => {
        expect(
            activeGroups(
                [{ author: { id: "a" }, stories: [story("1", false, now), story("2", true)] }],
                now,
            )[0].stories.map((item) => item.id),
        ).toEqual(["2"]);
        expect(activeGroups([{ stories: [story("1", true, now - 1)] }], now)).toEqual([]);
    });
    it("opens the first unread story and replays a fully viewed group", () => {
        expect(firstStoryIndex([story("1", true), story("2", false)])).toBe(1);
        expect(firstStoryIndex([story("1", true)])).toBe(0);
    });
});
