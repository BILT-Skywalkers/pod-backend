# Pod: end-to-end product and backend plan

Dec 12, 2026 · @Riddhi Raina

## Summary

Pod is a grocery app for Bilt buildings. Members add items by browsing or by typing what they need, and Pod drops each cart into the best open building order (a Pod) so small orders clear the delivery minimum.

- **Two ways to add items.** Browse categories and search, or type into the prompt bar ("we're out of eggs and milk") and agents fill the cart.
- **Automatic Pod matching.** An algorithm picks the best open Pod and says how much it still needs, such as "$11 to go". The member never has to coordinate with anyone.
- **Private carts.** A member sees only their own items. Pods show a total, what's still needed and a deadline, never who joined or what they bought.
- **One simple payment rule.** Members always pay their share on Whop. Pod places one Bilt Checkout order per Pod. Bilt handles sign-in, the building and the order.
- **Groceries first, deals for the rest.** Groceries are delivered through Pods. Fashion, Beauty, Electronics and Home show deals String scrapes, with a link out to the store.

**The stack, in the order data flows:** Bilt (sign-in and the order) → Netlify (web app and thin API) → AWS (all backend services and the agents) → String (scraping) → Whop (every member payment).

**Assumptions to confirm today:**

- Bilt Checkout's one pinned merchant is Gopuff, the service behind Bilt Home Delivery ([Bilt, Oct 2025](https://newsroom.biltrewards.com/homedeliverygp)).
- A Pod's minimum is a dollar amount, like $35. If the store uses an item count instead, the matcher swaps dollars for items with no other change.
- Bilt Points appear as "earned" on receipts but aren't redeemed in the demo, so every share has exactly one payer: Whop.

## Problem and solution

Small grocery orders should come to the door, but delivery is priced for big baskets, so people with one or two items walk to the store instead.

**The problem:**

- **Fees beat the food.** A $15 to $35 minimum plus small-order and delivery fees means a $6 order can carry $7.99 in fees.
- **The restock repeats every week.** Eggs, milk and bread run out on a rhythm, and everyone reorders alone.
- **Neighbors order separately.** Ten people in one building place ten small orders to one lobby.
- **Sharing a cart today is awkward.** You'd have to know your neighbors, show them what you bought, and trust them to pay.

**The solution:**

| Problem | What Pod does |
| --- | --- |
| Fees beat the food | Your cart joins a building Pod that clears the minimum, so fees are shared |
| Weekly restock | Type it once in the prompt bar or set a weekly restock; agents fill the cart |
| Separate orders | The Pod Matcher puts everyone's carts into one order per delivery window |
| Awkward sharing | Carts stay private, everyone pays their own share on Whop, and the store packs one numbered bag per person |

## Screens: shop, then make a whole

The app has five screens: Shop, Cart, Carts that fit you, Your order is in, and Savings. In the app a Pod is called a "building cart", and the one button is "Make a whole".

&#91;image: Pod's five screens: Shop, Cart, Carts that fit you, Your order is in, Savings\]

| Screen | What it shows | Call | Comes from |
| --- | --- | --- | --- |
| 1 · Shop | Your address, search, "3 carts open in your building", "Saved in Dec $44.10", categories, Buy it again, View cart | `GET /api/home` | The lease, open Pods in the building (count only), the savings ledger, the catalog, past orders |
| 2 · Cart | Items from Gopuff, subtotal, small-order and delivery fees, "Skip $7.99 in fees", Make a whole, Check out alone | `GET /api/cart`; `POST /api/cart/checkout-alone` | Catalog prices and the store's fee rules |
| 3 · Carts that fit you | Best match with neighbors' total, "You pay $24.46" and "$5.99 saved", then Sunday restock, Schedule for later, Start a new cart | `GET /api/cart/matches`; `POST /api/cart/make-whole` with `{pod_id}` | The Pod Matcher |
| 4 · Your order is in | New cart total, delivery window, drop-off, card hold, when it's charged, amount saved, Bilt points | The make-whole response, then live updates on `/me/pods` | The Pod, the Whop hold, the lease's drop-off |
| 5 · Savings | Month total, weekly bars, fees skipped, building total, recent carts | `GET /api/savings` | Your ledger; the building total is an aggregate |

The design's numbers add up: $22.46 + $3.00 + $4.99 = $30.45 alone; $18.00 + $22.46 = $40.46 in the cart; $30.45 − $24.46 = $5.99 saved.

**Still to add to the design:**

- **The prompt bar** under the search bar on Shop, and a "review" mark on Cart for items the Concierge added.
- **A Deals entry** (a tab or a row on Shop) for Fashion and the other categories, if they stay in scope.
- **A declined-card state** on Your order is in: "Your card was declined. Try again within 15 minutes to keep your spot."
- **Pending vs saved** on Savings: tonight's $5.99 isn't charged until 7 PM, so show it as pending until the cart locks.
- **A copy change if holds aren't possible.** Screen 4 promises a hold and a charge at lock. If Whop's checkout can't hold a card, it must say "Charged now, refunded automatically if the cart doesn't fill."

