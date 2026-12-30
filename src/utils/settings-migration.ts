import { CITATION_STYLES, DEFAULT_SETTINGS, INSERT_FORMATS } from "./constants";

export type InsertFormat = "bibliography" | "inText" | "both";

export interface CiteMeSettings {
	defaultStyle: string;
	defaultLimit: number;
	insertFormat: InsertFormat;
	addToReferencesSection: boolean;
	referencesHeading: string;
	citationNotesFolder: string;
	citationNoteTag: string;
	includeBibtexInNote: boolean;
	sortBy: "relevance" | "year" | "citations";
	apiBaseUrl: string;
	/** Optional CiteMe API token; only the reference check sends it. */
	apiToken: string;
}

/**
 * Merge saved plugin data over the defaults and repair values an older
 * version could have saved:
 * - Saved settings without an insert mode keep "bibliography", the default
 *   until 1.2.1. Only a new install gets the current default.
 * - `inTextNarrative` (1.0.0) never worked — the API has no narrative form.
 * - A style the API no longer offers falls back to the default.
 */
export function normalizeSettings(saved: unknown): CiteMeSettings {
	const settings: CiteMeSettings = {
		...DEFAULT_SETTINGS,
		...(saved && typeof saved === "object"
			? {
					insertFormat: "bibliography",
					...(saved as Partial<CiteMeSettings>),
				}
			: {}),
	};

	if ((settings.insertFormat as string) === "inTextNarrative") {
		settings.insertFormat = "inText";
	} else if (!(settings.insertFormat in INSERT_FORMATS)) {
		settings.insertFormat = DEFAULT_SETTINGS.insertFormat;
	}

	if (!(settings.defaultStyle in CITATION_STYLES)) {
		settings.defaultStyle = DEFAULT_SETTINGS.defaultStyle;
	}

	settings.citationNotesFolder =
		sanitizeFolderPath(settings.citationNotesFolder) ||
		DEFAULT_SETTINGS.citationNotesFolder;
	settings.citationNoteTag =
		sanitizeTag(settings.citationNoteTag) ||
		DEFAULT_SETTINGS.citationNoteTag;

	return settings;
}

export function sanitizeFolderPath(value: unknown): string {
	if (typeof value !== "string") return "";
	return value
		.trim()
		.replace(/^\/+|\/+$/g, "")
		.replace(/\/+/g, "/");
}

/** Obsidian tags take no leading "#" and no spaces. */
export function sanitizeTag(value: unknown): string {
	if (typeof value !== "string") return "";
	return value.trim().replace(/^#+/, "").replace(/\s+/g, "-");
}
