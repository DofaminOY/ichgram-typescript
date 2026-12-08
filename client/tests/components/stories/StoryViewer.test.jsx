import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithStore as render } from "../../helpers/renderWithStore";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ get: vi.fn(), view: vi.fn(), remove: vi.fn() }));
vi.mock("../../../src/api/storiesApi", () => ({ storiesApi: mock }));
import { StoryViewer } from "../../../src/components/stories/StoryViewer";

beforeEach(() => {
    mock.get.mockReset();
    mock.view.mockReset();
    // jsdom не открывает нативный dialog; заменяем только браузерные методы.
    vi.stubGlobal(
        "confirm",
        vi.fn(() => true),
    );
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value() {
            this.setAttribute("open", "");
        },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true,
        value() {
            this.removeAttribute("open");
        },
    });
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("records a view only after the image loads and closes after five seconds", async () => {
    vi.useFakeTimers({
        toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"],
    });
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const item = {
        id: "story1",
        viewed: false,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    mock.get.mockResolvedValue({ story: { ...item, image: "data:image/png;base64,AA==" } });
    mock.view.mockResolvedValue({ viewed: true });
    const onViewed = vi.fn();
    const onClose = vi.fn();
    render(
        <StoryViewer
            group={{ author: { id: "u1", username: "owner" }, stories: [item] }}
            token="jwt"
            onViewed={onViewed}
            onClose={onClose}
            onDeleted={vi.fn()}
        />,
    );
    await act(async () => {});
    expect(mock.view).not.toHaveBeenCalled();
    await act(async () => {
        fireEvent.load(screen.getByAltText("Story by @owner"));
    });
    expect(mock.view).toHaveBeenCalledWith("story1", "jwt");
    expect(onViewed).toHaveBeenCalledWith("story1");
    await act(async () => {
        vi.advanceTimersByTime(5100);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
});
