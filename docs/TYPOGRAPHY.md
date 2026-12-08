# PriyoGPT typography

PriyoGPT uses the supplied **Anthropic Sans Text** and **Anthropic Sans Display** fonts throughout its interface. They replace Inter, Manrope and Source Serif 4 in the active typography system. JetBrains Mono remains the dedicated code font so code indentation, alignment and literal characters stay readable.

| Role      | Typeface                | Scope                                                                                                                          |
| --------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Interface | Anthropic Sans Text     | Navigation, buttons, settings, account forms, sidebar, composer, model selector, chat messages and smaller functional headings |
| Display   | Anthropic Sans Display  | Prominent page and section headings, including their genuine italic accents                                                    |
| Editorial | Anthropic Sans Text     | Notes, about signoff and reply blockquotes; the editorial role aliases the interface family                                    |
| Code      | JetBrains Mono Variable | Code blocks, inline code, keyboard hints and sample text, with ligatures disabled                                              |

## Supplied files and licensing

- Source: the user-provided `Anthropic Sans-fontiko.zip`. No additional font download or extraction from Claude was performed.
- On November 18, 2026, the user explicitly confirmed that web embedding and self-hosting are covered. The ZIP does not include license terms, and the fonts' embedded license-name fields are absent. That confirmation is recorded here; the fonts are **not represented as open-source or OFL-licensed**. Keep the applicable license or rights-holder permission with deployment records and follow its hosting, domain and redistribution conditions.
- The 20 original OTF files are stored unmodified in `src/assets/fonts/anthropic-sans/`. Their embedded metadata identifies copyright as `Copyright 2025 Anthropic PBC`, manufacturer as `BSPK LLC`, and designer as `BSPK x Geist x Anthropic`. Attribution is included in `public/fonts/licenses/Anthropic-Sans-NOTICE.txt`; this notice is not a license grant.
- Each optical family supplies Light (300), Regular (400), Medium (500), Semibold (600), Bold (700) and Extrabold (800). Real italic files are supplied for Regular, Medium, Bold and Extrabold. No Light Italic or Semibold Italic file was supplied; CSS uses the nearest available genuine italic face instead of synthesizing one.
- All 20 faces are declared in `src/styles/fonts.css` with their actual static weights and styles. Vite bundles them as local versioned assets. `font-display: swap` keeps text visible, and the browser requests faces as needed. There are no runtime font requests to third-party origins.
- JetBrains Mono is self-hosted under SIL Open Font License 1.1. Its package copyright and license notice are retained in `public/fonts/licenses/JetBrains-Mono-OFL.txt`.
- The prior open-source font dependencies and their notices remain available, but Inter, Manrope and Source Serif 4 are no longer imported or loaded by the website.
- Unsupported scripts fall back to installed system fonts. This update does not add languages or translations.

## Central configuration and reading metrics

- `src/styles/tokens.css` defines the interface, display, editorial and code families, along with weights, tracking, leading and paragraph spacing. `--font-editorial` aliases `--font-ui`; the legacy `--serif` alias now resolves to Anthropic Sans Text as well.
- `src/styles/typography.css` assigns those roles after component styles. All regular copy and conversations use weight 400; controls use 500; strong emphasis uses 600. Existing heading weights remain 500 to preserve the restrained design. The installed Bold and Extrabold faces remain available through their actual 700 and 800 weights.
- Existing responsive font sizes, component layouts, Sage colors, liquid-glass materials, animation rules and application behavior are preserved.
- Page headings use -0.035em tracking and 1.15 leading. Smaller headings use -0.02em tracking and 1.4 leading; functional section headings use 1.5 leading.
- Chat prose uses -0.005em tracking, 1.8 leading and 1em paragraph separation. Nested lists retain their tighter spacing, and final paragraphs have no trailing margin.
- Code uses zero tracking and 1.75 leading, with ligatures disabled. Code toolbars use Anthropic Sans Text. Counters and usage figures use tabular numerals.
- The composer and its invisible measurement element share identical typography. The existing 26px line height, responsive input sizes and resize limits remain intact.
- The same font system applies in light and dark modes.

## Updating fonts later

Replace font declarations in `src/styles/fonts.css` and update the relevant role tokens in `src/styles/tokens.css`. Declare only weights and styles actually supplied by the replacement files, and retain the applicable license and attribution. Components should continue to consume the shared roles.

Verify actual rendered fonts, local asset requests, light/dark modes, all page routes, narrow headers, long replies and code, and composer measurement alignment. Run the existing typography, composer and interface browser checks before publishing.
