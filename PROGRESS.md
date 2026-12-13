# Progress

## Done
- **Phase 0:** monorepo, web shell, Netlify Server with `/api/health`, all integrations on mocks.
- **Phase 1:** money, fees, matcher, serializers, 162-product seed catalog, demo building, memory and DynamoDB stores (same contract tests), AWS stack v1.

- **AWS deployed (Dec 12):** `PodStack` in us-east-1, seeded. The Netlify user's key is in `.env` only.
- **Phase 2 and 3 (on mocks):** Shop, Cart, Matches, Order, Savings, Orders and Account screens; the full shopping and make-a-whole API. The whole flow was run in headless Chrome.

- **Phase 4, holds (Whop sandbox, Dec 12):** card form, hold, decline, bank check (3DS), capture and void all checked against the real sandbox through the app. Turn on with `WHOP_MODE=live`; it refuses anything but `WHOP_ENV=sandbox`. The server asks Whop for the result, so this works before the webhook exists.

- **Live site (Dec 12):** https://pod-building-carts.netlify.app, public. A sandbox payment there was held, and Whop's signed webhook arrived and was handled once. Each production deploy costs 15 Netlify credits, so batch changes.

- **Phase 5, cart close (Dec 12):** the `PodLifecycle` workflow locks the cart, charges every hold, places one order and confirms. Run on real AWS with the Whop sandbox: a full cart charged and ordered, a cart under the minimum released, and a failed order refunded ($24.46 back on Whop's own record). The store order itself is simulated.
- **Phase 7, prompt bar (Dec 12):** "taco night for 4" goes through SQS to a Lambda, where Claude plans and matches it to the catalog in about 6 seconds. Items land in the cart for review. Limits: 40 prompts an hour per member, 300 a day in all.
- **Closing on its own (Dec 12):** with a sandbox hold placed on the live site, AWS fired the workflow about 40 seconds after the deadline; the card was charged and the order confirmed in 12 more.
- **Live totals:** `/ws` sends cart totals and the member's own prompt progress, nothing else. Screens fall back to polling.
- **Brands, live (Dec 12):** Buck Mason and Bellroy. Say what you want or paste a product link, see the items, pick a size or color, add it to your one cart. Replaced the store price comparison.
- **Prompt bar is four agents (Dec 12):** Planner, Grocer, Brand scout, Checker, shown working. One message can mix groceries and brand items.
- **New frontend (Dec 12):** the `pod-frontend` design now runs on the real API: sign-in, Shop, Cart, Make a whole, order, Orders, Savings and Brands. Every product has a photo. Screens use real paths (`/shop`, `/cart/whole`, `/orders/:pod_id`).
- **Shops tab and Brands redesign (Dec 12):** the tab bar has five tabs, with Shops between Home and Brands, as on the design canvas. Shops lists six sample local partners by category, each with a storefront, resident prices and a building drop time. Brands has a link button, category chips, live brands under "Shop live", and sample deals under "Least you need to spend". Buck Mason and Bellroy are cards marked Live. The link button opens "Add a link": paste a Buck Mason or Bellroy product link and Pod opens it in the live browser.

- **Brands tab matches design 6 (Dec 12):** deals first with brand images and hearts (saved on the device), then the live brands. The deals are samples, and one line under them says so. Logos come from Wikimedia Commons; the Sephora and Uniqlo banners are cropped from the design. They are those companies' trademarks, so get permission before using this beyond the hackathon.

- **The member's real Bilt building, with carts to join (Dec 12):** `npm run dev:demo` runs everything live on the laptop. A real Bilt building starts with no carts, so two neighbors in it can fill one together (tested end to end on mocks). The seed clears it between takes. `SAMPLE_NEIGHBORS=on` adds sample carts at sign-in for a one-person demo. Video script: `docs/DEMO_SCRIPT.md`.
- **Wallet search fixed (Dec 12):** the prompt bar's own example failed because Bellroy calls its wallet "Slim Sleeve". The ranking step now also sees the product page's name.

- **Every visitor to the live site is new (Dec 12):** signing in there creates a separate account with an empty cart, $0 saved and its own sample neighbors' carts. Before, everyone shared one sample account whose cart started with four items. Carts are dated from the moment of sign-in, so there is always one to join. Local mocks (`npm run dev`) keep the one resident from `docs/screens.png`.
- **Brands show items, not the browser (Dec 12):** opening a brand shows "Getting items…" and then items as they are read, about 5 s to the first. The first look is shared for six hours. String still does the reading, but nothing in the app shows its live view now, so show it to the String judges from String's own dashboard or the video's narration.
- **Brand storefronts (Dec 12):** Buck Mason and Bellroy open with their own banner, a search box, a two-column product grid and a sheet to pick a size or color. The six sample deals link to those companies' sites.
- **Agents checked (Dec 12):** six different requests run against real Claude and String, all handled correctly. A mixed grocery and brand request takes about 10 s.

- **Order tracking (Dec 13):** the order page shows each step as it happens: card held, $35 minimum, card charged, order placed, delivery window. It updates by itself. $35 is a minimum, not a cap: the cart stays open to neighbors until its deadline. Delivery is only the planned window, because the store order is simulated.

- **Cart windows in real time (Dec 13):** starting a cart opens it for `CART_WINDOW_MINUTES` from now (120 by default, 2 with `npm run dev:demo`). Neighbors can join until it closes, even past $35. Then AWS charges everyone and places one order, or releases the holds if it's under $35. Delivery is an hour-long window that starts within about an hour of closing. The order page counts down, and an in-app notification says when the cart reaches $35, is ordered, or doesn't go ahead. Checked on real AWS with the Whop sandbox and a 2-minute window: ordered about 30 seconds after closing, because AWS schedules are only exact to the minute.
- **Gymshark and Nomad (Dec 13):** added to Shop now. Both allow product pages in robots.txt, and their terms had no rule against automated reading (a wording search, not a legal review). Nomad's item names come from the page title, because its data doesn't say which phone a case fits. Gift cards are skipped. Brand visits and the prompt bar run on AWS, so new brands need `npm run cdk:deploy` before search works for them. Deployed to AWS Dec 13.
- **Brand bags (Dec 13):** brand items no longer appear in the grocery cart. Each brand has its own bag (`/brands/:id/bag`) with "Buy with Pod": hold, charge, simulated order, refund if it fails, through the same lifecycle as groceries. The order never reaches the brand, and the bag says so. Clothing under $110 isn't taxed (New York); other brand items are. The cart count, total and "Keep all" cover groceries only. The grocery cart and the Brands tab link to any bag with items in it. Pod can't pre-fill the brand's cart: the pages give SKUs, not the store IDs that needs.
- **Demo close (Dec 13):** with `CART_CLOSE_AFTER_MINIMUM_SECONDS=60` (set by `npm run dev:demo`, off everywhere else), a "Start a new cart" cart closes a minute after it reaches $35. The server starts that close, since AWS schedules can't be relied on to the second; the schedule set at opening is the backup. Carts planned for a picked time, and sample carts, keep their own closing time.
- **Browse carts (Dec 13), replaces "Schedule for later":** lists every open cart in the building with its date, time, total and what's left to $35. Members can also pick a day (today to 6 days ahead) and a start time (8 AM to 9 PM, every half hour); if nothing is open, the calendar shows straight away. That time becomes the cart's one-hour delivery window, and it closes an hour before. Picking a time a neighbor already has joins their cart. The 6-day limit is because card holds expire, and Whop's docs don't say after how long.
- **Real time or demo clock:** `DEMO_CLOCK=off` uses the real time, and `npm run seed` applies it to the shared database, so it changes the live site too. With `on`, every seed resets Pod to 5:00 PM on Dec 12, which is why it always said "Tonight, 8 to 9 PM".
- **New look (Dec 13, branch `new-screens`):** every screen follows the `Pool — building cart flow - App.pdf` design, with real photos. UI only: no API, payment or AWS change. Shop photos are from Wikimedia Commons, credited in `apps/web/public/shops-photos/CREDITS.txt`. Where the design shows something that isn't real yet, the app says so: Add to Bilt balance is a labeled preview, Add items and Leave cart explain why they can't, saved cards are coming soon, and sample shops and deals keep their labels. The Zara screens became the four brands Pod can really read. Left out: pushing a brand bag to the building, the yearly savings total, past months and Face ID. "Paid" says "Held" until the card is charged.
- **After paying (Dec 13):** Done goes to the order details, then Home. The payment page is replaced in the browser history, so Back never returns to it. Paid items leave the cart or brand bag, and the Add to Bilt balance preview empties them too.
- **Emails (Dec 13, PR #6 with fixes in PR #7):** a "Card hold placed" or "Payment received" email when a payment counts, then the order email. They go to the address typed at checkout, else the one given on Welcome home. The web server sends the payment email (`EMAIL_MODE=live` with Resend or SMTP settings in `.env`). AWS sends the order email over SMTP, with the account in the `pod/smtp-user` and `pod/smtp-pass` secrets. The public site's web server has no mail account, so it sends no payment email.
- **One address (Dec 13, branch `one-address`):** the address bar stays at `/` on every screen (`apps/web/src/lib/router.tsx`). Back, Forward and refresh still work, and full addresses, such as the one Bilt returns to, still open their screen. The order number for `npm run close` is under Help on the order.
- **Live (Dec 13, 3:45 AM):** PR #8 is in main and on the public site, and AWS is updated. A test order there was charged and confirmed, and the AWS log shows no email failure.
- **Sign out (Dec 13):** tap the address at the top of Home, then Sign out. It ends the session on the server and clears what the browser saved.
- **Add to Bilt balance opens Bilt's checkout (Dec 13):** with `BILT_CHECKOUT_MODE=live` (set by `npm run dev:demo`), the preview goes to Bilt's staging page. Once Bilt says the test payment went through, Pod shows "Added to your Bilt balance" and empties the cart or bag. It's still labeled a preview: no order is placed and nothing is added to rent. Run end to end on staging, including leaving without paying. Without the setting, the preview skips Bilt's page as before.
- **How Pod makes money (Dec 13):** Pod is free for neighbors. The plan is a monthly partnership fee from Bilt for each building, billed through Whop. Not built, and Bilt hasn't agreed to it. The $2 in a shared cart is the neighbor's part of the fees, as in the plan doc, so the app and emails now call it "Your part of the fees".
- **Removed:** pasting a brand product link. The API still accepts one, but no screen uses it.
- **Apple Pay and Google Pay:** wired to Whop's wallet sheet in `components/Pay.tsx`, never tested, because Whop's sandbox doesn't support either. To turn them on: Whop production (real money), register the site's domain with Whop, and host its Apple Pay file at `/.well-known/apple-developer-merchantid-domain-association`. Also check that a wallet payment can be held with `capture: false`; Whop's docs only say so for cards.

## Before a demo
0. Turn off Netlify's badge once: Project configuration > General > Powered by Netlify badge. On a phone it covers half of the bottom buttons.
1. `DATA_MODE=live npm run seed` resets the carts and restarts the demo clock at 5:00 PM. "Tonight" closes two hours later, for real: the workflow runs by itself.
2. `npm run smoke` checks the live site as a new visitor, and wakes the server (it sleeps after 5 idle minutes).
3. `npm run close -- <address of your order page>` closes your cart now instead of waiting. Add `--order-fails` to show everyone being refunded.

- **Sign in with Bilt (Dec 12):** `BILT_MODE=live` runs OAuth with PKCE against Bilt's hackathon client, reads the lease with `list_my_leases` (falling back to `get_all_units`), and hashes the building with `BUILDING_HASH_PEPPER`. Pod keeps no Bilt tokens; a signed, HttpOnly `pod_session` cookie (5 days) names the member. Checked with a real Bilt account: lease "Interfaces 1 Test Property", unit 100-A.

- **Pay with Bilt (Dec 12, on this branch):** at checkout a member picks **Pay by card** (Whop, held until the cart locks) or **Pay with Bilt** (their own share only, on Bilt's page, charged when they join). The share counts once Bilt's API says it's paid. Pod refunds it through Bilt if the cart doesn't fill, the order fails, or the payment lands late. Tested on mocks and against a stand-in written from Bilt's public reference, and paid end to end on Bilt staging with their test card ($24.46, cart closed and confirmed). **Refunds are not tested there, because Bilt has not enabled them for us**. Locally, `POST /api/dev/close/<pod_id>` closes a cart now (in-memory data, localhost only).

- **Order confirmation email (Dec 12):** when a building order is confirmed, each member gets an email with only their own items, what they paid, what they saved, the delivery window, drop-off and bag number, how they paid, and an order reference. Resend over HTTP with `EMAIL_MODE=live`; mock logs to the terminal. Brand orders get one too, which says the order is a demo and nothing ships (Dec 13). The address is the one typed when paying, else the one Bilt shares at sign-in, else `EMAIL_TO_OVERRIDE` for the sample resident. A failed email never undoes an order.

- **Pod's own property IDs (Dec 12):** Bilt's lease can come without a property ID (the real one did). Pod keeps a list of properties per building name and matches each sign-in by Bilt's property ID, ZIP or city, or the name alone, so neighbors land in one building whichever details Bilt sends. Only hashes are stored.

- **Passcode for returning members (Dec 12):** after Bilt sign-in a member sets a 6-digit Pod passcode (stored as an scrypt hash). While the 5-day Bilt session lasts, opening Pod asks only for the passcode; the server enforces it (`locked` on every API call until `POST /api/auth/unlock`, per browser session, 12 h max). Five wrong tries sign out and clear it; Bilt sign-in sets a new one. Signing out, locking out or signing in again ends every older cookie. Any screen that gets `signed_out` goes to sign-in, and `locked` goes to the passcode screen.

- **Sales tax, per neighbor (Dec 12):** each member pays tax only on their own taxable items, plus tax on their fee in the same proportion. Groceries are exempt; household goods, soda, bottled water, sports drinks and candy are taxed (`packages/core/src/tax.ts`). The rate comes from the building's ZIP (all NYC ZIPs are 8.875%), from the Bilt lease when Bilt sends one, else `POD_DEFAULT_ZIP`. Tax is in the card hold, in the member's Bilt payment as its own "Sales tax" line (so Bilt's total equals Pod's), on the cart, the order page and the email. The sample resident's all-grocery cart is unchanged. An approximation for the demo, not tax advice.

## Known gaps
- **Limits from Bilt, listed in the README:** no holds, refunds not enabled for our client, line items reject extra fields (so no bag or neighbor on an item), no way to add a charge to rent, and sign-in returns to localhost only. "Pay with your rent" is a future idea, not built.
- **Demo-only screens, labeled in the app:** in mock mode the passcode isn't checked, the building deals under Brands are samples, and the partner shops under Shops are samples. Partner picks stay on the device: Bilt Checkout takes one store, so they can't join the building cart yet. With `BILT_MODE=mock`, local mocks have one sample resident and the live site makes a new one per sign-in.
- **Live Bilt sign-in is local-only:** Bilt's hackathon client returns only to `http://localhost:45454/callback`, so it runs under `npm run dev`, not on Netlify. Bilt refuses the live site's address (checked Dec 12: "Invalid parameter: redirect_uri"), so ask Bilt to allow `https://pod-building-carts.netlify.app/api/auth/bilt/callback` on the `hackathon-connector` client.
- **Grocery prices are demo prices.** Brand prices are real, read from the brand's page when the member asked.
- **Pod can't send orders to the brands.** Their bags check out in Pod in test mode, with a simulated order, and are never part of a building cart's card hold.
- Two holds can't be placed for one share, but if a request to Whop fails twice with no answer, a stray hold could exist. The webhook should void any hold with no matching share.
- If Bilt gives only a building's name and Pod knows two properties with that name, sign-in stops and asks the member to check their lease address. The first time a name is seen, Pod has to trust it.
- The billing address and ZIP are placeholders until the Bilt lease address is available.

## Next
- Demo polish and the video. Scheduled catalog scrapes and a Deals tab only if there's time.

## Blocked on keys or docs
- **Pay with Bilt needs refunds turned on by Bilt.** Checked on staging Dec 12: our client gets `403 PARTNER_OPERATION_NOT_ENABLED` from the refund endpoint. Keep it off for members until Bilt enables it, because Pod couldn't return a payment.
- **Showing Bilt's staging page in a demo:** it asks for a staging password first (ask a teammate, it isn't in the repo). Unlock it once in that browser beforehand, because unlocking partway through a payment drops the link's one-time code. Then: Continue as guest, Debit or credit card, test card from Bilt's docs, Add card, Pay now.
- **Pay with Bilt on the live site** also needs those keys in the AWS workflow, which does the refunds. Until then the live site only offers cards.
- A teammate owns the demo building, lease checks and adding users to it.

## Decisions

- **Bilt Checkout collects a member's own payment; it no longer pays for the whole building cart (Dec 12).** One building-wide payment would have charged one neighbor for everyone and shown them everyone's groceries. Bilt charges the member's own payment method now: it has no "add to my monthly balance" option, and its hold-now, charge-later feature isn't out yet. So the single store order per cart is simulated, and Whop stays the default because it can hold a card.
- **Brand items are a separate pipeline (confirmed Dec 12):** Make a whole and Check out alone hold the card for groceries only. Brand items share the cart screen but are bought on the brand's own site, and never count toward a building cart, its minimum or a hold.
- **Brands (checked Dec 12):** Buck Mason and Bellroy allow product pages in robots.txt and have no rule against automated access. Zara, Sephora, adidas and H&M answer 403; American Eagle's robots.txt disallows everything; Allbirds, Everlane, Glossier, Fenty, Rare Beauty and Brooklinen forbid it in their terms. We don't work around any of these.
- **Node 24+, not 20:** Netlify Server requires it.
- **Holds:** embedded Whop form plus `capture: false`, not hosted checkout. See `docs/ARCHITECTURE.md`.
- **Pods lock at their deadline, not the moment they reach the minimum.** Screen 4 says "Charged at 7:00 PM", and Sunday restock is open at $64.20, past the $35 minimum.
- **Free-delivery carts charge a $1.00 share fee** instead of $2.00. That is what makes the design's $6.99 for Sunday restock add up.
- **Claude sees the whole catalog at once** instead of calling a `search_catalog` tool, as the plan had it. With 165 products that is one call, faster, and under half a cent.
- **Gopuff isn't scraped.** It answers every automated request with a 403, even robots.txt, so we'd need its approval or a feed through Bilt. Names, sizes and prices stay demo data.
- **Product photos** are brand product shots from the Amazon Reviews 2023 research dataset (McAuley Lab), chosen per product in `scripts/photos.json`; two come from TheMealDB. `npm run photos` downloads them. Fine for a hackathon demo, but the images belong to their brands and need licensing, or a Gopuff/Bilt feed, before a real launch.
- **Demo clock:** the app runs as if it's 5:00 PM on Dec 12, so "Tonight" still works overnight. `DEMO_CLOCK=off` uses real time.

## Design numbers
- The design's figures are examples (confirmed Dec 12). Savings start at $38.11 and reach $44.10 after joining Tonight.
- "Up to $6.99" replaces the design's "$7.99" for new and scheduled carts, because a shared cart always charges at least a $1.00 share fee.
