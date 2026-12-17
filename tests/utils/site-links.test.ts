import { describe, expect, it } from "vitest";
import {
	CHECKER_REFS_HASH_PREFIX,
	MAX_CHECKER_URL_LENGTH,
	MAX_CHECKER_URL_LENGTH_WINDOWS,
	buildCheckerUrlWithReferences,
} from "../../src/utils/checker-link";
import {
	CITEME_CHECKER_LINK,
	CITEME_TOKEN_LINK,
	CITEME_TOKEN_PLACE,
} from "../../src/utils/constants";
import { describeReferenceCheckFailure } from "../../src/utils/reference-check";
import { loadSaasContract } from "../contracts/saas-contract-source";

const { links } = loadSaasContract();

const references = [
	"Diekelmann, S., & Born, J. (2010). The memory function of sleep. Nature Reviews Neuroscience, 11(2), 114–126. https://doi.org/10.1038/nrn2762",
	"Müller, G. E., & Pilzecker, A. (1900). Experimentelle Beiträge zur Lehre vom Gedächtniss. Zeitschrift für Psychologie, Ergänzungsband 1.",
].join("\n\n");

/** What the checker page does with the fragment (consumeHashRefsPrefill). */
function textTheCheckerReads(url: string): string | null {
	const { hash } = new URL(url);
	if (!hash.startsWith(links.checkerRefsHashPrefix)) return null;
	return decodeURIComponent(hash.slice(links.checkerRefsHashPrefix.length)).trim();
}

describe("Open the CiteMe reference checker", () => {
	it("uses the fragment the checker page reads references from", () => {
		expect(CHECKER_REFS_HASH_PREFIX).toBe(links.checkerRefsHashPrefix);
	});

	it("carries the checked references, so the checker does not open empty", () => {
		const url = buildCheckerUrlWithReferences(
			CITEME_CHECKER_LINK,
			`\n${references}\n`,
			MAX_CHECKER_URL_LENGTH
		);
		expect(url).not.toBeNull();
		expect(textTheCheckerReads(url as string)).toBe(references);
	});

	it("keeps the checker page and its UTM parameters", () => {
		const url = new URL(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				references,
				MAX_CHECKER_URL_LENGTH
			) as string
		);
		expect(url.origin + url.pathname).toBe(
			"https://citeme.app/tools/reference-checker"
		);
		expect(url.searchParams.get("utm_source")).toBe("obsidian");
		expect(url.searchParams.get("utm_medium")).toBe("plugin");
		expect(url.searchParams.get("utm_campaign")).toBe("check_references");
	});

	it("gives up on a list whose link would pass the length limit", () => {
		const fits = buildCheckerUrlWithReferences(
			CITEME_CHECKER_LINK,
			references,
			MAX_CHECKER_URL_LENGTH_WINDOWS
		) as string;
		expect(fits.length).toBeLessThanOrEqual(MAX_CHECKER_URL_LENGTH_WINDOWS);
		expect(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				references,
				fits.length
			)
		).toBe(fits);
		expect(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				references,
				fits.length - 1
			)
		).toBeNull();

		const longList = Array(20).fill(references).join("\n\n");
		expect(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				longList,
				MAX_CHECKER_URL_LENGTH_WINDOWS
			)
		).toBeNull();
		expect(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				longList,
				MAX_CHECKER_URL_LENGTH
			)
		).not.toBeNull();
	});

	it("sends nothing when there is nothing to send", () => {
		expect(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				" \n ",
				MAX_CHECKER_URL_LENGTH
			)
		).toBeNull();
		expect(
			buildCheckerUrlWithReferences(
				CITEME_CHECKER_LINK,
				"Doe \ud800",
				MAX_CHECKER_URL_LENGTH
			)
		).toBeNull();
	});

	it("stays inside Electron's Windows limit and the checker's input limit", () => {
		// shell.openExternal refuses longer URLs on Windows.
		expect(MAX_CHECKER_URL_LENGTH_WINDOWS).toBeLessThanOrEqual(2048);
		// Each character of the encoded text is at least one byte of the
		// text, so a link this long never carries more than the checker
		// accepts (it drops a larger fragment and opens empty).
		expect(MAX_CHECKER_URL_LENGTH).toBeLessThan(links.checkerTextMaxBytes);
	});
});

describe("Create a token", () => {
	it("opens the Account tab of Settings, with UTM parameters", () => {
		const url = new URL(CITEME_TOKEN_LINK);
		expect(url.origin + url.pathname).toBe("https://citeme.app/settings");
		expect(url.hash).toBe("#account");
		expect(links.settingsTabs).toContain("account");
		expect(url.searchParams.get("utm_source")).toBe("obsidian");
		expect(url.searchParams.get("utm_medium")).toBe("plugin");
		expect(url.searchParams.get("utm_campaign")).toBe("token");
	});

	it("relies on Settings to send a signed-out visitor through sign-in and back", () => {
		expect(links.settingsRequiresSignIn).toBe(true);
	});

	it("names where the token is, since sign-in returns to the first tab", () => {
		expect(CITEME_TOKEN_PLACE).toBe("Settings → Account → Integrations");
		for (const failure of [
			describeReferenceCheckFailure(401, "{}", true),
			describeReferenceCheckFailure(
				403,
				JSON.stringify({ error: { code: "QUOTA_EXCEEDED" } }),
				true
			),
		]) {
			expect(failure.action).toBe("replace-token");
			expect(failure.message).toContain(CITEME_TOKEN_PLACE);
		}
	});
});
