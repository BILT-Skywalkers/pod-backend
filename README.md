# Pod

Groceries for Bilt buildings. Neighbors shop privately, then **Make a whole** drops each cart into a shared building cart, so small orders clear the delivery minimum. Each member pays only their own share, by card through Whop or with Pay with Bilt (Bilt Checkout), and Pod places one order for the building (simulated for now).

Built for eeg/hack. Seeded neighbors, prices and savings are demo data. Product photos come from the [Amazon Reviews 2023](https://amazon-reviews-2023.github.io) research dataset and [TheMealDB](https://www.themealdb.com); they belong to their brands and are here for the demo only.

## Run it

Needs Node 24 or later. No keys are needed: every integration starts on a mock.

```
npm install
cp .env.example .env
npm run dev        # open http://localhost:45454 (not 8888)
npm run dev:demo   # everything live, with your own Bilt sign-in (video script: docs/DEMO_SCRIPT.md)
npm test
```

To test the DynamoDB store too: start `amazon/dynamodb-local` in Docker, then run `TEST_DDB_ENDPOINT=http://127.0.0.1:8000 npm test`.

## Where things live

| Folder | What's in it |
| --- | --- |
| `apps/web` | React app |
| `netlify/server` | API and WebSocket, on Netlify Server |
| `packages/core` | Money, fees, Pod matching, privacy-safe serializers, demo data. No network calls |
| `packages/adapters` | Database and outside services: each has an interface, a mock and (as built) a live client |
| `workers` | AWS Lambda code: closing a cart, the prompt bar's agents, brand visits |
| `infra` | AWS stack (CDK) |
| `scripts` | Seed, close a cart now, smoke test |
| `docs` | [Architecture](docs/ARCHITECTURE.md), [build plan](docs/BUILD_PLAN.md), [product plan](docs/pod-plan.md), screens |

Read `CLAUDE.md` for the rules the code must keep, and `PROGRESS.md` for what's done and what's blocked.

## Keys

The AWS workers read theirs from Secrets Manager. After the first `npm run cdk:deploy`, set `pod/whop-api-key`, `pod/anthropic-api-key` and `pod/string-api-key` there.

Put keys in `.env` only. It's ignored by git. Never commit keys or paste them into chat or issues.
