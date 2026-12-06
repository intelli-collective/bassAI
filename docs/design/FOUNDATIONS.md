# Foundations and components

Reference [Figma Design system](https://www.figma.com/design/F4LEuulVjgyofou5PEks6a/SiteBaas---Role-based-UI?node-id=0-1) and [desktop recovery](https://www.figma.com/design/F4LEuulVjgyofou5PEks6a/SiteBaas---Role-based-UI?node-id=0-784). Use the existing React, TypeScript and Tailwind setup in [web](../../web/). Shared shell and token changes belong with S2. Feature components live in their slice.

| UI use | Value |
| --- | --- |
| Workspace background | `#F6F8F7` |
| Panel and auth background | `#FFFFFF` |
| Primary action and active navigation | `#215A4B` |
| Main text and muted text | `#18241F` and `#596961` |
| Borders and dividers | `#DCE5DF` |
| Selected or success surface | `#E2F0E9` |
| Processing surface and text | `#E6EEF6` and `#335977` |
| Review surface and text | `#FFF0D1` and `#795213` |
| Error surface and text | `#F7E6E8` and `#A33139` |
| Typeface | DM Sans with a system fallback. Check Sinhala rendering with a Sinhala-capable fallback |

Use the Figma reference sizes of 390 px mobile and 1280 px desktop to compare layouts. Let content and available space determine breakpoints. Use about 8 px corners for fields and buttons and 12 px for cards. Keep actions visible with long labels, validation text, and localized copy. Use outline icons with text for core actions and initial avatars in the account control. Give icon-only controls accessible names.

## Shared patterns

- **Authentication shell** — Desktop uses an even split with a white form on the left and the construction cover filling the right half. Use a centered form about 352 px wide and a top-left brand mark. Mobile uses the full-width white form with 24 px side padding and no cover. Align headings, field labels and buttons across sign-in and recovery. Reference controls are 46 px high. The cover is available from the Figma frame. Export it to a local web asset when implementing the shell.
- **Project shell** — Desktop uses a left rail and top toolbar. Mobile uses a compact header, back action, and role-appropriate navigation. Keep the current project visible. Derive links and labels from the authenticated project role. Include account access from every signed-in shell.
- **Status and evidence** — Use text and color together. Show the capture state, review state, and evidence timestamp explicitly. Evidence can be unavailable in fixtures or while frames are being prepared. Provide a labeled fallback in the evidence slot. On mobile stack evidence above the review controls.
- **Forms and lists** — Provide visible labels, keyboard focus, inline validation, and submission feedback. Account for loading, empty, error and access-denied states. Disable repeat submissions while a request is pending and keep edits visible if it fails. Tables should remain readable at narrow widths, using stacked rows where columns cannot fit.

## Ready for review

Check desktop and mobile widths, keyboard navigation, focus after dialogs, long English/Sinhala text, and error states. Verify that the role pages expose only the actions available in the current contract and that success messages follow successful writes.
