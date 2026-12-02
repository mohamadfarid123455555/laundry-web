CREATE DATABASE IF NOT EXISTS laundry_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE laundry_db;

CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  normalized_name VARCHAR(120) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS income_transactions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  transaction_date DATE NOT NULL,
  quantity DECIMAL(10,2) NOT NULL,
  unit ENUM('kg','pakaian') NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  payment_status ENUM('Lunas','Belum Bayar') NOT NULL DEFAULT 'Belum Bayar',
  payment_method ENUM('Tunai','Transfer/QRIS') NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  INDEX idx_income_date (transaction_date),
  INDEX idx_income_status (payment_status),
  INDEX idx_income_customer (customer_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS expense_transactions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  transaction_date DATE NOT NULL,
  category VARCHAR(80) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  notes VARCHAR(120) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  INDEX idx_expense_date (transaction_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS deleted_customers (
  normalized_name VARCHAR(120) NOT NULL PRIMARY KEY,
  deleted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Status pembayaran dan riwayat tersimpan pada transaksi pemasukan, sehingga pelunasan
-- memperbarui piutang dan saldo kas pada catatan yang sama.
SELECT 'laundry_db schema ready' AS status;
