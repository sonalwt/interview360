# Project status

Integration states: **Verified** (tested against the real service), **Built, not verified**, **Simulation**, **Not started**.

## Completed
- Phase 1, foundation: workspace, local services, database schema and first migration, validated configuration, CI definition
- Shared contracts: experience rules, interview setup and profile validation
- Seed catalogue: 38 industries, 48 roles, 158 skills, seniority-based competency weights, 16 starter questions

- Phase 2, API: registration, email verification, sign-in, password reset, roles, catalogue, custom roles with review, profile and consents
- Phase 1 and 2, web: design system (light and dark), home, sign-up, sign-in, password reset, onboarding with custom roles, dashboard shell, in English, Hindi and Marathi
- Phase 3, provider layer: Gemini, Ollama, Anthropic and OpenAI behind one interface, with schema checks, retries, fallback, deadlines, metering, prompt-injection wrapping and redaction

## Remaining
- Phase 2: Google sign-in check, account deletion and data export
- Phases 2-9

## Architecture decisions
- Prisma is pinned to 7.10.1 because its documentation still describes version 8 as a release candidate.
- TypeScript is pinned to 6.0.3 because the lint tooling does not support 6.1 or later.
- `mysql2` and `effect`, transitive dependencies of the Prisma CLI, are overridden to patched releases. Remove the overrides once Prisma ships them.
- Local ports are 5434 (PostgreSQL) and 6381 (Redis) to avoid common conflicts.
- Production startup is refused with the simulator, unpaid Gemini or plain HTTP.
- Credit ledger rows are immutable in the database, and balances cannot go negative.
- Every API route is private unless marked public. Role and suspension are read from the database on each request.
- Custom catalogue entries stay private to their creator until approved.

- Colour: deep pine for the interface, neutrals tinted towards it, marigold for one key action per screen. Type: Anek Latin with Anek Devanagari, a matched family covering all three languages.

## Integrations
| Integration | State | Needed |
|---|---|---|
| Gemini, Ollama, Anthropic, OpenAI | Built, not verified (tested through each real client against a local stand-in server) | Gemini free API key; Ollama installed |
| Speech, LiveKit, 3D interviewer | Not started | None for the local route |
| Google sign-in | Built, not verified | OAuth client |
| Email (SMTP) | Verified locally with Mailpit | Production mail provider |
| Razorpay, Stripe | Not started | Test-mode keys |

## Open items
- Legal review of AI provider terms, including consumer use and the 18+ rule, before launch.
- Custom roles have no competency weights until AI framework generation is added in Phase 3.
- Account emails are sent directly by the API and are not retried after a mail server failure. They move to the retrying job queue in Phase 4.
- Use `127.0.0.1`, not `localhost`, for a local mail server: the mail library's DNS lookup of `localhost` can time out.
- Hindi and Marathi interface text needs review by fluent speakers. Catalogue names are in English only.
- Browser speech quality in Hindi and Marathi is unconfirmed.

## Test results
- Configuration: 9 unit tests pass. Contracts: 23 unit tests pass. API: 16 integration tests pass against PostgreSQL and Redis. AI provider layer: 41 tests pass. Browser: 2 journeys pass on desktop and phone sizes, including automated WCAG 2.2 AA checks.
- Database: constraint, ledger and single-subscription rules checked manually against PostgreSQL 18. Automated tests are still to be added.

## Deployment
Not deployed. Hosting is undecided.

## Next
Interview engine, then chat interviews (Phase 3).
