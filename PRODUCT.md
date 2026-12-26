# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The shipped surface is a Windows Electron desktop app rendered with Chromium web technology. The `web` platform value records the renderer surface, not a hosted website.

## Users

People who accumulate links, local files, notes, API keys, accounts, and subscriptions across browsers, chat apps, cloud drives, and note tools. They need one private place to retrieve, filter, update, and back up those resources without moving their working materials into a remote service. (Inferred from the README product description and the existing information architecture.)

## Product Purpose

Local Archive is a local-first digital resource archive. Its Chinese tagline, “让每个资源都有坐标”, frames retrieval as the product's core value. It collects links, local files, notes, credentials, and subscription metadata in one searchable library, supports fast capture and multi-dimensional filtering, and keeps all working data on the user's machine. Success means the user can capture a resource in seconds, find it again quickly, and trust that sensitive data stays local. (Inferred from the README and user brief.)

## Positioning

The product combines a general resource library with a credential and subscription ledger. It is deliberately offline, uses Windows DPAPI / Electron `safeStorage` for sensitive fields, and ships a Chinese-first full-text index rather than depending on a cloud bookmark service. A neighboring bookmark manager cannot truthfully copy the full combination of local-only storage, encrypted credentials, custom fields, and backup/export controls. (Inferred from the README.)

## Operating Context

- Windows desktop app with a keyboard-first workflow, global quick-add shortcut, tray presence, and an optional always-on-top capture window.
- Users work with local files and URLs from browsers, chat, and cloud-drive paths; opening a resource delegates to the OS browser, file explorer, or the relevant app.
- Data lives in a local JSON store with atomic writes; backups, CSV/JSON import, and export are first-class workflows.
- Light, dark, system-following, OLED-black, and optional Mica appearance settings already exist.
- The renderer runs under a restrictive Content Security Policy: no remote scripts, fonts, or data calls are allowed in production. All visual dependencies must be bundled locally.

## Capabilities and Constraints

- Resource kinds: web link, local file, note, and credential/subscription.
- Library features include full-text search, category and tag filtering, saved filters, favorites, sorting, bulk actions, and date filters.
- Credential features include provider presets, masked secrets, DPAPI-backed encryption, API-key usage assignments, TOTP, recovery codes, expiry reminders, balance tracking, and clipboard auto-clear.
- Existing UI surfaces include resource list, detail editor, subscription dashboard, credential galaxy/graph views, command palette, settings, and quick-add window.
- The redesign must preserve existing functionality and content structure. It may replace the visual world, but not remove workflows or fabricate product claims.
- The app is not a social or cloud product. Do not add remote accounts, telemetry, external analytics, or network-only assets.
- The current minimum window is 940 x 600; the layout must remain usable at that size and on high-DPI displays.
- No project-level PRODUCT.md, DESIGN.md, or design system existed before this task. This record is inferred from the README, source, and the user's design brief; the user has not yet answered a separate product interview.

## Brand Commitments

- Product name: **Local Archive**; descriptor: **PRIVATE INDEX**; tagline: **让每个资源都有坐标。**
- The “坐标缎带” icon is the single symbol used by the app, tray, window, installer, and shortcuts. A continuous warm-paper ribbon traces capture, archiving, and retrieval in one path; a cobalt vertical stroke marks the active entry coordinate, a brass dot marks a saved position, and a deep sapphire tile separates the mark from the desktop. It deliberately avoids folder, shield, and bookmark silhouettes. Sizes at or below 24px strengthen the ribbon and stroke while dropping fine material detail; the tray uses a transparent version with a compact keyline for both light and dark taskbars.
- The previous name, “资源库 Resource Vault”, is retained only in the legacy data-path migration, historical release notes, and regression tests. It is not a current product identity.
- Chinese-first interface. English may appear only where it is already part of a product name, shortcut, or technical label.
- The user has made three references binding for the redesign: Lusion, ZP Studio, and the `houxin0010/distinctive-ai-design` design skill.
- The user explicitly asked for a 3D dynamic model as the first-screen or core visual focus, with lighting/material character, mouse/scroll parallax and camera movement, an entrance sequence, and an idle loop.
- The user explicitly asked for one coherent global visual language across color, type, spacing, buttons, and cards, while keeping existing page functionality and content structure.

## Evidence on Hand

- `README.md`: product description, feature inventory, architecture, storage/security decisions, and usage instructions.
- `src/renderer/src/App.tsx` and `src/renderer/src/components/*`: existing routes, controls, content hierarchy, and state behavior.
- `src/renderer/src/styles/app.css`: incumbent visual system, tokens, motion rules, accessibility adjustments, and responsive behavior.
- `screenshots/`: real captures of the incumbent interface, including light/dark themes, detail panel, quick-add, settings, board, and graph views.
- `build/`, `src/shared/brand.ts`, `src/renderer/src/components/BrandMark.tsx`, and `scripts/make-icon.cjs`: current icon assets, brand identity, wordmark component, and deterministic generation script.
- No user-provided model file, photography, testimonials, customer logos, or verified performance benchmarks exist for the redesign. Do not invent them.

## Product Principles

1. Capture first, organize second: the fastest path from a found resource to a saved record must remain visible.
2. Local trust is the product: privacy, encryption, offline behavior, and backup are functional features, not marketing garnish.
3. Retrieval over decoration: every visual choice must help users scan, filter, or understand the current library state.
4. Dense where it matters, quiet everywhere else: credentials and metadata need precision; empty and overview states can carry atmosphere.
5. Motion communicates hierarchy and physical continuity, never competes with the task.

## Design Decisions

- The orbit objects in the empty-detail Vault Core are interaction targets for the first 13 records in the current result set, not ambient decoration. Hover identifies a resource; click locates its row and opens the same detail context. The list remains the complete source of truth when the result set exceeds the stage's 13-slot cap.
- Spatial interaction must have a parallel keyboard path and a static/fallback presentation. A failed WebGL context, reduced-motion preference, paused render loop, or narrow window cannot remove access to search, filtering, capture, or resource opening.

## Accessibility & Inclusion

- Preserve keyboard access, visible focus states, the existing reduced-motion handling, and the existing light/dark theme support.
- The 3D focal surface must have a static or low-motion fallback and must never block access to add, search, filter, or open buttons.
- Existing contrast checks (`scripts/test-color.cjs`) and theme consistency checks (`scripts/test-theme-consistency.cjs`) are part of the quality gate.
