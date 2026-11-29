---
name: workspace-intake-rule
description: Create the Google Workspace outbound rule that diverts mail for batched recipients to the staging address (Admin console; no API).
---

# Workspace intake rule

EmailBatcher v0.2 intercepts mail sent to a recipient's **real** address. A Google Workspace **content
compliance** rule does this: it rewrites the envelope recipient of matching outbound mail to one staging
address, whose domain feeds the EmailBatcher Worker. Google has no API that can write these rules. The
Cloud Identity Policy API can read them, but writes are refused with 403 *"not supported for writes"*. So
the rule is created in the Admin console, by the user or by an agent driving the browser.

Needs: Workspace super-admin, a staging address on a domain that routes to the Worker (e.g.
`stage@relay.example`), and the recipient addresses to batch. Each Workspace tenant that sends batched
mail needs its own rule, but they can all point at the same staging address.

## Steps

1. Open **Admin console → Apps → Google Workspace → Gmail → Compliance**
   (`https://admin.google.com/ac/apps/gmail/compliance`). Expect a passkey or password re-verification.
2. **Content compliance → Configure / Add another rule.**
3. Description: `EmailBatcher: divert batched recipients to staging`.
4. **1. Email messages to affect:** tick **Outbound** only.
5. **2. Expressions:** change the dropdown to **If ALL of the following match the message**, then add two
   expressions:
   - **Advanced content match** → Location **Any envelope recipient** → Match type **Matches regex** →
     `(?i)^(alice@example\.com|bob@example\.org)$` (for a single address, **Contains text** works too).
   - **Advanced content match** → Location **Subject** → Match type **Not contains text** → `[URGENT]`.
6. **3. If the above expressions match:** **Modify the message**, then:
   - Headers: tick **Add X-Gm-Original-To header**.
   - Envelope recipient: tick **Change envelope recipient** → **Replace recipient** → the staging address.
   - Do **not** tick *Also deliver to → Add more recipients*. If you do, the recipient still gets every
     message (a copy, not a divert).
7. **Save.** Changes apply within a few minutes.
8. **Test before going live:** use a test recipient address first. Send one plain message and one with
   `[URGENT]` in the subject. The plain one should reach the Worker with `To:` still showing the test
   recipient. The urgent one should arrive at the recipient as normal.

To add or remove a batched person later, edit the regex in the same rule. To stop batching, **Disable**
the rule; mail then flows normally.

## Confirmed behaviour (live test, 2026-11-29)

- Outbound mail to an **external** recipient is diverted. `To:` is unchanged and `X-Gm-Original-To` is
  added, so the Worker knows the intended recipient.
- The sender's Sent folder shows the message as sent normally. Mail sent through the Gmail API is diverted
  too.
- The `[URGENT]` exception lets urgent mail through untouched.
