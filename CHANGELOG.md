# Changelog

## 11.0.1 — Security update · 2026-12-29

Closes all findings of the code and image scans. There are no new features and no changes to the database.

### Upgrade

- Update all four images. The settings and `docker-compose.yml` need no change.
- The API image has no shell any more, so `docker compose exec backend sh` does not work. `docker compose run --rm backend migrate` and the other commands do.
- Somebody who is in the middle of logging in during the update has to start the login again.

### Security

- **Images:** the website, documentation and gateway images install the current Alpine packages when they are built. The base images still came with known vulnerabilities in BusyBox. Building them needs access to the Alpine package mirror; three attempts are made.
- **API image:** contains nothing but the API and the CA certificates. The vulnerable BusyBox and OpenSSL packages are gone, and so is everything else that would need updates.
- The preview of a file you choose is limited to pictures and never shows SVG files.
- A pending login is stored as an entry of its own and deleted when it is used. Logins started in several tabs at once no longer overwrite each other.

### Fixed

- `POSTGRES_MAX_CONNS` above 2,147,483,647 no longer wraps around to a wrong pool size.
- The locks that enforce limits per user (albums, API keys, reports, submissions, follows) use the complete user number.
- Filter chips replace every `..` of a range, not only the first.

### Changed

- The checks use Go 1.27.5. They still ran with 1.27.0, which has known vulnerabilities, and the weekly scan failed because of it.

## 11.0.0 — Trading cards · 2026-12-29

The gallery becomes a game. Open packs, complete sets, trade with others and decide in the arena which image wins. Also new: search with a picture, follow tags and artists, and share an album with a link.

### Upgrade

- Back up the database first. The API adds the new tables on the first start and does not change existing rows. If the database user must not create tables, run `docker compose run --rm backend migrate` with one that may; until then the new features answer with `503` and everything else works.
- No setting is required. To run without the game, take the new `docker-compose.yml` and set `CARDS_ENABLED=false` in `.env`.
- All four images belong together: the search by image needs the new gateway.

### Trading cards

- **Packs:** every 12 hours a free pack with five cards made from images of the gallery, in five rarities from Common to Legendary. New collectors start with three. A theme pack only holds images of one tag. A Legendary card is guaranteed after 30 packs without one. Packs are never sold, and the odds are on the page.
- **Print numbers:** the cards of an image are numbered. No. 1 exists once.
- **Collection:** filter and sort your cards, see every tag as a set with its progress, and collect 14 achievements.
- **Shards:** recycle duplicates and craft exactly the card you miss.
- **Trades:** offer one card for another, by rarity or by image. The swap happens the moment somebody accepts.
- **Arena:** two images, one vote. The votes make a ranking that also sorts the gallery ("Arena ranking"). Ten votes a day earn a bonus pack.
- **Public profiles:** off by default. Yours can show your statistics, achievements and nine cards. Trade offers only show your name if your profile is public.
- Every image page shows how often the image was printed, its arena record and your cards of it.
- Works with the keyboard and with screen readers. The effects follow the switch for animations. Cards need the Collector or Manga design; Classic offers the switch.

### Added

- **Search by image** at `/image-search`: choose, drop or paste a picture to find it in the gallery, even if yours is smaller, recompressed or edited. The file is only compared, not stored. API: `POST /images/search`.
- **Follow** tags and artists. **For you** shows their new images and suggestions based on your favorites.
- **Share an album** with a link. Nobody needs an account to open it, your name is not shown, and you can turn the link off at any time.
- 35 new API endpoints, all in the API reference, and documentation pages for trading cards, the search by image, and following and sharing.
- `GET /images?orderBy=Rating` sorts by the arena ranking.
- The account export contains your cards, offers, game statistics, follows and shared albums. The privacy page describes the new data.
- Settings: `CARDS_ENABLED`, `CARDS_PACK_INTERVAL_MINUTES`, `CARDS_MAX_STORED_PACKS`, `CARDS_MAX_TRADE_OFFERS_PER_USER`, `ARENA_DAILY_GOAL` and `FOLLOW_MAX_PER_USER`.

