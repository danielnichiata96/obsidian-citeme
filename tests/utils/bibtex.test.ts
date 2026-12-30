import { describe, expect, it } from "vitest";
import {
	addBibtexEntry,
	isBibtexRecord,
	pandocCitation,
} from "../../src/utils/bibtex";

/** Records as the CiteMe API writes them. */
const prospect = `@article{kahneman1979,
  author = {Kahneman, Daniel and Tversky, Amos},
  title = {Prospect Theory: An Analysis of Decision under Risk},
  journal = {Econometrica},
  year = {1979},
  doi = {10.2307/1914185},
  url = {https://doi.org/10.2307/1914185}
}`;
const intuitive = `@article{kahneman1979,
  author = {Kahneman, Daniel and Tversky, Amos},
  title = {Intuitive prediction: Biases and corrective procedures},
  journal = {TIMS Studies in Management Science},
  year = {1979}
}`;
const creswell = `@book{creswell2017,
  author = {Creswell, John W. and Creswell, J. David},
  title = {Research Design: Qualitative, Quantitative, and Mixed Methods Approaches},
  year = {2017},
  publisher = {SAGE Publications},
  isbn = {9781506386690}
}`;

const add = (file: string, record: string) => {
	const result = addBibtexEntry(file, record);
	if (!result) throw new Error("not a BibTeX record");
	return result;
};

describe("addBibtexEntry", () => {
	it("starts a file with the record", () => {
		expect(add("", prospect)).toEqual({
			key: "kahneman1979",
			added: true,
			file: `${prospect}\n`,
		});
	});

	it("keeps the file as it is and adds the record at the end, one blank line apart", () => {
		const own =
			"% My thesis\n@string{jan = {January}}\n\n@book{x, title={X}}";
		expect(add(own, prospect).file).toBe(`${own}\n\n${prospect}\n`);
		expect(add(`${own}\n`, prospect).file).toBe(`${own}\n\n${prospect}\n`);
	});

	it("does not add a work twice", () => {
		const { file } = add(add("", prospect).file, creswell);
		expect(add(file, prospect)).toEqual({
			key: "kahneman1979",
			added: false,
			file,
		});
		expect(add(file, creswell)).toEqual({
			key: "creswell2017",
			added: false,
			file,
		});
	});

	it.each([
		[
			"the DOI in capitals and as a link",
			"@article{KT79, title = {Prospect theory}, doi = {https://doi.org/10.2307/1914185}}",
		],
		[
			"the DOI only in the url",
			'@article{KT79, title = "Prospect theory", url = "http://dx.doi.org/10.2307/1914185"}',
		],
		[
			"the DOI without braces",
			"@article{KT79,\n doi = 10.2307/1914185,\n year = 1979\n}",
		],
		[
			"no DOI, but the same title, year and first author",
			"@article{KT79, author = {Daniel Kahneman and Amos Tversky}, title = {{Prospect Theory}: {{An Analysis}} of Decision under Risk}, date = {1979-03}}",
		],
	])(
		"cites a work under the key it already has in the file: %s",
		(_case, entry) => {
			expect(add(entry, prospect)).toEqual({
				key: "KT79",
				added: false,
				file: entry,
			});
		}
	);

	it("gives a second work with the same key its own", () => {
		const first = add("", prospect).file;
		const second = add(first, intuitive);
		expect(second).toMatchObject({ key: "kahneman1979b", added: true });
		expect(second.file).toContain("@article{kahneman1979b,\n");

		// The API sends "kahneman1979" for it again next time.
		expect(add(second.file, intuitive)).toMatchObject({
			key: "kahneman1979b",
			added: false,
		});

		const third = intuitive.replace(
			"Intuitive prediction",
			"On prediction"
		);
		expect(add(second.file, third).key).toBe("kahneman1979c");
	});

	it("does not reuse a key that differs only in capitals", () => {
		// BibTeX reads them as the same key.
		expect(
			add("@book{Creswell2017, title = {Another book}}", creswell).key
		).toBe("creswell2017b");
	});

	it("tells apart two works that share a title but not the DOI", () => {
		const twin = prospect.replaceAll("10.2307/1914185", "10.1142/other");
		expect(add(prospect, twin)).toMatchObject({
			key: "kahneman1979b",
			added: true,
		});
	});

	it("prefers the entry with the work's DOI to an earlier one with its title", () => {
		const noDoi =
			"@article{first, author = {Kahneman, Daniel}, title = {Prospect Theory: An Analysis of Decision under Risk}, year = 1979}";
		const withDoi =
			"@article{second, title = {Prospect}, doi = {10.2307/1914185}}";
		expect(add(`${noDoi}\n${withDoi}\n`, prospect)).toMatchObject({
			key: "second",
			added: false,
		});
	});

	it.each([
		["author", "author = {Smith, Zoe}, year = {1979}"],
		["year", "author = {Kahneman, Daniel}, year = {1984}"],
	])(
		"tells apart two works with the same key and title but another %s",
		(_field, fields) => {
			const other = `@article{kahneman1979, title = {Intuitive prediction: Biases and corrective procedures}, ${fields}}`;
			expect(add(other, intuitive)).toMatchObject({
				key: "kahneman1979b",
				added: true,
			});
		}
	);

	it("takes an entry with the same key and title for the work when it has no author or year", () => {
		const bare =
			"@article{kahneman1979, title = {Intuitive prediction: Biases and corrective procedures}}";
		expect(add(bare, intuitive).added).toBe(false);
	});

	it("reads entries in parentheses, which BibTeX allows too", () => {
		const own = `@article(kahneman1979, title = {Other})
@book ( KT79, title = {A (b) c)}, note = "a :) in quotes", doi = {10.2307/1914185} )
@string(tims = "TIMS")
`;
		expect(add(own, prospect)).toEqual({
			key: "KT79",
			added: false,
			file: own,
		});
		expect(add(own, intuitive).key).toBe("kahneman1979b");
	});

	it("reads past braces in fields, comments and an entry left open", () => {
		const file = [
			"@comment{creswell2017, @book{creswell2017, title={old}}}",
			"@article{open2001, title = {Never {closed},",
			"@article{note2002, abstract = {See @article{kahneman1979, title={Prospect}} and \\{ more}, title = {Fine}}",
		].join("\n\n");
		expect(add(file, creswell).key).toBe("creswell2017");
		expect(add(file, prospect).key).toBe("kahneman1979");
		expect(add(file, "@article{note2002,\n title = {Fine}\n}").added).toBe(
			false
		);
		expect(add(file, "@article{open2001,\n title = {Other}\n}").key).toBe(
			"open2001b"
		);
	});

	it("changes only the key of a record, whatever its type is called", () => {
		const record =
			"@article{article,\n  title = {On article},\n  note = {}\n}";
		expect(add("@misc{article, title = {Other}}", record).file).toContain(
			"@article{articleb,\n  title = {On article},"
		);
	});

	it("matches a title written with LaTeX accents", () => {
		const file =
			"@article{alvarez2018, author={\\'Alvarez, Jos{\\'e}}, title = {Estudio de la memoria epis{\\'o}dica en Garc{\\'\\i}a}, volume = , year=2018}";
		const record =
			"@article{alvarez2018,\n  author = {Álvarez, José},\n  title = {Estudio de la memoria episódica en García},\n  year = {2018}\n}";
		expect(add(file, record).added).toBe(false);
	});

	it.each([
		"Creswell, J. W. (2017). *Research design*.",
		"",
		"@article{no-end",
	])("refuses an answer that is not a record: %j", (answer) => {
		// The API has sent a formatted citation for some works.
		expect(addBibtexEntry("", answer)).toBeNull();
	});
});

