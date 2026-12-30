/**
 * Adds works to a BibTeX file that may be the user's own: what is already in
 * it is read to avoid duplicates and never rewritten.
 */
import { normalizeDoi } from "./doi";
import { blankLineAfter } from "./reference-list";
import { fold } from "./text";

export interface BibtexAddition {
	/** The key the work has in the file. */
	key: string;
	/** False when the work was already there. */
	added: boolean;
	/** The new content of the file. */
	file: string;
}

interface BibtexEntry {
	key: string;
	doi: string;
	title: string;
	year: string;
	/** Surname of the first author. */
	surname: string;
}

/**
 * Add a record to the end of the file, unless the work is already there. A key
 * that another work has gets a letter: smith2020, smith2020b, smith2020c, as in
 * CiteMe's own exports. Null when the answer is not a BibTeX record.
 */
export function addBibtexEntry(
	file: string,
	record: string
): BibtexAddition | null {
	if (!isBibtexRecord(record)) return null;
	const text = record.trim();
	const [entry] = readEntries(text);

	const entries = readEntries(file);
	// A DOI is certain, so it goes before an entry that only looks the same.
	const listed =
		entries.find((other) => entry.doi && other.doi === entry.doi) ??
		entries.find((other) => isSameWork(other, entry));
	if (listed) return { key: listed.key, added: false, file };

	const key = freeKey(
		entry.key,
		new Set(entries.map((other) => other.key.toLowerCase()))
	);
	return {
		key,
		added: true,
		file: `${file}${blankLineAfter(file)}${text.replace(
			/\{\s*[^\s,]+/,
			() => `{${key}`
		)}\n`,
	};
}

/** Entries that describe no work. */
const NO_WORK = /^(?:comment|string|preamble)$/i;

/**
 * Whether the text is one whole BibTeX entry of a work, with a key. The API
 * has sent a formatted citation for some works even when asked for BibTeX.
 */
export function isBibtexRecord(text: string): boolean {
	const record = text.trim();
	const start = /^@([a-z]+)\s*\{\s*[^\s,{}=]+\s*,/i.exec(record);
	return (
		start !== null &&
		!NO_WORK.test(start[1]) &&
		closingBrace(record, record.indexOf("{") + 1) === record.length - 1
	);
}

/**
 * "[@key]", or "[@{key}]" for a key Pandoc would cut short: a bare one holds
 * letters, digits and "_", with single punctuation marks only between them.
 */
export function pandocCitation(key: string): string {
	const isBare =
		/^[\p{L}\p{N}_](?:[\p{L}\p{N}_]|[:.#$%&\-+?<>~/](?=[\p{L}\p{N}_]))*$/u.test(
			key
		);
	return isBare ? `[@${key}]` : `[@{${key}}]`;
}

/** The same title, year and author. With the same key, one may be missing. */
function isSameWork(a: BibtexEntry, b: BibtexEntry): boolean {
	if (a.doi && b.doi) return a.doi === b.doi;
	if (!a.title || a.title !== b.title) return false;
	const hasSameKey = a.key.toLowerCase() === b.key.toLowerCase();
	const agree = (x: string, y: string) =>
		x === y || (hasSameKey && (!x || !y));
	return agree(a.year, b.year) && agree(a.surname, b.surname);
}

function freeKey(key: string, taken: Set<string>): string {
	let candidate = key;
	for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
		candidate = `${key}${n <= 26 ? String.fromCharCode(96 + n) : `-${n}`}`;
	}
	return candidate;
}

function readEntries(file: string): BibtexEntry[] {
	const entries: BibtexEntry[] = [];
	const start = /@\s*([a-z]+)\s*([{(])/gi;
	let match: RegExpExecArray | null;
	while ((match = start.exec(file))) {
		const from = start.lastIndex;
		let end =
			match[2] === "{"
				? closingBrace(file, from)
				: closingParenthesis(file, from);
		if (end === -1) {
			// Left open: it reaches to the next line that starts an entry.
			const next = file.slice(from).search(/\n\s*@\s*[a-z]+\s*[{(]/i);
			end = next === -1 ? file.length : from + next;
		}
		if (!NO_WORK.test(match[1])) {
			entries.push(readEntry(file.slice(from, end)));
		}
		start.lastIndex = end;
	}
	return entries;
}

function readEntry(body: string): BibtexEntry {
	const fields = readFields(body);
	const link = /doi\.org\/(10\.[^\s{}"]+)/i.exec(fields.url ?? "");
	const [author] = (fields.author ?? "").split(/\s+and\s+/i);
	return {
		key: (/^\s*([^\s,]*)/.exec(body) as RegExpExecArray)[1],
		doi: normalizeDoi(
			(fields.doi ?? "").replace(/[{}"\\]/g, "") || (link?.[1] ?? "")
		),
		title: plain(fields.title ?? ""),
		year: /\d{4}/.exec(fields.year ?? fields.date ?? "")?.[0] ?? "",
		surname:
			plain(
				author.includes(",")
					? author.slice(0, author.indexOf(","))
					: author
			)
				.split(" ")
				.pop() ?? "",
	};
}

/** Field values by lower-case name, with their braces or quotes. */
function readFields(body: string): Record<string, string | undefined> {
	const fields: Record<string, string | undefined> = {};
	const name = /([a-z][\w-]*)\s*=\s*/gi;
	name.lastIndex = body.indexOf(",") + 1;
	let match: RegExpExecArray | null;
	while ((match = name.exec(body))) {
		const from = name.lastIndex;
		const end = valueEnd(body, from);
		fields[match[1].toLowerCase()] ??= body.slice(from, end);
		// On to the next field: what looks like one inside a value is not.
		name.lastIndex = end;
	}
	return fields;
}

function valueEnd(body: string, from: number): number {
	const open = body[from];
	if (open !== "{" && open !== '"') {
		return from + body.slice(from).search(/,|$/);
	}
	const close =
		open === "{"
			? closingBrace(body, from + 1)
			: body.indexOf('"', from + 1);
	return close === -1 ? body.length : close + 1;
}

/** Where the brace opened just before `from` closes, or -1. */
function closingBrace(text: string, from: number): number {
	let depth = 1;
	for (let i = from; i < text.length; i++) {
		if (text[i] === "\\") i++;
		else if (text[i] === "{") depth++;
		else if (text[i] === "}" && --depth === 0) return i;
	}
	return -1;
}

/** Where an entry in parentheses ends, or -1: values may have some too. */
function closingParenthesis(text: string, from: number): number {
	let isQuoted = false;
	for (let i = from; i < text.length; i++) {
		if (text[i] === "\\") i++;
		else if (text[i] === '"') isQuoted = !isQuoted;
		else if (text[i] === "{") {
			i = closingBrace(text, i + 1);
			if (i === -1) return -1;
		} else if (text[i] === ")" && !isQuoted) return i;
	}
	return -1;
}

/** Bare words of a value, so {\'E}tude equals Étude. */
function plain(value: string): string {
	return fold(
		value
			.replace(/\\[&%$#_]/g, " ")
			.replace(/\\([ij])(?![a-z])/gi, "$1")
			.replace(/\\(?:[a-z]+\s*|.)/gi, "")
			.replace(/[{}]/g, "")
	)
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}
