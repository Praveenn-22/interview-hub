<?php
/**
 * Codeloop - Authentication Helper
 * Handles session-based and cookie-based authentication for Admin Panel
 */

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

require_once __DIR__ . '/db.php';

const ADMIN_COOKIE_NAME = 'interviewedge_admin';
const DEFAULT_ADMIN_USER = 'admin';

/**
 * Checks whether the current visitor is an authenticated admin.
 *
 * @return bool
 */
function isAdminLoggedIn() {
    if (!empty($_SESSION['admin_logged_in']) && $_SESSION['admin_logged_in'] === true) {
        return true;
    }

    // Check cookie fallback
    if (!empty($_COOKIE[ADMIN_COOKIE_NAME])) {
        $token = $_COOKIE[ADMIN_COOKIE_NAME];
        $username = verifyAdminToken($token);
        if ($username) {
            $_SESSION['admin_logged_in'] = true;
            $_SESSION['admin_user'] = $username;
            return true;
        }
    }

    return false;
}

/**
 * Returns the username of currently logged-in admin.
 */
function getCurrentAdminUsername() {
    if (!empty($_SESSION['admin_user'])) {
        return $_SESSION['admin_user'];
    }
    if (!empty($_COOKIE[ADMIN_COOKIE_NAME])) {
        $username = verifyAdminToken($_COOKIE[ADMIN_COOKIE_NAME]);
        if ($username) {
            $_SESSION['admin_user'] = $username;
            return $username;
        }
    }
    return DEFAULT_ADMIN_USER;
}

/**
 * Generates an authentication token for the cookie.
 */
function generateAdminToken($username) {
    $secret = getenv('ADMIN_SESSION_SECRET');
    if (!$secret) {
        throw new RuntimeException('ADMIN_SESSION_SECRET is not configured.');
    }
    return base64_encode($username . ':' . hash_hmac('sha256', $username, $secret));
}

/**
 * Verifies the authentication cookie token.
 * Returns the admin username if valid, false otherwise.
 */
function verifyAdminToken($token) {
    $decoded = base64_decode($token);
    if (!$decoded || strpos($decoded, ':') === false) {
        return false;
    }
    list($username, $hash) = explode(':', $decoded, 2);
    $secret = getenv('ADMIN_SESSION_SECRET');
    if (!$secret) {
        return false;
    }
    $expectedHash = hash_hmac('sha256', $username, $secret);
    return hash_equals($expectedHash, $hash) ? $username : false;
}

/**
 * Validates admin credentials against DB, env hash, or default admin password.
 */
function verifyAdminCredentials($username, $password) {
    if (empty($username) || empty($password)) {
        return false;
    }

    // 1. Check against admins table in MySQL
    try {
        $pdo = getDB();
        $stmt = $pdo->prepare("SELECT password_hash FROM admins WHERE username = ? LIMIT 1");
        $stmt->execute([$username]);
        $row = $stmt->fetch();
        if ($row && !empty($row['password_hash'])) {
            if (password_verify($password, $row['password_hash'])) {
                return true;
            }
        }
    } catch (Exception $e) {
        // Fallback to static check if database table check throws
    }

    return false;
}

/**
 * Logs in the admin, setting session and cookie.
 */
function loginAdmin($username) {
    $_SESSION['admin_logged_in'] = true;
    $_SESSION['admin_user'] = $username;
    recordAdminLastSeen($username);

    $token = generateAdminToken($username);
    setcookie(ADMIN_COOKIE_NAME, $token, [
        'expires' => time() + 3600 * 24, // 24 hours
        'path' => '/',
        'httponly' => true,
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'samesite' => 'Strict'
    ]);
}

/**
 * Updates the last activity timestamp for admins stored in the admins table.
 */
function recordAdminLastSeen($username) {
    if (!$username) {
        return;
    }

    try {
        $stmt = getDB()->prepare("UPDATE `admins` SET `last_seen_at` = NOW() WHERE `username` = ?");
        $stmt->execute([$username]);
    } catch (PDOException $e) {
        error_log("Failed to update admin last seen timestamp: " . $e->getMessage());
    }
}

/**
 * Logs out the admin.
 */
function logoutAdmin() {
    $_SESSION = [];
    if (session_id() !== '') {
        session_destroy();
    }
    setcookie(ADMIN_COOKIE_NAME, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'samesite' => 'Strict'
    ]);
}

/**
 * Enforces admin login for protected PHP pages.
 */
function requireAdminPage() {
    if (!isAdminLoggedIn()) {
        header('Location: /admin-login');
        exit;
    }
}

/**
 * Enforces admin login for protected JSON API endpoints.
 */
function requireAdminApi() {
    if (!isAdminLoggedIn()) {
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Authentication required. Your admin session may have expired.']);
        exit;
    }

    recordAdminLastSeen(getCurrentAdminUsername());
}
