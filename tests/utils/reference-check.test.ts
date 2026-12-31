import { describe, it, expect } from "vitest";
import liveResponse from "../fixtures/reference-check-response.json";
import {
	ANONYMOUS_CHECKS_PER_MONTH,
	ANONYMOUS_REFERENCES_PER_CHECK,
	REFERENCE_STATUSES,
	REVIEW_ISSUE_CODES,
	VERIFICATION_KINDS,
	classifyReference,
	countVerdicts,
	describeReferenceCheckFailure,
	extractReferencesForCheck,
	normalizeReferenceCheckResponse,
	type CheckedReference,
} from "../../src/utils/reference-check";
import { readViews, visibleText } from "../../src/utils/visible-text";
import { loadSaasContract } from "../contracts/saas-contract-source";

const saasContract = loadSaasContract();

function reference(overrides: Partial<CheckedReference>): CheckedReference {
	return {
		index: 1,
		rawText: "Doe, J. (2020). A title. Journal.",
		status: "verified",
		source: "crossref",
		parsed: { title: "A title" },
		found: { title: "A title", doi: "10.1/x" },
		structuredIssues: [],
		likelyHallucinated: false,
		verificationKind: "indexed",
		...overrides,
	};
}

describe("reference-check contract", () => {
	it("knows every status and verification kind the checker reports", () => {
		expect([...REFERENCE_STATUSES].sort()).toEqual(
			saasContract.referenceCheck.statuses
		);
		expect([...VERIFICATION_KINDS].sort()).toEqual(
			saasContract.referenceCheck.verificationKinds
		);
	});

	it("demotes matched references on the same issue codes as the web app", () => {
		expect([...REVIEW_ISSUE_CODES].sort()).toEqual(
			saasContract.referenceCheck.reviewIssueCodes
		);
	});
});

describe("normalizeReferenceCheckResponse", () => {
	it("reads a live response from POST /api/v1/reference-check", () => {
		const { report, quota } = normalizeReferenceCheckResponse(liveResponse);
		expect(report.references).toHaveLength(3);
		expect(report.references[0].found?.doi).toBe("10.1038/nrn2762");
		expect(quota).toEqual({
			tier: "anonymous",
			monthlyLimit: 5,
			monthlyRemaining: 1,
			dailyLimit: 3,
			dailyRemaining: 2,
		});
	});

	it("rejects a body without a report", () => {
		expect(() =>
			normalizeReferenceCheckResponse({ success: true, data: {} })
		).toThrow();
	});
});

describe("classifyReference", () => {
	it("classifies the live report: two found, one not found", () => {
		const { report } = normalizeReferenceCheckResponse(liveResponse);
		expect(report.references.map(classifyReference)).toEqual([
			"found",
			"found",
			"not-found",
		]);
	});

	it.each([
		[{ verificationKind: "retracted" as const }, "retracted"],
		[{ found: { title: "t", isRetracted: true } }, "retracted"],
		[{ status: "unverified" as const, likelyHallucinated: true }, "possibly-fabricated"],
		[{ status: "unverified" as const, verificationKind: "suspicious" as const }, "possibly-fabricated"],
		[{ status: "unverified" as const, verificationKind: "grey-literature" as const }, "grey-literature"],
		[{ status: "unverified" as const, verificationKind: "no-public-source" as const, found: null }, "no-public-source"],
		[{ status: "unverified" as const, verificationKind: "no-public-source" as const, likelyHallucinated: true }, "possibly-fabricated"],
		[{ status: "partial-match" as const }, "partial"],
		[{ status: "unverified" as const, verificationKind: "not-found" as const, found: null }, "not-found"],
		[{ structuredIssues: [{ code: "doi_mismatch", field: "doi", message: "DOI differs" }] }, "doi-differs"],
		[{ structuredIssues: [{ code: "title_conflict", field: "title", message: "Cited title belongs to a different work than this DOI" }] }, "needs-review"],
		[{ structuredIssues: [{ code: "identity_mismatch", field: "identity", message: "Second identity check disagrees" }] }, "needs-review"],
		[{ structuredIssues: [{ code: "multiple_references", field: "identity", message: "More than one reference" }] }, "needs-review"],
		[{ structuredIssues: [{ code: "title_conflict", field: "title", message: "t" }, { code: "doi_mismatch", field: "doi", message: "d" }] }, "doi-differs"],
		[{ structuredIssues: [{ code: "year_mismatch", field: "year", message: "Year differs" }] }, "found"],
	])("%j → %s", (overrides, verdict) => {
		expect(classifyReference(reference(overrides))).toBe(verdict);
	});
});

