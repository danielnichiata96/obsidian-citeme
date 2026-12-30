import type { Editor } from "obsidian";

type Position = { line: number; ch: number };
type Change = { from: Position; to?: Position; text: string };

/**
 * Stand-in for Obsidian's Editor over a single string buffer. A transaction
 * applies all its changes to the text as it was before (like CodeMirror 6) and
 * is one undo step. Offsets map through edits the same way too: an insertion
 * exactly at the cursor leaves the cursor before the new text.
 *
 * `|` marks the cursor; `[[` and `]]` mark a selection.
 */
export function fakeEditor(marked = "") {
	let from = marked.indexOf("[[");
	let to = -1;
	let text = marked;
	if (from !== -1) {
		to = marked.indexOf("]]") - 2;
		text = marked.replace("[[", "").replace("]]", "");
	} else {
		from = to =
			marked.indexOf("|") === -1 ? marked.length : marked.indexOf("|");
		text = marked.replace("|", "");
	}
	let undoSteps = 0;

	const offset = (pos: Position) =>
		text
			.split("\n")
			.slice(0, pos.line)
			.reduce((sum, line) => sum + line.length + 1, 0) + pos.ch;
	const position = (at: number): Position => {
		const before = text.slice(0, at).split("\n");
		return {
			line: before.length - 1,
			ch: before[before.length - 1].length,
		};
	};

	const editor = {
		getValue: () => text,
		getSelection: () => text.slice(from, to),
		getCursor: (side?: string) => position(side === "from" ? from : to),
		setCursor: (pos: Position) => {
			from = to = offset(pos);
		},
		posToOffset: offset,
		offsetToPos: position,
		transaction: ({ changes }: { changes: Change[] }) => {
			undoSteps++;
			const edits = changes
				.map((c) => ({
					at: offset(c.from),
					end: offset(c.to ?? c.from),
					text: c.text,
				}))
				.sort((a, b) => a.at - b.at);
			let result = "";
			let last = 0;
			const map = (point: number) =>
				edits.reduce(
					(p, e) =>
						e.at < point
							? p +
								e.text.length -
								(Math.min(e.end, point) - e.at)
							: p,
					point
				);
			const [mappedFrom, mappedTo] = [map(from), map(to)];
			for (const edit of edits) {
				if (edit.at < last) throw new Error("overlapping changes");
				result += text.slice(last, edit.at) + edit.text;
				last = edit.end;
			}
			text = result + text.slice(last);
			from = mappedFrom;
			to = mappedTo;
		},
	};

	return {
		editor: editor as unknown as Editor,
		text: () => text,
		undoSteps: () => undoSteps,
		/** Select the first occurrence of these words. */
		select: (words: string) => {
			from = text.indexOf(words);
			if (from === -1) throw new Error(`"${words}" is not in the note`);
			to = from + words.length;
		},
		/** Open another note in the same pane, which keeps its editor. */
		openNote: (other: string) => {
			text = other;
			from = to = 0;
		},
		/** Keep typing where the insertion left the cursor. */
		type: (typed: string) => {
			text = text.slice(0, from) + typed + text.slice(to);
			from = to = from + typed.length;
		},
	};
}
