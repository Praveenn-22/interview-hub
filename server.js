"use strict";

require("dotenv").config();

const bcrypt = require("bcrypt");
const cookieParser = require("cookie-parser");
const crypto = require("node:crypto");
const express = require("express");
const fs = require("node:fs");
const rateLimit = require("express-rate-limit");
const jwt = require("jsonwebtoken");
const path = require("node:path");
const pool = require("./database");
const mysql = require("mysql2/promise");

module.exports = pool;

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";
const ADMIN_USERNAME = requiredEnvironment("ADMIN_USERNAME");
const ADMIN_PASSWORD_HASH = requiredEnvironment("ADMIN_PASSWORD_HASH");
const JWT_SECRET = requiredEnvironment("JWT_SECRET");
const PUBLIC_ORIGINS = (process.env.PUBLIC_ORIGINS || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);
const JWT_TTL_SECONDS = 60 * 60;
const ADMIN_COOKIE_NAME = "interviewedge_admin";
const USER_COOKIE_NAME = "interviewedge_user";
const JWT_ISSUER = "interviewedge";
const ADMIN_JWT_AUDIENCE = "interviewedge-admin";
const USER_JWT_AUDIENCE = "interviewedge-user";
const ROOT = __dirname;
const SITE_URL = "https://codeloopyt.site";
const BLOG_SLUGS = [
  "hr-interview-questions",
  "crack-technical-interview",
  "fresher-resume-tips",
  "java-interview-questions",
  "walk-in-interview-tips",
  "aptitude-test-tips",
  "how-to-spot-fake-job-offers",
  "sql-interview-questions"
];
const BLOCKED_STATIC_PATHS = new Set([
  ".env",
  ".htaccess",
  ".dockerignore",
  ".gcloudignore",
  ".gitignore",
  "env.example",
  "server.js",
  "database.js",
  "database.sql",
  "package.json",
  "package-lock.json",
  "firebase.json",
  "firestore.rules",
  "Dockerfile",
  "docker-entrypoint.sh",
  "README.md",
  "XAMPP_SETUP.md",
  "generate-admin-hash.js",
  "generate-hash.js",
  "composer.json",
  "composer.lock"
]);
const BLOCKED_STATIC_DIRS = new Set([
  ".git",
  ".vscode",
  "node_modules",
  "scripts",
  "sql",
  "test",
  "config",
  "api",
  "backup-index"
]);
const BLOCKED_STATIC_EXTENSIONS = new Set([
  ".sql",
  ".md",
  ".xlsx",
  ".xls",
  ".sh",
  ".php",
  ".env",
  ".gz",
  ".log",
  ".bak",
  ".orig",
  ".swp",
  ".yml",
  ".yaml",
  ".ini"
]);
const STATIC_ASSET_EXT_RE = /\.(?:css|js|png|jpg|jpeg|gif|svg|ico|webp|woff|woff2|ttf)$/i;
const PUBLIC_CACHE_EXT_RE = /\.(?:css|js|png|jpg|jpeg|gif|svg|ico|webp|woff|woff2|ttf)$/i;

function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

if (Buffer.byteLength(JWT_SECRET, "utf8") < 32) {
  throw new Error("JWT_SECRET must contain at least 32 bytes of random data.");
}
// if (!/^\$2[aby]\$\d{2}\$/.test(ADMIN_PASSWORD_HASH) || bcrypt.getRounds(ADMIN_PASSWORD_HASH) < 12) {
//   throw new Error("ADMIN_PASSWORD_HASH must be a bcrypt hash with a cost factor of at least 12.");
// }
if (
    typeof ADMIN_PASSWORD_HASH !== "string" ||
    !/^\$2[aby]\$\d{2}\$/.test(ADMIN_PASSWORD_HASH) ||
    bcrypt.getRounds(ADMIN_PASSWORD_HASH) < 12
) {
    throw new Error(
        "ADMIN_PASSWORD_HASH must be a valid bcrypt hash with a cost factor of at least 12."
    );
}
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
// Redirect Render hostname to canonical domain
app.use((request, response, next) => {
  const host = request.get("host") || "";
  const fwdHost = request.get("x-forwarded-host") || "";
  if (host.includes("interview-hub-1-kvh8.onrender.com") || fwdHost.includes("interview-hub-1-kvh8.onrender.com")) {
    return response.redirect(302, "https://codeloopyt.site" + request.originalUrl);
  }
  next();
});

