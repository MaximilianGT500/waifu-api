# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

For older changes see the version history in git (`git log`, e.g. the
`Update 8.1.0` commit containing the Go backend rewrite).

## [Unreleased] – new features on top of 9.2.0

No API, database or configuration change; the new features are part of the Collector and Manga designs unless
stated otherwise.

### Added

- **Midnight (OLED) colour mode** next to Light, Dark and System in all three designs (Collector, Manga, Classic):
  true black page, sheets and panels, hairlines instead of shadows, the dark text colours and every accent preset.
  Applied by `public/init.js` before the first paint (`html.dark.midnight`, `theme-color` black); offered in the
  theme menu, the welcome screen (with black previews), the quick search toggle and on the account page.
- **API playground** (`/playground`, index tab and quick search): tags and artists as chips (click to include, again
  to exclude, a third time to clear), rating, orientation, type, dominant colour, size, order (incl. *Trending*) and
  paging; the URL and the URL/cURL/JavaScript/Python snippets update live (optionally with the `X-Api-Key` header),
  *Send request* or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Enter</kbd> shows status, time, size, the remaining rate limit,
  previews of the returned images and the highlighted JSON. The request lives in the page URL. The API dialog of
  every gallery opens its request in the playground (*Try it in the playground*); both share the snippet language.
  Classic's `/playground` explains where the playground lives and offers the switch.
- **Gallery views** in a *View* menu on the gallery, album, tag and artist pages: binder pages or an endless grid
  (loads while scrolling, *Load more cards* keeps the footer reachable, random order without repeats and small
  collections dealt completely, *Shuffle again*), small, medium or large cards in both layouts, and *Remember my
  filters* for the gallery (on by default, with a notice and *Reset filters* when the last filters are applied
  again). Selection, slideshow, previous/next on image pages and the API dialog work with the endless grid.
- **Card of the day** on the home page: the same card for everyone each UTC day, numbered by the day of the year,
  with its tags, *Open card* and the share menu.
- **Share menu:** *Copy as HTML* (link, image, size and lazy loading); the menu is now one component used on image
  pages and for the card of the day.
- **Viewer:** swipe left or right on touch screens to step through the list an image was opened from.
- **Account page:** the gallery view (layout, card size, remembered filters) with a *Reset* button.

### Changed

- Fonts: the build lists the first-paint fonts of each design in a `<meta name="font-preload">` tag and
  `public/init.js` preloads only those of the active design, so text no longer jumps when the fonts arrive
  (`init.js?v=7`).
- Markdown and BBCode embed codes escape square brackets in the alt text and encode spaces, brackets and
  parentheses in URLs.
- Image pages opened from an endless grid use the card from that list as placeholder while the details load.
- The placeholder of searchable selects uses the full muted text colour (contrast).
- The shortcut list names the playground's <kbd>Ctrl</kbd> <kbd>Enter</kbd>.

### Fixed

- The backend image no longer downloads Alpine packages: the runtime stage relied on the Alpine package mirror
  (`apk add ca-certificates tzdata`), so a short network or TLS hiccup there failed `docker compose build` for all
  services. The base image already contains the CA bundle and the server now embeds its time zone data
  (`-tags timetzdata`); Go modules and build output are cached between builds.
- `.gitattributes` keeps LF line endings for every text file, so `deploy/gateway/entrypoint.sh` and the other shell
  scripts stay runnable after a checkout on Windows (`core.autocrlf=true`).

## [9.1.0] and [9.2.0]

See the `Update 9.1.0` and `Update 9.2.0` commits.

## [9.0.0] – security & quality overhaul

This release contains intentional, security-motivated behaviour changes (see *Breaking changes*);
a new major version is recommended.

### Breaking changes

- **`JWT_KEY` placeholder rejected**: the backend refuses to start with the example key from `.env.example`
  (or any `change-me…` value). Generate a key with `openssl rand -base64 48`; existing sessions end when the
  key changes.