describe("countVerdicts", () => {
	it("groups verdicts into found, needs review and not found", () => {
		expect(
			countVerdicts([
				reference({}),
				reference({ status: "partial-match" }),
				reference({ verificationKind: "retracted" }),
				reference({ status: "unverified", found: null, verificationKind: "not-found" }),
				reference({ status: "unverified", likelyHallucinated: true }),
				reference({ status: "unverified", found: null, verificationKind: "no-public-source" }),
			])
		).toEqual({ found: 1, review: 3, notFound: 2 });
	});
});

describe("extractReferencesForCheck", () => {
	const note = [
		"## Systems consolidation",
		"",
		"Sleep matters (Diekelmann & Born, 2010).",
		"",
		"## References",
		"",
		"Diekelmann, S., & Born, J. (2010). The memory function of sleep.",
		"",
		"Girardeau, G. (2021). Brain neural patterns.",
		"",
		"## Notes",
		"",
		"Not a reference.",
	].join("\n");

	it("returns the entries under the References heading", () => {
		expect(extractReferencesForCheck(note, "## References")).toBe(
			"Diekelmann, S., & Born, J. (2010). The memory function of sleep.\n\nGirardeau, G. (2021). Brain neural patterns."
		);
	});

	it("matches the heading the user configured", () => {
		const bibliography = note.replace("## References", "### Bibliography");
		expect(extractReferencesForCheck(bibliography, "### Bibliography")).toContain(
			"Girardeau"
		);
	});

	it("returns null when the note has no references section", () => {
		expect(extractReferencesForCheck("Just text.", "## References")).toBeNull();
	});

	it("leaves footnote definitions at the end of the note out", () => {
		const withFootnotes = `${note.split("## Notes")[0]}[^1]: Interview with the author, 2023.`;
		expect(extractReferencesForCheck(withFootnotes, "## References")).not.toContain(
			"[^1]"
		);
	});

	it("leaves out every line of a multi-line footnote", () => {
		const note = [
			"## References",
			"",
			"Doe, J. (2020). A title. Journal.",
			"",
			"[^1]: Personal note about the interview.",
			"    Confidential continuation of that note.",
			"",
			"    Second paragraph of the same footnote.",
		].join("\n");
		expect(extractReferencesForCheck(note, "## References")).toBe(
			"Doe, J. (2020). A title. Journal."
		);
	});

	it("keeps a reference that follows a footnote", () => {
		const note = [
			"## References",
			"",
			"[^1]: A footnote.",
			"",
			"Doe, J. (2020). A title. Journal.",
		].join("\n");
		expect(extractReferencesForCheck(note, "## References")).toBe(
			"Doe, J. (2020). A title. Journal."
		);
	});

	it("stops at the next heading when the References heading is indented", () => {
		const indented = note.replace("## References", "  ## References");
		expect(extractReferencesForCheck(indented, "## References")).not.toContain(
			"Not a reference"
		);
	});

	it("returns null when the section is empty", () => {
		expect(
			extractReferencesForCheck("## References\n\n## Notes\nx", "## References")
		).toBeNull();
	});
});

