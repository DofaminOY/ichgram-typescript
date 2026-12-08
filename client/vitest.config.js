import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

/** Использует настройки Vite и DOM-среду только для frontend-тестов. */
export default mergeConfig(
    viteConfig,
    defineConfig({
        test: {
            environment: "jsdom",
            include: ["tests/**/*.test.{js,jsx}"],
            setupFiles: ["./tests/setup.js"],
        },
    }),
);
