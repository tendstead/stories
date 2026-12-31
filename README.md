# Tendstead Stories

A single-author Markdown studio and a separate, password-protected reading room. Both use the Tendstead UI shell. Each language has its own text, notes and story details. The NAS runs both services. Only the reader needs to be reachable by guests.

## NAS setup

Use an amd64 Docker host with Compose and an HTTPS reverse proxy. Copy compose.yaml to a private directory. In that directory create a mode 0600 file named .env with these variables. Supply different random passwords (at least 20 characters each, for example generated twice with `openssl rand -hex 32`).

```dotenv
EDITOR_ORIGIN=https://write.example.org
READER_ORIGIN=https://read.example.org
EDITOR_PASSWORD=
READER_PASSWORD=
STORIES_VERSION=0.3.0
```

Run `docker compose pull && docker compose up -d`. For a source build, clone this repository, run `make build`, then `docker tag stories:local ghcr.io/tendstead/stories:0.3.0` and `docker compose up -d --pull never`.

* Proxy the editor origin to loopback port 4179. Keep it private on your LAN or VPN. Sign in as **editor**.
* Proxy the reader origin to loopback port 4180. Sign in as **reader**. Everyone with this password sees every published story.
* Use distinct HTTPS origins without trailing slashes. Preserve Host, Origin and Authorization headers. Terminate TLS at the proxy, disable caching, limit request rates and keep access logs private. Do not expose the HTTP ports directly. For a containerized proxy, use a shared private Docker network with separate upstreams instead of host loopback.
* The standalone Node editor and shelf use HTTP Basic authentication. The separate Pi reader uses the password form described below. For shared devices use a private browser window and close it afterwards. Credentials are visible to host administrators. For file-based secrets replace SITE_PASSWORD with SITE_PASSWORD_FILE pointing to a mounted secret.
* Stop both services before backing up the library, published, views and feedback volumes together. Protect these backups and .env separately. Drafts and old revisions are stored in plaintext on disk. The reader has read-only access to published pages and its own writable feedback database. It cannot mount the draft library through this Compose configuration.

## Writing and publishing

Open New story. Choose EN or DE, write and wait for Saved. Reopen the library on another device to pick up saved changes. Concurrent edits trigger a conflict with a save-as-copy option. History restores both translations as a new revision. Unsubmitted edits need a working connection to save.

Use Markdown headings, **bold**, *italic*, lists and quotes. Use `++underline++`, `==highlight==` and `::spicy passage::` for accents. Raw HTML, remote media and links are disabled. Story details include a synopsis, author, genre, comma-separated tags and optional 0–5 flame and gem ratings.

Select text and choose Comment to add a private note. Click its quote to select the passage or resolve the note. Earlier revisions retain resolved notes. Changed or ambiguous passages may require reselecting the quote.

Save edition freezes selected complete languages. Open Editions, check the preview and confirm Publish to reader. Later draft changes remain private until you update the edition and publish again. Withdraw removes the reader page. Downloaded copies cannot be recalled. HTML and print views exclude editorial notes.

The reader index lists published titles, languages and vote counts. Use your browser’s bookmark feature to save a story URL. Each vote uses a separate random browser token per story, hashed on the server. Tap again to remove a vote. Clearing storage permits another vote. Votes are informal feedback, not verified unique people. No public comment box is provided.

## Story details

New drafts open in German. English-only drafts open in English. Use Enter, comma or focus change to add genres, tags, kinks or content warnings. Suggestions come from saved stories in the same language. Published lists and ratings appear on the reader. Filters operate in the browser. For existing Pi installations update both receive.py and actions.js and republish older editions to include searchable metadata.

Under Story details, choose **Suggest title and details** to send the current language’s full text and up to 100 existing labels per category in that language to the configured model in a single request. The model is asked to reuse equivalent labels. Manual entry and suggestions reuse library spelling across case, spacing, hyphen and underscore variants. Existing drafts and published editions keep their saved wording. Very long stories may exceed its context window. Comments, other drafts and the other language are excluded. Review each suggestion or fill empty fields together. Check warnings manually before publishing.

## Optional local inference

Set AI_PROVIDER to llama (llama.cpp) or ollama, AI_URL to the trusted model server base URL reachable from the editor container, AI_MODEL to the served model ID and optionally AI_TOKEN to a bearer token. Restart with `docker compose up -d`. The app adds /v1/chat/completions or /api/chat to the base URL. Use a protected network or HTTPS. Leaving AI_PROVIDER blank disables inference.

