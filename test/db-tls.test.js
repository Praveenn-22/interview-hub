"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const mysql = require("mysql2/promise");

const dbPath = require.resolve("../database");

function loadDatabaseWithEnv(envOverrides) {
  const saved = { ...process.env };
  const originalCreatePool = mysql.createPool;
  let capturedConfig = null;

  mysql.createPool = config => {
    capturedConfig = config;
    return { execute: async () => [[], []], end: async () => {} };
  };

  try {
    for (const key of ["DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "DB_SSL", "DB_SSL_CA", "INSTANCE_CONNECTION_NAME"]) {
      delete process.env[key];
    }
    Object.assign(process.env, {
      DB_NAME: "test_db",
      DB_USER: "test_user",
      DB_PASSWORD: "test_password",
      ...envOverrides
    });
    delete require.cache[dbPath];
    require("../database");
    return capturedConfig;
  } finally {
    delete require.cache[dbPath];
    mysql.createPool = originalCreatePool;
    for (const key of Object.keys(process.env)) {
      if (!(key in saved)) delete process.env[key];
    }
    Object.assign(process.env, saved);
  }
}

test("local XAMPP/dev host keeps plain connection when DB_SSL is unset", () => {
  const cfg = loadDatabaseWithEnv({ DB_HOST: "127.0.0.1", DB_PORT: "3306" });
  assert.equal(cfg.ssl, undefined);
  const cfgLocalhost = loadDatabaseWithEnv({ DB_HOST: "localhost", DB_PORT: "3306" });
  assert.equal(cfgLocalhost.ssl, undefined);
});

test("TiDB Cloud host enforces verified TLSv1.2 even when DB_SSL is unset", () => {
  const cfg = loadDatabaseWithEnv({
    DB_HOST: "gateway01.ap-southeast-1.prod.aws.tidbcloud.com",
    DB_PORT: "4000"
  });
  assert.deepEqual(cfg.ssl, { minVersion: "TLSv1.2", rejectUnauthorized: true });
});

test("refuses to disable SSL/TLS for TiDB Cloud endpoints", () => {
  assert.throws(
    () => loadDatabaseWithEnv({
      DB_HOST: "gateway01.ap-southeast-1.prod.aws.tidbcloud.com",
      DB_PORT: "4000",
      DB_SSL: "false"
    }),
    /Refusing to disable SSL\/TLS/i
  );
  assert.throws(
    () => loadDatabaseWithEnv({
      DB_HOST: "db.example.com",
      DB_PORT: "4000",
      DB_SSL: "0"
    }),
    /Refusing to disable SSL\/TLS/i
  );
});

test("supports custom DB_SSL_CA file and fails if missing", () => {
  const tmpCa = path.join(os.tmpdir(), `codeloop-test-ca-${Date.now()}.pem`);
  fs.writeFileSync(tmpCa, "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n", "utf8");
  try {
    const cfg = loadDatabaseWithEnv({
      DB_HOST: "127.0.0.1",
      DB_PORT: "3306",
      DB_SSL: "true",
      DB_SSL_CA: tmpCa
    });
    assert.equal(cfg.ssl.minVersion, "TLSv1.2");
    assert.equal(cfg.ssl.rejectUnauthorized, true);
    assert.match(cfg.ssl.ca, /BEGIN CERTIFICATE/);
  } finally {
    fs.unlinkSync(tmpCa);
  }

  assert.throws(
    () => loadDatabaseWithEnv({
      DB_HOST: "127.0.0.1",
      DB_SSL: "true",
      DB_SSL_CA: path.join(os.tmpdir(), "does-not-exist-ca.pem")
    }),
    /ENOENT/
  );
});

test("Cloud SQL Unix socket mode bypasses TCP SSL requirement", () => {
  const cfg = loadDatabaseWithEnv({
    INSTANCE_CONNECTION_NAME: "proj:region:inst"
  });
  assert.equal(cfg.socketPath, "/cloudsql/proj:region:inst");
  assert.equal(cfg.host, undefined);
  assert.equal(cfg.ssl, undefined);
});

test("config/db.php configures verified PDO SSL CA and never disables cert verification", () => {
  const php = fs.readFileSync(path.join(__dirname, "..", "config", "db.php"), "utf8");
  assert.match(php, /PDO::MYSQL_ATTR_SSL_CA/);
  assert.match(php, /PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT\]\s*=\s*true/);
  assert.doesNotMatch(php, /MYSQL_ATTR_SSL_VERIFY_SERVER_CERT\]\s*=\s*false/i);
  assert.match(php, /Refusing to disable SSL\/TLS for TiDB Cloud/);
  assert.match(php, /\/etc\/ssl\/certs\/ca-certificates\.crt/);
  assert.doesNotMatch(php, /echo json_encode\([^;]*\$(?:e|createEx|sslEx)->getMessage\(\)/);
  const pdoCalls = php.match(/new PDO\([^;]+;/g) || [];
  assert.ok(pdoCalls.length > 0, "expected at least one PDO instantiation");
  for (const call of pdoCalls) {
    assert.match(call, /,\s*\$options\);$/);
  }
});
