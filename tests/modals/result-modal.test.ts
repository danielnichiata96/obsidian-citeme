import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeElement, type Modal } from "../mocks/obsidian";
import { CiteMeResultModal } from "../../src/modals/result-modal";

const result = {
	paper: {
		id: "w1",
		title: "Deep learning",
		authors: ["Yann LeCun"],
		year: 2015,
		doi: "10.1038/nature14539",
		venue: "Nature",
		citationCount: 1,
		abstract: null,
	},
	formatted: { reference: "LeCun, Y. (2015).", inText: "(LeCun, 2015)" },
};

beforeEach(() => {
	FakeElement.active = null;
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
});

describe("DOI result", () => {
	it("focuses the insert button, so Enter inserts instead of opening the DOI", () => {
		// Obsidian focuses the first focusable element of a modal, which was
		// the DOI link: Enter opened doi.org in the browser.
		const onInsert = vi.fn();
		const modal = new CiteMeResultModal({} as never, result, onInsert);
		modal.open();
		(modal as unknown as Modal).contentEl.find("a")?.focus();
		vi.runAllTimers();

		expect(FakeElement.active?.tag).toBe("button");
		FakeElement.active?.click();
		expect(onInsert).toHaveBeenCalledWith(result);
	});
});