## 10.0.0 — Automatic releases and ready-made images · 2026-12-24

Pushing a new version to `main` now publishes everything: images, tag and GitHub release. A server needs two files, `docker-compose.yml` and `.env`, and an empty database is set up by the API itself.

### Upgrade

- `docker-compose.yml` uses the published images `ghcr.io/maximiliangt500/waifu-api-*`. With your own changes, start with `docker compose up -d --build`.
- An existing database is recognised and kept; three indexes are added on the first start. Back it up first. If the database user must not create indexes, the API logs a warning and starts anyway.
- `VITE_APP_VERSION` is no longer needed in `.env`; the website knows its version. `VERSION` selects the image tag.
- Image tags have no `v` in front: `10.0.0`, `10.0`, `10`, `latest`.
- The backend image is built from the repository root (`docker build -f backend/Dockerfile .`).

### Added

- **Automatic releases:** pushes to `main` run all checks. A new version creates the tag, the GitHub release with the notes from this file and its downloads.
- **Images** for `linux/amd64` and `linux/arm64` of the API, gateway, website and documentation, with a signed statement of origin and a list of contents.
- `GET /images/random` redirects to a random image file. It takes the filters of `GET /images`, plus `size` and `cdn`.
- The playground and the API dialog of every gallery build such an address as URL, HTML, Markdown, CSS or cURL, with a live preview.
- The API creates its tables on an empty database and applies later schema changes on start (`DATABASE_AUTO_MIGRATE`). Until now, a fresh installation had no tables.
- Commands of the API program: `serve`, `migrate`, `healthcheck` and `version`. `GET /version` shows the running version.
- Workflows for pull requests, code analysis and a weekly search for known vulnerabilities; a start of the complete stack as a test.
- `node scripts/version.mjs` sets and checks the version in all files. Contribution guide, security policy and forms for issues.
- Documentation pages for direct images, self-hosting and this changelog. The version in the website's footer links here.

### Faster

Measured on two CPU cores with 16 parallel requests against 8,000 images:

| Request | Before | Now |
|---------|-------:|----:|
| `/images` | 3,231/s | 10,494/s |
| `/images?pageSize=30` | 1,002/s | 7,047/s |
| Newest 36 | 946/s | 7,303/s |
| With a tag filter, 30 | 1,174/s | 5,890/s |
| `/images/{id}` | 4,436/s | 11,407/s |
| Similar images | 1,618/s | 5,664/s |
| Signed-in list | 922/s | 4,553/s |

- Images are kept as finished JSON and checked against the database on every request, so changes still show at once.
- Color search and similar images use an index in memory. New database indexes halve the time for *Trending* and the newest images with 60,000 images.
- The website loads 19 KB less JavaScript: a small client of its own replaces axios.
- The gallery no longer jumps while loading. On phones the measured layout shift went from 0.61 to 0.

### Changed

- The documentation reads its addresses and names when the container starts and no longer has to be rebuilt for them. The API reference uses the configured API address instead of `api.waifu.best`.
- The GitHub Pages workflow is gone; the documentation runs from its own image. `DOCS_BASE_URL`, `DOCS_ORG_NAME` and `DOCS_PROJECT_NAME` are no longer used.
- The API waits up to a minute for the database on start.
- All packages, Go modules and actions updated. `go.sum` is part of the repository, so every build uses verified modules.

## 9.5.0 — Wallpaper Studio · 2026-12-21

### Added

- `/studio` and a **Wallpapers** navigation entry in Collector, Manga and Classic. Eligible image pages link to the editor with a suggested target size.
- Ten target presets, from HD phone to 4K, and a custom dimension form. The editor accepts 64–4096 px per side, up to 12 million pixels and a maximum long-to-short-side ratio of 4:1.
- Search by device, retained image area, color and sort order. Open the matching gallery, copy the API request or continue in the existing playground in Collector and Manga.
- Local crop editor with pointer/touch panning, horizontal and vertical sliders, bounded zoom, dimming, preview-only clock and thirds grid. Copy a link to reconstruct an edit without uploading a derived image.
- Local JPEG and PNG export and a multi-resolution ZIP with JPEGs for fitting presets and the selected size, deduplicated by resolution. `credits.json` records the original page, available attribution, settings and crop geometry. Zoom is capped separately for each resolution. Cross-origin exports require CORS on the image host.
- Go tests for input validation, cache separation, PostgreSQL filtering, facets, feeds and album lists. Frontend geometry, sharing, pack and playground tests run with `npm test` in `frontend`.

