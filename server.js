require('dotenv').config();
require('dotenv').config({ path: '.env.local' });
const { put } = require('@vercel/blob');
const express = require('express'), session = require('express-session'), helmet = require('helmet'),
  rateLimit = require('express-rate-limit'), bcrypt = require('bcryptjs'), crypto = require('crypto'),
  fs = require('fs'), path = require('path'), db = require('./db'), vto = require('./vto'), bayar = require('./pembayaran'), fbAuth = require('./firebase-auth'), promo = require('./promo');
const MySQLStore = require('express-mysql-session')(session);
const mysql = require('mysql2/promise');
const sessionConnection = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'karua_barbershop',

  ssl: process.env.DB_HOST &&
       !['127.0.0.1', 'localhost'].includes(process.env.DB_HOST)
    ? { minVersion: 'TLSv1.2' }
    : undefined,

  waitForConnections: true,
  connectionLimit: 1,
  connectTimeout: 20000
});

const sessionStore = new MySQLStore({
  clearExpired: false,
  expiration: 864e5,

  schema: {
    tableName: 'karua_sessions',
    columnNames: {
      session_id: 'session_id',
      expires: 'expires',
      data: 'data'
    }
  }
}, sessionConnection);

const sessionReady = sessionStore.onReady();

sessionReady
  .then(() => console.log('MySQL session store siap.'))
  .catch(err => console.error('MySQL session store gagal:', err.message));
const app = express(), PROD = process.env.NODE_ENV === 'production', GID = process.env.GOOGLE_CLIENT_ID, SITE = process.env.SITE_URL || 'http://localhost:3000';
const JAM = [...Array(12)].map((_, i) => String(10 + i).padStart(2, '0') + ':00'); // 10.00 - 21.00 (tutup 22.00)
const STATUS = ['menunggu', 'dikonfirmasi', 'selesai', 'batal'];
const MAKS_AKTIF = Math.max(1, parseInt(process.env.MAKS_BOOKING_AKTIF || '3', 10) || 3); // booking aktif per pelanggan (cegah slot ditumpuk)
const MAKS_HARI = 60; // pelanggan hanya bisa booking sampai 60 hari ke depan

if (PROD) {
  app.set('trust proxy', 1);
  app.use((q, r, n) => (q.secure ? n() : r.redirect(301, 'https://' + q.headers.host + q.originalUrl))); // paksa HTTPS
  if (!process.env.SESSION_SECRET) { console.error('SESSION_SECRET wajib diisi di production.'); process.exit(1); }
}
// Firebase Auth (popup Google) membutuhkan: SDK dari gstatic, gapi, API Google, iframe di authDomain,
// dan COOP same-origin-allow-popups agar jendela popup bisa mengirim hasil login kembali.
const FB_DOMAIN = process.env.FIREBASE_AUTH_DOMAIN ? 'https://' + process.env.FIREBASE_AUTH_DOMAIN.replace(/^https?:\/\//, '') : null;
app.use(helmet({ crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://accounts.google.com', 'https://www.gstatic.com', 'https://apis.google.com', 'https://app.sandbox.midtrans.com'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
  fontSrc: ['https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  connectSrc: ["'self'", 'https://accounts.google.com', 'https://*.googleapis.com', 'https://app.sandbox.midtrans.com', 'https://api.sandbox.midtrans.com'],
  frameSrc: ['https://accounts.google.com', 'https://www.google.com', 'https://*.firebaseapp.com', 'https://*.web.app', 'https://app.sandbox.midtrans.com', ...(FB_DOMAIN ? [FB_DOMAIN] : [])] } } }));