describe("isBibtexRecord", () => {
	it("knows the records of the API", () => {
		for (const record of [prospect, intuitive, creswell]) {
			expect(isBibtexRecord(record)).toBe(true);
			expect(isBibtexRecord(`\n${record}\n`)).toBe(true);
		}
	});

	it.each([
		["without fields or a comma", "@article{key}"],
		["without a key", "@article{, title = {X}}"],
		["whose key is a field", "@article{title = {X}, year = 1}"],
		["that is a comment", "@comment{key, title = {X}}"],
		["that defines a string", "@string{key, x = {X}}"],
		["that is a preamble", "@Preamble{key, x}"],
		["left open", "@article{key, title = {X}"],
		["followed by another", "@article{a, x = 1}\n@article{b, x = 1}"],
		["that is a formatted citation", "Smith, J. (2020). Title."],
	])("refuses one %s, and the file stays as it is", (_case, record) => {
		expect(isBibtexRecord(record)).toBe(false);
		expect(addBibtexEntry("", record)).toBeNull();
	});
});

describe("pandocCitation", () => {
	it.each([
		["kahneman1979", "[@kahneman1979]"],
		["DBLP:conf/nips/Vaswani17", "[@DBLP:conf/nips/Vaswani17]"],
		["müller_2020", "[@müller_2020]"],
		// Pandoc ends a bare key at doubled or final punctuation.
		["smith2020.", "[@{smith2020.}]"],
		["a--b", "[@{a--b}]"],
		["o'brien2001", "[@{o'brien2001}]"],
	])("cites %s as %s", (key, citation) => {
		expect(pandocCitation(key)).toBe(citation);
	});
});
