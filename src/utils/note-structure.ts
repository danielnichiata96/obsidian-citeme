/**
 * Reads the parts of a note the plugin works with: the reference list, its
 * entries and the footnotes. It works on lines of text, never on the editor.
 * The lines are those of `readViews`: in a comment, code or math nothing is a
 * heading or an entry.
 */

import { fold } from "./text";
import { GONE, readViews } from "./visible-text";

/** What people call their reference list, without accents or capitals. */
const LIST_HEADINGS = new Set([
	// English
	"references",
	"reference list",
	"list of references",
	"references cited",
	"works cited",
	"literature cited",
	"bibliography",
	// Portuguese, Spanish and Italian
	"referencias",
	"referencias bibliograficas",
	"lista de referencias",
	"obras citadas",
	"bibliografia",
	"riferimenti",
	"riferimenti bibliografici",
	// French
	"references bibliographiques",
	"liste des references",
	"ouvrages cites",
	"bibliographie",
	// German and Dutch
	"literatur",
	"literaturverzeichnis",
	"quellenverzeichnis",
	"referenzen",
	"bibliografie",
	"referenties",
	"literatuurlijst",
]);

interface Heading {
	line: number;
	level: number;
	/** The heading's words, without accents, capitals, numbering or marks. */
	key: string;
}

export interface Entry {
	startLine: number;
	/** Exclusive. */
	endLine: number;
	/** Without its number and quote marks. */
	text: string;
	/** The number a numbered style gave it. */
	number: number | null;
	/** In a quote or callout, which other entries stay out of. */
	isQuoted: boolean;
}

/** "[3]", "(3)", "3.", "<sup>3</sup>", or a bare "3" before a name. */
const LABEL =
	/^(?:\[(\d+)\]\s+|\((\d+)\)\s+|(\d+)\.\s+|<sup>(\d+)<\/sup>\s*|(\d+)\s+(?=\p{L}))/u;
const QUOTE_MARKS = /^ {0,3}(?:> ?)+/;

/**
 * The line of the heading over the note's reference list, or -1. The heading
 * from the settings wins, at its own level first and then at any level. If
 * that is a usual name for such a list, the other usual names do too; one the
 * user made up is taken literally. A note's list comes last, so among several
 * the last one counts.
 */
