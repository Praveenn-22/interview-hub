# CodeLoop (`interview-hub`) — Complete Live Google AdSense Readiness Audit

- **Audit Date:** December 23, 2026 (`10:06Z` – `10:15Z` UTC / `15:36` – `15:45` IST)
- **Website URL:** https://codeloopyt.site/
- **Repository:** `https://github.com/Praveenn-22/interview-hub` (`main`)
- **Deployed Commit Audited:** `a30b14a` (`fix: enforce verified TLS for TiDB Cloud MySQL`)
  - *Note on rollout timing:* During the first pass (`10:06Z`), Render was still serving the pre-`a30b14a` container (`SQLSTATE[HY000] [1105] Connections using insecure transport are prohibited... Please verify MySQL is running in XAMPP Control Panel.`). Midway through the audit (`~10:15Z`), the new `a30b14a` container went live and `/healthz` returned HTTP `200 {"status":"ok","database":"connected"}`.
- **Live Runtime Architecture (Verified):** **PHP `8.2.37` + Apache `2.4.72` (Debian)** behind Cloudflare (`Dockerfile` + `.htaccess`), **NOT** Node.js (`server.js`).
- **AdSense Publisher ID:** `pub-4688273676746522`
- **Audit Scope:** Strictly read-only live HTTP/API checks, Desktop (`1280×800`) and Mobile (`390×844`) browser QA, and source-code inspection. No code fixes, DB mutations, env var changes, or deployments were performed.
- **Disclaimer:** Google makes the final AdSense approval decision; nothing in this report guarantees approval.

---

## Executive Verdict: **NOT READY**

While the TiDB Cloud verified TLS fix (`a30b14a`) is now live and restoring database connectivity, and the **8 career guides + 4 core legal/trust pages** (`/about`, `/privacy`, `/terms`, `/disclaimer`) are strong and honest, **multiple Critical/High production blockers remain** — primarily because the live site runs the **PHP + Apache (`Dockerfile`) stack** rather than Node.js (`server.js`), bypassing almost all SSR, SEO, security, and contact-API fixes that were previously verified against `server.js`.

### Top 6 Blockers Before Applying for AdSense
1. **No `/sitemap.xml` on live PHP/Apache (`HTTP 404`)** even though `robots.txt` declares `Sitemap: https://codeloopyt.site/sitemap.xml`.
2. **Broken live Contact form (`POST /api/contact` → `HTTP 404`)**: `contact.php` loads `contact.js`, which submits to `/api/contact`, an endpoint missing from `api/index.php` (and `contact.php` lacks `#errorMsg`, meta tags, canonical, and `<main>`).
3. **Exposed internal/backup routes + HTTP/`:10000` redirects**: `/backup-index/index` returns **HTTP 200** (`13,036` bytes — obsolete duplicate homepage with AdSense tags), `/config/db` executes directly (`HTTP 200`), and `.htaccess` `302` redirects leak `http://codeloopyt.site:10000/...` over plain HTTP (downgrading HTTPS).
4. **Homepage & Job Detail SSR/SEO broken under PHP**: `/` emits `statTotal=0` and `"Loading listings from database…"` in raw HTML (silent `catch` in `index.php`); `/detail?id=...` has **no `<h1>`**, **no `<link rel="canonical">`**, **no `<meta name="description">`**, **no `JobPosting` JSON-LD**, and returns **HTTP 200** for invalid/missing IDs.
5. **AdSense UX / Placeholder & Thin-Data Risks**: Unfilled slots appear as blank `885×280` / `300×600` voids on desktop homepage/blogs and **solid black `375×375` iframes overflowing padded mobile content** above job details on mobile `/detail`; `52/52` listings carry placeholder date `2026-12-31` (will auto-expire Jan 1, 2027), `29/52` have no `applyLink`, `52/52` have `categoryId: null` and `type: "online"`, and `36/52` repeat the boilerplate phrase `"What the role typically involves"`.
6. **Live PHP errors & missing endpoints**: `GET /api/user/session` returns **HTTP 404** on almost every page load; `/admin-login` prints a raw PHP warning (`session_start(): Session cannot be started after headers have already been sent in /var/www/html/config/auth.php on line 8`) + JS `TypeError` in `admin-login.js:9`; `/blog/nonexistent-post` returns **HTTP 500**; all 7 PHP API handlers leak raw `$e->getMessage()` on 500 errors.

---

## 1. Status Summary by Audit Category

