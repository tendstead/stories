# Tendstead Stories

A single-author Markdown studio and a separate, password-protected reading room. Both use the Tendstead UI shell. Each language has its own text, notes and story details. The NAS runs both services. Only the reader needs to be reachable by guests.

## NAS setup

Use an amd64 Docker host with Compose and an HTTPS reverse proxy. Copy compose.yaml to a private directory. In that directory create a mode 0600 file named .env with these variables. Supply different random passwords (at least 20 characters each, for example generated twice with `openssl rand -hex 32`).

```dotenv
EDITOR_ORIGIN=https://write.example.org
READER_ORIGIN=https://read.example.org
EDITOR_PASSWORD=
READER_PASSWORD=
STORIES_VERSION=0.2.0
```

Run `docker compose pull && docker compose up -d`. For a source build, clone this repository, run `make build`, then `docker tag stories:local ghcr.io/tendstead/stories:0.2.0` and `docker compose up -d --pull never`.

* Proxy the editor origin to loopback port 4179. Keep it private on your LAN or VPN. Sign in as **editor**.
* Proxy the reader origin to loopback port 4180. Sign in as **reader**. Everyone with this password sees every published story.
* Use distinct HTTPS origins without trailing slashes. Preserve Host, Origin and Authorization headers. Terminate TLS at the proxy, disable caching, limit request rates and keep access logs private. Do not expose the HTTP ports directly. For a containerized proxy, use a shared private Docker network with separate upstreams instead of host loopback.
* Both services use HTTP Basic authentication. For shared devices use a private browser window and close it afterwards. Credentials are visible to host administrators. For file-based secrets replace SITE_PASSWORD with SITE_PASSWORD_FILE pointing to a mounted secret.
* Stop both services before backing up the library, published, views and feedback volumes together. Protect these backups and .env separately. Drafts and old revisions are stored in plaintext on disk. The reader has read-only access to published pages and its own writable feedback database. It cannot mount the draft library through this Compose configuration.

## Writing and publishing

Open New story. Choose EN or DE, write and wait for Saved. Reopen the library on another device to pick up saved changes. Concurrent edits trigger a conflict with a save-as-copy option. History restores both translations as a new revision. Unsubmitted edits need a working connection to save.

Use Markdown headings, **bold**, *italic*, lists and quotes. Use `++underline++`, `==highlight==` and `::spicy passage::` for accents. Raw HTML, remote media and links are disabled. Story details include a synopsis, author, genre, comma-separated tags and optional 0–5 flame and gem ratings.

Select text and choose Comment to add a private note. Click its quote to select the passage or resolve the note. Earlier revisions retain resolved notes. Changed or ambiguous passages may require reselecting the quote.

Save edition freezes selected complete languages. Open Editions, check the preview and confirm Publish to reader. Later draft changes remain private until you update the edition and publish again. Withdraw removes the reader page. Downloaded copies cannot be recalled. HTML and print views exclude editorial notes.

The reader index lists published titles, languages and vote counts. Use your browser’s bookmark feature to save a story URL. Each vote uses a separate random browser token per story, hashed on the server. Tap again to remove a vote. Clearing storage permits another vote. Votes are informal feedback, not verified unique people. No public comment box is provided.

## Optional local inference

Set AI_PROVIDER to llama (llama.cpp) or ollama, AI_URL to the trusted model server base URL reachable from the editor container, AI_MODEL to the served model ID and optionally AI_TOKEN to a bearer token. Restart with `docker compose up -d`. The app adds /v1/chat/completions or /api/chat to the base URL. Use a protected network or HTTPS. Leaving AI_PROVIDER blank disables inference.

When configured, publishing one selected language queues a reader-only translation into the other. Select both human versions to skip inference. The original goes live first. The editor service retries failed work every 15 minutes even when your browser is closed. Open Editions and choose a story for status or a manual retry. Replacing or withdrawing a publication supersedes its queue entry. The editor database caches translated sections across retries and republication. It keeps the original drafts and downloaded HTML independent of machine translations.

The configured model receives the published title, text, genre, tags and synopsis in sections. Ratings and author are copied. Readers see a confirmation before switching to the labeled machine translation. Translation quality and Markdown fidelity depend on the model. Reader requests never contact the model.

## Editor-only view history

Open Editions, select a story and expand the view count. Each successful story page request adds one to that story’s hourly count, including reloads. Known prefetch requests are skipped. The counter stores only the story ID, UTC hour and count. The editor displays local time and mounts this database read-only. The reader has no statistics endpoint. Keep proxy access logs disabled if you want to avoid separate identifying logs. The standalone Pi nginx target has no view counter.

## Selection prompts

Select up to 16,000 characters, choose Local AI, enter an instruction and click Send selection. Only the selection and instruction accompany the fixed editing prompt and model settings. Review and edit the result before replacing text. Stories does not save prompts. The configured model server may log requests.

## Development

Use Node 24, Python 3 and Chromium. Run `make deps`, `npx playwright install chromium`, then `make check-local`. Set CHROMIUM to an existing browser executable if needed. `make fmt` formats sources. `make app-check` runs synthetic browser tests in Docker and builds the runtime. The Release workflow uses Tendstead build-tools to publish a versioned GHCR image.

For private loopback development run `npm run build && STORIES_PUBLISH=local npm start`. Open http://127.0.0.1:4179. This mode has no login. Test publishing writes to ~/.local/share/tendstead-stories/rehearsal. To inspect that directory locally run `PUBLIC_DIR="$HOME/.local/share/tendstead-stories/rehearsal" DATA_DIR="$HOME/.local/share/tendstead-stories" node shelf.js` and visit http://127.0.0.1:4180. Never proxy these development defaults.

## Optional static Pi target

The deploy directory contains a separate experimental Pi 1 bootstrap and static nginx reader. The boot image enables administrative SSH only. Provision TLS, reader passwords and a dedicated restricted upload user separately. The upload key must be restricted to the receive.py forced command with no forwarding or shell and pinned host keys. Set STORIES_PUBLISH=pi and STORIES_ORIGIN to the HTTPS reader origin, with upload_key and known_hosts in the editor data directory. The SSH target is stories-upload@gutenberg.local. Allow this account in sshd after provisioning. The static target rebuilds its index on each publish and withdrawal. Search, votes and view statistics require the NAS reader.

## Direct LAN HTTPS

For a standalone installation set both TLS_CERT_FILE and TLS_KEY_FILE to read-only mounted PEM paths in each service. Use a certificate covering the host in SITE_ORIGIN, include the exposed port in that origin, and bind the published port only to the intended LAN address. The runtime user (UID 1000) needs read access to these files and write access to its data directory. When these variables are absent, use TLS termination at the reverse proxy as described above. For Pi publishing, map gutenberg.local to a reserved LAN address with extra_hosts if multicast DNS is unavailable inside Docker.
