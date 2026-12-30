import { readFileSync } from "fs";
import { resolve } from "path";
import { hasSaasSource, readSaasContract } from "../../scripts/saas-contract.mjs";

export interface SaasContractSnapshot {
	/** Curated style slug → display name. */
	styles: Record<string, string>;
	/** Curated styles whose in-text citation is the text of a footnote. */
	noteStyles: string[];
	/** Required fields of each result's `formatted` object. */
	formattedFields: string[];
	/** Values `sourceType` accepts in GET /api/v1/cite. */
	sourceTypes: string[];
	/** Rate-limit headers GET /api/v1/cite sends to anonymous callers. */
	anonymousDailyHeaders: string[];
	/** What POST /api/v1/reference-check reports and how it limits anonymous use. */
	referenceCheck: {
		statuses: string[];
		verificationKinds: string[];
		reviewIssueCodes: string[];
		anonymousReferencesPerCheck: number;
		anonymousChecksPerMonth: number;
	};
	/** What the plugin's links to the web app rely on. */
	links: {
		/** Fragment the checker page reads references from. */
		checkerRefsHashPrefix: string;
		/** Largest text the checker page accepts from that fragment, in UTF-8 bytes. */
		checkerTextMaxBytes: number;
		/** Settings sends a signed-out visitor through sign-in and back. */
		settingsRequiresSignIn: boolean;
		/** Settings tabs a `#tab` fragment opens. */
		settingsTabs: string[];
	};
}

const LIVE_SAAS_ROOT = resolve(process.cwd(), "../citeme");
const SNAPSHOT_PATH = resolve(
	process.cwd(),
	"tests/contracts/saas-contract.snapshot.json"
);

export function hasLiveSaasContract(): boolean {
	return hasSaasSource(LIVE_SAAS_ROOT);
}

export function loadSaasContract(): SaasContractSnapshot {
	return hasLiveSaasContract()
		? loadLiveSaasContract()
		: loadSnapshotSaasContract();
}

export function loadLiveSaasContract(): SaasContractSnapshot {
	return readSaasContract(LIVE_SAAS_ROOT) as SaasContractSnapshot;
}

export function loadSnapshotSaasContract(): SaasContractSnapshot {
	return JSON.parse(
		readFileSync(SNAPSHOT_PATH, "utf8")
	) as SaasContractSnapshot;
}
