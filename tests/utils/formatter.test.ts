import { describe, it, expect } from "vitest";
import {
	insertCitation,
	insertText,
	type InsertOptions,
} from "../../src/utils/formatter";
import type { CitationResult } from "../../src/utils/citation-result";
import { fakeEditor } from "../mocks/editor";

function work(
	overrides: Partial<CitationResult["paper"]>,
	formatted: CitationResult["formatted"]
): CitationResult {
	return {
		paper: {
			id: "w",
			title: "Untitled",
			authors: [],
			year: null,
			doi: null,
			venue: null,
			citationCount: 0,
			abstract: null,
			...overrides,
		},
		formatted,
	};
}

const lecun = work(
	{
		title: "Deep learning",
		authors: ["Yann LeCun", "Yoshua Bengio"],
		year: 2015,
		doi: "10.1038/nature14539",
	},
	{
		reference:
			"LeCun, Y., & Bengio, Y. (2015). Deep learning. *Nature*, *521*, 436–444. https://doi.org/10.1038/nature14539",
		inText: "(LeCun & Bengio, 2015)",
	}
);

function insert(
	note: string,
	result: CitationResult = lecun,
	options: Partial<InsertOptions> = {}
) {
	const fake = fakeEditor(note);
	insertCitation(fake.editor, result, {
		style: "apa",
		format: "both",
		addToReferences: true,
		referencesHeading: "## References",
		...options,
	});
	return fake;
}

/** A one-line reference whose first words decide where it sorts. */
const entry = (reference: string) =>
	work({ title: reference }, { reference, inText: "(x)" });

describe("insertCitation", () => {
	it("inserts the reference at the cursor in bibliography mode", () => {
		// 1.0.0 read a `bibliography` field the API never sent and inserted
		// nothing in this mode.
		expect(insert("Intro ", lecun, { format: "bibliography" }).text()).toBe(
			`Intro ${lecun.formatted.reference}`
		);
	});

	it("puts the in-text citation at the cursor and the reference under References", () => {
		expect(insert("Claim |. More.").text()).toBe(
			`Claim (LeCun & Bengio, 2015). More.\n\n## References\n\n${lecun.formatted.reference}\n`
		);
	});

	it("adds the reference in in-text mode only when the setting asks for it", () => {
		const inText = { format: "inText" as const };
		expect(
			insert("Claim ", lecun, {
				...inText,
				addToReferences: false,
			}).text()
		).toBe("Claim (LeCun & Bengio, 2015)");
		expect(insert("Claim ", lecun, inText).text()).toContain(
			"## References"
		);
	});

	it.each(["bibliography", "inText", "both"] as const)(
		"leaves the cursor after the inserted citation in %s mode",
		(format) => {
			// Obsidian kept the cursor before the inserted text, so the next
			// keystroke landed in front of the citation.
			const fake = insert("Claim | and more", lecun, { format });
			fake.type(".");
			const inserted =
				format === "bibliography"
					? lecun.formatted.reference
					: lecun.formatted.inText;
			expect(fake.text()).toContain(`Claim ${inserted}. and more`);
		}
	);

	it.each(["bibliography", "inText", "both"] as const)(
		"takes one undo to revert %s mode",
		(format) => {
			expect(insert("Claim ", lecun, { format }).undoSteps()).toBe(1);
		}
	);
});

describe("citing from selected text", () => {
	it.each([
		["the words", "Losses loom [[LeCun Bengio 2015]] in most cases"],
		[
			"the spaces around them stay",
			"Losses loom[[ LeCun Bengio 2015 ]]in most cases",
		],
	])("puts the citation in place of the selection: %s", (_case, note) => {
		// 1.2.1 left the search words in and glued the citation to them.
		expect(
			insert(note, lecun, {
				format: "inText",
				addToReferences: false,
				replaceSelection: true,
			}).text()
		).toBe("Losses loom (LeCun & Bengio, 2015) in most cases");
	});

	it("keeps the selected text when the search did not come from it", () => {
		expect(
			insert("A [[claim]] here", lecun, {
				format: "inText",
				addToReferences: false,
			}).text()
		).toBe("A claim(LeCun & Bengio, 2015) here");
	});
});

describe("citing with a key", () => {
	it("inserts only the key, and leaves the reference list to Pandoc", () => {
		const fake = fakeEditor("Losses loom [[kahneman 1979]] in most cases");
		insertText(fake.editor, "[@kahneman1979]", true);
		fake.type(",");
		expect(fake.text()).toBe("Losses loom [@kahneman1979], in most cases");
		expect(fake.undoSteps()).toBe(1);
	});
});

