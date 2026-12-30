import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeElement, network, type SuggestModal } from "../mocks/obsidian";
import { CiteMeSearchModal } from "../../src/modals/search-modal";
import { DEFAULT_SETTINGS } from "../../src/utils/constants";

const citation = (title: string) => ({
	paper: { id: title, title, authors: [], year: 2006 },
	formatted: { reference: title, inText: "(x)" },
});

const answer = (...titles: string[]) => ({
	status: 200,
	headers: {},
	text: "",
	json: { success: true, data: { citations: titles.map(citation) } },
});

let onApiError: ReturnType<typeof vi.fn>;

function openModal(initialQuery?: string) {
	const modal = new CiteMeSearchModal(
		{} as never,
		DEFAULT_SETTINGS,
		vi.fn(),
		vi.fn(),
		onApiError,
		initialQuery
	);
	modal.open();
	return modal as unknown as SuggestModal<unknown>;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
	onApiError = vi.fn();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("what the search box says while it has no results to show", () => {
	it("asks for a query on open instead of reporting no results", () => {
		const modal = openModal();

		expect(modal.shown.message).toMatch(/title/i);
		expect(modal.shown.message).not.toMatch(/no results/i);
	});

	it("says it is searching from the first keystroke until the answer", async () => {
		// 1.2.1 showed "No results found." for the whole 1-3 second wait.
		let finish: (value: unknown) => void = () => undefined;
		network.respond = () => new Promise((resolve) => (finish = resolve));
		const modal = openModal();

		modal.typeQuery("thematic analysis");
		expect(modal.shown.message).toBe("Searching…");

		await vi.advanceTimersByTimeAsync(2000);
		expect(modal.shown.message).toBe("Searching…");

		finish(answer("Using thematic analysis in psychology"));
		await vi.advanceTimersByTimeAsync(0);
		expect(modal.shown.items).toHaveLength(1);
	});

	it("keeps saying so while the query changes", async () => {
		network.respond = async () => answer("A paper");
		const modal = openModal();

		modal.typeQuery("them");
		await vi.advanceTimersByTimeAsync(100);
		modal.typeQuery("thematic");
		await vi.advanceTimersByTimeAsync(100);

		expect(modal.shown).toEqual({ items: null, message: "Searching…" });
	});

	it("starts searching at once for a query it was opened with", () => {
		network.respond = () => new Promise(() => undefined);

		expect(openModal("Kahneman 1979").shown.message).toBe("Searching…");
	});

	it("reports no results only when the search found none", async () => {
		network.respond = async () => answer();
		const modal = openModal();

		modal.typeQuery("zzzz qqqq");
		await vi.advanceTimersByTimeAsync(2000);

		expect(modal.shown.message).toBe('No results for "zzzz qqqq".');
	});

	it("does not call a failed search an empty one", async () => {
		network.respond = async () => {
			throw new Error("offline");
		};
		const modal = openModal();

		modal.typeQuery("thematic analysis");
		await vi.advanceTimersByTimeAsync(2000);

		expect(onApiError).toHaveBeenCalledOnce();
		expect(modal.shown.message).toMatch(/search failed/i);
	});

	it("passes on the reason the API gives, not its raw JSON", async () => {
		const error = { code: "VALIDATION_ERROR", message: "Query too long" };
		network.respond = async () => ({
			status: 400,
			headers: {},
			text: JSON.stringify({ success: false, error }),
		});
		const modal = openModal();

		modal.typeQuery("a very long query");
		await vi.advanceTimersByTimeAsync(2000);

		expect(onApiError.mock.calls[0][0].message).toBe("Query too long");
	});
});

describe("the books only switch", () => {
	const requests: URL[] = [];
	const search = async (modal: SuggestModal<unknown>, act: () => void) => {
		requests.length = 0;
		act();
		expect(modal.shown.message).toBe("Searching…");
		await vi.advanceTimersByTimeAsync(2000);
		expect(requests).toHaveLength(1);
		return requests[0].searchParams;
	};
	const switchIn = (modal: SuggestModal<unknown>) => {
		const box = modal.modalEl
			.all()
			.find((element) => element.type === "checkbox");
		if (!box) throw new Error("no switch");
		return box;
	};

	beforeEach(() => {
		network.respond = async (url) => {
			requests.push(new URL(url));
			return answer("Research design");
		};
	});

	it("repeats the search for books, and for everything when it goes off", async () => {
		const modal = openModal();
		const typed = await search(modal, () =>
			modal.typeQuery("research design")
		);
		expect(typed.has("sourceType")).toBe(false);

		const on = await search(modal, () => switchIn(modal).click());
		expect(on.get("sourceType")).toBe("book");
		expect(on.get("q")).toBe("research design");

		const off = await search(modal, () => switchIn(modal).click());
		expect(off.has("sourceType")).toBe(false);
	});

	it.each([
		"10.1007/978-3-319-24277-4",
		"https://www.nature.com/articles/nature14539",
	])("does not narrow what names its work: %s", async (query) => {
		const modal = openModal(query);
		const sent = await search(modal, () => switchIn(modal).click());
		expect(sent.has("sourceType")).toBe(false);
	});

	it("starts off, sits above the results and gives the focus back to the input", () => {
		const modal = openModal();
		const box = switchIn(modal);
		expect(box.checked).toBe(false);
		expect(box.parent?.textContent()).toBe("Books only");
		const { children } = modal.modalEl;
		expect(children.indexOf(box.parent as FakeElement)).toBe(
			children.indexOf(modal.resultContainerEl) - 1
		);

		box.focus();
		box.click();
		expect(FakeElement.active).toBe(modal.inputEl);
		// Nothing typed yet: nothing to search.
		expect(modal.shown.message).toMatch(/^Type /);
	});

	it("names the switch when there is no such book", async () => {
		// Finding none, the server answers with articles and says so.
		network.respond = async () => {
			const found = answer("An article");
			return {
				...found,
				json: {
					success: true,
					data: { ...found.json.data, meta: { fallback: { from: "book" } } },
				},
			};
		};
		const modal = openModal("deep learning lecun");
		switchIn(modal).click();
		await vi.advanceTimersByTimeAsync(2000);
		expect(modal.shown.message).toBe(
			'No books for "deep learning lecun". Turn off "Books only" to search everything.'
		);
	});
});
