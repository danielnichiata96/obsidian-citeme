import {
	Editor,
	MarkdownView,
	Notice,
	Plugin,
	TFile,
	normalizePath,
} from "obsidian";
import { CitationResult, CiteMeApiError, checkReferences } from "./src/api";
import { CiteMeCheckModal } from "./src/modals/check-modal";
import { CiteMeSearchModal } from "./src/modals/search-modal";
import { CiteMeDoiModal } from "./src/modals/doi-modal";
import { CiteMeResultModal } from "./src/modals/result-modal";
import { CiteMeSettingTab } from "./src/settings";
import {
	formatAccessSummary,
	formatQuotaLabel,
	getUsedQuota,
	type QuotaInfo,
} from "./src/utils/access";
import {
	addBibtexEntry,
	pandocCitation,
	type BibtexAddition,
} from "./src/utils/bibtex";
import { BIBTEX_STYLE, CITATION_STYLES } from "./src/utils/constants";
import {
	holdPlace,
	insertCitation,
	type InsertFormat,
} from "./src/utils/formatter";
import {
	buildCitationNoteMarkdown,
	suggestCitationNoteBaseName,
} from "./src/utils/note-template";
import { extractReferencesForCheck } from "./src/utils/reference-check";
import {
	type CiteMeSettings,
	normalizeSettings,
} from "./src/utils/settings-migration";
import { openComment, visibleText } from "./src/utils/visible-text";

/** Citation keys come from the BibTeX record, the rest from the set style. */
const styleFor = (format: InsertFormat): string | undefined =>
	format === "citekey" ? BIBTEX_STYLE : undefined;

const errorMessage = (error: unknown): string =>
	error instanceof Error ? error.message : String(error);

/** The selected text, without what the note hides. */
const visibleSelection = (editor: Editor): string =>
	visibleText(
		editor.getValue(),
		editor.posToOffset(editor.getCursor("from")),
		editor.posToOffset(editor.getCursor("to"))
	);

export default class CiteMePlugin extends Plugin {
	settings: CiteMeSettings = normalizeSettings(null);
	private statusBarEl: HTMLElement | null = null;
	private quotaInfo: QuotaInfo | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.statusBarEl = this.addStatusBarItem();
		this.updateStatusBar();

		this.addCommand({
			id: "search-citations",
			name: "Search citations",
			editorCallback: (editor: Editor) => {
				this.openSearchModal(editor);
			},
		});

		this.addCommand({
			id: "insert-intext-citation",
			name: "Insert citation (in-text)",
			editorCallback: (editor: Editor) => {
				this.openSearchModal(editor, { format: "inText" });
			},
		});

		this.addCommand({
			id: "insert-as-new-note",
			name: "Insert as new note",
			callback: () => {
				this.openSearchModalForNewNote();
			},
		});

		this.addCommand({
			id: "search-by-doi",
			name: "Search by DOI",
			editorCallback: (editor: Editor) => {
				this.openDoiModal(editor);
			},
		});

		this.addCommand({
			id: "search-selected-text",
			name: "Search citation for selected text",
			editorCallback: (editor: Editor) => {
				this.searchSelection(editor);
			},
		});

		this.addCommand({
			id: "check-references",
			name: "Check references in this note",
			editorCallback: (editor: Editor) => {
				this.checkReferences(editor);
			},
		});

