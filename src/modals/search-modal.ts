import { App, SuggestModal } from "obsidian";
import { CitationResult, searchCitations } from "../api";
import type { QuotaInfo } from "../utils/access";
import { formatAuthorList } from "../utils/citation-result";
import { BOOK_SOURCE_TYPE, SEARCH_DEBOUNCE_MS } from "../utils/constants";
import { hasDoi } from "../utils/doi";
import type { CiteMeSettings } from "../utils/settings-migration";

const MIN_QUERY_LENGTH = 3;
const QUERY_HINT = "Type a title, an author and year, or a DOI.";

export class CiteMeSearchModal extends SuggestModal<CitationResult> {
	private settings: CiteMeSettings;
	private onChoose: (result: CitationResult) => void;
	private onQuotaUpdate: (quota: QuotaInfo) => void;
	private onApiError: (error: unknown) => void;
	private debounceTimer: number | null = null;
	private lastResults: CitationResult[] = [];
	private pendingResolve: ((results: CitationResult[]) => void) | null = null;
	private initialQuery: string;
	private styleOverride: string | null;
	private currentRequestId = 0;
	/** Off at each opening: left on, it would hide every article next time. */
	private booksOnly = false;

	constructor(
		app: App,
		settings: CiteMeSettings,
		onChoose: (result: CitationResult) => void,
		onQuotaUpdate: (quota: QuotaInfo) => void,
		onApiError: (error: unknown) => void,
		initialQuery?: string,
		styleOverride?: string
	) {
		super(app);
		this.settings = settings;
		this.onChoose = onChoose;
		this.onQuotaUpdate = onQuotaUpdate;
		this.onApiError = onApiError;
		this.initialQuery = initialQuery || "";
		this.styleOverride = styleOverride || null;

		this.emptyStateText = QUERY_HINT;
		this.setPlaceholder("Search academic citations...");
		this.setInstructions([
			{ command: "Type", purpose: "to search papers" },
			{ command: "Enter", purpose: "to insert citation" },
			{ command: "Esc", purpose: "to dismiss" },
		]);
	}

	onOpen(): void {
		this.addBooksSwitch();
		void super.onOpen();
		if (this.initialQuery) {
			const inputEl = this.inputEl;
			inputEl.value = this.initialQuery;
			inputEl.dispatchEvent(new Event("input"));
		}
	}

	private addBooksSwitch(): void {
		const label = this.modalEl.createEl("label", {
			cls: "citeme-books-only",
		});
		const box = label.createEl("input", { type: "checkbox" });
		label.appendText("Books only");
		this.resultContainerEl.before(label);
		box.addEventListener("change", () => {
			this.booksOnly = box.checked;
			this.inputEl.dispatchEvent(new Event("input"));
			this.inputEl.focus();
		});
	}

	getSuggestions(
		query: string
	): CitationResult[] | Promise<CitationResult[]> {
		if (query.trim().length < MIN_QUERY_LENGTH) {
			this.emptyStateText = QUERY_HINT;
			this.currentRequestId++;
			if (this.debounceTimer) {
				window.clearTimeout(this.debounceTimer);
				this.debounceTimer = null;
			}
			if (this.pendingResolve) {
				this.pendingResolve([]);
				this.pendingResolve = null;
			}
			this.lastResults = [];
			return [];
		}

		const style = this.styleOverride ?? this.settings.defaultStyle;
		// A DOI or an address names its work, book or not.
		const booksOnly =
			this.booksOnly && !hasDoi(query) && !/^\s*https?:\/\//i.test(query);
		this.showSearching();

		return new Promise((resolve) => {
			if (this.debounceTimer) {
				window.clearTimeout(this.debounceTimer);
			}
			if (this.pendingResolve) {
				this.pendingResolve([]);
				this.pendingResolve = null;
			}

			const requestId = ++this.currentRequestId;
			this.pendingResolve = resolve;

			this.debounceTimer = window.setTimeout(() => {
				void (async () => {
					try {
						const response = await searchCitations(
							{
								query,
								style,
								limit: this.settings.defaultLimit,
								sourceType: booksOnly
									? BOOK_SOURCE_TYPE
									: undefined,
								sortBy: this.settings.sortBy,
							},
							this.settings.apiBaseUrl
						);

						if (requestId !== this.currentRequestId) {
							resolve([]);
							return;
						}

						this.onQuotaUpdate(response.quota);
						this.emptyStateText = booksOnly
							? `No books for "${query.trim()}". Turn off "Books only" to search everything.`
							: `No results for "${query.trim()}".`;
						this.lastResults = response.citations;
						this.pendingResolve = null;
						resolve(this.lastResults);
					} catch (error) {
						if (requestId !== this.currentRequestId) {
							resolve([]);
							return;
						}

						this.pendingResolve = null;
						this.emptyStateText =
							"The search failed. Edit the text to try again.";
						this.onApiError(error);
						this.lastResults = [];
						resolve([]);
					}
				})();
			}, SEARCH_DEBOUNCE_MS);
		});
	}

	/**
	 * Obsidian shows `emptyStateText` only for an empty answer, and leaves the
	 * previous state up while one is pending. Without this the box says "No
	 * results found." during every search.
	 */
	private showSearching(): void {
		this.emptyStateText = "Searching…";
		this.onNoSuggestion();
	}

	renderSuggestion(result: CitationResult, el: HTMLElement): void {
		const container = el.createDiv({ cls: "citeme-result" });

		const titleEl = container.createDiv({ cls: "citeme-result-title" });
		titleEl.setText(result.paper.title);

		const metaEl = container.createDiv({ cls: "citeme-result-meta" });

		const parts: string[] = [];
		if (result.paper.authors.length > 0) {
			parts.push(formatAuthorList(result.paper.authors));
		}
		if (result.paper.year) {
			parts.push(String(result.paper.year));
		}
		if (result.paper.venue) {
			parts.push(result.paper.venue);
		}

		let metaText = parts.join(" · ");

		if (result.paper.doi) {
			metaText += " · DOI";
		}
		if (result.paper.citationCount > 0) {
			metaText += ` · ${formatCitationCount(result.paper.citationCount)} citations`;
		}

		metaEl.setText(metaText);

		if (result.paper.abstract) {
			const abstractEl = container.createDiv({
				cls: "citeme-result-abstract",
			});
			const abstractText =
				result.paper.abstract.length > 150
					? result.paper.abstract.substring(0, 150) + "..."
					: result.paper.abstract;
			abstractEl.setText(abstractText);
		}
	}

	onChooseSuggestion(result: CitationResult): void {
		this.onChoose(result);
	}

	onClose(): void {
		if (this.debounceTimer) {
			window.clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		if (this.pendingResolve) {
			this.pendingResolve([]);
			this.pendingResolve = null;
		}
		super.onClose();
	}
}

function formatCitationCount(count: number): string {
	if (count >= 1000) {
		return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
	}
	return String(count);
}
