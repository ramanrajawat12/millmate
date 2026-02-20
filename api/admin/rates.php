<?php
/**
 * MillMate Admin API – Manage Rates
 * GET → list all rates
 * PUT → update a rate
 */
require_once __DIR__ . '/../../db/config.php';

header('Content-Type: application/json; charset=utf-8');

$db = getDB();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $stmt = $db->query("SELECT id, item_name, category, grinding_rate FROM rate_master ORDER BY category, item_name");
    $rates = $stmt->fetchAll();
    jsonResponse(['success' => true, 'data' => $rates]);

} elseif ($_SERVER['REQUEST_METHOD'] === 'PUT') {
    $input = json_decode(file_get_contents('php://input'), true);
    
    if (empty($input['id']) || !isset($input['grinding_rate'])) {
        jsonResponse(['error' => 'Rate ID and grinding_rate are required'], 400);
    }
    
    $rate = (float)$input['grinding_rate'];
    if ($rate <= 0) {
        jsonResponse(['error' => 'Rate must be greater than 0'], 400);
    }
    
    $stmt = $db->prepare("UPDATE rate_master SET grinding_rate = ? WHERE id = ?");
    $stmt->execute([$rate, (int)$input['id']]);
    
    if ($stmt->rowCount() === 0) {
        jsonResponse(['error' => 'Rate not found'], 404);
    }
    
    jsonResponse(['success' => true, 'message' => 'Rate updated']);

} else {
    jsonResponse(['error' => 'Method not allowed'], 405);
}
