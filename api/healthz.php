<?php
/**
 * Codeloop - Health Check API
 */

header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/helpers.php';

try {
    $pdo = getDB();
    $pdo->query("SELECT 1");
    sendJsonResponse(['status' => 'ok', 'database' => 'connected', 'timestamp' => date('c')]);
} catch (Exception $e) {
    error_log('Health check database probe failed: ' . $e->getMessage());
    sendJsonResponse(['status' => 'unavailable', 'error' => 'Database unavailable'], 503);
}
