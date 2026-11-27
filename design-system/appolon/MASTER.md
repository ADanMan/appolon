# Appolon design system

## Verified guidance

UI/UX Pro Max search: `data dense dashboard`, domain `style`, top match `data-dense-dashboard`. Applied to investment operations: compact tables, responsive KPI grid, minimal animation, keyboard-visible focus, explicit loading/error/empty states, readable numeric alignment.

The initial design-system query returned a marketing gateway pattern. That pattern is not applicable to the application and was excluded. Its dark navy palette and high-contrast semantic colors are compatible with the verified dashboard style.

## Tokens and decisions

- Background #0b1018; panel #111a26; raised surface #172231.
- Text #e7edf6; secondary text #a1b2c8; border #2e4057.
- Primary action #9fdfbd with dark text; error #ffb1aa; focus white.
- System sans-serif text; tabular monospace for numeric columns. No remote font requests.
- Desktop: persistent left navigation, KPI row, wide portfolio/order tables and right order ticket.
- Small screens: horizontal navigation, stacked ticket, internally scrollable data tables.
- Whole-unit quantity and USD labels remain visible on forms. Synthetic-data status remains visible globally.
- State always has a text label; color is supplementary.
- Prefer reduced motion; controls have visible labels and minimum 44px height.

## Slide Studio

Read local Slide Studio art direction. Use real product screenshots, exact numbers and HTML/SVG for tables/diagrams in the eventual product overview. Presentation outputs are separate from product source and must not imply that unimplemented risk or operations features already work.
