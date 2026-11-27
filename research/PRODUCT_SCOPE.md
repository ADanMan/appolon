# Investment platform replica: product scope

## Decision

Product name: **Appolon**. Target: an independent, local-first investment management platform inspired by publicly documented Charles River IMS and BlackRock Aladdin capabilities. No paid services, subscriptions, market-data feeds, licensed documentation, or vendor software. Use synthetic data until user supplies lawful data sources.


## Publicly evidenced capabilities

### Common platform foundation
- Shared investment data model across portfolios, orders, risk, compliance, and operations.
- Role-oriented workspaces and configurable dashboards.
- Multi-asset portfolios, positions, orders, executions, and audit history.
- Open integrations; Charles River describes public APIs and a partner ecosystem. Aladdin describes an open, API-first platform.

### Portfolio and risk
- Portfolio holdings, allocation, sector/currency exposures, valuation and performance views.
- Portfolio construction, model portfolios, rebalancing, order impact preview, and what-if scenarios.
- Risk measures, stress testing and exposure breakdowns.

### Trading
- Order lifecycle from creation and compliance check through routing, execution, allocation, and post-trade.
- Blotter with filtering, status, allocations, executions, and audit trail.
- Broker/venue integrations are vendor features; local replica should provide mock adapters only unless separately configured.

### Compliance
- Configurable rules and evaluation at portfolio, pre-trade, in-trade, post-execution, and batch stages.
- Alert queue, severity/status, affected account/security, rule details, response and history.
- Historical/as-of analysis and auditable changes.

### IBOR and middle office
- Positions, cash, tax lots, corporate actions, reconciliation exceptions, collateral, settlement status, and performance attribution.
- Preserve event history so positions can be reconstructed as-of a timestamp.

### First demonstrable vertical slice
1. Synthetic accounts, securities, holdings, prices, and compliance rules.
2. Dashboard: total AUM, cash, daily P&L, allocation donut, top holdings, alerts.
3. Portfolio detail: holdings, exposures, model target drift, and transaction history.
4. Order ticket and blotter: draft, compliance preview, submit, partial/full fill simulation, allocation.
5. Compliance workspace: rule hit, explanation, acknowledge/resolve, immutable audit events.
6. Seed/demo reset so user can explore safely without external accounts or live trading.

### Explicit limits

This is not a replica of proprietary internals or a certified investment, accounting, risk, or compliance system. Marketing pages and public brochures establish advertised capabilities and illustrative UI only. Charles River’s online documentation directs licensed users to open the product Help menu; it states the documentation is confidential/proprietary. No live product, credentials, API specification, or licensed material is available in this task. Aladdin is documented from BlackRock public pages only.

## Open-source reference projects

These are design and implementation references, not complete Charles River/Aladdin replacements. Check each repository license and dependencies before adopting code.

| Project | Useful reference | Scope gap |
|---|---|---|
| [MainSequenceMarkets](https://github.com/mainsequence-projects/MainSequenceMarkets) | Asset master, portfolios, positions, pricing, APIs | Connects to OMS/EMS/risk systems; does not replace them. |
| [Open Source Risk Engine (ORE)](https://github.com/OpenSourceRisk/Engine) | Pricing, Monte Carlo, market and derivatives risk analytics; Modified BSD | Analytics engine, not investment workflow/UI platform. |
| [openexch/oms](https://github.com/openexch/oms) | Order lifecycle and execution patterns; Apache-2.0 | OMS component, not portfolio/compliance/IBOR suite. Build requires GitHub Packages access. |
| [Madar Investment Operations Platform](https://github.com/ildrm/madar-investment-operations-platform) | Fund accounting, NAV, trading operations, reconciliation, audit, investor portal; MIT | Very early repository (3 commits, 3 stars when checked); inspect implementation depth before reuse. |
| [Hemrock Portfolio](https://github.com/tdavidson/portfolio) | Venture fund operations, LP reporting, portfolio monitoring, fund accounting; Apache-2.0 | VC/private-fund workflow, not public-markets multi-asset OMS. |
| [Wealthfolio](https://github.com/wealthfolio/wealthfolio) | Local-first holdings, performance, rebalancing, multi-currency UX; AGPL-3.0 | Personal portfolio tracker, not institutional trading/compliance. |
| [krbob/portfolio](https://github.com/krbob/portfolio) | Transaction-based accounting, allocation, performance, self-hosting | Single-investor tracker; limited institutional workflows. |
| [Privatefolio](https://github.com/privatefolio/privatefolio) | Local financial data, accounting, taxes, historical portfolio analysis; AGPL-3.0 | Personal finance tool, not institutional OMS. |

Best reference mix for Appolon: MainSequenceMarkets for investment data concepts, ORE for risk calculations, and openexch/oms for order lifecycle patterns. Use Wealthfolio and the Charles River Everywhere brochure as UI references. Treat Hemrock and Madar as fund-operations references. Prefer independent implementation where maturity or license fit is uncertain.

### Sources

- Charles River IMS overview: https://www.crd.com/solutions/charles-river-ims/
- Portfolio and risk: https://www.crd.com/solutions/portfolio-management
- Trading/OEMS: https://www.crd.com/solutions/charles-river-trader
- Everywhere feature list and workflow: https://www.crd.com/solutions/charles-river-everywhere
- Official Charles River Everywhere brochure, illustrative screens and order/compliance workflows: https://www.crd.com/wp-content/uploads/2024/09/CRD_Charles-River-Everywhere.pdf
- IBOR: https://www.crd.com/solutions/charles-river-ibor/
- Official Charles River IMS online documentation notice: https://doc.crd.com/
- Aladdin FAQ and platform scope: https://www.blackrock.com/aladdin/about-us/about/faqs
- Aladdin Risk: https://www.blackrock.com/aladdin/platforms/products/aladdin-risk
- Aladdin public API-first statement: https://www.blackrock.com/aladdin/platforms/products/whole-portfolio
- Aladdin trading workflows: https://www.blackrock.com/aladdin/benefits/traders

- MainSequenceMarkets: https://github.com/mainsequence-projects/MainSequenceMarkets
- Open Source Risk Engine (ORE): https://github.com/OpenSourceRisk/Engine
- openexch OMS: https://github.com/openexch/oms
- Madar Investment Operations Platform: https://github.com/ildrm/madar-investment-operations-platform
- Hemrock Portfolio: https://github.com/tdavidson/portfolio
- Wealthfolio: https://github.com/wealthfolio/wealthfolio
- krbob/portfolio: https://github.com/krbob/portfolio
- Privatefolio: https://github.com/privatefolio/privatefolio

### Verification boundary

Facts above are advertised capabilities, not independently verified runtime behavior. UI structure comes from vendor brochure screenshots and text extraction. All demo balances, prices, holdings, and risk figures must be visibly labeled synthetic.
