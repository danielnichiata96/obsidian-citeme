/**
 * Reads the parts of a note the plugin works with: the reference list, its
 * entries and the footnotes. It works on lines of text, never on the editor.
 */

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
	text: string;
}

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

/** Paragraphs between two lines, without headings and footnotes. */
export function readEntries(
	lines: string[],
	startLine: number,
	endLine: number
): Entry[] {
	const footnotes = footnoteLines(lines);
	const headings = new Set(readHeadings(lines).map(({ line }) => line));
	const entries: Entry[] = [];
	let open: Entry | null = null;
	for (let line = startLine; line < endLine; line++) {
		const text = lines[line].trim();
		if (!text || footnotes[line] || headings.has(line)) {
			open = null;
		} else if (open) {
			open.endLine = line + 1;
			open.text += ` ${text}`;
		} else {
			open = { startLine: line, endLine: line + 1, text };
			entries.push(open);
		}
	}
	return entries;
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
	const prose = proseLines(lines);
	lines.forEach((text, line) => {
		// "#tag" is a tag: a heading needs the space.
		const match = prose[line] && text.trim().match(/^(#{1,6})\s+(.+)$/);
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
	return text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/\s+#+\s*$/, "")
		.replace(/[*_]/g, "")
		.replace(/^\s*\d+(?:\.\d+)*[.)]?\s+/, "")
		.replace(/\s*:?\s*$/, "")
		.trim();
}

/** False for the frontmatter and for code blocks, where "#" means nothing. */
function proseLines(lines: string[]): boolean[] {
	const isRule = (line: string) => line.trimEnd() === "---";
	const frontmatterEnd =
		lines.length > 0 && isRule(lines[0])
			? lines.findIndex((line, index) => index > 0 && isRule(line))
			: -1;
	let fence = "";
	return lines.map((line, index) => {
		if (index <= frontmatterEnd) return false;
		const mark = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
		if (fence) {
			if (mark && mark[1].startsWith(fence) && !mark[2].trim()) {
				fence = "";
			}
			return false;
		}
		if (mark) fence = mark[1];
		return !mark;
	});
}
