/**
 * The curated citation styles the CiteMe API formats, with the web app's
 * display names. Every one is available without an account.
 * Parity with lib/citations/parser/style-loader.ts is enforced by
 * tests/contracts/style-parity.test.ts — run `npm run sync:saas-contract`
 * after the web app's catalog changes.
 */
export const CITATION_STYLES: Record<string, string> = {
	// Popular
	apa: "APA 7th Edition",
	mla: "MLA 9th Edition",
	"chicago-author-date": "Chicago (Author-Date)",
	harvard: "Harvard",
	ieee: "IEEE",
	vancouver: "Vancouver",
	abnt: "ABNT",

	// All other curated styles, by name
	aaa: "AAA",
	"abnt-numerico": "ABNT Numérico",
	acs: "ACS",
	aglc: "AGLC4",
	aip: "AIP",
	ama: "AMA",
	annales: "Annales",
	apsa: "APSA",
	asa: "ASA",
	bluebook: "Bluebook",
	bmj: "BMJ",
	"cambridge-university-press": "Cambridge UP",
	cell: "Cell",
	"chicago-fr": "Chicago (French)",
	"chicago-de": "Chicago (German)",
	"chicago-note": "Chicago (Note)",
	cse: "CSE",
	"din-1505": "DIN 1505-2",
	"din-1505-alphanumeric": "DIN 1505-2 (Alphanumeric)",
	"din-1505-numeric": "DIN 1505-2 (Numeric)",
	"elsevier-harvard": "Elsevier Harvard",
	french4: "French 4",
	"harvard-agps": "Harvard (AGPS)",
	"harvard-de": "Harvard (German)",
	"harvard-uct": "Harvard (UCT)",
	iso690: "ISO 690",
	"iso690-fr": "ISO 690 (French)",
	"iso690-de": "ISO 690 (German)",
	"iso690-es": "ISO 690 (Spanish)",
	"iso690-note-fr": "ISO 690 Note (French)",
	"iso690-numeric-fr": "ISO 690 Numeric (French)",
	"juristische-zitierweise": "Juristische Zitierweise",
	kzfss: "KZfSS",
	"le-tapuscrit-author-date": "Le Tapuscrit (Author-Date)",
	"le-tapuscrit-note": "Le Tapuscrit (Note)",
	mcgill: "McGill Guide",
	mhra: "MHRA",
	nature: "Nature",
	np405: "NP 405",
	oscola: "OSCOLA",
	plos: "PLOS",
	"presses-univ-rennes": "Presses Universitaires de Rennes",
	"royal-society": "Royal Society",
	rsc: "RSC",
	"sage-harvard": "SAGE Harvard",
	science: "Science",
	"taylor-francis": "Taylor & Francis",
	lancet: "The Lancet",
	turabian: "Turabian",
	"universite-bordeaux-droit": "Université Bordeaux Droit",
	"vancouver-author-date": "Vancouver (Author-Date)",
	"zeitschrift-fur-soziologie": "Zeitschrift für Soziologie",
};

/**
 * Curated styles the plugin leaves out. Springer Medizin Psychologie numbers
 * an alphabetical list, so every new work would change the numbers already in
 * the text.
 */
export const OMITTED_STYLES = ["springer-medizin-psychologie"];

/** Styles that cite in footnotes: their in-text citation is the note's text. */
export const NOTE_STYLES = new Set([
	"aglc",
	"annales",
	"bluebook",
	"chicago-note",
	"iso690-note-fr",
	"juristische-zitierweise",
	"le-tapuscrit-note",
	"mcgill",
	"mhra",
	"oscola",
	"presses-univ-rennes",
	"universite-bordeaux-droit",
]);

export const SORT_OPTIONS: Record<string, string> = {
	relevance: "Relevance",
	year: "Year",
	citations: "Citations",
};

export const SOURCE_TYPES: Record<string, string> = {
	auto: "Auto",
	paper: "Paper",
	book: "Book",
	thesis: "Thesis",
};

export const INSERT_FORMATS: Record<string, string> = {
	both: "In-text at cursor + bibliography in References",
	inText: "In-text citation",
	bibliography: "Full bibliography entry at the cursor",
	citekey: "Citation key [@key] + entry in a BibTeX file",
};

export const DEFAULT_SETTINGS = {
	defaultStyle: "apa",
	defaultLimit: 5,
	insertFormat: "both" as const,
	addToReferencesSection: true,
	referencesHeading: "## References",
	citationNotesFolder: "CiteMe",
	citationNoteTag: "CiteMe",
	includeBibtexInNote: false,
	bibFilePath: "references.bib",
	sortBy: "relevance" as const,
	apiBaseUrl: "https://citeme.app",
	apiToken: "",
};

/**
 * Pause after the last keystroke before searching. Each search spends one
 * slot of the anonymous 24h budget, so type-ahead waits for a real pause.
 */
export const SEARCH_DEBOUNCE_MS = 800;

export const BIBTEX_STYLE = "bibtex";
export const CITEME_SOURCE_HEADER = "obsidian-plugin";
export const CITEME_APP_URL = "https://citeme.app";

/**
 * Links opened from Obsidian reach the browser without a referrer, so the
 * site can only attribute the visit through UTM parameters.
 */
export const CITEME_SETTINGS_LINK = `${CITEME_APP_URL}/?utm_source=obsidian&utm_medium=plugin&utm_campaign=settings`;

/**
 * Where a CiteMe user creates the token the reference check can send: the
 * Account tab of Settings. A signed-out visitor is sent to sign in and comes
 * back to Settings, but on its first tab: the `#account` fragment does not
 * survive the sign-in, so the plugin's text names the place too.
 *
 * Not `/login?redirect=...`: for a visitor who is already signed in, the web
 * app turns a redirect that holds `?` or `#` into a broken path.
 */
export const CITEME_TOKEN_LINK = `${CITEME_APP_URL}/settings?utm_source=obsidian&utm_medium=plugin&utm_campaign=token#account`;

/** Where the token lives once signed in, named in the plugin's text. */
export const CITEME_TOKEN_PLACE = "Settings → Account → Integrations";

export const CITEME_CHECKER_LINK = `${CITEME_APP_URL}/tools/reference-checker?utm_source=obsidian&utm_medium=plugin&utm_campaign=check_references`;

/**
 * The Thesis Pass (30 days of Pro, one payment, no subscription) is the
 * offer at CiteMe's paid walls; the fragment lands on its card on the pricing
 * page. One campaign per wall, so a purchase can be traced to the wall.
 */
const CITEME_PASS_URL = `${CITEME_APP_URL}/pricing?utm_source=obsidian&utm_medium=plugin`;

/** A free account has used its monthly checks. */
export const CITEME_PASS_LINK_MONTHLY_LIMIT = `${CITEME_PASS_URL}&utm_campaign=check_monthly_limit#thesis-pass`;

/** A free account's check stopped at the free per-check cap. */
export const CITEME_PASS_LINK_TRUNCATED = `${CITEME_PASS_URL}&utm_campaign=check_truncated#thesis-pass`;
