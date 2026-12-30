# CiteMe - Academic Citations for Obsidian

Search scholarly databases, insert formatted citations, and check whether the references in a note exist, without leaving Obsidian. No account needed.

![Searching for a paper from the CiteMe modal in Obsidian](https://raw.githubusercontent.com/danielnichiata96/obsidian-citeme/main/docs/screenshots/search.png)

## Features

- **Instant search** - Search millions of academic papers without leaving Obsidian
- **59 citation styles** - APA, MLA, Chicago, Harvard, IEEE, Vancouver, ABNT, and more, all available without an account
- **Smart insertion** - Insert in-text citations, full bibliography entries, or both, and take an insertion back with one undo
- **Citation keys for Pandoc** - Optionally insert `[@key]` and collect the BibTeX entries in a file in your vault
- **References management** - Automatically builds and maintains a References section in your notes
- **Duplicate detection** - Lists a work once, matched by its DOI or by title, year and author
- **Reference check** - Checks the references in a note against scholarly databases and marks each one found, to review, or not found
- **Books only** - Limit a search to books with one click
- **DOI lookup** - Search directly by DOI for precise results
- **Usage visibility** - Shows your searches in the last 24 hours in the Obsidian status bar
- **Mobile compatible** - Works on both desktop and mobile Obsidian

## Installation

In Obsidian, open **Settings → Community plugins → Browse**, search for "CiteMe", then select **Install** and **Enable**. The link [obsidian.md/plugins?id=citeme](https://obsidian.md/plugins?id=citeme) opens the plugin page directly in Obsidian.

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/danielnichiata96/obsidian-citeme/releases)
2. Create a folder `citeme` inside your vault's `.obsidian/plugins/` directory
3. Copy the downloaded files into the `citeme` folder
4. Restart Obsidian and enable the plugin in Settings > Community Plugins

### From Source

```bash
cd obsidian-citeme
npm install
npm run build
```

Copy `main.js`, `manifest.json`, and `styles.css` to your vault at `.obsidian/plugins/citeme/`.

## Usage

### Search Citations

- **Command palette**: Open command palette (Cmd/Ctrl+P) and type "Search citations"
- **Ribbon icon**: Click the book icon in the left sidebar
- **Right-click menu**: Select text, right-click, and choose "Search citation for selected text". The citation takes the place of the selected words; undo brings them back
- **Books only**: Turn on the switch under the search box to leave articles out (Tab, then Space, on the keyboard). It is off again the next time you open the search

### Insert Modes

| Mode | What it inserts |
|------|----------------|
| **Both** (default) | In-text at cursor + full citation in References section |
| **In-text** | The style's in-text citation, e.g., `(Vaswani et al., 2017)`, a number, or a footnote |
| **Bibliography** | Full formatted citation at cursor position, with italics as Markdown |
| **Citation key** | `[@kahneman1979]` at the cursor + the work's entry in a BibTeX file |

![An in-text citation in the note and the full entries under References](https://raw.githubusercontent.com/danielnichiata96/obsidian-citeme/main/docs/screenshots/insert-and-references.png)

### Numbered and Footnote Styles

**Numbered styles** (IEEE, Vancouver, AMA, ABNT Numérico, Nature and others): each new work gets the next number and goes to the end of the reference list, and a work you cite again keeps its number. The plugin always adds the work to the list in these styles, because the number points to it. Numbers follow the order in which you insert citations. They do not change when you move text or add an earlier citation later.

**Footnote styles** (Chicago (Note), OSCOLA, Bluebook, MHRA and others): the plugin writes `[^1]` at the cursor and the text of the footnote at the end of the note. Each citation gets a footnote of its own with the full text; short forms such as *ibid.* are yours to write.

### Citation Keys for Pandoc

If you export your notes with Pandoc, choose "Citation key [@key] + entry in a BibTeX file" as the insert format. The plugin writes `[@kahneman1979]` at the cursor and adds the work to `references.bib` at the top of your vault, or to the file you set under "BibTeX file". Pandoc then formats the citations and the reference list:

```
pandoc chapter.md --citeproc --bibliography references.bib -o chapter.docx
```

A work that is already in the file, matched by its DOI or by title, year and first author, is cited under the key it has there and is not added again. When another work has the key, the new one gets a letter: `kahneman1979b`.

The plugin only adds to the end of the file. It does not change or remove entries, and undo in the note leaves the file as it is. If another program exports to a BibTeX file, as Better BibTeX does, give the plugin a file of its own, because the next export would overwrite its entries.

### Insert as New Note

Run "Insert as new note" from the command palette, search, and pick a paper. The plugin creates a note named after the first author, the title and the year, with the paper's metadata (authors, title, year, venue, DOI link, abstract, and a BibTeX record when enabled) as note properties. Notes go to the "Citation notes folder" and carry the "Citation note tag".

### Check References

Run "Check references in this note" from the command palette. The plugin sends the selected text, or the entries under your References heading when nothing is selected, to CiteMe's reference checker. You can also select references, right-click, and choose "Check selected references". Text in comments (`%%…%%` and `<!--…-->`) stays in your note, and so do the footnotes, code and math under that heading.

Each reference comes back as:

| Result | Meaning |
|--------|---------|
| **Found** | A matching record exists; the DOI links to it |
| **To review** | A partial match, a different DOI, a retracted work, grey literature, or a law or court decision to check at the official source |
| **Not found** | No matching record. Real works that are not indexed also end up here, so check it by hand before assuming it is fabricated |

A match does not confirm the year, journal, or pages.

"Open the CiteMe reference checker" opens the checker on citeme.app with the same references already in its input; run the check there for the full report. A list too long for a link is copied to the clipboard instead, for you to paste.

![Reference check results for a note](https://raw.githubusercontent.com/danielnichiata96/obsidian-citeme/main/docs/screenshots/check-references.png)

### Limits

The plugin needs no account. Searches share CiteMe's anonymous budget of 500 searches per 24 hours per network, and the status bar shows how many you have used. Search runs after you pause typing, so each query costs one search.

Without an account, a reference check covers up to 10 references and each network gets 5 checks a month. To check longer lists, create a token on citeme.app in Settings → Account → Integrations and paste it into the plugin's "CiteMe token" setting: checks then use your CiteMe plan. A free account checks up to 50 references at a time, 3 checks a month. Longer lists and more checks need payment: CiteMe Pro (subscription) has no monthly limit, and the Thesis Pass gives 30 days of Pro for one payment, with no subscription. Prices are on https://citeme.app/pricing.

### DOI Lookup

Use "Search by DOI" from the command palette to find a paper by its DOI. This opens a detail view with all formatted citation variants before inserting.

### References Section

In the default insert mode, the plugin:
1. Finds your note's reference list under `References`, `Bibliography`, `Works cited`, `Referências`, `Bibliografia` or a similar heading, at any level, or creates a `## References` section
2. Adds the full reference in alphabetical order, without regard to accents, italics and quotation marks; numbered styles add it at the end
3. Skips a work that is already listed, matched by its DOI, also inside a link, or by title, year and first author

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| CiteMe on the web | Link | Opens citeme.app (library, reference checking, exports) |
| Citation style | APA | Default citation format |
| Results limit | 5 | Number of search results (1-20) |
| Insert format | In-text + References | How citations are inserted |
| BibTeX file | `references.bib` | File the citation key format adds entries to |
| Sort by | Relevance | Result sorting order |
| Add to References | On | With the in-text format, also add the full reference to the References section |
| CiteMe token | Empty | Optional. Reference checks use your CiteMe plan instead of the anonymous limits |
| References heading | `## References` | Heading for a new references section |
| Citation notes folder | `CiteMe` | Folder for notes created by "Insert as new note" (nested paths work) |
| Citation note tag | `CiteMe` | Tag written to the properties of those notes |
| Include BibTeX in citation notes | Off | Add a `bibtex` property with the paper's BibTeX record to those notes |

![CiteMe plugin settings](https://raw.githubusercontent.com/danielnichiata96/obsidian-citeme/main/docs/screenshots/settings.png)

## Supported Citation Styles

The plugin offers 59 of CiteMe's 60 curated styles, including APA, MLA, Chicago (Author-Date and Note), Harvard, IEEE, Vancouver, ABNT, AMA, ACS, Turabian, OSCOLA, Bluebook, Nature, Science, Cell, The Lancet, ISO 690, DIN 1505, and German and French university styles. Springer Medizin Psychologie is left out: it numbers an alphabetical list, so each new work would change the numbers already in your text. The list is kept in sync with CiteMe by `npm run sync:saas-contract`.

## Network & Privacy Disclosure

This plugin connects to the CiteMe API (https://citeme.app) to search academic databases, format citations, and check references. Your search text is sent to CiteMe to run the search. A reference check sends the selected text, or the entries under your References heading, to CiteMe. Text in Obsidian comments (`%%…%%`) and HTML comments is left out of both. Requests are tagged with `X-Source: obsidian-plugin` for channel attribution. Searches carry no account credentials. If you add a CiteMe token, reference checks send it in the `Authorization` header; the token is stored in the plugin's `data.json` inside your vault, so leave it out of vaults you share or publish. See CiteMe's privacy policy at https://citeme.app/privacy.

## Development

```bash
git clone https://github.com/danielnichiata96/obsidian-citeme.git
cd obsidian-citeme
npm install
npm run sync:saas-contract # Optional: refresh SaaS parity snapshot when ../citeme exists
npm run dev   # Watch mode (rebuilds on file change)
npm run build # Production build
```

## Links

- [CiteMe](https://citeme.app) - The citation search engine powering this plugin
- [Obsidian](https://obsidian.md) - A powerful knowledge base on top of a local folder of plain text Markdown files

## License

MIT
