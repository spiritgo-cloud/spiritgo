# Coding Standards (Judgement Calls)

Mechanical rules (`typecheck`, tests, zero `box-shadow` / gradients) are enforced automatically by `npm run check:design`, `npm run typecheck`, and `npm test`. This file covers judgement calls for code review.

## UI & Design System (`DESIGN.md`)

- **Nested radius:** Use `rounded-lg` (`8px`) on inputs, buttons, and compact controls; `rounded-xl` (`12px`) on cards, table containers, and rows; `rounded-2xl` (`16px`) on modals and major panels; `rounded-full` only on circular icon buttons and avatars.
- **Typography & quiet chrome:** Keep weights between `400` and `600` (avoid `font-extrabold`/`font-black`), use sentence case (avoid `uppercase` with wide tracking), and keep navigation/category icons as crisp outline (`stroke`) icons colored with the curated palette on neutral surfaces (no filled icon tiles).
- **Chromatic contrast:** Keep soft tints (`#fff6e5`, `#ffecef`, `#eaf9ef`, `#fff1eb`) on compact status pills/badges. Full banners and multi-line info cards belong on `bg-paper-white` or `bg-fog` with a 1px border and `text-graphite` / `text-[#595959]` body copy.
- **Form labels:** Place form field labels above inputs rather than inline beside them.
- **Numeric alignment:** Apply `tabular-nums` to all prices, stock counts, order codes, dates/times, and countdowns.
- **Motion:** Use `transition-colors` or `transition-[transform,opacity]` instead of `transition-all`, and avoid `hover:scale` or `animate-pulse` on static UI.

## Domain & Architecture

- **Vocabulary:** Match `GLOSSARY.md` terms in UI copy, identifiers, and tests; avoid `_Avoid_` synonyms.
- **Shared logic:** Extract repeated sort/partition/validation shapes into `src/utils/` instead of duplicating across components.
- **Testing seams:** Prefer testing user-facing behavior through the domain test files in `src/components/__tests__/` (`memberFlows`, `adminOrdersFlows`, `adminCatalogFlows`, `adminMembersAndSettingsFlows`), `src/services/*.test.ts`, and pure helpers in `src/utils/*.test.ts`.
