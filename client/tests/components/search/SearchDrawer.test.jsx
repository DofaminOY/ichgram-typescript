import { fireEvent, screen, waitFor, act } from "@testing-library/react";
import { renderWithStore as render } from "../../helpers/renderWithStore";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SearchDrawer } from "../../../src/components/search/SearchDrawer";
import { searchApi } from "../../../src/api/searchApi";
import { usersApi } from "../../../src/api/usersApi";
import {
    historyKey,
    rememberUser,
    readHistory,
} from "../../../src/components/search/searchHistory";

vi.mock("../../../src/hooks/useAuth", () => ({
    useAuth: () => ({ user: { id: "viewer" }, token: "jwt" }),
}));
vi.mock("../../../src/api/searchApi", () => ({ searchApi: { searchUsers: vi.fn() } }));
vi.mock("../../../src/api/usersApi", () => ({ usersApi: { getProfile: vi.fn() } }));
const alex = { id: "a", username: "alex", fullName: "Alex Smith", profileImage: null };
const anna = { id: "b", username: "anna", fullName: "Anna Smith", profileImage: null };
const response = (users, hasMore = false) => ({ data: { users }, meta: { hasMore } });
const mount = (onClose = vi.fn()) =>
    render(
        <MemoryRouter>
            <SearchDrawer onClose={onClose} />
        </MemoryRouter>,
    );
const enter = (value) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    usersApi.getProfile.mockResolvedValue({ user: alex });
});

describe("SearchDrawer", () => {
    it("clears the search through the accessible icon button", () => {
        mount();
        enter("alex");
        const clear = screen.getByRole("button", { name: "Clear search" });
        expect(clear.querySelector('[data-icon="search-clear"]')).not.toBeNull();
        fireEvent.click(clear);
        expect(screen.getByRole("searchbox").value).toBe("");
        expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    });

    it("searches after debounce, navigates and stores only selected users", async () => {
        searchApi.searchUsers.mockResolvedValue(response([alex]));
        const close = vi.fn();
        mount(close);
        enter("al");
        enter("alex");
        expect(searchApi.searchUsers).not.toHaveBeenCalled();
        const link = await screen.findByRole("link", { name: /alex/i });
        expect(searchApi.searchUsers).toHaveBeenCalledTimes(1);
        expect(searchApi.searchUsers).toHaveBeenCalledWith(
            "alex",
            "jwt",
            expect.objectContaining({ page: 1 }),
        );
        expect(link.getAttribute("href")).toBe("/profile/a");
        expect(readHistory("viewer")).toEqual([]);
        fireEvent.click(link);
        expect(close).toHaveBeenCalledTimes(1);
        expect(readHistory("viewer")).toEqual([alex]);
    });

    it("ignores an older response even if the transport resolves after cancellation", async () => {
        let resolveOld;
        searchApi.searchUsers.mockImplementation((q) =>
            q === "alex"
                ? new Promise((resolve) => {
                      resolveOld = resolve;
                  })
                : Promise.resolve(response([anna])),
        );
        mount();
        enter("alex");
        await waitFor(() => expect(resolveOld).toBeTypeOf("function"));
        const oldSignal = searchApi.searchUsers.mock.calls[0][2].signal;
        enter("anna");
        await screen.findByRole("link", { name: /anna/i });
        expect(oldSignal.aborted).toBe(true);
        await act(async () => {
            resolveOld(response([alex]));
        });
        expect(screen.queryByRole("link", { name: /alex/i })).toBeNull();
    });

    it("uses server pagination and deduplicates overlapping pages", async () => {
        searchApi.searchUsers.mockImplementation((_, __, { page }) =>
            Promise.resolve(page === 1 ? response([alex], true) : response([alex, anna])),
        );
        mount();
        enter("a");
        fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
        await screen.findByRole("link", { name: /anna/i });
        expect(screen.getAllByRole("link")).toHaveLength(2);
        expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    });

    it("can retry a failed request and show an empty result", async () => {
        searchApi.searchUsers
            .mockRejectedValueOnce(new Error("Network error"))
            .mockResolvedValueOnce(response([]));
        mount();
        enter("alex");
        expect((await screen.findByRole("alert")).textContent).toBe("Network error");
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        await screen.findByText("No results found.");
    });

    it("loads recent users, removes one and clears the rest without affecting other accounts", async () => {
        localStorage.setItem(historyKey("viewer"), JSON.stringify([alex, anna]));
        localStorage.setItem(historyKey("other"), JSON.stringify([anna]));
        usersApi.getProfile.mockImplementation((id) =>
            Promise.resolve({ user: id === "a" ? alex : anna }),
        );
        mount();
        fireEvent.click(screen.getByRole("button", { name: "Remove alex from recent searches" }));
        expect(readHistory("viewer")).toEqual([anna]);
        fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
        expect(readHistory("viewer")).toEqual([]);
        expect(readHistory("other")).toEqual([anna]);
        await screen.findByText("No recent searches.");
    });
});

describe("search history", () => {
    it("deduplicates, limits history and excludes embedded images", () => {
        const entries = Array.from({ length: 10 }, (_, index) => ({
            id: String(index),
            username: String(index),
        }));
        const next = rememberUser(entries, {
            ...alex,
            id: "5",
            profileImage: "data:image/png;base64,abc",
        });
        expect(next).toHaveLength(10);
        expect(next[0].profileImage).toBeNull();
        expect(next.filter((item) => item.id === "5")).toHaveLength(1);
        localStorage.setItem(historyKey("viewer"), "not json");
        expect(readHistory("viewer")).toEqual([]);
    });
});
