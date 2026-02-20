/**
 * MillMate Admin – Server-Backed Dashboard
 * All data fetched from server API at /api/admin/*
 */
(function () {
    'use strict';

    const ADMIN_PASSWORD = 'mill2024';
    let adminPassword = ''; // stored in memory after login

    // ====== DOM Helpers ======
    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => document.querySelectorAll(sel);

    // ====== Server API Helper ======
    const API_BASE_URL = 'https://millmate.up.railway.app';
    async function apiFetch(endpoint, options = {}) {
        if (!options.headers) options.headers = {};
        options.headers['X-Admin-Password'] = adminPassword;
        try {
            const res = await fetch(API_BASE_URL + endpoint, options);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Server error');
            return data;
        } catch (err) {
            if (err.message === 'Failed to fetch') {
                throw new Error('Server offline');
            }
            throw err;
        }
    }

    // ====== Toast ======
    function toast(msg, type = '') {
        const t = $('#admin-toast');
        t.textContent = msg;
        t.className = 'admin-toast ' + type;
        setTimeout(() => t.classList.add('show'), 10);
        setTimeout(() => t.classList.remove('show'), 3000);
    }

    // ====== Login ======
    function setupLogin() {
        $('#btn-login').addEventListener('click', attemptLogin);
        $('#admin-password').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') attemptLogin();
        });
    }

    function attemptLogin() {
        const pw = $('#admin-password').value;
        if (pw === ADMIN_PASSWORD) {
            adminPassword = pw;
            $('#login-gate').style.display = 'none';
            $('#admin-panel').style.display = 'block';
            sessionStorage.setItem('mm_admin', '1');
            sessionStorage.setItem('mm_admin_pw', pw);
            refreshAll();
        } else {
            $('#login-error').style.display = 'block';
            $('#admin-password').value = '';
            $('#admin-password').focus();
        }
    }

    function checkSession() {
        if (sessionStorage.getItem('mm_admin') === '1') {
            adminPassword = sessionStorage.getItem('mm_admin_pw') || ADMIN_PASSWORD;
            $('#login-gate').style.display = 'none';
            $('#admin-panel').style.display = 'block';
            refreshAll();
        }
    }

    function refreshAll() {
        loadDashboard();
        loadBookings();
        loadRates();
        loadCustomers();
    }

    // ====== Section Navigation ======
    function setupNav() {
        $$('.admin-nav-btn[data-section]').forEach(btn => {
            btn.addEventListener('click', () => {
                $$('.admin-nav-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                $$('.admin-section').forEach(s => s.classList.remove('active'));
                $(`#section-${btn.dataset.section}`).classList.add('active');
            });
        });

        $('#btn-logout').addEventListener('click', () => {
            sessionStorage.removeItem('mm_admin');
            sessionStorage.removeItem('mm_admin_pw');
            adminPassword = '';
            location.reload();
        });
    }

    // ====== Helper: Format Date ======
    function formatDate(dateStr) {
        if (!dateStr) return '—';
        const d = new Date(dateStr + 'T00:00:00');
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function formatBookingId(id) {
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const yy = String(now.getFullYear()).slice(-2);
        return `MM-${dd}${mm}${yy}-${String(id).padStart(3, '0')}`;
    }

    // ====== Dashboard Stats (Server) ======
    async function loadDashboard() {
        try {
            const data = await apiFetch('/api/admin/dashboard');
            $('#stat-total-kg').textContent = data.total_kg || 0;
            $('#stat-revenue').textContent = `₹${(data.revenue || 0).toFixed(0)}`;
            $('#stat-pending').textContent = data.pending || 0;
            $('#stat-completed').textContent = data.done || 0;

            // These stats may not be returned by basic dashboard endpoint
            if ($('#stat-wheat-sold')) $('#stat-wheat-sold').textContent = data.wheat_sold || 0;
            if ($('#stat-grinding-only')) $('#stat-grinding-only').textContent = data.grinding_only || 0;
            if ($('#stat-all-bookings')) $('#stat-all-bookings').textContent = data.total_orders || 0;
            if ($('#stat-all-revenue')) $('#stat-all-revenue').textContent = `₹${(data.revenue || 0).toFixed(0)}`;
            if ($('#stat-all-kg')) $('#stat-all-kg').textContent = data.total_kg || 0;
        } catch (e) {
            toast('Failed to load dashboard: ' + e.message, 'error');
        }
    }

    // ====== Bookings (Server) ======
    async function loadBookings(date) {
        if (!date) date = new Date().toISOString().split('T')[0];
        $('#bookings-date-filter').value = date;

        const tbody = $('#bookings-tbody');
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center;padding:30px;color:#55556a;">Loading...</td></tr>`;

        try {
            const data = await apiFetch(`/api/admin/bookings?date=${date}`);
            const filtered = data.bookings || [];

            if (filtered.length === 0) {
                tbody.innerHTML = `<tr><td colspan="11" style="text-align:center;padding:30px;color:#55556a;">No bookings for this date</td></tr>`;
                return;
            }

            // Sort by time slot
            filtered.sort((a, b) => (a.time_slot || '').localeCompare(b.time_slot || ''));

            tbody.innerHTML = filtered.map(b => {
                const statusVal = b.status === 'Completed' || b.status === 'Done' ? 'Done' : b.status;
                const badgeClass = statusVal === 'Pending' ? 'badge-pending' :
                    statusVal === 'Done' ? 'badge-completed' : 'badge-cancelled';
                const payBadge = b.payment_status === 'Paid'
                    ? '<span class="pay-badge paid">✅ Paid</span>'
                    : '<span class="pay-badge unpaid">⏳ ' + (b.payment_status || 'Unpaid') + '</span>';
                return `
                    <tr data-id="${b.id}">
                        <td>#${formatBookingId(b.id)}</td>
                        <td>${esc(b.name)}</td>
                        <td><a href="tel:${b.phone}">${b.phone}</a></td>
                        <td>${esc(b.item_name)}${b.masala_item ? ' (' + esc(b.masala_item) + ')' : ''}</td>
                        <td>${b.service_mode === 'shop' ? '🏪 Shop' : '🏠 Own'}</td>
                        <td>${b.quantity} kg</td>
                        <td>₹${parseFloat(b.total_price).toFixed(0)}</td>
                        <td>${payBadge}</td>
                        <td>${b.time_slot}</td>
                        <td>
                            <select class="status-select ${badgeClass}" data-booking-id="${b.id}">
                                <option value="Pending" ${statusVal === 'Pending' ? 'selected' : ''}>Pending</option>
                                <option value="Done" ${statusVal === 'Done' ? 'selected' : ''}>Completed</option>
                                <option value="Cancelled" ${statusVal === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
                            </select>
                        </td>
                        <td>
                            <button class="action-btn delete" data-delete-id="${b.id}" title="Cancel">🗑</button>
                        </td>
                    </tr>
                `;
            }).join('');

            // Bind status change — server API
            tbody.querySelectorAll('.status-select').forEach(sel => {
                sel.addEventListener('change', async function () {
                    try {
                        await apiFetch('/api/admin/bookings/status', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: parseInt(this.dataset.bookingId), status: this.value })
                        });
                        toast('Status updated ✓', 'success');
                        loadDashboard();
                        loadBookings($('#bookings-date-filter').value);
                    } catch (e) {
                        toast('Failed: ' + e.message, 'error');
                    }
                });
            });

            // Bind delete (cancel)
            tbody.querySelectorAll('[data-delete-id]').forEach(btn => {
                btn.addEventListener('click', async function () {
                    if (!confirm('Cancel this booking?')) return;
                    try {
                        await apiFetch('/api/admin/bookings/status', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: parseInt(this.dataset.deleteId), status: 'Cancelled' })
                        });
                        toast('Booking cancelled', 'success');
                        loadBookings($('#bookings-date-filter').value);
                        loadDashboard();
                    } catch (e) {
                        toast('Failed: ' + e.message, 'error');
                    }
                });
            });
        } catch (e) {
            tbody.innerHTML = `<tr><td colspan="11" style="text-align:center;padding:30px;color:#cc0000;">${e.message}</td></tr>`;
        }
    }

    // ====== Customers (Server) ======
    async function loadCustomers() {
        const tbody = $('#customers-tbody');
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:30px;color:#55556a;">Loading...</td></tr>`;

        try {
            const data = await apiFetch('/api/admin/customers');
            const customers = data.customers || [];

            if (customers.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:30px;color:#55556a;">No customers yet</td></tr>`;
                return;
            }

            tbody.innerHTML = customers.map(c => `
                <tr>
                    <td>${esc(c.name)}</td>
                    <td><a href="tel:${c.phone}">${c.phone}</a></td>
                    <td>${c.total_orders}</td>
                    <td>₹${(c.total_spent || 0).toFixed(0)}</td>
                    <td>${c.total_kg} kg</td>
                </tr>
            `).join('');
        } catch (e) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:30px;color:#cc0000;">${e.message}</td></tr>`;
        }
    }

    // ====== Rates (Server) ======
    async function loadRates() {
        try {
            const data = await apiFetch('/api/rates');
            const wheatPrice = data.wheat_price || 0;
            $('#wheat-price-input').value = wheatPrice;

            const grainRates = data.grain_rates || [];
            const masalaRates = data.masala_rates || [];
            const allRates = [...grainRates, ...masalaRates];

            const container = $('#rate-cards-container');
            container.innerHTML = allRates.map(r => `
                <div class="rate-card">
                    <div class="rate-card-title">${esc(r.item_name)}</div>
                    <div class="rate-card-category">${r.category}</div>
                    <div class="rate-input-group">
                        <input type="number" class="rate-input" id="rate-input-${r.id}" value="${r.grinding_rate}" step="0.5" min="0">
                        <button class="rate-save-btn" data-rate-id="${r.id}" data-category="${r.category}">Save</button>
                    </div>
                </div>
            `).join('');

            // Bind rate save — server API
            container.querySelectorAll('[data-rate-id]').forEach(btn => {
                btn.addEventListener('click', async function () {
                    const id = parseInt(this.dataset.rateId);
                    const category = this.dataset.category;
                    const rate = parseFloat($(`#rate-input-${id}`).value);
                    if (rate <= 0) return toast('Rate must be > 0', 'error');

                    try {
                        // Fetch current rates, update the one, POST back
                        const current = await apiFetch('/api/rates');
                        const key = category === 'grain' ? 'grain_rates' : 'masala_rates';
                        const rates = current[key] || [];
                        const idx = rates.findIndex(r => r.id === id);
                        if (idx !== -1) {
                            rates[idx].grinding_rate = rate;
                            await apiFetch('/api/admin/rates', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ [key]: rates })
                            });
                            toast('Rate updated ✓', 'success');
                        } else {
                            toast('Rate not found', 'error');
                        }
                    } catch (e) {
                        toast('Failed: ' + e.message, 'error');
                    }
                });
            });
        } catch (e) {
            toast('Failed to load rates: ' + e.message, 'error');
        }
    }

    // ====== HTML Escape ======
    function esc(str) {
        const d = document.createElement('div');
        d.textContent = str;
        return d.innerHTML;
    }

    // ====== Event Bindings ======
    function setupEvents() {
        // Date filter for bookings
        $('#bookings-date-filter').addEventListener('change', function () {
            loadBookings(this.value);
        });

        // Save wheat price — server API
        $('#btn-save-wheat-price').addEventListener('click', async () => {
            const price = parseFloat($('#wheat-price-input').value);
            if (price <= 0) return toast('Price must be > 0', 'error');
            try {
                await apiFetch('/api/admin/rates', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ wheat_price: price })
                });
                toast('Wheat price updated ✓', 'success');
            } catch (e) {
                toast('Failed: ' + e.message, 'error');
            }
        });

        // Print today's bookings
        const printBtn = $('#btn-print-bookings');
        if (printBtn) {
            printBtn.addEventListener('click', () => {
                $$('.admin-nav-btn').forEach(b => b.classList.remove('active'));
                $$('.admin-section').forEach(s => s.classList.remove('active'));
                const bookingsBtn = document.querySelector('[data-section="bookings"]');
                if (bookingsBtn) bookingsBtn.classList.add('active');
                $('#section-bookings').classList.add('active');

                const today = new Date().toLocaleDateString('en-IN', {
                    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
                });
                $('#section-bookings').setAttribute('data-print-date', today);

                setTimeout(() => window.print(), 200);
            });
        }

        // Refresh button
        const refreshBtn = $('#btn-refresh');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                refreshAll();
                toast('Refreshed ✓', 'success');
            });
        }
    }

    // ====== Init ======
    function init() {
        setupLogin();
        setupNav();
        setupEvents();
        checkSession();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
