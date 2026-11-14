import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";

// Проверяем исходный JavaScript и JSX; результаты сборки исключаем.
export default defineConfig([
    globalIgnores(["dist", "node_modules"]),
    {
        files: ["**/*.{js,jsx}"],
        extends: [
            js.configs.recommended,
            reactHooks.configs.flat.recommended,
        ],
        languageOptions: {
            globals: { ...globals.browser, ...globals.node },
            parserOptions: { ecmaFeatures: { jsx: true } },
        },
    },
    {
        files: ["src/**/*.{jsx,js}"],
        plugins: { "react-refresh": reactRefresh },
        rules: {
            "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
        },
    },
    {
        files: ["src/app/AuthProvider.jsx"],
        rules: { "react-refresh/only-export-components": "off" },
    },
]);