app.use(express.json({ limit: "50kb" }));
app.use(cookieParser());
app.use((request, response, next) => {
  response.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  });
  if (IS_PROD || request.get("x-forwarded-proto") === "https") {
    response.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  const reqPath = request.path || "";
  if (
    reqPath.startsWith("/api/")
    || reqPath.startsWith("/admin")
    || reqPath.startsWith("/dashboard")
    || reqPath.startsWith("/user-login")
    || reqPath.startsWith("/user-register")
  ) {
    response.set("Cache-Control", "no-store");
  } else if (PUBLIC_CACHE_EXT_RE.test(reqPath)) {
    response.set("Cache-Control", "public, max-age=3600");
  } else {
    response.set("Cache-Control", "public, max-age=300");
  }
  next();
});

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many messages submitted. Please wait 15 minutes or email codeloop9563@gmail.com directly." }
});

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatReadableDate(dateStr) {
  if (!dateStr) return "N/A";
  if (String(dateStr).slice(0, 10) === "2026-12-31") return "Check official portal";
  const parsed = new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function formatTypeLabel(type) {
  const normalized = ["online", "offline", "walkin"].includes(type) ? type : "other";
  return normalized === "walkin" ? "Walk-in" : normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function normalizeListingDescription(description, applyLink) {
  const raw = String(description || "").trim();
  if (!raw) return "Detailed interview information was not provided. Verify the opening on the employer's official careers website before applying.";
  if (cleanUrl(applyLink)) return raw;
  return raw.replace(
    /How to apply:\s*the apply link opens a listing page that explains the drive and points to the official application form\./i,
    "How to apply: No direct external application link is currently attached to this listing. Search for this role title on the company's official careers portal or LinkedIn page, and never pay any fee to apply."
  );
}

function truncateText(value, maxLength) {
  const clean = String(value || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function safeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function loadTemplate(filename) {
  return fs.readFileSync(path.join(ROOT, filename), "utf8");
}

function send404Page(response) {
  try {
    response.status(404).type("html").send(loadTemplate("404.html"));
  } catch {
    response.status(404).send("Page not found.");
  }
}

async function renderHomePage(request, response) {
  let html;
  try {
    html = loadTemplate("index.html");
  } catch {
    response.sendFile(path.join(ROOT, "index.html"));
    return;
  }
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.interview_date >= CURDATE() ORDER BY i.created_at DESC`
    );
    const listings = rows.map(mapListing);
    const today = new Date().toISOString().slice(0, 10);
    const totals = {
      total: listings.length,
      online: listings.filter(d => d.type === "online").length,
      offline: listings.filter(d => d.type === "offline").length,
      walkin: listings.filter(d => d.type === "walkin").length,
      today: listings.filter(d => String(d.date || "").slice(0, 10) === today).length
    };
    const companyCounts = {};
    listings.forEach(d => {
      if (d.company) companyCounts[d.company] = (companyCounts[d.company] || 0) + 1;
    });
    const topCompaniesHtml = Object.entries(companyCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([company, count]) => `<div class="company-item" data-company="${encodeURIComponent(company)}" role="button" tabindex="0"><span>${escapeHtml(company)}</span><span class="co-count">${count}</span></div>`)
      .join("");
    const cardsHtml = listings.length
      ? listings.slice(0, 9).map((d, i) => {
        const type = ["online", "offline", "walkin"].includes(d.type) ? d.type : "other";
        const desc = truncateText(normalizeListingDescription(d.description, d.applyLink), 180);
        const tags = (d.skills || []).slice(0, 3).map(s => `<span class="tag">${escapeHtml(s)}</span>`).join("");
        return `
        <article class="card card-delay-${i}" data-detail-id="${encodeURIComponent(d.id)}" tabindex="0">
          <div class="card-meta">
            <span class="badge badge-co">${escapeHtml(d.company)}</span>
            <span class="badge badge-${type}">${escapeHtml(formatTypeLabel(type))}</span>
            <span class="card-date">${escapeHtml(formatReadableDate(d.date))}</span>
          </div>
          <h3 class="card-title">${escapeHtml(d.role)}</h3>
          <p class="card-desc">${escapeHtml(desc)}</p>
          <div class="card-footer">
            <div class="card-tags">${tags}</div>
            <a class="card-link" href="/detail?id=${encodeURIComponent(d.id)}">View &amp; Prepare →</a>
          </div>
        </article>`;
      }).join("")
      : '<div class="empty-state"><div class="empty-icon">📚</div><p>No active interview drives are currently published. Explore our preparation guides below while new openings are reviewed.</p><p style="margin-top:0.5rem;"><a href="/blog" class="blog-all-link">Browse Career Guides →</a></p></div>';

    if (!listings.length) {
      html = html.replace("<body>", '<body data-ads-suppressed="true">');
    }
    html = html
      .replace(/(<div class="hstat-val" id="statTotal">)[^<]*(<\/div>)/, `$1${totals.total}$2`)
      .replace(/(<div class="hstat-val" id="statOnline">)[^<]*(<\/div>)/, `$1${totals.online}$2`)
      .replace(/(<div class="hstat-val" id="statWalkin">)[^<]*(<\/div>)/, `$1${totals.walkin}$2`)
      .replace(/(<div class="hstat-val" id="statToday">)[^<]*(<\/div>)/, `$1${totals.today}$2`)
      .replace(/(<span class="stat-val" id="sw-total">)[^<]*(<\/span>)/, `$1${totals.total}$2`)
      .replace(/(<span class="stat-val" id="sw-online">)[^<]*(<\/span>)/, `$1${totals.online}$2`)
      .replace(/(<span class="stat-val" id="sw-offline">)[^<]*(<\/span>)/, `$1${totals.offline}$2`)
      .replace(/(<span class="stat-val" id="sw-walkin">)[^<]*(<\/span>)/, `$1${totals.walkin}$2`)
      .replace(/(<span class="stat-val" id="sw-today">)[^<]*(<\/span>)/, `$1${totals.today}$2`)
      .replace(/<div class="cards-grid" id="cardsGrid">[\s\S]*?<\/div>\s*<div class="pagination"/, `<div class="cards-grid" id="cardsGrid">${cardsHtml}</div>\n\n    <div class="pagination"`)
      .replace('<div class="widget-bd" id="companyList"></div>', `<div class="widget-bd" id="companyList">${topCompaniesHtml}</div>`);
  } catch (error) {
    console.warn("Homepage SSR fallback:", error && error.message ? error.message : error);
  }
  response.type("html").send(html);
}

async function renderDetailPage(request, response) {
  const id = typeof request.query.id === "string" ? request.query.id.trim() : "";
  if (!id || !isListingId(id)) {
    send404Page(response);
    return;
  }
  let html;
  try {
    html = loadTemplate("detail.html");
  } catch {
    response.sendFile(path.join(ROOT, "detail.html"));
    return;
  }
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.id = ? AND i.interview_date >= CURDATE() LIMIT 1`,
      [id]
    );
    if (!rows.length) {
      send404Page(response);
      return;
    }
    const listing = mapListing(rows[0]);
    const [relRows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.id <> ? AND i.interview_date >= CURDATE() ORDER BY i.interview_date DESC LIMIT 6`,
      [id]
    );
    const related = relRows.map(mapListing);
    const type = ["online", "offline", "walkin"].includes(listing.type) ? listing.type : "other";
    const typeLabel = formatTypeLabel(type);
    const cleanApply = cleanUrl(listing.applyLink);
    const normalizedDesc = normalizeListingDescription(listing.description, cleanApply);
    const isCompleteListing = Boolean(cleanApply && normalizedDesc.length >= 150);
    const topAdHtml = isCompleteListing
      ? `<div class="ad-banner">
        <div class="ad-label">Advertisement</div>
        <ins class="adsbygoogle" data-ad-client="ca-pub-4688273676746522" data-ad-slot="8556272397" data-ad-format="auto" data-full-width-responsive="true"></ins>
      </div>`
      : "";
    const pageTitle = `${listing.role} at ${listing.company} – CodeLoop`;
    const metaDesc = truncateText(`${listing.company} is hiring for ${listing.role}${listing.location ? ` in ${listing.location}` : ""}. ${listing.experience ? `Experience: ${listing.experience}. ` : ""}${normalizedDesc}`, 158);
    const canonicalUrl = `${SITE_URL}/detail?id=${encodeURIComponent(listing.id)}`;
    const datePosted = listing.createdAt ? new Date(listing.createdAt).toISOString().slice(0, 10) : String(listing.date || "").slice(0, 10);
    const rawValidThrough = String(listing.date || "").slice(0, 10);
    const isPlaceholderDate = rawValidThrough === "2026-12-31";
    const validThrough = isPlaceholderDate ? "" : rawValidThrough;
    const displayDate = isPlaceholderDate
      ? "Not published — check official portal"
      : formatReadableDate(listing.date);
    const jobSchema = {
      "@context": "https://schema.org",
      "@type": "JobPosting",
      title: listing.role,
      description: normalizedDesc,
      datePosted,
      ...(validThrough ? { validThrough: `${validThrough}T23:59:59Z` } : {}),
      hiringOrganization: {
        "@type": "Organization",
        name: listing.company
      },
      ...(listing.location ? {
        jobLocation: {
          "@type": "Place",
          address: {
            "@type": "PostalAddress",
            addressLocality: listing.location,
            addressCountry: "IN"
          }
        }
      } : {}),
      employmentType: type === "walkin" ? "FULL_TIME" : "OTHER",
      ...(cleanApply ? { directApply: true } : {})
    };
    const seoTags = [
      `<title>${escapeHtml(pageTitle)}</title>`,
      `<meta name="description" content="${escapeHtml(metaDesc)}"/>`,
      `<meta name="robots" content="index, follow"/>`,
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}"/>`,
      `<meta property="og:title" content="${escapeHtml(pageTitle)}"/>`,
      `<meta property="og:description" content="${escapeHtml(metaDesc)}"/>`,
      `<meta property="og:type" content="article"/>`,
      `<meta property="og:url" content="${escapeHtml(canonicalUrl)}"/>`,
      `<script type="application/ld+json">${safeJsonLd(jobSchema)}</script>`
    ].join("\n");

    const skillsHtml = listing.skills && listing.skills.length
      ? `<div class="detail-section"><div class="detail-section-title">🛠 Skills Highlighted</div><div class="skills-wrap">${listing.skills.map(skill => `<span class="skill-tag">${escapeHtml(skill)}</span>`).join("")}</div></div>`
      : "";
    const applyActionHtml = cleanApply
      ? `<a class="btn-apply" href="${escapeHtml(cleanApply)}" target="_blank" rel="noopener noreferrer">Apply on Official Portal →</a>`
      : `<div class="apply-unavailable">No direct application link is currently attached to this entry. Visit <strong>${escapeHtml(listing.company)}</strong>'s official careers page and search for <strong>${escapeHtml(listing.role)}</strong> to confirm availability and apply safely.</div>`;

    const mainHtml = `
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a><span>›</span>
        <a href="/#listings">Jobs</a><span>›</span>
        <span>${escapeHtml(listing.company)}</span>
      </nav>
      ${topAdHtml}
      <article class="detail-card">
        <div class="detail-hero">
          <div class="detail-badges">
            <span class="badge badge-company">${escapeHtml(listing.company)}</span>
            <span class="badge badge-type-${type}">${escapeHtml(typeLabel)}</span>
          </div>
          <h1 class="detail-title">${escapeHtml(listing.role)}</h1>
          <div class="detail-company">${escapeHtml(listing.company)}</div>
        </div>
        <div class="detail-meta-grid">
          <div class="meta-item"><div class="meta-label">📅 Reference / Last Date</div><div class="meta-value accent">${escapeHtml(displayDate)}</div></div>
          <div class="meta-item"><div class="meta-label">📍 Location</div><div class="meta-value">${escapeHtml(listing.location || "N/A")}</div></div>
          <div class="meta-item"><div class="meta-label">💼 Experience</div><div class="meta-value">${escapeHtml(listing.experience || "N/A")}</div></div>
          <div class="meta-item"><div class="meta-label">💰 Salary / Package</div><div class="meta-value accent">${escapeHtml(listing.salary || "Not disclosed")}</div></div>
          <div class="meta-item"><div class="meta-label">🏷️ Mode</div><div class="meta-value">${escapeHtml(typeLabel)}</div></div>
        </div>
        ${skillsHtml}
        <div class="detail-section">
          <div class="detail-section-title">📄 Role Overview &amp; Preparation Notes</div>
          <div class="desc-text">${escapeHtml(normalizedDesc).replace(/\n/g, "<br/>")}</div>
        </div>
        <div class="detail-section">
          <div class="detail-section-title">🛡 Candidate Safety Checklist</div>
          <ul class="safety-list">
            <li>Verify role details, eligibility, and closing dates directly on ${escapeHtml(listing.company)}'s official careers website.</li>
            <li>Never pay registration, training, security-deposit, or interview fees. Legitimate employers do not charge candidates.</li>
            <li>Review our <a href="/blog/how-to-spot-fake-job-offers">Fake Job Offer &amp; Scam Safety Guide</a> if anything looks suspicious.</li>
          </ul>
        </div>
        <div class="detail-section">
          <div class="apply-box">
            <h2>Ready to Apply?</h2>
            <p>${cleanApply ? `Always confirm details on ${escapeHtml(listing.company)}'s official careers portal before submitting personal documents.` : `Check ${escapeHtml(listing.company)}'s official careers website to apply directly.`}</p>
            <div id="detailSaveAction"></div>
            ${applyActionHtml}
            <p class="save-job-status" id="saveJobStatus" role="status" aria-live="polite"></p>
            <button class="btn-share" id="shareJobButton" type="button">
              <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              Share this Role
            </button>
          </div>
        </div>
      </article>`;

    const relatedHtml = related.length
      ? related.map(item => `
        <a class="related-item" href="/detail?id=${encodeURIComponent(item.id)}">
          <div class="related-company">${escapeHtml(item.company)}</div>
          <div class="related-role">${escapeHtml(item.role)}</div>
          <div class="related-date">${escapeHtml(formatReadableDate(item.date))}</div>
        </a>`).join("")
      : '<p class="empty-related">No related jobs available.</p>';

    if (!isCompleteListing) {
      html = html
        .replace("<body>", '<body data-ads-suppressed="true">')
        .replace(/<div class="ad-banner">[\s\S]*?<ins class="adsbygoogle"[\s\S]*?<\/ins>\s*<\/div>/gi, "");
    }
    html = html
      .replace(/<title>[\s\S]*?<\/title>/i, seoTags)
      .replace(/<main id="mainContent">[\s\S]*?<\/main>/i, `<main id="mainContent">${mainHtml}</main>`)
      .replace(/<div class="widget-body" id="relatedList">[\s\S]*?<\/div>/i, `<div class="widget-body" id="relatedList">${relatedHtml}</div>`);
  } catch (error) {
    console.warn("Detail SSR fallback:", error && error.message ? error.message : error);
  }
  response.type("html").send(html);
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many login attempts. Try again in 15 minutes." }
});
const userAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many account attempts. Try again in 15 minutes." }
});

