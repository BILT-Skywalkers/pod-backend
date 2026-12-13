# Pod — project guide for Claude Code

Pod is a grocery app for Bilt buildings. Neighbors shop on their own, then tap **Make a whole**: Pod drops their private cart into the best open **building cart** (internally a *Pod*) so small orders clear the delivery minimum and fees are shared. Each member pays only their own share through **Whop**; Pod places **one** order per building cart through **Bilt Checkout** (Gopuff fulfills). Built for eeg/hack (Bilt NYC). **Devpost deadline: 8:00 AM Sunday Dec 13, 2026, with a 3-minute video.**

## Sources of truth (read in this order; earlier wins on conflict)
1. This file (`CLAUDE.md`) — final architecture and rules. It is newer than the plan doc.
2. `docs/BUILD_PLAN.md` — phases, tasks, acceptance checks. Work through it in order.
3. `docs/screens.png` — the UI to match: 1 Shop, 2 Cart, 3 Carts that fit you, 4 Your order is in, 5 Savings.
4. `docs/pod-plan.md` — the full product/backend plan (Pod matching, payments, pod_id glue, data model, API, risks). Diagrams in it are stripped; the text is complete.

## Words
- UI says **building cart**; code says **pod** (`pod_id`). The one button is **Make a whole** (`POST /api/cart/make-whole`). Other buttons: **Check out alone**, **Browse carts** (open carts by date and time, or pick your own), **Start a new cart**.
- A member's part of a pod is a **share** (`share_id`).

## Final architecture (differs from the plan doc in two ways — follow this)
1. **The API runs on Netlify Server**, not API Gateway. Netlify's hackathon track requires deploying on Netlify *and* using Netlify Server. One TypeScript server at `netlify/server/index.ts` (Hono or Express) serves `/api/*` and a WebSocket at `/ws` for live cart bars and prompt progress. Read Netlify's Server docs before writing it (Server needs Netlify CLI ≥ 27.17.0 and a credit-based plan in Early Access; it scales to zero after 5 idle minutes; on Free/Personal plans it runs 1 instance).
2. **Agents use Claude through the Anthropic API** (we have credits), called from Lambda workers. No AgentCore/ADK/Vertex unless asked. Models: `claude-sonnet-5-5` for planning, `claude-haiku-5-5` for item→product mapping and extraction. Make the model names env vars.

Everything else follows the plan doc:
- **Netlify**: React web app (Vite + TypeScript + Tailwind), Netlify Server API, and a Netlify Function for the Whop webhook (`netlify/functions/whop-webhook.mts`, needs the raw body).
- **AWS (CDK, TypeScript, us-east-1)**: DynamoDB single table, S3, SQS (prompt jobs, scrape jobs, each with a DLQ), Lambda workers, Step Functions state machine `PodLifecycle` (lock → capture holds → Bilt order → confirm; failure branches), EventBridge Scheduler (one schedule per pod deadline), Secrets Manager.
- **Netlify → AWS**: the Netlify Server uses a least-privilege IAM user (DynamoDB on the one table, `states:StartExecution`, `sqs:SendMessage`, `scheduler:CreateSchedule/DeleteSchedule`, `iam:PassRole` for the scheduler role only). Netlify reserves `AWS_*` env var names, so use `POD_AWS_ACCESS_KEY_ID`, `POD_AWS_SECRET_ACCESS_KEY`, `POD_AWS_REGION` and pass them to SDK clients explicitly.
- **Live updates**: each WebSocket subscribes to the member's pod_ids (and a prompt_id); the server polls DynamoDB every 2 s per subscribed pod and pushes **totals only**. Clients fall back to polling `GET /api/pods/mine` every 3 s if the socket drops.

## Repo layout
```
apps/web/                 React app (screens 1–5, prompt bar, deals)
netlify/server/index.ts   Netlify Server: /api/*, /ws
netlify/functions/        whop-webhook.mts (+ any scheduled function)
packages/core/            types, money (cents), fees, pod matcher, privacy-safe serializers
packages/adapters/        bilt/, whop/, string/, llm/, massive/, twilio/ — each: interface + mock + live
workers/                  Lambda handlers: prompt-worker, scrape-worker, lifecycle tasks
infra/                    CDK app
scripts/                  seed.ts (demo building + catalog), smoke.ts
docs/                     pod-plan.md, screens.png, BUILD_PLAN.md
PROGRESS.md               what's done, what's next, open questions (keep current)
```
npm workspaces; Node 20; Vitest for tests; zod for every external payload and every LLM output.

