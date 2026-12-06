> [!NOTE]
> **2026-12-06:** the Claude Code plugin that used to live here moved into [`email-toolkit`](https://github.com/danielrosehill/Email-Toolkit-Plugin) (skills `batch-*`). This repo now holds the batching server app (`worker/`, Cloudflare Worker) that those skills deploy and talk to.

# EmailBatcher

Outbound email middleware: mail to certain people is held and sent to them as one consolidated digest on a schedule, instead of a stream of small messages. Write to the person's **real address** as you always do. If they're on the batched list, the message is quietly staged. Anything marked `[URGENT]` goes straight through.

It's for the boss who wants everything in one weekly briefing, or the partner who stopped reading email because you (and your AI agents) send ten a day. People and agents feed the same queue.

> **Status: v0.2 is being built (as a guide and a Worker).** Intake is working and confirmed by live test. Release, digest and sending are still to come. The v0.1 git-backed CLI is described [further down](#v01-git-backed-cli).

## How v0.2 works

```mermaid
flowchart TD
    S["Sender writes to the real address<br/>(you in Gmail, or an AI agent via the Gmail API)"]
    R{"Workspace outbound rule:<br/>recipient on batched list<br/>AND subject lacks [URGENT]?"}
    N["Recipient inbox<br/>(normal delivery)"]
    E["Cloudflare Email Routing<br/>staging address, e.g. stage@relay.example"]
    W["EmailBatcher Worker<br/>email handler"]
    Q[("D1 queue, per recipient")]
    C["Cron trigger: release policy due?<br/>(hourly / weekly slot / after N items)"]
    L["LLM writes one digest"]
    G["Send as the original account<br/>(Gmail API)"]
    D["Recipient inbox<br/>(one digest)"]

    S --> R
    R -- "no" --> N
    R -- "yes: change envelope recipient<br/>To: header unchanged" --> E
    E --> W --> Q
    Q -.-> C -.-> L -.-> G -.-> D

    classDef todo stroke-dasharray: 5 5
    class C,L,G,D todo
```

Solid lines are built and tested. Dashed lines are planned.

1. **Write to the real address.** Nothing changes for the sender, human or agent. The message appears in Sent as usual.
2. **Workspace diverts it.** An outbound *content compliance* rule changes the **envelope recipient** of matching mail to one staging address. The `To:` header still names the intended person, and the rule adds `X-Gm-Original-To`. That lets one staging address serve every recipient and every sending account (for example a personal and a business Workspace).
3. **Cloudflare receives it.** The staging address is on a domain that uses Cloudflare Email Routing. A routing rule hands it to the Worker's `email` handler, which stores it in D1.
4. **Release** *(to be continued)*. A cron trigger checks each recipient's policy: hourly, a weekly slot, or after N items. When one is due, an LLM turns the pending items into one streamlined message, which is sent as the account that wrote them, so replies and Sent work normally.

**Why the rule lives in Workspace:** a Cloudflare Email Worker can only see mail addressed to a domain it handles. It can't sit in front of mail you send from Gmail to someone's gmail.com address. Google's routing layer can, but Workspace has **no API that can write these rules**. The Cloud Identity Policy API reads them and refuses writes. So setting it up is a guided manual step.

## Setting it up (so far)

1. **Pick a staging address** on a domain you control with Cloudflare Email Routing enabled, e.g. `stage@relay.example`. A spare domain or a subdomain keeps it away from your main domain's MX records.
2. **Deploy the Worker** in [`worker/`](worker/) with GitHub Actions ([`.github/workflows/deploy-worker.yml`](.github/workflows/deploy-worker.yml)). It needs repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and repo variable `EMAILBATCHER_D1_ID` (create the D1 database first). Then add an Email Routing rule: staging address → Worker `emailbatcher`.
3. **Create the Workspace rule** with the agent skill [`workspace-intake-rule`](skills/workspace-intake-rule/SKILL.md). It walks you or an agent through the Admin console: outbound, *If ALL* {any envelope recipient matches the batched list; subject does not contain `[URGENT]`} → *Change envelope recipient* to the staging address, plus *Add X-Gm-Original-To header*.
4. **Test with a throwaway recipient first.** Send one plain message and one `[URGENT]` message. The plain one should appear in the Worker's D1 table with `To:` intact; the urgent one should be delivered normally.

## Roadmap (to be continued)

- [x] Intake: Workspace rule → staging address → Worker → D1 (confirmed 2026-11-29)
- [ ] Recipient policies in D1: schedule, threshold, maximum age, per sending account
- [ ] Release on a cron trigger, and "release now"
- [ ] LLM digest: one streamlined message per recipient
- [ ] Send as the original account (Gmail API) so the digest comes from the right sender
- [ ] HTTP API for agents to queue directly (tagged `agent`), plus status and withdraw
- [ ] Rework the plugin skills (queue, status, release, manage recipients) for the Worker backend

---

## v0.1: git-backed CLI

A Claude Code plugin that holds outbound email updates in a queue and sends one consolidated email per recipient on a schedule (daily, weekly, or at a threshold). If something can't wait, an urgent override sends it straight away.

It's built for consultants and small teams keeping a client informed. Several people queue updates through the day, and a server sends the client one digest at the agreed time from an agreed address, so the client isn't buried in small updates.

### How it works

- The **deployment** is a private git repo of markdown and JSON files: team profiles, recipients and their cadence, and the queue. Each queued update is its own file, so several people can push at once.
- A **server** runs `tick` every 5 minutes (systemd timer or cron). It sends urgent items, releases every batch that's due, and pushes the result back. Workstations don't need to be on.
- One stdlib Python CLI does all the work (`scripts/emailbatcher.py`). It needs no dependencies and outputs JSON.

Full design: [docs/design.md](docs/design.md).

### Skills

- `setup`: create a deployment, or join one as a team member.
- `setup-server`: install the release runner on a server.
- `manage-team`: add team member profiles.
- `manage-recipients`: client addresses, cadence, send time, thresholds, urgent policy.
- `queue-update`: queue an update for the next batch (or send it urgently).
- `batch-status`: what's pending, and when it goes out.
- `release-batch`: preview, send now, or withdraw an item.
- `workspace-intake-rule` (v0.2): create the Workspace rule that diverts batched mail to the staging address.

### Installation

```bash
claude plugins install email-batcher@danielrosehill
```

### CLI quick reference

```bash
EB="python3 scripts/emailbatcher.py"
$EB init ~/repos/acme-email-batches --name "Acme" --sender-email updates@example.com --timezone Europe/London --transport resend
$EB add-user alice --deployment ~/repos/acme-email-batches --name "Alice"
$EB add-recipient acme --deployment ~/repos/acme-email-batches --to ceo@acme.test --cadence daily --at 17:00 --days mon,tue,wed,thu,fri
$EB configure-client --deployment ~/repos/acme-email-batches --user alice
$EB queue acme --subject "DNS cutover done" --topic Website --body "Finished at 14:00."
$EB queue acme --subject "Site down" --body "Investigating." --urgent
$EB status -v
$EB preview acme
$EB tick            # what the server runs
```

## Prior art

This plugin builds on [Client-Update-Pipeline-Notes](https://github.com/danielrosehill/Client-Update-Pipeline-Notes) and [Agent-Briefing-Gateway](https://github.com/danielrosehill/Agent-Briefing-Gateway).

## License

MIT
