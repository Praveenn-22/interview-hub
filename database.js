"use strict";

const fs = require("node:fs");
const mysql = require("mysql2/promise");

function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function isLocalHost(host) {
  const normalized = String(host || "").trim().toLowerCase();
  return normalized === "127.0.0.1" || normalized === "localhost" || normalized === "::1";
}

function shouldUseSsl(host, port) {
  const raw = String(process.env.DB_SSL || "").trim().toLowerCase();
  if (raw === "true" || raw === "1" || raw === "yes" || raw === "require") {
    return true;
  }
  if (raw === "false" || raw === "0" || raw === "no" || raw === "disable") {
    if (String(host || "").toLowerCase().includes("tidbcloud.com") || Number(port) === 4000) {
      throw new Error("Refusing to disable SSL/TLS for TiDB Cloud connection.");
    }
    return false;
  }
  if (process.env.DB_SSL_CA && process.env.DB_SSL_CA.trim()) {
    return true;
  }
  return !isLocalHost(host) && !process.env.INSTANCE_CONNECTION_NAME;
}

const dbHost = process.env.DB_HOST || "127.0.0.1";
const dbPort = Number(process.env.DB_PORT || 3306);

const database = {
  host: dbHost,
  port: dbPort,
  database: requiredEnvironment("DB_NAME"),
  user: requiredEnvironment("DB_USER"),
  password: requiredEnvironment("DB_PASSWORD"),
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0,
  dateStrings: ["DATE"],
  timezone: "Z"
};

if (shouldUseSsl(dbHost, dbPort)) {
  const sslConfig = {
    minVersion: "TLSv1.2",
    rejectUnauthorized: true
  };
  const caPath = String(process.env.DB_SSL_CA || "").trim();
  if (caPath) {
    sslConfig.ca = fs.readFileSync(caPath, "utf8");
  }
  database.ssl = sslConfig;
}

if (process.env.INSTANCE_CONNECTION_NAME) {
  database.socketPath = `/cloudsql/${process.env.INSTANCE_CONNECTION_NAME}`;
  delete database.host;
  delete database.port;
}

module.exports = mysql.createPool(database);