## Invariants (each has a test)
1. **Money is integer cents.** All fee and share math lives in `packages/core/money` and `fees`. Never floats.
2. **Privacy.** No API response or WebSocket message ever includes another member's items, name, unit, phone or share/member IDs. Pod payloads carry only: `pod_id, label/window, closes_at, total_cents, minimum_cents, needed_cents, status`. Write a test that walks every endpoint's serializer.
3. **Only the lifecycle workflow moves money** (capture, void, refund). Agents and UI routes never call payment code beyond creating a hold/checkout for the member's own share. One exception: "Add to this cart" voids the member's own hold to replace it with one bigger hold (`addToMine`).
4. **Webhooks are idempotent**: conditional put on `EVT#<whop_event_id>` before any state change. Verify the Whop signature on the **raw** body.
5. **Pod totals change only with conditional writes/transactions** so "$X to go" is right under concurrency.
6. **Agent output is validated** (zod) and lands in the cart with `state: "review"`; nothing is bought until the member taps. One exception, asked for by the user: a member with a saved card can send the AI shopper a request that Pod orders by itself (`auto`), up to `AUTO_LIMIT_CENTS`. The server does that, never an agent, and it only creates holds.
7. **Every integration has `*_MODE=mock|live`.** Build and demo the whole flow on mocks first, then switch one integration at a time.
8. **Secrets** only in env / Secrets Manager. Never in the client bundle, repo, logs or screenshots. Keep `.env.example` current.
9. **No real money without asking me.** Whop stays in sandbox until I say switch. Never place a real Bilt order outside staging.
10. **Don't guess third-party endpoints.** For Bilt and Massive, ask me for docs/credentials. For Whop and String, read their docs (or their MCP servers) before coding.

## Payments (Whop) — hold now, charge at lock
- Make a whole → create the member's share → hold their card on Whop with `pod_id` and `share_id` in metadata (Whop copies checkout metadata onto the payment and every webhook).
- Holds: a card payment created with `capture: false` holds funds; `POST /payments/{id}/capture` captures the **full** amount only; holds can be voided; holds expire at `capture_expires_at`. **First verify** whether Whop's hosted/embedded checkout can create a hold. If not, set `WHOP_HOLD_MODE=charge_refund`: charge at join, refund if the cart never fills, and change screen 4 copy to "Charged now, refunded automatically if the cart doesn't fill."
- Webhook (Function): verify with `unwrapWebhook` from `@whop/sdk/helpers` on the raw body using `WHOP_WEBHOOK_SECRET` (`ws_…`); dedupe; map events → share states. Find the exact authorization/hold event name in Whop's webhook list.
- Share states: `OPEN → HELD → CHARGED → (PARTLY_REFUNDED)`; `HELD → RELEASED` if the cart never fills; decline → `RETRY` (15 min) → `HELD` or `DROPPED`.
- Refunds: `POST /payments/{id}/refund` (full or partial). Lower price at re-quote or a missing item → partial refund. Bilt order fails twice → void/refund every share.
- Extras: saved card (setup intent) for one-tap next time; promo code when a building deal unlocks (unpaid members get the code; paid members get the same amount back as a partial refund); payment-failed alert.
- Pin `Api-Version-Date`. Sandbox API `https://sandbox-api.whop.com/api/v1`; production `https://api.whop.com/api/v1`. Sandbox and production share nothing.

## The pod_id glue
`pod_id` is created when a pod opens and is the key everywhere: Whop share metadata, our Orders item (`pod_id → bilt_session_id`), and the Bilt Checkout order reference if Checkout accepts one. Order only when the pod is **locked** (minimum reached or deadline) **and every remaining share is HELD**: shares in RETRY get 15 minutes, then drop and the minimum is re-checked; then capture every hold, then place ONE Bilt order; retry once; on second failure void/refund all.

## Pod matching (pure function in packages/core, heavily tested)
Candidates: open pods in the same building and store, closing ≥ 15 min from now, window acceptable to the member.
`score = 2·completes + min(t+b, m)/m − 0.1·hours_to_close + 0.5·window_match` (t = pod total, b = member cart, m = minimum). Ties → older pod. Return best + up to 2 alternatives, plus "Browse carts" and "Start a new cart" options. Re-run on every cart change until the share is held; then the share is pinned. Check out alone = a pod of one with the store's normal fees.