export function findReferencesHeading(
	lines: string[],
	configured: string
): number {
	const [, hashes, text] = normalizeHeading(configured).match(
		/^(#+) (.*)$/
	) as RegExpMatchArray;
	const key = headingKey(text);
	const headings = readHeadings(lines);
	const named = headings.filter((heading) => heading.key === key);
	const match =
		named.find((heading) => heading.level === hashes.length) ??
		named[named.length - 1] ??
		headings
			.filter(
				(heading) =>
					LIST_HEADINGS.has(key) && LIST_HEADINGS.has(heading.key)
			)
			.pop();
	return match ? match.line : -1;
}

/** The line where the section under `headingLine` ends (exclusive). */
export function findSectionEnd(lines: string[], headingLine: number): number {
	const headings = readHeadings(lines);
	const own = headings.find((heading) => heading.line === headingLine);
	if (!own) return lines.length;
	const next = headings.find(
		(heading) => heading.line > headingLine && heading.level <= own.level
	);
	return next ? next.line : lines.length;
}

/** A heading as the plugin writes it: "References" becomes "## References". */
export function normalizeHeading(heading: string): string {
	const text = heading.replace(/^\s*#*\s*/, "").trim();
	if (!text) return "## References";
	const hashes = heading.trim().match(/^#{1,6}/);
	return `${hashes ? hashes[0] : "##"} ${text}`;
}

/**
 * Paragraphs between two lines, without headings and footnotes. In a numbered
 * list a line that starts with a number is an entry of its own.
 */
export function readEntries(
	lines: string[],
	startLine: number,
	endLine: number
): Entry[] {
	const footnotes = footnoteLines(lines);
	const headings = new Set(readHeadings(lines).map(({ line }) => line));
	const entries: Entry[] = [];
	/** The entry of the line above, and whether its text may go on. */
	let above: Entry | null = null;
	let isOpen = false;
	let highest = 0;
	for (let line = startLine; line < endLine; line++) {
		const isQuoted = QUOTE_MARKS.test(lines[line]);
		const text = lines[line].replace(QUOTE_MARKS, "").trim();
		if (!text && above && lines[line].includes(GONE)) {
			// A comment or code right below an entry stays with it.
			above.endLine = line + 1;
			isOpen = false;
			continue;
		}
		if (!text || footnotes[line] || headings.has(line)) {
			above = null;
			continue;
		}
		const { number, rest } = splitNumber(
			text,
			Math.max(highest + 1, 2 * entries.length)
		);
		highest = Math.max(highest, number ?? 0);
		if (above && isOpen && number === null && isQuoted === above.isQuoted) {
			above.endLine = line + 1;
			above.text += ` ${text}`;
			continue;
		}
		above = {
			startLine: line,
			endLine: line + 1,
			text: rest,
			number,
			isQuoted,
		};
		isOpen = true;
		entries.push(above);
	}
	/** Where the quote ends that the last entry is in. */
	let quoteEnd = 0;
	for (const entry of entries) {
		if (!entry.isQuoted) continue;
		quoteEnd = Math.max(quoteEnd, entry.endLine);
		// Code and comments are blank here, with the quote marks before them.
		while (
			quoteEnd < endLine &&
			(QUOTE_MARKS.test(lines[quoteEnd]) ||
				lines[quoteEnd].startsWith(GONE))
		) {
			quoteEnd++;
		}
		entry.endLine = quoteEnd;
	}
	return entries;
}

/**
 * The number in front of an entry, and the entry without it. Above 999 it is
 * one only if the list may have got to it: "[2019] UKSC 41" starts with a year.
 */
function splitNumber(
	text: string,
	reached = 0
): { number: number | null; rest: string } {
	const label = LABEL.exec(text);
	const number = Number(label?.slice(1).find(Boolean));
	return label && (number <= 999 || number <= reached)
		? { number, rest: text.slice(label[0].length) }
		: { number: null, rest: text };
}

/** A reference as the API sends it, without the number 1 of its own list. */
export function withoutNumber(reference: string): string {
	return splitNumber(reference).rest;
}

/** The highest number among the entries of the section around an offset. */
export function highestNumberAround(note: string, at: number): number {
	const view = readViews(note).find(
		({ hidden }) => !hidden.some(({ from, to }) => from < at && at < to)
	);
	// Inside a comment or code, what counts is the text there.
	const lines = view?.lines ?? note.split("\n");
	const line = note.slice(0, at).split("\n").length - 1;
	const headings = readHeadings(lines).map((heading) => heading.line);
	const above = headings.filter((heading) => heading <= line).pop() ?? -1;
	const below = headings.find((heading) => heading > line) ?? lines.length;
	return highestNumber(readEntries(lines, above + 1, below));
}

export function highestNumber(entries: Entry[]): number {
	return Math.max(0, ...entries.map((entry) => entry.number ?? 0));
}

/** The number after the highest footnote the note uses or defines. */
export function nextFootnoteNumber(note: string): number {
	const used = (note.match(/\[\^\d+\]/g) ?? []).map((label) =>
		Number(label.slice(2, -1))
	);
	return Math.max(0, ...used) + 1;
}

/**
 * Which lines belong to a footnote definition ("[^1]: ..."). It continues on
 * indented lines, across blank lines, until the next line that is neither.
 */
export function footnoteLines(lines: string[]): boolean[] {
	let inside = false;
	return lines.map((line) => {
		inside =
			/^ {0,3}\[\^[^\]]+\]:/.test(line) ||
			(inside && (line.trim() === "" || /^(\t| {2,})/.test(line)));
		return inside;
	});
}

/** Where the footnotes that close the note begin, or the end of the note. */
export function closingFootnotesLine(lines: string[]): number {
	const footnotes = footnoteLines(lines);
	let line = lines.length;
	while (line > 0 && (footnotes[line - 1] || !lines[line - 1].trim())) line--;
	while (line < lines.length && !footnotes[line]) line++;
	return line;
}

function readHeadings(lines: string[]): Heading[] {
	const headings: Heading[] = [];
	lines.forEach((text, line) => {
		// "#tag" is a tag: a heading needs the space. Four spaces in front
		// make it code, unless they stand for a comment.
		const match = /^(?:\f+ *| {0,3})(#{1,6})\s+(.+)$/.exec(text);
		if (match) {
			headings.push({
				line,
				level: match[1].length,
				key: headingKey(match[2]),
			});
		}
	});
	return headings;
}

function headingKey(text: string): string {
	return fold(text)
		.replace(/\s+#+\s*$/, "")
		.replace(/[*_]/g, "")
		.replace(/^\s*\d+(?:\.\d+)*[.)]?\s+/, "")
		.replace(/\s*:?\s*$/, "")
		.trim();
}
