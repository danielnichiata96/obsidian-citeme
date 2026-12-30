import type { Editor } from "obsidian";
import type { CitationResult } from "./citation-result";
import { Draft } from "./draft";
import { addToReferenceList } from "./reference-list";
import type { InsertFormat } from "./settings-migration";

export type { InsertFormat } from "./settings-migration";

export interface InsertOptions {
	format: InsertFormat;
	/** In in-text mode, also list the full reference. */
	addToReferences: boolean;
	referencesHeading: string;
	/** Put the citation in place of the selected text, not after it. */
	replaceSelection?: boolean;
}

/**
 * Insert a citation as one undo step and leave the cursor after it. A plain
 * insertion leaves the cursor in front, so typing would continue before the
 * citation.
 */
export function insertCitation(
	editor: Editor,
	result: CitationResult,
	options: InsertOptions
): void {
	const { from, to } = targetRange(editor, options.replaceSelection === true);
	const { reference, inText } = result.formatted;
	const citation = options.format === "bibliography" ? reference : inText;

	const draft = new Draft(editor.getValue());
	draft.replace(from, to, citation);
	let cursor = from + citation.length;

	if (
		options.format === "both" ||
		(options.format === "inText" && options.addToReferences)
	) {
		const entry = addToReferenceList(
			draft.text,
			result,
			options.referencesHeading
		);
		if (entry) {
			draft.insert(entry.at, entry.text);
			if (entry.at < cursor) cursor += entry.text.length;
		}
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
