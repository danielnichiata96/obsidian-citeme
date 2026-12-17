import { CITEME_TOKEN_PLACE } from "./constants";
import { findHeadingIndex, findSectionEnd } from "./formatter";

/**
 * Client side of CiteMe's reference checker (POST /api/v1/reference-check).
 * The verdict rules mirror the web app's `entry-classification.ts`, and
 * `tests/contracts` pins the values below to its source.
 */

export const REFERENCE_STATUSES = [
	"verified",
	"partial-match",
	"unverified",
] as const;
export type ReferenceStatus = (typeof REFERENCE_STATUSES)[number];

export const VERIFICATION_KINDS = [
	"indexed",
	"web-verified",
	"grey-literature",
	"no-public-source",
	"retracted",
	"not-found",
	"suspicious",
] as const;
export type VerificationKind = (typeof VERIFICATION_KINDS)[number];

/**
 * Issue codes that move a matched reference to "needs review", as in the web
 * app (REVIEW_TRIGGERING_ISSUE_CODES). Each says the identifier and the
 * citation disagree on which work is cited: the DOI differs, the DOI resolves
 * to another title, a second identity check disagrees, or the entry holds
 * more than one reference. Year, title and venue differences fire on too many
 * correct references to be shown as problems.
 */
export const REVIEW_ISSUE_CODES = [
	"doi_mismatch",
	"identity_mismatch",
	"multiple_references",
	"title_conflict",
] as const;

/** Anonymous limits the checker enforces per network; pinned by tests/contracts. */
export const ANONYMOUS_REFERENCES_PER_CHECK = 10;
export const ANONYMOUS_CHECKS_PER_MONTH = 5;

/**
 * Said wherever a free account's check hits a wall. No price: it changes
 * with the region and over time, and the pricing page shows the current one.
 */
export const PRO_OFFER =
	"CiteMe Pro checks longer lists with no monthly limit, and the Thesis Pass gives 30 days of Pro for one payment, with no subscription.";
export const PASS_BUTTON_LABEL = "Get 30 days of Pro";

export interface CheckedReference {
	index: number;
	rawText: string;
	status: ReferenceStatus;
	source: string | null;
	parsed: { title?: string; year?: number; doi?: string };
	found: {
		title?: string;
		doi?: string;
		url?: string;
		year?: number;
		isRetracted?: boolean;
	} | null;
	structuredIssues?: Array<{
		code?: string;
		field: string;
		message: string;
		written?: string;
		found?: string;
	}>;
	likelyHallucinated?: boolean;
	verificationKind?: VerificationKind;
}

export interface ReferenceCheckReport {
	summary: {
		total: number;
		verified: number;
		partialMatch: number;
		unverified: number;
	};
	references: CheckedReference[];
	truncated: boolean;
	totalParsed: number;
}

export interface ReferenceCheckQuota {
	tier: "anonymous" | "free" | "pro";
	monthlyLimit: number | null;
	monthlyRemaining: number | null;
	dailyLimit: number | null;
	dailyRemaining: number | null;
}

export type ReferenceVerdict =
	| "found"
	| "doi-differs"
	| "needs-review"
	| "partial"
	| "grey-literature"
	| "no-public-source"
	| "retracted"
	| "not-found"
	| "possibly-fabricated";

/**
 * Wording is deliberate: "not found" is not "fake". Real works that are not
 * indexed also fail to match, so every negative verdict asks for a check by
 * hand instead of declaring the reference fabricated.
 */
export const VERDICT_LABELS: Record<ReferenceVerdict, string> = {
	found: "Found",
	"doi-differs": "Found, but the DOI differs",
	"needs-review": "Found, but needs review",
	partial: "Partial match",
	"grey-literature": "Not indexed (grey literature)",
	"no-public-source": "Legal document, check it at the official source",
	retracted: "Retracted",
	"not-found": "Not found, check by hand",
	"possibly-fabricated": "Possibly fabricated, check by hand",
};

export function classifyReference(ref: CheckedReference): ReferenceVerdict {
	if (
		ref.verificationKind === "retracted" ||
		ref.found?.isRetracted === true
	) {
		return "retracted";
	}
	if (
		ref.likelyHallucinated === true ||
		ref.verificationKind === "suspicious"
	) {
		return "possibly-fabricated";
	}
	if (ref.verificationKind === "grey-literature") return "grey-literature";
	// A law or court decision with no record: the scholarly indexes do not
	// hold these and many have no public source to query, so the web app asks
	// for a check at the official source instead of calling it "not found".
	if (ref.verificationKind === "no-public-source") return "no-public-source";
	if (ref.status === "partial-match") return "partial";
	if (ref.status === "unverified") return "not-found";
	const reviewIssue = findReviewIssue(ref);
	if (reviewIssue) {
		return reviewIssue.code === "doi_mismatch"
			? "doi-differs"
			: "needs-review";
	}
	return "found";
}

/**
 * The issue that sends a matched reference to review; a DOI difference wins,
 * because the plugin can show both DOIs.
 */
export function findReviewIssue(
	ref: CheckedReference
): NonNullable<CheckedReference["structuredIssues"]>[number] | undefined {
	const reviewCodes: readonly string[] = REVIEW_ISSUE_CODES;
	const issues = (ref.structuredIssues ?? []).filter(
		(issue) => issue.code !== undefined && reviewCodes.includes(issue.code)
	);
	return issues.find((issue) => issue.code === "doi_mismatch") ?? issues[0];
}

