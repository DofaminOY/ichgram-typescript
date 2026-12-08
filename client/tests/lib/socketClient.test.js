import { describe, expect, it, vi } from "vitest";
const createSocket = vi.hoisted(() => vi.fn(() => ({ disconnect: vi.fn() })));
vi.mock("socket.io-client", () => ({ io: createSocket }));
import { connectChat, releaseChat } from "../../src/lib/socketClient";

describe("shared chat socket", () => {
    it("shares one connection and keeps it alive until the last consumer leaves", () => {
        const first = connectChat("account-one");
        const second = connectChat("account-one");
        const other = connectChat("account-two");
        expect(first).toBe(second);
        expect(other).not.toBe(first);
        expect(createSocket).toHaveBeenCalledTimes(2);
        releaseChat("account-one", first);
        expect(first.disconnect).not.toHaveBeenCalled();
        releaseChat("account-one", second);
        expect(first.disconnect).toHaveBeenCalledTimes(1);
        expect(other.disconnect).not.toHaveBeenCalled();
        releaseChat("account-two", other);
        expect(other.disconnect).toHaveBeenCalledTimes(1);
    });
});
