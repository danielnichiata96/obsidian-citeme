import { describe, expect, it } from "vitest";
import { normalizeCitationResult } from "../../src/utils/citation-result";
import { BIBTEX_STYLE, DEFAULT_SETTINGS } from "../../src/utils/constants";

/** Markup and entities that the HTML converter would rewrite or delete. */
const BIBTEX = [
	"@article{smith2020,",
	"  title = {Role of <i>E. coli</i> \\& friends},",
	"  abstract = {Significant (p<n) in groups with BMI >30 \\&amp; more}",
	"}",
].join("\n");

const raw = (reference: string) => ({
	paper: { id: "p1", title: "Role of E. coli" },
	formatted: { reference, inText: "\\cite{smith2020}" },
});

describe("normalizeCitationResult", () => {
	it("leaves a BibTeX record exactly as the API sent it", () => {
		const result = normalizeCitationResult(raw(BIBTEX), BIBTEX_STYLE);

		expect(result.formatted.reference).toBe(BIBTEX);
	});

	it("still converts the HTML of a formatted citation", () => {
		const result = normalizeCitationResult(raw("<i>Nature</i>"), "apa");

		expect(result.formatted.reference).toBe("*Nature*");
	});
});

describe("BibTeX in citation notes", () => {
	it("is off until the user turns it on", () => {
		expect(DEFAULT_SETTINGS.includeBibtexInNote).toBe(false);
	});
});
