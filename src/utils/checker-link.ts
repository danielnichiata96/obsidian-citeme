/**
 * Hand the checked references over to CiteMe's web checker.
 *
 * The checker page reads a `#refs=<encodeURIComponent(text)>` fragment on
 * load, fills its input with the text and removes the fragment (the web app's
 * `consumeHashRefsPrefill`, also used by the browser extension). A fragment
 * never reaches the server, so the references stay out of request logs.
 * The page fills the input but does not start a check. `tests/contracts` pins
 * the prefix and the size limit to the web app's source.
 */
export const CHECKER_REFS_HASH_PREFIX = "#refs=";

/**
 * Longest URL the plugin opens on Windows. Obsidian opens links through
 * Electron's `shell.openExternal`, which refuses URLs over 2,081 characters
 * on Windows (older Chromium code stopped at 2,048).
 */
export const MAX_CHECKER_URL_LENGTH_WINDOWS = 2000;

/**
 * Longest URL elsewhere. macOS, Linux and the mobile apps have no limit this
 * close; this one stays far below what browsers accept and below Linux's
 * 128 KiB cap on one command-line argument. Every character of the encoded
 * text is at least one byte of the text, so the text also stays below the
 * checker's 50 KB input limit.
 */
export const MAX_CHECKER_URL_LENGTH = 32000;

/**
 * The checker link with the references in its fragment, or null when there
 * is nothing to send or the URL would pass `maxLength`. The caller then opens
 * the plain link and hands the text over some other way.
 */
export function buildCheckerUrlWithReferences(
	checkerLink: string,
	references: string,
	maxLength: number
): string | null {
	const text = references.trim();
	if (!text) return null;
	let encoded: string;
	try {
		encoded = encodeURIComponent(text);
	} catch {
		// A lone surrogate cannot be encoded.
		return null;
	}
	const url = `${checkerLink}${CHECKER_REFS_HASH_PREFIX}${encoded}`;
	return url.length <= maxLength ? url : null;
}
