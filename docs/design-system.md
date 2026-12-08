# PriyoGPT design foundation

## Direction

Quiet, tactile, and personal. Soft solid page colors, considered whitespace, and transparent surfaces give the site depth. Reflections use restrained gradients within materials; avoid vivid gradients across the page, neon accents, or cyberpunk motifs.

## Typography

- **Anthropic Sans Text**: body, chat messages, controls, navigation, functional UI headings, editorial notes and reply blockquotes.
- **Anthropic Sans Display**: prominent page and section headings, including genuine italic accents.
- **JetBrains Mono Variable**: code, keyboard hints, and sample text, with ligatures disabled for literal readability.
- Anthropic Sans uses the supplied files with user-confirmed web embedding and self-hosting rights. JetBrains Mono uses SIL Open Font License 1.1. See [typography and font licensing](TYPOGRAPHY.md) for sources, supplied weights, role tokens and license records.
- Use semantic headings in order. Keep body text readable, with generous line height.
- Italic emphasis uses the surrounding Anthropic Sans family; the editorial role shares the interface font.

## Themes

`src/styles/tokens.css` owns the permanent Sage design in light and dark modes. Components consume semantic properties instead of hardcoded colors:

| Token                         | Purpose                                 |
| ----------------------------- | --------------------------------------- |
| `--page`                      | Main solid page background              |
| `--surface`, `--surface-deep` | Quiet elevated areas and ambient shapes |
| `--ink`, `--muted`            | Primary and supporting text             |
| `--accent`, `--accent-dark`   | Actions, selected states, and emphasis  |
| `--accent-rgb`                | Accent transparency                     |
| `--line`                      | Subtle structural dividers              |
| `--sculpture-*`               | Original SVG sculpture materials        |
| `--glass-alpha`               | Glass fill opacity                      |
| `--glass-blur`                | Glass backdrop blur                     |
| `--ambient-opacity`           | Atmosphere behind glass                 |

Transparency ranges from 0 to 100 and maps to white glass opacity from 0.8 to 0.3. Softness maps to a blur radius from 8px to 36px and an ambient opacity from 0.35 to 1. These ranges keep the interface usable at both extremes.

## Reusable controls

- `GlassButton`: `primary`, `glass`, or `quiet` appearance; `href` for real navigation and `onClick` for actions. Rounded geometry, keyboard focus, pointer ripple, and reduced-motion support are built in.
- `AppLink`: a real anchor that preserves modified clicks and uses client-side navigation for ordinary same-origin clicks.
- `GlassSlider`: native range input, associated label and description, output value, and named endpoints. Supports keyboard arrows, Home, and End.
- `Toggle`: labeled switch with `aria-checked`, keyboard support, and a description.
- `Logo` and `GlassBloom`: original SVGs that inherit the active palette. Decorative artwork is excluded from the accessibility tree.

## Motion and accessibility

- Default motion is subtle: short eased feedback and a slow decorative float.
- Both `prefers-reduced-motion` and the explicit Less motion preference disable decorative motion. Page navigation uses a brief 160ms opacity fade in place of ash particles.
- Never make information available only on hover or rely only on color for selection.
- The global circular mode button has an explicit accessible name for the destination mode.
- All interactive controls retain visible focus indicators. Route changes focus the main content; hash navigation focuses the destination section.
- Glass has a solid fallback for browsers without backdrop-filter support.
- Check both modes and both slider extremes after changing text or material colors.

## Scope for the next phase

The approved homepage layout, typography, sculpture, glass effects, and spacing are preserved. Its messaging and links now introduce the conversational product. The chat workspace reuses the same palettes, fonts, logo, and glass controls, with its own scoped stylesheet.

Chat input, model selection, streaming and account-scoped local history are implemented. Authentication and usage details reuse these materials on `/account`. AI requests are enabled; missing gateway settings and request failures are shown explicitly in the existing status panel. Keep decorative previews separate from real assistant messages. Extend the shared tokens and components rather than introducing a second visual system.
