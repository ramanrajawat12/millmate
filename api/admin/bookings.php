<?php
/**
 * MillMate Admin API – Manage Bookings
 * GET    → list today's bookings (or ?date=YYYY-MM-DD)
 * PUT    → update booking status
 * DELETE → delete a booking
 */
require_once __DIR__ . '/../../db/config.php';

header('Content-Type: application/json; charset=utf-8');

$db = getDB();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $date = isset($_GET['date']) ? sanitize($_GET['date']) : date('Y-m-d');
    
    $stmt = $db->prepare("
        SELECT id, name, phone, item_name, category, service_mode,
               quantity, grinding_rate, wheat_price, total_price,
               date, time_slot, status, created_at
        FROM bookings
        WHERE date = ?
        ORDER BY time_slot ASC, created_at ASC
    ");
    $stmt->execute([$date]);
    $bookings = $stmt->fetchAll();
    
    jsonResponse(['success' => true, 'data' => $bookings]);

} elseif ($_SERVER['REQUEST_METHOD'] === 'PUT') {
    $input = json_decode(file_get_contents('php://input'), true);
    
    if (empty($input['id']) || empty($input['status'])) {
        jsonResponse(['error' => 'Booking ID and status are required'], 400);
    }
    
    $status = sanitize($input['status']);
    if (!in_array($status, ['Pending', 'Completed', 'Cancelled'])) {
        jsonResponse(['error' => 'Invalid status'], 400);
    }
    
    $stmt = $db->prepare("UPDATE bookings SET status = ? WHERE id = ?");
    $stmt->execute([$status, (int)$input['id']]);
    
    if ($stmt->rowCount() === 0) {
        jsonResponse(['error' => 'Booking not found'], 404);
    }
    
    jsonResponse(['success' => true, 'message' => 'Status updated']);

} elseif ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
    $input = json_decode(file_get_contents('php://input'), true);
    
    if (empty($input['id'])) {
        jsonResponse(['error' => 'Booking ID is required'], 400);
    }
    
    $stmt = $db->prepare("DELETE FROM bookings WHERE id = ?");
    $stmt->execute([(int)$input['id']]);
    
    if ($stmt->rowCount() === 0) {
        jsonResponse(['error' => 'Booking not found'], 404);
    }
    
    jsonResponse(['success' => true, 'message' => 'Booking deleted']);

} else {
    jsonResponse(['error' => 'Method not allowed'], 405);
}