app.use(express.json({ limit: '3mb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use((q, r, n) => {
  sessionReady
    .then(() => n())
    .catch(err => {
      console.error('Session store belum siap:', err.message);
      r.status(503).json({ pesan: 'Layanan sesi sementara tidak tersedia.' });
    });
});
app.use(session({
  name: 'karua.sid',
  secret: process.env.SESSION_SECRET || 'dev-saja',
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 864e5
  }
}));
// ---- helper ----
const wrap = f => (q, r) => {
  const fail = e => {
    if (r.headersSent) return;
    if (e && e.status && e.pesan) return r.status(e.status).json({ pesan: e.pesan });
    if (['ER_DUP_ENTRY','ER_NO_REFERENCED_ROW_2','ER_ROW_IS_REFERENCED_2'].includes(e.code)) return r.status(409).json({ pesan: 'Data bentrok atau masih dipakai (mis. slot sudah terisi).' });
    console.error(e); r.status(500).json({ pesan: 'Terjadi kesalahan server.' });
  };
  try { const out = f(q, r); if (out && typeof out.catch === 'function') out.catch(fail); } catch (e) { fail(e); }
};
const peran = (...p) => (q, r, n) => q.session.user ? (p.includes(q.session.user.peran) ? n() : r.status(403).json({ pesan: 'Akses ditolak.' })) : r.status(401).json({ pesan: 'Silakan masuk.' });
const bersih = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const urlOk = v => !v || /^(\/[\w\-./]+|https:\/\/[^\s"'<>]+|data:image\/(png|jpeg|webp|svg\+xml)[;,][^\s"'<>]+)$/.test(v);
const tglOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const TZ = 'Asia/Makassar'; // WITA, supaya tanggal/jam benar walau server berada di zona waktu lain
const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
const jamSekarang = () => new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const lewat = (tanggal, jam) => tanggal < hariIni() || (tanggal === hariIni() && jam <= jamSekarang());
const sekarang = () => new Date().toLocaleString('sv-SE', { timeZone: TZ }); // 'YYYY-MM-DD HH:MM:SS' WITA
const tambahHari = (t, n) => new Date(Date.parse(t + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// Sesi dibuat ulang setiap login (mencegah session fixation). Token CSRF lama ikut hilang, klien meminta token baru setelah login.
const masuk = (q, r, u) => q.session.regenerate(err => {
  if (err) { console.error(err); return r.status(500).json({ pesan: 'Terjadi kesalahan server.' }); }
  q.session.user = { id: u.id, nama: u.nama, peran: u.peran };
  q.session.save(() => r.json(q.session.user));
});

// ---- CSRF ----
app.get('/api/csrf', (q, r) => { q.session.csrf ??= crypto.randomBytes(24).toString('hex'); r.json({ token: q.session.csrf }); });
app.use('/api', (q, r, n) => (q.method !== 'GET' && q.path !== '/midtrans/notifikasi' && (!q.session.csrf || q.get('x-csrf-token') !== q.session.csrf))
  ? r.status(403).json({ pesan: 'Token CSRF tidak valid. Muat ulang halaman.' }) : n());

// ---- data publik ----
app.get('/api/publik', wrap((q, r) => {
  const a = t => db.prepare(`SELECT * FROM ${t}`).all();
  r.json({ layanan: a('layanan'), promo: a('promo'), produk: a('produk'), galeri: a('galeri'), model: a('model_rambut'),
    capster: db.prepare('SELECT * FROM capster WHERE aktif=1').all(), jam: JAM, googleClientId: GID || '', firebase: fbAuth.configPublik(),
    vto: vto.publicStyles(), vtoProvider: (process.env.VTO_PROVIDER || 'auto'), bayarOnline: bayar.aktif(), bayarPersen: Math.min(100, Math.max(1, Number(process.env.BAYAR_ONLINE_PERSEN || 100))), promoAturan: promo.config(), halaman: META,
    pengaturan: Object.fromEntries(db.prepare('SELECT * FROM pengaturan').all().map(x => [x.kunci, x.nilai])) });
}));
app.get('/api/saya', (q, r) => r.json(q.session.user || null));

// ---- auth ----
// Login: hanya percobaan yang gagal dihitung. Pendaftaran dan cek kode punya batas sendiri.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, skipSuccessfulRequests: true, message: { pesan: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' } });
const limiterDaftar = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: { pesan: 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.' } });
const limiterCek = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: { pesan: 'Terlalu banyak pengecekan. Coba lagi beberapa menit lagi.' } });
app.post('/api/daftar', limiterDaftar, wrap((q, r) => {
  const nama = bersih(q.body.nama, 80), email = bersih(q.body.email, 120).toLowerCase(), hp = bersih(q.body.hp, 16), pw = String(q.body.password || '');
  if (!nama || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?\d{8,15}$/.test(hp) || pw.length < 8 || pw.length > 72)
    return r.status(400).json({ pesan: 'Data tidak valid (nama, email, HP 8-15 angka, password 8-72 karakter).' });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return r.status(409).json({ pesan: 'Email sudah terdaftar.' });
  db.prepare("INSERT INTO users(nama,email,hp,hash,peran) VALUES(?,?,?,?, 'pelanggan')").run(nama, email, hp, bcrypt.hashSync(pw, 10));
  r.json({ pesan: 'Pendaftaran berhasil. Silakan masuk.' });
}));
app.post('/api/masuk', limiter, wrap((q, r) => {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(bersih(q.body.email, 120).toLowerCase());
  if (!u || !u.hash || !bcrypt.compareSync(String(q.body.password || ''), u.hash)) return r.status(401).json({ pesan: 'Email atau password salah.' });
  masuk(q, r, u);
}));
app.post('/api/google', limiter, async (q, r) => {
  if (!GID) return r.status(501).json({ pesan: 'Login Google belum dikonfigurasi.' });
  try {
    const { OAuth2Client } = require('google-auth-library');
    const p = (await new OAuth2Client(GID).verifyIdToken({ idToken: String(q.body.credential), audience: GID })).getPayload();
    if (!p.email_verified) throw new Error('email belum terverifikasi');
    let u = db.prepare('SELECT * FROM users WHERE email=?').get(p.email.toLowerCase());
    if (u && u.peran !== 'pelanggan') return r.status(403).json({ pesan: 'Akun staf masuk dengan email dan password, bukan Google.' });
    if (!u) { const i = db.prepare("INSERT INTO users(nama,email,peran) VALUES(?,?,'pelanggan')").run(bersih(p.name || p.email, 80), p.email.toLowerCase()); u = { id: i.lastInsertRowid, nama: p.name, peran: 'pelanggan' }; }
    masuk(q, r, u);
  } catch (e) { r.status(401).json({ pesan: 'Login Google gagal.' }); }
});
// Login Google lewat Firebase Authentication: browser mengirim ID token, server memverifikasinya
// lalu membuat sesi sendiri (peran tetap diatur di database, bukan oleh Firebase).
app.post('/api/firebase', limiter, async (q, r) => {
  if (!fbAuth.aktif()) return r.status(501).json({ pesan: 'Login Google (Firebase) belum dikonfigurasi.' });
  try {
    const p = await fbAuth.verifikasi(q.body && q.body.idToken), email = p.email.toLowerCase();
    let u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (u && u.peran !== 'pelanggan') return r.status(403).json({ pesan: 'Akun staf masuk dengan email dan password, bukan Google.' });
    if (!u) { const i = db.prepare("INSERT INTO users(nama,email,peran) VALUES(?,?,'pelanggan')").run(bersih(p.name || email, 80), email); u = { id: i.lastInsertRowid, nama: bersih(p.name || email, 80), peran: 'pelanggan' }; }
    masuk(q, r, u);
  } catch (e) { console.error('Login Firebase gagal:', e.message); r.status(401).json({ pesan: 'Login Google gagal. Coba lagi.' }); }
});
app.post('/api/keluar', (q, r) => q.session.destroy(() => { r.clearCookie('karua.sid'); r.json({ pesan: 'ok' }); }));
// Ganti password (semua peran). Akun yang dibuat lewat Google belum punya password, jadi tidak perlu password lama.
app.post('/api/akun/password', limiter, peran('pelanggan', 'capster', 'kasir', 'admin'), wrap((q, r) => {
  const lama = String(q.body.lama || ''), baru = String(q.body.baru || '');
  if (baru.length < 8 || baru.length > 72) return r.status(400).json({ pesan: 'Password baru 8-72 karakter.' });
  const u = db.prepare('SELECT id,hash FROM users WHERE id=?').get(q.session.user.id);
  if (!u) return r.status(404).json({ pesan: 'Akun tidak ditemukan.' });
  if (u.hash && !bcrypt.compareSync(lama, u.hash)) return r.status(403).json({ pesan: 'Password lama salah.' });
  if (u.hash && lama === baru) return r.status(400).json({ pesan: 'Password baru harus berbeda dari yang lama.' });
  db.prepare('UPDATE users SET hash=? WHERE id=?').run(bcrypt.hashSync(baru, 10), u.id);
  r.json({ pesan: 'Password diperbarui.' });
}));

// ---- booking (FU-1) ----
app.get('/api/slot', wrap((q, r) => {
  const { capster, tanggal } = q.query;
  if (!tglOk(tanggal) || tanggal < hariIni() || tanggal > tambahHari(hariIni(), MAKS_HARI)) return r.status(400).json({ pesan: 'Tanggal tidak valid.' });
  if (db.prepare('SELECT 1 FROM libur WHERE id_capster=? AND tanggal=?').get(capster, tanggal)) return r.json({ libur: true, jam: [] });
  const terisi = db.prepare("SELECT jam FROM booking WHERE id_capster=? AND tanggal=? AND status!='batal'").all(capster, tanggal).map(x => x.jam);
  r.json({ jam: JAM.map(j => ({ jam: j, kosong: !terisi.includes(j) && !lewat(tanggal, j) })) });
}));
app.post('/api/booking', peran('pelanggan', 'kasir', 'admin'), wrap((q, r) => {
  const u = q.session.user, b = q.body, tanggal = bersih(b.tanggal, 10), jam = bersih(b.jam, 5);
  const nama = u.peran === 'pelanggan' ? u.nama : bersih(b.nama_pelanggan, 80);
  if (!nama || !tglOk(tanggal) || tanggal < hariIni() || !JAM.includes(jam)) return r.status(400).json({ pesan: 'Data booking tidak valid.' });
  if (lewat(tanggal, jam) && u.peran === 'pelanggan') return r.status(400).json({ pesan: 'Jam tersebut sudah lewat.' });
  if (u.peran === 'pelanggan' && tanggal > tambahHari(hariIni(), MAKS_HARI)) return r.status(400).json({ pesan: `Booking hanya bisa sampai ${MAKS_HARI} hari ke depan.` });
  if (u.peran === 'pelanggan' && +db.prepare("SELECT COUNT(*) n FROM booking WHERE id_pelanggan=? AND status IN('menunggu','dikonfirmasi') AND tanggal>=?").get(u.id, hariIni()).n >= MAKS_AKTIF)
    return r.status(409).json({ pesan: `Kamu sudah punya ${MAKS_AKTIF} booking aktif. Selesaikan atau batalkan dulu sebelum booking lagi.` });
  const catatan = bersih(b.catatan, 300); let idTryon = null;
  if (u.peran === 'pelanggan' && b.id_tryon) { // acuan hasil try-on harus milik pelanggan itu sendiri
    if (!db.prepare('SELECT 1 FROM tryon WHERE id=? AND id_user=?').get(b.id_tryon, u.id)) return r.status(400).json({ pesan: 'Hasil try-on tidak ditemukan.' });
    idTryon = +b.id_tryon; }
  if (!db.prepare('SELECT 1 FROM layanan WHERE id=?').get(b.id_layanan) || !db.prepare('SELECT 1 FROM capster WHERE id=? AND aktif=1').get(b.id_capster))
    return r.status(400).json({ pesan: 'Layanan atau capster tidak ditemukan.' });
  if (db.prepare('SELECT 1 FROM libur WHERE id_capster=? AND tanggal=?').get(b.id_capster, tanggal)) return r.status(409).json({ pesan: 'Capster libur pada tanggal tersebut.' });
  // Cek dan simpan berjalan sinkron tanpa jeda, jadi dua permintaan serentak tidak bisa lolos ke slot yang sama.
  if (db.prepare("SELECT 1 FROM booking WHERE id_capster=? AND tanggal=? AND jam=? AND status!='batal'").get(b.id_capster, tanggal, jam)) return r.status(409).json({ pesan: 'Jam tersebut sudah terisi. Pilih jam atau capster lain.' });
  const kode = 'KA-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  db.prepare('INSERT INTO booking(kode,id_pelanggan,nama_pelanggan,id_layanan,id_capster,tanggal,jam,status,catatan,id_tryon) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(kode, u.peran === 'pelanggan' ? u.id : null, nama, b.id_layanan, b.id_capster, tanggal, jam, u.peran === 'pelanggan' ? 'menunggu' : 'dikonfirmasi', catatan, idTryon);
  r.json({ kode });
}));
const SEL = `SELECT b.id,b.kode,b.nama_pelanggan,b.tanggal,b.jam,b.status,b.catatan,b.id_tryon,l.nama layanan,l.harga,l.kategori,c.nama capster,
  (SELECT COUNT(*) FROM transaksi x WHERE x.id_booking=b.id AND x.status='berhasil') dibayar FROM booking b
  JOIN layanan l ON l.id=b.id_layanan JOIN capster c ON c.id=b.id_capster`;
app.get('/api/booking', peran('pelanggan', 'capster', 'kasir', 'admin'), wrap((q, r) => {
  const u = q.session.user; let w = '1=1'; const a = [];
  if (u.peran === 'pelanggan') { w = 'b.id_pelanggan=?'; a.push(u.id); }
  if (u.peran === 'capster') { w = 'b.id_capster=(SELECT id FROM capster WHERE id_user=?)'; a.push(u.id); }
  if (tglOk(q.query.tanggal)) { w += ' AND b.tanggal=?'; a.push(q.query.tanggal); }
  if (tglOk(q.query.dari)) { w += ' AND b.tanggal>=?'; a.push(q.query.dari); }
  r.json(db.prepare(`${SEL} WHERE ${w} ORDER BY b.tanggal,b.jam LIMIT 300`).all(...a).map(x => { const h = promo.hitung(x, x.jam); return { ...x, potongan: h.potongan, harga_bayar: h.bayar }; }));
}));
app.get('/api/booking/kode/:kode', limiterCek, wrap((q, r) => { // cek status (P3)
  const b = db.prepare(`${SEL} WHERE b.kode=?`).get(bersih(q.params.kode, 12).toUpperCase());
  b ? r.json({ kode: b.kode, tanggal: b.tanggal, jam: b.jam, status: b.status, layanan: b.layanan, capster: b.capster }) : r.status(404).json({ pesan: 'Kode tidak ditemukan.' });
}));
app.patch('/api/booking/:id', peran('kasir', 'admin'), wrap((q, r) => {
  const s = [], a = [], b = q.body;
  if (b.status) { if (!STATUS.includes(b.status)) return r.status(400).json({ pesan: 'Status tidak valid.' }); s.push('status=?'); a.push(b.status); }
  if (b.tanggal) { if (!tglOk(b.tanggal)) return r.status(400).json({ pesan: 'Tanggal tidak valid.' }); s.push('tanggal=?'); a.push(b.tanggal); }
  if (b.jam) { if (!JAM.includes(b.jam)) return r.status(400).json({ pesan: 'Jam tidak valid.' }); s.push('jam=?'); a.push(b.jam); }
  if (!s.length) return r.status(400).json({ pesan: 'Tidak ada perubahan.' });
  const cur = db.prepare('SELECT id_capster,tanggal,jam FROM booking WHERE id=?').get(q.params.id);
  if (!cur) return r.status(404).json({ pesan: 'Booking tidak ditemukan.' });
  const t = b.tanggal || cur.tanggal, j = b.jam || cur.jam;
  if (b.tanggal || b.jam) {
    if (t < hariIni()) return r.status(400).json({ pesan: 'Tanggal sudah lewat.' });
    if (db.prepare('SELECT 1 FROM libur WHERE id_capster=? AND tanggal=?').get(cur.id_capster, t)) return r.status(409).json({ pesan: 'Capster libur pada tanggal tersebut.' });
  }
  if ((b.tanggal || b.jam || (b.status && b.status !== 'batal')) && db.prepare("SELECT 1 FROM booking WHERE id_capster=? AND tanggal=? AND jam=? AND status!='batal' AND id!=?").get(cur.id_capster, t, j, q.params.id))
    return r.status(409).json({ pesan: 'Jam tersebut sudah terisi booking lain.' });
  db.prepare(`UPDATE booking SET ${s.join(',')} WHERE id=?`).run(...a, q.params.id); r.json({ pesan: 'ok' });
}));
// Capster hanya dapat menyelesaikan booking miliknya sendiri.
app.patch('/api/booking/:id/selesai', peran('capster'), wrap((q, r) => {
  const idUser = q.session.user.id;
  const x = db.prepare(`
    UPDATE booking
    SET status='selesai'
    WHERE id=?
      AND id_capster=(SELECT id FROM capster WHERE id_user=?)
      AND status='dikonfirmasi'
  `).run(q.params.id, idUser);

  x.changes
    ? r.json({ pesan: 'Booking berhasil diselesaikan.' })
    : r.status(409).json({ pesan: 'Booking tidak ditemukan, bukan jadwal Anda, atau belum dikonfirmasi.' });
}));

app.patch('/api/booking/:id/batal', peran('pelanggan'), wrap((q, r) => {
  const x = db.prepare("UPDATE booking SET status='batal' WHERE id=? AND id_pelanggan=? AND status IN('menunggu','dikonfirmasi') AND NOT EXISTS(SELECT 1 FROM transaksi WHERE id_booking=booking.id AND status='berhasil')").run(q.params.id, q.session.user.id);
  x.changes ? r.json({ pesan: 'ok' }) : r.status(409).json({ pesan: 'Booking tidak dapat dibatalkan. Jika sudah dibayar, hubungi kasir lewat WhatsApp.' });
}));
app.post('/api/libur', peran('kasir', 'admin'), wrap((q, r) => {
  if (!tglOk(q.body.tanggal)) return r.status(400).json({ pesan: 'Tanggal tidak valid.' });
  db.prepare('INSERT IGNORE INTO libur(id_capster,tanggal) VALUES(?,?)').run(q.body.id_capster, q.body.tanggal); r.json({ pesan: 'ok' });
}));
app.get('/api/libur', peran('kasir', 'admin'), wrap((q, r) => r.json(db.prepare('SELECT l.*,c.nama FROM libur l JOIN capster c ON c.id=l.id_capster WHERE tanggal>=? ORDER BY tanggal').all(hariIni()))));
app.delete('/api/libur', peran('kasir', 'admin'), wrap((q, r) => { db.prepare('DELETE FROM libur WHERE id_capster=? AND tanggal=?').run(q.body.id_capster, q.body.tanggal); r.json({ pesan: 'ok' }); }));


// ---- pembayaran & transaksi (FU-5) ----
const TRX = `SELECT t.id,t.kode_order,t.nama_pelanggan,t.layanan,t.total,t.metode,t.status,t.status_bukti,t.bukti_qris,t.uang_diterima,t.kembalian,t.snap_url,t.created_at,t.paid_at,b.kode kode_booking
  FROM transaksi t LEFT JOIN booking b ON b.id=t.id_booking`;
const TGL_TRX = 'DATE(COALESCE(t.paid_at,t.created_at))';
const kodeOrder = kode => kode + '-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();

// Terapkan status dari Midtrans (webhook atau cek manual). Idempoten; transaksi yang sudah final tidak diubah.
function terapkanStatus(trx, n) {
  if (n.gross_amount != null && Math.round(Number(n.gross_amount)) !== trx.total) throw { status: 400, pesan: 'Nominal tidak cocok.' };
  if (trx.status !== 'menunggu') { if (trx.status === 'gagal' && bayar.petaStatus(n) === 'berhasil') console.warn('Pembayaran masuk untuk transaksi yang sudah dibatalkan kasir:', trx.kode_order); return trx.status; }
  const st = bayar.petaStatus(n), metode = bayar.metodeDari(n);
  if (st === 'berhasil') {
    db.prepare("UPDATE transaksi SET status='berhasil',metode=?,paid_at=? WHERE id=?").run(metode, sekarang(), trx.id);
    if (trx.id_booking) db.prepare("UPDATE booking SET status='dikonfirmasi' WHERE id=? AND status='menunggu'").run(trx.id_booking); // konfirmasi otomatis
  } else if (st !== 'menunggu') db.prepare('UPDATE transaksi SET status=?,metode=? WHERE id=?').run(st, metode, trx.id);
  else if (n.payment_type) db.prepare('UPDATE transaksi SET metode=? WHERE id=?').run(n.payment_type, trx.id);
  return st;
}

// Notifikasi dari Midtrans (tanpa sesi/CSRF; diverifikasi dengan signature SHA-512).
app.post('/api/midtrans/notifikasi', wrap((q, r) => {
  const n = q.body || {};
  if (!bayar.signatureValid(n)) return r.status(403).json({ pesan: 'Signature tidak valid.' });
  const trx = db.prepare('SELECT * FROM transaksi WHERE kode_order=?').get(bersih(n.order_id, 60));
  if (!trx) return r.status(404).json({ pesan: 'Order tidak dikenal.' });
  terapkanStatus(trx, n); r.json({ pesan: 'ok' });
}));

// Pelanggan membuat tagihan QRIS statis untuk booking miliknya.
app.post('/api/pembayaran/online', peran('pelanggan'), wrap((q, r) => {
  const u = q.session.user;
  const b = db.prepare('SELECT b.id,b.kode,b.status,b.jam,b.nama_pelanggan,l.nama layanan,l.harga,l.kategori FROM booking b JOIN layanan l ON l.id=b.id_layanan WHERE b.kode=? AND b.id_pelanggan=?')
    .get(bersih(q.body.kode, 12).toUpperCase(), u.id);

  if (!b) return r.status(404).json({ pesan: 'Booking tidak ditemukan.' });
  if (['batal', 'selesai'].includes(b.status)) return r.status(400).json({ pesan: 'Booking ini tidak dapat dibayar.' });
  if (!b.harga) return r.status(400).json({ pesan: 'Harga layanan ini menyesuaikan. Silakan bayar di tempat.' });
  if (db.prepare("SELECT 1 FROM transaksi WHERE id_booking=? AND status='berhasil'").get(b.id)) {
    return r.status(409).json({ pesan: 'Booking ini sudah dibayar.' });
  }

  const qr = db.prepare("SELECT nilai FROM pengaturan WHERE kunci='qris_foto'").get();
  if (!qr || !qr.nilai) return r.status(503).json({ pesan: 'QRIS Karua belum tersedia. Silakan hubungi kasir.' });

  const lama = db.prepare("SELECT id,kode_order,total,status_bukti FROM transaksi WHERE id_booking=? AND status='menunggu' AND metode='qris' ORDER BY id DESC LIMIT 1").get(b.id);
  if (lama) return r.json({ id: lama.id, kode_order: lama.kode_order, total: lama.total, qr_url: qr.nilai, status_bukti: lama.status_bukti });

  const total = bayar.totalOnline(promo.hitung(b, b.jam).bayar);
  const order = kodeOrder(b.kode);
  const id = db.prepare("INSERT INTO transaksi(kode_order,id_booking,id_pelanggan,nama_pelanggan,layanan,total,metode,status,created_at) VALUES(?,?,?,?,?,?,'qris','menunggu',?)")
    .run(order, b.id, u.id, b.nama_pelanggan, b.layanan, total, sekarang()).lastInsertRowid;

  r.json({ id, kode_order: order, total, qr_url: qr.nilai, status_bukti: 'belum_dikirim' });
}));

// Cek status ke Midtrans (berguna di lokal karena webhook tidak bisa menjangkau localhost).
app.post('/api/pembayaran/:id/sinkron', peran('pelanggan', 'kasir', 'admin'), wrap(async (q, r) => {
  const u = q.session.user, trx = db.prepare('SELECT * FROM transaksi WHERE id=?').get(q.params.id);
  if (!trx || (u.peran === 'pelanggan' && trx.id_pelanggan !== u.id)) return r.status(404).json({ pesan: 'Transaksi tidak ditemukan.' });
  if (trx.status === 'menunggu' && trx.metode !== 'tunai' && trx.metode !== 'qris') {
    const n = await bayar.statusMidtrans(trx.kode_order);
    if (n) terapkanStatus(trx, n);
  }
  r.json({ status: db.prepare('SELECT status FROM transaksi WHERE id=?').get(trx.id).status });
}));

// Kasir mencatat pembayaran di tempat (tunai dengan kembalian, atau QRIS).
app.post('/api/transaksi', peran('kasir', 'admin'), wrap((q, r) => {
  const b = q.body, metode = bersih(b.metode, 10);
  if (!['tunai', 'qris'].includes(metode)) return r.status(400).json({ pesan: 'Metode harus tunai atau QRIS.' });
  let nama = bersih(b.nama_pelanggan, 80), idBooking = null, idPel = null, lay, kodeBooking = null, jamPromo = jamSekarang();
  if (b.kode_booking) {
    const bk = db.prepare('SELECT b.id,b.kode,b.status,b.jam,b.nama_pelanggan,b.id_pelanggan,l.nama layanan,l.harga,l.kategori FROM booking b JOIN layanan l ON l.id=b.id_layanan WHERE b.kode=?').get(bersih(b.kode_booking, 12).toUpperCase());
    if (!bk) return r.status(404).json({ pesan: 'Kode booking tidak ditemukan.' });
    if (bk.status === 'batal') return r.status(400).json({ pesan: 'Booking ini sudah dibatalkan.' });
    if (db.prepare("SELECT 1 FROM transaksi WHERE id_booking=? AND status='berhasil'").get(bk.id)) return r.status(409).json({ pesan: 'Booking ini sudah dibayar.' });
    idBooking = bk.id; idPel = bk.id_pelanggan; nama = bk.nama_pelanggan; lay = { nama: bk.layanan, harga: bk.harga, kategori: bk.kategori }; jamPromo = bk.jam; kodeBooking = bk.kode;
  } else {
    lay = db.prepare('SELECT nama,harga,kategori FROM layanan WHERE id=?').get(b.id_layanan);
    if (!lay) return r.status(400).json({ pesan: 'Pilih layanan.' });
    if (!nama) return r.status(400).json({ pesan: 'Nama pelanggan wajib diisi.' });
  }
  // Potongan promo jam 12-16 otomatis; kasir bisa mematikannya per transaksi (mis. pelanggan memakai gratis cukur dari stempel).
  const hp = b.tanpa_promo ? { potongan: 0, bayar: lay.harga ? +lay.harga : 0 } : promo.hitung(lay, jamPromo);
  const total = lay.harga ? hp.bayar : Math.round(Number(b.total)); // layanan tanpa harga tetap (creambath, warna): kasir mengisi total
  if (hp.potongan) lay.nama = bersih(lay.nama + ` (promo -Rp${hp.potongan.toLocaleString('id-ID')})`, 120);
  if (!Number.isInteger(total) || total <= 0 || total > 10e6) return r.status(400).json({ pesan: 'Total tidak valid. Isi total untuk layanan berharga menyesuaikan.' });
  let diterima = null, kembalian = null;
  if (metode === 'tunai') { diterima = Math.round(Number(b.uang_diterima)); kembalian = bayar.hitungKembalian(total, diterima); }
  const order = kodeOrder(kodeBooking || 'KASIR'), waktu = sekarang();
  db.prepare("INSERT INTO transaksi(kode_order,id_booking,id_pelanggan,nama_pelanggan,layanan,total,metode,status,uang_diterima,kembalian,id_kasir,created_at,paid_at) VALUES(?,?,?,?,?,?,?,'berhasil',?,?,?,?,?)")
    .run(order, idBooking, idPel, nama, lay.nama, total, metode, diterima, kembalian, q.session.user.id, waktu, waktu);
  if (idBooking) { // tagihan online yang belum dibayar dibatalkan supaya tidak terbayar dua kali
    db.prepare("UPDATE transaksi SET status='gagal' WHERE id_booking=? AND status='menunggu' AND metode='online'").run(idBooking);
    db.prepare("UPDATE booking SET status='dikonfirmasi' WHERE id=? AND status='menunggu'").run(idBooking);
  }
  r.json({ kode_order: order, total, kembalian, potongan: hp.potongan });
}));

// Filter tanggal + status, dipakai daftar, rekap, dan ekspor.
function filterTrx(q) {
  const dari = tglOk(q.query.dari) ? q.query.dari : hariIni(), sampai = tglOk(q.query.sampai) ? q.query.sampai : dari;
  let w = `${TGL_TRX} BETWEEN ? AND ?`; const a = [dari, sampai];
  if (['menunggu', 'berhasil', 'gagal', 'kedaluwarsa'].includes(q.query.status)) { w += ' AND t.status=?'; a.push(q.query.status); }
  return { w, a, dari, sampai };
}
app.get('/api/transaksi', peran('kasir', 'admin'), wrap((q, r) => {
  const f = filterTrx(q);
  const rows = db.prepare(`${TRX} WHERE (${f.w}) OR (t.metode='qris' AND t.status='menunggu' AND t.status_bukti='menunggu_verifikasi') ORDER BY t.id DESC LIMIT 1000`).all(...f.a);
  const ok = db.prepare(`${TRX} WHERE ${f.w} AND t.status='berhasil' ORDER BY t.id DESC LIMIT 1000`).all(...f.a);
  const per = m => ok.filter(x => x.metode === m).reduce((s, x) => s + x.total, 0);
  r.json({ dari: f.dari, sampai: f.sampai, rows, ringkasan: { jumlah: ok.length, total: ok.reduce((s, x) => s + x.total, 0), tunai: per('tunai'), qris: per('qris'),
    online: ok.filter(x => !['tunai', 'qris'].includes(x.metode)).reduce((s, x) => s + x.total, 0) } });
}));
app.get('/api/transaksi/ekspor', peran('admin'), wrap((q, r) => {
  const f = filterTrx(q), rows = db.prepare(`${TRX} WHERE ${f.w} ORDER BY t.id`).all(...f.a);
  r.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="transaksi-karua-${f.dari}_${f.sampai}.csv"` }).send(bayar.csvRekap(rows));
}));
app.get('/api/transaksi/saya', peran('pelanggan'), wrap((q, r) => r.json(db.prepare(`${TRX} WHERE t.id_pelanggan=? ORDER BY t.id DESC LIMIT 50`).all(q.session.user.id))));
// Bukti pembayaran digital (P2): dilihat pelanggan (miliknya sendiri), kasir, dan admin tanpa perlu memotret nota.
app.get('/api/transaksi/:id/bukti', peran('pelanggan', 'kasir', 'admin'), wrap((q, r) => {
  const u = q.session.user, x = db.prepare(`${TRX} WHERE t.id=?`).get(q.params.id), own = db.prepare('SELECT id_pelanggan FROM transaksi WHERE id=?').get(q.params.id);
  if (!x || !own || x.status !== 'berhasil' || (u.peran === 'pelanggan' && own.id_pelanggan !== u.id)) return r.status(404).json({ pesan: 'Bukti pembayaran tidak ditemukan.' });
  const st = Object.fromEntries(db.prepare('SELECT * FROM pengaturan').all().map(k => [k.kunci, k.nilai]));
  r.json({ ...x, alamat: st.alamat || '' });
}));
// Rekap booking per periode dan capster (P3), untuk membantu manajemen.
app.get('/api/rekap/booking', peran('admin'), wrap((q, r) => {
  const dari = tglOk(q.query.dari) ? q.query.dari : hariIni(), sampai = tglOk(q.query.sampai) ? q.query.sampai : dari;
  const rows = db.prepare('SELECT c.nama capster,b.status,COUNT(*) n FROM booking b JOIN capster c ON c.id=b.id_capster WHERE b.tanggal BETWEEN ? AND ? GROUP BY c.nama,b.status ORDER BY c.nama').all(dari, sampai);
  r.json({ dari, sampai, rows: rows.map(x => ({ capster: x.capster, status: x.status, jumlah: +x.n })) });
}));
app.get('/api/rekap', peran('admin'), wrap((q, r) => {
  const bulanan = q.query.periode === 'bulanan', f = filterTrx(q), fmt = bulanan ? "DATE_FORMAT(COALESCE(t.paid_at,t.created_at),'%Y-%m')" : TGL_TRX;
  const rows = db.prepare(`SELECT ${fmt} periode,COUNT(*) jumlah,SUM(t.total) omzet FROM transaksi t WHERE t.status='berhasil' AND ${TGL_TRX} BETWEEN ? AND ? GROUP BY periode ORDER BY periode DESC`).all(f.dari, f.sampai);
  r.json({ dari: f.dari, sampai: f.sampai, periode: bulanan ? 'bulanan' : 'harian', rows: rows.map(x => ({ periode: x.periode, jumlah: +x.jumlah, omzet: +x.omzet })) });
}));

// ---- try-on (FU-2) ----
app.post('/api/tryon', peran('pelanggan'), wrap((q, r) => {
  const g = String(q.body.gambar || '');
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(g) || g.length > 1.5e6) return r.status(400).json({ pesan: 'Gambar harus PNG/JPEG maksimal ±1 MB.' });
  db.prepare('INSERT INTO tryon(id_user,gambar) VALUES(?,?)').run(q.session.user.id, g); r.json({ pesan: 'Hasil try-on disimpan di dashboard.' });
}));
app.get('/api/tryon', peran('pelanggan'), wrap((q, r) => r.json(db.prepare('SELECT id,gambar,created_at FROM tryon WHERE id_user=? ORDER BY id DESC LIMIT 12').all(q.session.user.id))));

app.get('/api/tryon/:id', peran('capster', 'kasir', 'admin'), wrap((q, r) => {
  const x = db.prepare('SELECT gambar FROM tryon WHERE id=?').get(q.params.id);
  x ? r.json(x) : r.status(404).json({ pesan: 'Hasil try-on tidak ditemukan.' });
}));

// ---- virtual try-on AI (Hugging Face Gradio) ----
// Foto asli pelanggan tidak pernah ditulis ke disk. Hanya hasil AI yang disimpan,
// di storage/vto (di luar public) dan disajikan lewat route ber-autentikasi.
const vtoLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 6, message: { pesan: 'Terlalu banyak permintaan Virtual Try-On. Coba lagi 15 menit lagi.' } });

app.get('/api/vto/status', wrap(async (q, r) => r.json(await vto.status())));

app.get('/api/vto/riwayat', peran('pelanggan'), wrap((q, r) => {
  const rows = db.prepare('SELECT id,gaya,status,provider,pesan,created_at FROM vto_hasil WHERE id_user=? ORDER BY id DESC LIMIT 24').all(q.session.user.id);
  r.json(rows.map(x => ({ ...x, gambar: x.status === 'selesai' ? '/api/vto/gambar/' + x.id : null })));
}));

app.post('/api/vto/generate', vtoLimiter, peran('pelanggan'), wrap(async (q, r) => {
  const u = q.session.user;
  const style = vto.styleBySlug(bersih(q.body.gaya, 40));
  if (!style) return r.status(400).json({ pesan: 'Gaya rambut tidak valid.' });
  const face = vto.decodeImage(q.body.gambar);

  const id = db.prepare("INSERT INTO vto_hasil(id_user,gaya,status) VALUES(?,?,'proses')").run(u.id, style.slug).lastInsertRowid;
  try {
    const result = await vto.generate({ face, style });
    const file = await vto.saveResult(result.buffer, result.mime, id);
    db.prepare("UPDATE vto_hasil SET gambar=?,status='selesai',provider=? WHERE id=?").run(file, result.provider, id);
    r.json({
      id,
      url: '/api/vto/gambar/' + id,
      gaya: style.slug,
      gaya_nama: style.nama,
      provider: result.provider,
      catatan: result.provider === 'fallback'
        ? 'Model HairFastGAN sedang tidak tersedia; hasil dibuat dengan model AI alternatif yang juga berjalan di Hugging Face.'
        : ''
    });
  } catch (e) {
    const pesan = String((e && (e.pesan || e.message)) || 'Gagal memproses foto.').slice(0, 300);
    db.prepare("UPDATE vto_hasil SET status='gagal',pesan=? WHERE id=?").run(pesan, id);
    throw e;
  }
}));

app.get('/api/vto/gambar/:id', peran('pelanggan', 'admin'), wrap(async (q, r) => {
  const row = db.prepare('SELECT id,id_user,gambar,status FROM vto_hasil WHERE id=?').get(q.params.id);
  if (!row || row.status !== 'selesai' || !row.gambar) return r.status(404).json({ pesan: 'Hasil tidak ditemukan.' });
  if (row.id_user !== q.session.user.id && q.session.user.peran !== 'admin') return r.status(403).json({ pesan: 'Akses ditolak.' });

  const hasil = await vto.getResult(row.gambar);
  if (!hasil || hasil.statusCode !== 200 || !hasil.stream) return r.status(404).json({ pesan: 'File hasil tidak ditemukan.' });

  const ext = path.extname(row.gambar);
  r.set('Content-Type', hasil.blob.contentType || 'image/jpeg');
  r.set('X-Content-Type-Options', 'nosniff');
  r.set('Cache-Control', 'private, no-store');
  if (q.query.download) r.set('Content-Disposition', `attachment; filename="karua-vto-${row.id}${ext}"`);

  const chunks = [];
  for await (const chunk of hasil.stream) chunks.push(Buffer.from(chunk));
  r.send(Buffer.concat(chunks));
}));

app.delete('/api/vto/:id', peran('pelanggan', 'admin'), wrap(async (q, r) => {
  const row = db.prepare('SELECT id,id_user,gambar FROM vto_hasil WHERE id=?').get(q.params.id);
  if (!row || (row.id_user !== q.session.user.id && q.session.user.peran !== 'admin')) return r.status(404).json({ pesan: 'Hasil tidak ditemukan.' });
  await vto.removeResult(row.gambar);
  db.prepare('DELETE FROM vto_hasil WHERE id=?').run(row.id);
  r.json({ pesan: 'Dihapus.' });
}));

// ---- upload gambar (admin) ----
const TIPE = { png: [[0x89, 0x50, 0x4e, 0x47]], jpeg: [[0xff, 0xd8, 0xff]], webp: [[0x52, 0x49, 0x46, 0x46]] };
app.post('/api/admin/upload', peran('admin'), wrap(async (q, r) => {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(q.body.gambar || ''));
  if (!m) return r.status(400).json({ pesan: 'Gambar harus PNG, JPEG, atau WEBP.' });

  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > 1.4e6) return r.status(400).json({ pesan: 'Gambar kosong atau terlalu besar (maks. ±1,4 MB).' });

  if (!TIPE[m[1]].some(sig => sig.every((b, i) => buf[i] === b)) ||
      (m[1] === 'webp' && buf.toString('ascii', 8, 12) !== 'WEBP')) {
    return r.status(400).json({ pesan: 'Isi file tidak sesuai tipe gambar.' });
  }

  const ekstensi = m[1] === 'jpeg' ? 'jpg' : m[1];
  const nama = 'karua-areum/uploads/' + crypto.randomBytes(16).toString('hex') + '.' + ekstensi;
  const hasil = await put(nama, buf, {
    access: 'public',
    contentType: 'image/' + m[1],
    storeId: process.env.BLOB_STORE_ID,
    oidcToken: process.env.VERCEL_OIDC_TOKEN
  });

  r.json({ url: hasil.url });
}));

// Pelanggan mengunggah bukti pembayaran QRIS.
app.post('/api/pembayaran/:id/bukti-qris', peran('pelanggan'), wrap(async (q, r) => {
  const u = q.session.user;
  const trx = db.prepare('SELECT * FROM transaksi WHERE id=? AND id_pelanggan=?')
    .get(q.params.id, u.id);

  if (!trx) return r.status(404).json({ pesan: 'Transaksi tidak ditemukan.' });
  if (trx.metode !== 'qris' || trx.status !== 'menunggu') {
    return r.status(400).json({ pesan: 'Transaksi ini tidak menerima bukti QRIS.' });
  }
  if (trx.status_bukti === 'menunggu_verifikasi') {
    return r.status(409).json({ pesan: 'Bukti pembayaran sedang menunggu verifikasi kasir.' });
  }

  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(q.body.gambar || ''));
  if (!m) return r.status(400).json({ pesan: 'Gambar harus PNG, JPEG, atau WEBP.' });

  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > 1.4e6) {
    return r.status(400).json({ pesan: 'Gambar kosong atau terlalu besar (maks. ±1,4 MB).' });
  }
  if (!TIPE[m[1]].some(sig => sig.every((b, i) => buf[i] === b)) ||
      (m[1] === 'webp' && buf.toString('ascii', 8, 12) !== 'WEBP')) {
    return r.status(400).json({ pesan: 'Isi file tidak sesuai tipe gambar.' });
  }

  const ekstensi = m[1] === 'jpeg' ? 'jpg' : m[1];
  const nama = 'karua-areum/bukti-qris/' + crypto.randomBytes(16).toString('hex') + '.' + ekstensi;
  const hasil = await put(nama, buf, {
    access: 'public',
    contentType: 'image/' + m[1],
    storeId: process.env.BLOB_STORE_ID,
    oidcToken: process.env.VERCEL_OIDC_TOKEN
  });

  db.prepare("UPDATE transaksi SET bukti_qris=?,status_bukti='menunggu_verifikasi' WHERE id=? AND id_pelanggan=? AND status='menunggu'")
    .run(hasil.url, trx.id, u.id);

  r.json({ pesan: 'Bukti pembayaran berhasil dikirim dan menunggu verifikasi kasir.' });
}));

// Kasir/admin memverifikasi bukti pembayaran QRIS pelanggan.
app.post('/api/pembayaran/:id/verifikasi', peran('kasir', 'admin'), wrap((q, r) => {
  const aksi = bersih(q.body.aksi, 10);
  if (!['terima', 'tolak'].includes(aksi)) {
    return r.status(400).json({ pesan: 'Aksi verifikasi tidak valid.' });
  }

  const trx = db.prepare('SELECT * FROM transaksi WHERE id=?').get(q.params.id);
  if (!trx || trx.metode !== 'qris' || trx.status !== 'menunggu' ||
      trx.status_bukti !== 'menunggu_verifikasi' || !trx.bukti_qris) {
    return r.status(409).json({ pesan: 'Bukti QRIS tidak ditemukan atau sudah diproses.' });
  }

  if (aksi === 'tolak') {
    db.prepare("UPDATE transaksi SET status_bukti='ditolak' WHERE id=? AND status='menunggu' AND status_bukti='menunggu_verifikasi'")
      .run(trx.id);
    return r.json({ pesan: 'Bukti pembayaran ditolak. Pelanggan dapat mengunggah ulang.' });
  }

  const waktu = sekarang();
  const hasil = db.prepare("UPDATE transaksi SET status='berhasil',status_bukti='diterima',paid_at=?,id_kasir=? WHERE id=? AND status='menunggu' AND status_bukti='menunggu_verifikasi'")
    .run(waktu, q.session.user.id, trx.id);

  if (!hasil.changes) return r.status(409).json({ pesan: 'Transaksi sudah diproses.' });

  if (trx.id_booking) {
    db.prepare("UPDATE booking SET status='dikonfirmasi' WHERE id=? AND status='menunggu'")
      .run(trx.id_booking);
  }

  r.json({ pesan: 'Pembayaran QRIS berhasil diverifikasi.' });
}));


// ---- Email Marketing Karua ----
const emailEscape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const emailPrefEnsure = id => {
  let pref = db.prepare('SELECT * FROM email_marketing WHERE user_id=?').get(id);
  if (!pref) {
    db.prepare('INSERT IGNORE INTO email_marketing(user_id,token) VALUES(?,?)')
      .run(id, crypto.randomBytes(32).toString('hex'));
    pref = db.prepare('SELECT * FROM email_marketing WHERE user_id=?').get(id);
  }
  return pref;
};

app.get('/api/email/preferensi', peran('pelanggan'), wrap((q, r) => {
  const pref = emailPrefEnsure(q.session.user.id);
  r.json({ aktif: !!pref.subscribed });
}));

app.post('/api/email/preferensi', peran('pelanggan'), wrap((q, r) => {
  const id = q.session.user.id;
  emailPrefEnsure(id);
  const aktif = q.body.aktif === true || q.body.aktif === 'true' || q.body.aktif === 1;
  if (aktif) {
    db.prepare(`UPDATE email_marketing SET subscribed=1, subscribed_at=NOW(),
      unsubscribed_at=NULL WHERE user_id=?`).run(id);
  } else {
    db.prepare(`UPDATE email_marketing SET subscribed=0, unsubscribed_at=NOW()
      WHERE user_id=?`).run(id);
  }
  r.json({ pesan: aktif ? 'Langganan email promosi diaktifkan.' : 'Langganan email promosi dihentikan.' });
}));

// Halaman konfirmasi berhenti berlangganan.
app.get('/email/berhenti', wrap((q, r) => {
  const token = bersih(q.query.token, 64);
  if (!/^[a-f0-9]{64}$/.test(token)) return r.status(400).send('Tautan berhenti berlangganan tidak valid.');
  const pref = db.prepare('SELECT u.email FROM email_marketing m JOIN users u ON u.id=m.user_id WHERE m.token=?').get(token);
  if (!pref) return r.status(404).send('Tautan tidak ditemukan atau sudah tidak berlaku.');
  r.type('html').send(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Berhenti Berlangganan</title><body style="font-family:Arial,sans-serif;max-width:520px;margin:12vh auto;padding:24px;color:#30231b"><h2>Berhenti Berlangganan</h2><p>Konfirmasi untuk menghentikan email promosi Karua Barbershop ke ${emailEscape(pref.email)}.</p><form method="post" action="/email/berhenti"><input type="hidden" name="token" value="${token}"><button style="padding:12px 18px;border:0;border-radius:8px;background:#6b4c37;color:white;cursor:pointer">Berhenti Berlangganan</button></form></body></html>`);
}));

app.post('/email/berhenti', wrap((q, r) => {
  const token = bersih(q.body.token || q.query.token, 64);
  if (!/^[a-f0-9]{64}$/.test(token)) return r.status(400).send('Tautan tidak valid.');
  const result = db.prepare(`UPDATE email_marketing SET subscribed=0,
    unsubscribed_at=NOW() WHERE token=?`).run(token);
  if (!result.changes) return r.status(404).send('Tautan tidak ditemukan.');
  r.type('html').send('<!doctype html><html lang="id"><meta charset="utf-8"><title>Selesai</title><body style="font-family:Arial,sans-serif;max-width:520px;margin:12vh auto;padding:24px;color:#30231b"><h2>Berhasil Berhenti Berlangganan</h2><p>Email promosi Karua Barbershop tidak akan dikirim lagi ke alamat email ini.</p></body></html>');
}));

app.get('/api/admin/email/pelanggan', peran('admin'), wrap((q, r) => {
  const rows = db.prepare(`SELECT u.id,u.nama,u.email,
    EXISTS(SELECT 1 FROM booking b WHERE b.id_pelanggan=u.id) AS pernah_booking
    FROM users u JOIN email_marketing m ON m.user_id=u.id
    WHERE u.peran='pelanggan' AND m.subscribed=1 AND m.unsubscribed_at IS NULL
    ORDER BY u.nama`).all();
  r.json(rows);
}));

app.get('/api/admin/email/riwayat', peran('admin'), wrap((q, r) => {
  r.json(db.prepare(`SELECT id,judul,status,total,berhasil,gagal,created_at
    FROM email_campaigns ORDER BY id DESC LIMIT 15`).all());
}));

app.post('/api/admin/email/kirim', peran('admin'), wrap(async (q, r) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM;
  if (!apiKey || !from) return r.status(503).json({
    pesan: 'Email belum dikonfigurasi. Atur RESEND_API_KEY dan RESEND_FROM_EMAIL terlebih dahulu.'
  });

  const subject = bersih(q.body.subject, 180);
  const body = bersih(q.body.body, 6000);
  const mode = bersih(q.body.mode, 30);
  if (!subject || !body) return r.status(400).json({ pesan: 'Judul dan isi email wajib diisi.' });
  if (!['semua','pernah_booking','belum_booking','pilih'].includes(mode))
    return r.status(400).json({ pesan: 'Target penerima tidak valid.' });

  let sql = `SELECT u.id,u.nama,u.email,m.token FROM users u
    JOIN email_marketing m ON m.user_id=u.id
    WHERE u.peran='pelanggan' AND m.subscribed=1 AND m.unsubscribed_at IS NULL`;
  let args = [];

  if (mode === 'pernah_booking') {
    sql += ' AND EXISTS(SELECT 1 FROM booking b WHERE b.id_pelanggan=u.id)';
  } else if (mode === 'belum_booking') {
    sql += ' AND NOT EXISTS(SELECT 1 FROM booking b WHERE b.id_pelanggan=u.id)';
  } else if (mode === 'pilih') {
    const ids = [...new Set((Array.isArray(q.body.recipients) ? q.body.recipients : [])
      .map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
    if (!ids.length) return r.status(400).json({ pesan: 'Pilih minimal satu pelanggan.' });
    sql += ` AND u.id IN (${ids.map(() => '?').join(',')})`;
    args = ids;
  }

  sql += ' ORDER BY u.id';
  const recipients = db.prepare(sql).all(...args);
  if (!recipients.length) return r.status(400).json({ pesan: 'Tidak ada pelanggan yang memenuhi target tersebut.' });
  if (recipients.length > 500) return r.status(400).json({
    pesan: 'Target melebihi 500 penerima. Silakan gunakan segmen atau pilih sebagian pelanggan.'
  });

  const campaignId = db.prepare(`INSERT INTO email_campaigns
    (judul,status,total,created_by) VALUES(?,'gagal',?,?)`)
    .run(subject, recipients.length, q.session.user.id).lastInsertRowid;

  const htmlBody = body.split(/\r?\n/).map(line => emailEscape(line))
    .join('<br>');

  let berhasil = 0, gagal = 0;
  for (let start = 0; start < recipients.length; start += 100) {
    const batch = recipients.slice(start, start + 100);
    const payload = batch.map(user => {
      const unsubscribe = `${SITE}/email/berhenti?token=${user.token}`;
      return {
        from,
        to: [user.email],
        subject,
        html: `<div style="font-family:Arial,sans-serif;line-height:1.7;color:#30231b"><p>Halo ${emailEscape(user.nama)},</p><div>${htmlBody}</div><hr style="border:0;border-top:1px solid #e8dfd1;margin:28px 0"><p style="font-size:12px;color:#786b60">Karua Barbershop · Makassar<br><a href="${unsubscribe}">Berhenti berlangganan email promosi</a></p></div>`,
        text: `Halo ${user.nama},\n\n${body}\n\nBerhenti berlangganan: ${unsubscribe}`,
        headers: {
          'List-Unsubscribe': `<${unsubscribe}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
        }
      };
    });

    let responseOk = false, responseData = [], errorMessage = '';
    try {
      const response = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `karua-campaign-${campaignId}-${start / 100}`
        },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      responseOk = response.ok;
      responseData = Array.isArray(result.data) ? result.data : [];
      if (!response.ok) errorMessage = bersih(result.message || result.name || 'Pengiriman ditolak Resend.', 500);
    } catch (error) {
      errorMessage = bersih(error.message || 'Koneksi ke layanan email gagal.', 500);
    }

    batch.forEach((user, index) => {
      const ok = responseOk;
      if (ok) berhasil++; else gagal++;
      db.prepare(`INSERT INTO email_campaign_logs
        (campaign_id,user_id,email,hasil,resend_id,error_message)
        VALUES(?,?,?,?,?,?)`).run(
          campaignId, user.id, user.email, ok ? 'berhasil' : 'gagal',
          responseData[index]?.id || null, ok ? null : errorMessage
        );
    });
  }

  const status = gagal === 0 ? 'berhasil' : berhasil === 0 ? 'gagal' : 'sebagian';
  db.prepare('UPDATE email_campaigns SET status=?,berhasil=?,gagal=? WHERE id=?')
    .run(status, berhasil, gagal, campaignId);

  r.json({
    pesan: `Kampanye selesai diproses. Berhasil: ${berhasil}, gagal: ${gagal}.`,
    berhasil, gagal
  });
}));


app.get('/api/admin/capster', peran('admin'), wrap((q, r) => r.json(db.prepare('SELECT * FROM capster').all()))); // termasuk yang nonaktif
const T = { layanan: ['nama', 'harga', 'keterangan', 'kategori', 'durasi'], promo: ['judul', 'deskripsi'], produk: ['nama', 'deskripsi'], galeri: ['judul', 'kategori', 'foto'],
  model_rambut: ['nama', 'gambar', 'bentuk'], capster: ['nama', 'keahlian', 'pengalaman', 'foto', 'aktif'] };
const nilai = (k, v) => k === 'kategori' ? (['Rambut', 'Perawatan'].includes(bersih(v, 30)) ? bersih(v, 30) : 'Rambut') : k === 'durasi' ? (v === '' || v == null ? null : Math.min(600, Math.max(0, parseInt(v, 10) || 0)) || null) : k === 'harga' ? (v === '' || v == null ? null : Math.max(0, parseInt(v, 10) || 0)) : k === 'aktif' ? (+v ? 1 : 0) : bersih(v, k === 'gambar' ? 4000 : 1000);
app.get('/api/ringkasan', peran('admin'), wrap((q, r) => r.json({
  hariIni: db.prepare("SELECT COUNT(*) n FROM booking WHERE tanggal=? AND status!='batal'").get(hariIni()).n,
  menunggu: db.prepare("SELECT COUNT(*) n FROM booking WHERE status='menunggu'").get().n,
  selesai: db.prepare("SELECT COUNT(*) n FROM booking WHERE status='selesai'").get().n,
  total: db.prepare('SELECT COUNT(*) n FROM booking').get().n,
  omzetHariIni: +db.prepare("SELECT COALESCE(SUM(total),0) n FROM transaksi WHERE status='berhasil' AND DATE(COALESCE(paid_at,created_at))=?").get(hariIni()).n })));
app.put('/api/admin/pengaturan', peran('admin'), wrap((q, r) => {
  for (const k of ['wa', 'maps', 'ig', 'tiktok', 'alamat', 'qris_foto']) if (k in q.body) {
    const v = bersih(q.body[k], k === 'qris_foto' ? 500 : 300);
    if (k !== 'wa' && k !== 'alamat' && v && !urlOk(v)) return r.status(400).json({ pesan: k + ' harus berupa tautan https yang valid.' });
    db.prepare('INSERT INTO pengaturan(kunci,nilai) VALUES(?,?) ON DUPLICATE KEY UPDATE nilai=VALUES(nilai)').run(k, v);
  }
  r.json({ pesan: 'Tersimpan.' });
}));
app.post('/api/admin/staf', peran('admin'), wrap((q, r) => {
  const b = q.body, nama = bersih(b.nama, 80), email = bersih(b.email, 120).toLowerCase();
  if (!nama || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || String(b.password || '').length < 8 || String(b.password).length > 72 || !['capster', 'kasir', 'admin'].includes(b.peran))
    return r.status(400).json({ pesan: 'Data akun tidak valid (password 8-72 karakter).' });
  const id = db.prepare('INSERT INTO users(nama,email,hash,peran) VALUES(?,?,?,?)').run(nama, email, bcrypt.hashSync(b.password, 10), b.peran).lastInsertRowid;
  if (b.peran === 'capster') db.prepare('INSERT INTO capster(id_user,nama) VALUES(?,?)').run(id, nama);
  r.json({ pesan: 'Akun dibuat.' });
}));
const cek = (q, r) => { const t = q.params.t; if (!T[t]) { r.status(404).json({ pesan: 'Tabel tidak ada.' }); return null; }
  for (const k of T[t]) if (['foto', 'gambar'].includes(k) && !urlOk(String(q.body[k] || ''))) { r.status(400).json({ pesan: 'URL gambar tidak valid.' }); return null; }
  if (!bersih(q.body[T[t][0]])) { r.status(400).json({ pesan: 'Kolom pertama wajib diisi.' }); return null; } return T[t]; };
app.post('/api/admin/:t', peran('admin'), wrap((q, r) => { const c = cek(q, r); if (!c) return;
  db.prepare(`INSERT INTO ${q.params.t}(${c.join(',')}) VALUES(${c.map(() => '?').join(',')})`).run(...c.map(k => nilai(k, q.body[k]))); r.json({ pesan: 'Ditambahkan.' }); }));
app.put('/api/admin/:t/:id', peran('admin'), wrap((q, r) => { const c = cek(q, r); if (!c) return;
  db.prepare(`UPDATE ${q.params.t} SET ${c.map(k => k + '=?').join(',')} WHERE id=?`).run(...c.map(k => nilai(k, q.body[k])), q.params.id); r.json({ pesan: 'Diperbarui.' }); }));
app.delete('/api/admin/:t/:id', peran('admin'), wrap((q, r) => { if (!T[q.params.t]) return r.status(404).json({ pesan: 'Tabel tidak ada.' });
  db.prepare(`DELETE FROM ${q.params.t} WHERE id=?`).run(q.params.id); r.json({ pesan: 'Dihapus.' }); }));

// ---- halaman + SEO (URL ramah, meta unik per halaman, sitemap, noindex) ----
const META = {
  '/': ['Karua Barbershop Makassar – Booking Online & AI Try-On Rambut', 'Barbershop premium di Makassar dengan layanan potong rambut profesional, booking capster online tanpa antre, dan AI Virtual Try-On untuk mencoba gaya rambut sebelum datang.'],
  '/layanan': ['Harga & Layanan – Karua Barbershop Makassar', 'Lihat daftar harga layanan potong rambut dan produk perawatan rambut di Karua Barbershop Makassar.'],
  '/galeri': ['Galeri Hasil Potongan – Karua Barbershop Makassar', 'Lihat hasil potongan rambut pria Karua Barbershop berdasarkan kategori gaya.'],
  '/capster': ['Profil Capster – Karua Barbershop Makassar', 'Kenali capster Karua Barbershop dan booking langsung capster pilihanmu.'],
  '/virtual-tryon': ['Virtual Try-On AI – Coba Gaya Rambut Online | Karua Barbershop', 'Unggah foto wajah dan lihat pratinjau 12 gaya rambut pria dengan AI. Temukan gaya yang cocok, lalu booking capster Karua Barbershop Makassar.'],
  '/booking': ['Booking Online – Karua Barbershop Makassar', 'Pilih layanan, capster, tanggal, dan jam kosong. Dapatkan kode booking tanpa antre.'],
  '/masuk': ['Masuk – Karua Barbershop', 'Masuk atau daftar akun Karua Barbershop.'], '/dashboard': ['Dashboard – Karua Barbershop', 'Dashboard Karua Barbershop.'] };
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
// JS/CSS/HTML selalu divalidasi ulang (ETag -> 304 bila tidak berubah) supaya perubahan kode langsung terbaca browser.
// Hanya gambar yang di-cache lama.
app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: '7d', setHeaders: (res, file) => {
  if (/\.(js|css|html)$/i.test(file)) res.setHeader('Cache-Control', 'no-cache');
} }));
app.get('/robots.txt', (q, r) => r.type('text/plain').send(`User-agent: *\nDisallow: /masuk\nDisallow: /dashboard\nDisallow: /api/\nSitemap: ${SITE}/sitemap.xml\n`));
app.get('/sitemap.xml', (q, r) => r.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${
  Object.keys(META).filter(p => !['/masuk', '/dashboard'].includes(p)).map(p => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>`));
const NOINDEX = ['/masuk', '/dashboard'];
const escHtml = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Data terstruktur LocalBusiness untuk halaman depan (diambil dari pengaturan + harga layanan di database).
function dataUsaha() {
  try {
    const st = Object.fromEntries(db.prepare('SELECT * FROM pengaturan').all().map(k => [k.kunci, k.nilai]));
    const harga = db.prepare('SELECT harga FROM layanan WHERE harga>0').all().map(x => +x.harga);
    const d = { '@context': 'https://schema.org', '@type': 'BarberShop', name: 'Karua Barbershop', url: SITE,
      description: META['/'][1], address: { '@type': 'PostalAddress', streetAddress: st.alamat || 'Jl. Sultan Alauddin 2 No. 5', addressLocality: 'Makassar', addressRegion: 'Sulawesi Selatan', addressCountry: 'ID' },
      openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '10:00', closes: '22:00' }] };
    if (st.wa) d.telephone = '+' + String(st.wa).replace(/\D/g, '');
    if (harga.length) d.priceRange = 'Rp' + Math.min(...harga).toLocaleString('id-ID') + ' - Rp' + Math.max(...harga).toLocaleString('id-ID');
    const sama = [st.ig, st.tiktok].filter(v => /^https:\/\//.test(v || '')); if (sama.length) d.sameAs = sama;
    if (/^https:\/\//.test(st.maps || '')) d.hasMap = st.maps;
    return d;
  } catch (e) { console.error('Data terstruktur gagal dibuat:', e.message); return null; }
}
// Mengisi {{TITLE}}/{{DESC}}/{{URL}} dan menambah tag SEO yang belum ada di index.html (canonical, Open Graph, noindex, JSON-LD).
function halaman(path) {
  const ada = !!META[path], [t, d] = ada ? META[path] : ['Halaman tidak ditemukan | Karua Barbershop', 'Halaman tidak ditemukan.'], url = SITE + (ada ? path : '');
  let out = html.replace(/{{TITLE}}/g, () => escHtml(t)).replace(/{{DESC}}/g, () => escHtml(d)).replace(/{{URL}}/g, () => escHtml(url));
  const tambah = [];
  if (!/rel=["']canonical["']/.test(out) && ada) tambah.push(`<link rel="canonical" href="${escHtml(url)}">`);
  if (!/property=["']og:title["']/.test(out)) tambah.push(`<meta property="og:type" content="website"><meta property="og:site_name" content="Karua Barbershop"><meta property="og:locale" content="id_ID"><meta property="og:title" content="${escHtml(t)}"><meta property="og:description" content="${escHtml(d)}"><meta property="og:url" content="${escHtml(url)}">`);
  if (!ada || NOINDEX.includes(path)) { if (!/name=["']robots["']/.test(out)) tambah.push('<meta name="robots" content="noindex">'); }
  if (path === '/' && !/application\/ld\+json/.test(out)) { const j = dataUsaha(); if (j) tambah.push(`<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`); }
  return tambah.length && out.includes('</head>') ? out.replace('</head>', () => tambah.join('\n') + '\n</head>') : out;
}
app.get(Object.keys(META), (q, r) => { if (NOINDEX.includes(q.path)) r.set('X-Robots-Tag', 'noindex'); r.type('html').send(halaman(q.path)); });
app.use('/api', (q, r) => r.status(404).json({ pesan: 'Endpoint tidak ditemukan.' }));
app.use((q, r) => r.status(404).set('X-Robots-Tag', 'noindex').type('html').send(halaman(null)));
// Penangan error terakhir: JSON rusak atau terlalu besar tidak lagi menampilkan tumpukan error mentah.
app.use((err, q, r, n) => {
  if (r.headersSent) return n(err);
  const besar = err && err.type === 'entity.too.large';
  if (!besar && !(err && err.status && err.status < 500)) console.error(err);
  r.status(besar ? 413 : (err && err.status && err.status < 500 ? err.status : 500)).json({ pesan: besar ? 'Ukuran data terlalu besar.' : (err && err.status && err.status < 500 ? 'Permintaan tidak valid.' : 'Terjadi kesalahan server.') });
});
app.listen(process.env.PORT || 3000, () => console.log('Karua Barbershop berjalan di ' + SITE));