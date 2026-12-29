<div align="center">
  <a href="https://waifu.best">
    <img src="https://waifu.best/logo.png" alt="Waifu API Logo" width="140" style="border-radius: 20px; box-shadow: 0 8px 30px rgba(0,0,0,0.12);">
  </a>

  <h1>Waifu API</h1>

  <p>
    <strong>The versatile waifu image provider.</strong><br>
    Access thousands of categorized anime-style images via a robust REST API or browse freely.
  </p>

  <p>
    <a href="https://waifu.best"><strong>Website</strong></a> •
    <a href="https://docs.waifu.best"><strong>Documentation</strong></a> •
    <a href="https://waifu.best/contact/"><strong>Support</strong></a>
  </p>

  <p>
    <a href="https://github.com/MaximilianGT500/waifu-api/releases/latest"><img src="https://img.shields.io/github/v/release/MaximilianGT500/waifu-api?style=flat-square&label=Release&color=7c3aed" alt="Latest release"></a>
    <a href="https://github.com/MaximilianGT500/waifu-api/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/MaximilianGT500/waifu-api/release.yml?branch=main&style=flat-square&label=Checks" alt="Checks"></a>
    <img src="https://img.shields.io/badge/Go-1.27+-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go">
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white" alt="React">
    <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
    <img src="https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL">
    <img src="https://img.shields.io/badge/Docusaurus-Docs-2ECC71?style=flat-square&logo=docusaurus&logoColor=white" alt="Docusaurus">
    <img src="https://img.shields.io/badge/Docker-Ready-blue?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  </p>
</div>

## 📖 About

Waifu API is an open-source waifu image platform: a searchable, taggable anime-image archive with
a full REST API, a moderation/review workflow, albums & favorites, Discord OAuth2 login and API keys.

The backend in [`backend/`](backend/) was **rewritten in Go** as a **wire-compatible drop-in
replacement** for the original ASP.NET Core implementation (which lives in git history): the React
frontend works against either implementation without any changes. Status codes, JSON field names,
error formats, review semantics and even the quirks of the old API are reproduced 1:1.

## ✨ Features

- 🖼️ **Extensive Archive** – thousands of high-quality anime-style images with a rich REST API.
- 🔍 **Advanced Filtering** – orientation, resolution, file size, NSFW toggle, GIFs, artists, tags,
  force-include/exclude specific files (all combinable, AND/NOT semantics).
- 🏷️ **Tags & Artists** – community-curated metadata with a full moderation review queue.
- 🃏 **Trading cards** – every image can be a card. A free pack every twelve hours holds five of them in five
  rarities, each with its print number. Collectors complete sets per tag, recycle duplicates into shards, craft the
  cards they miss, trade one for one and collect achievements. Packs are never sold; odds and limits are public.
- ⚔️ **Arena** – two images, one vote. The votes feed an Elo ranking that also sorts the gallery
  (`orderBy=Rating`), and the first ten votes of a day earn a bonus pack.
- 🔎 **Search by image** – upload, drop or paste a picture to find it in the gallery, also when it is smaller,
  recompressed or edited. The file is only compared, never stored.
- 🔔 **Following & For you** – follow tags and artists, see what is new since the last visit, and get suggestions
  based on your favorites.
- 📁 **Albums & Favorites** – organize collections and share an album with a link that can be turned off again;
  every account gets a default "Favorites" album.
- 🪪 **Public profiles** – off by default. A profile shows card statistics, achievements and a showcase of nine cards.
- 👤 **User Accounts** – Discord OAuth2 login, 7-day JWTs and long-lived API keys (`X-Api-Key`).
- 🛡️ **Moderation** – report system, review queues for uploads/edits/tags/artists, user ban & role management,
  site banner.
- 👯 **Duplicate Detection** – 64-bit perceptual hashing with Hamming-distance comparison (bit-exact port of the
  original `CoenM.ImageHash` algorithm, so hashes stay comparable across the rewrite).
- 📊 **Statistics** – public counters plus an admin dashboard (requests, top users, top uploaders, history).
- ⌨️ **Quick search & shortcuts** – <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>K</kbd> (or <kbd>/</kbd>) jumps to tags, artists,
  images by number and pages; <kbd>?</kbd> lists all keyboard shortcuts (page through the gallery with the arrow keys,
  step through the images of a list, full-screen viewer, slideshow, …).
- 🧩 **API snippets** – every gallery, album and image page shows the matching API request as URL, cURL,
  JavaScript or Python, with the active filters applied.
- 🔗 **Direct images** – `GET /images/random` redirects to a random image file and takes every gallery filter, so one
  address is enough for an `<img>` tag, a README, a stylesheet or a script. The playground and every gallery build it.
- 📦 **Ready-made images** – every release publishes signed images for `amd64` and `arm64`; `docker-compose.yml` and
  `.env` are all a server needs, and the API creates and updates its database tables itself.
