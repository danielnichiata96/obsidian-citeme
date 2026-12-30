/**
 * Several edits to one text, each made against the result of the ones before
 * it, handed over as one set of changes to the original. The editor applies
 * them in a single transaction, so one undo reverts the whole insertion.
 */
export interface Change {
	/** Offsets in the original text. */
	from: number;
	to: number;
	text: string;
}

export class Draft {
	private readonly edits: Change[] = [];

	constructor(private readonly original: string) {}

	/** The text with every edit so far. */
	get text(): string {
		let text = "";
		let last = 0;
		for (const edit of this.edits) {
			text += this.original.slice(last, edit.from) + edit.text;
			last = edit.to;
		}
		return text + this.original.slice(last);
	}

	get changes(): readonly Change[] {
		return this.edits;
	}

	/** Replace a range of the original. Has to come before any `insert`. */
	replace(from: number, to: number, text: string): void {
		this.edits.push({ from, to, text });
	}

	/** Insert at an offset of the current text. */
	insert(at: number, text: string): void {
		let shift = 0;
		let index = 0;
		for (; index < this.edits.length; index++) {
			const edit = this.edits[index];
			const start = edit.from + shift;
			if (at < start) break;
			if (at <= start + edit.text.length) {
				const inside = at - start;
				edit.text =
					edit.text.slice(0, inside) + text + edit.text.slice(inside);
				return;
			}
			shift += edit.text.length - (edit.to - edit.from);
		}
		const from = at - shift;
		this.edits.splice(index, 0, { from, to: from, text });
	}
}