## Bilt
- **Member MCP**: OAuth (PKCE + state) sign-in, read lease/unit → HMAC-SHA256 of the normalized building address with `BUILDING_HASH_PEPPER` → `building_hash`. Tokens expire after 15 min; 60 calls/min per member; no polling. The callback must be the deployed Netlify URL (`/api/auth/bilt/callback`); `localhost:45454` only works on one laptop.
- **Checkout**: staging, guest-only, one pinned merchant (believed to be Gopuff). Server-side credentials, hosted session, poll status. The client secret never reaches the browser.
- **Neighborhood Concierge**: may not be reachable from the hackathon MCP (public info says it's a limited beta and lists no API). Implement `ConciergeClient` with live + unavailable modes; the prompt bar uses our Claude Planner when it's unavailable. Never let any Concierge call place an order.
- Ask me for: MCP URL, OAuth endpoints/client registration, Checkout API docs + staging credentials.

## String (and the String track)
- Base `https://request.usestring.ai/v1`, `Authorization: Bearer $STRING_API_KEY`. `POST /v1/fetch` with `{url, format: "markdown"}` and optional JSON schema for extraction; `/v1/search`; browser sessions via `POST /v1/sessions` + CDP connect (Playwright `connectOverCDP`), live-view links and recordings. A `403` with a reason means the destination needs approval — record it, don't retry around it.
- **The String track requires the stealth browser**: at least one visible feature must use a String Browser session (planned: the live "alone vs whole" price check on a store/Instacart page for the member's ZIP, shown with the live-view link in the demo), plus scheduled scrapes for catalog prices and Fashion deals.
- Respect site terms and robots.txt; per-domain rate limits; save raw pages to S3; every offer stores `source_url` and `fetched_at`.
- **Massive** (residential proxy, optional): fallback fetcher for location-specific public pages. Ask me for its proxy URL/credentials before using it.

## Data (DynamoDB table `pod-app`, PK/SK strings)
Member `USER#id / PROFILE` · Cart line `USER#id / CART#product_id` · Pod `BLDG#building_hash / POD#pod_id` (totals only) · Share `POD#pod_id / SHARE#user_id` · Order `ORDER#id / META` · Restock `USER#id / RESTOCK#weekday` · Ledger `USER#id / LEDGER#ts` · Webhook receipt `EVT#whop_event_id / EVT`. GSI1 on `status` + `closes_at` for deadline sweeps. Catalog and offers: DynamoDB is fine for the hackathon (a few hundred products, searched in memory); Aurora only if there's time.

## Demo data (must match docs/screens.png numbers)
Building **Riverside Lofts**, member Apt 12F. Open carts: "Tonight, 8 to 9 PM" closes 7:00 PM with $18.00 from neighbors; "Sunday restock" Sun 10 AM–12 PM with $64.20 and free delivery; one more open cart (3 total). Cart: Oat Milk 64 oz $5.49, Bananas 1 bunch $1.99, Large Eggs 12 ct $4.99, Coffee Beans 12 oz $9.99 → subtotal $22.46; alone fees: small-order $3.00 + delivery $4.99 → $30.45. Make a whole into Tonight: cart becomes $40.46; member pays $24.46 (subtotal + $2.00 share fee, constant `POD_SHARE_FEE_CENTS=200`) → saved $5.99; Bilt points estimate 24 (1 point per dollar). Savings: December $44.10 over 6 carts ($7.35/cart); small-order fees skipped $15.00, delivery fees skipped $24.95, store offer discounts $4.15; building "saved together $1,284 across 23 carts"; recent: Tonight $5.99 (pending), Weeknight cart Dec 10 $7.15, Sunday restock Dec 8 $6.99. Seeded neighbor data is labeled demo data. Show pending savings as pending until the cart locks.

## Commands (create these)
`npm run dev` (netlify dev: web + server + functions) · `npm test` · `npm run seed` · `npm run smoke` · `npm run cdk:deploy` · `npm run deploy` (netlify deploy --prod)

## How to work
- Plan before coding each phase; keep `PROGRESS.md` current (done / next / blocked / questions for me).
- After each phase: run tests, run the app, tell me exactly how to verify in ≤ 5 steps, commit with a clear message, then continue unless you need my input.
- When blocked on a credential or doc, write the question in PROGRESS.md, keep going on mocks, and tell me.
- Keep the UI faithful to `docs/screens.png`; add the missing pieces noted in the plan (prompt bar under search, review mark on agent-added items, declined-card state, pending savings, a Deals entry if time).
- Prefer small, boring, working code over clever code. Time is the constraint.