- **Page sizes are capped** at `MAX_PAGE_SIZE_LIMIT` (default 500) for every list endpoint; a configured
  `*_MAX_PAGE_SIZE=-1` now means "up to this limit" instead of "unlimited".
- **Multi-value filters** (`includedTags`, `includedIds`, …) accept at most `MAX_FILTER_VALUES` (default 50)
  values per parameter (`400` otherwise).
- **API keys cannot create or modify API keys** (`POST`/`PATCH /auth/api-keys` → `403` for `X-Api-Key`
  requests); listing and revoking still work. Use the website session.
- **Roles and bans are read from the database on every request** – no re-login needed, and demotions/bans are
  effective immediately for existing tokens. Banned accounts get `403` already at login.
- **Pending content is private**: pending images/tags/artists are only visible to their creator and moderators;
  public statistics count accepted content only.
- **Albums** are only readable by their owner (`GET /users/{id}/albums/{albumId}[/images]`).
- **Links must be http(s)**: image sources and artist links are validated (`javascript:` etc. are rejected).
- **Uploads**: the stored extension/MIME type is derived from the file content (JPEG/PNG/GIF/WebP only).
- Tag names that produce no slug (e.g. non-Latin scripts) need an explicit `slug`.
- Discord network errors during login answer `502` instead of `500`.
- **Client IPs behind proxies**: `X-Forwarded-For` was trusted from anyone (leftmost entry); it is now only
  honoured from `TRUSTED_PROXIES` (default: loopback and private networks). **Behind Cloudflare** set
  `REAL_IP_HEADER=CF-Connecting-IP` and add the Cloudflare ranges (or your reverse proxy) to `TRUSTED_PROXIES`,
  otherwise all visitors behind one edge share a rate limit. The API logs a hint once when it receives
  `CF-Connecting-IP` without this configuration.
- New upload limits: images whose estimated decoder memory exceeds `IMAGE_MAX_DECODE_MB` (default 512) and
  progressive JPEGs with more than 32 scans are rejected with `400`.
- `maxPageSize` in paginated responses reports the effective limit (e.g. `500`) instead of the configured `-1`.
- API keys cannot be created with an expiration date in the past (`400`).
- **Role, ban and storage-diff changes need a website session:** `PUT /users/{id}/role`, `PUT /users/{id}/ban`,
  `DELETE /storage-diff/s3` and `DELETE /storage-diff/db` answer `403` for `X-Api-Key` requests, also for admins.
- **Submissions waiting for review are capped** per user (`REVIEW_MAX_PENDING_SUBMISSIONS_PER_USER`, default 50):
  further new tags, artists and uploads answer `409` until some are reviewed (trusted roles are not affected).
- **Uploads are stored without metadata:** EXIF (except the orientation), XMP, IPTC, comments, PNG text chunks and
  data after the image are removed losslessly; `byteSize` describes the stored file.
- **Gateway limits:** request bodies above 1 MB are only accepted for image uploads and file replacements
  (`GATEWAY_MAX_BODY_SIZE`, default now `16m`); at most `GATEWAY_MAX_CONNECTIONS_PER_CLIENT` (64) concurrent
  requests per client (`429`).
- **Client addresses with docker compose:** `TRUSTED_PROXIES` and `REAL_IP_HEADER` now configure the gateway, and
  the API instances only trust the gateway. `REAL_IP_HEADER` is only honoured when the request reached the stack
  through a trusted proxy.
- The duplicate-upload conflict (`409`) names the existing image only if the caller may see it.
- The example `VALKEY_PASSWORD` is rejected at startup.
- **Docker image tags:** `latest`, `vX` and `vX.Y` are only published for releases (`latest` never moves to an older
  release line); pushes to `main` are published as `main` and `sha-<commit>`.

### Security

- Fixed stored XSS via `javascript:` URLs in image sources and artist links (validated server-side, never
  rendered as links in the frontend).
