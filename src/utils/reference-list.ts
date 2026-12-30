/** Which works a note already lists, and where the next one goes. */
import type { CitationResult, Paper } from "./citation-result";
import { hasDoi, mentionsDoi } from "./doi";
import {
	closingFootnotesLine,
	findReferencesHeading,
	findSectionEnd,
	highestNumber,
	normalizeHeading,
	readEntries,
	withoutNumber,
	type Entry,
} from "./note-structure";
import { fold } from "./text";
import { blankOut, readViews, type NoteView } from "./visible-text";

export interface Insertion {
	/** Offset in the note. */
	at: number;
	text: string;
}

/** The reference list as one of Obsidian's views has it. */
interface List extends NoteView {
	/** -1 when the note has no list. */
	headingLine: number;
	entries: Entry[];
}

/** Where to put a work's reference, or null when the note already lists it. */
export function addToReferenceList(
	note: string,
	{ paper, formatted }: CitationResult,
	configuredHeading: string
): Insertion | null {
	const { reference } = formatted;
	const list = readList(note, configuredHeading);
	const { lines, entries } = list;

	if (list.headingLine === -1) {
		if (
			readEntries(lines, 0, lines.length).some((entry) =>
				isSameText(entry.text, reference)
			)
		) {
			return null;
		}
		return newList(note, configuredHeading, reference);
	}
	if (findWork(entries, paper, reference)) return null;

	const next = entries.find(
		(entry) =>
			entry.number === null &&
			!entry.isQuoted &&
			comesAfter(entry.text, reference)
	);
	return next
		? paragraphAt(
				note,
				lineStart(lines, next.startLine),
				reference,
				list.hidden
			)
		: appendBelow(note, list, entries[entries.length - 1], reference);
}

/**
 * The number of a work in the note's list: the one it has, or the next free
 * one. An entry without a number, from another style, does not count.
 */
export function numberInList(
	note: string,
	{ paper, formatted }: CitationResult,
	configuredHeading: string
): { number: number; isListed: boolean } {
	const { entries } = readList(note, configuredHeading);
	const listed = findWork(
		entries.filter((entry) => entry.number !== null),
		paper,
		formatted.reference
	);
	return {
		number: listed?.number ?? highestNumber(entries) + 1,
		isListed: listed !== undefined,
	};
}

/** Where to put the entry that has the highest number: below the previous. */
export function addNumberedReference(
	note: string,
	reference: string,
	configuredHeading: string
): Insertion {
	const list = readList(note, configuredHeading);
	const { entries } = list;
	if (list.headingLine === -1) {
		return newList(note, configuredHeading, reference);
	}
	const highest = highestNumber(entries);
	const previous = entries.filter((entry) => (entry.number ?? 0) === highest);
	return appendBelow(
		note,
		list,
		previous[previous.length - 1] ?? entries[entries.length - 1],
		reference
	);
}

function readList(note: string, configuredHeading: string): List {
	const lists = readViews(note).map((view) => {
		const { lines } = view;
		const headingLine = findReferencesHeading(lines, configuredHeading);
		const entries =
			headingLine === -1
				? []
				: readEntries(
						lines,
						headingLine + 1,
						findSectionEnd(lines, headingLine)
					);
		return { ...view, headingLine, entries };
	});
	return lists.find(({ headingLine }) => headingLine !== -1) ?? lists[0];
}

/**
 * The entry of the list that is this work, in whatever style it is. A DOI is
 * certain, so it goes before an entry that only reads the same.
 */
function findWork(
	entries: Entry[],
	paper: Paper,
	reference: string
): Entry | undefined {
	const { doi } = paper;
	const mentionsWork = workMatcher(paper, reference);
	return (
		(doi
			? entries.find((entry) => mentionsDoi(entry.text, doi))
			: undefined) ??
		entries.find(
			({ text }) =>
				isSameText(text, reference) ||
				(!(doi && hasDoi(text)) && mentionsWork(text))
		)
	);
}

/**
 * Many styles print no DOI and many books have none, and an access date makes
 * the same reference differ from one day to the next. Title, year and first
 * author together still tell the work. One-word titles ("Editorial") do not.
 */