function safeEqual(first, second) {
  const firstHash = crypto.createHash("sha256").update(String(first)).digest();
  const secondHash = crypto.createHash("sha256").update(String(second)).digest();
  return crypto.timingSafeEqual(firstHash, secondHash);
}

function checkSameOrigin(request, response, next) {
  const origin = request.get("origin");
  if (!origin) {
    response.status(403).json({ error: "A same-origin request is required." });
    return;
  }
  try {
    const originUrl = new URL(origin);
    const isSameHost = originUrl.host === request.get("host");
    const isAllowedOrigin = PUBLIC_ORIGINS.some(value => {
      try {
        return new URL(value).origin === originUrl.origin;
      } catch {
        return false;
      }
    });
    const allowed = isSameHost || isAllowedOrigin;
    if (!allowed) {
      response.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }
  } catch {
    response.status(403).json({ error: "Invalid request origin." });
    return;
  }
  next();
}

function requireAdmin(request, response, next) {
  const token = request.cookies[ADMIN_COOKIE_NAME];
  if (!token) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: ADMIN_JWT_AUDIENCE
    });
    if (!payload.sub || payload.role !== "admin") {
      response.status(401).json({ error: "Authentication required." });
      return;
    }
    request.admin = { username: payload.sub };
    next();
  } catch {
    response.clearCookie(ADMIN_COOKIE_NAME, cookieOptions());
    response.status(401).json({ error: "Your admin session is invalid or has expired." });
  }
}

function requireAdminPage(request, response, next) {
  const token = request.cookies[ADMIN_COOKIE_NAME];
  try {
    if (!token) throw new Error("Missing token");
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: ADMIN_JWT_AUDIENCE
    });
    if (!payload.sub || payload.role !== "admin") throw new Error("Invalid subject");
    next();
  } catch {
    response.clearCookie(ADMIN_COOKIE_NAME, cookieOptions());
    response.redirect(302, "/admin-login");
  }
}

function requireUser(request, response, next) {
  const token = request.cookies[USER_COOKIE_NAME];
  if (!token) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: USER_JWT_AUDIENCE
    });
    if (!payload.sub || payload.role !== "user") {
      response.status(401).json({ error: "Authentication required." });
      return;
    }
    request.user = { id: payload.sub };
    next();
  } catch {
    response.clearCookie(USER_COOKIE_NAME, cookieOptions());
    response.status(401).json({ error: "Your user session is invalid or has expired." });
  }
}

function requireUserPage(request, response, next) {
  const token = request.cookies[USER_COOKIE_NAME];
  try {
    if (!token) throw new Error("Missing token");
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: USER_JWT_AUDIENCE
    });
    if (!payload.sub || payload.role !== "user") throw new Error("Invalid subject");
    next();
  } catch {
    response.clearCookie(USER_COOKIE_NAME, cookieOptions());
    response.redirect(302, "/user-login");
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "strict",
    path: "/"
  };
}

function text(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function isListingId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function cleanUrl(value) {
  const urlText = text(value, 2048);
  if (!urlText) return "";
  try {
    const url = new URL(urlText);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function sanitizeListing(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "A job object is required." };
  }
  const type = ["online", "offline", "walkin"].includes(body.type) ? body.type : "";
  const listing = {
    company: text(body.company, 160),
    role: text(body.role, 160),
    type,
    date: typeof body.date === "string" ? body.date : "",
    location: text(body.location, 240),
    experience: text(body.experience, 120),
    salary: text(body.salary, 120),
    applyLink: text(body.applyLink, 2048),
    description: text(body.description, 12000),
    skills: Array.isArray(body.skills)
      ? [...new Set(body.skills.filter(skill => typeof skill === "string").map(skill => text(skill, 80)).filter(Boolean))].slice(0, 30)
      : [],
    categoryId: body.categoryId === null || body.categoryId === undefined || body.categoryId === "" ? null : positiveId(body.categoryId)
  };
  if (!listing.company || !listing.role || !listing.description || !validDate(listing.date)) {
    return { error: "Company, role, a valid date, and description are required." };
  }
  if (!listing.type) return { error: "Interview type must be online, offline, or walkin." };
  if (listing.applyLink && !cleanUrl(listing.applyLink)) return { error: "Apply link must be a valid HTTP or HTTPS URL." };
  if (listing.applyLink) {
    try {
      const applyHost = new URL(listing.applyLink).hostname.toLowerCase();
      if (["freshershunt.in", "www.freshershunt.in"].includes(applyHost)) {
        return { error: "Use an official company application URL, not a third-party aggregator." };
      }
    } catch {
      return { error: "Apply link must be a valid HTTP or HTTPS URL." };
    }
  }
  if (body.skills !== undefined && !Array.isArray(body.skills)) return { error: "Skills must be a list of text values." };
  if (
    body.categoryId !== null
    && body.categoryId !== undefined
    && body.categoryId !== ""
    && listing.categoryId === null
  ) {
    return { error: "Category ID must be a positive integer." };
  }
  listing.applyLink = cleanUrl(listing.applyLink);
  return { listing };
}

function sanitizeCategory(body, categoryType) {
  const name = text(body && body.name, 120);
  if (!name) return { error: "Category name is required." };
  const slug = name.toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 140);
  if (!slug) return { error: "Category name must contain letters or numbers." };
  return { category: { name, slug, categoryType } };
}

function sanitizeQuestion(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "A question object is required." };
  }
  const categoryId = positiveId(body.categoryId);
  const difficulty = ["beginner", "intermediate", "advanced"].includes(body.difficulty) ? body.difficulty : "";
  if (!categoryId) return { error: "A valid question category is required." };
  if (typeof body.question !== "string" || !body.question.trim() || body.question.length > 12000) {
    return { error: "Question is required and must be at most 12000 characters." };
  }
  if (typeof body.answer !== "string" || !body.answer.trim() || body.answer.length > 50000) {
    return { error: "Answer is required and must be at most 50000 characters." };
  }
  if (!difficulty) return { error: "Difficulty must be beginner, intermediate, or advanced." };
  if (body.isPublished !== undefined && typeof body.isPublished !== "boolean") {
    return { error: "isPublished must be a boolean." };
  }
  return {
    question: {
      categoryId,
      question: body.question.trim(),
      answer: body.answer.trim(),
      difficulty,
      isPublished: body.isPublished !== false
    }
  };
}