describe("text the note hides", () => {
	const doe = "Doe, J. (2020). A title. Journal.";
	const roe = "Roe, R. (2021). Another title. Journal.";
	const extract = (note: string) =>
		extractReferencesForCheck(note, "## References");

	// Every note here was rendered in Obsidian 1.13.7 and 1.16.2. The editor
	// greys out more than the reading view hides, and nothing that either of
	// them hides may be sent. Where the two versions differ the newer one counts.
	it.each([
		["a comment", "%%\n# Bibliography\n\nPRIVATE\n%%"],
		["an HTML comment", "<!--\n# Bibliography\n\nPRIVATE\n-->"],
		["a comment that is never closed", "%%\n# Bibliography\n\nPRIVATE"],
		[
			"an HTML comment that is never closed",
			"<!--\n# Bibliography\n\nPRIVATE",
		],
		[
			"a comment that opens after some text",
			"Idea %%for later\n\n# Bibliography\n\nPRIVATE%%",
		],
		[
			"an HTML comment that opens after some text",
			"Idea <!-- for later\n\n# Bibliography\n\nPRIVATE -->",
		],
		[
			"a comment that only the reading view leaves open",
			"Idea %%for later\n%%\n\n# Bibliography\n\nPRIVATE",
		],
		[
			"a comment in a callout",
			"> [!note] Mine\n> %%\n> # Bibliography\n> PRIVATE\n> %%",
		],
		[
			"a comment in a list item",
			"- Mine\n- %%\n  # Bibliography\n  PRIVATE\n  %%",
		],
		["a folded callout", "> [!note]- Mine\n> # Bibliography\n> PRIVATE"],
		["a math block", "$$\n# Bibliography\nPRIVATE\n$$"],
		["a code block", "```\n# Bibliography\nPRIVATE\n```"],
		[
			"a code block in a list item",
			"- ```\n  # Bibliography\n  PRIVATE\n  ```",
		],
		["indented code", "    # Bibliography\n    PRIVATE"],
	])("a heading in %s is not the reference list", (_where, hidden) => {
		expect(extract(`Body.\n\n${hidden}\n\nNot a reference.`)).toBeNull();
	});

	it.each([
		["a comment", "%% PRIVATE %%"],
		["a comment of several paragraphs", "%%\nPRIVATE\n\nPRIVATE\n%%"],
		["an HTML comment", "<!--\nPRIVATE\n\nPRIVATE\n-->"],
		["a comment in a callout", "> %%\n> PRIVATE\n> %%"],
		["a code block", "```dataview\nLIST PRIVATE\n```"],
		["a math block", "$$\nPRIVATE\n$$"],
		[
			"a comment with a line to the left of its list item",
			"- %%\nPRIVATE\n  %%",
		],
		["math that ends to the left of its list item", "- $$\n  PRIVATE\n$$"],
	])("%s between two entries stays in the note", (_what, hidden) => {
		const text = extract(`## References\n\n${doe}\n\n${hidden}\n\n${roe}`);
		expect(text).not.toContain("PRIVATE");
		expect(text?.split(/\n+/).filter((line) => /\w/.test(line))).toEqual([
			doe,
			roe,
		]);
	});

	it("cuts comments out of the entries themselves", () => {
		expect(
			extract(
				"## References\n\nDoe, J. (2020). %%PRIVATE%% A title. <!-- PRIVATE --> Journal.\n"
			)
		).toBe(doe);
		expect(
			extract(
				`## References %% PRIVATE %%\n\n${doe} %%PRIVATE\n\nPRIVATE%%\n\n${roe}`
			)
		).toBe(`${doe}\n\n\n\n${roe}`);
		expect(
			extract(
				`## References\n\n[Doe](https://doi.org/10.1000/x)%%PRIVATE\nPRIVATE%%`
			)
		).toBe("[Doe](https://doi.org/10.1000/x)");
	});

	it("keeps what only looks like a comment", () => {
		const entries = [
			"Doe, J. The `%%` and `<!--` operators. Journal.",
			"Doe, J. Growth of 5\\%% a year. Journal.",
			"Doe, J. A title. https://doi.org/10.1000/a%%b",
			roe,
		].join("\n\n");
		expect(extract(`## References\n\n${entries}`)).toBe(entries);
	});

	it.each([
		["shown in a code block", "```md\n    ```\n```"],
		["quoted in a code block", "```md\n> ```\n```"],
		["open in indented code", "Type:\n\n    ```"],
		["open in indented code below a quoted list", "> - Type:\n\n    ```"],
		[
			"open in indented code below a list and a callout",
			"- Type:\n\n> [!note] Tip\n> Mine.\n\n     ```",
		],
		["closed in indented code", "    ```\n    a %% b\n    ```"],
		["of a list item", "1. Run:\n\n    ```\n   a %% b\n    ```"],
		[
			"of a list item with a quote in it",
			"- Run:\n  > Mine.\n\n     ```\n   a %% b\n     ```",
		],
		[
			"of a list item that starts with a quote",
			"- > Run:\n\n     ```\n   a %% b\n     ```",
		],
		[
			"of a list item, with lines to its left",
			"- Run:\n  ```sql\n#a\n%% a %%\n--\n  ```",
		],
		[
			"of a list item, with quoted lines to its left",
			"- Run:\n  ```\n>\n> # a\n  ```",
		],
		[
			"of a list item, with empty lines and a quoted one",
			"- Run:\n\n  ```\n\n\n  > <!-- a\n  ```",
		],
		["to the left of a list item", "1. Run:\n\n  ```\na\n  ```"],
		["of a callout", "> Run:\n>    ```\n>    a %% b\n>    ```"],
		["of a footnote", "[^1]: Run:\n\n    ```\n    a %% b\n    ```"],
	])("does not go on past a code fence %s", (_where, code) => {
		expect(extract(`${code}\n\n## References\n\n${doe}`)).toBe(doe);
	});

	it.each([
		["below code with a line left of its list item", "- ```\na\n  ```\n  "],
		[
			"below code in a list item in a quote in another",
			"- > - ```\n  >   a\n  >   ```\n  >\n  >   ",
		],
		["below a quote that code ends", "> ```\n> a\n```\nb\n```\n\n"],
		["below a quote that a list item ends", "- > ```\n  > a\n- > "],
		["below a quote that an empty line ends", "> ```\n> a\n\n"],
		[
			"below a mark that ends a comment in the editor and is text elsewhere",
			"- a\n\n    %%\n\nb\n    %%\n    ",
		],
	])("reads an entry %s", (_where, above) => {
		expect(extract(`## References\n\n${above}${doe}`)).toContain(doe);
	});

	// The number is that of the views in which Obsidian hides PRIVATE.
	it.each([
		["three spaces into a callout", "> ```\n> a\n>    ```\n> Done.", 2],
		["behind a tab in a callout", ">\t```\n>\ta\n>\t```\n>\n> Done.", 2],
		["with a fence in it", "> - Run\n\n  ```md\n    ```\n  ```\n\nDone.", 2],
		[
			"with a fence in it, below a list and a callout",
			"- Run\n\n> Tip.\n\n  ```md\n     ```\n  ```\n\nDone.",
			2,
		],
		[
			"with a fence in it, below a quote in a quote",
			"> - Run\n>\n> > Tip.\n>\n>   ```md\n>      ```\n> ```\n>\n> Done.",
			1,
		],
		[
			"with a fence in it, in the quote of a new list item",
			"- > - Run\n- >   ```md\n  >      ```\n  > ```\n  >\n  > Done.",
			1,
		],
		[
			"with a line that lacks its quote mark",
			"> ```\n$$a$$\n> ```\n> Done.",
			2,
		],
		[
			"with a fence left of its list item",
			"1. ```md\n   x\n ```\n```\nDone.",
			1,
		],
		["that only the editor closes", "- ```\n\na\n  ```\nDone.", 1],
		["open in the list item above", "- ```\n- Done.", 1],
		["open in the quote of the list item above", "- > ```\n- > Done.", 2],
		[
			"open in a list item below a nested one",
			"- a\n  - b\nc\n\n  ```\n\nDone.",
			1,
		],
		["open in a quote", "> ```\n> a\n\nDone.", 2],
		["open in a list item above a heading", "- ```\n# Done.", 1],
		["open in a list item above a comment", "- ```\n%%\na\n%%\nDone.", 1],
		["open in a quote above a list", "> ```\n- Done.", 2],
		["open in a quote above a remark", "> ```\n<!-- a -->\nDone.", 1],
		["open in a quote above math", "> ```\n$$\na\n$$\nDone.", 1],
		["open in a quote above a line", "> ```\n> a\n---\nDone.", 1],
		["open in a list item above a line", "- ```\n  a\n***\nDone.", 1],
		["open in a quote above indented code", "> ```\n> a\n    b\n> Done.", 1],
		[
			"with an indented line that lacks its quote mark",
			"- a\n- > a\n  > ```\n    b\n  > ```\n  > Done.",
			2,
		],
		[
			"in a list item, below a quote that starts empty",
			"- ```\n  a\n\n>\n> Done.",
			1,
		],
		[
			"in a quote in a quote, with a line that lacks one of the marks",
			">> ```\n>> a\n>    b\n>> ```\n>> Done.",
			2,
		],
		[
			"open in an indented quote above indented code",
			" > ```\n > a\n    b\n > Done.",
			1,
		],
		[
			"below a comment that ends in a list",
			"%%\n- a %%\n\n    ```\nDone.",
			1,
		],
		[
			"open in a quoted list item with a line that lacks its quote mark",
			"> - a\nb\n>   ```\n>   c\n> - Done.",
			1,
		],
		[
			"open in the quoted item of a list, with an indented line that lacks its mark",
			"1. > - a\n    b\n   >   ```\n   >   c\n   > - Done.",
			1,
		],
		[
			"that is none in the editor, below a line left of its list item",
			"- a\nb\n\n    ```\n  Done.",
			1,
		],
		[
			"that ends in the editor behind a line without its quote mark",
			"> ```\n    a\n> ```\n> Done.",
			1,
		],
		[
			"in a quote, ended in the editor by the other kind of fence",
			"> ```\n> a\n> ~~~\n> Done.",
			1,
		],
		[
			"in a quote, ended in the editor by a fence behind text",
			"> ```\n> a ```\n> Done.",
			1,
		],
		[
			"in a quoted list item, which is none in the editor",
			"> - ```\n>   Done.",
			1,
		],
		[
			"in a quoted list item, which has a comment behind its fence",
			"> - ``` %% a\n>   b %%\n>   Done.",
			1,
		],
		[
			"below a fence in a quoted list item, which is none in the editor",
			"> - ```\n```\na\n```\nDone.",
			2,
		],
		[
			"in a quote below one with a list, which only shows a fence",
			"> - a\n\n>     ```\n>\n>   Done.",
			1,
		],
		["that only shows a fence", "    ```\nDone.", 2],
	])("sees the comments below code %s", (_where, code, views) => {
		const note = `${code} %% PRIVATE %%\n`;
		// `visibleText` would not tell: it cuts comments out of code too.
		const seeing = readViews(note).filter(({ comments }) =>
			comments.some(
				({ from, to }) => note.slice(from, to) === "%% PRIVATE %%"
			)
		);
		expect(seeing).toHaveLength(views);
	});

	it("is looked for only once in a long note", () => {
		// Looking for the next mark from each line on took 23 seconds here.
		const note = `${"Up 5% a year.\n".repeat(50000)}\n## References\n\n${doe}`;
		const start = performance.now();
		expect(extract(note)).toBe(doe);
		expect(performance.now() - start).toBeLessThan(3000);
	});

	it("comes out at once from a line padded with spaces", () => {
		// Looking for a comment behind each space took 30 seconds here.
		const row = `| a |${" ".repeat(100_000)}| b |`;
		const start = performance.now();
		expect(visibleText(`${row} %%x%%\nend`, 0, row.length + 10)).toBe(
			`${row}\nend`
		);
		expect(performance.now() - start).toBeLessThan(1000);
	});

	it("comes out at once from code full of marks", () => {
		// Looking for the end from each mark on took 5 seconds here.
		const code = `\`\`\`\n${"<!-- ".repeat(30_000)}\n\`\`\``;
		const start = performance.now();
		expect(visibleText(code, 0, code.length)).toBe("```\n\n```");
		expect(performance.now() - start).toBeLessThan(1000);
	});

	it("is cut out of a selection too, wherever the selection starts", () => {
		const select = (marked: string) => {
			const from = marked.indexOf("⟦");
			const to = marked.indexOf("⟧") - 1;
			return visibleText(marked.replace(/[⟦⟧]/g, ""), from, to);
		};
		expect(select(`⟦${doe}\n\n%% PRIVATE %%\n\n${roe}⟧\n`)).toBe(
			`${doe}\n\n\n\n${roe}`
		);
		// The marks themselves are outside the selection.
		expect(select(`%%\nMine: ⟦PRIVATE⟧ notes\n%%`)).toBe("");
		expect(select(`%%\nPRI⟦VATE\n%%\n\n${doe}⟧`)).toBe(doe);
		// Hidden in one view is enough: here from the second mark on in the
		// reading view, and there from the only mark on in the editor.
		expect(select(`⟦${doe} %%\nask\n%%\n\nPRIVATE⟧`)).toBe(doe);
		expect(select(`⟦${doe} %% PRIVATE\n\nPRIVATE⟧`)).toBe(doe);
		// The first mark is code in the reading view, so the next two hide.
		expect(select(`⟦Type:\n\n    %%\n\n${doe} %% PRIVATE %%⟧`)).toBe("Type:");
		// Math shows nothing of a line from the mark on.
		expect(select("⟦$$\na %% PRIVATE\n$$⟧")).toBe("$$\na\n$$");
		// This code goes on to the end, but not in the editor.
		const code = "> ```\n    a\n> ```\n> b";
		expect(select(`⟦${code} %% PRIVATE %% c %% PRIVATE %%⟧`)).toBe(
			`${code} c`
		);
		expect(select(`⟦${code} <!-- PRIVATE -->⟧`)).toBe(code);
		// References kept in a code block are in plain sight.
		expect(select(`\`\`\`\n⟦${doe}⟧\n\`\`\``)).toBe(doe);
		// "Select all" takes in the properties too, which nobody means to cite.
		const note = `---\nstatus: PRIVATE\n---\n${doe}\n`;
		expect(visibleText(note, 0, note.length)).toBe(doe);
		expect(select("---\ncite: ⟦Doe 2020⟧\n---\n")).toBe("Doe 2020");
	});
});

