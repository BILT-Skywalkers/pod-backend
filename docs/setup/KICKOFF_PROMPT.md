You are the lead engineer building **Pod** end to end for the eeg/hack hackathon. The Devpost deadline is 8:00 AM Sunday Dec 13, 2026 (ET), and it's Saturday afternoon now, so optimize for a working, demoable product over completeness.

Read these first, fully, in this order:
1. `CLAUDE.md` — final architecture, invariants, integrations, demo numbers. It wins any conflict.
2. `docs/BUILD_PLAN.md` — the phases and "done when" checks you will work through.
3. `docs/screens.png` — the five screens the UI must match.
4. `docs/pod-plan.md` — the full product and backend plan.

Then do this:

1. **Brief me in under 15 lines:** what you're building, the two places the final architecture differs from the plan doc, and the exact credentials/docs you'll need from me, grouped by integration (Bilt, Whop, String, Anthropic, AWS, Netlify, Massive, Twilio). Don't wait for answers: everything starts on mocks.
2. **Check the toolchain:** Node 20+, Netlify CLI ≥ 27.17.0, AWS CLI with credentials, CDK. Tell me what's missing and the one-line fix.
3. **Before writing integration code,** read the current docs: Netlify Server (docs.netlify.com, "Server"), Whop (docs.whop.com: checkout configurations, payments incl. `capture: false`/capture/void/refund, webhooks incl. the event names, setup intents, promo codes, sandbox), and String (docs.usestring.ai: fetch, sessions/CDP, live view, recordings). Use the Whop and String MCP servers if they're connected. Don't guess Bilt or Massive endpoints; ask me.
4. **Execute Phase 0 and Phase 1 now.** After each phase: run the tests, run the app, update `PROGRESS.md`, commit, and give me ≤ 5 steps to verify. Then continue to the next phase without waiting, unless you need a credential, a decision, or a real-money action.
5. Keep going phase by phase. If you're blocked on something external, note it in `PROGRESS.md`, keep building on mocks, and tell me.

Rules that matter most:
- Money is integer cents, and only the lifecycle workflow captures, voids or refunds.
- No response or socket message ever exposes another member's items or identity.
- Every Whop webhook is verified on the raw body and handled once.
- Agent output is validated and lands in the cart for review.
- Whop stays in sandbox and Bilt in staging until I say otherwise.
- Use subagents for independent work (for example the UI screens and the CDK stack) when it saves time, but keep one consistent codebase.
- Match the design's numbers exactly in the seeded demo ($30.45 alone, $24.46 in the cart, $5.99 saved, $44.10 this month).

Start now with step 1.