function sanitizeUser(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "A user profile is required." };
  }
  const fullName = text(body.fullName, 160);
  const email = text(body.email, 254).toLowerCase();
  const phone = text(body.phone, 40);
  const education = text(body.education, 180);
  const graduationYearText = text(body.graduationYear, 4);
  const experience = text(body.experience, 240);
  const preferredLocation = text(body.preferredLocation, 160);
  const currentYear = new Date().getFullYear();
  const graduationYear = graduationYearText ? Number(graduationYearText) : null;
  const skills = Array.isArray(body.skills)
    ? [...new Set(body.skills.filter(skill => typeof skill === "string").map(skill => text(skill, 80)).filter(Boolean))].slice(0, 30)
    : [];

  if (!fullName) return { error: "Full name is required." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (phone && !/^[+()\d.\-\s]{7,40}$/.test(phone)) return { error: "Enter a valid phone number." };
  if (graduationYearText && (!Number.isInteger(graduationYear) || graduationYear < 1950 || graduationYear > currentYear + 10)) {
    return { error: "Enter a valid graduation year." };
  }
  if (body.skills !== undefined && !Array.isArray(body.skills)) return { error: "Skills must be a list of text values." };

  return {
    user: {
      fullName,
      email,
      phone,
      education,
      graduationYear,
      skills,
      experience,
      preferredLocation
    }
  };
}

function mapUser(row) {
  let skills = row.skills;
  if (typeof skills === "string") {
    try {
      skills = JSON.parse(skills);
    } catch {
      skills = [];
    }
  }
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone || "",
    education: row.education || "",
    graduationYear: row.graduation_year,
    skills: Array.isArray(skills) ? skills : [],
    experience: row.experience || "",
    preferredLocation: row.preferred_location || "",
    createdAt: row.created_at
  };
}

async function hasCategory(categoryId, categoryType) {
  if (categoryId === null || categoryId === undefined) return categoryType === "listing";
  const [rows] = await pool.execute(
    "SELECT id FROM categories WHERE id = ? AND category_type = ? LIMIT 1",
    [categoryId, categoryType]
  );
  return rows.length > 0;
}

