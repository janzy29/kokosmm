# PROJECT SUNTIK v1.8.0

Website layanan sosmed (Instagram, TikTok, Telegram, YouTube, Facebook, dll.) dengan katalog **hanya No Drop / Permanen**, Owner Panel, order & deposit, referral, tiket bantuan, dan bot Telegram.

## Menjalankan
1. `cp .env.example .env` lalu isi `DATABASE_URL`, `JWT_SECRET` (>=32 karakter), `OWNER_EMAIL`, `OWNER_PASSWORD`.
2. `npm install && npx prisma db push && npm run prisma:generate`
3. `npm run seed` (buat akun owner + kategori awal)
4. `npm run dev` -> http://localhost:3000  (bot Telegram ikut jalan otomatis dan diatur dari Owner Panel > Bot Telegram)
5. Tes filter No Drop: `npm test`

> Skema berubah dari v1.0.0 (Deposit.status jadi enum, tabel baru). Pada database v1 yang masih kosong cukup migrate ulang.

## Alur utama
- **Provider** (Owner Panel > Provider): isi URL API panel SMM v2 + key + markup%. Tombol **Sync & Filter** mengimpor layanan; hanya yang lolos filter No Drop masuk katalog, sisanya ditolak (contoh ditampilkan). Layanan yang sebelumnya lolos tapi kini tidak, otomatis dinonaktifkan.
- **Filter No Drop** (`backend/lib/nodrop.js`): wajib ada "No Drop/Non Drop/Permanent/Lifetime" dan tidak ada kata drop lain ("low drop", "may drop", "not guaranteed", dst).
- **Aturan keras**: layanan tidak bisa aktif / dipesan bila `noDropVerified=false` (dicek di katalog, pembuatan order, worker, dan toggle admin). Override manual hanya OWNER dengan catatan bukti.
- **Order**: saldo dipotong atomik (idempotent) -> worker mengirim ke provider tiap 20 dtk -> sinkron status -> refund otomatis penuh/sebagian (tepat sekali). Timeout jaringan tidak dikirim ulang otomatis (cegah order ganda), admin diberi tahu.
- **Deposit manual**: user buat -> admin Setujui di panel/bot (`/approve ID`).
- **Deposit otomatis**: dikonfigurasi dari Owner Panel → Atur Payment menggunakan Pakasir API v2. Webhook Pakasir diverifikasi dengan `X-Secret` dan pengecekan status transaksi ke API Pakasir sebelum saldo dikreditkan.
- **Referral**: bonus `REFERRAL_PERCENT`% dari deposit pertama teman.
- **Bot Telegram**: /link, /saldo, /pesanan, /layanan; admin: /ringkasan, /deposit, /approve.

## Catatan
- API key provider disimpan di database server (tidak pernah dikirim ke browser). Untuk produksi pertimbangkan enkripsi kolom.
- "No Drop" adalah klaim provider; sistem ini memfilter berdasarkan teks/metadata, tidak bisa membuktikan secara teknis. Jangan menjanjikan lebih dari garansi provider.
- Periksa ketentuan platform sosmed & hukum setempat sebelum berjualan.

## Tampilan (v1.8.0 — tema Biru Putih)
Palet biru royal + putih, sidebar biru dengan menu aktif pil putih, hero dengan pola titik, banner CTA, mode gelap navy. Font: Bricolage Grotesque (judul) + Plus Jakarta Sans (isi). Semua warna ada di variabel `:root` di `styles.css` (lapisan "v1.8" di bagian bawah).

## Tampilan lama (v1.3.0)
Tema terang + sidebar indigo. Menu: Dasbor, Buat Pesanan (tab Umum/Favorit/Cari ID, panel info layanan dengan statistik pesanan), Riwayat Pemesanan, Deposit, Riwayat Deposit, Tiket, Layanan, Pengaturan, Mutasi Saldo, Owner Panel (staf). Tombol WhatsApp mengambang muncul bila CONTACT_WHATSAPP diisi.

## API untuk bot / reseller (v1.6.0)
Endpoint: `POST /api/v2` (form atau JSON), parameter `key` + `action`. Key dibuat di menu **Dokumentasi API** (hanya disimpan sebagai hash SHA-256, tampil sekali). Limit 60 permintaan/menit/key.
Aksi: `services`, `categories`, `add`, `status` (satu/banyak), `history`, `balance`, `profile`, `deposit`, `deposit_status`, `ticket_create`, `ticket_list`.
Webhook status order (selesai/partial/batal) dikirim ke URL milik user dengan header `X-Signature` = HMAC-SHA256(body, secret). Hanya https, host privat diblokir.
Semua order lewat satu jalur (`backend/lib/orders.js`) sehingga aturan No Drop, saldo atomik, dan idempotency sama untuk website, bot, dan API. Migrasi database diperlukan (kolom `code` pada Service/Order, kolom API key/webhook pada User).
Tes: `node --test tests/apiv2.test.js tests/wallet.test.js tests/sync.test.js tests/nodrop.test.js`


