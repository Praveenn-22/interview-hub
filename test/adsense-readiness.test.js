"use strict";

const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { after, before, test } = require("node:test");

process.env.NODE_ENV = "test";
process.env.DB_NAME = "test_db";
process.env.DB_USER = "test_user";
process.env.DB_PASSWORD = "test_password";
process.env.ADMIN_USERNAME = "test-admin";
process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync("TestPassword!123", 12);
process.env.JWT_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.PUBLIC_ORIGINS = "https://codeloopyt.site";

const pool = require("../database");
const app = require("../server");

const originalExecute = pool.execute;
let server;
let baseUrl;

const SAMPLE_LISTING_WITH_LINK = {
  id: "11111111-1111-4111-8111-111111111111",
  company: "Acme Systems",
  role: "Graduate Software Engineer",
  interview_type: "online",
  interview_date: "2026-12-31",
  location: "Chennai",
  experience: "0-1 years",
  salary: "4.5 LPA",
  apply_link: "https://careers.example.com/jobs/123",
  description: "Acme Systems is hiring freshers in Chennai. Build backend services using Node.js and SQL, review code with senior engineers, and participate in structured onboarding. Verify closing dates on the official careers portal.",
  skills: JSON.stringify(["Node.js", "SQL"]),
  category_id: 1,
  category_name: "IT & Software",
  created_by: "admin",
  updated_by: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z"
};

const SAMPLE_LISTING_NO_LINK = {
  ...SAMPLE_LISTING_WITH_LINK,
  id: "22222222-2222-4222-8222-222222222222",
  role: "Support Analyst",
  apply_link: ""
};

async function req(urlPath, opts = {}) {
  return fetch(`${baseUrl}${urlPath}`, { redirect: "manual", ...opts });
}

before(() => new Promise((resolve, reject) => {
  server = http.createServer(app);
  server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
    resolve();
  });
  server.on("error", reject);
}));

after(() => new Promise(resolve => {
  pool.execute = originalExecute;
  if (server) server.close(resolve);
  else resolve();
}));

test("sitemap.xml returns valid XML with 8 blog guides and active listing URLs", async () => {
  pool.execute = async sql => {
    if (String(sql).includes("SELECT id, updated_at, interview_date")) {
      return [[
        { id: SAMPLE_LISTING_WITH_LINK.id, updated_at: "2026-12-10T00:00:00Z", interview_date: "2026-12-31" },
        { id: "not-a-valid-id!!", updated_at: "2026-12-10T00:00:00Z", interview_date: "2026-12-31" }
      ]];
    }
    return [[]];
  };
  const res = await req("/sitemap.xml");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /xml/i);
  const xml = await res.text();
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /https:\/\/codeloopyt\.site\/blog\/how-to-spot-fake-job-offers/);
  assert.match(xml, /https:\/\/codeloopyt\.site\/blog\/sql-interview-questions/);
  assert.match(xml, /detail\?id=11111111-1111-4111-8111-111111111111/);
  assert.doesNotMatch(xml, /not-a-valid-id/);
});

test("ads.txt and robots.txt serve expected AdSense compliance headers and lines", async () => {
  const ads = await req("/ads.txt");
  assert.equal(ads.status, 200);
  assert.equal(await ads.text(), "google.com, pub-4688273676746522, DIRECT, f08c47fec0942fa0\n");

  const robots = await req("/robots.txt");
  assert.equal(robots.status, 200);
  const txt = await robots.text();
  assert.match(txt, /User-agent:\s*Mediapartners-Google/i);
  assert.match(txt, /User-agent:\s*Google-adstxt/i);
  assert.match(txt, /Sitemap:\s*https:\/\/codeloopyt\.site\/sitemap\.xml/i);
});

test("sensitive, backup, config, and internal files return HTTP 404 (not 200/302)", async () => {
  const blocked = [
    "/backup-index",
    "/backup-index/index",
    "/backup-index/index.html",
    "/config/db",
    "/config/db.php",
    "/database.sql",
    "/README.md",
    "/Dockerfile",
    "/docker-entrypoint.sh",
    "/generate-admin-hash.js",
    "/generate-hash.js",
    "/.env",
    "/.git/config",
    "/package.json",
    "/server.js",
    "/database.js",
    "/Job_Openings_Chennai_TN_Bangalore_Hyderabad.xlsx",
    "/sql/schema.sql",
    "/scripts/hash-admin-password.js",
    "/api/healthz.php"
  ];
  for (const p of blocked) {
    const res = await req(p);
    assert.equal(res.status, 404, `Expected 404 for ${p}, got ${res.status}`);
  }
});

