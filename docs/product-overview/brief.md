# Appolon: product overview

Create a concise four-slide English presentation for the project owner and future open-source contributors. Use the actual current repository as the source of truth. No external paid services. Output must remain local. Do not push, publish, install unrelated tools, or modify product code. Use precise HTML/SVG for all visuals; no stock photos or generated investment imagery needed for this technical product overview. Explain each slide's visual asset exception explicitly if required by the pipeline.

1. Appolon: a local-first open-source investment workspace. English UI, Apache-2.0, no API key or recurring service needed for the demo. Visual: clear investment workflow diagram.
2. Working today: SQLite event ledger, portfolio holdings, cash reservations, draft/submit/partial fill/cancel order lifecycle, maximum order notional checks, audit history. Visual: original product workflow and portfolio layout. If screenshots can be obtained using the normal permitted pipeline, use the local app at http://127.0.0.1:3100; otherwise use a clearly labeled schematic, never a fabricated screenshot.
3. Safety and data boundaries: synthetic USD equity/ETF data, integer cents, whole units, no live trading; historical cash/quantities supported but valuations use current synthetic prices. Visual: cash reservation and fill arithmetic, $100,000 cash example.
4. Roadmap: imports/exports, risk/scenario analytics, reconciliation and settlement, corporate actions, broader asset coverage. Clearly label as planned. References: Charles River IMS, BlackRock Aladdin, MainSequenceMarkets, ORE, openexch OMS, Wealthfolio. Do not claim equivalence or affiliation.

Design: dense institutional dashboard language; navy #0b1018/#111a26, mint #9fdfbd, white #e7edf6, readable secondary #a1b2c8; system fonts. Diagrams should explain investment operations rather than decorate them. Distinct composition per slide, minimal copy, no confidential data.
