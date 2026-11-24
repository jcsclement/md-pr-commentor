import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Hermetic unit tests (AGENTS.md rule 3): node environment, fixed timezone, no network (src/test/hermetic.ts),
// random order, and mocks/stubs restored after every test.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    setupFiles: ["./src/test/hermetic.ts"],
    sequence: { shuffle: true },
    restoreMocks: true,
    unstubGlobals: true,
    env: { TZ: "UTC" },
  },
});
