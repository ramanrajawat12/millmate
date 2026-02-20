/**
 * MillMate – Standalone App (localStorage backend)
 * No PHP/MySQL needed — all data stored locally on device
 */
(function () {
    'use strict';

    // ====== Configuration ======
    const TIME_SLOTS = [
        '8:00 - 9:00 AM', '9:00 - 10:00 AM', '10:00 - 11:00 AM',
        '11:00 - 12:00 PM', '12:00 - 1:00 PM',
        '2:00 - 3:00 PM', '3:00 - 4:00 PM',
        '4:00 - 5:00 PM', '5:00 - 6:00 PM'
    ];

    // Hindi translations
    const HINDI_NAMES = {
        'Wheat': 'गेहूं', 'Maize': 'मक्का', 'Bajra': 'बाजरा',
        'Jowar': 'ज्वार', 'Other Grain': 'अन्य अनाज',
        'Wet Masala': 'गीला मसाला', 'Dry Masala': 'सूखा मसाला'
    };

    // Default rates (seeded on first run)
    const DEFAULT_GRAIN_RATES = [
        { id: 1, item_name: 'Wheat', category: 'grain', grinding_rate: 3 },
        { id: 2, item_name: 'Maize', category: 'grain', grinding_rate: 10 },
        { id: 3, item_name: 'Bajra', category: 'grain', grinding_rate: 5 },
        { id: 4, item_name: 'Jowar', category: 'grain', grinding_rate: 5 },
        { id: 5, item_name: 'Other Grain', category: 'grain', grinding_rate: 10 }
    ];

    const DEFAULT_MASALA_RATES = [
        { id: 6, item_name: 'Wet Masala', category: 'masala', grinding_rate: 20 },
        { id: 7, item_name: 'Dry Masala', category: 'masala', grinding_rate: 30 }
    ];

    const DEFAULT_WHEAT_PRICE = 28;

    // ====== Local Storage (user profile + lang only) ======
    function db_get(key, fallback) {
        try {
            const val = localStorage.getItem('mm_' + key);
            return val ? JSON.parse(val) : fallback;
        } catch (e) { return fallback; }
    }

    function db_set(key, value) {
        try { localStorage.setItem('mm_' + key, JSON.stringify(value)); }
        catch (e) { /* storage full or unavailable */ }
    }

    // ====== Server API Helper ======
    const API_BASE_URL = 'https://millmate.up.railway.app';
    async function apiFetch(endpoint, options = {}) {
        try {
            const res = await fetch(API_BASE_URL + endpoint, options);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Server error');
            return data;
        } catch (err) {
            if (err.message === 'Failed to fetch') {
                throw new Error('Server offline · सर्वर ऑफलाइन है');
            }
            throw err;
        }
    }

    // ====== State ======
    let grainRates = [];
    let masalaRates = [];
    let wheatPrice = 0;
    let currentBookingData = null;
    let previousScreen = 'screen-home';
    let isSubmitting = false;
    let lastConfirmedBooking = null;
    let currentUser = null;

    // ====== DOM Helpers ======
    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => document.querySelectorAll(sel);

    // ====== Screen Navigation ======
    function showScreen(id) {
        // Don't navigate app screens when on login
        document.querySelectorAll('.app-container .screen').forEach(s => s.classList.remove('active'));
        const target = document.getElementById(id);
        if (target) {
            target.classList.add('active');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    // ====== User Login ======
    function checkUserLogin() {
        const saved = db_get('user_profile', null);
        if (saved && saved.name && saved.phone) {
            currentUser = saved;
            enterApp();
        }
        // else stay on login screen
    }

    let generatedOTP = '';

    function handleLogin() {
        const name = $('#login-name').value.trim();
        const phone = $('#login-phone').value.trim();
        const errorEl = $('#login-error');

        if (!name || name.length < 2) {
            errorEl.textContent = 'Please enter your name · कृपया नाम लिखें';
            errorEl.style.display = 'block';
            return;
        }
        if (!isValidPhone(phone)) {
            errorEl.textContent = 'Enter a valid 10-digit number · 10 अंकों का नंबर डालें';
            errorEl.style.display = 'block';
            return;
        }

        errorEl.style.display = 'none';

        // Generate 6-digit OTP
        generatedOTP = String(Math.floor(100000 + Math.random() * 900000));
        $('#otp-display-code').textContent = generatedOTP;

        // Clear OTP inputs
        document.querySelectorAll('.otp-digit').forEach(d => { d.value = ''; d.classList.remove('correct', 'wrong'); });

        // Switch to Step 2
        $('#login-step1').style.display = 'none';
        $('#login-step2').style.display = 'block';
        $('#otp-error').style.display = 'none';

        // Auto-focus first digit
        setTimeout(() => document.querySelector('.otp-digit[data-index="0"]').focus(), 200);
    }

    function verifyOTP() {
        const digits = document.querySelectorAll('.otp-digit');
        const entered = Array.from(digits).map(d => d.value).join('');
        const otpError = $('#otp-error');

        if (entered.length < 6) {
            otpError.textContent = 'Enter all 6 digits · सभी 6 अंक डालें';
            otpError.style.display = 'block';
            return;
        }

        if (entered === generatedOTP) {
            // OTP correct!
            digits.forEach(d => d.classList.add('correct'));
            otpError.style.display = 'none';

            const name = $('#login-name').value.trim();
            const phone = $('#login-phone').value.trim();
            currentUser = { name, phone };
            db_set('user_profile', currentUser);

            setTimeout(() => {
                enterApp();
                showToast(`Welcome, ${name}! 🙏`, 'success');
            }, 400);
        } else {
            // Wrong OTP
            digits.forEach(d => d.classList.add('wrong'));
            otpError.textContent = 'Wrong OTP — try again · गलत OTP — फिर से कोशिश करें';
            otpError.style.display = 'block';

            setTimeout(() => {
                digits.forEach(d => { d.value = ''; d.classList.remove('wrong'); });
                digits[0].focus();
            }, 600);
        }
    }

    function handleLogout() {
        localStorage.removeItem('mm_user_profile');
        currentUser = null;
        generatedOTP = '';
        $('#login-name').value = '';
        $('#login-phone').value = '';
        $('#login-step1').style.display = 'block';
        $('#login-step2').style.display = 'none';
        document.querySelectorAll('.otp-digit').forEach(d => { d.value = ''; d.classList.remove('correct', 'wrong'); });
        $('#app-container').style.display = 'none';
        $('#screen-login').style.display = 'flex';
        $('#screen-login').classList.add('active');
    }

    function enterApp() {
        $('#screen-login').style.display = 'none';
        $('#screen-login').classList.remove('active');
        $('#app-container').style.display = 'block';

        // Show welcome (use textContent for name to prevent XSS)
        if (currentUser) {
            const welcomeEl = $('#welcome-name');
            welcomeEl.textContent = '';
            welcomeEl.appendChild(document.createTextNode('👋 ' + currentUser.name + ' '));
            const enSpan = document.createElement('span');
            enSpan.className = 't-en';
            enSpan.textContent = '· Welcome';
            const hiSpan = document.createElement('span');
            hiSpan.className = 't-hi';
            hiSpan.textContent = '· स्वागत है';
            welcomeEl.appendChild(enSpan);
            welcomeEl.appendChild(hiSpan);
        }

        // Auto-fill name & phone in forms
        autoFillUserDetails();
    }

    // ====== Language Toggle ======
    const PLACEHOLDERS = {
        '#grain-item option[disabled]': { en: 'Choose grain type…', hi: 'अनाज चुनें…' },
        '#grain-qty': { en: 'How many kilograms?', hi: 'कितने किलो?' },
        '#masala-qty': { en: 'How many kilograms?', hi: 'कितने किलो?' },
        '#grain-name': { en: 'Full name', hi: 'पूरा नाम' },
        '#masala-name': { en: 'Full name', hi: 'पूरा नाम' },
        '#grain-phone': { en: '10-digit mobile number', hi: '10 अंकों का मोबाइल नंबर' },
        '#masala-phone': { en: '10-digit mobile number', hi: '10 अंकों का मोबाइल नंबर' },
        '#masala-item': { en: 'e.g. Mirchi, Haldi, Garam Masala, Dhaniya…', hi: 'जैसे मिर्ची, हल्दी, गरम मसाला, धनिया…' },
        '#search-phone': { en: 'Phone number', hi: 'फ़ोन नंबर' },
        '#login-name': { en: 'Full name', hi: 'पूरा नाम' },
        '#login-phone': { en: '10-digit mobile number', hi: '10 अंकों का मोबाइल नंबर' },
    };

    function translatePlaceholders() {
        const lang = db_get('lang', 'en');
        for (const [sel, texts] of Object.entries(PLACEHOLDERS)) {
            const el = document.querySelector(sel);
            if (!el) continue;
            if (el.tagName === 'OPTION') {
                el.textContent = texts[lang];
            } else {
                el.placeholder = texts[lang];
            }
        }
    }

    function toggleLanguage() {
        const isEn = document.body.classList.contains('lang-en');
        document.body.classList.remove('lang-en', 'lang-hi');
        document.body.classList.add(isEn ? 'lang-hi' : 'lang-en');
        db_set('lang', isEn ? 'hi' : 'en');
        // Re-populate dropdown (options can't use CSS toggle)
        populateGrainDropdown();
        translatePlaceholders();
    }

    function restoreLanguage() {
        const saved = db_get('lang', 'en');
        document.body.classList.remove('lang-en', 'lang-hi');
        document.body.classList.add(saved === 'hi' ? 'lang-hi' : 'lang-en');
        translatePlaceholders();
    }

    function autoFillUserDetails() {
        if (!currentUser) return;
        const nameFields = ['#grain-name', '#masala-name'];
        const phoneFields = ['#grain-phone', '#masala-phone'];
        nameFields.forEach(sel => { if ($(sel)) $(sel).value = currentUser.name; });
        phoneFields.forEach(sel => { if ($(sel)) $(sel).value = currentUser.phone; });
    }

    // ====== Toast ======
    function showToast(message, type = '') {
        const toast = $('#toast');
        toast.textContent = message;
        toast.className = 'toast ' + type;
        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => toast.classList.remove('show'), 3500);
    }

    // ====== Load Data from Server ======
    async function loadRates() {
        try {
            const data = await apiFetch('/api/rates');
            grainRates = data.grain_rates || DEFAULT_GRAIN_RATES;
            masalaRates = data.masala_rates || DEFAULT_MASALA_RATES;
            wheatPrice = data.wheat_price || DEFAULT_WHEAT_PRICE;
        } catch (e) {
            // Fallback to defaults if server unreachable
            grainRates = DEFAULT_GRAIN_RATES;
            masalaRates = DEFAULT_MASALA_RATES;
            wheatPrice = DEFAULT_WHEAT_PRICE;
        }
        populateGrainDropdown();
        buildRateBoard();
        $('#home-wheat-price').textContent = `₹${wheatPrice}/kg`;
    }

    function loadWheatPrice() {
        // Now loaded in loadRates() from server
        $('#home-wheat-price').textContent = `₹${wheatPrice}/kg`;
    }

    function populateGrainDropdown() {
        const sel = $('#grain-item');
        while (sel.options.length > 1) sel.remove(1);
        grainRates.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item.item_name;
            const hindi = HINDI_NAMES[item.item_name] || item.item_name;
            const lang = db_get('lang', 'en');
            opt.textContent = lang === 'hi'
                ? `${hindi} (₹${parseFloat(item.grinding_rate)}/kg)`
                : `${item.item_name} (₹${parseFloat(item.grinding_rate)}/kg)`;
            opt.dataset.rate = item.grinding_rate;
            opt.dataset.en = item.item_name;
            opt.dataset.hi = hindi;
            sel.appendChild(opt);
        });
    }

    // ====== Rate Board ======
    function buildRateBoard() {
        const body = $('#rate-board-body');
        if (!body) return;

        let html = '';

        if (grainRates.length > 0) {
            html += '<div class="rate-divider"><span class="t-en">🌾 Grain</span><span class="t-hi">🌾 अनाज</span></div>';
            grainRates.forEach(r => {
                const hindi = HINDI_NAMES[r.item_name] || '';
                html += `
                    <div class="rate-row">
                        <span>
                            <span class="rate-row-name t-en">${r.item_name}</span>
                            <span class="rate-row-name t-hi">${hindi || r.item_name}</span>
                        </span>
                        <span class="rate-row-price">₹${parseFloat(r.grinding_rate)}/kg</span>
                    </div>`;
            });
        }

        if (masalaRates.length > 0) {
            html += '<div class="rate-divider"><span class="t-en">🌶️ Masala</span><span class="t-hi">🌶️ मसाला</span></div>';
            masalaRates.forEach(r => {
                const hindi = HINDI_NAMES[r.item_name] || '';
                html += `
                    <div class="rate-row masala-row">
                        <span>
                            <span class="rate-row-name t-en">${r.item_name}</span>
                            <span class="rate-row-name t-hi">${hindi || r.item_name}</span>
                        </span>
                        <span class="rate-row-price">₹${parseFloat(r.grinding_rate)}/kg</span>
                    </div>`;
            });
        }

        body.innerHTML = html || '<p style="padding:16px;color:#8E8477;">No rates loaded</p>';
    }

    // ====== Slot Capacity (Server) ======
    // Cache for slot data to avoid repeated fetches
    let slotCache = {};

    async function fetchSlotData(date) {
        if (slotCache[date]) return slotCache[date];
        try {
            const data = await apiFetch(`/api/slots?date=${date}`);
            slotCache[date] = data.slots || [];
            // Expire cache after 30 seconds
            setTimeout(() => { delete slotCache[date]; }, 30000);
            return slotCache[date];
        } catch (e) {
            return [];
        }
    }

    function getSlotBookedKgFromCache(slots, slotName) {
        const found = slots.find(s => s.slot === slotName);
        return found ? found.booked_kg : 0;
    }

    async function checkSlotCapacity(date, slot, prefix) {
        if (!date || !slot) return;
        const capacityEl = $(`#${prefix}-slot-capacity`);
        const fillEl = $(`#${prefix}-slot-fill`);
        const textEl = $(`#${prefix}-slot-text`);

        const slots = await fetchSlotData(date);
        const found = slots.find(s => s.slot === slot);
        const bookedKg = found ? found.booked_kg : 0;
        const maxKg = 100;
        const remaining = maxKg - bookedKg;
        const pct = (bookedKg / maxKg) * 100;

        capacityEl.classList.add('visible');
        fillEl.style.width = pct + '%';
        fillEl.className = 'slot-capacity-fill';
        if (pct >= 90) fillEl.classList.add('full');
        else if (pct >= 60) fillEl.classList.add('warning');
        textEl.textContent = `${remaining} kg available out of ${maxKg} kg`;
        return remaining;
    }

    // ====== Slot Overview ======
    async function loadSlotOverview() {
        const today = new Date().toISOString().split('T')[0];
        const el = $('#slot-overview');
        const textEl = $('#slot-overview-text');
        if (!el || !textEl) return;

        try {
            const slots = await fetchSlotData(today);
            let openSlots = 0;
            let nextAvailable = null;

            for (const s of slots) {
                if (s.available > 0 && !s.is_past) {
                    openSlots++;
                    if (!nextAvailable) nextAvailable = s.slot;
                }
            }

            if (openSlots > 0) {
                textEl.textContent = `${openSlots} slots open today · Next: ${nextAvailable}`;
            } else {
                textEl.textContent = 'All slots full for today · कल के लिए बुक करें';
            }
        } catch (e) {
            textEl.textContent = 'Could not load slot data';
        }
        el.style.display = 'flex';
    }

    // ====== Repeat Booking ======
    function loadLastBooking() {
        try {
            const saved = localStorage.getItem('mm_last_booking');
            if (!saved) return;
            const last = JSON.parse(saved);
            const strip = $('#rebook-strip');
            const detail = $('#rebook-detail');
            if (!strip || !detail) return;
            detail.textContent = `${last.item_name} · ${last.quantity}kg · ${last.name}`;
            strip.style.display = 'flex';
        } catch (e) { }
    }

    function saveLastBooking(data) {
        try {
            localStorage.setItem('mm_last_booking', JSON.stringify({
                item_name: data.item_name, category: data.category,
                service_mode: data.service_mode, quantity: data.quantity,
                name: data.name, phone: data.phone
            }));
        } catch (e) { }
    }

    function handleRebook() {
        try {
            const saved = localStorage.getItem('mm_last_booking');
            if (!saved) return;
            const last = JSON.parse(saved);

            if (last.category === 'grain') {
                showScreen('screen-grain');
                previousScreen = 'screen-home';
                setTimeout(() => {
                    const sel = $('#grain-item');
                    for (let i = 0; i < sel.options.length; i++) {
                        if (sel.options[i].value === last.item_name) {
                            sel.selectedIndex = i;
                            sel.dispatchEvent(new Event('change'));
                            break;
                        }
                    }
                    $('#grain-qty').value = last.quantity;
                    $('#grain-name').value = last.name || '';
                    $('#grain-phone').value = last.phone || '';
                    if (last.service_mode === 'shop') {
                        const shopRadio = $('#grain-shop');
                        if (shopRadio) shopRadio.checked = true;
                    }
                    calcGrainPrice();
                }, 100);
            } else {
                showScreen('screen-masala');
                previousScreen = 'screen-home';
                setTimeout(() => {
                    const radio = document.querySelector(`input[name="masala-type"][value="${last.item_name}"]`);
                    if (radio) radio.checked = true;
                    $('#masala-qty').value = last.quantity;
                    $('#masala-name').value = last.name || '';
                    $('#masala-phone').value = last.phone || '';
                    calcMasalaPrice();
                }, 100);
            }
            showToast('Last order loaded! Pick date & time.', 'success');
        } catch (e) {
            showToast('Could not load last order', 'error');
        }
    }

    // ====== Price Calculation ======
    function calcGrainPrice() {
        const itemName = $('#grain-item').value;
        const qty = parseInt($('#grain-qty').value) || 0;
        const serviceMode = document.querySelector('input[name="grain-service"]:checked')?.value || 'own';

        if (!itemName || qty <= 0) {
            $('#grain-price-preview').textContent = '₹0';
            return 0;
        }

        const rateObj = grainRates.find(r => r.item_name === itemName);
        if (!rateObj) return 0;

        const grindRate = parseFloat(rateObj.grinding_rate);
        let total = grindRate * qty;

        if (serviceMode === 'shop' && itemName.toLowerCase() === 'wheat') {
            total = (wheatPrice * qty) + (grindRate * qty);
        }

        $('#grain-price-preview').textContent = `₹${total.toFixed(0)}`;
        return total;
    }

    function calcMasalaPrice() {
        const masalaType = document.querySelector('input[name="masala-type"]:checked')?.value || 'Wet Masala';
        const qty = parseInt($('#masala-qty').value) || 0;

        if (qty <= 0) {
            $('#masala-price-preview').textContent = '₹0';
            return 0;
        }

        const rateObj = masalaRates.find(r => r.item_name === masalaType);
        if (!rateObj) return 0;

        const total = parseFloat(rateObj.grinding_rate) * qty;
        $('#masala-price-preview').textContent = `₹${total.toFixed(0)}`;
        return total;
    }

    // ====== Summary ======
    function buildSummary(data) {
        const rows = $('#summary-rows');
        rows.innerHTML = '';

        const fields = [
            ['Name · नाम', data.name],
            ['Phone · फ़ोन', data.phone],
            ['Category', data.category === 'grain' ? '🌾 Grain' : '🌶️ Masala'],
            ['Item · सामान', data.item_name + (HINDI_NAMES[data.item_name] ? ' · ' + HINDI_NAMES[data.item_name] : '')],
            ['Service', data.service_mode === 'shop' ? '🏪 Shop · दुकान' : '🏠 Own · अपना'],
            ['Quantity · मात्रा', `${data.quantity} kg`],
            ['Grinding Rate', `₹${data.grinding_rate}/kg`],
            ['Date · तारीख', formatDate(data.date)],
            ['Time · समय', data.time_slot]
        ];

        if (data.service_mode === 'shop' && data.wheat_price > 0) {
            fields.splice(6, 0, ['Wheat Price', `₹${data.wheat_price}/kg`]);
        }
        if (data.category === 'masala') {
            const idx = fields.findIndex(f => f[0] === 'Service');
            if (idx !== -1) fields.splice(idx, 1);
            // Add specific masala item after the Item row
            if (data.masala_item) {
                const itemIdx = fields.findIndex(f => f[0].startsWith('Item'));
                if (itemIdx !== -1) {
                    fields.splice(itemIdx + 1, 0, ['Grinding · पिसाई', data.masala_item]);
                }
            }
        }

        fields.forEach(([label, value]) => {
            const div = document.createElement('div');
            div.className = 'summary-row';
            div.innerHTML = `<span class="summary-label">${label}</span><span class="summary-value">${value}</span>`;
            rows.appendChild(div);
        });

        $('#summary-total').textContent = `₹${data.total_price.toFixed(0)}`;
        $('#summary-heading').innerHTML = data.category === 'grain'
            ? '🌾 Grain Grinding · <span class="hindi">अनाज पिसाई</span>'
            : '🌶️ Masala Grinding · <span class="hindi">मसाला पिसाई</span>';
    }

    function formatDate(dateStr) {
        const d = new Date(dateStr + 'T00:00:00');
        return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    }

    function formatBookingId(id) {
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const yy = String(now.getFullYear()).slice(-2);
        return `MM-${dd}${mm}${yy}-${String(id).padStart(3, '0')}`;
    }

    // ====== Create Booking (Server) ======
    async function createBooking(data) {
        try {
            const result = await apiFetch('/api/bookings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            // Invalidate slot cache for this date
            delete slotCache[data.date];
            return { success: true, booking_id: result.booking_id, booking_display_id: result.booking_display_id };
        } catch (err) {
            return { success: false, error: err.message };
        }
    }

    // ====== WhatsApp Share ======
    function shareOnWhatsApp() {
        if (!lastConfirmedBooking) return;
        const b = lastConfirmedBooking;
        const hindiItem = HINDI_NAMES[b.item_name] || b.item_name;

        const text = `✅ *MillMate Booking Confirmed*\n\n`
            + `📋 *${b.bookingId}*\n`
            + `👤 ${b.name}\n`
            + `📦 ${b.item_name} (${hindiItem}) — ${b.quantity} kg\n`
            + `📅 ${formatDate(b.date)}\n`
            + `⏰ ${b.time_slot}\n`
            + `💰 Total: ₹${b.total_price.toFixed(0)}\n\n`
            + `🏪 MillMate Grinding Centre\n`
            + `📍 Pickup only`;

        const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
        window.open(url, '_blank');
    }

    // ====== Owner WhatsApp Notification ======
    const OWNER_WHATSAPP = '919406545683';

    function notifyOwnerWhatsApp(data, bookingId) {
        const hindiName = HINDI_NAMES[data.item_name] || data.item_name;
        const mode = data.service_mode === 'shop' ? 'Shop Wheat' : 'Own Grain';
        const text = `🔔 *New MillMate Order!*

📋 *${bookingId}*
👤 ${data.name}
📞 ${data.phone}
📦 ${data.item_name} (${hindiName}) — ${data.quantity} kg
🔧 Mode: ${mode}
📅 ${data.date}
⏰ ${data.time_slot}
💰 Total: ₹${data.total_price.toFixed(0)}
✅ Payment: ${data.payment_status || 'Paid'}`;

        const url = `https://wa.me/${OWNER_WHATSAPP}?text=${encodeURIComponent(text)}`;
        const link = $('#btn-notify-owner');
        if (link) link.href = url;
    }

    // ====== Validation ======
    function isValidPhone(phone) {
        // Must be 10 digits, starting with 6-9 (Indian mobile)
        return /^[6-9][0-9]{9}$/.test(phone.replace(/[\s\-\+]/g, ''));
    }

    function setMinDates() {
        const today = new Date().toISOString().split('T')[0];
        // Max 7 days in advance
        const maxDate = new Date();
        maxDate.setDate(maxDate.getDate() + 7);
        const maxStr = maxDate.toISOString().split('T')[0];
        $('#grain-date').min = today;
        $('#grain-date').max = maxStr;
        $('#grain-date').value = today;
        $('#masala-date').min = today;
        $('#masala-date').max = maxStr;
        $('#masala-date').value = today;
    }

    // ====== Event Bindings ======
    function bindEvents() {
        // Navigation
        $('#btn-grain').addEventListener('click', () => { previousScreen = 'screen-home'; showScreen('screen-grain'); });
        $('#btn-masala').addEventListener('click', () => { previousScreen = 'screen-home'; showScreen('screen-masala'); });
        $('#btn-my-bookings').addEventListener('click', () => showScreen('screen-my-bookings'));
        $('#btn-contact').addEventListener('click', () => showScreen('screen-contact'));

        $$('.back-btn[data-back]').forEach(btn => {
            btn.addEventListener('click', () => showScreen(btn.dataset.back));
        });

        // Rebook
        const rebookBtn = $('#btn-rebook');
        if (rebookBtn) rebookBtn.addEventListener('click', handleRebook);

        // WhatsApp
        const waBtn = $('#btn-whatsapp-share');
        if (waBtn) waBtn.addEventListener('click', shareOnWhatsApp);

        // Grain form
        $('#grain-item').addEventListener('change', function () {
            const isWheat = this.value.toLowerCase() === 'wheat';
            $('#grain-service-mode-group').style.display = isWheat ? 'block' : 'none';
            if (!isWheat) $('#grain-own').checked = true;
            calcGrainPrice();
        });

        $$('input[name="grain-service"]').forEach(r => r.addEventListener('change', calcGrainPrice));
        $('#grain-qty').addEventListener('input', calcGrainPrice);

        // Slot chip click handler (shared for grain & masala)
        document.querySelectorAll('.slot-chip').forEach(chip => {
            chip.addEventListener('click', function () {
                if (this.classList.contains('slot-full')) return;
                const targetId = this.dataset.target;
                const slotValue = this.dataset.slot;
                const hiddenInput = document.getElementById(targetId);
                hiddenInput.value = slotValue;

                // Deselect siblings (all chips with same data-target)
                document.querySelectorAll(`.slot-chip[data-target="${targetId}"]`).forEach(c => c.classList.remove('selected'));
                this.classList.add('selected');

                // Check capacity
                const prefix = targetId.replace('-slot', '');
                const date = $(`#${prefix}-date`).value;
                if (date && slotValue) checkSlotCapacity(date, slotValue, prefix);
            });
        });

        // Update slot chip availability when date changes
        async function updateSlotChipStates(prefix) {
            const date = $(`#${prefix}-date`).value;
            if (!date) return;
            // Clear cache so we get fresh data
            delete slotCache[date];
            const slots = await fetchSlotData(date);
            document.querySelectorAll(`.slot-chip[data-target="${prefix}-slot"]`).forEach(chip => {
                const slotName = chip.dataset.slot;
                const found = slots.find(s => s.slot === slotName);
                const bookedKg = found ? found.booked_kg : 0;
                const isPast = found ? found.is_past : false;
                chip.classList.toggle('slot-full', bookedKg >= 100 || isPast);
                // If currently selected slot is now full/past, deselect
                if ((bookedKg >= 100 || isPast) && chip.classList.contains('selected')) {
                    chip.classList.remove('selected');
                    document.getElementById(`${prefix}-slot`).value = '';
                }
            });
        }

        $('#grain-date').addEventListener('change', () => updateSlotChipStates('grain'));
        $('#masala-date').addEventListener('change', () => updateSlotChipStates('masala'));

        // Masala form
        $$('input[name="masala-type"]').forEach(r => r.addEventListener('change', calcMasalaPrice));
        $('#masala-qty').addEventListener('input', calcMasalaPrice);

        // Grain submit
        $('#grain-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const item = $('#grain-item').value;
            const qty = parseInt($('#grain-qty').value);
            const date = $('#grain-date').value;
            const slot = $('#grain-slot').value;
            const name = $('#grain-name').value.trim();
            const phone = $('#grain-phone').value.trim();
            const serviceMode = document.querySelector('input[name="grain-service"]:checked')?.value || 'own';

            if (!item) return showToast('Please select a grain type', 'error');
            if (!qty || qty < 1 || qty > 100) return showToast('Quantity must be 1–100 kg', 'error');
            if (!date) return showToast('Please select a date', 'error');
            if (!slot) return showToast('Please select a time slot', 'error');
            if (!name) return showToast('Please enter your name', 'error');
            if (!isValidPhone(phone)) return showToast('Enter a valid 10-digit phone number', 'error');

            const rateObj = grainRates.find(r => r.item_name === item);
            const grindRate = parseFloat(rateObj.grinding_rate);
            let wPrice = 0;
            let total = grindRate * qty;
            if (serviceMode === 'shop' && item.toLowerCase() === 'wheat') {
                wPrice = wheatPrice;
                total = (wheatPrice * qty) + (grindRate * qty);
            }

            currentBookingData = {
                name, phone, item_name: item, category: 'grain',
                service_mode: item.toLowerCase() === 'wheat' ? serviceMode : 'own',
                quantity: qty, grinding_rate: grindRate,
                wheat_price: wPrice, total_price: total,
                date, time_slot: slot
            };

            previousScreen = 'screen-grain';
            buildSummary(currentBookingData);
            showScreen('screen-summary');
        });

        // Masala submit
        $('#masala-form').addEventListener('submit', function (e) {
            e.preventDefault();
            const masalaType = document.querySelector('input[name="masala-type"]:checked')?.value;
            const masalaItem = $('#masala-item').value.trim();
            const qty = parseInt($('#masala-qty').value);
            const date = $('#masala-date').value;
            const slot = $('#masala-slot').value;
            const name = $('#masala-name').value.trim();
            const phone = $('#masala-phone').value.trim();

            if (!masalaItem) return showToast('Tell us what you\'re grinding · क्या पिसवाना है?', 'error');
            if (!qty || qty < 1 || qty > 100) return showToast('Quantity must be 1–100 kg', 'error');
            if (!date) return showToast('Please select a date', 'error');
            if (!slot) return showToast('Please select a time slot', 'error');
            if (!name) return showToast('Please enter your name', 'error');
            if (!isValidPhone(phone)) return showToast('Enter a valid 10-digit phone number', 'error');

            const rateObj = masalaRates.find(r => r.item_name === masalaType);
            const grindRate = parseFloat(rateObj.grinding_rate);
            const total = grindRate * qty;

            currentBookingData = {
                name, phone,
                item_name: masalaType,
                masala_item: masalaItem,
                category: 'masala',
                service_mode: 'own', quantity: qty,
                grinding_rate: grindRate, wheat_price: 0,
                total_price: total, date, time_slot: slot
            };

            previousScreen = 'screen-masala';
            buildSummary(currentBookingData);
            showScreen('screen-summary');
        });

        // Summary back
        $('#summary-back-btn').addEventListener('click', () => showScreen(previousScreen));

        // Confirm booking → create booking via server API (Pay at Pickup)
        $('#btn-confirm-booking').addEventListener('click', async function () {
            if (!currentBookingData || isSubmitting) return;
            isSubmitting = true;
            this.disabled = true;

            currentBookingData.payment_status = 'Pay at Pickup';
            currentBookingData.payment_method = 'Cash';

            try {
                const result = await createBooking(currentBookingData);

                if (result.success) {
                    const bookingId = result.booking_display_id || formatBookingId(result.booking_id);
                    $('#success-booking-id').textContent = bookingId;
                    saveLastBooking(currentBookingData);
                    lastConfirmedBooking = { ...currentBookingData, bookingId };

                    // Populate owner WhatsApp notification link
                    notifyOwnerWhatsApp(currentBookingData, bookingId);

                    showScreen('screen-success');
                    showToast('Booking confirmed! 🎉', 'success');
                    resetForms();
                } else {
                    showToast(result.error || 'Booking failed', 'error');
                }
            } catch (err) {
                showToast('Error: ' + err.message, 'error');
            }

            this.disabled = false;
            isSubmitting = false;
        });

        // New booking
        $('#btn-new-booking').addEventListener('click', () => {
            showScreen('screen-home');
            loadLastBooking();
            loadSlotOverview();
        });

        // My bookings search
        $('#btn-search-bookings').addEventListener('click', searchBookings);
        $('#search-phone').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') searchBookings();
        });
    }

    // ====== Search Bookings (Server) ======
    async function searchBookings() {
        const phone = $('#search-phone').value.trim().replace(/[\s\-\+]/g, '');
        if (!isValidPhone(phone)) {
            showToast('Enter a valid 10-digit phone number', 'error');
            return;
        }

        const list = $('#bookings-list');
        list.innerHTML = '<p style="text-align:center;padding:20px;color:#8E8477;">Loading...</p>';

        try {
            const data = await apiFetch(`/api/bookings?phone=${phone}`);
            const matches = data.bookings || [];

            if (matches.length === 0) {
                list.innerHTML = `
                    <div class="empty-state">
                        <span class="empty-state-icon">📭</span>
                        <p class="empty-state-text">No bookings found for this number</p>
                    </div>`;
                return;
            }

            // Escape HTML to prevent XSS from stored data
            function esc(str) { const d = document.createElement('div'); d.textContent = str; return d.innerHTML; }

            list.innerHTML = matches.map(b => `
                <div class="booking-item">
                    <div class="booking-item-header">
                        <span class="booking-item-title">${esc(b.item_name)}${HINDI_NAMES[b.item_name] ? ' · ' + HINDI_NAMES[b.item_name] : ''}</span>
                        <span class="booking-status ${esc(b.status).toLowerCase()}">${esc(b.status)}</span>
                    </div>
                    <div class="booking-item-details">
                        <span>📅 ${formatDate(b.date)}</span>
                        <span>⏰ ${esc(b.time_slot)}</span>
                        <span>⚖️ ${b.quantity} kg</span>
                        <span class="booking-detail-value">₹${parseFloat(b.total_price).toFixed(0)}</span>
                    </div>
                </div>
            `).join('');
        } catch (err) {
            list.innerHTML = `
                <div class="empty-state">
                    <span class="empty-state-icon">⚠️</span>
                    <p class="empty-state-text">${err.message}</p>
                </div>`;
        }
    }

    // ====== Reset Forms ======
    function resetForms() {
        $('#grain-form').reset();
        $('#masala-form').reset();
        $('#grain-service-mode-group').style.display = 'none';
        $('#grain-price-preview').textContent = '₹0';
        $('#masala-price-preview').textContent = '₹0';
        $('#grain-slot-capacity').classList.remove('visible');
        $('#masala-slot-capacity').classList.remove('visible');
        // Clear slot chip selections
        document.querySelectorAll('.slot-chip').forEach(c => c.classList.remove('selected'));
        $('#grain-slot').value = '';
        $('#masala-slot').value = '';
        currentBookingData = null;
        setMinDates();
        // Re-fill logged-in user's name & phone
        autoFillUserDetails();
    }

    // ====== PWA ======
    function registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js').catch(() => { });
        }
    }

    // ====== Init ======
    function init() {
        setMinDates();
        loadRates(); // async — fetches from server
        loadWheatPrice();


        // Login events
        $('#btn-login').addEventListener('click', handleLogin);
        $('#login-phone').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') handleLogin();
        });
        $('#btn-logout-user').addEventListener('click', handleLogout);

        // OTP digit auto-focus & navigation
        document.querySelectorAll('.otp-digit').forEach((input, idx, all) => {
            input.addEventListener('input', function () {
                this.value = this.value.replace(/[^0-9]/g, '');
                if (this.value && idx < 5) {
                    all[idx + 1].focus();
                }
                // Auto-verify when all 6 filled
                if (idx === 5 && this.value) {
                    verifyOTP();
                }
            });
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Backspace' && !this.value && idx > 0) {
                    all[idx - 1].focus();
                    all[idx - 1].value = '';
                }
            });
            // Paste support
            input.addEventListener('paste', function (e) {
                e.preventDefault();
                const paste = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g, '');
                for (let i = 0; i < 6 && i < paste.length; i++) {
                    all[i].value = paste[i];
                }
                if (paste.length >= 6) verifyOTP();
            });
        });

        // Verify OTP button
        $('#btn-verify-otp').addEventListener('click', verifyOTP);

        // Back to Step 1
        $('#btn-otp-back').addEventListener('click', function () {
            $('#login-step2').style.display = 'none';
            $('#login-step1').style.display = 'block';
            generatedOTP = '';
            document.querySelectorAll('.otp-digit').forEach(d => { d.value = ''; d.classList.remove('correct', 'wrong'); });
        });

        // Language toggle — wire both buttons
        document.querySelectorAll('.lang-toggle').forEach(btn => {
            btn.addEventListener('click', toggleLanguage);
        });

        bindEvents();
        loadLastBooking();
        loadSlotOverview();
        registerServiceWorker();

        // Restore language preference
        restoreLanguage();

        // Check if user is already logged in
        checkUserLogin();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
