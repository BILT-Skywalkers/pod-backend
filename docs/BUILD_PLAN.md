# Pod build plan — phases and acceptance checks

Work in order. Mocks first, so the whole flow runs end to end early; then switch integrations to live one at a time. Target times are Saturday Dec 12 local (ET). The **manual path** (shop → cart → Make a whole → hold on Whop → live cart bar) must work by ~8:30 PM.

## Phase 0 — Scaffold (by 3:45 PM)
- npm workspaces, TypeScript, Vitest, ESLint/Prettier (light), zod.
- `apps/web` (Vite + React + Tailwind), `netlify/server/index.ts` with `GET /api/health`, `netlify.toml` (build, publish, functions dir, `/api/*` to the server).
- `packages/core`, `packages/adapters` (interfaces + mocks), `.env.example` with every variable in "Environment" below, all `*_MODE=mock`.
- **Done when:** `npm run dev` serves the web app and `/api/health`; `npm test` runs.

## Phase 1 — Core domain, data, seed (by 4:45 PM)
- `packages/core/money` + `fees` (cents), types, privacy-safe serializers, **pod matcher** (pure) with tests for: completes bonus, closest to minimum, time penalty, window match, ties, scheduled windows, check-out-alone.
- CDK stack v1: DynamoDB `pod-app` (+GSI1), S3 bucket, the Netlify IAM user (least privilege). Repository layer over DynamoDB.
- Seed catalog (~150 grocery products with sizes/prices/images placeholders; mark as seed) and the demo building/carts from CLAUDE.md.
- **Done when:** unit tests pass, including the design's numbers ($30.45 alone; $24.46 in Tonight; $5.99 saved; $40.46 new cart total); `npm run seed` fills DynamoDB.

## Phase 2 — Screens 1 and 2: Shop and Cart (by 6:00 PM)
- Shop: address header, search, **prompt bar under search** (wired in Phase 7), "3 carts open in your building", "Saved in Dec", categories, Buy it again, View cart bar.
- Cart: lines with steppers, subtotal, small-order fee, delivery fee, total, "Skip $7.99 in fees" banner, **Make a whole** and **Check out alone, $30.45**.
- API: `GET /api/home`, `GET /api/search`, `GET /api/categories/:slug`, `GET/POST/PATCH/DELETE /api/cart…`.
- **Done when:** the screens match docs/screens.png with the seeded cart.

## Phase 3 — Screen 3: Carts that fit you (by 7:00 PM)
- `GET /api/cart/matches` (shape in docs/pod-plan.md "Frontend integration"), best match card, other options (open cart, Schedule for later, Start a new cart).
- `POST /api/cart/make-whole {pod_id}`, `POST /api/cart/checkout-alone`, `POST /api/cart/schedule {window}`.
- **Privacy test** over every serializer and WebSocket message.
- **Done when:** the seeded member sees BEST MATCH Tonight 8–9 PM, $18.00 from neighbors + $22.46 from you, You pay $24.46, $5.99 saved.

## Phase 4 — Whop hold, webhook, live bar, screen 4 (by 8:30 PM)
- Whop adapter (live = sandbox): per-share checkout/hold with metadata `{pod_id, share_id}`; decide `WHOP_HOLD_MODE` (`hold` vs `charge_refund`) after checking whether checkout can hold.
- `netlify/functions/whop-webhook.mts`: raw body → `unwrapWebhook` → idempotency → share state; payment failed → RETRY + alert.
- WebSocket `/ws` on Netlify Server: subscribe to own pods, push totals every 2 s; fallback polling.
- Screen 4 "Your order is in": cart total, delivery window, drop-off, card hold, "Charged at 7:00 PM when the cart locks", saved, Bilt points; declined-card state.
- **Done when:** a sandbox payment flips the share to HELD and a second browser's cart bar moves within ~3 s.

## Phase 5 — Lifecycle: lock, capture, order, refunds (by 10:30 PM)
- Step Functions `PodLifecycle`: triggered on minimum reached (server, after HELD) or by EventBridge Scheduler at `closes_at`; RETRY grace 15 min; re-check minimum; capture holds; re-quote rules; Bilt Checkout order (mock adapter first); retry once; failure → void/refund all; bag numbers in join order; packing list to S3; notify.
- Cart never fills by deadline → offer move to next cart / release holds.
- **Done when:** with mocks, a filled pod goes OPEN → LOCKED → CHARGED → ORDERED → CONFIRMED; the failure drill releases/refunds everyone.

