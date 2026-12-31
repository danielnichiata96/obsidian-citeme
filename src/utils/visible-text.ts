/**
 * Tells the text of a note from its comments, and from the blocks in which
 * Markdown means nothing: frontmatter, code and math.
 *
 * Obsidian's editor and its reading view do not agree on what a comment is. In
 * the editor "%%" hides everything up to the next "%%", however far that is.
 * The reading view wants a comment that opens after other text to close on the
 * same line, and prints the marks otherwise. So a note is read either way.
 */

type View = "editor" | "reading";

/** Offsets in the note; `to` is exclusive. */
export interface Range {
	from: number;
	to: number;
}

interface NoteParts {
	/** With their marks. */
	comments: Range[];
	/** Frontmatter, code and math that take whole lines. */
	blocks: Range[];
	/**
	 * Where a comment or block begins that is never closed, or the end of the
	 * note. Text put after this point would become part of it.
	 */
	end: number;
}

/** A note the way one of the two views has it. */
export interface NoteView extends NoteParts {
	/** The comments and the blocks. */
	hidden: Range[];
	/** The lines of the note, blank where something is hidden. */
	lines: string[];
}

/** Stands for a character that was blanked out. To `trim` it is a space. */
export const GONE = "\f";

/**
 * Both views of a note, the one to go by first. That is the editor, where the
 * note is written, unless it alone has a comment that is never closed: a slip
 * like "50%% more" greys out the rest of the note there and nowhere else.
 */
export function readViews(note: string): NoteView[] {
	const [editor, reading] = (["editor", "reading"] as const).map((view) => {
		const parts = readParts(note, view);
		const hidden = [...parts.comments, ...parts.blocks];
		return { ...parts, hidden, lines: blankOut(note, hidden).split("\n") };
	});
	return editor.end < note.length && reading.end === note.length
		? [reading, editor]
		: [editor, reading];
}

/**
 * The text of a stretch of the note, as far as it may leave the note: without
 * its comments, whichever of the views hides them, and without the properties
 * unless the stretch is within them ("select all" takes them in).
 */
export function visibleText(note: string, from: number, to: number): string {
	const properties = FRONTMATTER.exec(note)?.[0].length ?? 0;
	const start = to > properties ? Math.max(from, properties) : from;
	const hidden = readViews(note).flatMap(({ comments, blocks }) => [
		...comments,
		...blocks.flatMap((block) => commentsInBlock(note, block)),
	]);
	return dropBlanks(blankOut(note, hidden).slice(start, to));
}

/**
 * The comments on the lines of code or math. Math does not show them, and nor
 * does the editor where code that it ends goes on in the reading view. One that
 * has no end on its line is taken up to there.
 */
function commentsInBlock(note: string, { from, to }: Range): Range[] {
	const found = note
		.slice(from, to)
		.matchAll(/%%.*?(?:%%|$)|<!--.*?(?:-->|$)/gm);
	return [...found].map(({ 0: text, index = 0 }) => ({
		from: from + index,
		to: from + index + text.length,
	}));
}

/**
 * Where a comment begins that is never closed in one of the views, so that it
 * hides all the text below it there. The end of the note if there is none.
 */
export function openComment(note: string): number {
	return Math.min(
		...readViews(note).map(({ comments, end }) =>
			comments.some(({ from }) => from === end) ? end : note.length
		)
	);
}

/** The note with blanks for the ranges, so that lines and offsets stay. */
export function blankOut(note: string, ranges: Range[]): string {
	let text = "";
	let last = 0;
	for (const { from, to } of [...ranges].sort((a, b) => a.from - b.from)) {
		if (to <= last) continue;
		const start = Math.max(from, last);
		text +=
			note.slice(last, start) +
			note.slice(start, to).replace(/[^\n]/g, GONE);
		last = to;
	}
	return text + note.slice(last);
}

/** Take the blanks out again, and the marks and spaces they leave alone. */
export function dropBlanks(text: string): string {
	const parts = text
		.replace(/^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?\f[ \t\f]*$/gm, "")
		.split(/\f+/);
	const last = parts.pop() ?? "";
	return (parts.map(withoutEndSpaces).join("") + last).trim();
}

/** `/[ \t]+$/` would look for the end from every space of a long row. */
function withoutEndSpaces(text: string): string {
	let end = text.length;
	while (text[end - 1] === " " || text[end - 1] === "\t") end--;
	return text.slice(0, end);
}

interface Columns {
	/** Columns in front of a list mark, or of the content if it has none. */
	outdent: number;
	/** Columns in front of the content. */
	indent: number;
}

interface Line extends Range, Columns {
	/** How many quotes it is in. */
	quotes: number;
	/** The columns in front of each of those quotes. */
	outer: Columns[];
	/** What follows the quote and list marks. */
	content: string;
}

/** What a block is in: quotes, and in them a list item or indented code. */
interface Holder {
	/** The line that the block starts on. */
	first: Line;
	/** The indents of the list items that its quotes are in. */
	around: number[];
	/** Columns in front of the text of the list item or indented code. */
	indent: number;
	isCode: boolean;
}

