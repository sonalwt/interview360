# Project status

Integration states: **Verified** (tested against the real service), **Built, not verified**, **Simulation**, **Not started**.

## Completed
- Phase 1, foundation: workspace, local services, database schema and first migration, validated configuration, CI definition

## Remaining
- Phase 1: shared API contracts, design system, seed data
- Phases 2-9

## Architecture decisions
- Prisma is pinned to 7.10.1 because its documentation still describes version 8 as a release candidate.
- TypeScript is pinned to 6.0.3 because the lint tooling does not support 6.1 or later.
- `mysql2` and `effect`, transitive dependencies of the Prisma CLI, are overridden to patched releases. Remove the overrides once Prisma ships them.
- Local ports are 5434 (PostgreSQL) and 6381 (Redis) to avoid common conflicts.
- Production startup is refused with the simulator, unpaid Gemini or plain HTTP.
- Credit ledger rows are immutable in the database, and balances cannot go negative.

## Integrations
| Integration | State | Needed |
|---|---|---|
| Gemini, Ollama, Anthropic, OpenAI | Not started | Gemini free API key |
| Speech, LiveKit, 3D interviewer | Not started | None for the local route |
| Google sign-in | Not started | OAuth client |
| Razorpay, Stripe | Not started | Test-mode keys |

## Open items
- Legal review of AI provider terms, including consumer use and the 18+ rule, before launch.
- Browser speech quality in Hindi and Marathi is unconfirmed.

## Test results
- Configuration: 9 unit tests pass.
- Database: constraint, ledger and single-subscription rules checked manually against PostgreSQL 18. Automated tests are still to be added.

## Deployment
Not deployed. Hosting is undecided.

## Next
Shared contracts, seed data, then authentication and onboarding.
