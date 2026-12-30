# Changelog

All notable changes to the CiteMe plugin for Obsidian will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.0] - 2026-12-30

### Added
- "Include BibTeX in citation notes" setting (off by default): notes created by "Insert as new note" get a `bibtex` property with the paper's BibTeX record. Contributed by @rue-a.
- Citation keys for Pandoc. The insert format "Citation key [@key] + entry in a BibTeX file" writes `[@key]` at the cursor and adds the work to `references.bib` in your vault, or to the file you set. A work that is already in the file is cited under its key there and not added again, and two works never share a key (`smith2020`, `smith2020b`).
- "Books only" switch under the search box. It repeats the search for books and is off again the next time you open the search.

### Changed
- A new install puts the in-text citation at the cursor and the full reference under References. Your saved insert format stays as it is; if you never changed a setting, you get the new default.
- "Search citation for selected text" puts the citation in place of the selected words. Before, it glued the citation to them.
- One undo takes back a whole insertion, including the entry added under References.
- Springer Medizin Psychologie is no longer offered. It numbers an alphabetical list, so each new work would change the numbers already in the text. If you had it selected, the plugin says so once and uses APA.

### Fixed
- Comments stay in your note. Text between `%%` marks or in an HTML comment is no longer sent when you check references or search for selected text, and neither are code and math blocks under the References heading. Before, a comment inside the list or the selection was sent along with it. If a comment mark hides the rest of the list, the plugin says that this part was not checked.
- Numbered styles (IEEE, Vancouver, AMA, Nature and 13 others) count: each new work gets the next number and goes to the end of the list, and a work you cite again keeps its number. Before, every work was number 1. The plugin does not renumber notes written with an earlier version; it continues after the highest number in the list.
- Footnote styles (Chicago (Note), OSCOLA, Bluebook, MHRA and 8 others) write a real footnote: `[^1]` at the cursor and its text at the end of the note. Before, the whole footnote text went into the sentence.
- The search box says "Searching…" while it searches. Before, it said "No results found." until the results came. A search that failed says so, and shows the reason in words instead of raw JSON.
- The plugin finds the reference list your note already has under any heading level and under usual names such as Bibliography, Works cited, Referências, Bibliografia or Literaturverzeichnis, for inserting and for "Check references in this note". Before, it added a second section.
- A work is listed once also when its DOI is printed as a link, or when the style or the book has no DOI (matched by title, year and first author).
- The list is sorted without regard to accents, italics and quotation marks: Álvarez comes before Braun, not after Zimmerman.
- Footnotes at the end of the note stay below the reference list.
- After "Search by DOI", Enter inserts the citation. Before, it opened the DOI in the browser.

## [1.2.1] - 2026-12-17

### Fixed
- "Open the CiteMe reference checker", after a check, opens the checker with the same references already in its input; before, it opened empty. The references travel in the link's fragment, which never reaches CiteMe's server. When the link would pass 2,000 characters on Windows (Obsidian cannot open longer ones there) or 32,000 elsewhere, the button copies the references to the clipboard instead, and says so.
- The token setting and the token errors say where the token is on citeme.app (Settings → Account → Integrations). "Create a token" still opens that tab, but someone who has to sign in first comes back to the first tab of Settings.
- A law or court decision that CiteMe has no record of shows as "Legal document, check it at the official source", to review, as in the CiteMe web app; before, it showed as not found.

### Changed
- The plugin description says that no Zotero or Better BibTeX is needed.

## [1.2.0] - 2026-11-09

### Added
- "Insert as new note" creates a note for the chosen paper, named after the first author, title and year, with its metadata (authors with ORCID, title, year, venue, DOI link, abstract) as note properties. The "Citation notes folder" and "Citation note tag" settings choose where it goes and how it is tagged. Contributed by @rue-a.

### Changed
- When a check with a free CiteMe account stops at 50 references, or the account has used its monthly checks, the result offers the Thesis Pass (30 days of Pro, one payment, no subscription) and opens its card on the pricing page.
- The plugin's funding link carries UTM parameters, so CiteMe can tell visits from Obsidian apart.

### Fixed
- A reference check sends a found reference to review on the same signals as the CiteMe web app: besides a different DOI, when the DOI resolves to another title, when a second identity check disagrees, or when one entry holds more than one reference. These show as "Found, but needs review" with the reason; before, the plugin listed them as found.

## [1.1.1] - 2026-10-04

### Fixed
- "Check references in this note" no longer sends the continuation lines of a multi-line footnote at the end of the note; the whole footnote stays out of the check.

## [1.1.0] - 2026-10-04

### Added
- "Check references in this note" checks the selected references, or the entries under the References heading, with CiteMe's reference checker. Each reference is marked found, to review, or not found, with the DOI of the matching record. "Check selected references" does the same from the right-click menu.
- Optional "CiteMe token" setting. With a token, reference checks use your CiteMe plan; CiteMe Pro has no monthly limit. Without one, a check covers up to 10 references and each network gets 5 checks a month.

## [1.0.2] - 2026-10-04

### Fixed
- After inserting a citation, the cursor sits after it. It used to stay in front, so the next keystroke landed before the citation.
- Timers use `window.setTimeout()`/`window.clearTimeout()`, so search and the DOI dialog work in popout windows.

### Changed
- The "Open citeme.app" button in settings carries UTM parameters, so CiteMe can count visits that come from the plugin.
- The build no longer depends on the `builtin-modules` package; it reads Node's own `node:module` list.
- Releases are built, attested and published by GitHub Actions from a version tag.

## [1.0.1] - 2026-09-25

### Fixed
- Inserting in the default "bibliography" mode inserted nothing: the plugin read a `bibliography` field the CiteMe API never returned. It now reads `reference`.
- Authors showed as `[object Object]`; the API returns author objects and the plugin now shows their names.
- Formatted citations are converted from the API's HTML to Markdown (italics, bold, superscript, DOI links) instead of being pasted as raw tags.
- The status bar stayed on "CiteMe: Anonymous"; it now reads the 24-hour usage headers the API sends.
- 33 styles were refused as "Pro" although the API formats them for everyone. All 60 curated styles are now available, with CiteMe's display names.

### Changed
- Removed the "narrative" insert mode, which the API never supported; saved settings move to "in-text".
- Search waits 800 ms after the last keystroke (was 300 ms), so typing spends fewer searches.
- Removed sign-in and upgrade prompts: the plugin sends no credentials, so an account did not change its limits.
- Contract tests now pin the plugin to the CiteMe web app's source (styles, response fields, usage headers).

## [1.0.0] - 2026-03-07

### Added
- Search millions of academic papers from within Obsidian
- 43 citation styles (10 free, 33 Pro) synced with CiteMe SaaS
- Insert as bibliography, in-text, narrative, or both
- Automatic References section with duplicate detection (DOI + exact text)
- Alphabetical insertion in References section
- DOI lookup command for precise paper retrieval
- Status bar quota display with tier-aware labels
- Right-click context menu for selected text search
- Ribbon icon for quick search access
- Pro style gating with upgrade notices and links to citeme.app/pricing
- Quota exceeded notices with actionable links
- Mobile compatible
