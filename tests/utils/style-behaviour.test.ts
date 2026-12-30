import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { normalizeCitationResult } from "../../src/utils/citation-result";
import { CITATION_STYLES, NOTE_STYLES } from "../../src/utils/constants";
import { insertCitation, type InsertOptions } from "../../src/utils/formatter";
import { fakeEditor } from "../mocks/editor";

/**
 * What each kind of style does to a note, with the citations the API returns.
 * The API formats one work at a time, so every numbered style calls it 1.
 */
type Work = "lecun" | "creswell" | "braun";
const samples = JSON.parse(
	readFileSync(resolve(__dirname, "../fixtures/style-samples.json"), "utf8")
) as {
	works: Record<Work, object>;
	styles: Record<string, Record<Work, { reference: string; inText: string }>>;
};

const resultFor = (style: string, work: Work) =>
	normalizeCitationResult(
		{ paper: samples.works[work], formatted: samples.styles[style][work] },
		style
	);

function open(
	note: string,
	options: Partial<InsertOptions> & { style: string }
) {
	const fake = fakeEditor(note);
	return {
		...fake,
		cite: (work: Work) =>
			insertCitation(fake.editor, resultFor(options.style, work), {
				format: "both",
				addToReferences: true,
				referencesHeading: "## References",
				...options,
			}),
	};
}

