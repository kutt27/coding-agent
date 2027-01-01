import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    conditions: ["development", "browser", "module", "default"],
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    env: { NODE_ENV: "test" },
  },
});
