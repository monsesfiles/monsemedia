# Studio read-only bank connections (staging)

This implementation is off unless separately configured. No bank was linked, no provider account was registered, no real transaction was queried, and no billing was enabled.

## Safety boundary

- On-site owner session and same-origin POST are required for all actions. Use an isolated private D1 database, not the booking database or any public bucket.
- Only Plaid Transactions is requested. No account/routing details, authentication data from the bank, transfers, payments, processor tokens or third-party scripts. Plaid hosts the consent page. No bank passcodes or MFA in ChatGPT or Studio.
- D1 stores encrypted connection tokens and connection metadata. The temporary Link token is also encrypted. The endpoint doesn't store balances or raw transactions. No request/response logging or AI integrations. The categories and dates are returned only to the owner and disappear when the workspace locks.
- This version allows one connection per institution. Select all desired accounts in one consent flow; linking that institution twice is blocked to avoid double counting.
- Spending is recognized posted USD outflow. Bank-classified transfers and card payments, pending rows, credits and unclassified activity are excluded and counted separately. This is not a balance or complete financial ledger. A failed source is explicit and a partial total is labeled partial. Keep manual spending and bank summary distinct.
- The supported product is not a payment tool; no fee subscription or upgrade is authorized.

## Before ever turning on live data

1. On an isolated Cloudflare Pages preview permitted by its owner-session policy, run the synthetic tests, then prove a complete Hosted Link flow using Plaid Sandbox test institutions. Current API origin intentionally allows only the canonical site; testing an alternate HTTPS origin requires a separate explicit nonproduction build with a fixed allowed origin and its own synthetic owner credentials (no environment-origin override).
2. Review Plaid's current [Hosted Link](https://plaid.com/docs/link/hosted-link/) activation, completion and OAuth requirements. Prove that the approved origin can return to `/admin?section=finances&bank=return` and complete using server-queried Link events. Verify OAuth institutions on the applicable free trial; never assume the plan or requested bank is eligible.
3. Bind the isolated D1 database as `STUDIO_BANK_DB`, apply `cloudflare/studio-banks.sql`, set encrypted secrets `STUDIO_PLAID_CLIENT_ID`, `STUDIO_PLAID_SECRET` and `STUDIO_BANK_TOKEN_KEY` (32 random bytes in unpadded base64url). Do not paste any credentials into chat. Lowercase `STUDIO_PLAID_ENV=sandbox` first. Enable `STUDIO_BANK_ENABLED=true` only for the run under test; production also requires `STUDIO_BANK_ALLOW_LIVE=true`.
4. Confirm that auto-deploys do not copy bindings, secrets or synthetic database IDs to another audience. Keep provider webhooks off in this version; totals refresh on demand. Check no browser logs/provider errors reveal merchant names or connection tokens.
5. The owner must personally authorize each bank on the hosted consent screen. Before enablement, verify all intended institution support, data scope and plan/term authorization. Prove multiple connections, provider revocation/disconnect, incomplete coverage, browser sign-out, canceled/expired consent and a mobile OAuth return. If token exchange succeeds but local persistence is uncertain, reconcile the authorization in the provider dashboard before retrying; never automatically repeat a potentially billable connection.
