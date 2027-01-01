# Interview360 AI

Interview practice platform with adaptive interviews, evidence-based scoring and personal improvement plans.
The product name is configurable through `APP_NAME`. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for progress.

## Local setup

Requires Node.js 22.12 or newer, pnpm 9 and Docker.

```sh
pnpm install
pnpm env:init
pnpm services:up
pnpm --filter @interview360/db migrate:deploy
pnpm build
pnpm --filter @interview360/db seed
```

Then start the app with `pnpm dev` and open http://localhost:3000.

| Service | Address |
|---|---|
| PostgreSQL | `localhost:5434` |
| Redis | `localhost:6381` |
| Mail inbox | http://localhost:8025 |

## Checks

There is no CI pipeline, so run both commands before every push, one after the other: running them together can
cause timeouts. `verify` scans the dependencies for known
vulnerabilities, then runs lint, type checks, tests and the build.

```sh
pnpm verify
pnpm e2e
```

The browser tests use Microsoft Edge. Set `PW_CHANNEL=chrome` to use Chrome.