| Category | Status | Summary |
| --- | --- | --- |
| Live DB Connectivity (TiDB Cloud TLS, `a30b14a`) | **PASS** *(post-rollout)* | `/healthz` returned `200 {"status":"ok","database":"connected"}` at `10:15:31Z` after rollout completed; earlier `10:06Z` requests saw the old pre-`a30b14a` container error. |
| `ads.txt` | **PASS** | `HTTP 200`, `text/plain`, `59` bytes, exact line `google.com, pub-4688273676746522, DIRECT, f08c47fec0942fa0\n`. |
| `robots.txt` | **PASS** | `HTTP 200`, allows `Mediapartners-Google` and `Google-adstxt`, disallows admin/api/user-auth paths. *(Note: references `/sitemap.xml`, which is 404.)* |
| `sitemap.xml` | **FAIL** | `HTTP 404` (Apache default 404 page leaking server version & port `10000`). |
| HTTPS Redirect (`HTTP → HTTPS`) | **PASS** | `http://codeloopyt.site/` → `301 https://codeloopyt.site/`. |
| Internal `.html`/`.php`/path Redirects | **FAIL** | `.htaccess` emits `302` redirects to `http://codeloopyt.site:10000/...` (plain HTTP + internal port leak). |
| Homepage (`/`) SSR & Stats | **FAIL** | Raw HTML shows `statTotal=0` and `"Loading listings from database…"`; client JS later loads `52` listings. |
| Job Detail (`/detail?id=...`) SEO & UX | **FAIL** | Missing `<h1>`, canonical, meta description, `JobPosting` JSON-LD; returns HTTP `200` on missing/invalid ID. |
| Blog / Career Guides (8 articles + `/blog`) | **PASS** *(content)* / **NEEDS IMPROVEMENT** *(UX/meta)* | All 8 guides return `200`, match title claims (`25` HR, `60` Java, `25` SQL), `0` `??`/`\uFFFD` corruption, canonical + JSON-LD present; `/blog` topic chips are non-functional self-links, `blog-java-interview-questions.html` lacks `dateModified`, `/blog/nonexistent-post` returns `500`. |
| Job Listing Data Quality (52 live rows) | **FAIL** | `52/52` placeholder date `2026-12-31`, `52/52` `categoryId: null`, `52/52` `type: "online"`, `29/52` empty `applyLink`, `36/52` repeated boilerplate. `freshershunt.in` links properly stripped (`0`). |
| Trust & Legal Pages (`/about`, `/privacy`, `/terms`, `/disclaimer`) | **PASS** | Honest, complete, AdSense cookie/opt-out/DPDP disclosures, consistent Chennai publisher details, `0` ads, `<main>` landmarks present. |
| Contact Page & Submission (`/contact`, `POST /api/contact`) | **FAIL** | Missing `<main>`, meta description, canonical, favicon, `#errorMsg`; `contact.js` posts to missing `/api/contact` (`404`); no CSRF/rate-limit/honeypot in `contact.php`. |
| Security & Internal File Protection | **FAIL** | `/backup-index/index` returns `200` (`13,036` bytes), `/config/db` returns `200`; `X-Powered-By: PHP/8.2.37` & Apache `Port 10000` leaked; missing `HSTS`, `CSP`, `Permissions-Policy`; wildcard CORS (`*`) in `api/index.php`; raw `$e->getMessage()` in 7 PHP APIs; missing `Secure` proxy check on PHP admin cookie. |
| Ad Placement & Mobile/Desktop UX | **FAIL** | Blank `885×280`/`300×600` ad boxes push homepage jobs below the fold; solid black `375×375` ad iframes overflow padded content on mobile `/detail`; dark rectangle on `/blog/sql-interview-questions` sidebar; `/detail` renders ads even when `applyLink` is empty or invalid. |
| Core Web Vitals (LCP/INP/CLS lab metrics) | **NOT VERIFIED** | Lighthouse / CrUX field metrics were not run against live Render during this audit. |
| Live Admin Authenticated Flows & Valid Contact Write | **NOT VERIFIED** | Read-only audit intentionally did not log in as admin or submit real contact messages. |

---

## 2. Live Routes & Endpoints Checked

