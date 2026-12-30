/**
 * Reads the parts of the CiteMe web app this plugin depends on, straight from
 * its source. Shared by `scripts/sync-saas-contract.mjs` (writes the snapshot)
 * and `tests/contracts/*` (compare the plugin with the live source, or with
 * the snapshot when the sibling `../citeme` repo is absent, as in CI).
 *
 * v1.0.0 read `formatted.bibliography` and `formatted.inTextNarrative`, which
 * the API never returned, and parsed `X-Quota-*` headers that GET /cite never
 * sends. Every field the plugin reads is now pinned here.
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

export function saasPaths(saasRoot) {
	return {
		styleLoader: resolve(saasRoot, "lib/citations/parser/style-loader.ts"),
		citationTypes: resolve(saasRoot, "types/citation.ts"),
		validationConstants: resolve(saasRoot, "lib/validation/constants.ts"),
		anonymousCiteQuota: resolve(saasRoot, "lib/quota/cite-anonymous.ts"),
		referenceCheckTypes: resolve(saasRoot, "types/reference-check.ts"),
		referenceCheckClassification: resolve(
			saasRoot,
			"lib/reference-check/entry-classification.ts"
		),
		referenceCheckLimits: resolve(saasRoot, "lib/reference-check/limits.ts"),
		referenceCheckMonthlyLimits: resolve(
			saasRoot,
			"lib/product/reference-check-limits.ts"
		),
		checkerPrefill: resolve(saasRoot, "lib/reference-check/persistence.ts"),
		productConstants: resolve(saasRoot, "lib/product/constants.ts"),
		authRedirect: resolve(saasRoot, "lib/auth/redirect.ts"),
		settingsPage: resolve(saasRoot, "app/(app)/settings/settings-content.tsx"),
	};
}

export function hasSaasSource(saasRoot) {
	return Object.values(saasPaths(saasRoot)).every((path) => existsSync(path));
}

export function readSaasContract(saasRoot) {
	const paths = saasPaths(saasRoot);
	const styleLoader = readFileSync(paths.styleLoader, "utf8");
	return {
		styles: extractCuratedStyles(styleLoader),
		noteStyles: extractNoteStyles(styleLoader),
		formattedFields: extractInterfaceFields(
			readFileSync(paths.citationTypes, "utf8"),
			"ApiFormattedCitation"
		),
		sourceTypes: extractStringArray(
			readFileSync(paths.validationConstants, "utf8"),
			"VALID_SOURCE_TYPES"
		),
		anonymousDailyHeaders: extractDailyHeaders(
			readFileSync(paths.anonymousCiteQuota, "utf8")
		),
		referenceCheck: readReferenceCheckContract(paths),
		links: readLinksContract(paths),
	};
}

/**
 * Curated styles = STYLES entries with a CSL file (bibtex/ris have `file: ''`),
 * which is how the web app derives CURATED_STYLE_IDS. Returns slug → name,
 * with keys sorted for a stable snapshot.
 */
