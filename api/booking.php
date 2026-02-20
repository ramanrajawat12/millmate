<?php
/**
 * MillMate API – Create Booking
 * POST → validates, checks slot, calculates price, inserts booking
 */
require_once __DIR__ . '/../db/config.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['error' => 'Method not allowed'], 405);
}

$input = json_decode(file_get_contents('php://input'), true);

// --- Validate required fields ---
$required = ['name', 'phone', 'item_name', 'category', 'quantity', 'date', 'time_slot'];
foreach ($required as $field) {
    if (empty($input[$field])) {
        jsonResponse(['error' => "Field '$field' is required"], 400);
    }
}

$name      = sanitize($input['name']);
$phone     = sanitize($input['phone']);
$itemName  = sanitize($input['item_name']);
$category  = sanitize($input['category']);
$serviceMode = isset($input['service_mode']) ? sanitize($input['service_mode']) : 'own';
$quantity  = (int)$input['quantity'];
$date      = sanitize($input['date']);
$timeSlot  = sanitize($input['time_slot']);

// --- Validations ---
if (!in_array($category, ['grain', 'masala'])) {
    jsonResponse(['error' => 'Invalid category'], 400);
}
if (!in_array($serviceMode, ['own', 'shop'])) {
    jsonResponse(['error' => 'Invalid service mode'], 400);
}
if ($quantity <= 0 || $quantity > 100) {
    jsonResponse(['error' => 'Quantity must be between 1 and 100 kg'], 400);
}
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
    jsonResponse(['error' => 'Invalid date format'], 400);
}
if (!preg_match('/^[0-9]{10}$/', preg_replace('/[\s\-\+]/', '', $phone))) {
    jsonResponse(['error' => 'Invalid phone number (10 digits required)'], 400);
}

$db = getDB();

// --- Check slot capacity ---
$stmt = $db->prepare("
    SELECT COALESCE(SUM(quantity), 0) AS booked_kg
    FROM bookings
    WHERE date = ? AND time_slot = ? AND status != 'Cancelled'
");
$stmt->execute([$date, $timeSlot]);
$booked = (int)$stmt->fetch()['booked_kg'];

if ($booked + $quantity > 100) {
    $remaining = 100 - $booked;
    jsonResponse([
        'error' => "Slot capacity exceeded. Only {$remaining} kg remaining in this slot.",
        'remaining' => $remaining
    ], 409);
}

// --- Fetch grinding rate ---
$stmt = $db->prepare("SELECT grinding_rate FROM rate_master WHERE item_name = ? AND category = ?");
$stmt->execute([$itemName, $category]);
$rateRow = $stmt->fetch();

if (!$rateRow) {
    jsonResponse(['error' => 'Item not found in rate master'], 404);
}

$grindingRate = (float)$rateRow['grinding_rate'];
$wheatPrice = 0.00;
$totalPrice = 0.00;

// --- Price Calculation ---
if ($category === 'masala') {
    // Case 3: Masala
    $totalPrice = $grindingRate * $quantity;
} elseif ($serviceMode === 'shop' && strtolower($itemName) === 'wheat') {
    // Case 2: Shop wheat
    $stmt2 = $db->query("SELECT wheat_price_per_kg FROM shop_settings WHERE id = 1");
    $wheatPrice = (float)$stmt2->fetch()['wheat_price_per_kg'];
    $totalPrice = ($wheatPrice * $quantity) + ($grindingRate * $quantity);
} else {
    // Case 1: Own grain
    $totalPrice = $grindingRate * $quantity;
}

// --- Duplicate check (same name, phone, date, slot within last 60 seconds) ---
$stmt = $db->prepare("
    SELECT COUNT(*) AS cnt FROM bookings
    WHERE name = ? AND phone = ? AND date = ? AND time_slot = ? AND item_name = ?
    AND created_at >= NOW() - INTERVAL 60 SECOND
");
$stmt->execute([$name, $phone, $date, $timeSlot, $itemName]);
if ((int)$stmt->fetch()['cnt'] > 0) {
    jsonResponse(['error' => 'Duplicate booking detected. Please wait before rebooking.'], 429);
}

// --- Insert booking ---
$stmt = $db->prepare("
    INSERT INTO bookings (name, phone, item_name, category, service_mode, quantity, grinding_rate, wheat_price, total_price, date, time_slot, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
");
$stmt->execute([
    $name, $phone, $itemName, $category, $serviceMode,
    $quantity, $grindingRate, $wheatPrice, $totalPrice,
    $date, $timeSlot
]);

$bookingId = $db->lastInsertId();

jsonResponse([
    'success'    => true,
    'message'    => 'Booking confirmed!',
    'booking_id' => (int)$bookingId,
    'details'    => [
        'name'          => $name,
        'phone'         => $phone,
        'item'          => $itemName,
        'category'      => $category,
        'service_mode'  => $serviceMode,
        'quantity'      => $quantity,
        'grinding_rate' => $grindingRate,
        'wheat_price'   => $wheatPrice,
        'total_price'   => $totalPrice,
        'date'          => $date,
        'time_slot'     => $timeSlot,
        'status'        => 'Pending'
    ]
], 201);
