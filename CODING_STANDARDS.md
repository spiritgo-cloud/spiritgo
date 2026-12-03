# Coding Standards (Judgement Calls)

Mechanical rules (`typecheck`, tests, zero `box-shadow` / gradients) are enforced automatically by `npm run check:design`, `npm run typecheck`, and `npm test`. This file covers judgement calls for code review.

## UI & Design System (`DESIGN.md`)

- **Container radius:** Use `rounded-spirit` (`26px`) on primary cards, modals, buttons, inputs, and section panels. Nested inner thumbnails, compact table cells, or mascot frames may use `rounded-[14px]`–`rounded-[22px]`; circular icon buttons and avatars use `rounded-full`.
- **Chromatic contrast:** Keep soft tints (`#fff6e5`, `#ffecef`, `#eaf9ef`, `#fff1eb`) on compact status pills/badges. Full banners and multi-line info cards belong on `bg-paper-white` or `bg-fog` with a 1px border and `text-graphite` / `text-[#595959]` body copy.
- **Form labels:** Place form field labels above inputs rather than inline beside them.
- **Numeric alignment:** Apply `tabular-nums` to all prices, stock counts, order codes, dates/times, and countdowns.

## Domain & Architecture

- **Vocabulary:** Match `GLOSSARY.md` terms in UI copy, identifiers, and tests; avoid `_Avoid_` synonyms.
- **Shared logic:** Extract repeated sort/partition/validation shapes into `src/utils/` instead of duplicating across components.
- **Testing seams:** Prefer testing user-facing behavior through the domain test files in `src/components/__tests__/` (`memberFlows`, `adminOrdersFlows`, `adminCatalogFlows`, `adminMembersAndSettingsFlows`), `src/services/*.test.ts`, and pure helpers in `src/utils/*.test.ts`.
