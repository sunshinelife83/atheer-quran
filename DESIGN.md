# أثير القرآن — Design System

## Visual direction

Quiet Swiss product UI with a restrained floating glazed player. The product is dark-first for a listener using it in a quiet personal setting, with an equally crisp light theme. Color is restrained: forest is functional, brass is a small signal, and surfaces are mostly solid.

## Foundations

- **UI type:** Tajawal (`400` and `700`) for navigation, controls, labels, metadata, and product headings.
- **Quranic line:** QPC V2 Page 574 subset, limited to the fixed homepage verse.
- **Layout:** `1180px` max-width `.shell` shared across the app and SSR public pages; `640px` mobile breakpoint.
- **Radii:** `6px` (`--radius-xs`) for badges/tags, `8px` (`--radius-sm`) for controls, `12px` (`--radius-md`) for cards, `16px` (`--radius-lg`) for the player and home hero card.
- **Spacing:** 4px base; major gaps are 12px, 16px, 24px, and 32px.
- **Color:** neutral forest dark/light ramps, teal-green action accent, restrained brass secondary accent, semantic success/danger states.
- **Theme:** shared semantic tokens live in `public/tokens.css`; `public/theme.js` and `app.js` store the selected theme in `atheer_theme`, falling back to and syncing with `prefers-color-scheme`.

## Components

- One shared bordered card treatment for lists, drill-down cards, and empty states.
- Solid primary button, outlined secondary button, and compact icon button.
- Search and primary tab controls use `44px` height and visible `:focus-visible` outlines.
- The active player is the sole expressive translucent surface, supporting collapse-to-FAB (`inset-inline-end`) and an expandable tools drawer (`inert` when collapsed). `body.has-player` reserves bottom clearance only while the player bar is visible.
- App and public content pages share the same color, radius, and typography tokens.

## Motion

- `120ms` press feedback (`--dur-press`), `180ms` state changes (`--dur-state`), `280ms` player transitions (`--dur-panel`).
- Easing uses `--ease-out-quart`, `--ease-out-quint`, and `--ease-out-expo` deceleration curves; no bounce or elastic curves.
- Motion uses transform and opacity where possible. The active equalizer is the sole continuous effect; content does not cascade in on search keystrokes.
- `prefers-reduced-motion` disables nonessential animation and makes state changes immediate.
