# CLI reference

The `artifact` command publishes folders as artifacts, finds and downloads them, reads what readers saved on them, and runs the MCP server for agents. Every command accepts `--json` (results on stdout, errors on stderr), `--server <url>` or `--profile <name>` to pick a server, and `--token <token>` for write access.

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/milansimek/artifact-library/main/install.sh | sh   # Linux, macOS
irm https://raw.githubusercontent.com/milansimek/artifact-library/main/install.ps1 | iex        # Windows PowerShell
```

The installers pick the right binary (x64/arm64; glibc or musl on Linux), verify it against `SHA256SUMS` and install to `~/.local/bin` (Windows: `%LOCALAPPDATA%\Programs\artifact`). Set `ARTIFACT_VERSION` for a specific release or `ARTIFACT_INSTALL_DIR` for another folder. Binaries are also attached to every [GitHub release](https://github.com/milansimek/artifact-library/releases). No Node.js or Bun is needed to run them.

## Connect

```bash
artifact config set server https://artifacts.example.ts.net
artifact config set token <token>      # only if the server sets ARTIFACT_TOKEN
artifact config set user alice         # turns the inbox on for this machine; alice is who artifact ask reaches by default
artifact doctor                        # reachability, versions, API, write access, inbox on/off
artifact config show                   # tokens are masked
```

Configuration lives in `~/.config/artifact` (`XDG_CONFIG_HOME` respected) on Linux and macOS and in `%APPDATA%\artifact` on Windows. `ARTIFACT_CONFIG_DIR` and `ARTIFACT_STATE_DIR` override both.

### Which server and token are used

Server: `--server` or `--profile` (mutually exclusive) → `ARTIFACT_SERVER_URL` → the active profile → the default server → the server a tracked folder was published to. Token: `--token` → `ARTIFACT_TOKEN` → the token saved for that server's origin.

### Profiles

```bash
artifact profile add work https://artifacts.example.ts.net
artifact profile add personal https://personal.example.ts.net
artifact profile use work            # saved default for later commands
artifact profile list
artifact --profile personal doctor   # one command against another server
artifact config set token <t> --profile personal
artifact profile remove personal     # switch away first if it is active
```

Profiles select independent servers; each has its own library, versions and saved data. They organise publishing; use a write token for access control. A folder tracked to one server refuses another unless you pass `--allow-server-change` together with `--expected-revision`.

## Publish and update

```bash
artifact publish ./report --slug q3-report \
  --title "Q3 report" --description "Throughput, quality and staffing." --tag reports,q3 --json