function extractCuratedStyles(source) {
	const entry =
		/^\s*'([a-z0-9-]+)':\s*\{\s*\n\s*name:\s*(['"])(.*?)\2,\s*\n\s*file:\s*(['"])(.*?)\4/gm;
	const styles = {};
	for (const match of source.matchAll(entry)) {
		const [, slug, , name, , file] = match;
		if (file !== "") styles[slug] = name;
	}
	if (Object.keys(styles).length === 0) {
		throw new Error("Could not read STYLES from style-loader.ts");
	}
	return Object.fromEntries(
		Object.keys(styles)
			.sort()
			.map((slug) => [slug, styles[slug]])
	);
}

/** Styles whose in-text citation is a footnote's text, sorted. */
function extractNoteStyles(source) {
	const entry = /^\s*'([a-z0-9-]+)':\s*\{[^}]*?citationFormat:\s*'note'/gm;
	const slugs = [...source.matchAll(entry)].map((match) => match[1]);
	if (slugs.length === 0) {
		throw new Error("Could not read the note styles from style-loader.ts");
	}
	return slugs.sort();
}

/** Required (non-optional) field names of an exported interface, sorted. */
function extractInterfaceFields(source, name) {
	const block = source.match(
		new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`)
	);
	if (!block) {
		throw new Error(`Could not find interface ${name} in SaaS source`);
	}
	return [...block[1].matchAll(/^\s*([A-Za-z_]\w*):/gm)]
		.map((match) => match[1])
		.sort();
}

/**
 * What "Check references in this note" depends on: the status and
 * verification-kind values the report uses, the issue codes that demote a
 * matched reference to "needs review", and the anonymous limits the plugin
 * explains to the user.
 */
function readReferenceCheckContract(paths) {
	const types = readFileSync(paths.referenceCheckTypes, "utf8");
	return {
		statuses: extractStringUnion(types, "ReferenceStatus"),
		verificationKinds: extractStringUnion(types, "ReferenceVerificationKind"),
		reviewIssueCodes: extractStringSet(
			readFileSync(paths.referenceCheckClassification, "utf8"),
			"REVIEW_TRIGGERING_ISSUE_CODES"
		),
		anonymousReferencesPerCheck: extractNumberConstant(
			readFileSync(paths.referenceCheckLimits, "utf8"),
			"ANON_REF_CHECK_LIMIT"
		),
		anonymousChecksPerMonth: extractNumberConstant(
			readFileSync(paths.referenceCheckMonthlyLimits, "utf8"),
			"ANONYMOUS_MONTHLY_REFERENCE_CHECK_LIMIT"
		),
	};
}

/**
 * What the plugin's links to the web app rely on: the fragment the checker
 * page reads references from and its input limit, that Settings sends a
 * signed-out visitor through sign-in and back, and the Settings tabs a
 * fragment can open (the token lives on `account`).
 */
function readLinksContract(paths) {
	const prefill = readFileSync(paths.checkerPrefill, "utf8").match(
		/const HASH_REFS_PREFIX = '([^']+)'/
	);
	if (!prefill) throw new Error("Could not find HASH_REFS_PREFIX in SaaS source");
	const tabs = readFileSync(paths.settingsPage, "utf8").match(
		/const TABS = \[([^\]]*)\]/
	);
	if (!tabs) throw new Error("Could not find the Settings TABS in SaaS source");
	return {
		checkerRefsHashPrefix: prefill[1],
		checkerTextMaxBytes: extractProductConstant(
			readFileSync(paths.productConstants, "utf8"),
			"REFERENCE_CHECK_MAX_SIZE_BYTES"
		),
		settingsRequiresSignIn: extractStringArray(
			readFileSync(paths.authRedirect, "utf8"),
			"PROTECTED_ROUTE_PREFIXES"
		).includes("/settings"),
		settingsTabs: [...tabs[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(),
	};
}

/** Members of `export const NAME = ['a', 'b'];`, in source order. */
function extractStringArray(source, name) {
	const block = source.match(
		new RegExp(`export const ${name}[^=]*= \\[([^\\]]*)\\]`)
	);
	if (!block) throw new Error(`Could not find array ${name} in SaaS source`);
	return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/** `export const NAME = 50 * 1024;` → 51200 (digits and `*` only). */
function extractProductConstant(source, name) {
	const match = source.match(
		new RegExp(`export const ${name}\\s*=\\s*([\\d\\s*_]+);`)
	);
	if (!match) throw new Error(`Could not find constant ${name} in SaaS source`);
	return match[1]
		.split("*")
		.map((factor) => Number(factor.replace(/[\s_]/g, "")))
		.reduce((product, factor) => product * factor, 1);
}

/** Members of `export type Name = 'a' | 'b';`, sorted. */
function extractStringUnion(source, name) {
	const block = source.match(
		new RegExp(`export type ${name} =([\\s\\S]*?);`)
	);
	if (!block) throw new Error(`Could not find type ${name} in SaaS source`);
	return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
}

/** Members of `const NAME ... = new Set([...])`, sorted. */
function extractStringSet(source, name) {
	const block = source.match(
		new RegExp(`const ${name}[^=]*= new Set\\(\\[([^\\]]*)\\]`)
	);
	if (!block) throw new Error(`Could not find set ${name} in SaaS source`);
	return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
}

function extractNumberConstant(source, name) {
	const match = source.match(
		new RegExp(`export const ${name}\\s*=\\s*(\\d+)`)
	);
	if (!match) throw new Error(`Could not find constant ${name} in SaaS source`);
	return Number(match[1]);
}

function extractDailyHeaders(source) {
	const headers = [
		...new Set(source.match(/X-RateLimit-Daily-[A-Za-z]+/g) ?? []),
	].sort();
	if (headers.length === 0) {
		throw new Error("Could not find X-RateLimit-Daily-* headers in SaaS source");
	}
	return headers;
}