const FRONTMATTER = /^---[ \t]*\n(?:[^]*?\n)?---[ \t]*(?=\n|$)/;
const QUOTE_AND_LIST_MARKS =
	/^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t])))*[ \t]*/;
const FENCE = /^(?:(`{3,})[^`]*|(~{3,}).*)$/;
/** A heading, a line across, or a comment that goes on below. */
const HEADING_LINE_OR_COMMENT =
	/^(?:#{1,6}(?:\s|$)|([-*_])(?:[ \t]*\1){2,}[ \t]*$|%%[^%]*$)/;

/** What makes a mark plain text: a backslash, code, and in the editor a link. */
const ESCAPE_OR_CODE = /\\.|(`+)(?!`).*?[^`]\1(?!`)|`+/.source;
const LINK = /\b(?:https?:\/\/|www\.|doi:)(?:[^\s()<>]|\([^\s()<>]*\))+/.source;
const MARK = /%%|<!--|\$\$/.source;
const TOKENS: Record<View, string> = {
	editor: [ESCAPE_OR_CODE, LINK, MARK].join("|"),
	reading: [ESCAPE_OR_CODE, MARK].join("|"),
};

function readParts(note: string, view: View): NoteParts {
	const isEditor = view === "editor";
	const lines = readLines(note);
	const nextToken = finder(note, new RegExp(TOKENS[view], "g"));
	const nextClosing: Record<string, Finder | undefined> = {
		"%%": finder(note, /%%/g),
		"<!--": finder(note, /-->/g),
		$$: finder(note, /\$\$/g),
	};
	const comments: Range[] = [];
	const blocks: Range[] = [];
	let end = note.length;
	/** The note has been read up to here. */
	let at = 0;
	/** The indents of the list items we are in, by the quotes around them. */
	const lists: number[][] = [];
	/** Where the "%%" is that is open in the editor, or -1. */
	let opened = -1;

	/** Take what opens at `from`, up to its closing mark or at most `limit`. */
	const take = (
		into: Range[],
		from: number,
		close: number,
		limit = Infinity
	): void => {
		at = Math.min(close, limit, note.length);
		if (close === Infinity && limit === Infinity) end = Math.min(end, from);
		into.push({ from, to: at });
	};

	/** Leave the list items that line `i` ends in these quotes, or start one. */
	const enter = (columns: Columns, i: number, quotes: number): void => {
		const items = (lists[quotes] ??= []);
		if (isEditor || !goesOnInItem(lines, i, quotes)) {
			while (columns.outdent < last(items)) items.pop();
		}
		// A mark in front of the end of a comment is in the comment.
		if (isItem(columns) && lines[i].from >= at) {
			items.push(columns.indent);
			// The quotes in it are not those of the item above.
			lists.splice(quotes + 1);
		}
	};

	const frontmatter = FRONTMATTER.exec(note);
	if (frontmatter) take(blocks, 0, frontmatter[0].length);

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.to < at) continue;
		const isInQuoteAbove =
			line.quotes < lists.length - 1 &&
			goesOnInQuote(line, last(lists[line.quotes]));
		const quotes = isInQuoteAbove ? lists.length - 1 : line.quotes;
		lists.splice(quotes + 1);
		line.outer.forEach((columns, level) => enter(columns, i, level));
		if (line.content) enter(line, i, quotes);

		const item = last(lists[line.quotes]);
		// Four columns further in it is indented code, closed by its indent.
		const isCode = line.outdent >= item + 4;
		const own = isCode ? item + 4 : item;
		const holder: Holder = {
			first: line,
			around: line.outer.map((_, level) => last(lists[level])),
			// The editor goes on looking past the item that a block is in.
			indent: isEditor && !isCode ? 0 : own,
			isCode,
		};

		const start = Math.max(at, line.to - line.content.length);
		const fence = FENCE.exec(note.slice(start, line.to));
		at = start;
		if (fence) {
			const mark = fence[1] ?? fence[2];
			if (!isEditor || !line.quotes) {
				const close = closingFence(lines, i, mark, own, holder);
				const limit = holderEnd(lines, i, holder, close);
				take(blocks, line.from, close, limit);
				continue;
			}
			if (!isItem(line) || line.outer.some(isItem)) {
				take(blocks, line.from, quotedCodeEnd(lines, i));
				continue;
			}
			// Behind a list mark in a quote the editor sees no code.
			at += mark.length;
		}

		for (;;) {
			const { from, to } = nextToken(at);
			if (from >= line.to) break;
			at = to;
			const mark = note.slice(from, to);
			const close = nextClosing[mark]?.(at).to;
			if (close === undefined) continue; // An escape, code or a link
			if (mark === "%%" && isEditor) {
				if (opened === -1) opened = from;
				else {
					comments.push({ from: opened, to: at });
					opened = -1;
				}
				continue;
			}
			const isBlock = !isCode && !note.slice(start, from).trim();
			if (close <= line.to) {
				if (mark === "$$") at = close;
				else take(comments, from, close);
			} else if (mark === "<!--") {
				if (isBlock || isEditor) take(comments, from, close);
			} else if (isBlock) {
				const limit = holderEnd(lines, i, holder, close);
				if (mark === "$$") take(blocks, line.from, close, limit);
				else take(comments, from, close, limit);
			}
		}
	}

	if (opened !== -1) take(comments, opened, Infinity);
	return { comments, blocks, end };
}

type Finder = (at: number) => Range;

/**
 * Finds the next match from an offset on. The offsets asked for only grow, so
 * it keeps its last answer, and reads no part of a long note twice.
 */
function finder(note: string, pattern: RegExp): Finder {
	let found: Range = { from: -1, to: -1 };
	return (at) => {
		if (found.from < at) {
			pattern.lastIndex = at;
			const match = pattern.exec(note);
			const from = match ? match.index : Infinity;
			found = { from, to: from + (match ? match[0].length : 0) };
		}
		return found;
	};
}

/** Whether this ends a list item above and to the right of it, or a quote. */
const startsBlock = (content: string): boolean =>
	HEADING_LINE_OR_COMMENT.test(content) || FENCE.test(content);

/**
 * Whether a line without the mark of a quote above it is still in it. What the
 * quote is in has its text at `indent`.
 */
function goesOnInQuote(line: Line, indent: number): boolean {
	return (
		!!line.content &&
		!isItem(line) &&
		line.indent < indent + 4 &&
		!startsBlock(line.content) &&
		!/^(?:<!--|\${2,}[^$]*$)/.test(line.content)
	);
}

/** Whether a line to the left of the text of a list item is still in it. */
function goesOnInItem(lines: Line[], i: number, quotes: number): boolean {
	const line = lines[i];
	const above = lines[i - 1];
	return (
		!!above &&
		(!!above.content || above.quotes > quotes) &&
		!isItem(line.outer[quotes] ?? line) &&
		(line.quotes > quotes || !startsBlock(line.content))
	);
}

/** Whether line `i` is out of what holds a block above it. */
function isOutside(
	lines: Line[],
	i: number,
	{ first, around, indent, isCode }: Holder
): boolean {
	const line = lines[i];
	const { quotes } = first;
	if (line.quotes < quotes && !goesOnInQuote(line, around[line.quotes]))
		return true;
	if (line.outer.slice(0, quotes).some(isItem)) return true;
	if (!line.content && line.quotes <= quotes) return false;
	const { outdent } = line.outer[quotes] ?? line;
	return outdent < indent && (isCode || !goesOnInItem(lines, i, quotes));
}

/**
 * Where what holds the block on line `i` ends, or Infinity. No line past
 * `close` is read: from every block of a long callout that is too many.
 */
function holderEnd(
	lines: Line[],
	i: number,
	holder: Holder,
	close: number
): number {
	if (!holder.first.quotes && !holder.indent) return Infinity;
	let next = i + 1;
	while (
		next < lines.length &&
		lines[next].from < close &&
		!isOutside(lines, next, holder)
	) {
		next++;
	}
	return lines[next - 1].to;
}

/**
 * Where the line ends that closes the fence on line `i`, or Infinity. It is in
 * the same quote and less than four columns further in than the text there.
 */
function closingFence(
	lines: Line[],
	i: number,
	mark: string,
	item: number,
	holder: Holder
): number {
	for (let j = i + 1; j < lines.length; j++) {
		if (isOutside(lines, j, holder)) break;
		const { quotes, content, outdent, indent: before, to } = lines[j];
		const isClosing =
			quotes === holder.first.quotes &&
			outdent === before &&
			outdent < item + 4 &&
			content.startsWith(mark) &&
			!content.split(mark[0]).join("").trim();
		if (isClosing) return to;
	}
	return Infinity;
}

/**
 * Where the code of a quote ends in the editor: at any other fence, also behind
 * text, or before a line that starts a list item, or that is out of the quote
 * and empty or a fence.
 */
function quotedCodeEnd(lines: Line[], i: number): number {
	let next = i + 1;
	for (; next < lines.length; next++) {
		const line = lines[next];
		if (isItem(line.outer[0] ?? line)) break;
		if (!line.quotes && (!line.content || FENCE.test(line.content))) break;
		if (/`{3}|~{3}/.test(line.content)) return line.to;
	}
	return lines[next - 1].to;
}

const last = (indents?: number[]): number => indents?.[indents.length - 1] ?? 0;

const isItem = ({ outdent, indent }: Columns): boolean => outdent < indent;

function readColumns(marks: string): Columns {
	const columns = marks.replace(/\t/g, "    ");
	return { outdent: columns.search(/\S|$/), indent: columns.length };
}

function readLines(note: string): Line[] {
	let from = 0;
	return note.split("\n").map((text) => {
		const [marks] = QUOTE_AND_LIST_MARKS.exec(text) as RegExpExecArray;
		// The space after the mark of a quote is part of the mark.
		const outer = marks.split(/> ?/).map(readColumns);
		const own = outer.pop() as Columns;
		const line = {
			from,
			to: from + text.length,
			quotes: outer.length,
			outer,
			...own,
			content: text.slice(marks.length),
		};
		from = line.to + 1;
		return line;
	});
}