## Owner Panel v1.9 — Payment, Backup, Pricing

Owner-only tabs now include **Atur Payment**, **Feature Manager**, and **Backup**.
Pakasir is integrated through API v2:
- Create transaction: `POST /api/v2/create-transaction/{slug}/{order_id}`
- Payment verification: `GET /api/v2/transaction-status/{slug}/{txn_id}`
- Webhook: `POST /api/deposits/pakasir-webhook`, authenticated with Pakasir `X-Secret` and verified against the transaction-status API before wallet credit.
- Set the webhook URL in the Pakasir project to `https://YOUR-DOMAIN/api/deposits/pakasir-webhook`.

Configure the Pakasir project slug, API key, webhook secret, QRIS-only option, manual deposit instructions, and deposit limits from Owner Panel → Atur Payment. Secrets are encrypted at rest using a key derived from `JWT_SECRET`; do not change `JWT_SECRET` after configuring secrets unless you migrate/re-enter them.

Backup is an owner-only JSON database snapshot. It includes sensitive account and provider records; store it securely. This version provides export/download, not one-click restore. Test restore only on a separate database using a reviewed migration/import procedure.

Feature Manager stores owner-managed feature entries and their enabled state as configuration metadata. It does not generate or install new executable code. New application behavior still requires a reviewed code change.

Apply the additive schema changes with `npx prisma db push`, then run `npx prisma generate`. For production, take a database snapshot before applying schema changes.

## Owner Panel v1.9.1 — Bot Telegram
Tab **Bot Telegram** (khusus Owner) mengatur bot tanpa edit `.env`: aktif/nonaktif, token (dienkripsi seperti secret payment), ID admin, teks sambutan `/start`, notifikasi ke admin, tes koneksi, status online, dan broadcast ke member yang sudah menautkan Telegram.
- Bot **tertanam di server web** (satu proses dengan website, `npm run dev`/`npm start`), jadi tidak perlu menjalankan apa pun terpisah. Simpan dari panel langsung diterapkan; ada tombol **Mulai ulang bot**. Status "Online" tampil bila heartbeat bot masuk dalam 60 detik terakhir.
- Mode terpisah masih ada: set `ENABLE_BOT=false` di server web lalu jalankan `npm run bot`. Jangan jalankan keduanya dengan token yang sama (Telegram akan menolak polling ganda).
- Bila pengaturan belum pernah disimpan dari panel, bot memakai `TELEGRAM_BOT_TOKEN` / `TELEGRAM_ADMIN_IDS` dari `.env` (kompatibel dengan instalasi lama). Tidak ada perubahan skema database.
- Endpoint baru (owner): `GET/PUT /api/admin/telegram-settings`, `POST /api/admin/telegram/test`, `POST /api/admin/telegram/restart`, `POST /api/admin/telegram/broadcast`.

## Bot Telegram v1.9.3 — menu tombol (desain NUMERO)
Bot kini memakai menu tombol inline seperti desain NUMERO: **Order Layanan No Drop** (kategori › layanan › link › jumlah › konfirmasi), **Cek Status**, **Riwayat Order**, **Deposit Saldo** (nominal cepat/nominal lain, manual atau otomatis Pakasir), **Profil**, **Panduan**, dan **Owner Menu** (Statistik, Member, Deposit Pending dengan tombol Setujui/Tolak, Transaksi, Layanan, Broadcast, Status Bot).
- Kode: `backend/jobs/telegram-ui.js`. Order/deposit memakai jalur yang sama dengan website (`createOrder`, `createDeposit`, `approveDeposit`), jadi aturan No Drop, saldo atomik, dan idempotency tetap berlaku.
- Akun harus ditautkan dulu (`/link KODE`). Owner Menu tampil untuk ID Telegram di daftar admin (Owner Panel › Bot Telegram) atau akun tertaut ber-role OWNER/ADMIN; Broadcast hanya untuk Owner.
- Perintah lama tetap ada: /link /saldo /pesanan /layanan /status /ringkasan /deposit /approve. Tambahan: /menu.
- Tampilan memakai HTML standar Telegram (tebal, kode, tombol inline). Fitur "rich table" khusus pada bot NUMERO tidak dipakai karena bukan bagian Bot API standar.
