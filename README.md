# Pod

Groceries for Bilt buildings. Neighbors shop privately, then **Make a whole** drops each cart into a shared building cart, so small orders clear the delivery minimum. Each member pays only their own share on Whop, and Pod places one Bilt Checkout order.

Built for eeg/hack. Seeded neighbors, prices and savings are demo data.

## Run it

Needs Node 24 or later. No keys are needed: every integration starts on a mock.

```
npm install
cp .env.example .env
npm run dev        # open http://localhost:5173 (not 8888)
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
| `infra` | AWS stack (CDK) |
| `scripts` | Seed script |
| `docs` | [Architecture](docs/ARCHITECTURE.md), [build plan](docs/BUILD_PLAN.md), [product plan](docs/pod-plan.md), screens |

Read `CLAUDE.md` for the rules the code must keep, and `PROGRESS.md` for what's done and what's blocked.

## Keys

Put keys in `.env` only. It's ignored by git. Never commit keys or paste them into chat or issues.
