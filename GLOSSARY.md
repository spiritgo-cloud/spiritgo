# SpiritGo Admin

Domain koperasi dan pengelolaan katalog, pesanan anggota, serta pengaturan toko pada aplikasi web admin SpiritGo.

## Language

**Antrean Live**:
Daftar pesanan pada bulan kalender WITA berjalan ditambah pesanan berstatus aktif (`PENDING` atau `SIAP_DIAMBIL`) dari bulan sebelumnya yang belum berstatus final.
_Avoid_: Daftar Semua Pesanan, Tab Semua

**Arsip Bulanan**:
Kumpulan transaksi pesanan berstatus final (`SELESAI`, `DIBATALKAN`, `KADALUARSA`) dari bulan-bulan sebelum bulan WITA berjalan, dikelompokkan berdasarkan bulan dibuatnya pesanan dalam waktu WITA.
_Avoid_: Riwayat Lama, Backup Pesanan

**Limpahan Bulan Lalu**:
Pesanan yang dibuat pada bulan kalender WITA sebelumnya tetapi masih berstatus aktif (`PENDING` atau `SIAP_DIAMBIL`) sehingga tetap bertahan di Antrean Live hingga berstatus final.

**Stok 0**:
Status ketersediaan produk dengan jumlah stok `<= 0` yang berdiri sebagai filter stok tersendiri dan dapat dikombinasikan dengan filter kategori.
_Avoid_: Kategori Habis

**Pengaturan Toko**:
Konfigurasi operasional harian koperasi (identitas toko, nomor WhatsApp admin kasir, jam operasional, batas waktu pengambilan, status layanan pre-order, dan volume notifikasi kasir).

**Pengaturan Database**:
Area informasi mode penyimpanan aktif, ringkasan data tersimpan, dan pemeliharaan atau reset data transaksi serta katalog.

**Nomor Anggota Koperasi**:
Identitas unik anggota koperasi (disingkat **No. Anggota** pada tabel atau badge sempit) yang digunakan bersama Password untuk masuk ke aplikasi SpiritGo.
_Avoid_: NIK, Nomor Induk Karyawan, NIK Karyawan
