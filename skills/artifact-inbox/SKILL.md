---
name: artifact-inbox
description: Ask one particular person for a decision, an answer or a review through their Artifact Library inbox with the artifact CLI (or its MCP server), then wait for and read their answer. Use when you need a person's decision, approval, sign-off or review before you can go on, or want to put an artifact in front of someone for review, instead of only sharing a link in chat. Builds on the artifact-publishing skill for publishing, waiting and reading feedback.
compatibility: The artifact CLI with the inbox turned on for this machine (artifact config set user <id>), and an Artifact Library server with USERS_FILE.
---

# Ask a person through the inbox

When a decision or a review needs one particular person, ask them in their inbox instead of only sharing a link in chat. The server builds a page for them and lists it in their inbox; their answers are its saved data, so you wait and read them the way the artifact-publishing skill describes (`artifact wait`, `artifact feedback`).

The inbox is on for a machine only when its owner has set a user (`artifact config set user <id>`). `artifact doctor` shows `Inbox: on, artifact ask reaches <id>` when you can use it. If a command fails with `INBOX_OFF`, the inbox is off on this machine: share a link in chat instead, and don't turn it on yourself.

```bash
artifact ask --file ask.json --json                 # {title, brief, need, questions, attach?, key?, expires?}; images next to ask.json
artifact wait <slug>                                # in the background; then artifact feedback <slug>
artifact ask --file ask.json --after 2m --wait      # in the background: ask in chat first (below)
artifact inbox send login-review --need "Approve the review or say what to change" --key login-review
artifact inbox show <id>                            # its state, what it needs and the thread
artifact inbox reply <id> "Done in version 3: the toolbar starts collapsed."
artifact inbox done <id>                            # when nothing more is needed from them
```

The `brief` is Markdown: `##` headings, lists, **bold**, `code`, links, pipe tables and code fences, plus two special fences: ```` ```mermaid ```` draws a diagram (flowchart, sequence, state, ER) and ```` ```chart ```` an Apache ECharts chart from its option as JSON (`{"xAxis": {"type": "category", "data": […]}, "yAxis": {}, "series": [{"type": "bar", "data": […]}]}`). `![Caption](shots/before.png)` on a line of its own shows an image with its caption (several lines together: a gallery); `artifact ask` sends the files the brief shows, read relative to the JSON file's folder (`--dir` for stdin): PNG, JPEG, WebP or GIF, at most 20, 5 MB each. Use a diagram, chart or table when it says more than prose; it all shows in the inbox and on the message's page.

`questions` is the kit's questions block spec (`[{id, title, context, recommended, why, options: [{id, label, summary, pros, cons}]}]`), passed through as-is; `attach` links artifacts by slug; `kind: "info"` sends a message without questions (it closes after 24 h unless you pass `closesAfter`). The configured user gets it; `--to <id>` sends it to someone else on the server. MCP: `inbox_ask` (images read from its `dir`), `inbox_send`, `inbox_reply`, `inbox_done` (listed only when the inbox is on).

Write it so the person can act without the conversation:

- **Send only what needs the person.** Status updates and progress go in an artifact (a run log, a report), not the inbox.
- **One item per decision or review**, self-contained: what happened, why it matters, the options with their trade-offs, and as the last line "What I need from you" (the `need`). No bare codes or references to "the chat".
- **They answer in their inbox** (`/inbox`): answers saved there reach you when they press Send (`state.submitted`), and their replies in the item's thread wake `artifact wait` too: `artifact feedback` lists them under `comments.inbox`, and `state.inbox` when they mark it done. Reply with `artifact inbox reply <id> "…"`.
- **Reuse the same `key` for updates** of the same question or review: it updates their open item (same page, new version, answers kept) instead of adding another.
- **Say which session is asking.** The person may run several agent sessions in one project. In a named Claude Code session, messages carry its name automatically. Otherwise, or when one session works on several tasks, pass `--session "<2-5 word label of the current task>"` on `ask`, `inbox send` and `inbox reply` (`"session"` in ask.json, `session` on the MCP tools).

## Ask in chat first

The person may be at the keyboard: ask in chat, and let the inbox take over only when they don't answer within about two minutes. With a background shell:

1. Write `ask.json` as usual.
2. Ask the same question in chat as plain text. Never a blocking multiple-choice dialog: it holds the session, so an answer from the inbox can't reach you.
3. Start `artifact ask --file ask.json --after 2m --wait` in the background. It sends nothing for two minutes, then sends, prints the receipt (`Inbox item: <id>`), waits until they answer in the inbox (Send, a reply in the thread, or Done) and prints what they sent.
4. If they answer in chat, stop the command; if its output already shows `Inbox item: <id>`, close the item with `artifact inbox done <id>`.
5. Otherwise read the answers it prints, repeat them in chat and act on them. Exit code 4 means its `--timeout` (default `24h`) passed; keep waiting with the `artifact wait` command it prints.

Without a background shell (MCP only), send right away with `inbox_ask` and wait as usual.