## User flow

&#91;embedded content: User flow · browse or prompt, one cart, one Pod\]

Both ways in end in the same private cart. Agent-added items wait for a review tap, the Pod Matcher picks where the cart ships, and nothing is bought until the member pays their share on Whop.

**Step by step:**

1. **Sign in with Bilt** once; Pod reads the lease and knows the building.
2. **Add items** by tapping Add, or by typing in the prompt bar and reviewing what the agents found.
3. **Pod matches the cart** to the best open Pod and shows "$11 to go", or starts a new Pod.
4. **Pay your share on Whop.** The webhook marks it PAID and the Pod bar moves.
5. **The Pod locks** at its minimum or deadline. Pod places one Bilt Checkout order.
6. **Gopuff delivers** one bag per member, and each gets their bag number by text.
7. **If the Pod falls short,** members move to the next Pod, split the fee, or get a full Whop refund.

## Pod matching

Every time a cart changes, the Pod Matcher scores the open Pods in the member's building and assigns the best one. It is plain code on AWS, not an agent, so the same cart always gets the same answer.

**Step by step:**

1. **Collect candidates.** Open Pods in the same building, for the same store, closing at least 15 minutes from now, with a delivery window the member accepts.
2. **Score each one.** Prefer a Pod your cart pushes over its minimum, then the one it brings closest, then the one that delivers soonest.
3. **Assign the best and show it.** "Matched to Tonight by 9 · with your items $24 of $35 · $11 to go", plus up to two alternatives the member can switch to with one tap.
4. **No good fit? Start a new Pod.** The member picks a window; the new Pod appears to neighbors as a progress bar only.
5. **Re-match until payment.** Adding or removing items re-runs the matcher. Once the member pays, their share is pinned to that Pod.
6. **Pod misses its minimum at the deadline.** Each member gets three choices: move to the next matching Pod and keep their payment, split the small-order fee, or take a full refund on Whop.

**Score** (weights are a starting point to tune):

```latex
\text{score} = 2 \cdot \text{completes} + \frac{\min(t + b,\ m)}{m} - 0.1 \cdot h + 0.5 \cdot \text{window match}
```

Here t is the Pod's current total, b is the member's cart, m is the minimum, h is hours until the Pod closes, "completes" is 1 when t + b reaches m, and "window match" is 1 when the window is the member's first choice. Ties go to the older Pod.

**Privacy, enforced in code:**

- The matcher runs on the server. The API returns only the matched Pod's ID, window, total, amount needed and deadline. Its response has no field for other members.
- A member's "Your Pods" list shows only Pods they joined.
- Shares are stored per member and never returned across members.

**Two members joining at once.** Pod totals update with a conditional write, so "$11 to go" stays correct when two neighbors add items in the same second.

**Three ways to finish a cart:**

| Button | What happens | Who uses it |
| --- | --- | --- |
| **Make a whole** (the one button) | Matches the best Pod, pins the cart, and holds the share on a saved card in one tap, or opens Whop's page the first time. Locking and ordering then happen on their own. | Most members, most of the time |
| **Check out alone** | Skips pooling: a Pod of one with the store's normal minimum and fees, paid on Whop and ordered right away. | Someone who needs it now and accepts the fees |
| **Schedule for later** | The member picks a future window, such as Monday 8am. The matcher looks for Pods with that window or opens a scheduled one, and EventBridge Scheduler locks it at the cutoff. | Weekly restocks and planned orders |

Scheduled Pods are scored like any other; a far-off window just costs more on the time term, so the member sees today's options first.

## Architecture

&#91;embedded content: Architecture · Netlify, three AWS layers, outside services\]

Members only reach Netlify, which forwards to API Gateway with a signed token. AWS holds the Pod Matcher, the checkout workflow, the agents and the data; outside services are called only from AWS.

**Integration order, matching the stack:**

1. **Bilt first.** Sign-in through the Member MCP sets the building; Bilt Checkout places each Pod's order with Gopuff.
2. **AWS next.** API Gateway and Lambda serve home, search and cart; the Pod Matcher assigns carts; Step Functions locks Pods, orders and refunds; AgentCore runs the prompt-bar agents.
3. **String third.** Scrape workers fill the catalog prices and category deals.
4. **Whop last.** Every member share, saved cards, refunds, promo codes and cashback, with webhooks into API Gateway.

## Agents

Four agents serve the prompt bar and the deals feed; everything that touches a Pod or money is plain code. Agents put items in the cart in a "review" state, and nothing is bought until the member taps Pay.