test("SSR homepage renders real listings and stats without Loading placeholder", async () => {
  pool.execute = async () => [[SAMPLE_LISTING_WITH_LINK, SAMPLE_LISTING_NO_LINK]];
  const res = await req("/");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /id="statTotal">2</);
  assert.match(html, /Graduate Software Engineer/);
  assert.match(html, /Check official portal/);
  assert.doesNotMatch(html, /Loading jobs…/);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("detail pages return proper 404 for missing/invalid IDs and valid SEO + schema for real IDs", async () => {
  pool.execute = async (sql, params) => {
    if (String(sql).includes("WHERE i.id = ?")) {
      if (params[0] === SAMPLE_LISTING_WITH_LINK.id) return [[SAMPLE_LISTING_WITH_LINK]];
      if (params[0] === SAMPLE_LISTING_NO_LINK.id) return [[SAMPLE_LISTING_NO_LINK]];
      return [[]];
    }
    return [[]];
  };

  for (const missing of ["/detail", "/detail?id=bad", "/detail?id=99999999-9999-4999-8999-999999999999"]) {
    const res = await req(missing);
    assert.equal(res.status, 404, `Expected 404 for ${missing}, got ${res.status}`);
  }

  const okRes = await req(`/detail?id=${SAMPLE_LISTING_WITH_LINK.id}`);
  assert.equal(okRes.status, 200);
  const okHtml = await okRes.text();
  assert.match(okHtml, /<h1 class="detail-title">Graduate Software Engineer<\/h1>/);
  assert.match(okHtml, /rel="canonical" href="https:\/\/codeloopyt\.site\/detail\?id=11111111-1111-4111-8111-111111111111"/);
  assert.match(okHtml, /name="description" content="/);
  assert.match(okHtml, /"@type":"JobPosting"/);
  assert.doesNotMatch(okHtml, /"validThrough":"2026-12-31/);
  assert.match(okHtml, /Not published — check official portal/);

  const noLinkRes = await req(`/detail?id=${SAMPLE_LISTING_NO_LINK.id}`);
  assert.equal(noLinkRes.status, 200);
  const noLinkHtml = await noLinkRes.text();
  assert.match(noLinkHtml, /data-ads-suppressed="true"/);
  assert.doesNotMatch(noLinkHtml, /<ins class="adsbygoogle"/);
});

test("nonexistent blog route returns HTTP 404 instead of 500", async () => {
  const res = await req("/blog/nonexistent-post");
  assert.equal(res.status, 404);
});

test("POST /api/contact validates, persists to MySQL, and drops honeypot spam", async () => {
  const inserts = [];
  pool.execute = async (sql, params) => {
    if (String(sql).includes("INSERT INTO contact_messages")) {
      inserts.push(params);
      return [{ insertId: 1 }];
    }
    return [{}];
  };

  const invalid = await req("/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseUrl },
    body: JSON.stringify({ name: "", email: "bad", message: "" })
  });
  assert.equal(invalid.status, 400);
  assert.equal(inserts.length, 0);

  const spam = await req("/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseUrl },
    body: JSON.stringify({ name: "Bot", email: "bot@spam.test", message: "buy links", website: "https://spam.test" })
  });
  assert.equal(spam.status, 201);
  assert.equal(inserts.length, 0);

  const valid = await req("/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseUrl },
    body: JSON.stringify({ name: "Arun", email: "arun@example.com", subject: "General Enquiry", message: "Hello team!" })
  });
  assert.equal(valid.status, 201);
  const body = await valid.json();
  assert.equal(body.savedToDatabase, true);
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0], ["Arun", "arun@example.com", "General Enquiry", "Hello team!"]);
});

test("/api/user/status returns 200 signed-out without breaking /api/user/session 401", async () => {
  const statusRes = await req("/api/user/status");
  assert.equal(statusRes.status, 200);
  assert.deepEqual(await statusRes.json(), { authenticated: false });

  const sessionRes = await req("/api/user/session");
  assert.equal(sessionRes.status, 401);
});

test("admin.html has no stray PHP tags and Dockerfile runs Node.js with CA certs", () => {
  const root = path.join(__dirname, "..");
  const adminHtml = fs.readFileSync(path.join(root, "admin.html"), "utf8");
  assert.doesNotMatch(adminHtml, /<\?php|<\?=/i);
  assert.match(adminHtml, /name="robots" content="noindex, nofollow"/);

  const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
  assert.match(dockerfile, /^FROM node:20-slim/m);
  assert.match(dockerfile, /ca-certificates/);
  assert.match(dockerfile, /USER node/);
  assert.match(dockerfile, /CMD \["npm", "start"\]/);
});

test("database errors do not leak raw SQLSTATE details or wildcard CORS", async () => {
  pool.execute = async () => {
    const err = new Error("SQLSTATE[HY000] [1105] secret connection string");
    throw err;
  };
  const res = await req("/api/listings");
  assert.equal(res.status, 500);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  const txt = await res.text();
  assert.doesNotMatch(txt, /SQLSTATE|secret connection string/i);
});