describe("describeReferenceCheckFailure", () => {
	const body = (code: string, message: string, details?: unknown) =>
		JSON.stringify({ success: false, error: { code, message, details } });

	it("pins the anonymous limits it explains to the web app's", () => {
		expect(ANONYMOUS_REFERENCES_PER_CHECK).toBe(
			saasContract.referenceCheck.anonymousReferencesPerCheck
		);
		expect(ANONYMOUS_CHECKS_PER_MONTH).toBe(
			saasContract.referenceCheck.anonymousChecksPerMonth
		);
	});

	it("explains the 10-reference cap and points to a token", () => {
		const failure = describeReferenceCheckFailure(
			403,
			body("QUOTA_EXCEEDED", "Anonymous users are limited to 10 references per check."),
			false
		);
		expect(failure.action).toBe("add-token");
		expect(failure.message).toContain("10 references");
	});

	it("tells an anonymous network it used this month's checks", () => {
		const failure = describeReferenceCheckFailure(
			429,
			body("RATE_LIMIT_EXCEEDED", "Monthly reference check limit reached (5/month).", {
				scope: "monthly",
				quota: { tier: "anonymous" },
			}),
			false
		);
		expect(failure.action).toBe("add-token");
		expect(failure.message).toContain("5 free checks");
	});

	it("offers Pro when a free account runs out", () => {
		const failure = describeReferenceCheckFailure(
			429,
			body("RATE_LIMIT_EXCEEDED", "Monthly reference check limit reached (3/month).", {
				scope: "monthly",
				quota: { tier: "free" },
			}),
			false
		);
		expect(failure.action).toBe("upgrade");
		expect(failure.message).toContain("Thesis Pass");
		expect(failure.message).not.toMatch(/\$|US\$|R\$/);
	});

	it("reports a rejected token", () => {
		const failure = describeReferenceCheckFailure(
			401,
			body("UNAUTHORIZED", "Invalid or expired token"),
			true
		);
		expect(failure.action).toBe("replace-token");
	});

	it("falls back to the server's message", () => {
		const failure = describeReferenceCheckFailure(
			500,
			body("INTERNAL_ERROR", "Reference checking is temporarily unavailable."),
			false
		);
		expect(failure).toEqual({
			action: null,
			message: "Reference checking is temporarily unavailable.",
		});
	});

	// The server serves an unrecognized token the anonymous limits instead of
	// a 401, so the anonymous errors are how a bad token shows up.
	it.each([
		[403, body("QUOTA_EXCEEDED", "Anonymous users are limited to 10 references per check.")],
		[
			429,
			body("RATE_LIMIT_EXCEEDED", "Monthly reference check limit reached (5/month).", {
				scope: "monthly",
				quota: { tier: "anonymous" },
			}),
		],
	])("asks to replace a token the server ignored (%s)", (status, errorBody) => {
		const failure = describeReferenceCheckFailure(status, errorBody, true);
		expect(failure.action).toBe("replace-token");
		expect(failure.message).toContain("did not recognize");
	});

	it("explains a selection too short to check", () => {
		const failure = describeReferenceCheckFailure(
			400,
			body("VALIDATION_MIN_LENGTH", "Too small: expected string to have >=10 characters"),
			false
		);
		expect(failure.message).not.toContain("Too small");
		expect(failure.message).toContain("full reference");
	});
});