### API and integration

- Added `screen=WIDTHxHEIGHT` and optional `maxCrop=0..100` to `GET /images`, `GET /images/facets`, `GET /images/feed` and `GET /users/{userId}/albums/{albumId}/images`. Dimensions range from 1 through 16384. `maxCrop` defaults to 35 when `screen` is specified. Invalid combinations return HTTP 400.
- An image must cover both dimensions without upscaling. The crop budget measures the percentage of source area lost at minimum zoom, not the percentage of either side. A budget of zero requires an exact aspect ratio. A budget of 100 still enforces the minimum dimensions.
- Screen constraints participate in server cache keys, gallery filters and chips, saved searches, API snippets, Atom links, playground requests and the OpenAPI reference. Updated runtime and build version defaults.

### Compatibility

Existing requests without these parameters retain their previous behavior and response format. No schema change, data migration or new runtime dependency. The API returns original image metadata and URLs, not resized images. The studio only displays public, approved, non-animated images marked safe.

## 9.4.1 · 2026-12-18

### Added

- Image API responses keep `url` for the primary CDN and add `url_<name>` fields for each configured replica, such as `url_aws` and `url_gcore`.
- Added the shared `CDN_ENDPOINTS` configuration format: `name|Display Name|Base URL`, separated by semicolons. Endpoint names become stable JSON field suffixes and display names appear in the CDN selector.
- CDN replicas are available in the appearance menu and account browser settings. Each visitor's selection is stored locally.

### Updated

- Updated frontend package and OpenAPI versions to `9.4.1`.

## 9.4.0 · 2026-12-18

### Added

- CDN selection in the display menu and under **Account → This browser**. The selection is saved per browser and can be accessed even without logging in.
- Configurable CDN replicas with display names via `VITE_CDN_OPTIONS`. `CDN_BASE_URL` is automatically offered as the primary CDN; its display name can be customized via `VITE_CDN_PRIMARY_LABEL`.
- Image requests use the selected CDN endpoint. API requests continue to use their configured API URL.
- CDN replicas are configured in runtime configuration

## 9.3.0 · 2026-11-14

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

## 9.2.0 · 2026-11-11

### Added

#### API

- **Trending:** `GET /images` accepts `orderBy=Trending`, which sorts by the favourites added during the last
  seven days.
- **Colour search:** `color=#RRGGBB` finds images whose dominant colour is close to the given colour;
  `colorTolerance` (1–100, default 15) sets how close.
- **Upload date filters:** `uploadedAfter` and `uploadedBefore` (RFC 3339 or `YYYY-MM-DD`).
- **Own uploads:** `mine=true` lists the uploads of the signed-in user, together with `includeMyPending=true`
  also the ones still waiting for review.
- `GET /images/facets` returns the number of matches of a search and its most frequent tags and artists
  (`limit` 1–50, default 12). Tags and artists that are already part of the filter are left out.
- `GET /images/feed` serves the newest matching images as an Atom feed for any filter combination, with
  ETag/304 and five minutes of caching for anonymous requests.
- `GET /images/{id}/similar` finds visually similar images by perceptual hash (`limit` 1–30, `maxDistance`
  0–64).
- `PATCH /users/{userId}/albums/{albumId}/images` adds and removes up to 100 images in one transaction and
  lists the IDs it had to skip.
- `GET /users/me/summary` returns counters for uploads, favourites, albums, API keys, requests, reports and
  submissions; `GET /users/me/export` downloads all data of the account as JSON (API keys without their secrets).
- The OpenAPI document describes all new parameters and endpoints.

#### Website

