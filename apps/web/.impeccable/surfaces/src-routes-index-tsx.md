---
version: 1
slug: "src-routes-index-tsx"
primary_target: "src/routes/index.tsx"
related_targets: []
---

## Scope & Mode
- Route: `apps/web/src/routes/index.tsx`
- Visitor Mode: `Persuade`
- Target: Global-facing landing page AnzaBook (desktop `1440px`, tablet `768px-1023px`, mobile `320px-639px`) presenting AnzaBook as a digital publishing and social literacy platform.

## Audience & Job
- Global readers, independent authors, partner publishers, and literary communities discovering AnzaBook.
- Success: within 3 seconds visitors understand `Turn Ideas Into Public Goods.` and see real digital books, short stories, and articles gliding together on the hero shelf, then scroll through the opening hardcover book story (`Stories`, `Articles & Highlight`, `Digital Books`, `Flex Ur Literacy`) before entering the catalog or web app.

## Direction contract
- THESIS: Turn Ideas Into Public Goods. One global digital publishing and social literacy ecosystem uniting short stories, essays with Highlight and Flex Ur Literacy sharing, official chaptered digital books, and real-world reading communities.
- OWN-WORLD: Furrow Editorial Contrast — warm Manila paper (`#F6F2E9` / `#FEFDFB`) contrasted with Obsidian bands (`#13110F` via `--surface-obsidian` + `data-theme="night"`), Tangerine accent (`#F06A24` / `#B34009`), `Literata`, `Plus Jakarta Sans`, and `Red Hat Mono`. Zero eyebrows/kickers above headings, zero decorative Sparkles icons.
- STORY: Centered Hero with continuous mixed gallery shelf resting on a beveled ledge -> scroll-driven 3D hardcover book opening from closed front cover across 4 interactive spreads (`Stories`, `Articles & Highlight` -> `Flex Ur Literacy` card, `Digital Books` reader theme preview, `Flex Ur Literacy` + Nakama + Events) and closing into the back cover -> Digital Catalog with search/filter -> Roles & Nakama + lazy Reading Spots map -> FAQ & Obsidian Close/Footer.
- FIRST VIEWPORT: Centered H1 (`Turn Ideas Into Public Goods.`), concise supporting sentence, single pill CTA (`Launch AnzaBook` with `<AnzaLogoMark />`), and the continuous horizontal mixed shelf (real `<BookCover />` titles, Story cards, Article cards) resting on a beveled ledge with `Pause shelf` / `Play shelf`.
- FORM: 5 focused sections anchored by one pinned desktop scroll-driven hardcover book journey (`ScrollTrigger`, `end: "+=420%"`, `scrub: 0.55`; tactile slide reader below `1024px`).
- FINISH: unreviewed and undocumented is unfinished; this build ends with visual verification across every scroll beat (cover, spreads I–IV, mid-turn, closed back cover, catalog, roles, footer, light/dark, desktop/mobile) and direct preview delivery before updating PR #93.