describe("a work that is already listed", () => {
	const listed = (reference: string) =>
		`Text |\n\n## References\n\n${reference}\n`;
	const entries = (text: string) =>
		text.split("## References")[1].trim().split(/\n\n+/);

	it.each([
		["a link", "LeCun Y. Deep nets. https://doi.org/10.1038/nature14539"],
		[
			"a link and a final period",
			"LeCun Y. Deep nets. https://doi.org/10.1038/nature14539.",
		],
		["after doi:", "LeCun Y. Deep nets. doi:10.1038/nature14539"],
		[
			"after doi: and a space",
			"LeCun Y. Deep nets. doi: 10.1038/nature14539.",
		],
		[
			"a Markdown link",
			"LeCun Y. [Deep nets](https://doi.org/10.1038/nature14539), 2015",
		],
		[
			"the old resolver, in capitals",
			"LeCun Y. Deep nets. http://dx.doi.org/10.1038/NATURE14539",
		],
		["in parentheses", "LeCun Y. Deep nets (doi:10.1038/nature14539)"],
	])("is found by a DOI printed as %s", (_form, reference) => {
		expect(entries(insert(listed(reference)).text())).toEqual([reference]);
	});

	it("is not confused with a longer DOI that starts the same way", () => {
		const other =
			"Other, A. (2015). Else. https://doi.org/10.1038/nature145391";
		expect(entries(insert(listed(other)).text())).toHaveLength(2);
	});

	it("matches a DOI that has parentheses in it", () => {
		const doi = "10.1000/xyz(12)3";
		const reference = `Álvarez, J. Estudio. https://doi.org/${doi}`;
		const alvarez = work(
			{ title: "Estudio", doi },
			{ reference: "Otro texto", inText: "(x)" }
		);
		expect(entries(insert(listed(reference), alvarez).text())).toEqual([
			reference,
		]);
	});

	it("is found without a DOI by its title, author and year", () => {
		// ABNT prints the access date, so the same book differs from one day
		// to the next.
		const freire = (day: number) =>
			work(
				{
					title: "Pedagogia do oprimido",
					authors: ["Paulo Freire"],
					year: 2014,
				},
				{
					reference: `FREIRE, Paulo. **Pedagogia do Oprimido**. Paz e Terra, 2014. Acesso em: ${day} dez. 2026.`,
					inText: "(Freire, 2014)",
				}
			);
		expect(
			entries(
				insert(
					listed(freire(29).formatted.reference),
					freire(30)
				).text()
			)
		).toEqual([freire(29).formatted.reference]);
	});

	it("is found when its title has italics in it", () => {
		const doi = "10.1038/35048692";
		const reference =
			"Kaul, S. The genome of *Arabidopsis thaliana*. Nature 408 (2000).";
		const genome = work(
			{
				title: "The genome of <i>Arabidopsis thaliana</i>",
				authors: ["Samir Kaul"],
				year: 2000,
				doi,
			},
			{ reference: `${reference} https://doi.org/${doi}`, inText: "(x)" }
		);
		expect(entries(insert(listed(reference), genome).text())).toEqual([
			reference,
		]);
	});

	it("is told apart from a longer title and from the same title under another DOI", () => {
		const longer = "LeCun, Y. (2015). Deep learning for vision. *Nature*.";
		expect(entries(insert(listed(longer)).text())).toHaveLength(2);
		const twin =
			"LeCun, Y. (2015). Deep learning. *Science*. https://doi.org/10.1126/other";
		expect(entries(insert(listed(twin)).text())).toHaveLength(2);
	});

	it("is still added to the list when only the body links to it", () => {
		const note = insert(
			"See https://doi.org/10.1038/nature14539 for more. |"
		);
		expect(note.text()).toContain(
			`## References\n\n${lecun.formatted.reference}`
		);
	});
});