| Route / Endpoint | HTTP Status | Bytes | Status | Evidence / Notes |
| --- | --- | --- | --- | --- |
| `http://codeloopyt.site/` | `301` → `https://codeloopyt.site/` | — | **PASS** | Clean HTTPS upgrade. |
| `https://codeloopyt.site/` (`10:06Z`, pre-rollout) | `200` | `267` | **FAIL** | Returned raw TiDB Cloud TLS JSON error (`SQLSTATE[HY000] [1105]... XAMPP Control Panel`). |
| `https://codeloopyt.site/` (`10:15Z`, post-rollout) | `200` | `13,153` | **FAIL** | Raw HTML has `statTotal=0`, `hasLoadingJobs=true`, `hasCards=false`, `h1="Interview Drives & Career Prep Guides"`. |
| `/healthz` (`10:15:31Z`) | `200` | `78` | **PASS** | `{"status":"ok","database":"connected","timestamp":"2026-12-23T10:15:31+00:00"}`. |
| `/ads.txt` | `200` | `59` | **PASS** | `google.com, pub-4688273676746522, DIRECT, f08c47fec0942fa0\n`. |
| `/robots.txt` | `200` | `290` | **PASS** | Allows `Mediapartners-Google` & `Google-adstxt`; references broken `/sitemap.xml`. |
| `/sitemap.xml` | `404` | `320` | **FAIL** | Default Apache 404 (`Apache/2.4.72 (Debian) Server at codeloopyt.site Port 10000`). |
| `/api/listings` (`10:15Z`) | `200` | `95,748` | **PASS** *(API)* / **FAIL** *(data)* | `52` rows; `placeholderDate: 52`, `emptyApply: 29`, `nullCat: 52`, `types: { online: 52 }`, `boilerplate: 36`, `freshershunt: 0`, `applyHostsCount: 20`. |
| `/api/categories` (`10:06Z`, pre-rollout) | `500` | `267` | **NOT VERIFIED** *(post-rollout)* | Hit old TLS error at `10:06Z`; not re-probed to avoid rate limits. |
| `/api/questions` (`10:06Z`, pre-rollout) | `500` | `267` | **NOT VERIFIED** *(post-rollout)* | Hit old TLS error at `10:06Z`; not re-probed to avoid rate limits. |
| `/api/admin/listings` | `401` | `73` | **PASS** | Properly rejects unauthenticated access (`Authentication required.`). |
| `/api/user/session` | `404` | `56` | **FAIL** | Called on nearly every page by `user-header.js`, generating console 404 noise. |
| `/api/healthz.php` | `404` | `54` | **PASS** | Routed through `api/index.php`; real health check is `/healthz`. |
| `POST /api/contact` (invalid payload) | `404` | `49` | **FAIL** | `{"error":"API endpoint not found: \/api\/contact"}` — breaks `contact.js` submissions. |
| `/detail?id=09b725c1-9d52-4c34-b696-8ad906157fd4` | `200` | `9,363` | **FAIL** | `h1Count=0`, `hasCanonical=false`, `hasMetaDesc=false`, `hasLdJson=false`. |
| `/detail?id=nonexistent-test-id` | `200` | `2,526` | **FAIL** | Soft-404 (returns HTTP `200` `"Listing Not Found"` instead of HTTP `404`). |
| `/detail` (no `id`, pre-rollout) | `200` | `267` | **FAIL** | Saw old TLS error at `10:06Z`; post-rollout `detail.php` does not emit HTTP `404` when `$id` is empty. |
| `/blog` | `200` | `11,573` | **NEEDS IMPROVEMENT** | `565` words, canonical OK, `0` OG tags, 8 topic chips all link to `/blog`. |
| `/blog/hr-interview-questions` | `200` | `22,100` | **PASS** | `2,371` words, **25/25** Q&As, `0` `??`/`\uFFFD`, canonical + JSON-LD (`datePublished: 2026-05-01`, `dateModified: 2026-12-23`), 3 verified ad slots. |
| `/blog/java-interview-questions` | `200` | `52,814` | **PASS** *(minor)* | `4,990` words, **60/60** Q&As, `0` `??`/`\uFFFD`, canonical + JSON-LD (`datePublished: 2026-03-20`, missing `dateModified`), 4 verified ad slots. |
| `/blog/sql-interview-questions` | `200` | `16,095` | **PASS** | `1,352` words, **25/25** Q&As, `0` `??`/`\uFFFD`, canonical + JSON-LD (`2026-12-23`), 3 verified ad slots. |
| `/blog/how-to-spot-fake-job-offers` | `200` | `11,272` | **PASS** | `907` words, canonical + JSON-LD (`2026-12-23`), 3 verified ad slots. |
| `/blog/aptitude-test-tips` | `200` | `15,730` | **PASS** | `1,442` words, canonical + JSON-LD (`2026-02-20` / `2026-12-23`), 4 verified ad slots. |
| `/blog/crack-technical-interview` | `200` | `13,302` | **PASS** | `1,087` words, canonical + JSON-LD (`2026-04-10` / `2026-12-23`), 3 verified ad slots. |
| `/blog/fresher-resume-tips` | `200` | `13,603` | **PASS** | `1,178` words, canonical + JSON-LD (`2026-04-15` / `2026-12-23`), 4 verified ad slots. |
| `/blog/walk-in-interview-tips` | `200` | `13,400` | **PASS** | `1,200` words, canonical + JSON-LD (`2026-03-25` / `2026-12-23`), 4 verified ad slots. |
| `/blog/nonexistent-post` | `500` | `656` | **FAIL** | Apache Internal Server Error (rewrite loop / failure instead of `404`). |
| `/about` | `200` | `5,038` | **PASS** | `336` words, `<main>`, canonical, OG, `0` ads, honest publisher disclosure. |
| `/privacy` | `200` | `7,369` | **PASS** | `647` words, `<main>`, canonical, OG, `0` ads, full AdSense/cookie/opt-out/DPDP disclosures. |
| `/terms` | `200` | `4,750` | **PASS** | `378` words, `<main>`, canonical, OG, `0` ads. |
| `/disclaimer` | `200` | `4,674` | **PASS** | `305` words, `<main>`, canonical, OG, `0` ads, fraud warning + non-affiliation. |
| `/contact` | `200` | `3,683` | **FAIL** | Served by `contact.php`: no `<main>`, no meta desc, no canonical, no `#errorMsg`, broken `POST /api/contact`. |
| `/admin` | `302` → `/admin-login` | `0` | **PASS** *(auth)* | Redirects unauthenticated visitors; `no-store` set. |
| `/admin-login` | `200` | `1,684` | **FAIL** | PHP `session_start()` warning leaked, JS `TypeError` (`admin-login.js:9`), `"InterviewEdge"` branding, pre-fills `admin`, no `noindex` or `<h1>`. |
| `/admin/login` | `302` | `348` | **FAIL** | Redirects to `http://codeloopyt.site:10000/admin-login` (HTTPS downgrade + port leak). |
| `/user-login` | `200` | `1,637` | **PASS** | `noindex, nofollow`, `0` ads, `<main>` present. *(Note: backend `/api/user/session` returns 404 on PHP stack.)* |
| `/user-register` | `200` | `3,214` | **PASS** *(UI)* | `0` ads. *(Registration backend depends on Node API routes not implemented in `api/index.php`.)* |
| `/user-dashboard` | `200` | `5,050` | **PASS** *(UI)* | `noindex`, `0` ads, `<main>` present. |
| `/questions`, `/interview-questions`, `/login` | `404` | `320` | **NEEDS IMPROVEMENT** | Raw default Apache 404 page (not styled `404.html`). |
| `/index.html`, `/about.html`, `/blog.html`, `/privacy.html` | `302` | `337–344` | **FAIL** | Redirect to `http://codeloopyt.site:10000/...` instead of `301 https://codeloopyt.site/...`. |
| `/database.sql`, `/README.md`, `/Dockerfile`, `/docker-entrypoint.sh`, `/generate-admin-hash.js`, `/generate-hash.js`, `/.env`, `/.git/config`, `/package.json`, `/server.js`, `/Job_Openings_Chennai_TN_Bangalore_Hyderabad.xlsx` | `403` | `323` | **PASS** *(blocked)* / **NEEDS IMPROVEMENT** | Blocked from reading by `.htaccess`, though default Apache 403 leaks `Apache/2.4.72 (Debian) ... Port 10000`. |
| `/sql/schema.sql`, `/scripts/hash-admin-password.js` | `404` | `320` | **PASS** *(blocked)* | Not accessible publicly. |
| `/backup-index/index.html` → `/backup-index/index` | `302` → **`200`** | `13,036` | **FAIL** | **Exposed obsolete homepage** with AdSense tags publicly accessible! |
| `/config/db.php` → `/config/db` | `302` → **`200`** | `0` | **FAIL** | **Direct execution of internal PHP config file** (directory not denied in `.htaccess`). |

