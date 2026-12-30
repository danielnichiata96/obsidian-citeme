/** Which works a note already lists, and where the next one goes. */
import type { CitationResult, Paper } from "./citation-result";
import { hasDoi, mentionsDoi } from "./doi";
import {
	closingFootnotesLine,
	findReferencesHeading,
	findSectionEnd,
	normalizeHeading,
	readEntries,
	type Entry,
} from "./note-structure";

export interface Insertion {
	/** Offset in the note. */
	at: number;
	text: string;
}

/**
 * Where to put a work's reference, or null when the note already lists it.
 * A note without a list gets one, above the footnotes that close the note.
 */
export function addToReferenceList(
	note: string,
	{ paper, formatted }: CitationResult,
	configuredHeading: string
): Insertion | null {
	const { reference } = formatted;
	const lines = note.split("\n");
	const headingLine = findReferencesHeading(lines, configuredHeading);

	if (headingLine === -1) {
		if (
			readEntries(lines, 0, lines.length).some((entry) =>
				isSameText(entry.text, reference)
			)
		) {
			return null;
		}
		return newList(
			note,
			lines,
			normalizeHeading(configuredHeading),
			reference
		);
	}

	const sectionEnd = findSectionEnd(lines, headingLine);
	const entries = readEntries(lines, headingLine + 1, sectionEnd);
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
	return text
		.replace(/<[^>]*>/g, "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[*_]+/g, "")
		.replace(/[.,;!?"'“”‘’«»()[\]]+/g, " | ")
		.replace(/[^\p{L}\p{N}|]+/gu, " ")
		.replace(/(?:\| )+/g, "| ")
		.trim();
}

function isSameText(entry: string, reference: string): boolean {
	const flat = (text: string) => text.replace(/\s+/g, " ").trim();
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

function newList(
	note: string,
	lines: string[],
	heading: string,
	reference: string
): Insertion {
	const footnotes = closingFootnotesLine(lines);
	const at =
		footnotes < lines.length ? lineStart(lines, footnotes) : note.length;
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