When configured, publishing one selected language queues a reader-only translation into the other. Select both human versions to skip inference. The original goes live first. The editor service retries failed work every 15 minutes even when your browser is closed. Open Editions and choose a story for status or a manual retry. Replacing or withdrawing a publication supersedes its queue entry. The editor database caches translated sections across retries and republication. It keeps the original drafts and downloaded HTML independent of machine translations.

The configured model receives the published title, text, genre, tags, kinks, content warnings and synopsis in sections. Ratings and author are copied. Readers see a confirmation before switching to the labeled machine translation. Translation quality and Markdown fidelity depend on the model. Reader requests never contact the model.

## Editor-only view history

Open Editions, select a story and expand the view count. Each successful story page request adds one to that story’s view count, including reloads. Known prefetch requests are skipped. The counter stores only the story ID, UTC minute start in Unix milliseconds and count. The editor displays local time and mounts this database read-only. The reader has no statistics endpoint. Keep proxy access logs disabled if you want to avoid separate identifying logs. On the Pi, a successful JavaScript view request counts as a page open. The editor synchronizes published editions from Gutenberg on startup, after publication changes and every five minutes in batches of up to 32. Only view counts, vote totals and the sync timestamp are cached per destination and edition. The editor reads this cache locally and checks it every minute while visible. A failed transfer preserves the last successful snapshot. Withdrawn stories keep their last cached history. Older hourly totals are labeled by hour. New opens use the reader server clock and display local hours and minutes. For Grafana, query view_events(viewed_at, story, count) read-only and sum count. Votes remain totals. Upgrade the editor first, then the receiver and feedback service together. No reader tokens or addresses are copied.

Before upgrading the editor, install the matching deploy/receive.py on the Pi. Apply the additive feedback_cache definition from schema.sql to the existing editor database as administrator and grant SELECT, INSERT and UPDATE on that table to the editor role. The old editor and single-story feedback operation remain compatible.

## Selection prompts

Select up to 16,000 characters, choose Local AI, enter an instruction and click Send selection. Only the selection and instruction accompany the fixed editing prompt and model settings. Review and edit the result before replacing text. Stories does not save prompts. The configured model server may log requests.

## Development

Use Node 24, Python 3 and Chromium. Run `make deps`, `npx playwright install chromium`, then `make check-local`. Set CHROMIUM to an existing browser executable if needed. `make fmt` formats sources. `make app-check` runs synthetic browser tests in Docker and builds the runtime. The Release workflow uses Tendstead build-tools to publish a versioned GHCR image.

For private loopback development run `npm run build && STORIES_PUBLISH=local npm start`. Open http://127.0.0.1:4179. This mode has no login. Test publishing writes to ~/.local/share/tendstead-stories/rehearsal. To inspect that directory locally run `PUBLIC_DIR="$HOME/.local/share/tendstead-stories/rehearsal" DATA_DIR="$HOME/.local/share/tendstead-stories" node shelf.js` and visit http://127.0.0.1:4180. Never proxy these development defaults.

## Optional static Pi target

The deploy directory contains a separate experimental Pi 1 bootstrap and static nginx reader. The boot image enables administrative SSH only. Provision TLS, reader passwords and a dedicated restricted upload user separately. The upload key must be restricted to the receive.py forced command with no forwarding or shell and pinned host keys. Set STORIES_PUBLISH=pi and STORIES_ORIGIN to the HTTPS reader origin, with upload_key and known_hosts in the editor data directory. The SSH target is stories-upload@gutenberg.local. Allow this account in sshd after provisioning. The static target rebuilds its index on each publish and withdrawal. Use deploy/stories-feedback.service with deploy/feedback.py for the Pi reader. Install feedback.py and actions.js under /usr/local/lib/stories. The service runs as stories-feedback with group www-data. Create a setgid directory /var/lib/stories-feedback owned by stories-feedback:stories-upload with mode 2750. The upload account reads the aggregate statistics through the forced receiver. Keep this database outside the web root and include it in private backups. The feedback process uses a Unix socket and nginx enforces authentication.

