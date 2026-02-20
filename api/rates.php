<?php
/**
 * MillMate API – Fetch Rates
 * GET ?category=grain|masala  → returns items with rates
 * GET (no param)              → returns all items
 */
require_once __DIR__ . '/../db/config.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonResponse(['error' => 'Method not allowed'], 405);
}

$db = getDB();

if (isset($_GET['category'])) {
    $category = sanitize($_GET['category']);
    if (!in_array($category, ['grain', 'masala'])) {
        jsonResponse(['error' => 'Invalid category'], 400);
    }
    $stmt = $db->prepare("SELECT id, item_name, category, grinding_rate FROM rate_master WHERE category = ?");
    $stmt->execute([$category]);
} else {
    $stmt = $db->query("SELECT id, item_name, category, grinding_rate FROM rate_master");
}

$rates = $stmt->fetchAll();
jsonResponse(['success' => true, 'data' => $rates]);
