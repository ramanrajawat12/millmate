/**
 * MillMate Server — Static files + JSON API
 * All booking data stored in data/db.json
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, 'data', 'db.json');
const ADMIN_PASSWORD = 'mill2024';
const MAX_BOOKINGS_PER_DAY = 3;
const MAX_SLOT_KG = 100;

// ====== JSON Database ======
function readDB() {
    try {
        return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    } catch (e) {
        // Seed defaults if file missing
        const defaults = {
            grain_rates: [
                { id: 1, item_name: 'Wheat', category: 'grain', grinding_rate: 3 },
                { id: 2, item_name: 'Maize', category: 'grain', grinding_rate: 10 },
                { id: 3, item_name: 'Bajra', category: 'grain', grinding_rate: 5 },
                { id: 4, item_name: 'Jowar', category: 'grain', grinding_rate: 5 },
                { id: 5, item_name: 'Other Grain', category: 'grain', grinding_rate: 10 }
            ],
            masala_rates: [
                { id: 6, item_name: 'Wet Masala', category: 'masala', grinding_rate: 20 },
                { id: 7, item_name: 'Dry Masala', category: 'masala', grinding_rate: 30 }
            ],
            wheat_price: 28,
            bookings: [],
            next_id: 1
        };
        fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
        fs.writeFileSync(DB_PATH, JSON.stringify(defaults, null, 2));
        return defaults;
    }
}

function writeDB(db) {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

// ====== Helpers ======
function parseBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => { body += chunk; if (body.length > 1e6) req.destroy(); });
        req.on('end', () => {
            try { resolve(JSON.parse(body)); }
            catch (e) { reject(new Error('Invalid JSON')); }
        });
    });
}

function sendJSON(res, code, data) {
    res.writeHead(code, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify(data));
}

function cleanPhone(p) {
    return (p || '').replace(/[\s\-\+]/g, '');
}

function isValidPhone(phone) {
    return /^[6-9][0-9]{9}$/.test(cleanPhone(phone));
}

function todayStr() {
    const d = new Date();
    const yy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

function isSlotInPast(date, slotStr) {
    const today = todayStr();
    if (date > today) return false;
    if (date < today) return true;
    const match = slotStr.match(/(\d+):(\d+)\s*-\s*(\d+):(\d+)\s*(AM|PM)/i);
    if (!match) return false;
    let endHour = parseInt(match[3]);
    const endMin = parseInt(match[4]);
    const period = match[5].toUpperCase();
    if (period === 'PM' && endHour < 12) endHour += 12;
    if (period === 'AM' && endHour === 12) endHour = 0;
    const now = new Date();
    const slotEnd = new Date();
    slotEnd.setHours(endHour, endMin, 0, 0);
    return now >= slotEnd;
}

function getSlotBookedKg(db, date, slot) {
    return db.bookings
        .filter(b => b.date === date && b.time_slot === slot && b.status !== 'Cancelled')
        .reduce((sum, b) => sum + (b.quantity || 0), 0);
}

function getDailyBookingCount(db, phone, date) {
    const clean = cleanPhone(phone);
    return db.bookings.filter(b =>
        cleanPhone(b.phone) === clean && b.date === date && b.status !== 'Cancelled'
    ).length;
}

function formatBookingId(id) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yy = String(now.getFullYear()).slice(-2);
    return `MM-${dd}${mm}${yy}-${String(id).padStart(3, '0')}`;
}

function checkAdminAuth(req) {
    return req.headers['x-admin-password'] === ADMIN_PASSWORD;
}

// ====== API Routes ======
async function handleAPI(req, res) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = url.pathname;
    const method = req.method;

    // CORS preflight
    if (method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password'
        });
        return res.end();
    }

    try {
        // ===== PUBLIC ENDPOINTS =====

        // GET /api/rates — grain rates, masala rates, wheat price
        if (pathname === '/api/rates' && method === 'GET') {
            const db = readDB();
            return sendJSON(res, 200, {
                grain_rates: db.grain_rates,
                masala_rates: db.masala_rates,
                wheat_price: db.wheat_price
            });
        }

        // GET /api/slots?date=YYYY-MM-DD — slot availability for a date
        if (pathname === '/api/slots' && method === 'GET') {
            const date = url.searchParams.get('date');
            if (!date) return sendJSON(res, 400, { error: 'date parameter required' });
            const db = readDB();
            const TIME_SLOTS = [
                '8:00 - 9:00 AM', '9:00 - 10:00 AM', '10:00 - 11:00 AM',
                '11:00 - 12:00 PM', '12:00 - 1:00 PM',
                '2:00 - 3:00 PM', '3:00 - 4:00 PM',
                '4:00 - 5:00 PM', '5:00 - 6:00 PM'
            ];
            const slots = TIME_SLOTS.map(slot => ({
                slot,
                booked_kg: getSlotBookedKg(db, date, slot),
                max_kg: MAX_SLOT_KG,
                available: MAX_SLOT_KG - getSlotBookedKg(db, date, slot),
                is_past: isSlotInPast(date, slot)
            }));
            return sendJSON(res, 200, { date, slots });
        }

        // GET /api/bookings?phone=X — user's bookings
        if (pathname === '/api/bookings' && method === 'GET') {
            const phone = url.searchParams.get('phone');
            if (!phone || !isValidPhone(phone)) return sendJSON(res, 400, { error: 'Valid phone required' });
            const db = readDB();
            const clean = cleanPhone(phone);
            const matches = db.bookings
                .filter(b => cleanPhone(b.phone) === clean)
                .sort((a, b) => b.id - a.id);
            return sendJSON(res, 200, { bookings: matches });
        }

        // POST /api/bookings — create new booking
        if (pathname === '/api/bookings' && method === 'POST') {
            const data = await parseBody(req);
            const db = readDB();

            // Validate required fields
            const required = ['name', 'phone', 'item_name', 'category', 'quantity', 'date', 'time_slot', 'grinding_rate', 'total_price'];
            for (const field of required) {
                if (!data[field] && data[field] !== 0) {
                    return sendJSON(res, 400, { error: `Missing field: ${field}` });
                }
            }

            // Validate phone
            if (!isValidPhone(data.phone)) {
                return sendJSON(res, 400, { error: 'Invalid phone number' });
            }

            // Validate quantity
            const qty = parseInt(data.quantity);
            if (!qty || qty < 1 || qty > 100) {
                return sendJSON(res, 400, { error: 'Quantity must be 1–100 kg' });
            }

            // Max date (7 days)
            const maxDate = new Date();
            maxDate.setDate(maxDate.getDate() + 7);
            const maxDateStr = maxDate.toISOString().split('T')[0];
            if (data.date < todayStr() || data.date > maxDateStr) {
                return sendJSON(res, 400, { error: 'Date must be within next 7 days' });
            }

            // Daily limit
            const dailyCount = getDailyBookingCount(db, data.phone, data.date);
            if (dailyCount >= MAX_BOOKINGS_PER_DAY) {
                return sendJSON(res, 400, { error: `Max ${MAX_BOOKINGS_PER_DAY} bookings per phone per day` });
            }

            // Past slot check
            if (isSlotInPast(data.date, data.time_slot)) {
                return sendJSON(res, 400, { error: 'This time slot has already passed' });
            }

            // Capacity check
            const bookedKg = getSlotBookedKg(db, data.date, data.time_slot);
            if (bookedKg + qty > MAX_SLOT_KG) {
                return sendJSON(res, 400, { error: `Only ${MAX_SLOT_KG - bookedKg} kg left in this slot` });
            }

            // Server-side price recalculation
            const allRates = [...db.grain_rates, ...db.masala_rates];
            const rateObj = allRates.find(r => r.item_name === data.item_name);
            if (!rateObj) {
                return sendJSON(res, 400, { error: 'Unknown item' });
            }
            const grindRate = parseFloat(rateObj.grinding_rate);
            let totalPrice = grindRate * qty;
            let wheatPrice = 0;
            if (data.service_mode === 'shop' && data.item_name.toLowerCase() === 'wheat') {
                wheatPrice = db.wheat_price;
                totalPrice = (wheatPrice * qty) + (grindRate * qty);
            }

            // Create booking
            const booking = {
                id: db.next_id,
                name: String(data.name).substring(0, 50),
                phone: cleanPhone(data.phone),
                item_name: data.item_name,
                category: data.category,
                service_mode: data.service_mode || 'own',
                quantity: qty,
                grinding_rate: grindRate,
                wheat_price: wheatPrice,
                total_price: totalPrice,
                date: data.date,
                time_slot: data.time_slot,
                payment_status: 'Pay at Pickup',
                payment_method: 'Cash',
                masala_item: String(data.masala_item || '').substring(0, 100),
                status: 'Pending',
                created_at: new Date().toISOString()
            };

            db.bookings.push(booking);
            db.next_id++;
            writeDB(db);

            const bookingId = formatBookingId(booking.id);
            return sendJSON(res, 201, { success: true, booking_id: booking.id, booking_display_id: bookingId, booking });
        }

        // ===== ADMIN ENDPOINTS =====

        // GET /api/admin/dashboard — today's stats
        if (pathname === '/api/admin/dashboard' && method === 'GET') {
            if (!checkAdminAuth(req)) return sendJSON(res, 401, { error: 'Unauthorized' });
            const db = readDB();
            const today = todayStr();
            const todayBookings = db.bookings.filter(b => b.date === today && b.status !== 'Cancelled');
            const totalKg = todayBookings.reduce((s, b) => s + b.quantity, 0);
            const revenue = todayBookings.reduce((s, b) => s + b.total_price, 0);
            const pending = todayBookings.filter(b => b.status === 'Pending').length;
            const done = todayBookings.filter(b => b.status === 'Done').length;
            return sendJSON(res, 200, {
                today, total_orders: todayBookings.length,
                total_kg: totalKg, revenue, pending, done
            });
        }

        // GET /api/admin/bookings?date=X — all bookings for a date
        if (pathname === '/api/admin/bookings' && method === 'GET') {
            if (!checkAdminAuth(req)) return sendJSON(res, 401, { error: 'Unauthorized' });
            const db = readDB();
            const date = url.searchParams.get('date') || todayStr();
            const bookings = db.bookings
                .filter(b => b.date === date)
                .sort((a, b) => b.id - a.id);
            return sendJSON(res, 200, { date, bookings });
        }

        // POST /api/admin/bookings/status — update booking status
        if (pathname === '/api/admin/bookings/status' && method === 'POST') {
            if (!checkAdminAuth(req)) return sendJSON(res, 401, { error: 'Unauthorized' });
            const data = await parseBody(req);
            if (!data.id || !data.status) return sendJSON(res, 400, { error: 'id and status required' });
            const validStatuses = ['Pending', 'Done', 'Cancelled'];
            if (!validStatuses.includes(data.status)) {
                return sendJSON(res, 400, { error: 'Invalid status. Use: Pending, Done, Cancelled' });
            }
            const db = readDB();
            const booking = db.bookings.find(b => b.id === data.id);
            if (!booking) return sendJSON(res, 404, { error: 'Booking not found' });
            booking.status = data.status;
            writeDB(db);
            return sendJSON(res, 200, { success: true, booking });
        }

        // POST /api/admin/rates — update rates
        if (pathname === '/api/admin/rates' && method === 'POST') {
            if (!checkAdminAuth(req)) return sendJSON(res, 401, { error: 'Unauthorized' });
            const data = await parseBody(req);
            const db = readDB();
            if (data.grain_rates) db.grain_rates = data.grain_rates;
            if (data.masala_rates) db.masala_rates = data.masala_rates;
            if (data.wheat_price !== undefined) db.wheat_price = parseFloat(data.wheat_price);
            writeDB(db);
            return sendJSON(res, 200, { success: true });
        }

        // GET /api/admin/customers — unique customers
        if (pathname === '/api/admin/customers' && method === 'GET') {
            if (!checkAdminAuth(req)) return sendJSON(res, 401, { error: 'Unauthorized' });
            const db = readDB();
            const customerMap = {};
            db.bookings.forEach(b => {
                const phone = cleanPhone(b.phone);
                if (!customerMap[phone]) {
                    customerMap[phone] = { name: b.name, phone, total_orders: 0, total_kg: 0, total_spent: 0 };
                }
                customerMap[phone].total_orders++;
                customerMap[phone].total_kg += b.quantity;
                customerMap[phone].total_spent += b.total_price;
                customerMap[phone].name = b.name; // latest name
            });
            const customers = Object.values(customerMap).sort((a, b) => b.total_orders - a.total_orders);
            return sendJSON(res, 200, { customers });
        }

        // Unknown API route
        return sendJSON(res, 404, { error: 'Not found' });

    } catch (err) {
        console.error('API Error:', err);
        return sendJSON(res, 500, { error: 'Server error' });
    }
}

// ====== Static File Serving ======
const MIME_TYPES = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff'
};

function serveStatic(req, res) {
    let filePath = path.join(ROOT, req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));

    // Security: prevent directory traversal
    if (!filePath.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    // Block access to data directory
    if (filePath.startsWith(path.join(ROOT, 'data'))) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    // If path is a directory, redirect to add trailing slash (fixes relative paths)
    try {
        if (fs.statSync(filePath).isDirectory()) {
            if (!req.url.endsWith('/')) {
                res.writeHead(301, { 'Location': req.url + '/' });
                return res.end();
            }
            filePath = path.join(filePath, 'index.html');
        }
    } catch (e) { /* file doesn't exist, readFile handles 404 */ }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(err.code === 'ENOENT' ? 404 : 500);
            return res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
        }
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
    });
}

// ====== Main Server ======
const server = http.createServer((req, res) => {
    if (req.url.startsWith('/api/')) {
        return handleAPI(req, res);
    }
    serveStatic(req, res);
});

// Get local IP
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

server.listen(PORT, '0.0.0.0', () => {
    const ip = getLocalIP();
    console.log('');
    console.log('  MillMate Server is running!');
    console.log('');
    console.log(`  Local:   http://localhost:${PORT}`);
    console.log(`  Phone:   http://${ip}:${PORT}`);
    console.log(`  Admin:   http://${ip}:${PORT}/admin`);
    console.log('');
    console.log(`  API:     http://localhost:${PORT}/api/rates`);
    console.log(`  DB:      ${DB_PATH}`);
    console.log('');
    console.log('  Press Ctrl+C to stop');
    console.log('');
});
