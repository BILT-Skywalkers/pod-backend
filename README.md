# Pod

**Live:** https://pod-building-carts.netlify.app (payments are in Whop's sandbox, so no real money moves)

Groceries for Bilt buildings. Neighbors shop privately, then **Make a whole** drops each cart into a shared building cart, so small orders clear the delivery minimum. Each member pays only their own share, and Pod places one order for the building.

Built for eeg/hack.

## How it fits together

![Pod's architecture: Netlify, AWS, Bilt, Whop, Claude, String and Resend](docs/architecture.png)

To edit it, open `docs/architecture.drawio` in draw.io.

## What it does

- **Sign in with Bilt.** Pod reads the member's building and unit from their lease. On the live site, where Bilt sign-in isn't available yet, every sign-in creates a new sample resident with an empty cart.
- **Shop.** About 160 groceries with photos, search and categories.
- **Make a whole.** Plain code picks the best open cart in the building and shows what you save. Neighbors see totals, never names or items.
- **Pay your own share.** Whop holds your card and charges it only when the cart goes ahead. If the cart doesn't fill, the hold is released. Pay with Bilt (Bilt Checkout) is built too, but off until Bilt enables refunds.
- **Closing a cart.** An AWS Step Functions workflow locks the cart at its deadline, charges every hold, places one order and confirms. If the order fails twice, everyone gets their money back.
- **Ask for anything.** "Taco night for 4 and a slim wallet" goes to four agents (below). Everything they add waits in the cart for you to keep.
- **Brands.** Buck Mason, Bellroy, Gymshark and Nomad each have a storefront with items, prices, sizes and stock read from their own sites through a String browser. Items appear as they are read. You can also search.
- **Browse carts.** See every open cart in the building by date and time and add your order to one, or pick your own day and time from a calendar.
- **Carts with a closing time.** Starting a cart keeps it open for neighbors for two hours. Once it closes, it's ordered if it reached $35, and released if it didn't. Pod notifies everyone in the app.
- **Savings and Orders.** What you saved, fee by fee, and each step of an order as it happens.
- **Sales tax.** Each person pays tax only on their own taxable items, such as household goods and soda, plus that share of their fees. Groceries are exempt.

### The four agents

| Agent | Runs on | Job |
| --- | --- | --- |
| Planner | Claude Sonnet | Splits the message into groceries and brand items |
| Grocer | Claude Haiku | Matches groceries to products in the catalog |
| Brand scout | Claude Haiku and a String browser | Finds brand items on the brand's own site |
| Checker | Plain code | Checks stock and prices, then adds items to the cart for review |

The Grocer and the Brand scout work at the same time. None of the agents can pay or place an order.

### What's simulated

- The order to the grocery store, and grocery prices.
- The neighbors' carts, the building deals on the Brands tab, and the partners on the Shops tab. Each brand deal links to that company's own site.
- Pod can't send orders to the brands. Each brand has its own bag and its own checkout in Pod, apart from the groceries. Payment runs in Whop's test mode, the order to the brand is simulated, and shipping isn't priced.

### Limitations

Most of these depend on what Bilt offers today (checked December 2026):

- **No holds.** Bilt Checkout charges as soon as someone pays. Whop can hold a card until the cart closes, so Whop is how members pay in Pod.
- **Refunds aren't enabled for our Bilt Checkout client** (`403 PARTNER_OPERATION_NOT_ENABLED`). Pay with Bilt is built and takes payments on Bilt's staging site, but it stays off on the live site: if a cart didn't fill, Pod couldn't return the money.
- **Line items take fixed fields only.** Bilt Checkout accepts an ID, title, type, quantity, unit price, amount and currency, and rejects anything extra. An item can't say which neighbor or bag it belongs to, so Pod keeps the packing list itself.
- **Sales tax is an estimate.** It uses New York City's 8.875% for every building, because the lease we tested came without an address.
- **Nothing can be added to rent.** We found no way for an app to put a charge on a member's rent.
- **Sign-in returns to `localhost` only.** Bilt hasn't allowed our live address yet, so the live site uses sample residents.

### What's next

**Pay with your rent.** A member would reserve their share now and pay it with their next rent payment. It would be opt-in: Pod never looks at rent or payment history today, and would ask before checking. This needs Bilt to support adding a charge to rent.

Grocery photos come from the [Amazon Reviews 2023](https://amazon-reviews-2023.github.io) research dataset and [TheMealDB](https://www.themealdb.com). Brand logos and photos come from the brands' own sites and Wikimedia Commons. All belong to their owners and are here for the demo only.

## Run it

Needs Node 24 or later. No keys are needed: every integration starts on a mock.

```
npm install
cp .env.example .env
npm run dev        # open http://localhost:45454 (not 8888)
npm run dev:two    # no Bilt needed: sign in as User 1 or User 2, sample neighbors in the same building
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

## Deploy and check

```
npm run cdk:deploy                     # AWS: database, workflow, workers
npm run deploy                         # Netlify: app and API (15 credits each time)
npm run smoke                          # checks the live site as a new visitor
npm run close -- <order number>        # closes that cart now instead of at its deadline
```

## Keys

The AWS workers read theirs from Secrets Manager. After the first `npm run cdk:deploy`, set `pod/whop-api-key`, `pod/anthropic-api-key`, `pod/string-api-key`, and `pod/smtp-user` and `pod/smtp-pass` for order emails there.

Put keys in `.env` only. It's ignored by git. Never commit keys or paste them into chat or issues.
