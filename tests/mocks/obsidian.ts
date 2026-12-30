/**
 * The parts of Obsidian's runtime the modals use, small enough to run in Node.
 * `SuggestModal` repaints exactly like the app's (read in 1.13.7 and 1.16.2):
 * it calls `getSuggestions` on open and on every input event, and shows
 * `emptyStateText` whenever the answer it gets is empty.
 */
type Listener = (event: FakeEvent) => void;

export interface FakeEvent {
	type: string;
	key?: string;
	preventDefault?: () => void;
}

export class FakeElement {
	static active: FakeElement | null = null;
	children: FakeElement[] = [];
	parent: FakeElement | null = null;
	listeners: Record<string, Listener[]> = {};
	value = "";
	placeholder = "";
	checked = false;
	type = "";

	constructor(
		readonly tag: string,
		public text = "",
		public cls = ""
	) {}

	createEl(
		tag: string,
		options: { text?: string; cls?: string; type?: string } = {}
	): FakeElement {
		const child = new FakeElement(tag, options.text, options.cls);
		child.type = options.type ?? "";
		this.append(child);
		return child;
	}
	createDiv(options?: { text?: string; cls?: string }): FakeElement {
		return this.createEl("div", options);
	}
	createSpan(options?: { text?: string; cls?: string }): FakeElement {
		return this.createEl("span", options);
	}
	append(child: FakeElement): void {
		child.parent = this;
		this.children.push(child);
	}
	/** Moves `sibling` in front of this element, like the DOM does. */
	before(sibling: FakeElement): void {
		if (!this.parent) return;
		if (sibling.parent) {
			sibling.parent.children = sibling.parent.children.filter(
				(child) => child !== sibling
			);
		}
		sibling.parent = this.parent;
		this.parent.children.splice(
			this.parent.children.indexOf(this),
			0,
			sibling
		);
	}
	appendText(text: string): void {
		this.append(new FakeElement("#text", text));
	}
	setText(text: string): void {
		this.text = text;
	}
	addClass(cls: string): void {
		this.cls = `${this.cls} ${cls}`.trim();
	}
	empty(): void {
		this.children = [];
	}
	addEventListener(type: string, listener: Listener): void {
		(this.listeners[type] ??= []).push(listener);
	}
	dispatchEvent(event: FakeEvent): void {
		for (const listener of this.listeners[event.type] ?? [])
			listener(event);
	}
	focus(): void {
		FakeElement.active = this;
	}
	click(): void {
		if (this.type === "checkbox") {
			this.checked = !this.checked;
			this.dispatchEvent({ type: "change" });
		}
		this.dispatchEvent({ type: "click" });
	}

	/** Every element below this one, in document order. */
	all(): FakeElement[] {
		return this.children.flatMap((child) => [child, ...child.all()]);
	}
	find(tag: string): FakeElement | undefined {
		return this.all().find((element) => element.tag === tag);
	}
	textContent(): string {
		return this.text + this.children.map((c) => c.textContent()).join("");
	}
}

export class Modal {
	modalEl = new FakeElement("div");
	contentEl = this.modalEl.createDiv();
	titleEl = this.modalEl.createDiv();
	constructor(readonly app: unknown) {}
	onOpen(): void {
		return;
	}
	onClose(): void {
		return;
	}
	open(): void {
		this.onOpen();
	}
	close(): void {
		this.onClose();
	}
}

export class SuggestModal<T> extends Modal {
	emptyStateText = "No results found.";
	limit = 100;
	inputEl = this.modalEl.createEl("input");
	resultContainerEl = this.modalEl.createDiv();
	/** What the user sees below the input. */
	shown: { items: T[] | null; message: string | null } = {
		items: null,
		message: null,
	};

	constructor(app: unknown) {
		super(app);
		this.inputEl.addEventListener("input", () => this.updateSuggestions());
	}
	setPlaceholder = () => undefined;
	setInstructions = () => undefined;
	getSuggestions(_query: string): T[] | Promise<T[]> {
		return [];
	}
	onOpen(): void {
		this.inputEl.value = "";
		this.updateSuggestions();
	}
	updateSuggestions(): void {
		const show = (items: T[]) => {
			if (items.length === 0) return this.onNoSuggestion();
			this.shown = { items: items.slice(0, this.limit), message: null };
		};
		const answer = this.getSuggestions(this.inputEl.value);
		if (Array.isArray(answer)) show(answer);
		else void answer.then(show);
	}
	onNoSuggestion(): void {
		this.shown = { items: null, message: this.emptyStateText };
	}

	/** Type into the input as a user would. */
	typeQuery(query: string): void {
		this.inputEl.value = query;
		this.inputEl.dispatchEvent({ type: "input" });
	}
}

export class Notice {
	static messages: string[] = [];
	constructor(message: string) {
		Notice.messages.push(message);
	}
}

export class Setting {}
export class App {}
export class PluginSettingTab {}
export class MarkdownView {}
export class Plugin {
	constructor(
		readonly app: unknown,
		readonly manifest: unknown
	) {}
}
export class TFile {
	constructor(
		readonly path: string,
		public content = ""
	) {}
}
export const normalizePath = (path: string) =>
	path.replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, "");

/** Tests replace this with the response they need. */
export const network = {
	respond: async (_url: string, _body?: string): Promise<unknown> => {
		throw new Error("no response set");
	},
};
export const requestUrl = (options: { url: string; body?: string }) =>
	network.respond(options.url, options.body);
