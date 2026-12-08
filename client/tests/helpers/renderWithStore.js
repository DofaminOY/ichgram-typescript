import { createElement } from "react";
import { render, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { createAppStore } from "../../src/store/store";

/** Каждый тест получает независимое состояние; дополнительные wrapper сохраняются. */
function withStore(options = {}) {
    const { store = createAppStore(), wrapper: Wrapper, ...rest } = options;
    function StoreWrapper({ children }) {
        return createElement(
            Provider,
            { store },
            Wrapper ? createElement(Wrapper, null, children) : children,
        );
    }
    return { store, options: { ...rest, wrapper: StoreWrapper } };
}

export function renderWithStore(ui, options) {
    const setup = withStore(options);
    return { ...render(ui, setup.options), store: setup.store };
}

export function renderHookWithStore(callback, options) {
    const setup = withStore(options);
    return { ...renderHook(callback, setup.options), store: setup.store };
}
