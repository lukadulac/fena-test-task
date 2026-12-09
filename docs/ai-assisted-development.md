# AI-assisted development

The full summary; the README has the short version: [AI-assisted development](../README.md#ai-assisted-development). Step-by-step history: [development log](process/development-log.md).

Built with **Claude Code** as a pair programmer; I made the business and design decisions, reviewed every change. The working agreement lives in [`CLAUDE.md`](../CLAUDE.md): communicate in English, code and docs in English, explain the approach before larger changes, no silent new libraries, report only checks that were actually run, and the developer commits.

**Process:** grilling → spec → tickets → implementation → verification → AI review → mutation check → I commit.

1. **Grilling → spec.** Before each feature the AI interviewed me about unclear rules (one coupon per order? reserve or consume? coupon after a refund? country or currency for VAT?). My answers became the [business assumptions](business-assumptions.md) and **6 specs** in [`docs/specs/`](specs/), plus a [glossary](glossary.md).
2. **Spec → tickets.** Each spec was split into **vertical tickets** (39 in total, kept as local working files): a thin slice through every layer that can be used and tested on its own – e.g. "place order and line problems" = backend error detail + HTTP tests + cart UI. Every ticket has *What to build*, *Blocked by* (so the order of work is explicit), a status and **checkbox acceptance criteria** written as checkable outcomes: named test scenarios, exact values ("Aoife + HOME15 → €1,035.22"), layouts at 390 px and 1280 px, and the docs to update. One ticket = one reviewable change = one commit; at the end of each ticket the AI ticked the criteria and reported the real test output.
3. **Design first** for the UI: a written design brief (flows, every screen state – loading, empty, error, expired – exact copy and constraints) produced a Claude Design canvas with mobile and desktop screens; the frontend spec was then grilled against that design.
4. **Verification after every ticket:** typecheck, tests, build, and a click-through in a real browser against a separate API on the test database.
5. **AI code review** after each backend phase (order creation, payments, worker, refunds – 4 reviews, findings fixed or documented), then **mutation checks**.

**Example interactions** (prompts quoted in short form)

1. **Analysing requirements – the AI asks, I decide.** While grilling the refund spec, the AI asked whether a coupon used on a refunded order should be returned to the customer or stay used. *I decided: it stays used – otherwise a refund would hand out a new discount.* It became user story 11 in [`docs/specs/refunds.md`](specs/refunds.md) and a business assumption, and the refund test checks that the coupon is still used up.
2. **Researching a solution.** *Prompt (summarised):* "The confirmation email must never delay the payment and must not be lost if Redis is down. What are the options?" The AI compared three approaches: publishing to the queue from the API (the email is lost if Redis fails right after the commit), PostgreSQL `LISTEN/NOTIFY` (lost when no worker is listening), and a **transactional outbox** with a polling relay. We chose the outbox and accepted up to 2 s of delay (see [decisions](decisions.md)).
3. **Implementing from a brief.** The UI was designed before any code, from a written design brief. A line from it: *"Neutral palette with one accent colour; status colours must also carry a text label (never colour alone)."* The canvas that came out of it was the source for the frontend spec and its 11 tickets.
4. **Reviewing and validating.** *Prompt:* "How did you write these tests – based on the existing code so they pass, or to really test a feature?" *AI:* the frontend tests were written alongside the code with expected values taken from the spec, but nobody had checked that they fail when the code is wrong. It proposed a mutation check: 25 deliberate bugs, 24 caught at first, and the surviving case revealed a weak test, which was then strengthened.
5. **Identifying and correcting issues.** *Prompt:* "Check tickets 01–07 against their acceptance criteria before you continue." The AI found three criteria it had marked as done that were not met, and fixed them. Later: *"No emails arrive in Mailpit."* Instead of changing code, the AI queried the outbox table (4 unpublished events), found the worker was not running, and starting it delivered all four.

**Guardrails** – [`CLAUDE.md`](../CLAUDE.md) holds the definition of done (typecheck and tests pass, real output only, a test for new business behaviour, assumptions recorded, the change explained), the conventions, and rules added after mistakes.

**Ownership:** business rules stayed mine – the AI proposed options and I chose (e.g. no backorder limit, the coupon stays used after a refund, a failed payment keeps the order open).

**What I would not delegate:** business rules, trade-offs, and judging whether a test proves the requirement. The AI was fastest at turning an agreed spec into code, tests and docs, and at finding inconsistencies when asked to check its own work.
