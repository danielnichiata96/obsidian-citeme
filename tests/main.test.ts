import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CiteMePlugin from "../main";
import { Notice, network } from "./mocks/obsidian";
import { fakeEditor } from "./mocks/editor";

describe("the text a note hides", () => {
	let sent: string[] = [];

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal("window", globalThis);
		Notice.messages = [];
		sent = [];
		network.respond = async (url, body = "") => {
			sent.push(decodeURIComponent(url.replace(/\+/g, " ")) + body);
			throw new Error("offline");
		};
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const run = async (
		command: "checkReferences" | "searchSelection",
		marked: string
	) => {
		const plugin = new CiteMePlugin({} as never, {} as never);
		plugin[command](fakeEditor(marked).editor);
		await vi.runAllTimersAsync();
		return sent.join("\n");
	};

	it("is not sent when the reference list is checked", async () => {
		const note =
			"%%\n# Bibliography\nPRIVATE\n%%\n\n## References\n\nDoe, J. %%PRIVATE%% A title.|";
		const request = await run("checkReferences", note);
		expect(request).toContain("Doe, J. A title.");
		expect(request).not.toContain("PRIVATE");
	});

	it("is not sent when a selection is checked or searched for", async () => {
		const note = "[[Doe, J. %%PRIVATE%% A title.]]";
		for (const command of ["checkReferences", "searchSelection"] as const) {
			const request = await run(command, note);
			expect(request).toContain("Doe, J. A title.");
			expect(request).not.toContain("PRIVATE");
		}
	});

	it("leaves the words around it apart when it spans lines", async () => {
		expect(
			await run("searchSelection", "[[Deep%%PRIVATE\nPRIVATE%%\nlearning]]")
		).toContain("q=Deep learning&");
	});

	it("is explained when a mark hides the rest of the list", async () => {
		const list = "## References\n\nDoe, J. A title. ";
		// In the editor this comment ends. In the reading view its second mark
		// opens another one, and the rest of the note is gone.
		const request = await run(
			"checkReferences",
			`${list}%%\nask\n%%\n\nRoe, R. Another.|`
		);
		expect(request).toContain("Doe, J. A title.");
		expect(request).not.toContain("Roe");
		expect(Notice.messages.join()).toMatch(/%%.*hides.*not checked/);

		Notice.messages = [];
		await run("checkReferences", `${list}%%ask%%\n\nRoe, R. Another.|`);
		await run("checkReferences", `[[Doe, J. A title.]]\n\n%%\nask`);
		expect(Notice.messages).toEqual([]);
	});

	it("is not sent when nothing else is selected, and a notice says so", async () => {
		for (const command of ["checkReferences", "searchSelection"] as const) {
			expect(await run(command, "%% ask [[PRIVATE]] %%")).toBe("");
			expect(Notice.messages.pop()?.toLowerCase()).toContain("comment");
		}
	});
});
