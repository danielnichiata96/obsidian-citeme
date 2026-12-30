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

export interface Insertion {
	/** Offset in the note. */
	at: number;
	text: string;
}

/** Where to put a work's reference, or null when the note already lists it. */
export function addToReferenceList(
	note: string,
	{ paper, formatted }: CitationResult,
	configuredHeading: string
): Insertion | null {
	const { reference } = formatted;
	const { lines, headingLine, entries } = readList(note, configuredHeading);

	if (headingLine === -1) {
		if (
			readEntries(lines, 0, lines.length).some((entry) =>
				isSameText(entry.text, reference)
			)
		) {
			return null;
		}
		return newList(note, configuredHeading, reference);
	}
	if (entries.some((entry) => listsWork(entry.text, paper, reference))) {
		return null;
	}

	const next = entries.find((entry) => comesAfter(entry.text, reference));
	if (next) {
		return {
			at: lineStart(lines, next.startLine),
			text: `${reference}\n\n`,
		};
	}
	return appendBelow(
		lines,
		entries[entries.length - 1],
		headingLine,
		reference
	);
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
	const listed = entries.find(
		(entry) =>
			entry.number !== null &&
			listsWork(entry.text, paper, formatted.reference)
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
	const { lines, headingLine, entries } = readList(note, configuredHeading);
	if (headingLine === -1) {
		return newList(note, configuredHeading, reference);
	}
	const highest = highestNumber(entries);
	const previous = entries.filter((entry) => (entry.number ?? 0) === highest);
	return appendBelow(
		lines,
		previous[previous.length - 1] ?? entries[entries.length - 1],
		headingLine,
		reference
	);
}

function readList(
	note: string,
	configuredHeading: string
): { lines: string[]; headingLine: number; entries: Entry[] } {
	const lines = note.split("\n");
	const headingLine = findReferencesHeading(lines, configuredHeading);
	const entries =
		headingLine === -1
			? []
			: readEntries(
					lines,
					headingLine + 1,
					findSectionEnd(lines, headingLine)
				);
	return { lines, headingLine, entries };
}

/** Whether an entry of the list is this work, in whatever style it is. */
function listsWork(entry: string, paper: Paper, reference: string): boolean {
	if (isSameText(entry, reference)) return true;
	if (paper.doi) {
		if (mentionsDoi(entry, paper.doi)) return true;
		if (hasDoi(entry)) return false;
	}
	return mentionsWork(entry, paper);
}

/**
 * Many styles print no DOI and many books have none, and an access date makes
 * the same reference differ from one day to the next. Title, year and first
 * author together still tell the work. One-word titles ("Editorial") do not.
 */
function mentionsWork(entry: string, paper: Paper): boolean {
	const title = words(paper.title).replace(/^[| ]+|[| ]+$/g, "");
	if (!title.includes(" ")) return false;
	const text = words(entry);
	const family = words(paper.authors[0] ?? "")
		.replace(/[| ]+$/, "")
		.split(" ")
		.pop();
	return (
		` ${text} `.includes(` ${title} | `) &&
		(paper.year === null || ` ${text} `.includes(` ${paper.year} `)) &&
		(!family || ` ${text} `.includes(` ${family} `))
	);
}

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
	const flat = (text: string) =>
		withoutNumber(text.replace(/\s+/g, " ").trim());
	return flat(entry) === flat(reference);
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

/** Below the last entry, or below the heading of an empty list. */
function appendBelow(
	lines: string[],
	last: Entry | undefined,
	headingLine: number,
	reference: string
): Insertion {
	const nextLine = last ? last.endLine : headingLine + 1;
	const following = lines[nextLine];
	return {
		at: lineStart(lines, nextLine - 1) + lines[nextLine - 1].length,
		text: `\n\n${reference}${
			// Keep what follows a blank line apart, and end a note that
			// stopped at the heading with a line break.
			following === undefined || following.trim() !== "" ? "\n" : ""
		}`,
	};
}

/** A list under a new heading, above the footnotes that close the note. */
function newList(
	note: string,
	configuredHeading: string,
	reference: string
): Insertion {
	const lines = note.split("\n");
	const footnotes = closingFootnotesLine(lines);
	const at =
		footnotes < lines.length ? lineStart(lines, footnotes) : note.length;
	const heading = normalizeHeading(configuredHeading);
	return {
		at,
		text: `${blankLineAfter(note.slice(0, at))}${heading}\n\n${reference}\n${
			at < note.length ? "\n" : ""
		}`,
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
