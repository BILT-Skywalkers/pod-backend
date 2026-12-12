# Setup before you start Claude Code (about 15 minutes)

## 1. Put the files in place
Unzip `pod-starter.zip`; it's already laid out as the repo root:
```
pod/
  CLAUDE.md
  KICKOFF_PROMPT.md
  SETUP.md
  docs/BUILD_PLAN.md
  docs/pod-plan.md
  docs/screens.png
```
Then:
```
cd pod && git init && git add . && git commit -m "Starter docs"
```

## 2. Install tools
- Node 20+
- Netlify CLI 27.17.0 or later: `npm i -g netlify-cli` then `netlify --version`
- AWS CLI, then `aws configure` (region us-east-1)
- AWS CDK: `npm i -g aws-cdk`, then `cdk bootstrap`

## 3. Add the helpers to Claude Code (optional, saves time)
Inside `claude`:
- Whop: `/plugin marketplace add whopio/plugins`, then `/plugin install whop@whop`
- String MCP (from your shell): `claude mcp add --transport http --scope user string https://mcp.usestring.ai`

## 4. Accounts and keys to collect (paste into `.env` as they arrive)
- **Anthropic** API key (your credits).
- **Whop** sandbox: API key, company ID, webhook secret (`ws_…`). Claim the $25 student credits.
- **String**: sign up with your .edu email for $20 credits, then create an API key. Join their Discord via the form on usestring.ai/eeg-hackathon.
- **Bilt** (ask their engineers): Member MCP URL, OAuth client and endpoints, Checkout staging docs and credentials. Ask them to register `https://<your-site>.netlify.app/api/auth/bilt/callback`.
- **Netlify**: a credit-based plan with Netlify Server (Early Access) enabled; `netlify login`, then `netlify init` in the repo. The Netlify track needs both a Netlify deploy and Netlify Server.
- **AWS**: your account (Claude Code creates the stack and a least-privilege IAM user for Netlify).
- **Massive** (optional): proxy URL and credentials from the event.
- **Twilio** (optional): trial account with the three demo phones verified.

## 5. Ask Bilt these four questions first
1. Is Checkout's pinned merchant Gopuff, and does Checkout return a product catalog?
2. Can a Checkout order carry a reference such as `pod_id`?
3. Is the Neighborhood Concierge reachable through the Member MCP, and in a suggest-only mode?
4. Can we register the Netlify callback instead of `localhost:45454`, and do we get a refresh token?

## 6. Start
```
cd pod
claude
```
Paste the contents of `KICKOFF_PROMPT.md`.

## Tips
- Split the team across separate Claude Code sessions on branches (for example UI, payments, infra), and merge often.
- Warm the Netlify Server before recording: it sleeps after 5 idle minutes.