describe("finding the reference list", () => {
	it.each([
		"# References",
		"### References",
		"## references:",
		"## 6. References",
		"## **References**",
		"## Reference list",
		"## Bibliography",
		"# Works Cited",
		"## Referências",
		"# Referências bibliográficas",
		"## Bibliografia",
		"## Referencias",
		"## Bibliografía",
		"## Références",
		"## Bibliographie",
		"## Literaturverzeichnis",
	])("adds to the note's own list under %s", (heading) => {
		expect(insert(`Text |\n\n${heading}\n`).text()).toBe(
			`Text (LeCun & Bengio, 2015)\n\n${heading}\n\n${lecun.formatted.reference}\n`
		);
	});

	it("prefers the heading from the settings over another list", () => {
		const text = insert(
			"Text |\n\n## References\n\n## Bibliography\n"
		).text();
		expect(text.indexOf("LeCun, Y.")).toBeLessThan(
			text.indexOf("## Bibliography")
		);
	});

	it("keeps a heading the user chose apart from a References list", () => {
		const text = insert("## References\n\nMine\n\nText |", lecun, {
			referencesHeading: "## Further reading",
		}).text();
		expect(text).toContain(
			`## Further reading\n\n${lecun.formatted.reference}`
		);
	});

	it.each([
		["a longer heading", "## References to earlier work"],
		["a comment in a code block", "```sh\n# References\n```"],
		["the frontmatter", "---\n# References\n---"],
	])("does not take %s for the list", (_case, other) => {
		const text = insert(`${other}\n\nText `).text();
		expect(text).toContain(
			`\n\n## References\n\n${lecun.formatted.reference}\n`
		);
	});
});

describe("the order of the list", () => {
	const list = (...references: string[]) =>
		references
			.reduce(
				(note, reference) =>
					insert(`|${note}`, entry(reference)).text(),
				""
			)
			.split("## References")[1]
			.trim()
			.split(/\n\n+/);

	it("ignores accents, italics and quotation marks, and is not split by case", () => {
		// 1.2.1 compared raw characters: "*Depressive" came first and
		// "Álvarez" after "Zimmerman".
		expect(
			list(
				"Zimmerman, B. (2002).",
				"*Depressive disorder*. (n.d.).",
				"Álvarez, J. (2018).",
				"“Editorial”. (2020).",
				"van Dijk, T. (1997).",
				"Braun, V. (2006).",
				"Östlund, U. (2011)."
			)
		).toEqual([
			"Álvarez, J. (2018).",
			"Braun, V. (2006).",
			"*Depressive disorder*. (n.d.).",
			"“Editorial”. (2020).",
			"Östlund, U. (2011).",
			"van Dijk, T. (1997).",
			"Zimmerman, B. (2002).",
		]);
	});

	it("puts a shorter surname, and an author alone, before the longer one", () => {
		expect(
			list(
				"Smith-Jones, A. (2003).",
				"Browning, A. (1999).",
				"Kahneman, D., & Tversky, A. (1979).",
				"Brown, J. (2010).",
				"Smith, B. (2001).",
				"Kahneman, D. (2011)."
			)
		).toEqual([
			"Brown, J. (2010).",
			"Browning, A. (1999).",
			"Kahneman, D. (2011).",
			"Kahneman, D., & Tversky, A. (1979).",
			"Smith, B. (2001).",
			"Smith-Jones, A. (2003).",
		]);
	});
});

describe("text around the reference list", () => {
	it("keeps what follows the list below it, one blank line apart", () => {
		expect(
			insert(
				"Text |\n\n## References\n\nAdams, A.\n\n## Notes\n\nMine"
			).text()
		).toContain(
			`Adams, A.\n\n${lecun.formatted.reference}\n\n## Notes\n\nMine`
		);
		expect(insert("Text |\n\n## References\n## Notes").text()).toContain(
			`## References\n\n${lecun.formatted.reference}\n\n## Notes`
		);
	});

	it("sorts among the entries, not the headings, of a divided list", () => {
		expect(
			insert(
				"Text |\n\n## References\n\n### Papers\nAdams, A.\n\nZola, E."
			).text()
		).toContain(
			`### Papers\nAdams, A.\n\n${lecun.formatted.reference}\n\nZola, E.`
		);
	});

	it("does not end the list at a line that starts with a tag", () => {
		expect(
			insert(
				"Text |\n\n## References\n\nAdams, A.\n\n#biology\n\nKuhn, T.\n\nZola, E."
			).text()
		).toContain(`Kuhn, T.\n\n${lecun.formatted.reference}\n\nZola, E.`);
	});

	it("leaves the note's footnotes at the end", () => {
		const footnote = "[^1]: Zeta aside.\n    Second line.";
		expect(
			insert(
				`Text[^1] |\n\n## References\n\nAdams, A.\n\n${footnote}\n`
			).text()
		).toContain(
			`Adams, A.\n\n${lecun.formatted.reference}\n\n${footnote}\n`
		);
		expect(insert(`Text[^1] |\n\n${footnote}\n`).text()).toBe(
			`Text[^1] (LeCun & Bengio, 2015)\n\n## References\n\n${lecun.formatted.reference}\n\n${footnote}\n`
		);
	});
});
