<?php
/**
 * MillMate API – Slot Capacity Check
 * GET ?date=YYYY-MM-DD&time_slot=...  → returns remaining capacity
 */
require_once __DIR__ . '/../db/config.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonResponse(['error' => 'Method not allowed'], 405);
}

$date = isset($_GET['date']) ? sanitize($_GET['date']) : '';
$timeSlot = isset($_GET['time_slot']) ? sanitize($_GET['time_slot']) : '';

if (empty($date) || empty($timeSlot)) {
    jsonResponse(['error' => 'Date and time_slot are required'], 400);
}

// Validate date format
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
    jsonResponse(['error' => 'Invalid date format. Use YYYY-MM-DD'], 400);
}

$db = getDB();

$stmt = $db->prepare("
    SELECT COALESCE(SUM(quantity), 0) AS booked_kg
    FROM bookings
    WHERE date = ? AND time_slot = ? AND status != 'Cancelled'
");
$stmt->execute([$date, $timeSlot]);
$row = $stmt->fetch();

$bookedKg = (int)$row['booked_kg'];
$maxCapacity = 100;
$remaining = $maxCapacity - $bookedKg;

jsonResponse([
    'success'    => true,
    'date'       => $date,
    'time_slot'  => $timeSlot,
    'booked_kg'  => $bookedKg,
    'remaining'  => max(0, $remaining),
    'max'        => $maxCapacity
]);
