# Progress

## Done
- **Phase 0:** monorepo, web shell, Netlify Server with `/api/health`, all integrations on mocks.
- **Phase 1:** money, fees, matcher, serializers, 162-product seed catalog, demo building, memory and DynamoDB stores (same contract tests), AWS stack v1.

- **AWS deployed (Dec 12):** `PodStack` in us-east-1, seeded. The Netlify user's key is in `.env` only.
- **Phase 2 and 3 (on mocks):** Shop, Cart, Matches, Order, Savings, Orders and Account screens; the full shopping and make-a-whole API. The whole flow was run in headless Chrome.

## Next
- Phase 4: live Whop holds, webhook, and live cart totals over `/ws` (declared but not implemented; screens poll every 3 to 5 seconds for now).
- Phase 5: lock, capture, order and refund workflow. Until then nothing closes a pod at its deadline or releases a hold.

## Blocked on keys or docs
- Whop sandbox: API key, company ID, webhook secret
- Netlify login and site; Anthropic key; String key
- Bilt: Member MCP URL, OAuth details, Checkout docs. A teammate owns the demo building, lease checks and adding users to it.

## Decisions
- **Node 24+, not 20:** Netlify Server requires it.
- **Holds:** embedded Whop form plus `capture: false`, not hosted checkout. See `docs/ARCHITECTURE.md`.
- **Pods lock at their deadline, not the moment they reach the minimum.** Screen 4 says "Charged at 7:00 PM", and Sunday restock is open at $64.20, past the $35 minimum.
- **Free-delivery carts charge a $1.00 share fee** instead of $2.00. That is what makes the design's $6.99 for Sunday restock add up.
- **Demo clock:** the app runs as if it's 5:00 PM on Dec 12, so "Tonight" still works overnight. `DEMO_CLOCK=off` uses real time.

## Design numbers
- The design's figures are examples (confirmed Dec 12). Savings start at $38.11 and reach $44.10 after joining Tonight.
- "Up to $6.99" replaces the design's "$7.99" for new and scheduled carts, because a shared cart always charges at least a $1.00 share fee.
