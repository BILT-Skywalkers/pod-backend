# Architecture

```
Phone ── HTTPS, WebSocket ──> Netlify: React app + Netlify Server (/api/*, /ws) + Whop webhook function
                                 │
                                 ├──> AWS: DynamoDB (all state), SQS + Lambda (prompts, scrapes),
                                 │         Step Functions (lock, capture, order, refund), Scheduler, S3
                                 │
                                 └──> Whop: card holds
AWS workers ──> Claude, String, Bilt Checkout, Whop (capture, void, refund), Twilio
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
| Prompt, latest price check | `USER#id` | `PROMPT#id`, `PRICECHECK` |
| Savings entry | `USER#id` | `LEDGER#time` |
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

1. Sign in with Bilt. The building address is hashed, and that hash decides which pods a member can see.
2. Items go into a private cart, by tapping Add or through the prompt bar. Agent-added items wait for review.
3. The matcher scores open pods in plain code. No AI is involved.
4. Make a whole creates the share. Whop's form collects the card, and the server calls `POST /payments` with `capture: false`, which places a hold.
5. Whop sends `payment.authorized`. The webhook verifies the signature, drops repeats, marks the share HELD and moves the total.
6. At the deadline the workflow locks the pod, captures every hold and places one Bilt order.
7. If the pod never fills, holds are voided. If the order fails twice, everyone is refunded.

## The live price check

1. "Check prices live" saves a check and queues it. The scrape worker opens a String browser session and saves its view-only link, which the matches screen embeds.
2. The browser enters the building's ZIP on Mercato, reads the store's minimum and delivery fee, and searches for each item (up to six). It never adds to a cart or signs in.
3. Plain code reads the prices. Claude only picks which listing is the same product, or none.
4. The result keeps the source link and time, and the pages' contents go to S3 under `prices/`. No total is stored if an item is missing or the fee is unknown.

CAPTCHA solving is off and a refusal is never retried. Two checks run at once at most.

## Why holds use Whop's payment form

Whop's hosted checkout has no `capture` option (checked in the API spec, Dec 12). The embedded payment form returns a confirmation token, and `POST /payments` accepts that token with `capture: false`. Holds last up to 5 days.

## Connecting a Bilt member

Sign-in needs to produce a `Member` (`packages/core/src/types.ts`): name, unit, building name, building hash and drop-off. The building hash must be identical for everyone in a building, or they won't see the same carts.
