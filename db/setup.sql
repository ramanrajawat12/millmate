-- MillMate Database Setup
-- Run this script in phpMyAdmin or MySQL CLI

CREATE DATABASE IF NOT EXISTS millmate_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE millmate_db;

-- ===========================
-- Table 1: rate_master
-- ===========================
CREATE TABLE IF NOT EXISTS rate_master (
    id INT PRIMARY KEY AUTO_INCREMENT,
    item_name VARCHAR(100) NOT NULL,
    category ENUM('grain','masala') NOT NULL,
    grinding_rate DECIMAL(6,2) NOT NULL
) ENGINE=InnoDB;

-- Seed initial rates
INSERT INTO rate_master (item_name, category, grinding_rate) VALUES
('Wheat',       'grain',  3.00),
('Maize',       'grain',  10.00),
('Bajra',       'grain',  5.00),
('Jowar',       'grain',  5.00),
('Other Grain', 'grain',  10.00),
('Wet Masala',  'masala', 20.00),
('Dry Masala',  'masala', 30.00);

-- ===========================
-- Table 2: shop_settings
-- ===========================
CREATE TABLE IF NOT EXISTS shop_settings (
    id INT PRIMARY KEY,
    wheat_price_per_kg DECIMAL(6,2) NOT NULL
) ENGINE=InnoDB;

-- Default wheat price
INSERT INTO shop_settings (id, wheat_price_per_kg) VALUES (1, 30.00);

-- ===========================
-- Table 3: bookings
-- ===========================
CREATE TABLE IF NOT EXISTS bookings (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(15) NOT NULL,
    item_name VARCHAR(100) NOT NULL,
    category ENUM('grain','masala') NOT NULL,
    service_mode ENUM('own','shop') NOT NULL DEFAULT 'own',
    quantity INT NOT NULL,
    grinding_rate DECIMAL(6,2) NOT NULL,
    wheat_price DECIMAL(6,2) DEFAULT 0.00,
    total_price DECIMAL(10,2) NOT NULL,
    date DATE NOT NULL,
    time_slot VARCHAR(50) NOT NULL,
    status ENUM('Pending','Completed','Cancelled') NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Index for slot capacity queries
CREATE INDEX idx_bookings_slot ON bookings (date, time_slot, status);

-- Index for phone lookups
CREATE INDEX idx_bookings_phone ON bookings (phone);