- 🧪 **API playground** – `/playground`: click a request together (tags and artists to include or exclude, colour,
  size, order, paging), watch the URL and the code update live and send it to see status, timing, the rate limit and
  the JSON answer with image previews. The request lives in the URL, so it can be shared, and every gallery's API
  dialog opens its request in the playground.
- 🖼️ **Image pages** – previous/next through the whole result list an image was opened from (further pages load on
  the way), full-screen viewer with original-size zoom, a slideshow (3/5/10 s) and swiping on touch screens, share
  menu (link, image URL, copy the image itself, Markdown, BBCode, HTML, native share) and “More by this artist”.
- 🗂️ **Browsing** – artist pages (`/artists/{id}`, with profile links) and tag pages (`/tags/{slug}`, with the
  description), each with the full gallery and its filters; removable active-filter chips; saved searches (stored
  in the browser, also in the quick search); optional blurring of NSFW previews; “Recently viewed” and “Browse by
  tag” on the home page.
- 🧭 **Discovery** – “Trending this week” (favorites of the last seven days), search by dominant colour (swatches,
  any colour, adjustable closeness), upload-date filters, “Narrow down” chips with the most frequent tags and artists
  of the current results, “Looks alike” (perceptual-hash neighbours) and a colour palette (computed in the browser,
  each colour opens the colour search) on image pages, Atom feeds for any filter combination, “new since your last
  visit”, a *Card of the day* (the same card for everyone, dealt anew at midnight UTC) and “Browse by color” on the
  home page.
- 📐 **Gallery views** – binder pages or an endless grid, small, medium or large cards, and the last filters of the
  gallery remembered between visits (on by default, *View* menu); works for the gallery, albums, tag and artist
  pages.
- ☑️ **Bulk actions** – select several images (<kbd>X</kbd>, <kbd>Shift</kbd>-click for ranges) and favourite them,
  add them to or remove them from albums in one request, play them as a slideshow, copy a link to them or download
  them as a ZIP file (built in the browser, up to 60 images).
- 🙋 **Account page** – counters for uploads, favourites, albums, keys, requests, reports and submissions, all of
  your uploads including the pending ones, a JSON export of everything stored about the account and the data this
  browser keeps (recently viewed, saved searches, look, NSFW consent).
- 🎴 **Three designs** – the *Collector* design (binder pages with nine card pockets, holo cards, card detail
  pages), the *Manga* design (ink lines, screentone, hard shadows, speed lines, manga pages with a large panel,
  sound effects and speech-bubble notifications) and the previous *Classic* design; six accent colours, light, dark
  and *Midnight* mode (true black for OLED screens), and animations and effects can be switched off. First-time visitors
  pick their look on a welcome screen that points out that it can be changed at any time in the theme menu.
- ⚡ **Performance** – CDN integration with on-the-fly image resizing and single-image cache purging, short-lived
  in-memory caches for public lists with ETag/304 revalidation and cluster-wide invalidation, batched database
  queries, cached favourite counts, pre-ranked tag and artist lists, gzip-compressed API responses at the gateway,
  subsetted self-hosted fonts and responsive images. In the browser: the next gallery page and hovered
  images are fetched ahead of time, image pages open instantly from list data, filter inputs are debounced, the
  libraries live in long-cached vendor chunks and all assets are precompressed (gzip -9, served with `gzip_static`).