export function countVerdicts(references: CheckedReference[]): {
	found: number;
	review: number;
	notFound: number;
} {
	const counts = { found: 0, review: 0, notFound: 0 };
	for (const ref of references) {
		const verdict = classifyReference(ref);
		if (verdict === "found") counts.found += 1;
		else if (verdict === "not-found" || verdict === "possibly-fabricated") {
			counts.notFound += 1;
		} else counts.review += 1;
	}
	return counts;
}

/** The entries under the References heading, or null when there are none. */
export function extractReferencesForCheck(
	content: string,
	heading: string
): string | null {
	const lines = content.split("\n");
	const headingIndex = findHeadingIndex(lines, heading.trim());
	if (headingIndex === -1) return null;
	const sectionEnd = findSectionEnd(lines, headingIndex);
	const text = withoutFootnotes(lines.slice(headingIndex + 1, sectionEnd))
		.join("\n")
		.trim();
	return text || null;
}

/**
 * Footnote definitions often sit at the very end of a note, inside the last
 * section, and they are not references. A definition continues on indented
 * lines, across blank lines, until the next line that is not indented.
 */
function withoutFootnotes(lines: string[]): string[] {
	const kept: string[] = [];
	let inFootnote = false;
	for (const line of lines) {
		if (/^ {0,3}\[\^[^\]]+\]:/.test(line)) {
			inFootnote = true;
			continue;
		}
		if (inFootnote && (line.trim() === "" || /^(\t| {2,})/.test(line))) {
			continue;
		}
		inFootnote = false;
		kept.push(line);
	}
	return kept;
}

export function normalizeReferenceCheckResponse(json: unknown): {
	report: ReferenceCheckReport;
	quota: ReferenceCheckQuota | null;
} {
	const data = isRecord(json) && isRecord(json.data) ? json.data : null;
	const report = data && isRecord(data.report) ? data.report : null;
	if (
		!report ||
		!Array.isArray(report.references) ||
		!isRecord(report.summary)
	) {
		throw new Error("Unexpected reference check response");
	}
	return {
		report: report as unknown as ReferenceCheckReport,
		quota: isRecord(data?.quota)
			? (data?.quota as unknown as ReferenceCheckQuota)
			: null,
	};
}

/** What the result modal offers next to an error message. */
export type CheckFailureAction =
	| "add-token"
	| "replace-token"
	| "upgrade"
	| null;

export interface CheckFailure {
	action: CheckFailureAction;
	message: string;
}

/** Turn an error response from the checker into a message a user can act on. */
export function describeReferenceCheckFailure(
	status: number,
	body: string,
	hasToken: boolean
): CheckFailure {
	const error = parseErrorBody(body);
	const details = isRecord(error.details) ? error.details : {};
	const quota = isRecord(details.quota) ? details.quota : {};

	// The server serves an unrecognized token the anonymous limits rather
	// than a 401, so an anonymous limit with a token set means the token
	// was ignored.
	const hitAnonymousLimit =
		(status === 403 && error.code === "QUOTA_EXCEEDED") ||
		(status === 429 && quota.tier === "anonymous");
	if (hasToken && hitAnonymousLimit) {
		return {
			action: "replace-token",
			message: `CiteMe did not recognize the token in the plugin settings, so this check ran on the free limits and reached them. Create a new token on citeme.app in ${CITEME_TOKEN_PLACE} and paste it into the plugin settings.`,
		};
	}
	if (status === 400 && error.code?.startsWith("VALIDATION")) {
		return {
			action: null,
			message:
				"There is nothing to check yet. Select at least one full reference, or put your references under the References heading.",
		};
	}
	if (status === 403 && error.code === "QUOTA_EXCEEDED") {
		return {
			action: "add-token",
			message: `Without a CiteMe account, a check covers up to ${ANONYMOUS_REFERENCES_PER_CHECK} references. Select up to ${ANONYMOUS_REFERENCES_PER_CHECK} and check the selection, or add a CiteMe token in the plugin settings to check the whole list.`,
		};
	}
	if (status === 429) {
		if (quota.tier === "anonymous") {
			return {
				action: "add-token",
				message:
					details.scope === "daily"
						? "This network has used today's free checks. Try again tomorrow, or add a CiteMe token in the plugin settings."
						: `This network has used its ${ANONYMOUS_CHECKS_PER_MONTH} free checks this month. Add a CiteMe token in the plugin settings to check with your account.`,
			};
		}
		if (quota.tier === "free") {
			return {
				action: "upgrade",
				message: `Your CiteMe plan has used this month's checks. ${PRO_OFFER}`,
			};
		}
	}
	if (status === 401) {
		return {
			action: "replace-token",
			message: `CiteMe did not accept the token in the plugin settings. Create a new token on citeme.app in ${CITEME_TOKEN_PLACE}.`,
		};
	}
	if (status === 413) {
		return {
			action: null,
			message:
				"This list is too long to check at once. Select part of it and check the selection.",
		};
	}
	return {
		action: null,
		message: error.message ?? `CiteMe returned an error (${status}).`,
	};
}

function parseErrorBody(body: string): {
	code?: string;
	message?: string;
	details?: unknown;
} {
	try {
		const json: unknown = JSON.parse(body);
		const error =
			isRecord(json) && isRecord(json.error) ? json.error : null;
		if (!error) return {};
		return {
			code: typeof error.code === "string" ? error.code : undefined,
			message:
				typeof error.message === "string" && error.message.trim()
					? error.message.trim()
					: undefined,
			details: error.details,
		};
	} catch {
		return {};
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}