- **Manga design**, a third design next to Collector and Classic: ink outlines, screentone, hard shadows and
  speed lines instead of the holo foil, set in Dela Gothic One and Zen Kaku Gothic New (self-hosted, only
  downloaded while the design is active). Every full gallery page is laid out like a manga page with one large
  panel, “Draw a card” and favouriting show a sound effect (only with animations and effects on) and
  notifications appear as speech bubbles. Switching between Collector and Manga needs no reload.
- **Welcome screen** on the first visit: live previews of the three designs, colour mode and accent colour,
  with a note that all of it can be changed at any time in the theme menu (sun/moon button). Afterwards a hint
  points at that button (in Classic a notification). The screen can be opened again from the account page and
  the quick search.
- **Discovery:** “Trending this week” as a sort option and as a row on the home page, “new since your last
  visit” on the home page, a colour filter (swatches, any colour, adjustable closeness), an upload date filter,
  “Narrow down” chips with the most frequent tags and artists of the current results (also on tag and artist
  pages), “Looks alike” and a colour palette on image pages, “Browse by color” on the home page and an Atom feed
  menu in galleries.
- **Selection:** <kbd>X</kbd> (or the Select button) turns the gallery into a selection, <kbd>Shift</kbd>-click
  selects ranges. Selected images can be favourited, added to or removed from albums, played as a slideshow,
  shared as a link (up to 50 images) or downloaded as a ZIP file built in the browser (up to 60 images).
- **Account page** (`/account`): counters, all of your uploads including the pending ones, the data export and
  the data this browser keeps (look, recently viewed, saved searches, NSFW consent).
- Keyboard shortcuts on image pages: <kbd>L</kbd> favourite, <kbd>A</kbd> add to an album, <kbd>D</kbd>
  download, <kbd>C</kbd> copy the link. The shortcut overview also lists <kbd>S</kbd> (slideshow) and
  <kbd>X</kbd> (select) in galleries.
- Quick search actions “Show what is trending this week” and “Change the design and colors”.

### Changed

- **Faster API:** favourite counts are cached and follow every write, ordering by favourites is no longer
  invalidated by each new favourite, tag and artist lists are pre-ranked, and reports, role changes and bans no
  longer clear the public caches. Measured with 8 concurrent clients on a large test database:
  | Request                | 9.1.0       | Now         |
  |------------------------|-------------|-------------|
  | Images by favourites   | 213 req/s   | 1,413 req/s |
  | Artist list            | 274 req/s   | 4,578 req/s |
  | Tag list               | 2,379 req/s | 5,188 req/s |
  | Newest images          | 889 req/s   | 1,508 req/s |
  | Random images          | 1,241 req/s | 1,837 req/s |
- The gateway compresses JSON, problem and Atom responses with gzip; a page of 30 images shrinks from 26 KB to
  2.5 KB.
- “Draw a card” respects the active filters.
- The gallery toolbar moves below the title when space is short and uses compact buttons on small screens.
- The privacy pages describe the Manga cookie value, the welcome screen flag and the stored time of the last
  visit.

### Fixed

- The precompression step of the frontend build honours a custom `outDir`.

## 9.1.0 · 2026-11-11

### Added

- Quick search (<kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>K</kbd> or <kbd>/</kbd>): tags (most used ones when empty), artists,
  `#123` to open an image, all pages of the account and admin menus, a random image and the theme switch.
- Keyboard shortcuts with an overview dialog (<kbd>?</kbd>): <kbd>←</kbd>/<kbd>→</kbd> pages in the gallery and
  albums, <kbd>F</kbd> filters, <kbd>T</kbd> tags, <kbd>D</kbd> random card, <kbd>R</kbd> reload; on image pages
  <kbd>←</kbd>/<kbd>→</kbd> previous/next image and <kbd>F</kbd> full screen. Shortcuts pause while typing or while
  a dialog is open.
- Gallery and albums: a bar with the result count and every active filter as a removable chip (tag and artist
  names resolved), plus “Clear all”.