function mapListing(row) {
  let skills = row.skills;
  if (typeof skills === "string") {
    try {
      skills = JSON.parse(skills);
    } catch {
      skills = [];
    }
  }
  let applyLink = typeof row.apply_link === "string" ? row.apply_link : "";
  try {
    const url = new URL(applyLink);
    if (["freshershunt.in", "www.freshershunt.in"].includes(url.hostname.toLowerCase())) {
      applyLink = "";
    }
  } catch {
    applyLink = "";
  }
  return {
    id: row.id,
    company: row.company,
    role: row.role,
    type: row.interview_type,
    date: row.interview_date,
    location: row.location,
    experience: row.experience,
    salary: row.salary,
    applyLink,
    description: row.description,
    skills: Array.isArray(skills) ? skills : [],
    categoryId: row.category_id,
    categoryName: row.category_name || null,
    createdBy: row.created_by || "admin",
    updatedBy: row.updated_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapQuestion(row) {
  return {
    id: row.id,
    categoryId: row.category_id,
    category: row.category_name,
    question: row.question,
    answer: row.answer,
    difficulty: row.difficulty,
    isPublished: Boolean(row.is_published),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const LISTING_SELECT = `SELECT i.id, i.company, i.role, i.interview_type, DATE_FORMAT(i.interview_date, '%Y-%m-%d') AS interview_date,
  i.location, i.experience, i.salary, i.apply_link, i.description, i.skills, i.category_id, c.name AS category_name,
  i.created_at, i.updated_at
  FROM interviews i LEFT JOIN categories c ON c.id = i.category_id`;
const QUESTION_SELECT = `SELECT q.id, q.category_id, q.question, q.answer, q.difficulty, q.is_published,
  q.created_at, q.updated_at, c.name AS category_name
  FROM questions q JOIN categories c ON c.id = q.category_id`;

function signUserSession(response, userId) {
  const token = jwt.sign({ sub: String(userId), role: "user" }, JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: JWT_TTL_SECONDS,
    issuer: JWT_ISSUER,
    audience: USER_JWT_AUDIENCE
  });
  response.cookie(USER_COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: JWT_TTL_SECONDS * 1000
  });
}

app.post("/api/user/register", checkSameOrigin, userAuthLimiter, async (request, response, next) => {
  const sanitized = sanitizeUser(request.body);
  const password = request.body && request.body.password;
  if (sanitized.error) {
    response.status(400).json({ error: sanitized.error });
    return;
  }
  if (typeof password !== "string" || password.length < 10 || Buffer.byteLength(password, "utf8") > 72) {
    response.status(400).json({ error: "Password must be at least 10 characters and no more than 72 bytes." });
    return;
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = sanitized.user;
    const [result] = await pool.execute(
      `INSERT INTO users (full_name, email, password_hash, phone, education, graduation_year, skills, experience, preferred_location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.fullName,
        user.email,
        passwordHash,
        user.phone,
        user.education,
        user.graduationYear,
        JSON.stringify(user.skills),
        user.experience,
        user.preferredLocation
      ]
    );
    signUserSession(response, result.insertId);
    response.status(201).json({ authenticated: true });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      response.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    next(error);
  }
});

app.post("/api/user/login", checkSameOrigin, userAuthLimiter, async (request, response, next) => {
  const email = text(request.body && request.body.email, 254).toLowerCase();
  const password = request.body && request.body.password;
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || typeof password !== "string"
    || Buffer.byteLength(password, "utf8") > 72
  ) {
    response.status(400).json({ error: "A valid email and password are required." });
    return;
  }
  try {
    const [rows] = await pool.execute(
      "SELECT id, password_hash FROM users WHERE email = ? LIMIT 1",
      [email]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      response.status(401).json({ error: "Invalid email or password." });
      return;
    }
    signUserSession(response, rows[0].id);
    response.json({ authenticated: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/user/logout", checkSameOrigin, (request, response) => {
  response.clearCookie(USER_COOKIE_NAME, cookieOptions());
  response.status(204).end();
});

app.get("/api/user/status", async (request, response) => {
  const token = request.cookies && request.cookies[USER_COOKIE_NAME];
  if (!token) {
    response.json({ authenticated: false });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: USER_JWT_AUDIENCE
    });
    const [rows] = await pool.execute(
      `SELECT id, full_name, email, phone, education, graduation_year, skills, experience, preferred_location, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [payload.sub]
    );
    if (!rows.length) {
      response.clearCookie(USER_COOKIE_NAME, cookieOptions());
      response.json({ authenticated: false });
      return;
    }
    response.json({ authenticated: true, user: mapUser(rows[0]) });
  } catch {
    response.json({ authenticated: false });
  }
});

app.get("/api/user/session", requireUser, async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, full_name, email, phone, education, graduation_year, skills, experience, preferred_location, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [request.user.id]
    );
    if (!rows.length) {
      response.clearCookie(USER_COOKIE_NAME, cookieOptions());
      response.status(401).json({ error: "This user account is no longer available." });
      return;
    }
    response.json({ authenticated: true, user: mapUser(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.put("/api/user/profile", checkSameOrigin, requireUser, async (request, response, next) => {
  const sanitized = sanitizeUser(request.body);
  if (sanitized.error) {
    response.status(400).json({ error: sanitized.error });
    return;
  }
  const user = sanitized.user;
  try {
    await pool.execute(
      `UPDATE users
       SET full_name = ?, phone = ?, education = ?, graduation_year = ?, skills = ?, experience = ?, preferred_location = ?
       WHERE id = ?`,
      [
        user.fullName,
        user.phone,
        user.education,
        user.graduationYear,
        JSON.stringify(user.skills),
        user.experience,
        user.preferredLocation,
        request.user.id
      ]
    );
    const [rows] = await pool.execute(
      `SELECT id, full_name, email, phone, education, graduation_year, skills, experience, preferred_location, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [request.user.id]
    );
    if (!rows.length) {
      response.clearCookie(USER_COOKIE_NAME, cookieOptions());
      response.status(401).json({ error: "This user account is no longer available." });
      return;
    }
    response.json({ user: mapUser(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/user/dashboard", requireUser, async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.interview_date >= CURDATE() ORDER BY i.interview_date ASC LIMIT 100`
    );
    response.json({ listings: rows.map(mapListing) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/user/saved-listings", requireUser, async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT}
       JOIN user_saved_listings saved ON saved.listing_id = i.id
       WHERE saved.user_id = ? AND i.interview_date >= CURDATE()
       ORDER BY saved.saved_at DESC`,
      [request.user.id]
    );
    response.json({ listings: rows.map(mapListing) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/user/saved-listings", checkSameOrigin, requireUser, async (request, response, next) => {
  const listingId = typeof request.body?.listingId === "string" ? request.body.listingId : "";
  if (!isListingId(listingId)) {
    response.status(400).json({ error: "A valid job ID is required." });
    return;
  }
  try {
    const [rows] = await pool.execute(
      "SELECT id FROM interviews WHERE id = ? AND interview_date >= CURDATE() LIMIT 1",
      [listingId]
    );
    if (!rows.length) {
      response.status(404).json({ error: "Job not found." });
      return;
    }
    await pool.execute(
      `INSERT INTO user_saved_listings (user_id, listing_id) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE saved_at = CURRENT_TIMESTAMP`,
      [request.user.id, listingId]
    );
    response.json({ saved: true });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/user/saved-listings/:id", checkSameOrigin, requireUser, async (request, response, next) => {
  const listingId = request.params.id;
  if (!isListingId(listingId)) {
    response.status(400).json({ error: "A valid job ID is required." });
    return;
  }
  try {
    await pool.execute(
      "DELETE FROM user_saved_listings WHERE user_id = ? AND listing_id = ?",
      [request.user.id, listingId]
    );
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

async function ensureQuestionTables() {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS categories (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        name VARCHAR(120) NOT NULL,
        slug VARCHAR(140) NOT NULL,
        category_type ENUM('listing', 'question') NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_categories_type_slug (category_type, slug),
        UNIQUE KEY uq_categories_type_name (category_type, name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } catch (error) {
    console.warn("Question category table check failed:", error.message);
  }
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS questions (
        id CHAR(36) NOT NULL,
        category_id BIGINT UNSIGNED NOT NULL,
        question TEXT NOT NULL,
        answer MEDIUMTEXT NOT NULL,
        difficulty ENUM('beginner', 'intermediate', 'advanced') NOT NULL DEFAULT 'beginner',
        is_published BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_questions_category_published (category_id, is_published),
        CONSTRAINT fk_questions_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } catch (error) {
    console.warn("Question table check failed:", error.message);
  }
}

ensureQuestionTables().catch(() => {});

async function ensureAdminTables() {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS admin_activity_logs (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        admin_username VARCHAR(100) NOT NULL,
        action_type VARCHAR(50) NOT NULL,
        entity_type VARCHAR(50) NOT NULL DEFAULT 'listing',
        entity_id VARCHAR(100) DEFAULT NULL,
        item_title VARCHAR(255) DEFAULT '',
        details TEXT DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_activity_created (created_at DESC),
        KEY idx_activity_admin (admin_username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    try {
      const [cols] = await pool.query("SHOW COLUMNS FROM interviews");
      const colNames = cols.map(c => c.Field);
      if (!colNames.includes("created_by")) {
        await pool.query("ALTER TABLE interviews ADD COLUMN created_by VARCHAR(100) NOT NULL DEFAULT 'admin'");
      }
      if (!colNames.includes("updated_by")) {
        await pool.query("ALTER TABLE interviews ADD COLUMN updated_by VARCHAR(100) NULL DEFAULT NULL");
      }
    } catch (e) {}

    try {
      const [cols] = await pool.query("SHOW COLUMNS FROM admins");
      const colNames = cols.map(c => c.Field);
      if (!colNames.includes("created_by")) {
        await pool.query("ALTER TABLE admins ADD COLUMN created_by VARCHAR(100) NOT NULL DEFAULT 'system'");
      }
    } catch (e) {}
  } catch (err) {
    console.warn("Auto-migration notice:", err.message);
  }
}
ensureAdminTables().catch(() => {});

async function logAdminActivity(adminUsername, actionType, entityType, entityId, itemTitle, details = "") {
  try {
    await pool.execute(
      `INSERT INTO admin_activity_logs (admin_username, action_type, entity_type, entity_id, item_title, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [adminUsername || "admin", actionType, entityType, entityId ? String(entityId) : null, (itemTitle || "").slice(0, 255), details || ""]
    );
  } catch (err) {
    console.warn("Failed to log admin activity:", err.message);
  }
}

app.post("/api/admin/login", checkSameOrigin, loginLimiter, async (request, response, next) => {
  const { username, password } = request.body || {};
  if (typeof username !== "string" || typeof password !== "string" || password.length > 1024) {
    response.status(400).json({ error: "Admin ID and password are required." });
    return;
  }
  try {
    let matched = false;
    let authUser = username;

    try {
      const [dbRows] = await pool.execute(
        "SELECT id, username, password_hash FROM admins WHERE username = ? LIMIT 1",
        [username]
      );
      if (dbRows.length > 0) {
        matched = await bcrypt.compare(password, dbRows[0].password_hash);
        if (matched) authUser = dbRows[0].username;
      }
    } catch (dbErr) {
      console.warn("Database admin check error, falling back to env:", dbErr.message);
    }

    if (!matched) {
      const [passwordMatches, usernameMatches] = await Promise.all([
        bcrypt.compare(password, ADMIN_PASSWORD_HASH),
        Promise.resolve(safeEqual(username, ADMIN_USERNAME))
      ]);
      if (passwordMatches && usernameMatches) {
        matched = true;
        authUser = ADMIN_USERNAME;
      }
    }

    if (!matched) {
      response.status(401).json({ error: "Invalid admin ID or password." });
      return;
    }
    const token = jwt.sign({ sub: authUser, role: "admin" }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: JWT_TTL_SECONDS,
      issuer: JWT_ISSUER,
      audience: ADMIN_JWT_AUDIENCE
    });
    response.cookie(ADMIN_COOKIE_NAME, token, {
      ...cookieOptions(),
      maxAge: JWT_TTL_SECONDS * 1000
    });
    response.json({ authenticated: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/logout", checkSameOrigin, (request, response) => {
  response.clearCookie(ADMIN_COOKIE_NAME, cookieOptions());
  response.status(204).end();
});

app.get("/api/admin/session", requireAdmin, (request, response) => {
  response.json({ authenticated: true, username: request.admin.username });
});

app.get("/api/admin/users", requireAdmin, async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, full_name, email, phone, education, graduation_year, skills, experience, preferred_location, created_at
       FROM users ORDER BY created_at DESC`
    );
    response.json({ users: rows.map(mapUser) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/listings", async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.interview_date >= CURDATE() ORDER BY i.created_at DESC`
    );
    response.json({ listings: rows.map(mapListing) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/listings/:id", async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.id = ? AND i.interview_date >= CURDATE() LIMIT 1`,
      [request.params.id]
    );
    if (!rows.length) {
      response.status(404).json({ error: "Job not found." });
      return;
    }
    response.json({ listing: mapListing(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/listings/:id/related", async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `${LISTING_SELECT} WHERE i.id <> ? AND i.interview_date >= CURDATE() ORDER BY i.interview_date DESC LIMIT 6`,
      [request.params.id]
    );
    response.json({ listings: rows.map(mapListing) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/categories", async (request, response, next) => {
  const categoryType = request.query.type === "question" ? "question" : "listing";
  try {
    const [rows] = await pool.execute(
      "SELECT id, name, slug, category_type AS type FROM categories WHERE category_type = ? ORDER BY name",
      [categoryType]
    );
    response.json({ categories: rows });
  } catch (error) {
    next(error);
  }
});

app.get("/api/questions", async (request, response, next) => {
  const categoryId = request.query.categoryId ? positiveId(request.query.categoryId) : null;
  if (request.query.categoryId && !categoryId) {
    response.status(400).json({ error: "Category ID must be a positive integer." });
    return;
  }
  const page = Math.max(1, Math.min(10000, Number.parseInt(request.query.page, 10) || 1));
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(request.query.pageSize, 10) || 20));
  const where = ["q.is_published = TRUE"];
  const values = [];
  if (categoryId) {
    where.push("q.category_id = ?");
    values.push(categoryId);
  }
  try {
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total FROM questions q WHERE ${where.join(" AND ")}`,
      values
    );
    const offset = (page - 1) * pageSize;
    const [rows] = await pool.execute(
      `${QUESTION_SELECT} WHERE ${where.join(" AND ")} ORDER BY q.created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
      values
    );
    response.json({ questions: rows.map(mapQuestion), total: Number(countRows[0].total), page, pageSize });
  } catch (error) {
    next(error);
  }
});

app.get("/api/questions/:id", async (request, response, next) => {
  try {
    const [rows] = await pool.execute(
      `${QUESTION_SELECT} WHERE q.id = ? AND q.is_published = TRUE LIMIT 1`,
      [request.params.id]
    );
    if (!rows.length) {
      response.status(404).json({ error: "Question not found." });
      return;
    }
    response.json({ question: mapQuestion(rows[0]) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/listings", requireAdmin, async (request, response, next) => {
  try {
    let extraCols = "";
    try {
      const [cols] = await pool.query("SHOW COLUMNS FROM interviews");
      const names = cols.map(c => c.Field);
      if (names.includes("created_by")) extraCols += ", i.created_by";
      if (names.includes("updated_by")) extraCols += ", i.updated_by";
    } catch (e) {}

    const [rows] = await pool.execute(
      `SELECT i.id, i.company, i.role, i.interview_type, DATE_FORMAT(i.interview_date, '%Y-%m-%d') AS interview_date,
        i.location, i.experience, i.salary, i.apply_link, i.description, i.skills, i.category_id${extraCols},
        i.created_at, i.updated_at
       FROM interviews i
       WHERE i.interview_date >= CURDATE()
       ORDER BY i.interview_date DESC, i.created_at DESC`
    );
    response.json({ listings: rows.map(mapListing) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/listings", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const result = sanitizeListing(request.body);
  if (result.error) {
    response.status(400).json({ error: result.error });
    return;
  }
  const adminUser = request.admin?.username || "admin";
  try {
    const id = crypto.randomUUID();
    const listing = result.listing;
    if (listing.categoryId && !await hasCategory(listing.categoryId, "listing")) {
      response.status(400).json({ error: "The selected listing category does not exist." });
      return;
    }

    try {
      await pool.execute(
        `INSERT INTO interviews
          (id, company, role, interview_type, interview_date, location, experience, salary, apply_link, description, skills, category_id, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, listing.company, listing.role, listing.type, listing.date, listing.location, listing.experience, listing.salary,
          listing.applyLink, listing.description, JSON.stringify(listing.skills), listing.categoryId, adminUser]
      );
    } catch (insertErr) {
      await pool.execute(
        `INSERT INTO interviews
          (id, company, role, interview_type, interview_date, location, experience, salary, apply_link, description, skills, category_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, listing.company, listing.role, listing.type, listing.date, listing.location, listing.experience, listing.salary,
          listing.applyLink, listing.description, JSON.stringify(listing.skills), listing.categoryId]
      );
    }

    await logAdminActivity(
      adminUser,
      "INSERT_JOB",
      "listing",
      id,
      `${listing.company} - ${listing.role}`,
      `Added ${listing.type} listing at ${listing.company} for ${listing.role}. Location: ${listing.location || 'N/A'}, Salary: ${listing.salary || 'N/A'}`
    );

    response.status(201).json({ id });
  } catch (error) {
    next(error);
  }
});

app.put("/api/admin/listings/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const result = sanitizeListing(request.body);
  if (result.error) {
    response.status(400).json({ error: result.error });
    return;
  }
  const adminUser = request.admin?.username || "admin";
  try {
    const listing = result.listing;
    if (listing.categoryId && !await hasCategory(listing.categoryId, "listing")) {
      response.status(400).json({ error: "The selected listing category does not exist." });
      return;
    }

    let resultSet;
    try {
      [resultSet] = await pool.execute(
        `UPDATE interviews SET company = ?, role = ?, interview_type = ?, interview_date = ?, location = ?,
         experience = ?, salary = ?, apply_link = ?, description = ?, skills = ?, category_id = ?, updated_by = ? WHERE id = ?`,
        [listing.company, listing.role, listing.type, listing.date, listing.location, listing.experience, listing.salary,
          listing.applyLink, listing.description, JSON.stringify(listing.skills), listing.categoryId, adminUser, request.params.id]
      );
    } catch (updateErr) {
      [resultSet] = await pool.execute(
        `UPDATE interviews SET company = ?, role = ?, interview_type = ?, interview_date = ?, location = ?,
         experience = ?, salary = ?, apply_link = ?, description = ?, skills = ?, category_id = ? WHERE id = ?`,
        [listing.company, listing.role, listing.type, listing.date, listing.location, listing.experience, listing.salary,
          listing.applyLink, listing.description, JSON.stringify(listing.skills), listing.categoryId, request.params.id]
      );
    }

    if (!resultSet.affectedRows) {
      const [rows] = await pool.execute("SELECT id FROM interviews WHERE id = ? LIMIT 1", [request.params.id]);
      if (!rows.length) {
        response.status(404).json({ error: "Listing not found." });
        return;
      }
    }

    await logAdminActivity(
      adminUser,
      "UPDATE_JOB",
      "listing",
      request.params.id,
      `${listing.company} - ${listing.role}`,
      `Updated ${listing.type} listing at ${listing.company} for ${listing.role}. Location: ${listing.location || 'N/A'}, Salary: ${listing.salary || 'N/A'}`
    );

    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.delete("/api/admin/listings/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const adminUser = request.admin?.username || "admin";
  try {
    let targetTitle = `Listing ID: ${request.params.id}`;
    let details = `Deleted job listing ID: ${request.params.id}`;
    try {
      const [existing] = await pool.execute("SELECT company, role, location, salary FROM interviews WHERE id = ? LIMIT 1", [request.params.id]);
      if (existing.length) {
        targetTitle = `${existing[0].company} - ${existing[0].role}`;
        details = `Deleted job listing: ${existing[0].company} - ${existing[0].role} (Location: ${existing[0].location || 'N/A'}, Salary: ${existing[0].salary || 'N/A'})`;
      }
    } catch (e) {}

    const [result] = await pool.execute("DELETE FROM interviews WHERE id = ?", [request.params.id]);
    if (!result.affectedRows) {
      response.status(404).json({ error: "Listing not found." });
      return;
    }

    await logAdminActivity(adminUser, "DELETE_JOB", "listing", request.params.id, targetTitle, details);
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

// ---------- Admin Management & Activity Log Endpoints ----------
app.get("/api/admin/admins", requireAdmin, async (request, response, next) => {
  try {
    let createdByCol = "'system' AS created_by";
    try {
      const [cols] = await pool.query("SHOW COLUMNS FROM admins");
      if (cols.some(c => c.Field === "created_by")) {
        createdByCol = "created_by";
      }
    } catch (e) {}

    const [rows] = await pool.execute(`SELECT id, username, email, ${createdByCol}, created_at FROM admins ORDER BY id ASC`);
    const currentAdmin = request.admin?.username || "admin";

    response.json({
      admins: rows.map(r => ({
        id: r.id,
        username: r.username,
        email: r.email || "",
        createdBy: r.created_by || "system",
        createdAt: r.created_at,
        isCurrent: r.username.toLowerCase() === currentAdmin.toLowerCase()
      })),
      currentAdmin,
      total: rows.length
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/admins", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const { username, password, email } = request.body || {};
  const trimmedUser = typeof username === "string" ? username.trim() : "";
  const trimmedEmail = typeof email === "string" ? email.trim() : "";
  const currentAdmin = request.admin?.username || "admin";

  if (!trimmedUser || trimmedUser.length < 3 || trimmedUser.length > 50) {
    response.status(400).json({ error: "Username must be between 3 and 50 characters." });
    return;
  }
  if (!/^[a-zA-Z0-9_\-\.]+$/.test(trimmedUser)) {
    response.status(400).json({ error: "Username may only contain letters, numbers, hyphens, and underscores." });
    return;
  }
  if (typeof password !== "string" || password.length < 6) {
    response.status(400).json({ error: "Password must be at least 6 characters long." });
    return;
  }
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    response.status(400).json({ error: "Please provide a valid email address." });
    return;
  }

  try {
    const [existing] = await pool.execute("SELECT id FROM admins WHERE LOWER(username) = LOWER(?) LIMIT 1", [trimmedUser]);
    if (existing.length > 0) {
      response.status(409).json({ error: `An admin with username '${trimmedUser}' already exists.` });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    let newId;
    try {
      const [insertRes] = await pool.execute(
        "INSERT INTO admins (username, password_hash, email, created_by, created_at) VALUES (?, ?, ?, ?, NOW())",
        [trimmedUser, passwordHash, trimmedEmail, currentAdmin]
      );
      newId = insertRes.insertId;
    } catch (insertErr) {
      const [insertRes] = await pool.execute(
        "INSERT INTO admins (username, password_hash, email, created_at) VALUES (?, ?, ?, NOW())",
        [trimmedUser, passwordHash, trimmedEmail]
      );
      newId = insertRes.insertId;
    }

    await logAdminActivity(
      currentAdmin,
      "CREATE_ADMIN",
      "admin",
      newId,
      trimmedUser,
      `Added new admin user: '${trimmedUser}'` + (trimmedEmail ? ` (${trimmedEmail})` : "")
    );

    response.status(201).json({
      id: newId,
      username: trimmedUser,
      email: trimmedEmail,
      message: `Admin user '${trimmedUser}' created successfully.`
    });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/admin/admins/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const currentAdmin = request.admin?.username || "admin";
  const id = request.params.id;

  try {
    const [target] = await pool.execute("SELECT id, username FROM admins WHERE id = ? LIMIT 1", [id]);
    if (!target.length) {
      response.status(404).json({ error: "Admin not found." });
      return;
    }

    if (target[0].username.toLowerCase() === currentAdmin.toLowerCase()) {
      response.status(400).json({ error: "You cannot delete your own active admin account." });
      return;
    }

    const [totalRows] = await pool.query("SELECT COUNT(*) AS total FROM admins");
    if ((totalRows[0]?.total || 0) <= 1) {
      response.status(400).json({ error: "Cannot delete the only remaining admin account." });
      return;
    }

    await pool.execute("DELETE FROM admins WHERE id = ?", [id]);
    await logAdminActivity(currentAdmin, "DELETE_ADMIN", "admin", id, target[0].username, `Deleted admin account: '${target[0].username}'`);

    response.json({ message: `Admin '${target[0].username}' deleted successfully.` });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/activity", requireAdmin, async (request, response, next) => {
  const search = typeof request.query.search === "string" ? request.query.search.trim() : "";
  const adminFilter = typeof request.query.admin === "string" ? request.query.admin.trim() : "";
  const actionFilter = typeof request.query.action === "string" ? request.query.action.trim() : "";
  const limit = Math.min(Math.max(Number(request.query.limit) || 100, 10), 300);
  const currentAdmin = request.admin?.username || "admin";

  try {
    let whereClauses = [];
    let params = [];

    if (search) {
      whereClauses.push("(admin_username LIKE ? OR item_title LIKE ? OR details LIKE ?)");
      const term = `%${search}%`;
      params.push(term, term, term);
    }
    if (adminFilter) {
      whereClauses.push("admin_username = ?");
      params.push(adminFilter);
    }
    if (actionFilter) {
      whereClauses.push("action_type = ?");
      params.push(actionFilter);
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(" AND ")}` : "";
    let logs = [];
    try {
      const [rows] = await pool.execute(
        `SELECT id, admin_username, action_type, entity_type, entity_id, item_title, details, created_at
         FROM admin_activity_logs
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limit}`,
        params
      );
      logs = rows.map(r => ({
        id: r.id,
        adminUsername: r.admin_username,
        actionType: r.action_type,
        entityType: r.entity_type,
        entityId: r.entity_id,
        itemTitle: r.item_title || "",
        details: r.details || "",
        createdAt: r.created_at
      }));
    } catch (tblErr) {
      // Table might not exist yet
    }

    let stats = { total: 0, inserted: 0, updated: 0, deleted: 0, admins: 0 };
    try {
      const [counts] = await pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(action_type = 'INSERT_JOB') AS inserted,
          SUM(action_type = 'UPDATE_JOB') AS updated,
          SUM(action_type = 'DELETE_JOB') AS deleted,
          SUM(action_type IN ('CREATE_ADMIN', 'DELETE_ADMIN')) AS admins
        FROM admin_activity_logs
      `);
      if (counts.length) {
        stats = {
          total: Number(counts[0].total) || 0,
          inserted: Number(counts[0].inserted) || 0,
          updated: Number(counts[0].updated) || 0,
          deleted: Number(counts[0].deleted) || 0,
          admins: Number(counts[0].admins) || 0
        };
      }
    } catch (e) {}

    response.json({ logs, stats, currentAdmin });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/questions", requireAdmin, async (request, response, next) => {
  try {
    const [rows] = await pool.execute(`${QUESTION_SELECT} ORDER BY q.created_at DESC`);
    response.json({ questions: rows.map(mapQuestion) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/questions", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const result = sanitizeQuestion(request.body);
  if (result.error) {
    response.status(400).json({ error: result.error });
    return;
  }
  try {
    const id = crypto.randomUUID();
    const question = result.question;
    if (!await hasCategory(question.categoryId, "question")) {
      response.status(400).json({ error: "The selected question category does not exist." });
      return;
    }
    await pool.execute(
      "INSERT INTO questions (id, category_id, question, answer, difficulty, is_published) VALUES (?, ?, ?, ?, ?, ?)",
      [id, question.categoryId, question.question, question.answer, question.difficulty, question.isPublished]
    );
    response.status(201).json({ id });
  } catch (error) {
    next(error);
  }
});

app.put("/api/admin/questions/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const result = sanitizeQuestion(request.body);
  if (result.error) {
    response.status(400).json({ error: result.error });
    return;
  }
  try {
    const question = result.question;
    if (!await hasCategory(question.categoryId, "question")) {
      response.status(400).json({ error: "The selected question category does not exist." });
      return;
    }
    const [resultSet] = await pool.execute(
      `UPDATE questions SET category_id = ?, question = ?, answer = ?, difficulty = ?, is_published = ? WHERE id = ?`,
      [question.categoryId, question.question, question.answer, question.difficulty, question.isPublished, request.params.id]
    );
    if (!resultSet.affectedRows) {
      const [rows] = await pool.execute("SELECT id FROM questions WHERE id = ? LIMIT 1", [request.params.id]);
      if (!rows.length) {
        response.status(404).json({ error: "Question not found." });
        return;
      }
    }
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.delete("/api/admin/questions/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  try {
    const [result] = await pool.execute("DELETE FROM questions WHERE id = ?", [request.params.id]);
    if (!result.affectedRows) {
      response.status(404).json({ error: "Question not found." });
      return;
    }
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/categories", requireAdmin, async (request, response, next) => {
  try {
    const [rows] = await pool.execute("SELECT id, name, slug, category_type AS type FROM categories ORDER BY category_type, name");
    response.json({ categories: rows });
  } catch (error) {
    next(error);
  }
});

app.get("/healthz", async (request, response) => {
  try {
    await pool.execute("SELECT 1");
    response.status(200).json({ status: "ok" });
  } catch (error) {
    console.error("Health check database probe failed:", error);
    response.status(503).json({ status: "unavailable" });
  }
});

app.post("/api/admin/categories", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const categoryType = request.body && request.body.type;
  if (!["listing", "question"].includes(categoryType)) {
    response.status(400).json({ error: "Category type must be listing or question." });
    return;
  }
  const result = sanitizeCategory(request.body, categoryType);
  if (result.error) {
    response.status(400).json({ error: result.error });
    return;
  }
  try {
    const [insertResult] = await pool.execute(
      "INSERT INTO categories (name, slug, category_type) VALUES (?, ?, ?)",
      [result.category.name, result.category.slug, result.category.categoryType]
    );
    response.status(201).json({ id: insertResult.insertId, ...result.category });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      response.status(409).json({ error: "A category with that name already exists." });
      return;
    }
    next(error);
  }
});

app.put("/api/admin/categories/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const id = positiveId(request.params.id);
  const categoryType = request.body && request.body.type;
  if (!id || !["listing", "question"].includes(categoryType)) {
    response.status(400).json({ error: "A valid category ID and type are required." });
    return;
  }
  const result = sanitizeCategory(request.body, categoryType);
  if (result.error) {
    response.status(400).json({ error: result.error });
    return;
  }
  try {
    const [updateResult] = await pool.execute(
      "UPDATE categories SET name = ?, slug = ? WHERE id = ? AND category_type = ?",
      [result.category.name, result.category.slug, id, result.category.categoryType]
    );
    if (!updateResult.affectedRows) {
      const [rows] = await pool.execute("SELECT id FROM categories WHERE id = ? AND category_type = ? LIMIT 1", [id, categoryType]);
      if (!rows.length) {
        response.status(404).json({ error: "Category not found." });
        return;
      }
    }
    response.status(204).end();
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      response.status(409).json({ error: "A category with that name already exists." });
      return;
    }
    next(error);
  }
});

app.delete("/api/admin/categories/:id", checkSameOrigin, requireAdmin, async (request, response, next) => {
  const id = positiveId(request.params.id);
  if (!id) {
    response.status(400).json({ error: "Category ID must be a positive integer." });
    return;
  }
  try {
    const [deleteResult] = await pool.execute("DELETE FROM categories WHERE id = ?", [id]);
    if (!deleteResult.affectedRows) {
      response.status(404).json({ error: "Category not found." });
      return;
    }
    response.status(204).end();
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2" || error.code === "ER_ROW_IS_REFERENCED") {
      response.status(409).json({ error: "Category is in use and cannot be deleted." });
      return;
    }
    next(error);
  }
});

app.post("/api/contact", checkSameOrigin, contactLimiter, async (request, response, next) => {
  const honeypot = text(request.body && request.body.website, 200);
  if (honeypot) {
    response.status(201).json({
      received: true,
      submitted: true,
      savedToDatabase: false,
      deliveredViaWebhook: false,
      message: "Thank you. Your message has been received."
    });
    return;
  }
  const name = text(request.body && request.body.name, 160);
  const email = text(request.body && request.body.email, 254).toLowerCase();
  const subject = text(request.body && request.body.subject, 160) || "General Enquiry";
  const message = text(request.body && request.body.message, 5000);

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
    response.status(400).json({ error: "Name, a valid email address, and message are required." });
    return;
  }

  let savedToDatabase = false;
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS contact_messages (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        name VARCHAR(160) NOT NULL,
        email VARCHAR(254) NOT NULL,
        subject VARCHAR(160) NOT NULL DEFAULT '',
        message TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.execute(
      "INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)",
      [name, email, subject, message]
    );
    savedToDatabase = true;
  } catch (dbError) {
    console.warn("Contact DB persistence failed:", dbError && dbError.message ? dbError.message : dbError);
  }

  let deliveredViaWebhook = false;
  const webhookUrl = cleanUrl(process.env.CONTACT_WEBHOOK_URL || "");
  if (webhookUrl) {
    try {
      const hookResponse = await fetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "codeloop-contact-form",
          name,
          email,
          subject,
          message,
          submittedAt: new Date().toISOString()
        })
      });
      deliveredViaWebhook = hookResponse.ok;
    } catch (error) {
      console.warn("Contact webhook delivery failed:", error && error.message ? error.message : error);
    }
  }

  if (!savedToDatabase && !deliveredViaWebhook) {
    response.status(503).json({
      error: "Could not save your message right now. Please email codeloop9563@gmail.com directly."
    });
    return;
  }

  console.info("Contact submission received:", {
    name,
    email,
    subject,
    messageLength: message.length,
    savedToDatabase,
    deliveredViaWebhook,
    submittedAt: new Date().toISOString()
  });

  response.status(201).json({
    received: true,
    submitted: true,
    savedToDatabase,
    deliveredViaWebhook,
    message: deliveredViaWebhook
      ? "Thank you. Your message has been received by the CodeLoop team."
      : "Thank you. Your message has been saved for the CodeLoop team. For urgent enquiries, you can also email codeloop9563@gmail.com."
  });
});

app.get("/ads.txt", (request, response) => {
  response.set({
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "public, max-age=3600"
  });
  response.send("google.com, pub-4688273676746522, DIRECT, f08c47fec0942fa0\n");
});

app.get("/robots.txt", (request, response) => {
  response.set({
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "public, max-age=3600"
  });
  response.sendFile(path.join(ROOT, "robots.txt"));
});

app.get("/sitemap.xml", async (request, response) => {
  const staticUrls = [
    { loc: `${SITE_URL}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${SITE_URL}/blog`, changefreq: "weekly", priority: "0.9" },
    ...BLOG_SLUGS.map(slug => ({ loc: `${SITE_URL}/blog/${slug}`, changefreq: "monthly", priority: "0.8" })),
    { loc: `${SITE_URL}/about`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/contact`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/privacy`, changefreq: "monthly", priority: "0.3" },
    { loc: `${SITE_URL}/terms`, changefreq: "monthly", priority: "0.3" },
    { loc: `${SITE_URL}/disclaimer`, changefreq: "monthly", priority: "0.3" }
  ];

  let listingUrls = [];
  try {
    const [rows] = await pool.execute(
      "SELECT id, updated_at, interview_date FROM interviews WHERE interview_date >= CURDATE() ORDER BY updated_at DESC LIMIT 500"
    );
    listingUrls = rows
      .filter(row => isListingId(row.id))
      .map(row => ({
        loc: `${SITE_URL}/detail?id=${encodeURIComponent(row.id)}`,
        lastmod: row.updated_at ? new Date(row.updated_at).toISOString().slice(0, 10) : undefined,
        changefreq: "weekly",
        priority: "0.7"
      }));
  } catch (error) {
    console.warn("Sitemap listings query failed:", error && error.message ? error.message : error);
  }

  const allUrls = [...staticUrls, ...listingUrls];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${allUrls.map(entry => {
    const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : "";
    return `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmodTag}<changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`;
  }).join("\n")}\n</urlset>\n`;

  response.set({
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": "public, max-age=3600"
  });
  response.send(xml);
});

app.get("/", renderHomePage);
app.get(["/index.html", "/index.php"], (request, response) => response.redirect(301, "/"));

app.get(["/admin", "/admin.html", "/admin.php"], requireAdminPage, (request, response) => {
  response.set("Cache-Control", "no-store");
  response.sendFile(path.join(ROOT, "admin.html"));
});

app.get(["/admin/users", "/admin-users.html"], requireAdminPage, (request, response) => {
  response.set("Cache-Control", "no-store");
  response.sendFile(path.join(ROOT, "admin-users.html"));
});

app.get(["/admin/login.php", "/admin/login", "/admin-login", "/admin-login.html", "/admin-login.php"], (request, response) => {
  response.sendFile(path.join(ROOT, "admin-login.html"));
});

app.get("/user-login", (request, response) => {
  response.sendFile(path.join(ROOT, "user-login.html"));
});
app.get("/user-login.html", (request, response) => response.redirect(301, "/user-login"));

app.get("/user-register", (request, response) => {
  response.sendFile(path.join(ROOT, "user-register.html"));
});
app.get("/user-register.html", (request, response) => response.redirect(301, "/user-register"));

app.get(["/dashboard", "/user-dashboard.html"], requireUserPage, (request, response) => {
  response.set("Cache-Control", "no-store");
  response.sendFile(path.join(ROOT, "user-dashboard.html"));
});

const CANONICAL_PAGE_ROUTES = [
  ["/about", "about.html"],
  ["/privacy", "privacy.html"],
  ["/terms", "terms.html"],
  ["/disclaimer", "disclaimer.html"],
  ["/blog", "blog.html"],
  ["/contact", "contact.html"]
];
for (const [cleanRoute, fileName] of CANONICAL_PAGE_ROUTES) {
  app.get(cleanRoute, (request, response) => {
    response.sendFile(path.join(ROOT, fileName));
  });
  app.get(`/${fileName}`, (request, response) => response.redirect(301, cleanRoute));
}

app.get("/detail", renderDetailPage);
app.get("/detail.html", (request, response) => {
  const qs = request.originalUrl.includes("?") ? request.originalUrl.slice(request.originalUrl.indexOf("?")) : "";
  response.redirect(301, `/detail${qs}`);
});

for (const slug of BLOG_SLUGS) {
  app.get(`/blog/${slug}`, (request, response) => {
    response.sendFile(path.join(ROOT, `blog-${slug}.html`));
  });
  app.get(`/blog-${slug}.html`, (request, response) => response.redirect(301, `/blog/${slug}`));
}


app.use("/api", (request, response) => {
  response.status(404).json({ error: "API endpoint not found." });
});

app.use((request, response, next) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.sendStatus(400);
    return;
  }
  const segments = pathname.split("/").filter(Boolean);
  const baseName = path.basename(pathname);
  const ext = path.extname(baseName).toLowerCase();
  if (
    segments.some(segment => BLOCKED_STATIC_DIRS.has(segment) || segment.startsWith(".env") || segment.startsWith("."))
    || BLOCKED_STATIC_PATHS.has(baseName)
    || BLOCKED_STATIC_EXTENSIONS.has(ext)
  ) {
    response.sendStatus(404);
    return;
  }
  next();
});

app.use("/blog", (request, response, next) => {
  if (!STATIC_ASSET_EXT_RE.test(request.path || "")) return next();
  express.static(ROOT, { dotfiles: "deny", index: false })(request, response, next);
});
app.use("/admin", (request, response, next) => {
  if (!STATIC_ASSET_EXT_RE.test(request.path || "")) return next();
  express.static(ROOT, { dotfiles: "deny", index: false })(request, response, next);
});
app.use(express.static(ROOT, { dotfiles: "deny", index: false }));

app.use((request, response) => {
  if (request.accepts("html")) {
    send404Page(response);
    return;
  }
  response.status(404).json({ error: "Not found." });
});

app.use((error, request, response, next) => {
  console.error("Request failed:", error);
  if (response.headersSent) {
    next(error);
    return;
  }
  response.status(500).json({ error: "The server could not complete the request." });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Codeloop is running at http://localhost:${PORT}`);
  });
}

module.exports = app;