- Decompression-bomb protection: dimensions and the estimated decoder memory are checked before decoding
  (`IMAGE_MAX_PIXELS`, `IMAGE_MAX_DECODE_MB`, at most 32 JPEG scans), GIFs decode only the first frame, bounded
  image-processing concurrency.
- Trusted-proxy aware client IPs (`TRUSTED_PROXIES`, `REAL_IP_HEADER`): `X-Forwarded-For` can no longer be
  spoofed to bypass rate limits; the limiter's memory is bounded (`RATE_LIMIT_MAX_TRACKED_CLIENTS`).
- Stricter rate limits for login and uploads; `X-RateLimit-*` headers.
- Album IDOR fixed (private album contents of other users were readable).
- `golang-jwt` updated to v5.3.1 (CVE-2025-30204); tokens with oversized input, wrong algorithms or missing
  `exp` are rejected; `nbf` is set and checked.
- Authentication fails closed (`503`) when the database is unavailable instead of skipping the ban check.
- Race conditions fixed in review approval/rejection, reports, duplicate uploads, default albums and first
  Discord logins (row and advisory locks); stale review tasks can no longer delete accepted content.
- Database error details are no longer exposed in API responses.
- Storage diff refuses to delete objects that are still referenced and validates keys.
- Files of rejected, withdrawn or replaced images no longer stay publicly reachable after a storage error (the
  failed delete used to be ignored): failed deletes are
  retried in the background (2 s … 5 min; a database outage does not use up attempts) and logged; leftovers
  appear in the storage diff. A retry – like a storage-diff delete – never removes a file that an upload or a
  later replacement stored under the same name, and a storage error after the write no longer leaves the file
  behind.
- Links containing invisible or control characters (zero-width spaces, BOM, bidi overrides, fillers, variation
  selectors), backslashes, invalid ports or no real host are rejected by the API and not rendered by the frontend
  (link spoofing).
- Security headers for the API (CSP, `X-Frame-Options: DENY`, HSTS on HTTPS, `no-referrer`); Scalar docs pinned
  with Subresource Integrity.
- Frontend: strict Content-Security-Policy generated at container start, inline scripts removed, strict
  single-use OAuth `state` (10-minute nonce, works when the login returns in another tab), open-redirect-safe
  login redirects, session token handling hardened (cross-tab logout, expired sessions end cleanly, a late `401`
  of an old session cannot end a new one), `rel="noopener noreferrer"` on all external links.
- Frontend nginx: error responses (e.g. a missing chunk during a deployment) are never cached; dotfiles are not
  served anywhere, including below `/assets/` and with image extensions (`/.well-known/` stays reachable).
- Frontend runtime config (`config.js`, web manifest) can no longer be broken by quotes or newlines in
  environment variables.
- CI workflows: least-privilege `permissions` (Pages/OIDC rights only in the docs deploy job), no script
  injection through ref names, release tags are validated (SemVer, pre-releases such as `v9.0.0-rc.1` only get
  their exact image tag and do not move `latest`).
