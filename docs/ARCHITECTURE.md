# Architecture

```
Phone ── HTTPS, WebSocket ──> Netlify: React app + Netlify Server (/api/*, /ws) + Whop webhook function
                                 │
                                 ├──> AWS: DynamoDB (all state), SQS + Lambda (prompts, scrapes),
                                 │         Step Functions (lock, capture, order, refund), Scheduler, S3
                                 │
                                 └──> Whop: card holds
AWS workers ──> Claude, String, Whop (capture, void, refund), Bilt Checkout (refund), Twilio
```

The browser talks only to Netlify and to Whop's card form. It never holds a service key.

## Database: one DynamoDB table, `pod-app`

| Record | PK | SK |
| --- | --- | --- |
| Member | `USER#id` | `PROFILE` |
| Cart line | `USER#id` | `CART#product_id` |
| Building cart (pod) | `BLDG#building_hash` | `POD#pod_id` |
| Member's share | `POD#pod_id` | `SHARE#user_id` |
| Store order | `ORDER#pod_id` | `META` |
| Prompt, brand visit | `USER#id` | `PROMPT#id`, `VISIT#id` |
| Savings entry | `USER#id` | `LEDGER#time` |
| Properties sharing a name | `PROPERTY#hash(name)` | `LIST` |
| Buildings from Bilt sign-ins | `SAMPLES` | `BLDG#building_hash` |
| Webhook receipt | `EVT#event_id` | `EVT` |
| Building savings total | `BLDG#building_hash` | `STATS#month` |
| Product | `CATALOG` | `PRODUCT#id` |
| Demo clock | `META` | `CLOCK` |

`GSI1` (`gsi_status`, `gsi_closes`) finds pods that are due to lock.

**Counts and totals**

- A pod's `total_cents` counts only shares whose card hold is confirmed. One transaction marks the share HELD and adds its subtotal, so simultaneous joins can't lose or double-count money.
- "3 carts open" is the number of open pods in the member's building.
- "Saved in Dec" is the sum of the member's own ledger entries. The building total is a stored aggregate.
- Everything is integer cents.

**pgvector:** not used. The catalog is about 160 products, so keyword search in memory is instant, and Claude maps free text to products. pgvector would need Aurora PostgreSQL. It becomes worth it with thousands of products or for "similar deals".

## One order, end to end

1. Sign in with Bilt. The building is hashed, and that hash decides which pods a member can see. On the live site each sign-in instead creates a sample resident with their own building and carts. A random cookie identifies them; only its hash is stored.
2. Items go into a private cart, by tapping Add or through the prompt bar. Agent-added items wait for review.
3. The matcher scores open pods in plain code. No AI is involved.
4. Make a whole creates the share. Whop's form collects the card, and the server calls `POST /payments` with `capture: false`, which places a hold.
5. Whop sends `payment.authorized`. The webhook verifies the signature, drops repeats, marks the share HELD and moves the total.
6. At the deadline the workflow locks the pod, captures every hold and places one Bilt order.
7. If the pod never fills, holds are voided. If the order fails twice, everyone is refunded.

## Brands and the prompt bar's agents

**Brands.** The server saves a visit and queues it. `ScrapeWorker` asks Claude Haiku to choose from the product pages the brand lists: up to three for a search, or six for a first look at the brand, which other members then share for six hours. It opens them in a String browser, and reads name, price, photo, sizes and stock from the page's own structured data. Each product is saved as soon as it is read, so the member sees items appear one by one. The browser itself is never shown. Copies of what was read go to S3 under `pages/`. Adding to the cart uses the saved visit, never a price sent by the browser.

**Prompt bar.** `PromptWorker` runs four agents. The Planner (Claude Sonnet) splits the message. The Grocer (Haiku, our catalog) and the Brand scout (String browser) work at the same time. The Checker validates the result and puts it in the cart for review. None of them can pay or order.

**One cart.** Brand items are cart lines whose ID contains `~`. They carry their source page and time. They never count toward a building cart or a card hold, because Pod can't place orders with those brands.

**Limits.** Two visits at a time, 30 an hour per member, 120 a day in all. A 401 or 403 stops the visit.

## Why holds use Whop's payment form

Whop's hosted checkout has no `capture` option (checked in the API spec, Dec 12). The embedded payment form returns a confirmation token, and `POST /payments` accepts that token with `capture: false`. Holds last up to 5 days.

## Connecting a Bilt member

Sign-in needs to produce a `Member` (`packages/core/src/types.ts`): name, unit, building name, building hash and drop-off. The building hash must be identical for everyone in a building, or they won't see the same carts.
