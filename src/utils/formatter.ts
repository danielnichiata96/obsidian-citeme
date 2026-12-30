import type { Editor } from "obsidian";
import type { CitationResult } from "./citation-result";
import { NOTE_STYLES } from "./constants";
import { Draft } from "./draft";
import { highestNumberAround, nextFootnoteNumber } from "./note-structure";
import {
	addNumberedReference,
	addToReferenceList,
	endOfText,
	numberInList,
	paragraphAt,
	type Insertion,
} from "./reference-list";
import type { InsertFormat } from "./settings-migration";
import type { Range } from "./visible-text";

export type { InsertFormat } from "./settings-migration";

export interface InsertOptions {
	/** The style the result is formatted in. */
	style: string;
	/** Citation keys go through `insertText`: they have no reference list. */
	format: Exclude<InsertFormat, "citekey">;
	/** In in-text mode, also list the full reference. */
	addToReferences: boolean;
	referencesHeading: string;
	/** Put the citation in place of the selected text, not after it. */
	replaceSelection?: boolean;
}

/** Insert a citation the way its style cites: in text, by number or in a note. */
export function insertCitation(
	editor: Editor,
	result: CitationResult,
	options: InsertOptions
): void {
	const { reference, inText } = result.formatted;
	const { format, referencesHeading, replaceSelection } = options;
	const note = editor.getValue();
	const isNumbered = isNumberCitation(inText);

	if (format === "bibliography") {
		const cursor = editor.posToOffset(editor.getCursor("to"));
		const number = highestNumberAround(note, cursor) + 1;
		insertText(
			editor,
			isNumbered ? withNumber(reference, number) : reference,
			replaceSelection
		);
		return;
	}

	if (isNumbered) {
		// The number points to the list, so the work goes there whatever the
		// setting says.
		const { number, isListed } = numberInList(
			note,
			result,
			referencesHeading
		);
		insertText(
			editor,
			withNumber(inText, number),
			replaceSelection,
			(text) =>
				isListed
					? null
					: addNumberedReference(
							text,
							withNumber(reference, number),
							referencesHeading
						)
		);
		return;
	}

	const addReference = (text: string) =>
		format === "both" || options.addToReferences
			? addToReferenceList(text, result, referencesHeading)
			: null;
	if (!NOTE_STYLES.has(options.style)) {
		insertText(editor, inText, replaceSelection, addReference);
		return;
	}
	const marker = `[^${nextFootnoteNumber(note)}]`;
	const footnote = `${marker}: ${inText.replace(/\s*\n\s*/g, " ")}`;
	insertText(editor, marker, replaceSelection, addReference, (text) =>
		paragraphAt(text, endOfText(text), footnote)
	);
}

/** A number and nothing else: "(1)", "[1]", "<sup>1</sup>", "(*1*)". */
function isNumberCitation(inText: string): boolean {
	return /^\D*1\D*$/.test(inText) && !/\p{L}/u.test(withoutTags(inText));
}

/** The API formats one work at a time, so each is number 1 of its own list. */
function withNumber(text: string, number: number): string {
	return text.replace("1", String(number));
}

const withoutTags = (text: string) => text.replace(/<[^>]*>/g, "");

/**
 * Insert text at the cursor, or in place of the selected text, and leave the
 * cursor after it: a plain insertion leaves it in front, so typing would
 * continue before the citation. Each of `additions` gets the note as the
 * pieces before it left it and may insert one more. All are one undo step.
 */
export function insertText(
	editor: Editor,
	text: string,
	replaceSelection = false,
	...additions: Array<(note: string) => Insertion | null>
): void {
	const { from, to } = targetRange(editor, replaceSelection);
	const draft = new Draft(editor.getValue());
	draft.replace(from, to, text);
	let cursor = from + text.length;

	for (const add of additions) {
		const insertion = add(draft.text);
		if (!insertion) continue;
		draft.insert(insertion.at, insertion.text);
		if (insertion.at < cursor) cursor += insertion.text.length;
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

/**
 * Keep the place of a citation while its text is still being made. The
 * function it returns inserts the text there, wherever the cursor is by then
 * and whatever was typed elsewhere in the note. If the place itself changed,
 * it inserts nothing and returns false.
 */
export function holdPlace(
	editor: Editor,
	replaceSelection = false
): (text: string) => boolean {
	const before = editor.getValue();
	const place = targetRange(editor, replaceSelection);
	const cursor = editor.posToOffset(editor.getCursor("to"));

	return (text) => {
		const now = editor.getValue();
		const shift = shiftOf(place, before, now);
		if (shift === null) return false;
		const stayed =
			editor.posToOffset(editor.getCursor("to")) === cursor + shift;
		editor.transaction({
			changes: [
				{
					from: editor.offsetToPos(place.from + shift),
					to: editor.offsetToPos(place.to + shift),
					text,
				},
			],
		});
		if (stayed) {
			editor.setCursor(
				editor.offsetToPos(place.from + shift + text.length)
			);
		}
		return true;
	};
}

/** How far a range moved when a text was edited, or null if it was itself. */
function shiftOf(range: Range, before: string, now: string): number | null {
	const most = Math.min(before.length, now.length);
	let start = 0;
	while (start < most && before[start] === now[start]) start++;
	if (range.to <= start) return 0;
	let same = 0;
	while (
		same < most - start &&
		before[before.length - 1 - same] === now[now.length - 1 - same]
	) {
		same++;
	}
	return range.from >= before.length - same
		? now.length - before.length
		: null;
}

/** The selected words without the spaces around them, or the cursor. */
function targetRange(editor: Editor, replaceSelection: boolean): Range {
	const to = editor.posToOffset(editor.getCursor("to"));
	const selected = editor.getSelection();
	if (!replaceSelection || !selected.trim()) return { from: to, to };
	return {
		from: to - selected.trimStart().length,
		to: to - (selected.length - selected.trimEnd().length),
	};
}
