<?php
/**
 * MillMate API – My Bookings
 * GET ?phone=...  → returns all bookings for that phone number
 */
require_once __DIR__ . '/../db/config.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonResponse(['error' => 'Method not allowed'], 405);
}

$phone = isset($_GET['phone']) ? sanitize($_GET['phone']) : '';

if (empty($phone)) {
    jsonResponse(['error' => 'Phone number is required'], 400);
}

$db = getDB();

$stmt = $db->prepare("
    SELECT id, name, item_name, category, service_mode, quantity,
           grinding_rate, wheat_price, total_price, date, time_slot, status, created_at
    FROM bookings
    WHERE phone = ?
    ORDER BY date DESC, created_at DESC
");
$stmt->execute([$phone]);
$bookings = $stmt->fetchAll();

jsonResponse(['success' => true, 'data' => $bookings]);