Use a separate setgid directory /var/lib/stories-auth owned by stories-upload:www-data with mode 2750. Initialize readers there with a reader account and a salted crypt hash, mode 0640. The editor’s Reader password dialog replaces that file over SSH through the same forced command. This grants the publishing key authority to rotate reader access. Passphrases accept 12–128 Unicode characters including spaces (511 UTF-8 bytes maximum). The optional seven-word generator runs in the browser. The Pi uses system libcrypt to hash the exact UTF-8 bytes. Store the new password separately. Changing it does not change editor credentials or revoke downloaded pages.

## Direct LAN HTTPS

For a standalone installation set both TLS_CERT_FILE and TLS_KEY_FILE to read-only mounted PEM paths in each service. Use a certificate covering the host in SITE_ORIGIN, include the exposed port in that origin, and bind the published port only to the intended LAN address. The runtime user (UID 1000) needs read access to these files and write access to its data directory. When these variables are absent, use TLS termination at the reverse proxy as described above. For Pi publishing, map gutenberg.local to a reserved LAN address with extra_hosts if multicast DNS is unavailable inside Docker.

## PostgreSQL editor storage

The editor supports a dedicated PostgreSQL database on an existing private Docker network. Apply schema.sql to the empty database as its administrator. Restrict database CONNECT and schema USAGE to the application role and administrators. Grant SELECT and INSERT on revisions, SELECT, INSERT and UPDATE on translated_parts and feedback_cache, and SELECT, INSERT, UPDATE and DELETE on editions, publications and translations. The runtime needs no DDL privileges.

Set STORIES_DB=postgres, PGHOST, PGPORT (default 5432), PGDATABASE, PGUSER and PGPASSWORD_FILE (a read-only password mount). Keep the data directory for the publisher’s SSH key and known_hosts. Run one editor replica. A configured PostgreSQL backend fails startup if unavailable. The reader keeps its independent SQLite feedback database.

Existing SQLite installations are not automatically imported. Stop writes, take a consistent snapshot, and transfer and verify any populated tables before switching. Keep the original file offline for rollback. After new writes, restoring an old SQLite snapshot alone would lose changes. Include the PostgreSQL database in ongoing backups.

Run make app-check to exercise a disposable PostgreSQL 18 instance, synthetic concurrent saves, translations, persistence across editor restarts and withdrawal.

### Optional passages

Select one or more paragraphs and choose **Kink block** (Ctrl/Command + Shift + J). Choose an existing kink or enter a new label. The reader lists the label in the overview and shows a closed disclosure in the story. Readers can continue past it or open it without JavaScript. The complete passage remains in the HTML and is accessible in the source. Use separate blocks without nesting. The inline spicy accent shortcut (Ctrl/Command + Shift + E) remains visible.

```markdown
:::kink Silk
Optional **formatted** paragraph.

Another paragraph.
:::
```

### Password-only Pi reader

Build the helper with Go 1.26.2 or newer. From deploy/login run `CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=6 go build -trimpath -o stories-login .` for a Pi 1. Install the executable at /usr/local/bin/stories-login, install deploy/stories-login.service under /etc/systemd/system and enable it before activating deploy/reader.conf. Keep the existing TLS and server name settings. nginx needs the auth_request module and the www-data group. Check nginx configuration before reloading. Update availability checks to expect a redirect to /login?next=/ on an anonymous GET to / and a working password form.

The service reads the existing reader SHA-512 crypt entry in /var/lib/stories-auth/readers. Changing it through the editor invalidates previous sessions. Browser sessions last up to 12 hours or up to 30 days when explicitly remembered. Sessions are held in memory and end on service restart. Use /logout on shared devices. The login page requires HTTPS with the original Host and Origin headers. Login attempts are rate limited.

Run `go test ./...` under deploy/login. From the project root run `BROWSER_CHECK=deploy/login-browser.mjs bash deploy/test-reader.sh` with nginx, OpenSSL, curl and Playwright Chromium installed. The test uses an isolated localhost TLS listener and synthetic credentials.

Track issues in [Tendstead Roadmap](https://github.com/tendstead/roadmap/issues) with the `stories` label. Run `make check-local` for local checks and `make app-check` for container and PostgreSQL checks.

### Optional editor metrics

Set TENDSTEAD_METRICS_ADDR to a private or loopback IPv4 address and port
to enable a separate Prometheus /metrics listener. Leave unset to disable.
Restrict this unauthenticated endpoint to the monitoring collector. Keep it
out of the public proxy. Request labels group routes into API and site
traffic without exposing story paths or query strings.
