import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CiteMePlugin from "../main";
import { Notice, TFile, network } from "./mocks/obsidian";
import { fakeEditor } from "./mocks/editor";

const kahneman = {
	paper: {
		id: "w",
		title: "Prospect theory",
		authors: ["Daniel Kahneman"],
		year: 1979,
		doi: "10.2307/1914185",
		venue: null,
		citationCount: 0,
		abstract: null,
	},
	formatted: {
		reference:
			"@article{kahneman1979,\n  title = {Prospect theory},\n  doi = {10.2307/1914185}\n}",
		inText: "",
	},
};

/** A vault that finishes writing the .bib file when the test says so. */
function choose(marked: string, { replaceSelection = false } = {}) {
	const note = fakeEditor(marked);
	const bib = new TFile("references.bib");
	let finish: () => void = () => undefined;
	const isWritten = new Promise<void>((resolve) => (finish = resolve));
	const pane = { editor: note.editor, file: new TFile("Chapter.md") };
	const workspace = { activeEditor: pane as object };
	const plugin = new CiteMePlugin(
		{
			workspace,
			vault: {
				getAbstractFileByPath: () => bib,
				process: async (
					file: TFile,
					change: (content: string) => string
				) => {
					await isWritten;
					file.content = change(file.content);
				},
			},
		} as never,
		{} as never
	);
	const inserting = plugin["handleCitationChoice"](
		note.editor,
		kahneman,
		"citekey",
		replaceSelection
	);
	return {
		note,
		bib,
		openNote: (path: string, text: string) => {
			pane.file = new TFile(path);
			note.openNote(text);
		},
		clickAnotherPane: () => {
			workspace.activeEditor = { file: new TFile("Other.md") };
		},
		written: async () => {
			finish();
			await inserting;
			return note.text();
		},
	};
}

describe("a citation key whose .bib file is still being written", () => {
	beforeEach(() => {
		Notice.messages = [];
	});

	it("goes in at the cursor, and typing continues after it", async () => {
		const { note, written } = choose("Losses loom |. More.");
		expect(await written()).toBe("Losses loom [@kahneman1979]. More.");
		note.type(" larger");
		expect(note.text()).toBe("Losses loom [@kahneman1979] larger. More.");
	});

	it("goes where the cursor was when the work was chosen", async () => {
		const { note, written } = choose("Losses loom |. More.");
		note.select("More");
		note.type("Later");
		expect(await written()).toBe("Losses loom [@kahneman1979]. Later.");
		note.type(" on");
		expect(note.text()).toBe("Losses loom [@kahneman1979]. Later on.");
	});

	it("replaces the words that were selected then, no others", async () => {
		const { note, written } = choose("Losses [[loom]] larger than gains", {
			replaceSelection: true,
		});
		note.select("gains");
		expect(await written()).toBe("Losses [@kahneman1979] larger than gains");
	});

	it("keeps its place when the text before it changes", async () => {
		const { note, written } = choose("Losses loom |. More.");
		note.select("Losses");
		note.type("All losses");
		expect(await written()).toBe("All losses loom [@kahneman1979]. More.");
	});

	it("goes in front of what was typed at the cursor meanwhile", async () => {
		const { note, written } = choose("Losses loom|");
		note.type(" larger");
		expect(await written()).toBe("Losses loom[@kahneman1979] larger");
	});

	it("stays out when the words it would replace changed", async () => {
		const { note, bib, written } = choose("Losses [[loom]] larger", {
			replaceSelection: true,
		});
		note.type("weigh");
		expect(await written()).toBe("Losses weigh larger");
		expect(bib.content).toContain("@article{kahneman1979,");
		expect(Notice.messages.join()).toContain("[@kahneman1979]");
	});

	it("still goes in its own note when another pane is active by then", async () => {
		const { clickAnotherPane, written } = choose("Losses loom |. More.");
		clickAnotherPane();
		expect(await written()).toBe("Losses loom [@kahneman1979]. More.");
	});

	it("stays out of another note opened in the same pane", async () => {
		for (const [chapter, other] of [
			["Losses loom |. More.", "Another note"],
			["|", ""],
			["Same text |", "Same text "],
		]) {
			const { openNote, written } = choose(chapter);
			openNote("Other.md", other);
			expect(await written()).toBe(other);
			expect(Notice.messages.join()).toContain("[@kahneman1979]");
		}
	});
});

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
