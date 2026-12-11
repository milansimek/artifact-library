# Deployment

Artifact Library is one container with a data volume. It needs no database and runs no uploaded code.

## Images

| Image | Size | Notes |
|---|---|---|
| `ghcr.io/milansimek/artifact-library:0.22.0` (`:0.20`, `:latest`) | ~1.3 GB | Includes Chromium for server-side preview images |
| `ghcr.io/milansimek/artifact-library:0.22.0-slim` (`:slim`) | ~290 MB | No Chromium; previews off, the library shows placeholders |

Both are built for `linux/amd64` and `linux/arm64`.

## Try it

```bash
docker run -d --name artifacts -p 3000:3000 -v artifact-data:/data \
  -e PUBLIC_BASE_URL=http://localhost:3000 ghcr.io/milansimek/artifact-library:0.22.0
```

Open <http://localhost:3000>. A new server seeds the agent guide, the reference collection and the CLI download page on first start.

## Docker Compose

```bash
mkdir artifact-library && cd artifact-library
curl -fsSLO https://raw.githubusercontent.com/milansimek/artifact-library/main/compose.yaml
curl -fsSL https://raw.githubusercontent.com/milansimek/artifact-library/main/.env.example -o .env
# edit .env: PUBLIC_BASE_URL, BIND_ADDRESS, ARTIFACT_TOKEN
docker compose up -d
```