function workMatcher(
	paper: Paper,
	reference: string
): (entry: string) => boolean {
	const title = words(paper.title).replace(/^[| ]+|[| ]+$/g, "");
	if (!title.includes(" ")) return () => false;
	const family = lastWord(
		words(paper.authors[0] ?? "").replace(/[| ]+$/, "")
	);
	// A title starts after a mark, the year, an author's name ("Hinton,
	// Geoffrey: Deep learning", "Hinton GE: Deep learning", "et al: ...") or
	// whatever its own style puts there. After any other word it is the end
	// of a longer title.
	const names = words(paper.authors.join(" ")).match(/[^| ]+/g) ?? [];
	const own = words(reference);
	const starters = new Set([
		"",
		"|",
		"al",
		String(paper.year),
		...names,
		lastWord(own.slice(0, Math.max(0, own.indexOf(title)))),
	]);
	const isStart = (before: string): boolean => {
		const last = lastWord(before);
		const name = lastWord(before.slice(0, before.lastIndexOf(last)));
		return starters.has(last) || (last.length <= 3 && names.includes(name));
	};

	return (entry) => {
		const text = ` ${words(entry)} `;
		if (paper.year !== null && !text.includes(` ${paper.year} `)) {
			return false;
		}
		if (family && !text.includes(` ${family} `)) return false;
		const phrase = ` ${title} | `;
		let at = text.indexOf(phrase);
		while (at !== -1 && !isStart(text.slice(0, at))) {
			at = text.indexOf(phrase, at + 1);
		}
		return at !== -1;
	};
}

const lastWord = (text: string): string => text.trim().split(" ").pop() ?? "";

/**
 * Bare words, with "|" where punctuation closes a phrase, so that "Deep
 * learning" is not found in "Deep learning for vision".
 */
function words(text: string): string {
	return fold(text.replace(/<[^>]*>/g, ""))
		.replace(/[*_]+/g, "")
		.replace(/[.,;!?"'“”‘’«»()[\]]+/g, " | ")
		.replace(/[^\p{L}\p{N}|]+/gu, " ")
		.replace(/(?:\| )+/g, "| ")
		.trim();
}

function isSameText(entry: string, reference: string): boolean {
	const flat = (text: string) => text.replace(/\s+/g, " ").trim();
	return flat(entry) === flat(withoutNumber(reference.trim()));
}

const alphabet = new Intl.Collator();

/**
 * Alphabetical from the first letter on, whatever italics or quotes precede
 * it. Hyphens and apostrophes inside names do not count, so "Smith" comes
 * before "Smith-Jones".
 */
function comesAfter(entry: string, reference: string): boolean {
	const key = (text: string) =>
		text
			.replace(/<[^>]*>/g, "")
			.replace(/^[^\p{L}\p{N}]+/u, "")
			.replace(/[-‐‑'’]/g, "");
	return alphabet.compare(key(entry), key(reference)) > 0;
}

/** Below an entry, or below the heading of an empty list. */
function appendBelow(
	note: string,
	{ lines, headingLine, hidden, end }: List,
	last: Entry | undefined,
	reference: string
): Insertion {
	const line = last ? last.endLine - 1 : headingLine;
	const at = lineStart(lines, line) + lines[line].length;
	return paragraphAt(
		note,
		Math.min(at, endOfText(note)),
		reference,
		// Nothing is below a comment or block that is never closed.
		hidden.filter(({ from }) => from !== end)
	);
}

/** A list under a new heading, above the footnotes that close the note. */
function newList(
	note: string,
	configuredHeading: string,
	reference: string
): Insertion {
	const end = endOfText(note);
	const [{ comments }] = readViews(note);
	const lines = blankOut(note, comments).slice(0, end).split("\n");
	const footnotes = closingFootnotesLine(lines);
	return paragraphAt(
		note,
		footnotes < lines.length ? lineStart(lines, footnotes) : end,
		`${normalizeHeading(configuredHeading)}\n\n${reference}`
	);
}

/**
 * Where the text of the note ends: above the line with a comment, code or math
 * block that is never closed, since what follows would become part of it.
 */
export function endOfText(note: string): number {
	const end = Math.max(...readViews(note).map((view) => view.end));
	return end < note.length ? note.lastIndexOf("\n", end) + 1 : end;
}

/**
 * Text at an offset as a paragraph of its own, one blank line apart from what
 * is around it. Never inside something hidden: then it goes below it.
 */
export function paragraphAt(
	note: string,
	offset: number,
	text: string,
	hidden: NoteView["hidden"] = []
): Insertion {
	let at = offset;
	for (const { from, to } of hidden) if (from < at && at < to) at = to;
	const following = note.slice(at);
	const breaks = (/^\n*/.exec(following) as RegExpExecArray)[0].length;
	const missing = (following.trim() ? 2 : 1) - breaks;
	return {
		at,
		text: `${blankLineAfter(note.slice(0, at))}${text}${"\n".repeat(Math.max(0, missing))}`,
	};
}

/** The line breaks missing for `text` to end in one blank line. */
export function blankLineAfter(text: string): string {
	if (!text.trim()) return "";
	const breaks = (text.match(/\n*$/) as RegExpMatchArray)[0].length;
	return "\n".repeat(Math.max(0, 2 - breaks));
}

function lineStart(lines: string[], line: number): number {
	let offset = 0;
	for (let i = 0; i < line; i++) offset += lines[i].length + 1;
	return offset;
}