/** Cite LeCun, Creswell, Braun and LeCun again: not in alphabetical order. */
function chapter(style: string) {
	const note = open("A ", { style });
	(["lecun", "creswell", "braun", "lecun"] as const).forEach((work, i) => {
		note.cite(work);
		note.type(` ${"BCDE"[i]} `);
	});
	const [body, rest] = note.text().split("\n\n## References\n\n");
	const [list, ...footnotes] = rest.trim().split(/\n\n(?=\[\^)/);
	return {
		cited: body.split(/ ?[A-E] /).filter(Boolean),
		list: list.split("\n\n"),
		footnotes,
	};
}

const styles = Object.keys(CITATION_STYLES);
const isNumbered = (style: string) =>
	/^\D*1\D*$/.test(samples.styles[style].lecun.inText) &&
	!/\p{L}{4}/u.test(samples.styles[style].lecun.inText);
const numbered = styles.filter(isNumbered);
const notes = styles.filter((style) => NOTE_STYLES.has(style));
const others = styles.filter(
	(style) => !numbered.includes(style) && !notes.includes(style)
);

describe("every style in the picker", () => {
	it("is one of the three kinds", () => {
		expect([numbered.length, notes.length, others.length]).toEqual([
			17, 12, 30,
		]);
	});

	it.each(numbered)(
		"%s numbers works in the order they are cited",
		(style) => {
			const { cited, list, footnotes } = chapter(style);
			expect(
				cited.map((text) => text.replace(/<[^>]*>|\D/g, ""))
			).toEqual(["1", "2", "3", "1"]);
			expect(
				list.map((entry) => /^(?:<sup>)?\D{0,1}(\d+)/.exec(entry)?.[1])
			).toEqual(["1", "2", "3"]);
			expect(list[0]).toMatch(/LeCun/i);
			expect(list[1]).toMatch(/Creswell/i);
			expect(list[2]).toMatch(/Braun/i);
			expect(footnotes).toEqual([]);
		}
	);

	it.each(notes)("%s puts each citation in a footnote", (style) => {
		const { cited, list, footnotes } = chapter(style);
		const text = (work: Work) => resultFor(style, work).formatted.inText;
		expect(cited).toEqual(["[^1]", "[^2]", "[^3]", "[^4]"]);
		expect(footnotes).toEqual([
			`[^1]: ${text("lecun")}`,
			`[^2]: ${text("creswell")}`,
			`[^3]: ${text("braun")}`,
			`[^4]: ${text("lecun")}`,
		]);
		expect(list).toHaveLength(3);
	});

	it.each(others)("%s writes the citation as the API sends it", (style) => {
		const { cited, list, footnotes } = chapter(style);
		const text = (work: Work) => resultFor(style, work).formatted.inText;
		expect(cited).toEqual([
			text("lecun"),
			text("creswell"),
			text("braun"),
			text("lecun"),
		]);
		expect(list).toHaveLength(3);
		expect(footnotes).toEqual([]);
	});
});

describe("numbered styles", () => {
	const reference = (style: string, work: Work, number: number) =>
		resultFor(style, work).formatted.reference.replace("1", String(number));
	const listed = (...entries: string[]) =>
		`Text |\n\n## References\n\n${entries.join("\n\n")}\n`;

	it.each([
		["[7]", "ieee", "[7]"],
		["(7)", "vancouver", "(7)"],
		["7.", "nature", "<sup>7</sup>"],
		["<sup>7</sup>", "science", "(*7*)"],
		["7", "bmj", "[7]"],
	])(
		"cite a listed work with its number, printed as %s",
		(label, style, inText) => {
			const note = open(
				listed(
					`${label} LeCun Y. Nets. doi:10.1038/nature14539`,
					"8. Other"
				),
				{ style }
			);
			note.cite("lecun");
			expect(note.text()).toContain(`Text ${inText}\n`);
			expect(note.text().match(/nature14539/g)).toHaveLength(1);
		}
	);

	it("give a new work the number after the highest one, right below it", () => {
		const note = open(
			listed("[1] Adams. One.", "[12] Zola. Two.", "My own remark."),
			{ style: "ieee" }
		);
		note.cite("braun");
		expect(note.text()).toBe(
			`Text [13]\n\n## References\n\n[1] Adams. One.\n\n[12] Zola. Two.\n\n${reference(
				"ieee",
				"braun",
				13
			)}\n\nMy own remark.\n`
		);
	});

	it("recognise a listed work in a style that prints neither title nor DOI", () => {
		const note = open(listed(reference("rsc", "lecun", 4)), {
			style: "rsc",
		});
		note.cite("lecun");
		expect(note.text()).toBe(
			`Text <sup>4</sup>\n\n## References\n\n${reference("rsc", "lecun", 4)}\n`
		);
	});

	it("read a list without blank lines between its items", () => {
		const note = open(
			"Text |\n\n## References\n\n1. LeCun, doi:10.1038/nature14539\n2. Zola. Two.\n",
			{
				style: "vancouver",
			}
		);
		note.cite("lecun");
		note.cite("braun");
		expect(note.text()).toContain("Text (1)(3)\n");
	});

	it("take the number of the entry with the work's DOI over one with its title", () => {
		const note = open(
			"New |\n\n## References\n\n[1] Y. LeCun. Deep learning. 2015.\n\n[2] Y. LeCun. Deep nets. doi: 10.1038/nature14539.\n",
			{ style: "ieee" }
		);
		note.cite("lecun");
		expect(note.text()).toMatch(/^New \[2\]\n/);
	});

	it("do not read the numbers in code as those of the list", () => {
		const code =
			"```\n[7] Y. LeCun. Deep nets. doi: 10.1038/nature14539.\n```";
		const note = open(`New |\n\n## References\n\n${code}\n`, {
			style: "ieee",
		});
		note.cite("lecun");
		expect(note.text()).toMatch(/^New \[1\]\n/);
		expect(note.text()).toContain(code);
		expect(note.text()).toContain("\n\n[1] Y. LeCun");
	});

	it("continue the numbers of a list in a callout, below it", () => {
		const callout =
			"> [!quote]- My list\n> [2] B. Foo. Bar.\n>\n> %%\n> ask\n> %%\n> [1] A. Foo. Baz.\n> Last read in May.";
		const note = open(`New |\n\n## References\n\n${callout}\n`, {
			style: "ieee",
		});
		note.cite("lecun");
		expect(note.text()).toMatch(/^New \[3\]\n/);
		expect(note.text()).toContain(`${callout}\n\n[3] Y. LeCun`);
	});

	it("do not take a remark quoted below an entry for a part of it", () => {
		const note = open(
			"New |\n\n## References\n\n[1] A. Foo. Bar.\n> Compare doi: 10.1038/nature14539.\n",
			{ style: "ieee" }
		);
		note.cite("lecun");
		expect(note.text()).toMatch(/^New \[2\]\n/);
	});

	it.each([
		["ieee", (n: number) => `[${n}] A. Foo. Bar.`],
		["vancouver", (n: number) => `${n}. Foo A. Bar.`],
		["nature", (n: number) => `${n}. Foo, A. Bar.`],
		["bmj", (n: number) => `${n} Foo A. Bar.`],
	])("go on after 999 in %s", (style, line) => {
		const all = Array.from({ length: 999 }, (_, i) => line(i + 1));
		const lists: Array<[string[], number]> = [
			[all, 1000],
			[all.slice(-1), 1000],
			[[...all, line(1003)], 1004],
		];
		for (const [list, next] of lists) {
			const note = open(
				`New |\n\n## References\n\n${list.join("\n\n")}\n`,
				{ style }
			);
			note.cite("lecun");
			note.type(" ");
			note.cite("creswell");
			note.type(" ");
			note.cite("lecun");
			const numbers = note.text().split("\n")[0].match(/\d+/g);
			expect(numbers?.map(Number)).toEqual([next, next + 1, next]);
		}
	});

	it("do not take a year at the start of an entry for its number", () => {
		const note = open(
			"New |\n\n## References\n\n[1] A. Foo. Bar.\n\n[2019] UKSC 41.\n\n2020 Census of Agriculture. Rome.\n\n(2021) Yearbook. Oslo.\n",
			{ style: "ieee" }
		);
		note.cite("lecun");
		expect(note.text()).toMatch(/^New \[2\]\n/);
	});

	it("list the work also when the setting is off: the number points to it", () => {
		const note = open("Text ", {
			style: "ieee",
			format: "inText",
			addToReferences: false,
		});
		note.cite("lecun");
		expect(note.text()).toContain(
			"Text [1]\n\n## References\n\n[1] Y. LeCun"
		);
	});

	it("do not number the entries of another style", () => {
		const apa =
			"LeCun, Y. (2015). Deep learning. https://doi.org/10.1038/nature14539";
		const note = open(listed(apa), { style: "vancouver" });
		note.cite("lecun");
		expect(note.text()).toBe(
			`Text (1)\n\n## References\n\n${apa}\n\n${reference("vancouver", "lecun", 1)}\n`
		);
	});

	it("continue the numbers around the cursor in bibliography mode", () => {
		const note = open("1. Not this list.\n\n## Reading\n\n", {
			style: "vancouver",
			format: "bibliography",
		});
		note.cite("lecun");
		note.type("\n");
		note.cite("braun");
		expect(note.text()).toBe(
			`1. Not this list.\n\n## Reading\n\n${reference("vancouver", "lecun", 1)}\n${reference("vancouver", "braun", 2)}`
		);
	});
});

describe("footnote styles", () => {
	it("continue after the note's highest footnote and leave named ones alone", () => {
		const own = "[^3]: Mine.\n\n[^smith]: Also mine.";
		const note = open(`One[^3], two[^smith], three|.\n\n${own}\n`, {
			style: "chicago-note",
			format: "inText",
			addToReferences: false,
		});
		note.cite("lecun");
		note.type("!");
		expect(note.text()).toBe(
			`One[^3], two[^smith], three[^4]!.\n\n${own}\n\n[^4]: ${
				resultFor("chicago-note", "lecun").formatted.inText
			}\n`
		);
		expect(note.undoSteps()).toBe(1);
	});

	it("put the footnote in place of the selected words", () => {
		const note = open("Nets learn[[ LeCun 2015]].", {
			style: "oscola",
			replaceSelection: true,
		});
		note.cite("lecun");
		expect(note.text()).toMatch(
			/^Nets learn \[\^1\]\.\n\n## References\n\nLeCun Y, .*\n\n\[\^1\]: Yann LeCun.*\n$/s
		);
	});

	it("write the full reference at the cursor in bibliography mode", () => {
		const note = open("", { style: "mhra", format: "bibliography" });
		note.cite("lecun");
		expect(note.text()).toBe(
			resultFor("mhra", "lecun").formatted.reference
		);
	});
});
