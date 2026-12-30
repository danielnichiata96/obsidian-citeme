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
	const [first, second] = readViews(note);
	const comments = [...first.comments, ...second.comments];
	return dropBlanks(blankOut(note, comments).slice(start, to));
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

const FRONTMATTER = /^---[ \t]*\n(?:[^]*?\n)?---[ \t]*(?=\n|$)/;
const QUOTE_AND_LIST_MARKS =
	/^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t])))*[ \t]*/;
const FENCE = /^(?:(`{3,})[^`]*|(~{3,}).*)$/;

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
	/** The indent of the list item we are in, by the quotes around it. */
	const items: number[] = [];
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

	const frontmatter = FRONTMATTER.exec(note);
	if (frontmatter) take(blocks, 0, frontmatter[0].length);

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line.to < at) continue;
		// A list ends with the quote it is in, and at a quote to its left.
		items.splice(line.quotes + 1);
		const filled = line.content ? [...line.outer, line] : line.outer;
		filled.forEach(({ outdent, indent }, quotes) => {
			const isItem = outdent < indent;
			items[quotes] = isItem
				? indent
				: Math.min(items[quotes] ?? 0, indent);
		});
		const item = items[line.quotes] ?? 0;
		// The editor goes on looking past the item that a block is in.
		const holder = isEditor ? 0 : item;

		const start = Math.max(at, line.to - line.content.length);
		const fence = FENCE.exec(note.slice(start, line.to));
		if (fence) {
			// Four columns further in it is indented code, closed by its indent.
			const textIndent = Math.max(item, line.quotes ? 1 : 0);
			const codeIndent = textIndent + 4;
			const isIndented = line.outdent >= codeIndent;
			const own = isIndented ? codeIndent : textIndent;
			const outer = isIndented ? codeIndent : holder;
			const mark = fence[1] ?? fence[2];
			const close = closingFence(lines, i, mark, own, outer);
			const limit = containerEnd(lines, i, outer, close);
			take(blocks, line.from, close, limit);
			continue;
		}

		at = start;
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
			const isBlock = !note.slice(start, from).trim();
			if (close <= line.to) {
				if (mark === "$$") at = close;
				else take(comments, from, close);
			} else if (mark === "<!--") {
				if (isBlock || isEditor) take(comments, from, close);
			} else if (isBlock) {
				const limit = containerEnd(lines, i, holder, close);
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

/** Whether a line is out of the quote, or left of the indent, of another. */
function isOutside(line: Line, { quotes }: Line, indent: number): boolean {
	return line.quotes < quotes || (!!line.content && line.outdent < indent);
}

/**
 * Where the quote or list item that line `i` is in ends, or Infinity. No line
 * past `close` is read: from every block of a long callout that is too many.
 */
function containerEnd(
	lines: Line[],
	i: number,
	indent: number,
	close: number
): number {
	if (!lines[i].quotes && !indent) return Infinity;
	let next = i + 1;
	while (
		next < lines.length &&
		lines[next].from < close &&
		!isOutside(lines[next], lines[i], indent)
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
	indent: number
): number {
	for (let j = i + 1; j < lines.length; j++) {
		if (isOutside(lines[j], lines[i], indent)) break;
		const { quotes, content, outdent, indent: before, to } = lines[j];
		const isClosing =
			quotes === lines[i].quotes &&
			outdent === before &&
			outdent < item + 4 &&
			content.startsWith(mark) &&
			!content.split(mark[0]).join("").trim();
		if (isClosing) return to;
	}
	return Infinity;
}

function readColumns(marks: string): Columns {
	const columns = marks.replace(/\t/g, "    ");
	return { outdent: columns.search(/\S|$/), indent: columns.length };
}

function readLines(note: string): Line[] {
	let from = 0;
	return note.split("\n").map((text) => {
		const [marks] = QUOTE_AND_LIST_MARKS.exec(text) as RegExpExecArray;
		const outer = marks.split(">").map(readColumns);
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
