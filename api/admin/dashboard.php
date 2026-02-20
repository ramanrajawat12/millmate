<?php
/**
 * MillMate Admin API – Dashboard Stats
 * GET → returns today's analytics
 */
require_once __DIR__ . '/../../db/config.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonResponse(['error' => 'Method not allowed'], 405);
}

$db = getDB();
$today = date('Y-m-d');

// Today's total kg (non-cancelled)
$stmt = $db->prepare("SELECT COALESCE(SUM(quantity), 0) AS total_kg FROM bookings WHERE date = ? AND status != 'Cancelled'");
$stmt->execute([$today]);
$totalKg = (int)$stmt->fetch()['total_kg'];

// Today's revenue (non-cancelled)
$stmt = $db->prepare("SELECT COALESCE(SUM(total_price), 0) AS revenue FROM bookings WHERE date = ? AND status != 'Cancelled'");
$stmt->execute([$today]);
$revenue = (float)$stmt->fetch()['revenue'];

// Pending bookings today
$stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM bookings WHERE date = ? AND status = 'Pending'");
$stmt->execute([$today]);
$pending = (int)$stmt->fetch()['cnt'];

// Completed bookings today
$stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM bookings WHERE date = ? AND status = 'Completed'");
$stmt->execute([$today]);
$completed = (int)$stmt->fetch()['cnt'];

// Wheat sold (shop mode, wheat) today
$stmt = $db->prepare("SELECT COALESCE(SUM(quantity), 0) AS wheat_sold FROM bookings WHERE date = ? AND service_mode = 'shop' AND status != 'Cancelled'");
$stmt->execute([$today]);
$wheatSold = (int)$stmt->fetch()['wheat_sold'];

// Grinding only (own grain) today
$stmt = $db->prepare("SELECT COALESCE(SUM(quantity), 0) AS grinding_only FROM bookings WHERE date = ? AND service_mode = 'own' AND status != 'Cancelled'");
$stmt->execute([$today]);
$grindingOnly = (int)$stmt->fetch()['grinding_only'];

jsonResponse([
    'success' => true,
    'date'    => $today,
    'stats'   => [
        'total_kg'      => $totalKg,
        'revenue'       => $revenue,
        'pending'       => $pending,
        'completed'     => $completed,
        'wheat_sold_kg' => $wheatSold,
        'grinding_only_kg' => $grindingOnly
    ]
]);