artifact update q3-report ./report --message "Added October" --json
artifact check ./report --json          # exit 10 when someone published a newer version
artifact diff q3-report --local ./report
artifact retry <operation-key>          # resend a saved upload after a lost response
```

- A folder is published as one snapshot: every file, with `index.html` as entry (`--entry` for another). Use relative links; `/assets/…` points at the server root.
- `.git/` and `.artifactignore` are excluded; add patterns to `.artifactignore` or pass `--exclude` (repeatable). Symlinks are refused; copy files instead.
- Titles and descriptions fall back to the page's `<title>` and `<meta name="description">`.
- `--tag` (repeatable or comma-separated) sets the artifact's tags; the library homepage filters by them. On `update` it replaces the tags, `--tag ""` removes them, and without it they stay.
- `--no-toolbar` disables the injected version toolbar for that artifact.
- Identical content does not create a new version. A folder remembers the revision it was published or downloaded at; from an untracked folder pass `--expected-revision`. On `REVISION_CONFLICT` (exit 2) inspect the newer version before retrying.
- The CLI saves each upload before sending it. If the response is lost, `artifact retry <key>` resends exactly that upload instead of publishing twice.
- Servers may limit uploads (default 500 MB, 10,000 files). The CLI checks before uploading and fails with `UPLOAD_TOO_LARGE` or `TOO_MANY_FILES`.

**Versions and revisions:** a new snapshot increments the *version* (content) and the *revision* (concurrency token). Metadata edits, archive and restore increment only the revision.

## Find and retrieve

```bash
artifact search "migration plan"
artifact recent --limit 10 --since 7d
artifact list --sort title --all
artifact list --archived
artifact list --tag reports              # every artifact tagged reports (repeat --tag: all must match)
artifact info q3-report
artifact revisions q3-report
artifact open q3-report [--version 2] [--print]
artifact download q3-report --out ./q3            # latest; --version N for a snapshot
artifact diff q3-report --from 1 --to 3 --text
```

Search requires every word somewhere in the title, description, slug or tags (case-insensitive). Sorts: `updated`, `created`, `title`. `--since` takes an ISO date or `30m`, `24h`, `7d`. `--all` follows pagination; `--cursor` continues a query. Downloads verify the manifest and contain the original bytes (no toolbar); a non-empty destination needs `--overwrite`. `--text` adds patches for UTF-8 files up to 1 MiB.

## Metadata, previews, archive

```bash
artifact metadata set q3-report --title "Q3 report" --description "…" [--tag reports,q3] [--expected-revision 4]
artifact preview refresh q3-report
artifact archive q3-report     # hidden from the library; links answer 410; reversible
artifact restore q3-report
artifact purge q3-report --yes # deletes every version, preview and saved comment, for good
artifact share q3-report       # a /share/<token>/ link anyone can open; --status only shows it
artifact unshare q3-report     # the link stops working; sharing again makes a new one
```

A share link shows the latest version, without the toolbar; visitors cannot read or save answers and comments. It uses the server's `SHARE_BASE_URL` (see [deployment](deployment.md)), so put the login in front of everything except `/share/`. Readers can also share from the toolbar's ⋯ menu.

Archived artifacts refuse new versions and reader writes until restored. Seeding never recreates an archived or purged default artifact.

## Check a published page

```bash
artifact lint fts-plan                         # latest version at 1440 and 390 px
artifact lint fts-plan --version 2 --width 1024 --width 390
artifact lint fts-plan --screenshots ./shots   # also save full-page screenshots (and dark mode)
artifact lint fts-plan --json
```

The server renders the page in its headless browser and reports errors (script errors, missing files, sideways scrolling, chapters without navigation, no title) and warnings (walls of text, long chapters with nothing visual, unlinkable headings, tiny text, images without alt, no description), each with where it happens, plus page statistics. Exit code 3 when there are errors. It needs a server with previews on; see [api.md](api.md#lint) for every check. Agents run it after each publish and fix what it finds.

## Saved data and feedback

Pages built with the kit's `kit-data.js` save answers, comments, review verdicts and live state beside the artifact. Read and answer them:

```bash
artifact feedback q3-review                 # readable digest of everything saved
artifact feedback q3-review --since 2h --prefix answer.
artifact wait q3-review                     # block until a reader sends something, then print it
artifact wait q3-review --until submitted --timeout 4h
artifact data list q3-review [--prefix comments.] [--since 1h]
artifact data get q3-review answer.toolbar
artifact data append q3-review comments.finding-F2 --item '{"text":"Fixed in v4"}' --author "Claude Code"
artifact data update-item q3-review comments.finding-F2 <id> --changes '{"resolved":true}'
artifact data remove-item q3-review annotations.shots-login <id>   # the item and its replies
artifact data set release-run state.run --file run.json [--expected-revision 3]
artifact data delete release-run state.run
```

`artifact wait <slug>` returns as soon as readers send an answer, comment or verdict saved after `--since` (an ISO date, the cursor printed by `feedback` or a previous `wait`, or a duration; default: when the latest version was published). A reader with instant sync on (the default) sends every save; with it off (the toolbar's ⋯ menu, one setting for their whole browser) saves are held until they press **Send to agent** or a page's "I'm done". The wait then returns everything readers saved since the start. `--until submitted` waits only for such an explicit send; `--until any` returns at every save, held or not. Changes written by agents never end a wait. It prints the feedback and the `--since` cursor for the next wait; exit code 4 means `--timeout` (default `24h`) passed with nothing new. Network errors and server restarts are retried. Agents run it as a background command so they are told when people respond.

`--file -` reads JSON from stdin. Agent writes are marked `role: "agent"`. See [saved-data.md](saved-data.md) for the conventions.

## Ask a person

On servers with `USERS_FILE` agents reach one person through their inbox. The answers are the page's saved data, so the follow-up is the usual `artifact wait <slug>`.

The inbox is off on a machine until it opts in with `artifact config set user <id>` (a user id on the server, the default recipient). Without a user every `artifact ask` and `artifact inbox …` command fails with `INBOX_OFF`, even with `--to`, and `artifact mcp` lists no inbox tools; `artifact doctor` shows `Inbox: off (no user set)`. `artifact config unset user` turns it off again. To opt a machine in, also give its agents the inbox skill:

```bash
artifact config set user alice
artifact skill install --agent claude --inbox --overwrite   # artifact-publishing plus artifact-inbox beside it
```

```bash
artifact ask --file ask.json [--to alice]            # a page with your questions in their inbox; prints its slug
artifact ask --file - --dir ./shots < ask.json       # JSON on stdin: --dir is where the brief's images are
artifact ask --file ask.json --after 2m --wait       # send in 2 minutes unless stopped, then wait for the answers
artifact inbox send q3-review --need "Approve the plan or say what to change" [--to alice] [--key plan]
artifact inbox show msg-k2m7q4x9a3bd                 # state, what it needs, the thread
artifact inbox reply msg-k2m7q4x9a3bd "Updated the numbers in version 2"
artifact inbox done msg-k2m7q4x9a3bd
```

`ask.json` is `{title, brief, need, questions, attach?, key?, expires?, closesAfter?, kind?}`: `brief` is Markdown with tables, code, ```` ```mermaid ```` diagrams, ```` ```chart ```` blocks (an ECharts option as JSON) and images (`![caption](shots/a.png)`; the CLI sends the files it names, relative to the JSON file's folder or `--dir`; PNG, JPEG, WebP or GIF, at most 20, 5 MB each; see [api.md](api.md#inbox)), `questions` is the kit's questions block spec, `attach` a list of slugs to link, `key` updates the person's open item (same page, a new version, answers kept) instead of adding another, `kind: "info"` sends a message without questions, `session` labels the session asking (like `--session`). The recipient is `--to`, else the file's `to`, else the configured user; neither `--to` nor `to` works while the inbox is off. The CLI adds who is asking: the coding agent (from `CLAUDECODE`, `OPENCODE_SESSION_ID`, `ANTIGRAVITY_AGENT` or else `AI_AGENT`; `--agent <name>` overrides), the session (in Claude Code the session's name from `~/.claude/sessions/<CLAUDE_PID>.json`, as `/resume` shows it; `--session <label>` on `ask`, `inbox send` and `inbox reply` overrides or sets it for other agents), the host name and the repository's folder name. See [api.md](api.md#inbox) for states and privacy.

`--after <duration>` (`90s`, `2m`) sends only after that delay, so an agent can ask in chat first and fall back to the inbox: the file, its images and the recipient are checked at once, then it prints `Sending to alice in 2m unless stopped…` to stderr and sleeps; stopping the command before then sends nothing. `--wait` prints the receipt (with the inbox item id, to close it with `artifact inbox done <id>` if the person answers elsewhere), waits like `artifact wait <slug>` until they answer (Send, a reply in the item's thread, or Done; the inbox holds answers until Send), and prints what they sent like `artifact feedback`; `--timeout` (default `24h`) ends the wait with exit code 4. With `--json` it prints two JSON documents one after the other: the receipt, then the wait's result (`jq -s '.[1]'` picks the answers).

## Agents

```bash
artifact skill install --agent claude            # also: opencode, codex, or "claude,codex"
artifact skill install --path ./my-skills/artifact-publishing --overwrite
artifact skill install --agent claude --inbox    # also the artifact-inbox skill, in the sibling folder artifact-inbox
artifact mcp                                     # MCP server on stdio
```

See [agents.md](agents.md).

## Deploy helper

```bash
artifact server init --directory ./artifact-server --port 3010 --public-url http://your-host:3010
```

Checks Docker Compose and the port, detects Tailscale, and writes `compose.yaml` and `.env` without overwriting anything. See [deployment.md](deployment.md).

```bash
artifact server vapid-keys
```

Prints a new Web Push key pair as `PUSH_VAPID_PUBLIC_KEY=…` and `PUSH_VAPID_PRIVATE_KEY=…` lines for the server's `.env` (`--json`: `{publicKey, privateKey}`). See [Notifications](deployment.md#notifications).

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success (or current, for `check`) |
| 1 | Error, including `AUTH_REQUIRED` / `AUTH_INVALID` |
| 2 | Conflict (`REVISION_CONFLICT`, `DATA_CONFLICT`, existing slug) |
| 3 | `lint` found errors on the page |
| 4 | `wait` timed out with nothing new |
| 10 | `check` found a newer remote version |

Errors print `CODE: message`; with `--json` they are `{"error":{"code","message"}}` on stderr.
