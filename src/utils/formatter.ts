import type { Editor } from "obsidian";
import type { CitationResult } from "./citation-result";
import { Draft } from "./draft";
import { addToReferenceList, type Insertion } from "./reference-list";
import type { InsertFormat } from "./settings-migration";

export type { InsertFormat } from "./settings-migration";

export interface InsertOptions {
	/** Citation keys go through `insertText`: they have no reference list. */
	format: Exclude<InsertFormat, "citekey">;
	/** In in-text mode, also list the full reference. */
	addToReferences: boolean;
	referencesHeading: string;
	/** Put the citation in place of the selected text, not after it. */
	replaceSelection?: boolean;
}

/** Insert a citation and, when the options ask for it, its reference. */
export function insertCitation(
	editor: Editor,
	result: CitationResult,
	options: InsertOptions
): void {
	const { reference, inText } = result.formatted;
	const isListed =
		options.format === "both" ||
		(options.format === "inText" && options.addToReferences);

	insertText(
		editor,
		options.format === "bibliography" ? reference : inText,
		options.replaceSelection,
		isListed
			? (note) =>
					addToReferenceList(note, result, options.referencesHeading)
			: undefined
	);
}

/**
 * Insert text at the cursor, or in place of the selected text, and leave the
 * cursor after it: a plain insertion leaves it in front, so typing would
 * continue before the citation. `alsoInsert` gets the note with the text in it
 * and may add a second piece. Both are one undo step.
 */
export function insertText(
	editor: Editor,
	text: string,
	replaceSelection = false,
	alsoInsert?: (note: string) => Insertion | null
): void {
	const { from, to } = targetRange(editor, replaceSelection);
	const draft = new Draft(editor.getValue());
	draft.replace(from, to, text);
	let cursor = from + text.length;

	const second = alsoInsert?.(draft.text);
	if (second) {
		draft.insert(second.at, second.text);
		if (second.at < cursor) cursor += second.text.length;
	}

	editor.transaction({
		changes: draft.changes.map((change) => ({
			from: editor.offsetToPos(change.from),
			to: editor.offsetToPos(change.to),
			text: change.text,
		})),
	});
	editor.setCursor(editor.offsetToPos(cursor));
}

/** The selected words without the spaces around them, or the cursor. */
function targetRange(
	editor: Editor,
	replaceSelection: boolean
): { from: number; to: number } {
	const to = editor.posToOffset(editor.getCursor("to"));
	const selected = editor.getSelection();
	if (!replaceSelection || !selected.trim()) return { from: to, to };
	return {
		from: to - selected.trimStart().length,
		to: to - (selected.length - selected.trimEnd().length),
	};
}
