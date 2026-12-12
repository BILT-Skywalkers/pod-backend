# Progress

## Done
- **Phase 0:** monorepo, web shell, Netlify Server with `/api/health`, all integrations on mocks.
- **Phase 1:** money, fees, matcher, serializers, 162-product seed catalog, demo building, memory and DynamoDB stores (same contract tests), AWS stack v1.

## Not deployed yet
- The AWS stack builds with `cdk synth` but has not been deployed, so `npm run seed` has not run against real DynamoDB.

## Next
- Phase 2 (Shop, Cart), Phase 3 (matches, make a whole), Phase 4 (Whop holds, webhook, live bar).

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

## Questions
- Screen 1 shows $44.10 saved before the member joins Tonight, but that total includes Tonight's $5.99. The seed starts at $38.11 and becomes $44.10 after joining. OK?
