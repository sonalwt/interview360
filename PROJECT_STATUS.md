# Project status

Integration states: **Verified** (tested against the real service), **Built, not verified**, **Simulation**, **Not started**.

## Completed
- Phase 1, foundation: workspace, local services, database schema and first migration, validated configuration
- Shared contracts: experience rules, interview setup and profile validation
- Seed catalogue: 38 industries, 48 roles, 158 skills, seniority-based competency weights, 16 starter questions

- Phase 2, API: registration, email verification, sign-in, password reset, roles, catalogue, custom roles with review, profile and consents
- Phase 1 and 2, web: design system (light and dark), home, sign-up, sign-in, password reset, onboarding with custom roles, dashboard shell, in English, Hindi and Marathi
- Phase 3, provider layer: Gemini, Ollama, Anthropic and OpenAI behind one interface, with schema checks, retries, fallback, deadlines, metering, prompt-injection wrapping and redaction
- Phase 3, interviews: planning, adaptive difficulty, follow-ups, clarification, time keeping and multi-round interviews, with code checks that stop repeated questions, personal questions and questions about jobs a fresher never had
- Phase 3, chat interviews: setup, saved setups, practice and simulation modes, reload and connection recovery, history and deletion, in English, Hindi and Marathi
- Phase 3, custom roles: competency frameworks are generated the first time a role is used at a level
- Phase 4, assessment: answers are judged with exact quotes as evidence, totals are calculated in code, and reports show what was not covered
- Phase 4, worker: a separate process for assessments, retried emails and closing interviews left open for 24 hours

## Remaining
- Phase 2: Google sign-in check, account deletion and data export
- Phase 3: interview quality has not been checked with a real model
- Phase 4: resumes, job descriptions, PDF reports, public pages
- Phases 5-9

## Architecture decisions
- There is no CI/CD pipeline, by the owner's decision. `pnpm verify` and `pnpm e2e` replace it and must be run before each push, including the vulnerability scan.
- Prisma is pinned to 7.10.1 because its documentation still describes version 8 as a release candidate.
- TypeScript is pinned to 6.0.3 because the lint tooling does not support 6.1 or later.
- `mysql2` and `effect`, transitive dependencies of the Prisma CLI, are overridden to patched releases. Remove the overrides once Prisma ships them.
- Local ports are 5434 (PostgreSQL) and 6381 (Redis) to avoid common conflicts.
- Production startup is refused with the simulator, unpaid Gemini or plain HTTP.
- Credit ledger rows are immutable in the database, and balances cannot go negative.
- Every API route is private unless marked public. Role and suspension are read from the database on each request.
- Chat uses ordinary requests instead of a WebSocket: each turn is one request that can be repeated safely. A WebSocket arrives with voice in Phase 5.
- An interview turn is saved only after the reply has passed every check, so a failed turn changes nothing.
- Interview time counts only while the page reports activity. Any single gap adds at most 30 seconds.
- The worker shares the API's codebase and image but runs as its own process, so slow jobs never hold up requests.
- `bullmq` is pinned to 6.7.15, a release that had been public for two weeks, instead of one published the same day.
- Custom catalogue entries stay private to their creator until approved.

- Colour: deep pine for the interface, neutrals tinted towards it, marigold for one key action per screen. Type: Anek Latin with Anek Devanagari, a matched family covering all three languages.

## Integrations
| Integration | State | Needed |
|---|---|---|
| Gemini, Ollama, Anthropic, OpenAI | Built, not verified (tested through each real client against a local stand-in server) | Gemini free API key; Ollama installed |
| Development simulator | Simulation: fixed script, never assesses, blocked in production | None |
| Speech, LiveKit, 3D interviewer | Not started | None for the local route |
| Google sign-in | Built, not verified | OAuth client |
| Email (SMTP) | Verified locally with Mailpit | Production mail provider |
| Razorpay, Stripe | Not started | Test-mode keys |

## Open items
- Legal review of AI provider terms, including consumer use and the 18+ rule, before launch.
- AI usage is logged with tokens but no cost yet. Costs are calculated from admin-managed prices in Phase 7.
- Prompts are versioned in code (`interview-1`). Editing them in the admin panel arrives in Phase 7.
- Use `127.0.0.1`, not `localhost`, for a local mail server: the mail library's DNS lookup of `localhost` can time out.
- Hindi and Marathi interface text needs review by fluent speakers. Catalogue names are in English only.
- Browser speech quality in Hindi and Marathi is unconfirmed.

## Test results
- Unit tests: configuration 10, contracts 23, AI provider layer 41, interview engine 44. API and worker: 38 integration tests against PostgreSQL and Redis. Browser: 4 journeys on desktop and phone sizes, including automated WCAG 2.2 AA checks. All pass.
- Interview tests use the scripted simulator, which does not show how good a real model's questions are.
- Database: constraint, ledger and single-subscription rules checked manually against PostgreSQL 18. Automated tests are still to be added.

## Deployment
Not deployed. Hosting is undecided.

## Next
Resumes, job descriptions, PDF reports and public pages (rest of Phase 4), then the first review.