		this.addRibbonIcon("book-open", "CiteMe: search citations", () => {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (!view) {
				new Notice("Open a note to insert citations");
				return;
			}
			this.openSearchModal(view.editor);
		});

		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, editor) => {
				if (editor.getSelection()) {
					menu.addItem((item) => {
						item.setTitle("Search citation for selected text")
							.setIcon("book-open")
							.onClick(() => {
								this.searchSelection(editor);
							});
					});
					menu.addItem((item) => {
						item.setTitle("Check selected references")
							.setIcon("search-check")
							.onClick(() => {
								this.checkReferences(editor);
							});
					});
				}

				menu.addItem((item) => {
					item.setTitle("CiteMe: search citations")
						.setIcon("book-open")
						.onClick(() => {
							this.openSearchModal(editor);
						});
				});
			})
		);

		this.addSettingTab(new CiteMeSettingTab(this.app, this));
	}

	private searchSelection(editor: Editor): void {
		if (!editor.getSelection()) {
			new Notice("No text selected");
			return;
		}
		const selection = visibleSelection(editor).replace(/\s+/g, " ");
		if (!selection && editor.getSelection().trim()) {
			new Notice(
				"The selected text is in a comment, so it was not sent. Type what to search for."
			);
		}
		this.openSearchModal(editor, { selection });
	}

	/** Search for the selected text, or for what the user types. */
	private openSearchModal(
		editor: Editor,
		{
			selection,
			format = this.settings.insertFormat,
		}: { selection?: string; format?: InsertFormat } = {}
	): void {
		new CiteMeSearchModal(
			this.app,
			this.settings,
			(result: CitationResult) => {
				void this.handleCitationChoice(
					editor,
					result,
					format,
					selection !== undefined
				);
			},
			(quota) => this.updateQuotaInfo(quota),
			(error) => this.handleApiError(error),
			selection,
			styleFor(format)
		).open();
	}

	private openSearchModalForNewNote(): void {
		new CiteMeSearchModal(
			this.app,
			this.settings,
			(result: CitationResult) => {
				void this.createCitationNote(result);
			},
			(quota) => this.updateQuotaInfo(quota),
			(error) => this.handleApiError(error),
			undefined,
			this.settings.includeBibtexInNote ? BIBTEX_STYLE : undefined
		).open();
	}

	/** Check the selection, or the References section when nothing is selected. */
	private checkReferences(editor: Editor): void {
		const heading = this.settings.referencesHeading;
		const note = editor.getValue();
		const isSelection = editor.getSelection().trim() !== "";
		const text = isSelection
			? visibleSelection(editor)
			: extractReferencesForCheck(note, heading);
		const last = isSelection
			? editor.posToOffset(editor.getCursor("to"))
			: note.length;
		if (openComment(note) < last) {
			new Notice(
				'A comment mark ("%%" or "<!--") in this note hides all the text below it in one of Obsidian\'s views, so that text was not checked.',
				10000
			);
		} else if (!text) {
			new Notice(
				`Select the references to check, or add a "${heading}" section to this note. Comments are not checked.`
			);
		}
		if (!text) return;

		const { apiBaseUrl, apiToken } = this.settings;
		new CiteMeCheckModal(
			this.app,
			text,
			() => checkReferences(text, apiBaseUrl, apiToken),
			apiToken.trim() !== ""
		).open();
	}

	private openDoiModal(editor: Editor): void {
		const format = this.settings.insertFormat;
		new CiteMeDoiModal(
			this.app,
			this.settings,
			(result: CitationResult) => {
				new CiteMeResultModal(this.app, result, (chosen) => {
					void this.handleCitationChoice(editor, chosen, format);
				}).open();
			},
			(quota) => this.updateQuotaInfo(quota),
			(error) => this.handleApiError(error),
			styleFor(format)
		).open();
	}

	private async handleCitationChoice(
		editor: Editor,
		result: CitationResult,
		format: InsertFormat,
		replaceSelection = false
	): Promise<void> {
		if (format === "citekey") {
			await this.insertCitationKey(editor, result, replaceSelection);
			return;
		}
		insertCitation(editor, result, {
			format,
			replaceSelection,
			style: this.settings.defaultStyle,
			addToReferences: this.settings.addToReferencesSection,
			referencesHeading: this.settings.referencesHeading,
		});
		new Notice(`Inserted: ${result.paper.title}`);
	}

	/**
	 * The file first: a key in the note without its entry cites nothing. The
	 * note stays editable while the file is written, and its pane, which keeps
	 * its editor, can open another note.
	 */
	private async insertCitationKey(
		editor: Editor,
		result: CitationResult,
		replaceSelection: boolean
	): Promise<void> {
		const pane = this.app.workspace.activeEditor;
		const note = pane?.file;
		const insert = holdPlace(editor, replaceSelection);
		const path = normalizePath(this.settings.bibFilePath);
		let entry: BibtexAddition | null;
		try {
			entry = await this.addToBibFile(path, result.formatted.reference);
		} catch (error) {
			new Notice(
				`CiteMe: Could not write ${path}, so nothing was inserted - ${errorMessage(error)}`
			);
			return;
		}
		if (!entry) {
			new Notice(
				"CiteMe has no BibTeX record for this work, so nothing was inserted."
			);
			return;
		}
		const citation = pandocCitation(entry.key);
		if (pane?.file !== note || !insert(citation)) {
			new Notice(
				`The note changed while CiteMe wrote ${path}, so nothing was inserted. To cite the work, type ${citation}.`
			);
			return;
		}
		new Notice(
			entry.added
				? `Inserted ${entry.key} and added it to ${path}`
				: `Inserted ${entry.key}, already in ${path}`
		);
	}

	private async addToBibFile(
		path: string,
		record: string
	): Promise<BibtexAddition | null> {
		const { vault } = this.app;
		const file = vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			const entry = addBibtexEntry("", record);
			if (entry) {
				await this.ensureFolder(path.split("/").slice(0, -1).join("/"));
				await vault.create(path, entry.file);
			}
			return entry;
		}
		let entry: BibtexAddition | null = null;
		await vault.process(file, (content) => {
			entry = addBibtexEntry(content, record);
			return entry ? entry.file : content;
		});
		return entry;
	}

	private async createCitationNote(result: CitationResult): Promise<void> {
		try {
			await this.ensureFolder(this.settings.citationNotesFolder);
			const noteBaseName = suggestCitationNoteBaseName(result.paper);
			const notePath = this.nextAvailableNotePath(noteBaseName);
			const content = buildCitationNoteMarkdown(
				result,
				this.settings.citationNoteTag,
				this.settings.includeBibtexInNote
					? result.formatted.reference
					: undefined
			);

			const file = await this.app.vault.create(notePath, content);
			await this.app.workspace.getLeaf(true).openFile(file);
			new Notice(`Created note: ${file.path}`);
		} catch (error) {
			new Notice(
				`CiteMe: Could not create the note - ${errorMessage(error)}`
			);
		}
	}

	private nextAvailableNotePath(baseName: string): string {
		const prefix = `${normalizePath(this.settings.citationNotesFolder)}/`;
		let candidate = normalizePath(`${prefix}${baseName}.md`);
		let suffix = 2;

		while (this.app.vault.getAbstractFileByPath(candidate)) {
			candidate = normalizePath(`${prefix}${baseName} (${suffix}).md`);
			suffix++;
		}

		return candidate;
	}

	private async ensureFolder(folder: string): Promise<void> {
		const parts = normalizePath(folder).split("/").filter(Boolean);
		let current = "";
		for (const part of parts) {
			current = current ? `${current}/${part}` : part;
			if (!this.app.vault.getAbstractFileByPath(current)) {
				await this.app.vault.createFolder(current);
			}
		}
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<CiteMeSettings> | null;
		this.settings = normalizeSettings(saved);
		const style = this.settings.defaultStyle;
		if (saved?.defaultStyle && saved.defaultStyle !== style) {
			new Notice(
				`CiteMe no longer offers the citation style you had chosen. Citations now use ${CITATION_STYLES[style]}; you can choose another style in the settings.`,
				15000
			);
			await this.saveSettings();
		}
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	getAccessSummary(): string {
		return formatAccessSummary(this.quotaInfo);
	}

	private updateQuotaInfo(quota: QuotaInfo): void {
		const previousRemaining = this.quotaInfo?.remaining ?? null;
		this.quotaInfo = {
			used: quota.used ?? this.quotaInfo?.used ?? null,
			limit: quota.limit ?? this.quotaInfo?.limit ?? null,
			remaining: quota.remaining ?? this.quotaInfo?.remaining ?? null,
			tier: quota.tier ?? this.quotaInfo?.tier ?? null,
			window: quota.window ?? this.quotaInfo?.window ?? null,
		};
		this.updateStatusBar();

		if (this.quotaInfo.remaining === 0 && previousRemaining !== 0) {
			this.showQuotaExceededNotice();
		}
	}

	private updateStatusBar(): void {
		if (!this.statusBarEl) {
			return;
		}

		this.statusBarEl.setText(formatQuotaLabel(this.quotaInfo));
		this.statusBarEl.setAttribute("aria-label", this.getAccessSummary());
		this.statusBarEl.title = this.getAccessSummary();
	}

	private handleApiError(error: unknown): void {
		if (error instanceof CiteMeApiError) {
			if (error.quota) {
				this.updateQuotaInfo(error.quota);
			}

			if (error.code === "quota_exceeded") {
				this.showQuotaExceededNotice();
				return;
			}

			new Notice(`CiteMe: ${error.message}`);
			return;
		}

		const message =
			error instanceof Error ? error.message : "Unknown error";
		new Notice(`CiteMe: Search failed - ${message}`);
	}

	private showQuotaExceededNotice(): void {
		// The plugin sends no credentials, so an account would not raise this
		// limit — say what happened and when it clears, nothing more.
		const used = getUsedQuota(this.quotaInfo);
		const limit = this.quotaInfo?.limit;
		const period =
			this.quotaInfo?.window === "month"
				? "this month"
				: "in the last 24 hours";
		const usage =
			used !== null && limit !== null
				? `CiteMe search limit reached (${used}/${limit} ${period}).`
				: "CiteMe search limit reached.";
		new Notice(`${usage} Try again later.`, 8000);
	}
}