**The prompt bar uses Bilt's Neighborhood Concierge.** Bilt's resident platform already includes an AI Concierge for home and neighborhood tasks ([Bilt, Nov 10, 2026](https://newsroom.biltrewards.com/RPM-neighborhoodOS)). Pod sends the member's words to it through the Member MCP, then the Catalog agent maps its answer to real products. Confirm today that the Concierge is reachable from the hackathon MCP; if it isn't, our own Planner agent takes its place. The call needs a live Bilt token, so use Bilt's refresh token if it issues one, or ask the member to reconnect.

**What's public about the Concierge.** Bilt launched the Neighborhood Concierge on February 26, 2026 as a beta. It can arrange grocery delivery and act for the member, not just suggest ([Bilt launch letter](https://newsroom.biltrewards.com/biltneighborhoodconcierge)). Bilt's FAQ says it is still in beta for a select group of members, lists "restock your pantry" among its tasks, and mentions no API, MCP or third-party access ([Bilt FAQ](https://support.biltrewards.com/hc/en-us/articles/43838381261965-Bilt-Neighborhood-Concierge-Frequently-Asked-Questions)).

**Questions to research about the Concierge:**

*Access*

- [ ] Is it exposed through the Member MCP as a tool, through another API, or only inside the Bilt app?
- [ ] Do our demo accounts have beta access, and if access is per member, how do we get it?
- [ ] Which sign-in scopes does it need, and do hackathon tokens carry them?
- [ ] Does the Member MCP's limit of 60 calls a minute apply, and how long does a typical answer take?

*What it returns*

- [ ] For "out of eggs and milk, need bread", does it return free text, a list of items, or product IDs with prices and stock?
- [ ] Are its products the same catalog as Bilt Checkout's merchant?
- [ ] Can we pass context: building, delivery window, budget, past orders?
- [ ] Does it handle quantities, sizes and brand preferences?
- [ ] What does a failure look like, so Pod knows when to switch to our Planner?

*Actions and control*

- [ ] Asked to restock, does it place a Home Delivery order itself? Can we call it in a suggest-only mode so nothing is ordered outside Pod?
- [ ] Does it ask for confirmation before it acts or spends points?
- [ ] Can it hand back a list we then route through Make a whole?

*Memory and data*

- [ ] Does it remember a member's usual items and restock rhythm, and can Pod read that?
- [ ] What member data does it read, and what does it share with partners?
- [ ] Do prompts sent from Pod show up in the member's Concierge history?

*Rules and support*

- [ ] May a third-party app show its answers, and must we label them as coming from Bilt?
- [ ] Is there a staging Concierge for testing, and who at Bilt can answer questions during the hackathon?

**How to find out fast:** ask Bilt's engineers at the venue first; list the Member MCP's tools with a `tools/list` call; send the same prompt in the Bilt app from a beta account and compare; then read the FAQ and launch letter above.

| Agent | Job | Tools | Never allowed to |
| --- | --- | --- | --- |
| Planner (backup for the Concierge) | Turns "we're out of eggs and milk, need bread for Monday" into a list: items, quantities, and anything due by the member's usual rhythm, marked "suggested" | Order history, restock settings, agent memory | Add an unmarked item, or pay |
| Catalog | Matches each item to a real product: ID, size, price, in stock | Product search on the catalog | Return a product ID that isn't in the catalog |
| Deals | Attaches offers to items in the cart: multi-buys, cheaper sizes, coupons | Offers database, String live check on the top three | Show an offer without its source, price, expiry and fetch time |
| Recommender | Fills "Deals near you" and the deals inside each category | Offer embeddings, member taste, neighborhood claim counts | Show social proof from fewer than five people, or name anyone |

The Planner runs Catalog first, then Deals, as an ADK sequential workflow. The Recommender runs on its own schedule.

**Plain code, no model:**

- **Pod Matcher**: picks the Pod (section above).
- **Checkout workflow**: Step Functions locks a Pod, re-quotes, places the Bilt Checkout order, and runs refunds.
- **Rewards rules**: promo codes, cashback and streaks on Whop, with fixed amounts.
- **Scrapers**: scheduled Lambda workers that call String.
- **Notifier**: texts for nudges, failed payments and bag numbers.

**Where they run.** The ADK app is deployed to Amazon Bedrock AgentCore Runtime, which supports Google ADK and any model ([AWS docs](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/what-is-bedrock-agentcore.html)). Tools are Lambda functions exposed through AgentCore Gateway, and the model is Gemini 3.8 Flash on Vertex.

## Payments

One rule: members always pay on Whop, and Pod pays Bilt once per Pod. A member never chooses between the two.

**Hold now, charge at lock.** This is what the design promises on "Your order is in". Make a whole puts a hold on the member's card through Whop; the checkout workflow captures every hold when the cart locks, and voids them if the cart never fills. Whop supports this: a card payment created with `capture: false` holds the funds until it's captured or voided, and a capture takes the full amount only ([Whop docs](https://docs.whop.com/api-reference/payments/capture-payment.md)). Two checks before you build on it:

- Confirm Whop's checkout page can create a hold, not only the payments API. If it can't, the first payment uses the page and later ones hold the saved card, or the copy changes to "Charged now, refunded automatically if the cart doesn't fill".
- Holds expire at `capture_expires_at`. A scheduled cart that locks after that time charges the saved card at lock instead.

| Who pays | For what | Through |
| --- | --- | --- |
| Member → Pod | Their share: their items plus their part of the fees ($2.00 in the design) | A Whop card hold at join, charged when the cart locks |
| Pod → store | One order for the whole Pod, after every share is PAID | Bilt Checkout (staging with a test payment in the demo) |
| Bilt → member | Bilt Points shown as earned on the receipt | Bilt; no redemption in the demo |
| Pod → member | Released holds, partial refunds, promo discounts, cashback | Whop |

**What Whop does for Pod:**

| Feature | How Pod uses it | Whop pieces |
| --- | --- | --- |
| **Core:** pay your own share | One checkout configuration per share with metadata `{pod_id, share_id}`; the member pays on Whop's page and returns to Pod | Checkout configurations, checkout page |
| **Core:** webhook marks PAID | Check the signature, drop repeat event IDs, set the share to HELD, move the bar; the capture at lock sets it to CHARGED | `payment.succeeded` |
| **Core:** refunds | Pod cancelled: full refund on every share. Item missing or price dropped at re-quote: partial refund of the difference | Refund a payment (full or partial), `refund.created` |
| **Extra:** saved card | Save once with a setup intent; next week's reorder is one tap | Setup intents, payment methods |
| **Extra:** promo code on unlock | When a Pod unlocks a building deal, unpaid members get the code at checkout and paid members get the same discount back as a partial refund | Promo codes, partial refunds |
| **Extra:** payment failed alert | The share moves to RETRY, its spot is held 15 minutes, and a fresh checkout link goes out by text and in the app | `payment.failed` |
| **Extra:** cashback and streaks | Four weekly restocks in a row, or a Pod that fills, earns a small credit for next time | Balances and transfers ([Whop API](https://docs.whop.com/api-reference/beta/overview.md)) |

**Share states:** OPEN → HELD (card authorized) → CHARGED at lock → PARTLY REFUNDED if an item is missing. A cart that never fills goes HELD → RELEASED. A decline goes to RETRY, then HELD, or DROPPED after 15 minutes.

**Re-quote rule.** A lower price means partial refunds. A higher price can't be added to a finished payment, so Pod covers differences under $1 and asks the member to approve a small top-up for anything more.

**What's real in the demo.** Whop takes real money. Bilt Checkout runs in staging with a test payment, so the collected money doesn't reach the store yet. Say so in the video, and name multi-payer checkout as the feature you'd ask Bilt for.

## The pod\_id glue

&#91;embedded content: The pod\_id glue · Whop shares, one Bilt order, refunds\]

One `pod_id` is the key in every system. Whop never sees the Bilt order, Bilt never sees the shares, and only the Pod server connects them.

**Rules:**

1. **Create `pod_id` when a Pod opens.** It never changes, even if the Pod's window or minimum does.
2. **Stamp it on every Whop share** as checkout metadata with `share_id`. Whop copies metadata onto the payment and every webhook about it.
3. **Store it with the Bilt order.** If Bilt Checkout accepts a reference field, put `pod_id` there too; either way, the Orders table maps `pod_id` to the Checkout session.
4. **Order only when the Pod is locked and every remaining share is held; capture all holds, then order.** A Pod locks at its minimum or deadline. Shares still in RETRY get 15 minutes, then drop out, and the minimum is checked again.
5. **If the Bilt order fails, retry once, then refund every share in full.** If an item is missing from the confirmed order, refund that member's item only.
6. **Every webhook is handled once.** Drop repeat Whop event IDs before changing anything.

## Connect Bilt and place the order

&#91;embedded content: Pod payment sequence · connect, pay, order, fix-ups\]

Sign-in, payment and ordering are three separate handshakes. Pod sends the combined cart to Bilt Checkout only when every share in the Pod is held and captured.

**Catches to fix before the demo:**

- **`localhost:45454/callback` only works on the laptop running the Pod server.** A neighbor on their own phone can't finish sign-in. Ask Bilt to register your deployed callback, `https://<your-site>.netlify.app/api/auth/bilt/callback`; if they can't, sign all demo accounts in from the laptop.
- **Use PKCE and a `state` value** on the Bilt login, and keep tokens on the server. They expire after 15 minutes, so read the lease right after the swap and store only the building hash.
- **Bilt Checkout is staging and guest-only.** The neighbors' real Whop money doesn't reach the store; the test payment stands in. Say so in the video, and name multi-payer checkout as the Bilt ask.
- **One person fills the guest checkout screen**, the Pod starter or the demo operator, with delivery to the building lobby taken from the lease.
- **Show "Order placed" only after Bilt confirms.** Poll the Checkout session status on the server; the Checkout client secret never reaches the browser.

## Categories and deals

Groceries are the only category Pod delivers. Every other category tab shows deals that String scrapes, with a Get deal button that opens the store's own site.

| Category tab | What members see | What String scrapes | Tap does |
| --- | --- | --- | --- |
| Groceries (core) | The catalog, Pods, and "alone vs Pod" price checks | The store's product pages for the building's ZIP; Instacart and Uber Eats for the alone price; local store circulars | Add to cart, then a Pod |
| Fashion | Sale items, percent off, "5+ near you used it" | Zara, H&M and Uniqlo sale pages | Get deal |
| Beauty | Sales and coupon codes | Sephora and Ulta sale pages, deal sites | Get deal |
| Electronics | Price drops | Best Buy deals pages, Slickdeals | Get deal |
| Home | Household deals | Target and Walmart weekly deals | Get deal |

**The scrape pipeline:**

1. EventBridge Scheduler puts one message per vendor and ZIP on an SQS queue: grocery prices every 6 hours, other categories daily, deal sites every 2 hours.
2. A Lambda worker calls String: Fetch with a JSON schema for simple pages, a Browser session for pages that need an address or JavaScript ([String API](https://docs.usestring.ai/api-reference/overview)).
3. The raw page goes to S3, so every offer traces back to what was scraped.
4. A normalizer checks the offer against the schema; a short Gemini extraction runs only when String's schema step fails.
5. Good offers are upserted with `fetched_at` and `expires_at`, and the Recommender re-ranks.
6. A `403` from String marks the vendor blocked until someone approves it.

**Offer record:** `offer_id, category, vendor, title, url, price_cents, was_price_cents, discount_pct, code, zip, expires_at, fetched_at, source_url, embedding`.

**Don't scrape** pages behind someone else's login, personal data or review text, and never automate checkout on a site whose terms forbid it. Check each site's terms and robots.txt first; fashion and big-box sites have the strongest bot defenses.

**"Deals near you" stays honest:** count distinct members in the building or ZIP over 7 days, show it only at five or more ("5+"), never name anyone, count only members who opted in, and label seeded demo numbers as demo data.

## Databases

DynamoDB holds everything a member does, Aurora PostgreSQL holds the catalog and offers, and S3 holds raw scrapes.

| Store | Holds | Why this one |
| --- | --- | --- |
| DynamoDB, one table `app` | Members, carts, Pods, shares, orders, restocks, ledger, webhook receipts | Fast key lookups, conditional writes for Pod totals, streams that turn writes into events |
| Aurora PostgreSQL Serverless v2 | Product catalog with text search, offers, embeddings (pgvector), deal claims | Search-as-you-type, filters by ZIP and expiry, similar items, "5+ near you" counts |
| S3 | Raw scraped pages, screenshots, String recordings, packing lists | Cheap and replayable |
| AgentCore Memory | Each member's usual items and restock rhythm | Managed memory for the Planner |

**DynamoDB items:**

| Item | PK | SK | Private to |
| --- | --- | --- | --- |
| Member | `USER#<id>` | `PROFILE` | The member |
| Cart line | `USER#<id>` | `CART#<product_id>` | The member |
| Pod | `BLDG#<building_hash>` | `POD#<pod_id>` | Shared totals only: total, minimum, window, deadline, status |
| Share | `POD#<pod_id>` | `SHARE#<user_id>` | The member; read only with their own ID |
| Order | `ORDER#<id>` | `META` | Server only |
| Restock | `USER#<id>` | `RESTOCK#<weekday>` | The member |
| Ledger entry | `USER#<id>` | `LEDGER#<timestamp>` | The member |
| Webhook receipt | `EVT#<whop_event_id>` | `EVT` | Server only |

**Aurora tables:** `products` (a `tsvector` and trigram index for search, plus an embedding), `offers` (embedding with an HNSW index, B-tree on `zip, expires_at`), `claims`.

**Where the catalog comes from.** First choice is the Bilt Checkout merchant's catalog. If Checkout doesn't expose one, use String once to scrape 150 to 300 grocery products from the store's site into `products`, and refresh prices every 6 hours.

**Hackathon shortcut:** if Aurora eats more than an hour, keep products and offers in DynamoDB and search a few hundred items in memory inside the Lambda.

## Frontend integration

The front end calls `/api/*` on Netlify and subscribes to two realtime channels. Netlify forwards each call to AWS API Gateway with a signed session token, so the browser never holds an AWS, Bilt, Whop or String key.

| Call | Screen | Returns |
| --- | --- | --- |
| `GET /api/home` | Home | Category tabs, bestseller tiles, your Pods, Deals near you |
| `GET /api/search?q=&category=` | Search bar | Products as you type |
| `GET /api/categories/<slug>` | Category tab | Products for Groceries, deals for the rest |
| `POST /api/cart/items` with `{product_id, qty}` | Add button | The cart, with its Pod match |
| `PATCH` or `DELETE /api/cart/items/<id>` | Cart steppers | The cart, re-matched |
| `POST /api/prompt` with `{text}` | Prompt bar | `202` and `{prompt_id}` |
| Channel `/prompts/<prompt_id>` | Prompt progress | `{stage, message}`: planning, finding items, checking deals, added |
| `GET /api/cart` | Cart | Items, Pod match, alternatives, price |
| `POST /api/cart/pod` with `{pod_id}` | "Switch Pod" | The cart on the new Pod |
| `POST /api/cart/pay` | Pay button | `{share_id, checkout_url}` for Whop, or `{paid: true}` on a saved card |
| Channel `/me/pods` | Your Pods, cart | Live totals for your Pods only |
| `GET /api/orders/<id>` | Tracking | Status timeline and bag number |
| `GET /api/deals?category=` and `POST /api/deals/<id>/claim` | Deals | Offers; records a Get deal tap |
| `POST /api/restock` | Weekly restock | The subscription |

**The three finish buttons:** `POST /api/cart/make-whole` (match, pin and hold in one call), `POST /api/cart/checkout-alone`, and `POST /api/cart/schedule` with `{window}`. Each returns `{share_id, pod_id, checkout_url?}`; `checkout_url` is empty when a saved card paid.

**Sample `GET /api/cart/matches`**, the data behind "Carts that fit you" (numbers from the design):

```json
{
  "cart_subtotal_cents": 2246,
  "alone": { "small_order_fee_cents": 300, "delivery_fee_cents": 499, "total_cents": 3045 },
  "best_match": {
    "pod_id": "pod_42",
    "label": "Tonight, 8 to 9 PM",
    "building": "Riverside Lofts",
    "closes_at": "2026-12-12T19:00:00-05:00",
    "from_neighbors_cents": 1800,
    "you_add_cents": 2246,
    "cart_total_after_cents": 4046,
    "you_pay_cents": 2446,
    "saved_cents": 599
  },
  "other_options": [
    { "type": "open_cart", "pod_id": "pod_43", "label": "Sunday restock", "window": "Sun 10 AM to 12 PM", "cart_total_cents": 6420, "free_delivery": true, "saved_cents": 699 },
    { "type": "schedule", "label": "Schedule for later", "choices": ["Tomorrow morning", "Sat", "Sun"], "saved_up_to_cents": 799 },
    { "type": "new_cart", "label": "Start a new cart", "saved_up_to_cents": 799 }
  ],
  "payment": { "method": "card_hold", "card": { "brand": "visa", "last4": "4417" }, "charged_at": "cart_lock" },
  "bilt_points_estimate": 24
}
```

The Pod match carries totals only. No response anywhere includes another member's items or identity.

**Errors** use one shape: `{"error": {"code": "price_changed", "message": "...", "retryable": true}}`.

## Deploying on Netlify

Netlify hosts the web app and a thin layer of functions; everything slow or stateful lives on AWS. Netlify's synchronous functions stop at 60 seconds, so they only sign people in and forward calls.

1. **Lay out one repo.** `/web` for the React app, `/netlify/functions` for the thin API, `/infra` for the AWS CDK stack, `/agents` for the ADK project.
2. **Add `netlify.toml`.** Set the build command, the publish folder and the functions folder, and redirect `/api/*` to the proxy function.
3. **Set environment variables in Netlify**, scoped to functions only: Bilt client ID and secret, the session signing key, the AWS API Gateway URL, and the public AppSync Events endpoint.
4. **Write three functions.** `bilt-callback` finishes sign-in and sets a session cookie. `api-proxy` signs a short-lived token and forwards to API Gateway. `health` returns build info for the demo.
5. **Point Whop's webhook at AWS, not Netlify.** API Gateway receives it, so Netlify never needs AWS keys.
6. **Turn on deploy previews.** Every branch gets its own URL; `main` is production.
7. **Smoke-test after each deploy:** sign in, `GET /api/me`, send a prompt, and watch the prompt channel tick through to `ready`.

**On AWS, deploy with one CDK stack:** API Gateway with a Lambda authorizer that checks Netlify's token, Lambda handlers, Step Functions, EventBridge bus and Scheduler, SQS, DynamoDB, Aurora, S3, AppSync Events, Secrets Manager, and the AgentCore Runtime and Gateway resources.

## Advantages, drawbacks and what could break

Pod is easy to understand on first use: it shops like any grocery app, and the matching and payments happen out of sight. The biggest risk is the product catalog, which everything else depends on.

**Advantages**

- **Familiar on first use.** A standard shopping screen means no learning curve; the prompt bar is a bonus, not a requirement.
- **No coordination.** The Pod Matcher does the grouping, so a member never has to find neighbors or wait on a group chat.
- **Private by design.** Totals only, enforced in the API, which is the reason neighbors will trust a shared order.
- **One payment path.** Every member payment is a Whop payment, which keeps the app simple and gives the Whop track a full showcase.
- **Rides Bilt Home Delivery.** Bilt already sells groceries through Gopuff; Pod adds pooling, prompting and deals on top.
- **A reason to open it daily.** Category deals bring members back between grocery orders.

**Drawbacks and catches**

- **The catalog is the foundation.** The Shop screen needs real products, prices and photos. If Bilt Checkout doesn't expose a catalog, scrape a starter set once and say so.
- **Staging checkout.** Whop takes real money, but the Bilt order uses a test payment, so the money doesn't reach the store yet.
- **Quiet buildings.** With few members, Pods may not fill. Always show the "order alone" price so nobody is stuck.
- **Wrong items from the prompt bar.** Agent-added items arrive in a review state and need a tap before payment.
- **Matching can feel opaque.** Always show which window you were matched to and let the member switch.
- **Scraping limits.** Bot walls, site terms and String approvals can block a vendor; keep the last good offers and show their age.
- **Scope.** Four deal categories is a lot for one night. Groceries plus Fashion is enough for the demo.

**What could break, and the fix**

| What breaks | What you'd see | Fix |
| --- | --- | --- |
| No catalog from Bilt Checkout | Empty home grid | Seed 150 to 300 products with String before anything else |
| Two members join one Pod at once | Wrong "$ to go" | Conditional writes on the Pod total |
| Pod misses its minimum | Members stuck waiting | Move to the next Pod, split the fee, or refund on Whop |
| Price changes at re-quote | Total jumps | Partial refund if lower; under $1 Pod covers it; more needs approval |
| Whop webhook arrives twice | Share counted twice | Idempotency key per Whop event |
| Card declined | Share stuck in PENDING | `payment.failed` alert with a fresh link, spot held 15 minutes |
| Bilt callback on localhost | Phones can't sign in | Register the Netlify callback with Bilt, or sign in demo accounts on the laptop |
| String blocked on a vendor | Empty deals tab | Fall back to the last good offers, marked with their age |

## Build it step by step, layer by layer

Work top to bottom: each layer lists its steps and a "done when" check. Layer 0 is four questions for Bilt's engineers, because four layers depend on the answers.

**Layer 0 · Questions for Bilt (first 30 minutes)**

- [ ] Is Checkout's pinned merchant Gopuff, and does Checkout return a product catalog?
- [ ] Can a Checkout order carry a reference such as `pod_id`?
- [ ] Is the Neighborhood Concierge reachable through the Member MCP, and what does it return for "out of eggs and milk"?
- [ ] Can we register our Netlify callback instead of `localhost:45454`, and do we get a refresh token?

**Layer 1 · Bilt**

- [ ] Sign-in with PKCE and a `state` value; the Netlify callback swaps the code for tokens.
- [ ] Read the lease through the Member MCP, hash the building address with a server-side secret, save the member.
- [ ] Concierge client: `ask_concierge(text)` returns an item list, with an 8-second timeout and the Planner as backup.
- [ ] Checkout client on the server: create a session with the Pod's lines, the lobby address and the `pod_id`; poll its status; save the session ID in Orders.
- [ ] Done when: a phone signs in and lands in its building, and a test Pod order shows confirmed in staging.

**Layer 2 · Data**

- [ ] DynamoDB table `app` with the items in the Databases section, streams on.
- [ ] Products table in Aurora (or DynamoDB on the shortcut), seeded with 150 to 300 grocery products and a search index.
- [ ] S3 bucket for raw pages and packing lists.
- [ ] Done when: a search for "eggs" returns products instantly.

**Layer 3 · AWS API**

- [ ] One CDK stack: API Gateway, a Lambda authorizer that checks Netlify's signed token, Secrets Manager entries for Bilt, Whop, String and Google.
- [ ] One Lambda per endpoint in the Frontend integration section, including the Whop webhook.
- [ ] AppSync Events channels `/me/pods` and `/prompts/<id>`.
- [ ] Done when: every endpoint answers with sample data through the Netlify proxy.

**Layer 4 · Pod Matcher and scheduling**

- [ ] `match(cart, member)`: collect candidates, score them, return the best plus two alternatives.
- [ ] Run it on every cart change; save the `pod_id` on the cart; update Pod totals with a conditional write.
- [ ] Make a whole: match, pin and hold the card in one call.
- [ ] Check out alone: a Pod of one with the store's minimum and fees.
- [ ] Schedule for later: find or open a Pod for the chosen window; EventBridge Scheduler locks it at the cutoff.
- [ ] Done when: two test members land in the same Pod and both see the same correct "$ to go".

**Layer 5 · Whop**

- [ ] Sandbox account, API key, a plan for shares, and a webhook pointed at API Gateway.
- [ ] One checkout configuration per share with metadata `pod_id` and `share_id`, redirecting back to Pod.
- [ ] Webhook handler: verify the signature on the raw body with the SDK helper, drop repeat event IDs, then `payment.succeeded` → PAID, `payment.failed` → RETRY and a text, `refund.created` → ledger.
- [ ] Refunds: full on cancel or order failure, partial on a missing item or a price drop; promo on unlock as a code for unpaid members and a partial refund for paid ones.
- [ ] Saved card with a setup intent; confirm in the sandbox that it can be charged without the member present.
- [ ] Switch to live keys and the live webhook before recording.
- [ ] Done when: a real share goes PAID on the Pod bar within seconds, and a refund shows up as `refund.created`.
- [ ] Holds: authorize at Make a whole, capture at lock, void if the cart never fills; find the authorization event in Whop's webhook list.

**Layer 6 · Checkout workflow (Step Functions)**

- [ ] One run per Pod: OPEN → LOCKED → ORDERING → CONFIRMED → DELIVERED, with failure branches.
- [ ] Lock on minimum reached (from the table stream) or deadline (Scheduler); give RETRY shares 15 minutes, then re-check the minimum.
- [ ] Re-quote, apply the partial-refund and top-up rules, capture every hold, place the Bilt Checkout order, retry once, then refund all.
- [ ] Assign bag numbers in join order, write the packing list to S3, send texts.
- [ ] Done when: a filled test Pod reaches "Order placed" with no manual step except the staging payment screen.

**Layer 7 · Prompt bar and agents**

- [ ] `POST /api/prompt` puts a job on SQS; a worker calls the Bilt Concierge with the member's live token.
- [ ] The Catalog agent maps each item to a product ID and flags anything it can't match.
- [ ] Lines land in the cart in review state; each stage streams to `/prompts/<id>`.
- [ ] Backup: the ADK Planner on AgentCore answers when the Concierge can't.
- [ ] Deals agent attaches offers; Recommender fills "Deals near you" on a schedule.
- [ ] Done when: "out of eggs and milk, need bread" gives three lines to review in under 10 seconds.

**Layer 8 · String**

- [ ] Test the API key on each target site and note any `403`.
- [ ] Seed the catalog with Fetch and a JSON schema; refresh prices every 6 hours.
- [ ] "Alone" price checks on Instacart for the savings line.
- [ ] Fashion deals daily from Zara and Uniqlo sale pages through a Browser session.
- [ ] Done when: the Fashion tab shows at least 10 real offers, each with its source and fetch time.

**Layer 9 · Netlify front end**

- [ ] Screens: home (search, prompt bar, tabs, Your Pod strip, bestsellers), category, search results, Cart, Carts that fit you, Your order is in, Savings, Whop return page, tracking, deals.
- [ ] Functions: `bilt-callback`, `api-proxy`, `health`; environment variables; `netlify.toml` redirects.
- [ ] AppSync Events client for live Pod bars and prompt progress.
- [ ] Done when: three phones run the whole flow from the deployed URL.

**Layer 10 · Texts**

- [ ] Twilio trial with the three demo phones verified.
- [ ] Texts for nudges, failed payments, order placed and bag numbers.

**Layer 11 · Test and demo**

- [ ] Seed one building with two open Pods; label seeded data as demo data.
- [ ] Drills: declined card, Pod misses its minimum, Bilt order fails and everyone is refunded.
- [ ] Two full dry runs, then record the video and post to Devpost.

## Build plan to 8am Sunday

The manual path (browse, add, matched to a Pod, pay on Whop, PAID) must work by 8pm Saturday. The prompt bar, checkout and deals come after. Owners: Bilt, Payments, App, Agents.

**14:30 to 16:30, foundations**

- [ ] Catalog: get it from Bilt Checkout, or seed 150 to 300 grocery products with String (Agents)
- [ ] CDK stack: API Gateway, Lambda, DynamoDB, Step Functions, EventBridge, AppSync Events, S3, Secrets Manager (Payments)
- [ ] Netlify site, sign-in callback and API proxy; fix the localhost callback with Bilt (App, Bilt)
- [ ] Whop sandbox: checkout configuration with metadata, webhook into API Gateway (Payments)

**16:30 to 20:00, manual path**

- [ ] Shop screen with categories, search and Add buttons, plus the cart (App)
- [ ] Pod Matcher with "$ to go", alternatives and switch (Bilt)
- [ ] Pay share on Whop, webhook marks PAID, live Pod bar (Payments, App)

**20:00 to 23:00, prompt bar**

- [ ] Planner and Catalog agents on AgentCore, items land in review state (Agents)
- [ ] Prompt bar with live progress lines (App)

**23:00 to 02:00, lock, order and the Whop extras**

- [ ] Lock at minimum or deadline; Bilt Checkout order; "Order placed" (Bilt)
- [ ] Full and partial refunds, payment failed alert, saved card, promo on unlock (Payments)

**02:00 to 04:00, deals and failure paths**

- [ ] Groceries price check plus the Fashion tab from String; seeded "5+ near you" labeled as demo data (Agents, App)
- [ ] Pod misses minimum, price changed, Bilt token refresh (everyone)

**04:00 to 07:30, video and submit**

- [ ] Two full dry runs on three phones (everyone)
- [ ] Record the 3-minute video: browse and add, prompt bar, matched Pod, pay on Whop, order placed, Fashion deals (App)
- [ ] Devpost with the diagrams; submit by 7:30 (App)

**If you fall behind, cut in this order:** Beauty, Electronics and Home tabs; AgentCore Memory; saved card; Aurora (use DynamoDB). Never cut manual add, the Pod Matcher, Whop pay and webhook, or the Bilt Checkout order.

**Related:** [Pool: multi-agent architecture and pipeline](https://claude.ai/artifact/8hBaiTZsSXny1aLsB52wiw) covers the original shared-cart design.

## Sources

- [Bilt newsroom: Home Delivery powered by Gopuff](https://newsroom.biltrewards.com/homedeliverygp)
- [Bilt Home Delivery terms](https://www.bilt.com/terms/home-delivery)
- [AWS: What is Amazon Bedrock AgentCore](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/what-is-bedrock-agentcore.html)
- [Whop API overview](https://docs.whop.com/api-reference/beta/overview.md)
- [String API reference](https://docs.usestring.ai/api-reference/overview)
- [Encore: Netlify function limits (checked Nov 24, 2026)](https://encore.dev/articles/vercel-vs-netlify)