- “Use this in the API” dialog on gallery, album and image pages: the exact request as URL, cURL, JavaScript or
  Python (the last choice is remembered), with a hint for the `X-Api-Key` header where an account is needed.
- Image page: previous/next through the list the image was opened from (“2 of 36”, back link to the list),
  full-screen viewer with original-size zoom, share menu (page link, image URL, Markdown, BBCode, native share),
  file format and dominant colour (click to copy), “More by this artist” / “More tagged …” row.
- Home page: “Recently viewed” (last 24 images, kept only in this browser, removable) and “Browse by tag” with the
  most used tags.
- Artist pages (`/artists/{id}`: name, Pixiv/X/Patreon/DeviantArt links) and tag pages (`/tags/{slug}`: name,
  description), each with the full gallery, filters, API snippet and slideshow. Artist and tag links on image pages,
  in the quick search, on the home page and on the tag/artist lists now open them.
- Slideshow in the full-screen viewer (<kbd>Space</kbd>/<kbd>P</kbd>, 3/5/10 seconds, progress bar), also started
  from the gallery header (<kbd>S</kbd>) or the image page.
- Previous/next and the slideshow continue through the whole result list: the next (or previous) page of the gallery,
  album, artist or tag the image was opened from is loaded on the way, and the position shows the overall rank
  (“37 of 1,204”).
- Saved searches: “Save search” in the active-filter bar, a “Saved” menu in the gallery header with rename/delete,
  and a “Saved searches” group in the quick search (stored in the browser).
- “Blur NSFW previews” in the theme menu: NSFW cards, related images and recently viewed images stay blurred until
  hovered or focused.
- “Copy image” in the share menu copies the picture itself (as PNG) to the clipboard.

### Changed