---

## 3. Prioritized Findings & Exact File Locations

### Critical Priority (Must Fix Immediately)
1. **Runtime mismatch: Render runs PHP/Apache (`Dockerfile`) while recent SSR/SEO/security/API fixes live in Node.js (`server.js`).**
   - **Impact:** Breaks `/sitemap.xml` (`404`), `POST /api/contact` (`404`), `/api/user/session` (`404`), `301` HTTPS canonical redirects, styled `404.html`, `HSTS`/`Permissions-Policy`, and SSR job pages/JSON-LD.
   - **Decision Required:** Either switch Render service `interview-hub-1` to the Node.js runtime (`npm start` / `server.js`) **OR** port full parity into Apache/`.htaccess`/PHP.
   - **Files:** [Dockerfile](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/Dockerfile), [.htaccess](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/.htaccess), [server.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/server.js).
2. **`/sitemap.xml` returns HTTP `404`** while declared in [robots.txt](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/robots.txt#L17).
   - **Fix:** Expose a PHP sitemap endpoint (`api/sitemap.php` + `.htaccess` rewrite) if staying on PHP/Apache, or deploy Node.js `server.js` (line `1968`).
3. **Contact form is broken on live PHP/Apache (`POST /api/contact` → `404`).**
   - **Files:** [contact.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/contact.php), [contact.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/contact.js#L38), [api/index.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/index.php).
   - **Details:** `contact.php` loads `contact.js`, which intercepts submission and calls `fetch("/api/contact")`. `api/index.php` has no `contact` route, and `contact.php` lacks `#errorMsg` so failures show nothing to users.
4. **Exposed internal/backup paths: `/backup-index/index` (`HTTP 200`, `13,036` B) & `/config/db` (`HTTP 200`).**
   - **Files:** [.htaccess](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/.htaccess#L84), [Dockerfile](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/Dockerfile#L19).
   - **Fix:** Deny `backup-index/`, `config/`, `sql/`, and `scripts/` in `.htaccess` (and exclude them from Docker image copy via `.dockerignore`).
5. **All `52` live job listings share placeholder date `2026-12-31` and poor data completeness.**
   - **Evidence (`/api/listings`):** `52/52` date `2026-12-31` (will auto-hide on Jan 1, 2027), `29/52` empty `applyLink`, `52/52` `categoryId: null`, `52/52` `type: "online"`, `36/52` boilerplate `"What the role typically involves"`.
   - **Fix:** Review and execute the approved DB cleanup plan with verified backup, genuine dates, verified categories/types, and original descriptions (never invent job data).

### High Priority
6. **Homepage (`index.php`) emits `statTotal=0` and `"Loading listings from database…"` in raw HTML.**
   - **File:** [index.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.php#L14-L46), [index.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.php#L158-L163).
   - **Details:** `$initialListings` is queried (lines `35–41`) and never rendered; an exception in the `try` block silently zeros all stats.
7. **Job Detail (`detail.php`) missing SEO essentials & proper 404 status.**
   - **File:** [detail.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/detail.php#L50-L169).
   - **Issues:** Missing `<h1>` (uses `<div class="detail-title">` at line `103`), missing `<link rel="canonical">`, missing `<meta name="description">`, missing `JobPosting` JSON-LD, returns HTTP `200` for missing/invalid IDs, and renders sidebar ad unconditionally (even on not-found or empty `applyLink` pages).
8. **Plain-HTTP + internal port `:10000` leaked in `.htaccess` `302` redirects.**
   - **File:** [.htaccess](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/.htaccess#L22-L45).
   - **Fix:** Use `R=301` with explicit `https://codeloopyt.site/...` (or disable `UseCanonicalPort` / use proxy-aware redirects).
9. **AdSense blank/dark placeholder boxes & mobile overflow on `/detail`.**
   - **Observed live:** Desktop homepage shows `885×280` & `300×600` blank voids above the fold pushing job cards to `y=924`; mobile `/detail` shows two solid black `375×375` AdSense iframes overflowing the `343px` content column (`x=0..375`), pushing job details off the first screen; `/blog/sql-interview-questions` sidebar shows a solid dark rectangle.
   - **Files:** [ads.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/ads.js), [detail.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/detail.php), [detail.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/detail.css), [blog-article.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/blog-article.css), [index.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.css).
10. **Raw PHP `session_start()` warning & JS `TypeError` on `/admin-login`.**
    - **Files:** [config/auth.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/config/auth.php#L7-L9), [admin-login.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/admin-login.php), [admin-login.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/admin-login.js#L9).
    - **Details:** Prints `/var/www/html/config/auth.php on line 8`, shows `"InterviewEdge"` instead of `"CodeLoop"`, pre-fills `admin`, lacks `noindex` & `<h1>`, and lacks login rate limiting.
11. **PHP API error leakage, wildcard CORS, and insecure cookie check behind proxy.**
    - **Files:** [api/index.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/index.php#L8), [api/listings.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/listings.php#L7) (and lines `40`, `60`, `75`), [api/questions.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/questions.php#L90), [api/categories.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/categories.php#L23), [api/admin_listings.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/admin_listings.php#L43), [api/admin_admins.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/admin_admins.php#L53), [api/admin_activity.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/admin_activity.php#L103), [api/admin_users.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/api/admin_users.php#L56), [config/auth.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/config/auth.php#L125).
    - **Fix:** Replace raw `$e->getMessage()` with `error_log(...)` + generic message; restrict CORS to `https://codeloopyt.site`; check `$_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https'` when setting the `Secure` flag on admin cookies; add CSRF/Origin validation and rate limiting on login & contact endpoints.
12. **`/blog/nonexistent-post` returns HTTP `500`.**
    - **File:** [.htaccess](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/.htaccess#L66-L79).

### Medium Priority
13. **Missing security & server-hiding headers on Apache:** Missing `Strict-Transport-Security`, `Permissions-Policy`, `Content-Security-Policy`; exposes `X-Powered-By: PHP/8.2.37` and Apache footer `Apache/2.4.72 (Debian) Server at codeloopyt.site Port 10000` (`ServerTokens Prod`, `ServerSignature Off`, `expose_php = Off`).
14. **Repeated `GET /api/user/session` → `404` console noise** across public pages (caused by `user-header.js` calling a Node-only route on the PHP/Apache stack).
15. **Non-functional taxonomy & footer links:** Homepage footer `Online/Offline/Walk-in Drives` all point to `#listings` without filtering; `/blog` `"Browse Topics"` chips (8 tags) all link back to `/blog` without filtering; `/detail` footer omits `Blog`; `/contact` footer omits `Blog` and `Contact`; homepage header/footer publicly expose `Admin Panel` (`/admin`).
16. **Unsupported/stale copy on PHP templates:** [index.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.php#L62) OG description still reads `"Daily updated job interviews..."`; [blog.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/blog.php#L34) says `"insider tips to help you land your dream job"` / `"most comprehensive Java interview question bank"`; [contact.php](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/contact.php#L76) promises `"We respond to all emails within 24 hours."`.
17. **Contact page (`contact.php`) SEO & spam protection:** Missing `<meta name="description">`, canonical, OG tags, favicon, `<main>`, `#errorMsg`, CSRF token, rate limit, and honeypot.

### Low Priority
18. **Branding & minor metadata polish:** Standardize `Codeloop` vs `CodeLoop` (and remove `InterviewEdge` from `admin-login.php`); add `dateModified` to `blog-java-interview-questions.html` JSON-LD; add `noindex` to `admin.php` and `admin-login.php`; add descriptive `alt` text on logo `11zon_cropped.png`; fix faint grey breadcrumb text (`American Chase`) on `/detail`; add OG tags to `blog.php`; remove empty hidden `<a href="">` observed in `/about` header; configure `ErrorDocument 404 /404.html` in `.htaccess`.

---

## 4. Browser QA Summary (Desktop `1280×800` & Mobile `390×844`)

- **Host-verified screenshot captured:** `browser_evidence/a210dcfe-39af-47c3-a857-db29e11bcb33/final_step_53.png` (desktop `/detail?id=09b725c1-9d52-4c34-b696-8ad906157fd4`, visually confirming faint breadcrumb contrast, `31 December 2026` placeholder date across main + all 6 related cards, and repeated `"What the role typically involves"` boilerplate).
- **Desktop (`1280×800`):**
  - Homepage loaded `52` listings (`9` cards/page, 6 pages) after DB recovery; ticker `.ticker-track` (`11148px`) clips cleanly on left edge under `LIVE` badge with no vertical overlap; blank `885×280` & `300×600` ad boxes push cards below the fold (`y=924`).
  - `/blog` (8 guides) and individual guides render cleanly (`25` HR, `60` Java, `25` SQL, `0` garbled chars), though unfilled ad slots leave empty voids or a dark rectangle on SQL sidebar.
  - `/about`, `/privacy`, `/terms`, `/disclaimer` render cleanly with `0` ads and `<main>` landmarks.
- **Mobile (`390×844`):**
  - Homepage, `/blog/hr-interview-questions`, `/contact`, and `/privacy`: `0` page-level horizontal overflow (`html` `375px` inside `15px` scrollbar); mobile nav menu works; main article content appears **before** sidebar (`y=112.6` vs `y=12334.5` on HR guide, `y=77` vs `y=2333.8` on `/detail`).
  - **Defect on mobile `/detail`:** Two solid black `375×375` AdSense iframes overflow the `343px` content column (`x=0..375`) and push all job content off the first viewport. `"Back to Listings"` fits on 1 line; `"Apply on Official Portal →"` is cleanly separated from ads.

---

## 5. AdSense Code & Slot Audit

- **Publisher ID:** `ca-pub-4688273676746522` consistently configured across all AdSense-enabled pages and `ads.txt`.
- **Fake ad slots (`1122334455`, `2233445566`, `5566778899`):** **0 found** in codebase or live HTML (**PASS**).
- **Verified ad slot IDs in use:** `8556272397`, `8221230477`, `8061448376`, `2429847741`.
- **Restricted / auth / legal pages:** `0` ad scripts or slots on `/about`, `/privacy`, `/terms`, `/disclaimer`, `/contact`, `/admin`, `/admin-login`, `/user-login`, `/user-register`, `/user-dashboard` (**PASS**).
- **Backup file risk:** `backup-index/index.html` and `backup-index/index1.html` contain AdSense scripts and `/backup-index/index` is live with `HTTP 200` (**FAIL**).
- **Empty/unfilled ad suppression:** `detail.php` renders ad slots even on missing/empty-applyLink listings, and CSS reserves large blank/black boxes when unfilled (**FAIL**).

---

## 6. Recommended Action Plan (In Order)

1. **Choose ONE canonical production runtime on Render (`interview-hub-1`)**:
   - *Recommended (fastest, lowest risk):* Switch Render from `Dockerfile` (PHP/Apache) to **Node.js (`npm start` → `node server.js`)** so dynamic `/sitemap.xml`, `POST /api/contact`, `/api/user/session`, SSR `/` + `/detail` with `JobPosting` JSON-LD, `301` HTTPS redirects, styled `404.html`, `HSTS`, and full security blocklist immediately go live. *(Verify all required env vars: `DB_HOST`, `DB_PORT=4000`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL=true`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `JWT_SECRET`, `PUBLIC_ORIGINS`, `NODE_ENV=production`.)*
   - *Alternative (if keeping PHP/Apache):* Fix `.htaccess` (block `backup-index/`, `config/`, `sql/`, `scripts/`, fix `301 https://` redirects, add `ErrorDocument 404 /404.html`, fix `/blog/*` `500`, add `api/sitemap.php` + `/api/contact` + `/api/user/session`), fix `index.php` SSR & `detail.php` `<h1>`/canonical/JSON-LD/`404`, replace `contact.php` with `contact.html` parity, fix `config/auth.php` (`session_start()` warning + `X-Forwarded-Proto` cookie flag), and strip `$e->getMessage()` + wildcard CORS in all 7 PHP API files.
2. **Fix unfilled AdSense placeholder CSS / sizing** (especially mobile `/detail` `375×375` dark iframe overflow and above-the-fold desktop homepage voids).
3. **Execute the reviewed MySQL listing cleanup** after verified backup: replace `2026-12-31` placeholders with real verified dates (before Jan 1, 2027!), populate `category_id` & accurate `interview_type`, rewrite boilerplate descriptions with verified details, and archive closed/unverifiable vacancies.
4. **Re-run read-only live QA** across desktop (`1280×800`) and mobile (`390×844`) — confirm `0` console errors, `sitemap.xml` `200`, `POST /api/contact` validation `400`, `/backup-index/index` `404`, and `detail` `<h1>` + JSON-LD + `404` on invalid ID — **then** decide whether to submit for Google AdSense review.

---

## 7. Node.js Migration Preparation & Local Verification (Phase 1–4)

- **Migration Readiness Status:** **READY TO DEPLOY (code)** — **NOT PUSHED / NOT DEPLOYED**. After deployment and live verification, complete the 52-row MySQL DB cleanup before submitting for AdSense review.
- **No production DB data, schema, env vars, commits, or Render settings were modified.**

### Files Prepared for Node.js Migration
| File | Change |
| --- | --- |
| [Dockerfile](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/Dockerfile) | Converted from `php:8.2-apache` to hardened `node:20-slim` with `ca-certificates`, `NODE_ENV=production`, `npm ci --omit=dev`, non-root `USER node`, `EXPOSE 3000`, `CMD ["npm", "start"]`. Allows existing Render Docker service `interview-hub-1` to run Node.js directly with no new service. |
| [.dockerignore](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/.dockerignore) | Excludes `backup-index`, `config`, `api`, `sql`, `scripts`, `test`, `*.sql`, `*.md`, `*.xlsx`, `*.xls`, `*.php`, `*.ps1`, `.htaccess`, `docker-entrypoint.sh`, `generate-*.js`. |
| [admin.html](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/admin.html) | Removed stray `<?php ... ?>` / `<?= ... ?>` tags (would have leaked raw PHP source under Express), added `noindex, nofollow`, updated badge to `Node.js & MySQL Connected`, fixed absolute asset paths (`/favicon.png`, `/admin.css`, `/admin.js`). |
| [admin-login.html](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/admin-login.html) | Replaced `Cloud SQL` with `MySQL`, promoted logo to `<h1>`. |
| [admin-login.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/admin-login.js) | Added null guards on `passwordToggle`, `passwordInput`, `form`, `loginButton`. |
| [server.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/server.js) | Added `GET /api/user/status` (returns `200 { authenticated: false }` signed-out; keeps `/api/user/session` returning `401`); suppressed **both** top and sidebar AdSense blocks server-side when `!isCompleteListing`; omitted placeholder `2026-12-31` `validThrough` in `JobPosting` JSON-LD and displayed honest `"Check official portal"` / `"Not published — check official portal"` text; added contact honeypot (`website`). |
| [user-header.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/user-header.js) | Switched from `/api/user/session` (`401`) to `/api/user/status` (`200`) to eliminate console errors on public pages. |
| [detail.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/detail.js) | Formats placeholder `2026-12-31` honestly; checks `/api/user/status` before `/api/user/saved-listings` to eliminate unauthenticated `401` fetches on `/detail`. |
| [index.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.js) | Formats placeholder `2026-12-31` as `"Check official portal"`. |
| [detail.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/detail.css), [index.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.css), [blog.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/blog.css), [blog-article.css](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/blog-article.css) | Fixed `.ad-banner[hidden] { display: none !important; }` (previously overridden by `display: flex;`), capped `.ad-banner iframe, .adsbygoogle iframe { max-width: 100% !important; }`, and fixed faint `.breadcrumb span` contrast on `detail.css` (`var(--muted)`). |
| [index.html](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/index.html) | Replaced stale OG description `"Daily updated job interviews..."` with honest phrasing matching meta description. |
| [blog.html](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/blog.html) | Toned down exaggerated copy and updated all 8 `"Browse Topics"` chips to link directly to their corresponding `/blog/<slug>` guides. |
| [blog-java-interview-questions.html](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/blog-java-interview-questions.html) | Added `"dateModified": "2026-12-23"` to JSON-LD. |
| [contact.html](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/contact.html), [contact.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/contact.js) | Added hidden `website` honeypot field for spam protection. |
| [test/adsense-readiness.test.js](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/test/adsense-readiness.test.js) | Added 10 tests covering `sitemap.xml`, `ads.txt`, `robots.txt`, 20 blocked internal/backup paths (`404`), homepage SSR, detail SEO/404/ad-suppression, `/blog/nonexistent-post` (`404`), `POST /api/contact` persistence & honeypot, `/api/user/status`, `admin.html`/`Dockerfile`, and DB error non-leakage/no wildcard CORS. |

### Automated & Local Browser Verification Results
- `node --check` on `server.js`, `database.js`, `admin-login.js`, `user-header.js`, `contact.js`, `detail.js`, `index.js`: **PASS (0 errors)**
- `npm.cmd test`: **PASS (26/26)** (`10` `adsense-readiness`, `10` `auth`, `6` `db-tls`)
- `smoke_test.js`: **PASS (14/14)**
- `verify_static.js`: **PASS** (`CHECKED_HTML=20 JSON_LD_VALID=9 SSR_TARGETS_OK=10/10 ERRORS=0`)
- Local Browser QA (`http://127.0.0.1:4173`, mock read-only DB; host-verified screenshot `browser_evidence/a16a0f7a-c7b5-48d9-9303-ed210fdb9f06/final_step_28.png`):
  - **Desktop (`1280×800`):** `/` SSR cards/stats/honest placeholder date (`Check official portal`), `/detail` H1/breadcrumb contrast/canonical/`JobPosting` JSON-LD (no `2026-12-31` `validThrough`), `/blog` 8 guides + distinct topic chip links, `/admin-login` `CodeLoop` + `MySQL` + `<h1>` + `0` JS errors, `/contact` `<main>` + hidden honeypot + `#errorMsg`, `/blog/nonexistent-post` & `/detail?id=bad` styled `404` — all **PASS**, `0` horizontal overflow.
  - **Mobile (`390×844`):** `/`, `/detail`, `/blog/hr-interview-questions` — all **PASS**, `0` horizontal overflow, `main` renders before `aside`, nav links visible, clean Apply button separation.
  - *Follow-up note from local browser QA:* External Google AdSense script (`adsbygoogle.js`) was blocked/offline during local preview and showed one hidden auto-injected `<ins class="adsbygoogle">` on the ad-suppressed detail page (server HTML contained `0`). The unauthenticated `/api/user/saved-listings` `401` observed during local QA was fixed in `detail.js` right afterward (now checks `/api/user/status` first).

### Exact Render Migration Instructions (`interview-hub-1`)
1. **No new Render service needed.** Because [Dockerfile](file:///c:/Users/arul%20prabeen/Documents/GitHub/interview-hub/Dockerfile) now builds and runs Node.js (`CMD ["npm", "start"]`), keeping `interview-hub-1` as a Docker service will automatically migrate it to Node.js `server.js` on the next deploy — **or**, if Render allows editing Runtime in Settings, you may select **Node** with Build Command `npm ci --omit=dev` and Start Command `npm start`.
2. **Verify Required Environment Variables** in Render → `interview-hub-1` → Environment *(do not print or commit secrets)*:
   - `NODE_ENV=production`
   - `DB_HOST`, `DB_PORT=4000`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL=true` *(optional: `DB_SSL_CA=/etc/ssl/certs/ca-certificates.crt`)*
   - `ADMIN_USERNAME`
   - `ADMIN_PASSWORD_HASH` *(valid bcrypt hash with cost factor ≥ 12 — required by `server.js` at startup!)*
   - `JWT_SECRET` *(at least 32 random bytes — required by `server.js` at startup!)*
   - `PUBLIC_ORIGINS=https://codeloopyt.site`
   - *Optional:* `CONTACT_WEBHOOK_URL`
   - *(PHP-only `ADMIN_SESSION_SECRET` is no longer required once on Node.js.)*
3. **Commit, push to `Praveenn-22/interview-hub` `main`, and trigger Manual Deploy** (after confirming all required env vars above are set, especially `ADMIN_PASSWORD_HASH` and `JWT_SECRET`, or `server.js` will intentionally fail fast at startup!).
4. **Post-Deploy Live Smoke Checklist:**
   - `GET /healthz` → `200 {"status":"ok"}`
   - `GET /sitemap.xml` → `200` valid XML
   - `GET /ads.txt` → `200` exact publisher line
   - `GET /` → `200` SSR cards & non-zero stats (no `"Loading jobs"`)
   - `GET /detail?id=<valid>` → `200` `<h1>`, canonical, `JobPosting` JSON-LD
   - `GET /detail?id=bad` & `GET /blog/nonexistent-post` → styled `404`
   - `GET /backup-index/index` & `GET /config/db` → `404`
   - `POST /api/contact` (invalid payload) → `400` validation JSON (not `404`)
   - `GET /api/user/status` → `200 {"authenticated":false}`
   - Re-check desktop (`1280×800`) and mobile (`390×844`) for AdSense rendering and Auto Ads placement on restricted/incomplete pages.
   - Complete the reviewed 52-row MySQL DB cleanup (genuine dates before Jan 1, 2027, categories, types, descriptions) prior to requesting Google AdSense review.
5. **Rollback Plan:** If startup fails due to a missing env var, revert to the previous Render deploy in the Render Events tab while setting the missing env var, then redeploy.
