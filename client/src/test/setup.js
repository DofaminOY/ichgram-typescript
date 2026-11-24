import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Очищаем DOM после каждого теста независимо от конфигурации globals.
afterEach(() => cleanup());
