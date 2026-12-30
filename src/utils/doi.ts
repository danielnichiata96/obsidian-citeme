/**
 * A DOI reaches a note in several forms: bare, after "doi:", or as a resolver
 * link, in any case. Everything here compares the bare form.
 */

/** What may follow a DOI in running text. Anything else is a longer DOI. */
const AFTER_DOI = /^(?:[)\]}>"'|<*]|[.,;:!?”’»_\\]*(?:\s|$))/;

export function normalizeDoi(doi: string): string {
	return doi
		.trim()
		.replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, "")
		.replace(/^doi:\s*/i, "")
		.toLowerCase();
}

/** Whether `text` prints this very DOI, in any form. */
export function mentionsDoi(text: string, doi: string): boolean {
	const wanted = normalizeDoi(doi);
	if (!wanted) return false;
	const haystack = readableText(text);
	for (
		let at = haystack.indexOf(wanted);
		at !== -1;
		at = haystack.indexOf(wanted, at + 1)
	) {
		if (
			!/[a-z0-9.]/.test(haystack.charAt(at - 1)) &&
			AFTER_DOI.test(haystack.slice(at + wanted.length))
		) {
			return true;
		}
	}
	return false;
}

export function hasDoi(text: string): boolean {
	return /\b10\.\d{4,9}\/\S/.test(readableText(text));
}

/** Undo what links and Markdown do to a DOI: "%28" and "\_". */
function readableText(text: string): string {
	return text
		.replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
			try {
				return decodeURIComponent(encoded);
			} catch {
				return encoded;
			}
		})
		.replace(/\\([^\w\s])/g, "$1")
		.replace(/\\_/g, "_")
		.toLowerCase();
}
