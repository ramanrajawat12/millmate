<?php
/**
 * MillMate API – Shop Settings (Wheat Price)
 * GET  → returns current wheat price
 * POST → updates wheat price (admin)
 */
require_once __DIR__ . '/../db/config.php';

header('Content-Type: application/json; charset=utf-8');

$db = getDB();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $stmt = $db->query("SELECT wheat_price_per_kg FROM shop_settings WHERE id = 1");
    $row = $stmt->fetch();
    if (!$row) {
        jsonResponse(['error' => 'Settings not found'], 404);
    }
    jsonResponse(['success' => true, 'wheat_price' => (float)$row['wheat_price_per_kg']]);

} elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    
    if (!isset($input['wheat_price']) || !is_numeric($input['wheat_price']) || $input['wheat_price'] <= 0) {
        jsonResponse(['error' => 'Invalid wheat price'], 400);
    }

    $price = (float)$input['wheat_price'];
    $stmt = $db->prepare("UPDATE shop_settings SET wheat_price_per_kg = ? WHERE id = 1");
    $stmt->execute([$price]);

    jsonResponse(['success' => true, 'message' => 'Wheat price updated', 'wheat_price' => $price]);

} else {
    jsonResponse(['error' => 'Method not allowed'], 405);
}
