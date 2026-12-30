import { resolve } from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// The npm package only ships types; the app provides the runtime.
		alias: { obsidian: resolve(__dirname, "tests/mocks/obsidian.ts") },
	},
	test: {
		globals: true,
		environment: "node",
		include: ["tests/**/*.test.ts"],
	},
});