- Security audit of the multi-instance setup, the renewed frontend and the deployment (three independent
  reviews):
  - Clients could choose the address used for rate limits and logs through the gateway (forged
    `X-Forwarded-For`, `CF-Connecting-IP`, `X-Real-IP`). The gateway is now the trust boundary (nginx real-IP rules
    from `TRUSTED_PROXIES`/`REAL_IP_HEADER`, forwarded headers replaced or dropped), and the API honours
    `REAL_IP_HEADER` only from a trusted hop.
  - A leaked admin API key could promote its holder and ban the real admins (lasting takeover); role, ban and
    storage-diff changes now need a website session.
  - Frontend: crafted links such as `/users/1%2F..%2F..%2Ftags%2F1%3F/albums/9` turned an admin's "Delete album"
    into `DELETE /tags/1` (client-side path traversal). Route parameters must be numeric IDs and the API client
    refuses paths with `..`, `?`, `#` or `\`.
  - Uploaders' EXIF data (GPS position, camera, comments) was published with the image; it is now removed.
  - The gateway buffered up to 32 MB per request for every route before the API could reject it, in unbounded
    memory; bodies are now limited per route, buffering is capped and concurrent requests per client are limited.
  - Database and Valkey are on an internal network, reachable only from the API instances.
  - One account could reserve any number of tag and artist names with pending submissions; capped per user.
  - The duplicate check revealed IDs of pending images of other users.
  - CDN purges ran before the storage delete had succeeded (a failed delete left the content cached); purges now
    follow successful deletes, including background retries.
  - The Valkey client bounds the total size of a reply (a broken or hostile server could make it allocate
    gigabytes).
  - Docs build: install scripts of `postman-code-generators` installed packages outside the lockfile (no integrity
    check, overrides ignored, outdated lodash in the bundle); npm installs now run with `--ignore-scripts`.
  - CI: actions pinned to commit SHAs (Dependabot keeps them current); `latest` was published from every push to
    `main`.
- Base images updated (Go 1.27, Alpine 3.24, Node 26, nginx stable); API container runs read-only with
  `no-new-privileges`; dependency updates (`npm audit` clean for the frontend; docs: critical advisories fixed).

### Added

- **Collector design** (new default): the site looks like a trading-card binder in the colours of the previous
  design (zinc neutrals, violet accent, the sky→teal “API” and violet→rose “Waifu” gradients in the headline), the
  rounded Zen Maru Gothic typeface, index tabs as navigation, gallery pages with nine card pockets
  each (two pages side by side on wide screens), cards with an iridescent holo sheen and a slight tilt on hover,
  a home page that draws a card from the API (card flip) next to the real request and response, card detail pages
  with resolution and favourites as card stats and tags and artists as stickers, albums as ring binders.
  Forced colours and touch devices get the calm variant.
- **Accent colour presets** in the theme menu of both designs: Violet (default), Pink, Orange, Green, Blue and
  Mono, shown as colour swatches. The accent drives buttons, links, focus rings, selected states, charts, the card
  backs and the “Waifu” gradient, with checked contrast in light and dark mode. The choice is kept in
  `localStorage` and applied before the first paint.
- **Animations and effects can be switched off** in the theme menu of both designs (holo sheen, tilt, card flip,
  enter and loading animations, transitions, background blur). The setting is kept in the browser
  (`localStorage`, applied before the first paint); without a choice it follows the system setting
  `prefers-reduced-motion`.
- **Design switch:** the previous design stays available as *Classic*. The theme menu has a *Design* group; the
  choice is stored in the `waifu_design` cookie (one year) and nginx serves the matching build on every URL. The
  privacy page describes the cookie.
- **Public caches** in every API instance for image lists, and tag and artist usage counts
  (`PUBLIC_CACHE_TTL_SECONDS`, default 30 s, `0` disables them). Random order samples from the cached ID list per
  request, so it stays random. Writes clear the caches at once on their instance and on all others through Valkey
  within about a second; rows are rechecked before they are served. Anonymous responses carry an `ETag` and
  answer `If-None-Match` with `304`.
- **Several API instances:** `docker compose` starts `BACKEND_REPLICAS` instances (default 2) behind a new nginx
  gateway (`deploy/gateway/`), the only published API port. Rate limits are shared through Valkey (one atomic
  script per request; if Valkey does not answer in time, the instance limits locally for a few seconds). Uploads,
  file replacements and deferred storage deletes of the same image are serialised across instances with
  PostgreSQL advisory locks on a small dedicated pool, and one elected instance runs the daily jobs. `/readyz`
  reports `503` for a short drain delay before an instance stops, for rolling restarts. Instance names appear in
  logs and database sessions. New settings: `BACKEND_REPLICAS`, `GATEWAY_MAX_BODY_SIZE`, `VALKEY_PASSWORD`,
  `REDIS_URL`, `REDIS_KEY_PREFIX`, `REDIS_TIMEOUT_MS`, `CLUSTER_LOCK_CONNECTIONS`,
  `SHUTDOWN_DRAIN_DELAY_SECONDS`, `INSTANCE_ID`.
- `GET /users/me/permissions` also returns the upload limits (`upload` object), used by the frontend for
  instant client-side validation.
- Frontend: a notice with *Retry* when the account cannot be loaded (API unreachable, or a proxy/WAF answering
  `403`) instead of silently looking logged out – only the API's ban answer ends the session; an ended session
  is announced once; character counters for names and descriptions; a clear message when the browser blocks the
  site data that the login needs.
- Configuration: `POSTGRES_SSLMODE`, `POSTGRES_MAX_CONNS`, `POSTGRES_STATEMENT_TIMEOUT_MS`, `JWT_LIFETIME_HOURS`,
  `RATE_LIMIT_AUTH_*`, `RATE_LIMIT_UPLOAD_*`, `RATE_LIMIT_MAX_TRACKED_CLIENTS`, `TRUSTED_PROXIES`,
  `REAL_IP_HEADER`, `HSTS_MAX_AGE`, `MAX_PAGE_SIZE_LIMIT`, `MAX_FILTER_VALUES`, `IMAGE_MAX_PIXELS`,
  `IMAGE_PROCESSING_CONCURRENCY`, `IMAGE_MAX_TAGS`, `IMAGE_MAX_ARTISTS`, `API_KEY_MAX_PER_USER`,
  `ALBUM_MAX_PER_USER`, `REPORT_MAX_PENDING_PER_USER`, `IMAGE_MAX_DECODE_MB`, `LOG_LEVEL` (API) and
  `CSP_CONNECT_SRC`, `CSP_IMG_SRC` (frontend container).
- Animated WebP uploads (the first frame is used for the perceptual hash and the dominant colour).
- Upload page: drag & drop, paste from clipboard, instant validation of type/size/resolution, upload progress.
- Backend test suite: unit, integration (PostgreSQL) and concurrency tests (`go test -race ./...`).

### Changed

- **Performance (API):** list endpoints run their count, page and child queries as one batch (one database round
  trip), tag/artist filters by slug or name are resolved once instead of per row, favourites ordering uses one
  aggregate, JSON responses are encoded into pooled buffers with `Content-Length`. Measured locally on 50 000
  images and 2 000 tags with warm caches (4 concurrent clients, p50): image list 34 → 1.8 ms, random page of 30
  37 → 4.8 ms, newest first 27 → 4.1 ms, by favourites 844 → 5.5 ms, tag list 1 314 → 3.5 ms, artist list
  87 → 2.0 ms. 354 sample requests return identical responses before and after.
- **Performance (frontend):** the Collector design loads only the Latin subsets of its typeface and fonts are never
  inlined into CSS any more (stylesheet 95 kB / 16 kB gzip instead of 304 kB / 103 kB), preconnects to the API and CDN
  origins, requests responsive image sizes when CDN resizing is enabled, keeps off-screen cards out of layout
  (`content-visibility`), loads the first visible cards eagerly and the first two with high priority, and scrolls
  the document instead of an inner container. The gallery shows 36 images per page (four binder pages).
- **New frontend design** (now available as the *Classic* design) that keeps the Waifu look (zinc neutrals, the sky→teal “API” and violet→rose “Waifu”
  gradients): self-hosted M PLUS 1 typeface, grouped and collapsible navigation, a home page that shows a live
  API request with its real response, a masonry gallery with dominant-colour placeholders, a sticky filter
  panel, a two-column image page, admin statistics with a keyboard-operable chart plus table view, dialogs as
  bottom sheets on phones, and reworked light and dark themes.
- **Dependencies updated:** React 19.3, react-router 8 (replaces `react-router-dom`), Vite 8, Tailwind CSS 4
  (CSS-first configuration; PostCSS and Autoprefixer removed), TypeScript 7, TanStack Query 5, axios 1.21,
  lucide-react 1; `react-helmet-async` replaced by a small hook that sets the document head; ESLint replaced by
  oxlint (`npm run lint`). The lockfile shrank from 337 to 166 packages. Docs: Docusaurus 3.10, React 19, OpenAPI
  docs plugin 5.2. Backend: Go 1.26 module (the image builds with Go 1.27), pgx 5.11, current `golang.org/x/*`
  modules. Docker images and CI use Node 26.
- Comments were removed from the source code (Go, TypeScript, CSS, SQL, shell). Compiler and linter directives
  stay, as do the explanations in `.env.example`, Dockerfiles, compose, nginx and CI files.
- Performance: image lists are hydrated with a constant number of queries per page (no N+1), stable ordering
  for pagination, request statistics are aggregated in memory and flushed every 10 s, CDN purges run
  asynchronously, public statistics are cached for 60 s.
- Requests without real work (`OPTIONS`, `/healthz`, rejected `429`) no longer count as API requests.
- Uploads and file replacements store the file outside the database transaction (no row locks or idle
  transactions during slow storage writes). An upload whose image is removed meanwhile answers `409` and its
  file is deleted again; uploads, replacements and deletes of the same image never interleave (per-image locks,
  across all API instances).
- Tag, artist and image edits run in one transaction (previously statement by statement) and lock in the same
  order as review decisions, so a concurrent approval cannot deadlock with them.
- Graceful shutdown: the instance first leaves the load balancer (`/readyz` → `503` for
  `SHUTDOWN_DRAIN_DELAY_SECONDS`, default 3 s), in-flight requests get 20 s; uploads that continue without their
  request finish their storage work, then statistics and queued CDN purges are flushed (15 s); the database pools
  get 5 s. `docker-compose.yml` sets `stop_grace_period: 50s` for the API. A failing listener exits with status 1.
- Auto-applied edit requests (trusted roles) do not count against `REVIEW_MAX_OPEN_EDITS_PER_USER`.
- CORS responses always carry `Vary: Origin`.
- Frontend: pages are loaded on demand (initial JavaScript ≈ 350 kB instead of 578 kB), error boundary with
  automatic recovery after deployments, accessible modals (focus trap, Escape, focus restore), keyboard
  navigable menus and comboboxes, labelled icon buttons, skip link, live-region notifications (deduplicated),
  double-submit protection in dialogs, working enter animations with `prefers-reduced-motion` support.
- Frontend: edit dialogs stay open (with the entered data) when saving fails; broken images show a placeholder
  instead of an endless skeleton; API keys expire at the end of the chosen day.
- Development proxy (`npm run dev`) now targets the Go backend on `localhost:8080`.

### Fixed

- `GET /users/me` no longer fails (`500`) for accounts without avatar.
- Query parameters are matched case-insensitively (as in the .NET backend).
- Auto-applied edit requests (trusted roles or `REVIEW_REQUIRE_EDIT_REQUEST_REVIEW=false`) silently dropped
  tag and artist changes; they now apply exactly the stored payload, like a moderator approval.
- Crash on malformed JPEG EXIF data.
- Animated WebP uploads were rejected as invalid images.
- Uploads failed to initialise the S3 client when `AWS_CA_BUNDLE` was set.
- Tag slugs generated by the frontend could contain characters the API rejects (`_`).
- Clicking a tag chip's remove button inside the upload form submitted the form.
- `width`/`height` filters with values beyond 32 bit answered `500`.

## v8.1.1

### Changed

- Layout: the sidebar is now fully fixed and the navbar scrolls away with the
  content – only the right content area scrolls.
