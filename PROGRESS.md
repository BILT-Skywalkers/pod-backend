# Progress

## Done
- **Phase 0:** monorepo, web shell, Netlify Server with `/api/health`, all integrations on mocks.
- **Phase 1:** money, fees, matcher, serializers, 162-product seed catalog, demo building, memory and DynamoDB stores (same contract tests), AWS stack v1.

- **AWS deployed (Dec 12):** `PodStack` in us-east-1, seeded. The Netlify user's key is in `.env` only.
- **Phase 2 and 3 (on mocks):** Shop, Cart, Matches, Order, Savings, Orders and Account screens; the full shopping and make-a-whole API. The whole flow was run in headless Chrome.

- **Phase 4, holds (Whop sandbox, Dec 12):** card form, hold, decline, bank check (3DS), capture and void all checked against the real sandbox through the app. Turn on with `WHOP_MODE=live`; it refuses anything but `WHOP_ENV=sandbox`. The server asks Whop for the result, so this works before the webhook exists.

- **Live site (Dec 12):** https://pod-building-carts.netlify.app, public. A sandbox payment there was held, and Whop's signed webhook arrived and was handled once. Each production deploy costs 15 Netlify credits, so batch changes.

- **Phase 5, cart close (Dec 12):** the `PodLifecycle` workflow locks the cart, charges every hold, places one order and confirms. Run on real AWS with the Whop sandbox: a full cart charged and ordered, a cart under the minimum released, and a failed order refunded ($24.46 back on Whop's own record). Orders go to the mock Bilt Checkout unless `BILT_CHECKOUT_MODE=live`.
- **Phase 7, prompt bar (Dec 12):** "taco night for 4" goes through SQS to a Lambda, where Claude plans and matches it to the catalog in about 6 seconds. Items land in the cart for review. Limits: 40 prompts an hour per member, 300 a day in all.
- **Closing on its own (Dec 12):** with a sandbox hold placed on the live site, AWS fired the workflow about 40 seconds after the deadline; the card was charged and the order confirmed in 12 more.
- **Live totals:** `/ws` sends cart totals and the member's own prompt progress, nothing else. Screens fall back to polling.
- **Phase 8, live price check (Dec 12):** on the matches screen, a String browser opens a real NYC grocer on Mercato for the building's ZIP and looks up the cart while the member watches (about 25 seconds). It shows the store's prices, delivery fee, source, time and a recording. Limits: 12 an hour per member, 40 a day in all.
- **New frontend (Dec 12):** the `pod-frontend` design now runs on the real API: sign-in, Shop, Cart, Make a whole, order, Orders, Savings and Brands. Every product has a photo. Screens use real paths (`/shop`, `/cart/whole`, `/orders/:pod_id`).

## Before a demo
0. Turn off Netlify's badge once: Project configuration > General > Powered by Netlify badge. On a phone it covers half of the bottom buttons.
1. `DATA_MODE=live npm run seed` resets the carts and restarts the demo clock at 5:00 PM. "Tonight" closes two hours later, for real: the workflow runs by itself.
2. `npm run smoke` checks the live site without changing anything, and wakes the server (it sleeps after 5 idle minutes).
3. `npm run close -- pod_42` closes Tonight now instead of waiting. Add `--order-fails` to show everyone being refunded.

- **Sign in with Bilt (Dec 12):** `BILT_MODE=live` runs OAuth with PKCE against Bilt's hackathon client, reads the lease with `list_my_leases` (falling back to `get_all_units`), and hashes the building with `BUILDING_HASH_PEPPER`. Pod keeps no Bilt tokens; a signed, HttpOnly `pod_session` cookie (5 days) names the member. Checked with a real Bilt account: lease "Interfaces 1 Test Property", unit 100-A.

- **Bilt Checkout (Dec 12):** `BILT_CHECKOUT_MODE=live` sends each locked building cart to Bilt Checkout staging as one session (all members' lines added up, `orderId` = pod_id, Idempotency-Key per attempt). The order screen shows "Pay the building order with Bilt", which opens Bilt's hosted page with a fresh launch code; the lifecycle polls until COMPLETED/CAPTURED, then confirms. Paid end to end on staging with the test card. Locally, `POST /api/dev/close/<pod_id>` closes a cart now (in-memory data, localhost only).

- **Order confirmation email (Dec 12):** when a building order is confirmed, each member gets an email with only their own items, what they paid, what they saved, the delivery window, drop-off and bag number, plus the Bilt order reference. Resend over HTTP with `EMAIL_MODE=live`; mock logs to the terminal. The address comes from Bilt sign-in when Bilt shares it, else `EMAIL_TO_OVERRIDE` for the sample resident. A failed email never undoes an order.

- **Passcode for returning members (Dec 12):** after Bilt sign-in a member sets a 6-digit Pod passcode (stored as an scrypt hash). While the 5-day Bilt session lasts, opening Pod asks only for the passcode; the server enforces it (`locked` on every API call until `POST /api/auth/unlock`, per browser session, 12 h max). Five wrong tries sign out and clear it; Bilt sign-in sets a new one. Any screen that gets `signed_out` goes to sign-in, and `locked` goes to the passcode screen.

## Known gaps
- **Demo-only screens, labeled in the app:** in mock mode the passcode isn't checked, and Brands shows sample deals with no backend. With `BILT_MODE=mock` (the default, and the deployed site) everyone is still the sample resident.
- **Live Bilt sign-in is local-only:** Bilt's hackathon client returns only to `http://localhost:45454/callback`, so it runs under `npm run dev`, not on Netlify. A member signed in with Bilt lands in their real building, which starts with no open carts (the seeded carts belong to Riverside Lofts).
- **Pod's prices are demo prices**, so the price check shows both columns but makes no savings claim from them. It looks at one store, and says "No close match" when that store doesn't carry something.
- Two holds can't be placed for one share, but if a request to Whop fails twice with no answer, a stray hold could exist. The webhook should void any hold with no matching share.
- The billing address and ZIP are placeholders until the Bilt lease address is available.

## Next
- Demo polish and the video. Scheduled catalog scrapes and a Deals tab only if there's time.

## Blocked on keys or docs
- A teammate owns the demo building, lease checks and adding users to it.

## Decisions
- **Node 24+, not 20:** Netlify Server requires it.
- **Holds:** embedded Whop form plus `capture: false`, not hosted checkout. See `docs/ARCHITECTURE.md`.
- **Pods lock at their deadline, not the moment they reach the minimum.** Screen 4 says "Charged at 7:00 PM", and Sunday restock is open at $64.20, past the $35 minimum.
- **Free-delivery carts charge a $1.00 share fee** instead of $2.00. That is what makes the design's $6.99 for Sunday restock add up.
- **Claude sees the whole catalog at once** instead of calling a `search_catalog` tool, as the plan had it. With 165 products that is one call, faster, and under half a cent.
- **Which store to check:** Gopuff, Trader Joe's and FreshDirect refuse automated visits, and Wegmans' terms forbid them. Mercato's robots.txt allows its shop pages, and its terms have no rule against automated access, though they do limit reuse of its content. So Pod reads a few pages only when a member asks, shows them only to that member with a link to the source, and stops if the store shows a CAPTCHA.
- **Gopuff isn't scraped.** It answers every automated request with a 403, even robots.txt, so we'd need its approval or a feed through Bilt. Names, sizes and prices stay demo data.
- **Product photos** are brand product shots from the Amazon Reviews 2023 research dataset (McAuley Lab), chosen per product in `scripts/photos.json`; two come from TheMealDB. `npm run photos` downloads them. Fine for a hackathon demo, but the images belong to their brands and need licensing, or a Gopuff/Bilt feed, before a real launch.
- **Demo clock:** the app runs as if it's 5:00 PM on Dec 12, so "Tonight" still works overnight. `DEMO_CLOCK=off` uses real time.

## Design numbers
- The design's figures are examples (confirmed Dec 12). Savings start at $38.11 and reach $44.10 after joining Tonight.
- "Up to $6.99" replaces the design's "$7.99" for new and scheduled carts, because a shared cart always charges at least a $1.00 share fee.