## Phase 6 — Bilt live (in parallel as soon as I give you Bilt docs/credentials)
- OAuth (PKCE + state) via the deployed callback; Member MCP lease read → building hash; Checkout staging session with the pod's lines, lobby address, pod_id reference; status polling; store `pod_id → session_id`.
- Concierge client: probe whether it's reachable; if not, mark unavailable.
- **Done when:** a phone signs in and lands in Riverside Lofts (or its real building), and a test pod order shows confirmed in Checkout staging.

## Phase 7 — Prompt bar (by 12:30 AM)
- `POST /api/prompt` → SQS → `prompt-worker` Lambda: Concierge if available, else Claude Planner (`claude-sonnet-5-5`, tool `search_catalog`), then mapping with `claude-haiku-5-5`; zod-validated; lines land in the cart with `state:"review"`; stages streamed over `/ws` (planning → finding items → checking deals → added).
- Cart shows a "review" mark on agent-added items.
- **Done when:** "we're out of eggs and milk, need bread" adds 3 reviewable lines in < 10 s.

## Phase 8 — String (by 2:00 AM)
- `scrape-worker` Lambda via SQS + EventBridge Scheduler: catalog price refresh (Fetch + JSON schema), Fashion deals (optional Deals tab).
- **String Browser feature for the track:** live "alone vs whole" price check for the member's cart on a store/Instacart page for the building ZIP, opened in a String browser session; show the live-view link and the fetched alone total on screen 3.
- Massive proxy as optional fallback fetcher (only once I give credentials).
- **Done when:** screen 3 shows a live alone price with source + fetched time; a String session recording exists.

## Phase 9 — Screen 5: Savings (by 2:45 AM)
- Ledger entries per cart; month total, weekly bars, fees skipped breakdown, building total (aggregate, labeled demo where seeded), recent carts, pending vs saved.
- **Done when:** numbers reconcile with the ledger and match the design for the seeded month.

## Phase 10 — Ship (by 4:30 AM)
- `npm run cdk:deploy`, Netlify production deploy (Server + Functions), env vars set in Netlify and Secrets Manager.
- Failure drills: declined card, cart misses minimum, Bilt order fails → refunds.
- I switch Whop to live keys and the live webhook; one real small hold + release.
- `npm run smoke` against production; warm the Netlify Server before recording (it sleeps after 5 idle minutes).
- **Done when:** three phones run the whole flow on the deployed URL.

## Environment (`.env.example`)
```
# modes: mock | live
BILT_MODE=mock
WHOP_MODE=mock
STRING_MODE=mock
LLM_MODE=mock
MASSIVE_MODE=mock
TWILIO_MODE=mock

ANTHROPIC_API_KEY=
MODEL_PLANNER=claude-sonnet-5-5
MODEL_FAST=claude-haiku-5-5

WHOP_API_KEY=
WHOP_WEBHOOK_SECRET=
WHOP_ENV=sandbox
WHOP_API_VERSION_DATE=
WHOP_COMPANY_ID=
WHOP_HOLD_MODE=hold          # or charge_refund
POD_SHARE_FEE_CENTS=200

BILT_MCP_URL=
BILT_OAUTH_AUTHORIZE_URL=
BILT_OAUTH_TOKEN_URL=
BILT_CLIENT_ID=
BILT_CLIENT_SECRET=
BILT_REDIRECT_URI=https://<site>.netlify.app/api/auth/bilt/callback
BILT_CHECKOUT_BASE_URL=
BILT_CHECKOUT_CLIENT_ID=
BILT_CHECKOUT_CLIENT_SECRET=

STRING_API_KEY=
MASSIVE_PROXY_URL=

POD_AWS_ACCESS_KEY_ID=
POD_AWS_SECRET_ACCESS_KEY=
POD_AWS_REGION=us-east-1
DDB_TABLE=pod-app
POD_STATE_MACHINE_ARN=
PROMPT_QUEUE_URL=
SCRAPE_QUEUE_URL=
SCHEDULER_ROLE_ARN=
S3_BUCKET=

SESSION_SECRET=
BUILDING_HASH_PEPPER=

TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM=
```