- Image pages render immediately when opened from a list (the card's data is shown while the full record loads),
  hovered or focused cards prefetch their record, neighbours in the list are prefetched while stepping through it,
  and with image transforms enabled the inline view loads the CDN preview sizes instead of the original (the
  original is loaded by the full-screen viewer and the download button).
- Deterministic gallery/album orders prefetch the next page, so “next page” is instant.
- Width, height and file-size filters only update the URL (and query the API) after typing pauses, on blur or on
  Enter – not on every keystroke.
- The filter sidebar no longer loads the first 30 tags, artists and users on every visit; only the names of the
  selected values are resolved, batched and cached for the session. Moderators no longer get a 403 from the
  admin-only user list (the uploader filter takes a user id for them).
- Build: React, the router, TanStack Query and axios are split into long-cached vendor chunks shared by both
  designs; JS, CSS and SVG assets and the two SPA documents are precompressed (gzip -9) and served by nginx with
  `gzip_static`.
- Classic design: only the Latin subsets of M PLUS 1 / M PLUS 1 Code are bundled (stylesheet 277 kB → 87 kB,
  80 kB → 15 kB gzipped); Japanese text uses the system fonts of the font stack.
- Privacy page (both designs) describes the new local-storage entries (recently viewed, saved searches, NSFW
  blurring, slideshow speed, snippet language).

### Fixed

- Tag and artist names for filters and pending edit proposals were never resolved: the batched lookup put its
  query string into the request path, which the API client rejects since 9.0.0.
- Loading skeletons no longer nest a `<div>` inside a `<p>` (invalid HTML on the home page).

## 9.0.0 — Security & quality overhaul · 2026-11-05

This release contains intentional, security-motivated behaviour changes (see *Breaking changes*);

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

- Layout: the sidebar is now fully fixed and the navbar scrolls away with the
  content – only the right content area scrolls.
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

## 8.1.1 · 2026-10-25

### Changed

- Layout: the sidebar is now fully fixed and the navbar scrolls away with the
  content – only the right content area scrolls.

## 8.1.0 · 2026-10-25

### Added

- **CORS open switch**: `CORS_ALLOW_ALL=true` in the `.env` opens CORS
  completely (any origin may call the API). The allowlist
  (`FRONTEND_URL` + `CORS_EXTRA_ORIGINS`) remains the default.
- **Version display**: the running version is shown at the bottom of the
  sidebar. Set `VERSION=…` in the `.env` (passed through docker-compose as
  `VITE_APP_VERSION`); no rebuild needed.
- **Gallery page-size selector**: the gallery pagination can now change the
  page size (1–100, default 30; changing it jumps back to page 1).

### Changed

- Pagination: the "Pagination disabled" state is gone – pagination is now
  always active, including for random ordering.

## 8.0.0 · 2026-10-25

### Added

**Backend (rewritten in Go)**

- Complete **Go rewrite of the backend** as a wire-compatible drop-in
  replacement for the ASP.NET Core implementation: same REST endpoints, DTOs,
  status codes, error formats, review semantics and historical API quirks.
  Single static binary (`backend/`), no runtime dependencies.
- Bit-exact port of the `CoenM.ImageHash` perceptual hash (64x64, Bt601
  grayscale, EXIF auto-orient, DCT, median) including the original `bit(64)`
  byte-order storage convention – duplicate detection and `perceptualHash`
  values remain fully interchangeable with the .NET-written database.
- Animated WebP detection and EXIF orientation parsing for uploads.
- Per-IP rate limiting (`RATE_LIMIT_REQUESTS_PER_MINUTE` /
  `RATE_LIMIT_BURST`) and a CORS allowlist (`FRONTEND_URL` +
  `CORS_EXTRA_ORIGINS`).
- `GET /healthz` health probe and static `/openapi/v1.json` + `/scalar`
  (Scalar API reference) endpoints.
- Checked-in OpenAPI spec (`openapi/WaifuApi.Web.json`); the docs and the
  backend consume it directly instead of building the .NET project.
- Unified flat `.env` configuration (one file for backend, frontend and
  docker-compose; see `.env.example`).

**Frontend**

- **Imprint** and **Privacy Policy** pages (English) with routes `/imprint`
  and `/privacy`, linked from the sidebar and mobile menu.
- **Surprise Me** button on the home page and in the gallery toolbar
  (opens a random image, respecting the current NSFW filter).
- **Download** button on the image page (original file; falls back to
  opening the image in a new tab) and **Copy Link** button (clipboard with
  confirmation).
- OAuth state nonce (login-CSRF protection): the login page issues a state
  value that the callback validates.
- Callback hardening: single-use OAuth code exchange guard against React
  StrictMode double execution.
- `useResource` stale-response protection (older responses can no longer
  overwrite newer results).
- Cache cleared on logout so no other user's data survives a session switch.

### Changed

- Backend directory replaced: the Go backend now lives in `backend/`; the
  .NET sources remain in git history.
- `backend/Dockerfile` builds the Go binary; docker-compose mounts the
  checked-in OpenAPI spec and uses the `/healthz` health check.
- CI workflows updated: Docker build from `./backend` (Go), docs deploy uses
  the checked-in spec (no .NET SDK needed).
- `.env.example` rewritten with flat Go-style keys plus a security section
  (rate limit, CORS).
- Frontend layout overhaul: sidebar with section labels (Browse / Actions /
  More), refined hover/active states, polished header, collapse toggle at
  the bottom of the sidebar. Footer removed – the links live in the sidebar.
- Docs dark mode fixed: the dark palette no longer uses white as the primary
  color (proper blurple scale), restoring links, buttons, tabs and active
  states in dark mode.
- Docs "Send API Request" button and request-explorer inputs restyled with a
  solid accent color in both themes (previously white-on-white in dark mode).
- Docs rate-limiting page updated to the actual Go backend defaults.
- README rewritten (architecture, setup, configuration, API overview,
  security, .NET → Go compatibility notes).

### Fixed

- Backend parity issues found during the full .NET comparison review,
  including: image listing SQL bugs, album filter placeholder collisions,
  pending-image visibility by ID, review payload validation (unknown fields
  rejected, "None" bypass semantics, effective deltas, conflict checks),
  API-key/JWT challenge formats, tag/artist PATCH `reviewStatus`/
  `creatorId`, album 200+null quirk, report validation order, storage-diff
  hydration and leap-day-safe stats history.
