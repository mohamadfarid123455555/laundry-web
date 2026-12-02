# Database Laragon — Rapi Laundry

## Persiapan sekali saja
1. Nyalakan Apache dan MySQL dari Laragon.
2. Buka Terminal/PowerShell dan jalankan (sesuaikan lokasi executable bila versi Laragon berbeda):
   ```powershell
   & 'C:\laragon\bin\mysql\mysql-8.0.30-winx64\bin\mysql.exe' -h 127.0.0.1 -P 3306 -u root < 'D:\laundry-web\database.sql'
   ```
   Cara alternatif: buka HeidiSQL/phpMyAdmin Laragon, pilih menu import, lalu jalankan `D:\laundry-web\database.sql`.
3. Pastikan PHP Laragon memiliki ekstensi `pdo_mysql` aktif. Kredensial baku di `D:\laundry-web\db.php`: host `127.0.0.1`, port `3306`, database `laundry_db`, user `root`, password kosong. Ubah melalui environment `LAUNDRY_DB_HOST`, `LAUNDRY_DB_PORT`, `LAUNDRY_DB_NAME`, `LAUNDRY_DB_USER`, `LAUNDRY_DB_PASSWORD` bila diperlukan.
4. Simpan proyek di document root Laragon (mis. `C:\laragon\www\laundry-web`) atau tambahkan folder `D:\laundry-web` sebagai document root/virtual host Laragon. Akses melalui URL HTTP Laragon, bukan membuka `index.html` sebagai `file://`.
5. Buka aplikasi. Pada tab Network browser, `GET api.php` seharusnya menghasilkan JSON berisi `transactions` dan `customers`. Aplikasi otomatis mengambil data DB ketika dibuka dan mengirim transaksi/pelunasan/penghapusan ke database.

## Tabel
- `customers`: direktori nama pelanggan; nama normalisasi unik.
- `income_transactions`: transaksi order setrika, kuantitas, harga, status `Lunas`/`Belum Bayar`, metode `Tunai`/`Transfer/QRIS`, dan waktu pembayaran.
- `expense_transactions`: tanggal, kategori, nominal, dan catatan pengeluaran.
- `deleted_customers`: penanda penghapusan direktori; tidak menghapus transaksi historis pelanggan.

Periksa data menggunakan HeidiSQL/phpMyAdmin atau:
```sql
USE laundry_db;
SELECT * FROM customers;
SELECT i.*, c.name FROM income_transactions i JOIN customers c ON c.id=i.customer_id ORDER BY i.created_at DESC;
SELECT * FROM expense_transactions ORDER BY created_at DESC;
SELECT payment_status, SUM(amount) AS total FROM income_transactions GROUP BY payment_status;
```

API memerlukan PHP PDO MySQL (`pdo_mysql`) dan MySQL Laragon. Jika halaman menampilkan catatan “Database belum tersambung”, pastikan aplikasi dibuka lewat Apache Laragon, SQL sudah diimpor, dan ekstensi driver aktif. Data lokal lama di browser tidak otomatis diimpor ke DB; ekspor/pindahkan secara manual sebelum memakai backend bila data lama perlu dipertahankan.