- 🔐 **Security** – hashed API keys, strict OAuth state nonce, database-authoritative roles & bans, per-IP rate
  limiting with trusted-proxy handling, decompression-bomb protection, Content-Security-Policy, configurable CORS
  (allowlist, optionally fully open) and security headers. See [Security](#-security).

## 🏗️ Architecture

| Component  | Technology | Description |
|------------|-----------|-------------|
| Backend    | **Go 1.27+** (net/http, pgx, aws-sdk-go-v2) | REST API, single static binary, stateless – runs as several instances |
| Gateway    | **nginx** | Load balancer in front of the API instances, the only published API port |
| Valkey     | **Valkey 9** | Shared rate-limit counters of all API instances (no persistence, restricted ACL user) |
| Frontend   | **React 19 + Vite 8 + Tailwind CSS 4** | SPA served by nginx, runtime config via `/config.js`, three designs (Collector with Zen Maru Gothic, Manga with Dela Gothic One and Zen Kaku Gothic New, Classic with M PLUS 1, all self-hosted) |
| Database   | **PostgreSQL 18** (pgvector image) | All data; EF-Core schema (PascalCase quoted identifiers) used as-is; also coordinates the instances (advisory locks) |
| Storage    | **Cloudflare R2** (S3-compatible) | Original images, public-read |
| CDN        | Cloudflare | `CDN_BASE_URL`, named replicas via `CDN_ENDPOINTS`, optional image resizing (`IMG_TRANSFORM_*`) |
| Auth       | Discord OAuth2 | JWT (7 days) + API keys (`X-Api-Key`) |
| Docs       | Docusaurus + OpenAPI | Static spec at [`openapi/WaifuApi.Web.json`](openapi/WaifuApi.Web.json), generated API reference |

The Go backend keeps the database schema of the .NET original (an existing database is taken over as it is), and every REST endpoint, DTO, status code and error string is mirrored – including
deliberately preserved quirks (e.g. `PATCH /users/{id}/albums/{albumId}` answering `200` with a
`null` body for unknown albums).

## 🚀 Getting Started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) & [Docker Compose](https://docs.docker.com/compose/install/)
- A [Discord Application](https://discord.com/developers/applications) (for authentication)
- An S3-compatible bucket (e.g. [Cloudflare R2](https://www.cloudflare.com/r2/))

### Production (docker compose)

1. **Download two files**
   ```bash
   mkdir waifu-api && cd waifu-api
   curl -fsSL -o docker-compose.yml https://github.com/MaximilianGT500/waifu-api/releases/latest/download/docker-compose.yml
   curl -fsSL -o .env https://github.com/MaximilianGT500/waifu-api/releases/latest/download/env.example
   ```
2. **Fill in `.env`** (see [Configuration](#-configuration))
   ```bash
   openssl rand -base64 48   # use the output as JWT_KEY
   openssl rand -hex 24      # use the output as VALKEY_PASSWORD
   ```
   The backend refuses to start without a real `JWT_KEY`; docker compose refuses to start without `VALKEY_PASSWORD`.
3. **Launch**
   ```bash
   docker compose up -d
   ```
   Services: API gateway (`BACKEND_PORT`, default `:8000`) in front of `BACKEND_REPLICAS` API instances
   (default 2), frontend (`FRONTEND_PORT`, `:8001`), docs (`DOCS_PORT`, `:8002`), PostgreSQL and Valkey
   (internal only). The API creates the database tables on its first start. Put a TLS-terminating reverse proxy in
   front of the services and list its address in `TRUSTED_PROXIES` if it is not on a private network.

**Update:** set the new `VERSION` in `.env`, then `docker compose pull && docker compose up -d`. Schema changes are applied
on start by one instance while the others wait; back up the database first
(`docker compose exec db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup.sql`).

**Your own changes:** clone the repository and run `docker compose up -d --build`; it builds the same images locally.

| Image | Tags |
|-------|------|
| `ghcr.io/maximiliangt500/waifu-api-backend`, `-gateway`, `-frontend`, `-docs` | `11.0.0` (never moves), `11.0`, `11`, `latest`, `main` (last push), `sha-<commit>` |

### Commands of the API image

`docker compose run --rm backend <command>`:

| Command | Description |
|---------|-------------|
| `serve` | Start the API (default) |
| `migrate` | Apply pending schema changes and exit; needed on updates if `DATABASE_AUTO_MIGRATE=false` |
| `healthcheck` | Ask the running API for its health (used by the container health check) |
| `version` | Print the version |

### Local development

```bash
# Database only (Docker)
docker compose up -d db

# Backend (Go 1.27+). Without REDIS_URL every instance keeps its own rate limits – fine for one instance.
cd backend
go run ./cmd/server -env ../.env -addr :8080

# Frontend (Node 22.22+; the Docker images use Node 26)
cd frontend
npm install
npm run dev        # http://localhost:5173, proxies /api to localhost:8080 (override: VITE_DEV_API_PROXY)

# Docs (Node 22.22+)
cd docs
npm install
npm run gen-api-docs   # generate the API reference from the OpenAPI spec (once)
npm run start          # http://localhost:3000
```

For local development set `DISCORD_REDIRECT_URI` and `VITE_DISCORD_REDIRECT_URI` to
`http://localhost:5173/auth/callback` and register that URI in the Discord developer portal.

## ⚙️ Configuration

All configuration lives in **one** `.env` file at the repository root (flat keys, shared by the
backend, frontend and docker-compose). See [`.env.example`](.env.example) for the complete,
commented template.

| Section | Keys | Description |
|---------|------|-------------|
| Release | `VERSION`, `IMAGE_PREFIX` | Image tag and registry used by docker compose |
| Ports | `BACKEND_PORT`, `FRONTEND_PORT`, `DOCS_PORT` | Host ports |
| Database | `POSTGRES_USER/PASSWORD/DB/HOST/PORT`, `POSTGRES_SSLMODE`, `POSTGRES_MAX_CONNS`, `POSTGRES_STATEMENT_TIMEOUT_MS`, `DATABASE_AUTO_MIGRATE` | PostgreSQL connection, automatic schema changes |
| URLs | `API_BASE_URL`, `FRONTEND_URL`, `DOCS_URL`, `STATUS_URL` | Public endpoints |
| Discord | `DISCORD_CLIENT_ID/SECRET/REDIRECT_URI/SERVER_URL` | OAuth2 credentials |
| JWT | `JWT_KEY` (≥32 random chars), `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_LIFETIME_HOURS` | Token signing/validation |
| Storage | `S3_ACCESS_KEY/SECRET_KEY/SERVICE_URL/REGION/BUCKET_NAME/FORCE_PATH_STYLE/VERIFY_SSL` | Cloudflare R2 |
| CDN | `CDN_BASE_URL`, `CDN_ENDPOINTS`, `CLOUDFLARE_ZONE_ID/API_TOKEN` | Primary and replicated image URLs, browser-selectable CDN endpoints and cache purging |
| Review | `REVIEW_*` | Review requirements & per-type role bypasses (`"None"` = no bypass) |
| Permissions | `PERMISSIONS_*` | Minimum roles for uploads/edits/banner |
| Trading cards | `CARDS_ENABLED`, `CARDS_PACK_INTERVAL_MINUTES`, `CARDS_MAX_STORED_PACKS`, `CARDS_MAX_TRADE_OFFERS_PER_USER`, `ARENA_DAILY_GOAL` | The game on or off, pack timer, offers, bonus pack |
| Limits | `IMAGE_*`, `*_DEFAULT_PAGE_SIZE`, `*_MAX_PAGE_SIZE`, `MAX_PAGE_SIZE_LIMIT`, `MAX_FILTER_VALUES`, `*_MAX_PER_USER` | Upload/pagination/quota limits |
| Network | `RATE_LIMIT_*`, `TRUSTED_PROXIES`, `REAL_IP_HEADER`, `HSTS_MAX_AGE`, `CORS_*` | Rate limiting, client IPs behind proxies, CORS |
| Cluster | `BACKEND_REPLICAS`, `GATEWAY_MAX_BODY_SIZE`, `GATEWAY_MAX_CONNECTIONS_PER_CLIENT`, `VALKEY_PASSWORD`, `REDIS_URL`, `REDIS_KEY_PREFIX`, `REDIS_TIMEOUT_MS`, `CLUSTER_LOCK_CONNECTIONS`, `SHUTDOWN_DRAIN_DELAY_SECONDS`, `INSTANCE_ID` | Several API instances (see [Scaling](#-scaling)) |
| Cache | `PUBLIC_CACHE_TTL_SECONDS` | Lifetime of the per-instance caches for public lists (default 30, `0` disables them) |
| Frontend | `VITE_*`, `CSP_CONNECT_SRC`, `CSP_IMG_SRC` | Client config (links, titles, Discord client id) and extra CSP sources |

The backend fails fast at startup when a required setting is missing, a URL is not an absolute http(s) URL,
`JWT_KEY` is too short or still the example placeholder (generate one with `openssl rand -base64 48`) or the
Valkey password is still the example value.

Set `CDN_ENDPOINTS` to a semicolon-separated list of `name|Display Name|Base URL` entries to expose
replicated image CDNs in the API and let visitors choose one from the appearance menu or
**Account → This browser**. The stable lowercase `name` becomes the `url_<name>` property in image
responses; `CDN_BASE_URL` stays in `url` and is included as the first frontend option. For example:

```dotenv
VITE_CDN_PRIMARY_LABEL=Global CDN
CDN_ENDPOINTS=aws|AWS US East|https://cdn-aws.example.com;gcore|Gcore Europe|https://cdn-gcore.example.com
```

An image can then include `url`, `url_aws` and `url_gcore`. The display name and URL are configurable;
the endpoint name is used as the JSON field suffix. A visitor's CDN choice is saved only in their browser.
The app maps image requests from `CDN_BASE_URL` to the chosen endpoint; API requests keep using `API_BASE_URL`.

## 📈 Scaling

The API instances are stateless and interchangeable; `docker compose` starts `BACKEND_REPLICAS` of them behind
the nginx gateway (`deploy/gateway/default.conf.template`). It spreads requests over the instances, skips an
instance that fails and re-resolves the instances when you scale (`docker compose up -d --scale backend=4`).

- **Client addresses** are decided once, at the gateway: `TRUSTED_PROXIES` and `REAL_IP_HEADER` from `.env`
  configure it (`deploy/gateway/entrypoint.sh`), it forwards exactly one address in `X-Forwarded-For` and
  `X-Real-IP` and drops `True-Client-IP` and `Forwarded` sent by clients (`CF-Connecting-IP` reaches the API at
  most as a hint for its configuration warning, never as the address); the API instances only trust the gateway. If clients can reach the gateway port directly, list only your edge (e.g. the Cloudflare ranges)
  in `TRUSTED_PROXIES`; if your reverse proxy runs on the same host, publish the port on `127.0.0.1` only.
- **Rate limits** are shared through Valkey (`REDIS_URL`): one atomic script per request, so a client gets the
  same budget no matter which instance answers. If Valkey does not answer within `REDIS_TIMEOUT_MS`, the instance
  limits locally for a few seconds instead of failing requests. Without `REDIS_URL` every instance limits on its
  own.
- **Coordination** runs through PostgreSQL advisory locks on a small dedicated pool per instance
  (`CLUSTER_LOCK_CONNECTIONS`): uploads, file replacements and deferred storage deletes of the same image never
  interleave across instances, and exactly one instance (elected through a lock that is released automatically
  if it dies) runs the daily cleanup jobs. Size PostgreSQL for `instances × (POSTGRES_MAX_CONNS +
  CLUSTER_LOCK_CONNECTIONS)` connections.
- **Statistics** are buffered per instance and flushed as increments every 10 s, so instances never overwrite each
  other's counts.
- **Caches** for public lists (image lists, tag and artist counts) live in each instance for at most
  `PUBLIC_CACHE_TTL_SECONDS`. A write clears them at once on the instance that handled it and is announced
  through Valkey (two small keys below `REDIS_KEY_PREFIX`, read with `GET`/`SET`, which the compose ACL already
  allows), so the other instances follow within about a second; without Valkey they follow within the TTL. Rows
  from a cached list are rechecked against the filter before they are served, so deleted, rejected or changed
  images never come out of a cache. Responses for anonymous requests carry an `ETag` and answer
  `If-None-Match` with `304`.
- **Rolling restarts:** on `SIGTERM` an instance first reports `503` on `/readyz` for
  `SHUTDOWN_DRAIN_DELAY_SECONDS`, then drains in-flight requests; `stop_grace_period` covers all phases.
- **Without docker compose** use any load balancer, point every instance at the same database and Valkey
  (`rediss://` for TLS) and give each a distinct `INSTANCE_ID` (shown in logs and database sessions).

## 🎨 Frontend designs

The frontend ships two builds from one Vite project: `index.html` (*Collector* and *Manga*) and `classic.html`
(*Classic*, the previous design, kept in `frontend/src/classic/`). Both use the same API client, contexts, hooks
and utilities; only components, pages and styles differ, and each page loads only its own CSS and JavaScript.

- *Manga* is a second skin of the Collector build: `public/init.js` sets `html[data-design="manga"]` before the first
  paint and `src/manga.css` restyles the same components (ink outlines, screentone backgrounds, hard offset
  shadows, speed lines instead of the holo foil, Dela Gothic One and Zen Kaku Gothic New, self-hosted and only
  downloaded when the design is active). Switching between Collector and Manga happens without a reload.
  Every full gallery page is laid out like a manga page (the first or fifth card as a 2×2 panel), “Draw a card” and
  favouriting show a sound effect (only with animations and effects on), and notifications are speech bubbles.
- Manga is tuned for smooth rendering: the speed lines are a pre-rendered image moved with `transform` instead of
  repainted gradients, the screentone sits on one fixed background layer, cards are not lazily rendered and images
  appear without a fade. In headless Chrome this cut the raster work while hovering cards by about 90 % and the
  main-thread work while scrolling and loading a 60-image page by about a third compared with the first Manga
  version. The holo variables are registered with `@property … inherits: false`, so pointer moves only restyle
  the elements that use them (both designs).
- The theme menu (sun/moon button) has a **Design** group. Picking a design sets the cookie
  `waifu_design=collector|manga|classic` (one year, `SameSite=Lax`, `Secure` on HTTPS); switching to or from
  Classic reloads the page.
- **Welcome screen:** on the first visit (not for bots, not on the login callback and legal pages) a dialog shows
  live previews of the three designs, colour mode and accent colour, with a note that all of it can be changed at
  any time in the theme menu. After closing it, a hint points at the sun/moon button (in Classic a notification);
  the dialog can be opened again from the account page and the quick search. Its state is the `localStorage` key
  `welcome-done`.
- All designs use the same accent colours; the Collector design adds the binder layout, cards and the holo
  effects, the Manga design draws them in ink.
- **Accent colours:** the menu offers six presets – Violet (default, the colour of the previous design), Pink,
  Orange, Green, Blue and Mono. A preset sets `html[data-accent]`; both stylesheets define the accent, its text
  shade, the accent button, focus rings, charts and the “Waifu” gradient per preset for light and dark mode (all
  combinations meet WCAG AA). The choice is stored in `localStorage` and applied by `public/init.js` before the
  first paint. New presets need an entry in `src/utils/accent.ts`, `public/init.js` and both `index.css` files.
- **Colour modes:** Light, Dark, *Midnight* and System. Midnight keeps the dark colours but paints the page, sheets
  and panels true black (`#000`) and separates surfaces with hairlines instead of shadows, which saves power on OLED
  screens. It sets `html.dark.midnight`, so every `dark:` style still applies and the accent presets work unchanged;
  all three designs support it (`index.css`, `manga.css`, `classic/index.css`). `public/init.js` applies it before
  the first paint and sets `theme-color` to black.
- The same menu has an **Animations and effects** switch (holo sheen, tilt, card flip, animations, transitions,
  background blur). It is stored in `localStorage` and applied by `public/init.js` before the first paint; without a
  choice it follows `prefers-reduced-motion`. In CSS the state is `html[data-motion="off"]`, and the Tailwind
  variants `motion-safe:`/`motion-reduce:` follow it.
- `frontend/nginx.conf` maps the cookie to the document it serves for every SPA route; the documents are sent with
  `Cache-Control: no-cache, private` and `Vary: Cookie`, so shared caches never mix them up. Do not let a CDN cache
  HTML from the frontend container.
- `npm run dev` and `npm run preview` honour the cookie as well.
- The cookie and the `localStorage` keys are described on the privacy page of both builds. The cookie is only set
  after a visitor picks a design.
- Trading cards, the arena, collector profiles, “For you” and the search by image live in the Collector build
  (Collector and Manga; `src/cards.css`, `src/pages/cards/`). Classic shows shared albums and explains the rest.
- Quick search, keyboard shortcuts, the active-filter bar, saved searches, API snippets, the API playground, gallery
  views, artist and tag pages, the full-screen viewer with slideshow, previous/next navigation, related images, the
  card of the day, NSFW blurring and “Recently viewed” are part of the Collector design (Classic's `/playground`
  route explains where the playground lives and offers the switch); the shared performance work (debounced filters, lazily resolved filter names,
  next-page prefetching, subsetted fonts) benefits both.
- **Fonts:** the build writes the hashed file names of each design's first-paint fonts into a
  `<meta name="font-preload">` tag, and `public/init.js` preloads only the fonts of the active design (Collector,
  Manga or Classic), so text does not jump when the fonts arrive.
- The menu's **Blur NSFW previews** switch is stored in `localStorage` and applied by `public/init.js` before the
  first paint (`html[data-blur-nsfw]`); cards, related images and “Recently viewed” mark NSFW previews with
  `data-nsfw`.

## 🔑 Setting up an admin user

1. Log in once on the website with your Discord account (creates the user row).
2. Promote in the database:
   ```sql
   UPDATE public."Users" SET "Role" = 3 WHERE "DiscordId" = '<YOUR_DISCORD_ID>';
   ```
   Roles: `0` User, `1` TrustedUser, `2` Moderator, `3` Admin.
3. Reload the page – the API reads roles (and bans) from the database on every request, so the new role is
   active immediately; no new login is needed.

## 📚 Documentation

- **Documentation**: [`docs/`](docs/) (Docusaurus) – getting started, authentication, tags, versioning,
  terms of service and a fully generated API reference from the OpenAPI spec at
  [`openapi/WaifuApi.Web.json`](openapi/WaifuApi.Web.json).
- Regenerate API docs after spec changes: `cd docs && npm run gen-api-docs`.

## 🌐 API Overview

Base path is configurable via `API_BASE_PATH` (default `/`). JSON is `camelCase`, enums are strings,
dates are ISO 8601 UTC, errors are RFC 9457 `application/problem+json`.

| Area | Endpoints |
|------|-----------|
| Auth | `POST /auth/discord`, `GET|POST /auth/api-keys`, `PATCH|DELETE /auth/api-keys/{id}` |
| Images | `GET /images`, `GET /images/{id}`, `POST /images/upload`, `PATCH|DELETE /images/{id}` |
| Direct images | `GET /images/random` (redirect to an image file; all filters plus `size` and `cdn`) |
| Discovery | `GET /images/facets` (tag/artist counts of a search), `GET /images/feed` (Atom), `GET /images/{id}/similar` |
| Tags / Artists | `GET|POST /tags[/{id}|/by-slug/{slug}]`, `PATCH|DELETE /tags/{id}` (+ `/artists` analog) |
| Review | `POST /review/tasks`, `GET /review/tasks[/{id}]`, `PATCH …/{id}`, `…/approve`, `…/reject`, `…/cancel` |
| Search by image | `POST /images/search` (multipart, no login) |
| Cards | `GET /packs`, `GET /packs/rules`, `POST /packs/open`, `GET /cards[/{id}|/summary|/sets]`, `POST /cards/recycle`, `POST /cards/craft`, `GET /images/{id}/card` |
| Trades | `GET|POST /trades`, `DELETE /trades/{id}`, `POST /trades/{id}/accept` |
| Arena | `GET /arena/pair`, `POST /arena/votes`, `GET /arena/leaderboard` |
| Profiles | `GET /profiles[/{id}]`, `GET|PUT /users/me/profile` |
| Following | `GET /users/me/follows`, `PUT|DELETE /users/me/follows/{tags|artists}/{id}`, `GET /users/me/following/images`, `POST /users/me/following/seen`, `GET /images/recommended` |
| Shared albums | `GET|PUT|DELETE /users/{userId}/albums/{albumId}/share`, `GET /shared/{token}[/images]` |
| Albums | `/users/{userId}/albums` + `/{albumId}[/images[/{imageId}]]` (`me`, `favorites` aliases), `PATCH …/images` (batch) |
| Account | `GET /users/me`, `GET /users/me/summary`, `GET /users/me/export` |
| Reports | `POST /reports`, `GET /reports`, `PATCH /reports/{id}` + `/validate`, `/reject`, `/cancel` |
| Banner | `GET /banner`, `GET|PUT /banner/settings` |
| Stats | `GET /stats/public`, `GET /stats/admin` (admin), `GET /version` |
| Storage Diff | `GET /storage-diff`, `DELETE /storage-diff/s3`, `DELETE /storage-diff/db` (admin) |

Authentication: `Authorization: Bearer <JWT>` or the `X-Api-Key` header. Anonymous access is
available for browsing (images, tags, artists, shared albums, the arena ranking, public profiles, public stats, banner)
and for the search by image.

`GET /images` (and the facets and feed endpoints) also accept `orderBy=Trending`, `orderBy=Rating`, `color=#RRGGBB` with
`colorTolerance` (1–100, default 15), `uploadedAfter`/`uploadedBefore` (RFC 3339 or `YYYY-MM-DD`) and, for signed-in
users, `mine=true`.

## 🔐 Security

**Authentication & authorization**
- Roles and bans are read from the database on every request: promotions, demotions and bans take effect
  immediately, also for JWTs issued earlier. If the database is unavailable, authenticated requests fail closed
  (`503`) instead of skipping the ban check.
- JWTs are validated with pinned HMAC algorithms, issuer, audience, `exp`/`nbf` and a bounded token size
  (`golang-jwt` v5.4, CVE-2025-30204 fixed). Lifetime: `JWT_LIFETIME_HOURS`.
- API keys are stored as SHA-256 hashes and shown only once. An API key can list and revoke keys, but creating or
  changing keys, changing roles or bans and deleting files through the storage diff require a website session –
  also for administrators – so a leaked key cannot be turned into lasting access. Per-user key limit.
- Discord login: strict, single-use OAuth `state` nonce (valid for 10 minutes in this browser, so a login that
  returns in another tab works), safe same-origin redirects after login, banned accounts are rejected at login.

**Input handling & content**
- Uploads: the real format is detected from the content (JPEG, PNG, GIF, WebP); file extension and MIME type
  are never taken from the client. Metadata is removed losslessly before the file is stored (EXIF including GPS
  and camera data – only the orientation is kept –, XMP, IPTC, comments, PNG text chunks, data after the image);
  the pixels stay identical. Image dimensions and the expected decoder memory are checked from the header
  *before* decoding (decompression-bomb protection, `IMAGE_MAX_PIXELS`, `IMAGE_MAX_DECODE_MB`, at most 32 JPEG
  scans), decoding runs in a bounded worker pool.
- The file is stored outside the database transaction; if the image is removed meanwhile, the upload answers
  `409` and the stored file is deleted again. Failed storage deletes are retried in the background.
- User-supplied links (image sources, artist profiles) must be absolute http(s) URLs – on the server and when
  rendering (`javascript:` links cannot be stored or rendered).
- Visibility rules are enforced everywhere: pending content is only visible to its creator and moderators,
  albums only to their owner (fixes an IDOR on album contents) or, once shared, to anyone who has the link
  (128 random bits; the owner is not named); the duplicate check names an existing image only
  if the caller may see it. Each user can have at most `REVIEW_MAX_PENDING_SUBMISSIONS_PER_USER` new tags,
  artists and uploads waiting for review.
- Review/report state changes are atomic (row locks, advisory locks) – no double approvals, no deletion of
  already accepted content through stale review tasks.
- Internal errors never leak database details; every response carries an `X-Request-Id`.

**Abuse protection**
- Per-IP token-bucket rate limiting with stricter limits for login and uploads (`RATE_LIMIT_*`), shared by all
  API instances through Valkey, IPv6 grouped per /64, bounded memory. `X-RateLimit-Limit` /
  `X-RateLimit-Remaining` and `Retry-After` headers.
- `X-Forwarded-For` / `X-Forwarded-Proto` are only trusted from `TRUSTED_PROXIES` (optionally a single
  `REAL_IP_HEADER` such as `CF-Connecting-IP`), so clients cannot spoof their IP to evade limits.
  **Behind Cloudflare** set `REAL_IP_HEADER=CF-Connecting-IP` and add the Cloudflare ranges (or your reverse
  proxy) to `TRUSTED_PROXIES`; otherwise all visitors share the limit of the edge address (the API logs a hint).
- Hard caps on page sizes (`MAX_PAGE_SIZE_LIMIT`), filter values (`MAX_FILTER_VALUES`), request bodies, header
  size, statement timeouts and per-user quotas (albums, API keys, pending reports and submissions).
- Gateway: request bodies above 1 MB only for image uploads, file replacements and the search by image (`GATEWAY_MAX_BODY_SIZE`),
  concurrent requests per client (`GATEWAY_MAX_CONNECTIONS_PER_CLIENT`), buffered bodies capped in memory; its own
  `413`/`429` answers use the API's problem-details format.

- Trading cards: packs are drawn on the server, and every change of a collection runs in one transaction with
  row locks, so a pack cannot be opened and a card cannot be traded twice. Arena votes only count for the pair the
  server dealt.
- Search by image: same decoder limits and rate limit as uploads.

**Transport & browser**
- API: `nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, restrictive CSP, HSTS for HTTPS
  requests; the Scalar docs page is pinned to a fixed version with Subresource Integrity.
- Frontend (nginx): a Content-Security-Policy generated at container start (`script-src 'self'`, API and CDN
  as the only connect targets), HSTS behind HTTPS proxies, no inline scripts, immutable caching for hashed assets
  (error responses are never cached).
- Frontend routes accept only numeric IDs and the API client refuses paths with `..`, `?`, `#` or `\`, so a
  crafted link cannot redirect an admin's click to another endpoint (client-side path traversal).
- CORS restricted to `FRONTEND_URL` (+ `CORS_EXTRA_ORIGINS`); `CORS_ALLOW_ALL=true` opens it completely.
- Containers: non-root API user, read-only root filesystems for the API, gateway and Valkey,
  `no-new-privileges`, separate networks (PostgreSQL and Valkey only reachable from the API instances, no internet
  access; frontend and docs cannot reach the API containers), current base images (Go 1.27, Node 26, nginx stable);
  npm packages are installed with `--ignore-scripts`. The backend's image is built from scratch: it holds the static
  binary with its time zone data, the CA bundle and the OpenAPI file, no shell and no packages. The nginx images
  install the current Alpine packages on every build, because fixes often reach the package mirror before the base
  image.
- CI: third-party actions pinned to commit SHAs (kept current by Dependabot), least-privilege permissions; image
  tags `latest`, `X` and `X.Y` move only with releases (never backwards); images carry a signed statement of origin and
  a list of their contents (see [SECURITY.md](SECURITY.md)).

## 🔄 .NET → Go compatibility

The Go backend reproduces the .NET API exactly, including its historical quirks:

- `GET /images` defaults to `pageSize=1` (the frontend always sends an explicit size).
- `DELETE /auth/api-keys/{id}` is idempotent (204 even for unknown ids).
- `PATCH /users/{userId}/albums/{albumId}` on an unknown album answers `200` with a `null` body.
- Album image lists ignore `includeMyPending`; `uploaderId` filters are silently dropped for non-mods.
- `GET /artists/by-name/{name}` compares case-sensitively.
- API-key 401/403 challenges use PascalCase keys; JWT challenges return an empty body with
  `WWW-Authenticate`.
- `perceptualHash` values (including the byte order of the stored `bit(64)` column) are fully
  interchangeable with the old backend.

Deliberate differences (documented in [`.env.example`](.env.example)):

- **Rate limiting** (per-IP token bucket, configurable) – the .NET backend had none.
- **CORS allowlist** (configurable; `CORS_ALLOW_ALL=true` opens it completely) instead
  of `AllowAnyOrigin`.
- **Security limits**: page sizes are capped (`MAX_PAGE_SIZE_LIMIT`, default 500), multi-value filters accept at
  most `MAX_FILTER_VALUES` (default 50) values, API keys cannot create or modify API keys, roles/bans apply
  immediately.
- Additional endpoints: `GET /healthz` (container health check) and static `/openapi/v1.json` + `/scalar`;
  `GET /users/me/permissions` additionally returns the upload limits.

## 🧪 Development

```bash
# Backend: build, vet & test (Go 1.27+). Integration tests need PostgreSQL, the cluster tests Valkey/Redis:
cd backend && go build ./... && go vet ./...
WAIFU_TEST_DATABASE_URL="postgres://postgres@localhost:5432/postgres?sslmode=disable" \
WAIFU_TEST_REDIS_URL="redis://localhost:6379/0" go test -race ./...

# Frontend: lint (oxlint), tests, type check and production build
cd frontend && npm install && npm run lint && npm test && npm run build

# Docs: build
cd docs && npm install && npm run build
```

The complete stack from freshly built images, on ports 18000–18002 and with an empty database:

```bash
TAGS=smoke VERSION=$(cat VERSION) docker buildx bake -f docker-bake.hcl --load
VERSION=smoke bash scripts/smoke.sh
```

More in [CONTRIBUTING.md](CONTRIBUTING.md); changes to the database go into `backend/internal/migrate/sql`.

## 🚢 Releases

```bash
node scripts/version.mjs set 11.1.0   # writes the version everywhere and starts a section in CHANGELOG.md
```

Write the notes in [CHANGELOG.md](CHANGELOG.md), commit and push to `main`. The rest is automatic:

| Workflow | When | What |
|----------|------|------|
| [Release](.github/workflows/release.yml) | Push to `main` | Runs all checks, publishes the four images for `amd64` and `arm64` and, if `VERSION` is new, creates the tag and the GitHub release with notes, `docker-compose.yml`, `env.example`, `openapi.json` and checksums |
| [CI](.github/workflows/ci.yml) | Pull requests | Tests of API and website, version check, linting and a start of the complete stack |
| [CodeQL](.github/workflows/codeql.yml) | Push, pull request, weekly | Code analysis for Go, TypeScript and the workflows |
| [Security scan](.github/workflows/security.yml) | Weekly | Known vulnerabilities in dependencies and published images |

First run in a new fork: enable workflows in the *Actions* tab. After the first release, set the four packages to
public (GitHub → *Packages* → package → *Package settings*), otherwise downloading them requires a login.

## 📄 License

This project is licensed under the [MIT License](LICENSE).