Compose binds to `127.0.0.1` by default. Set `BIND_ADDRESS=0.0.0.0` to listen on every interface (LAN, Tailscale) and set `ARTIFACT_TOKEN` before you do. `artifact server init` generates an equivalent deployment folder.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `PUBLIC_BASE_URL` | `http://localhost:<port>` | Origin (no path) used in URLs the API returns. Browser redirects stay on whatever address the visitor used |
| `SHARE_BASE_URL` | `PUBLIC_BASE_URL` | Origin (no path) of share links (`/share/<token>/`). Set it to a public hostname when the server is behind a login (Cloudflare Access, a VPN) and exclude only `/share/` from that login: shared pages and the libraries they load (`/share/_artifact/libs/`) all live under it |
| `ARTIFACT_TOKEN` | unset | When set, publishing, updates, metadata, preview refresh, archive, restore and purge require `Authorization: Bearer <token>`. Reading and reader feedback stay open. Generate with `openssl rand -hex 32` |
| `MAX_UPLOAD_BYTES` | `524288000` (500 MB) | Per upload; `0` = unlimited |
| `MAX_FILES` | `10000` | Per upload; `0` = unlimited |
| `PREVIEWS` | `true` (full), `false` (slim) | Server-side preview screenshots |
| `SEED` / `SEED_DIR` | on / `seed/` in the image | Default artifacts seeded on start |
| `LIBS_DIR` | `libs/dist/` in the image | Shared browser libraries served at `/_artifact/libs/`: Mermaid + ELK (diagrams), Shiki (code colouring) and d3, built by `npm run build:libs`. Without them kit pages fall back to diagram source and the built-in colouring |
| `DATA_DIR` | `/data` | Storage |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | Listener inside the container |
| `USERS_FILE` | unset | JSON file of the people agents can ask; each browser picks one of them (see [People and the inbox](#people-and-the-inbox)). Unset: no inbox |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_SUBJECT` | unset | Web Push notifications to the devices people enable (see [Notifications](#notifications)). All three or none; needs `USERS_FILE` |
| `LOG_LEVEL` | `info` | Server logging |
| `BIND_ADDRESS`, `ARTIFACT_IMAGE` | `127.0.0.1`, the release image | Compose only |

Empty values count as unset.

## Exposing it

The service is built for trusted networks. Recommended setups:

**Tailscale (recommended).** Keep `BIND_ADDRESS=127.0.0.1` and let Tailscale Serve terminate TLS on your tailnet:

```bash
tailscale serve --bg --https=443 http://127.0.0.1:3000
# PUBLIC_BASE_URL=https://<machine>.<tailnet>.ts.net
```

**Reverse proxy with TLS.** For example Caddy:

```caddyfile
artifacts.example.com {
  reverse_proxy 127.0.0.1:3000
  request_body {
    max_size 600MB
  }
}
```

Proxies must allow large, long-running streamed uploads. Always set `ARTIFACT_TOKEN` when the server is reachable beyond people you trust, and put an authenticating proxy in front if reads must be private too. See [SECURITY.md](../SECURITY.md).

## People and the inbox

`USERS_FILE` lists the people agents can ask, by id and name:

```json
{"users": [{"id": "alice", "name": "Alice"}, {"id": "bob", "name": "Bob"}]}
```

`id` is a lowercase slug and unique; the server refuses to start on an invalid file. Agents ask a person by their `id` (`artifact ask`, `artifact inbox send`), and each person's inbox at `/inbox` lists the items sent to them ([api](api.md#inbox)). Agents send only from machines that opted in with `artifact config set user <id>` ([cli](cli.md#ask-a-person)), and need no credentials.

- **Each browser picks once.** The first visit to `/inbox` asks "Who are you?" with one button per person. The choice is remembered in that browser (the `artifact_person` cookie) and can be changed with **Switch person** next to the name in the inbox header. Replies and Done from that browser are the person's; requests without the cookie (the CLI, agents) are an agent's.
- **A one-person server needs no picking.** With exactly one person in the file, every request is that person and the picker never shows.
- **The inbox is a filter, not a login.** It only decides whose items a browser shows and where notifications go; anyone who can reach the server can pick any person. Keep the server behind your own access control (Tailscale, Cloudflare Access, a VPN) as described in [Exposing it](#exposing-it).

With Compose, mount the file in `compose.override.yaml`:

```yaml
services:
  artifacts:
    environment: { USERS_FILE: /config/users.json }
    volumes: ["./users.json:/config/users.json:ro"]
```

## Notifications

With `USERS_FILE` and a VAPID key pair the server sends standard Web Push notifications, straight to the browsers' push services (no third-party account), to the devices each person enables. Agents' inbox items that need someone ring their devices; nothing else does.

```bash
artifact server vapid-keys          # prints PUSH_VAPID_PUBLIC_KEY=… and PUSH_VAPID_PRIVATE_KEY=…
# or inside the container: docker compose exec artifacts node dist/cli.js server vapid-keys
```

Put both lines in `.env` with a contact for the push services, `PUSH_SUBJECT=mailto:admin@example.com` (or an `https:` URL). Set all three or none: a partial or mismatched set, or keys without `USERS_FILE`, stops the start. Keep the private key secret and stable: new keys invalidate every device, and people must enable notifications again. The server needs outbound HTTPS to the push services (Google, Mozilla, Apple).

Each person enables notifications per device from **Notifications** (the bell) in the top bar of the inbox and of the library homepage, which appears once the browser picked a person and push is on; it also sends a test and removes devices. Devices are stored in `push/<user id>.json` in the data volume; ones the push service reports gone (404/410) are removed automatically. A device follows its browser: switching person moves its notifications to the new person, so it stops ringing for the one before.

- **Android and desktop** (Chrome, Edge, Firefox, Safari on macOS): enable in the browser.
- **iPhone and iPad** (iOS/iPadOS 16.4 or later): web push works only in the installed app. Open the library in Safari, tap **Install app** (or Share → Add to Home Screen), open the app from its Home Screen icon, then enable notifications there. The Home Screen app keeps its own cookies, apart from Safari, so the person is picked once inside it: the picker appears there by itself on its first visit to the inbox.

The page must be served over HTTPS (Tailscale Serve, Cloudflare, a TLS proxy); browsers allow push only in secure contexts.

## Installing the app

The library and the inbox install as an app (a web app manifest at `/_artifact/manifest.webmanifest` and a service worker at `/_artifact/sw.js`, both served by the server). Chrome, Edge and Android show **Install app** in the library and inbox header; on iPhone and iPad the same button explains Share → Add to Home Screen. The app opens in its own window at the library, with shortcuts to the Library and (on a server with `USERS_FILE`) the Inbox; its icon shows how many inbox items need you where the system supports badges. In the app the version toolbar on artifact pages adds **Back** and **Inbox**, and links to this server's pages that would open a new tab open in the app.

- **Ctrl+K** (⌘K on a Mac) opens a quick switcher on the library, the inbox and artifact pages, in the app and in browser tabs: it finds artifacts and, on a server with `USERS_FILE`, your inbox items.
- **One window.** Opening the app again, a shortcut, or a link to the server that the browser hands to the app (Chrome and Edge, when link capturing is on for the app) reuses the open window; a notification click takes the open window to the item instead of opening another.
- **Title bar on desktop.** Chrome and Edge show a chevron in the app's title bar that hides it (window controls overlay). The library and inbox top bars then sit in the title bar and drag the window; on artifact pages the toolbar puts a slim draggable strip there with **Back**, **Library** and **Inbox** and moves the page below it (a fixed or sticky header of the artifact's own, other than the kit's top bar, can sit under that strip; the chevron brings the normal title bar back).

- Browsers install only over HTTPS (or `localhost`).
- The service worker caches nothing. It passes page loads to the network and only shows a small "You're offline" page when that fails; every other request (the API, `artifact wait` long-polls, saves, uploads, range requests) and every share link (`/share/`) bypasses it.
- The pages ask for the manifest with credentials (`crossorigin="use-credentials"`), so a server behind an access proxy that needs cookies can still be installed: the proxy sees the same cookies as for the pages.

## Default artifacts (seeding)

On start the server publishes the artifacts shipped in the image: `agent-guide`, `reference-collection`, every `ref-*` reference and `artifact-cli`.

- A missing slug is created.
- A slug the server seeded, whose latest version is still the seeded one, is updated when a new image ships different content.
- Anything published or edited by someone else, archived or purged is left alone.

Decisions are recorded in `seed-state.json` in the data volume. `SEED=false` turns seeding off.

## Previews

The full image renders a 960×600 PNG of each new version's entry page with its bundled Chromium, in one background worker, after the publication has returned. Failures show a placeholder and can be retried with `artifact preview refresh`. For native development install Chromium once: `npx playwright install chromium`.

## Several instances

Run separate Compose projects with their own ports and volumes; each has its own library, versions and saved data. The CLI switches between them with profiles (`artifact profile add …`).

## Upgrade

```bash
# .env: ARTIFACT_IMAGE=ghcr.io/milansimek/artifact-library:<new version>
docker compose pull && docker compose up -d
```

The data volume is kept; seeding updates the default artifacts it owns.

## Backup and restore

Stop the container and copy the whole volume: artifact metadata, snapshots, operation records, previews and saved data (`artifacts/<slug>/data/`) belong together.

```bash
docker compose stop
docker run --rm -v artifact-library_artifact-data:/data:ro -v "$PWD":/backup alpine \
  tar czf /backup/artifacts-$(date +%F).tgz -C /data .
docker compose start
```

The volume name is `<compose project>_artifact-data` (`docker volume ls`). Restore by extracting into an empty volume before starting.

## Build from source

```bash
npm ci && npm test
npm run build:binary && npm run build:seed && npm run build:libs
docker build --target full -t artifact-library .    # or --target slim
```

Releases are built by GitHub Actions from version tags; see [release-process.md](release-process.md).
