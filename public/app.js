const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => 'Rp' + Number(n).toLocaleString('id-ID');
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
let D = {}, U = null, csrf = '';
const maxTgl = () => new Date(Date.now() + 60 * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10); // batas booking 60 hari (sama dengan server)
// Tujuan setelah login (?next=/booking). Hanya path internal yang diterima.
const lanjut = () => { const x = new URLSearchParams(location.search).get('next') || ''; return /^\/[a-z0-9\-/]*(\?[\w=&%.\-]*)?$/i.test(x) && !x.startsWith('//') ? x : '/dashboard'; };
// Aturan promo jam 12.00-16.00; harus sama dengan promo.js di server. Server tetap yang menentukan nominal akhir.
const promoHitung = (l, jam) => { const a = D.promoAturan || {}, h = l && l.harga ? +l.harga : 0;
  const ok = h && a.potongan > 0 && (l.kategori || 'Rambut') === 'Rambut' && /^\d{2}:\d{2}$/.test(jam || '') && jam >= a.mulai && jam < a.selesai;
  const p = ok ? Math.min(a.potongan, Math.floor(h / 2)) : 0; return { harga: h, potongan: p, bayar: h - p }; };

async function api(u, m = 'GET', b) {
  const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: b ? JSON.stringify(b) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.pesan || 'Terjadi kesalahan');
  return d;
}
const toast = t => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 3200); };
const opt = (a, sel) => a.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const ph = (src, ikon, alt = '') => `<div class="ph">${src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async">` : ikon}</div>`;
const uiIcon = (name, size = 22) => {
  const icons = {
    chair: '<path d="M7 10V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v5M5 10h14l1 5H4l1-5ZM7 15v6M17 15v6"/>',
    massage: '<circle cx="12" cy="5" r="2"/><path d="m8 11 4-2 4 2M8 11l-2 5 4 2 2 3 2-3 4-2-2-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    mapPin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    camera: '<path d="M14 5h-4L8 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4l-2-2Z"/><circle cx="12" cy="13" r="3"/>',
    alert: '<path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    sparkles: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3ZM19 14l1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8.1 8.1 12.8 12.8M8.1 15.9 20.9 3.1"/>',
    tag: '<path d="M20.6 13.4 11 3.8H4v7l9.6 9.6a2 2 0 0 0 2.8 0l4.2-4.2a2 2 0 0 0 0-2.8Z"/><circle cx="7.5" cy="7.5" r="1"/>',
    note: '<path d="M8 3h8l4 4v14H4V3h4Z"/><path d="M8 12h8M8 16h8M16 3v5h4"/>'
  };
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.scissors}</svg>`;
};
const hargaTxt = l => l.harga ? rp(l.harga) : esc(l.keterangan);

// ---------- komponen bersama ----------
const promoCards = () => D.promo.map(p => `<div class="card"><h3>${uiIcon('tag', 18)} ${esc(p.judul)}</h3><p class="mut">${esc(p.deskripsi)}</p></div>`).join('');
const layananCards = () => D.layanan.map(l => `<div class="card"><h3>${esc(l.nama)}</h3><p class="price">${hargaTxt(l)}</p>${l.harga && l.keterangan ? `<p class="mut">${esc(l.keterangan)}</p>` : ''}</div>`).join('');
const capsterCards = () => D.capster.map(c => `<div class="card">${ph(c.foto, uiIcon('scissors', 34), 'Capster ' + c.nama + ' – Karua Barbershop Makassar')}<h3>${esc(c.nama)}</h3><p><b>Keahlian:</b> ${esc(c.keahlian)}</p><p class="mut">${esc(c.pengalaman)}</p><br><a class="btn s" href="/booking?capster=${c.id}" data-l>Booking Capster Ini</a></div>`).join('');
const galeriCards = list => list.map(g => `<div class="card gallery-card" data-act="lb" data-src="${esc(g.foto)}" data-alt="${esc(g.judul)}" title="Lihat foto ${esc(g.judul)}">${ph(g.foto, uiIcon('scissors', 34), g.judul + (g.kategori ? ' – gaya ' + g.kategori : '') + ' di Karua Barbershop Makassar')}<div class="gallery-card-info"><b>${esc(g.judul)}</b>${g.kategori ? `<span class="st">${esc(g.kategori)}</span>` : ''}</div></div>`).join('');
const bRow = (b, aksi = '') => `<tr><td>${esc(b.kode)}</td><td>${esc(b.tanggal)} ${esc(b.jam)}</td><td>${esc(b.nama_pelanggan)}</td><td>${esc(b.layanan)}<br><small class="mut">${esc(b.capster)}</small>${b.catatan ? `<br><small>${uiIcon('note', 14)} ${esc(b.catatan)}</small>` : ''}${b.id_tryon && U && U.peran !== 'pelanggan' ? `<br><button class="btn s o" data-act="lihattryon" data-id="${b.id_tryon}">Lihat Model Pilihan</button>` : ''}</td><td><span class="st ${esc(b.status)}">${esc(b.status)}</span></td><td>${aksi}</td></tr>`;
const bTable = (rows, aksi) => `<div class="tw"><table><tr><th>Kode</th><th>Jadwal</th><th>Pelanggan</th><th>Layanan / Capster</th><th>Status</th><th></th></tr>${rows.length ? rows.map(b => bRow(b, aksi ? aksi(b) : '')).join('') : '<tr><td colspan="6" class="mut">Belum Ada Booking.</td></tr>'}</table></div>`;

// ---------- halaman ----------
const P = {}, A = {};
let dashTabAktif = '';

// ---------- KARUA DASHBOARD COMPONENTS ----------
const dashIcons = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  payment: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M7 15h3"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6M23 11h-6"/>',
  settings: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8.1 8.1 12.8 12.8M8.1 15.9 20.9 3.1"/>',
  chart: '<path d="M3 3v18h18M8 16v-4M13 16V7M18 16v-7"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>'
};

const dashIcon = (name, size = 19) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dashIcons[name] || dashIcons.overview}</svg>`;

const dashMenu = role => {
  const menus = {
    admin: [
      ['overview', 'Ringkasan', 'ringkasan'],
      ['calendar', 'Booking & Jadwal', 'booking'],
      ['payment', 'Pembayaran', 'pembayaran'],
      ['history', 'Riwayat Transaksi', 'transaksi'],
      ['chart', 'Laporan', 'laporan'],
      ['users', 'Kelola Konten', 'konten'],
      ['settings', 'Pengaturan', 'pengaturan'],
      ['users', 'Akun Staf', 'staf'],
      ['users', 'Email Marketing', 'email'],
      ['settings', 'Pengaturan Akun', 'akun']
    ],
    kasir: [
      ['calendar', 'Booking Hari Ini', 'booking'],
      ['payment', 'Pembayaran', 'pembayaran'],
      ['history', 'Riwayat Transaksi', 'transaksi'],
      ['settings', 'Pengaturan Akun', 'akun']
    ],
    capster: [
      ['overview', 'Ringkasan', 'ringkasan'],
      ['calendar', 'Jadwal Saya', 'jadwal'],
      ['settings', 'Pengaturan Akun', 'akun']
    ],
    pelanggan: [
      ['overview', 'Ringkasan', 'ringkasan'],
      ['calendar', 'Booking Saya', 'booking'],
      ['payment', 'Pembayaran', 'pembayaran'],
      ['history', 'Riwayat Booking', 'riwayat'],
      ['scissors', 'AI Try-On', 'tryon'],
      ['settings', 'Pengaturan Akun', 'akun']
    ]
  };

  return menus[role] || [];
};

const keunggulanHtml = () => [['scissors', 'Pelayanan capster', 'Dua capster kami melayani dari konsultasi gaya sampai styling akhir. Hasil kerjanya bisa kamu lihat langsung di galeri.'],
  ['chair', 'Tempat yang nyaman', 'Nyaman untuk yang sedang dicukur maupun yang menunggu giliran.'],
  ['massage', 'Paket lengkap dengan pijat', 'Cukur, cuci, styling, lalu pijat. Paket favorit pelanggan; ada yang sampai hampir tertidur.'],
  ['clock', 'Booking Tanpa Antre', 'Lihat capster dan jam yang kosong, pilih sendiri, lalu datang sesuai jadwal.']]
  .map(([i, j, t]) => `<div class="card"><h3>${uiIcon(i, 20)} ${j}</h3><p class="mut">${t}</p></div>`).join('');
const caraBooking = () => [['Pilih Layanan', 'Cukur, cukur dan cuci, paket dengan pijat, creambath, atau warna rambut.'],
  ['Pilih Capster, Tanggal, dan Jam', 'Hanya jam yang masih kosong yang bisa dipilih, jadi jadwal tidak bentrok.'],
  ['Coba Gaya Rambut dengan AI (Opsional)', 'Lihat gaya yang cocok lewat Virtual Try-On, lalu tulis di catatan booking.'],
  ['Bayar dan Simpan Kode Booking', D.bayarOnline ? 'Bayar QRIS atau bayar di tempat. Tunjukkan kode booking ke kasir saat datang.' : 'Bayar di tempat. Tunjukkan kode booking ke kasir saat datang.']]
  .map(([j, t], i) => `<div class="card"><h3>${i + 1}. ${j}</h3><p class="mut">${t}</p></div>`).join('');
const lokasiHtml = () => { const s = D.pengaturan || {}, q = encodeURIComponent('Karua Barbershop ' + (s.alamat || 'Jl. Sultan Alauddin 2 No. 5, Makassar')),
    ext = (href, t, kelas = '') => href ? `<a ${kelas ? `class="${kelas}" ` : ''}href="${esc(href)}" target="_blank" rel="noopener">${t}</a>` : '';
  return `<div class="grid"><div class="card"><h3>${uiIcon('mapPin', 20)} Karua Barbershop</h3><p>${esc(s.alamat)}</p><p><b>Jam buka:</b> setiap hari, 10.00–22.00</p>
<p class="row">${ext(s.maps, 'Buka di Google Maps', 'btn')}${ext(s.wa && 'https://wa.me/' + s.wa, 'Chat WhatsApp', 'btn o')}</p>
<p class="mut">Ikuti kami di ${ext(s.ig, 'Instagram')} dan ${ext(s.tiktok, 'TikTok')}</p></div>
<div class="card" style="padding:0;overflow:hidden"><iframe title="Peta lokasi Karua Barbershop Makassar" src="https://www.google.com/maps?q=${q}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" style="border:0;width:100%;min-height:300px;display:block"></iframe></div></div>`; };
P['/'] = () => `<section class="hero"><span class="badge">Barbershop Premium · Makassar</span>
<h1>More than <br>just a haircut.</h1><p>Pilih capster, pilih jam, dan coba model rambut virtual sebelum datang. Buka setiap hari pukul 10.00–22.00.</p>
<div class="row"><a class="btn" href="/booking" data-l>Booking Sekarang</a><a class="btn o" href="/virtual-tryon" data-l>AI Try-On</a></div></section>
<section class="strip" aria-label="Hasil potongan Karua Barbershop"><div class="strip-in"><figure><img src="/img/karya-1.jpg" alt="Hasil potongan fade dengan gaya pompadour di Karua Barbershop Makassar" loading="lazy"></figure><figure><img src="/img/karya-2.jpg" alt="Hasil potongan rapi side part di Karua Barbershop Makassar" loading="lazy"></figure><figure><img src="/img/karya-3.jpg" alt="Hasil potongan skin fade di Karua Barbershop Makassar" loading="lazy"></figure><figure><img src="/img/karya-4.jpg" alt="Hasil potongan crop dengan fade di Karua Barbershop Makassar" loading="lazy"></figure></div></section>
<section class="wrap"><h2>Kenapa Karua Barbershop</h2><div class="grid">${keunggulanHtml()}</div></section>
<section class="wrap" style="padding-top:0"><h2>Layanan &amp; harga</h2><div class="grid">${layananCards()}</div><p><a href="/layanan" data-l>Lihat harga, promo &amp; produk →</a></p></section>

<section class="wrap" style="padding-top:0"><h2>Hasil Potongan</h2><div class="grid">${galeriCards(D.galeri.slice(0, 3))}</div><p><a href="/galeri" data-l>Lihat Semua →</a></p></section>
<section class="wrap" style="padding-top:0"><h2>Capster kami</h2><div class="grid">${capsterCards()}</div></section>
<section class="wrap" style="padding-top:0"><h2>Cara Booking</h2><div class="grid">${caraBooking()}</div><p><a class="btn" href="/booking" data-l>Mulai Booking</a></p></section>
<section class="wrap" style="padding-top:0"><h2>Lokasi &amp; jam operasional</h2>${lokasiHtml()}</section>`;

P['/layanan'] = () => `<section class="wrap"><h1>Harga &amp; Layanan</h1><p class="mut">Barbershop Makassar dengan layanan cukur, perawatan, dan pijat.</p>
<div class="grid">${layananCards()}</div>
<h2 style="margin-top:36px">Produk</h2><p class="mut">Informasi produk yang dijual di tempat (bukan toko online).</p>
<div class="grid">${D.produk.map(p => `<div class="card"><h3>${esc(p.nama)}</h3><p class="mut">${esc(p.deskripsi)}</p></div>`).join('')}</div></section>`;

let kat = 'Semua';
P['/galeri'] = () => { const data = D.galeri || [], ks = ['Semua', ...new Set(data.map(g => g.kategori).filter(Boolean))], hasil = data.filter(g => kat === 'Semua' || g.kategori === kat);
  return `<section class="wrap gallery-page"><header class="gallery-intro"><span class="gallery-eyebrow">KARUA BARBERSHOP · MAKASSAR</span><h1>Galeri Hasil Potongan</h1><p>Temukan inspirasi gaya rambut dari hasil karya capster Karua Barbershop.</p><div class="gallery-total">${hasil.length} ${hasil.length === 1 ? 'Foto' : 'Foto'} ditampilkan</div></header>
  <div class="chips gallery-filters" aria-label="Filter kategori galeri">${ks.map(k => `<button type="button" class="chip ${k === kat ? 'on' : ''}" data-act="kat" data-k="${esc(k)}" aria-pressed="${k === kat}">${esc(k)}</button>`).join('')}</div>
  <div class="grid gallery-grid">${hasil.length ? galeriCards(hasil) : '<p class="gallery-empty">Belum ada foto untuk kategori ini.</p>'}</div></section>`; };
P['/capster'] = () => `<section class="wrap"><h1>Profil Capster</h1><div class="grid">${capsterCards()}</div></section>`;

// --- Try-on ---
// --- Virtual Try-On AI (Hugging Face Gradio) ---
let VTO = { dataUrl: '', style: '', result: null, busy: false, error: '', history: [] };

const vtoName = slug => ((D.vto || []).find(s => s.slug === slug) || {}).nama || slug;

const vtoStylesHtml = () => (D.vto || []).map(s => `<button type="button" class="vto-style${VTO.style === s.slug ? ' on' : ''}" data-act="vto-style" data-slug="${esc(s.slug)}" title="${esc(s.deskripsi)}">
  <span class="vto-style-img"><img src="${esc(s.gambar)}" alt="${esc(s.nama)}" loading="lazy"><span class="vto-check">✓</span></span>
  <b>${esc(s.nama)}</b><span>${esc(s.deskripsi)}</span></button>`).join('');

const vtoPreviewHtml = () => `<div class="vto-drop${VTO.dataUrl ? ' has-img' : ''}" id="vtoDrop">
  ${VTO.dataUrl ? `<img src="${VTO.dataUrl}" alt="Pratinjau foto kamu">` : `<div class="vto-drop-inner"><span class="vto-drop-ico">${uiIcon("camera", 28)}</span><b>Unggah foto wajah</b><span>atau tarik &amp; lepas file ke sini</span></div>`}
  <input type="file" id="vtoFile" accept="image/jpeg,image/png">
  ${VTO.dataUrl ? '<span class="vto-drop-edit">Ganti Foto</span>' : ''}</div>`;

const vtoResultHtml = () => {
  if (VTO.busy) return `<div class="vto-loading"><div class="vto-spin"></div><div class="vto-load-bar"><i></i></div><b>AI sedang memproses…</b><p>Biasanya 10–60 detik. Jangan tutup halaman ini.</p></div>`;
  if (VTO.error) return `<div class="vto-error"><span>${uiIcon("alert", 22)}</span><b>Belum berhasil</b><p>${esc(VTO.error)}</p><button class="btn o" data-act="vto-generate">Coba Lagi</button></div>`;
  if (!VTO.result) return `<div class="vto-result-empty"><span>${uiIcon("sparkles", 24)}</span><b>Hasil AI Muncul di Sini</b><p>Unggah foto, pilih gaya, lalu tekan “Coba gaya ini”.</p></div>`;
  const r = VTO.result;
  return `<div class="vto-result-head"><div><span class="vto-kicker">Hasil AI</span><h3>${esc(r.gaya_nama)}</h3></div><span class="vto-provider">${r.provider === 'gemini' ? 'Gemini AI' : r.provider === 'qwen' ? 'Qwen Image Edit' : r.provider === 'fallback' ? 'Model AI alternatif' : 'HairFastGAN'}</span></div>
  ${r.catatan ? `<p class="vto-note">${esc(r.catatan)}</p>` : ''}
  <div class="vto-compare">
    <img class="vto-before" src="${VTO.dataUrl}" alt="Sebelum">
    <img class="vto-after" id="vtoAfter" src="${r.url}" alt="Sesudah">
    <div class="vto-divider" id="vtoDivider"></div>
    <span class="vto-tag before">Sebelum</span><span class="vto-tag after">Sesudah</span>
    <input type="range" id="vtoRange" min="0" max="100" value="50" aria-label="Geser untuk membandingkan sebelum dan sesudah">
  </div>
  <p class="vto-hint">Geser slider untuk membandingkan. Hasil AI bersifat ilustrasi; capster akan menyesuaikan dengan struktur rambutmu.</p>
  <div class="vto-actions">
    <a class="btn" href="/booking?gaya=${encodeURIComponent(r.gaya)}" data-l>Booking Gaya Ini</a>
    <a class="btn o" href="${r.url}?download=1" download>Unduh</a>
    <button class="btn o" data-act="vto-generate">Coba Lagi</button>
  </div>`;
};

const vtoHistoryHtml = () => {
  if (!U) return `<p class="vto-empty">Masuk atau daftar untuk menyimpan dan melihat riwayat hasil AI kamu.</p>`;
  if (!VTO.history.length) return `<p class="vto-empty">Belum ada hasil. Hasil yang kamu buat akan muncul di sini.</p>`;
  return `<div class="vto-history">${VTO.history.map(h => `<button type="button" class="vto-hist" data-act="vto-open" data-id="${h.id}" ${h.status !== 'selesai' ? 'disabled' : ''}>
    ${h.gambar ? `<img src="${esc(h.gambar)}" alt="Hasil ${esc(vtoName(h.gaya))}" loading="lazy">` : `<span class="vto-hist-ph">${h.status === 'gagal' ? '✕' : '…'}</span>`}
    <b>${esc(vtoName(h.gaya))}</b><small>${esc(String(h.created_at || '').slice(0, 16).replace('T', ' '))} · ${esc(h.status)}</small></button>`).join('')}</div>`;
};

function vtoSyncButton() {
  const b = $('#vtoGo'); if (!b) return;
  b.disabled = VTO.busy || !U || !VTO.dataUrl || !VTO.style;
  b.innerHTML = VTO.busy ? 'Memproses…' : `${uiIcon('sparkles', 18)} Coba Gaya Ini`;
}

function vtoWireCompare() {
  const range = $('#vtoRange'); if (!range) return;
  const after = $('#vtoAfter'), divider = $('#vtoDivider');
  const sync = () => { const v = +range.value; if (after) after.style.clipPath = `inset(0 0 0 ${v}%)`; if (divider) divider.style.left = v + '%'; };
  range.oninput = sync; sync();
}

function vtoRenderResult() {
  const box = $('#vtoResult'); if (box) box.innerHTML = vtoResultHtml();
  vtoWireCompare(); vtoSyncButton();
}

function vtoRenderPreview() {
  const drop = $('#vtoDrop'); if (!drop) return;
  drop.outerHTML = vtoPreviewHtml(); vtoWireDrop();
}

async function vtoLoadHistory() {
  if (!U) return;
  try { VTO.history = await api('/api/vto/riwayat'); } catch { VTO.history = []; }
  const box = $('#vtoHistory'); if (box) box.innerHTML = vtoHistoryHtml();
}

function vtoCompress(file) {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png'].includes(file.type)) return reject(new Error('Gunakan foto JPG atau PNG.'));
    if (file.size > 15e6) return reject(new Error('Ukuran file maksimal 15 MB.'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
      if (Math.min(w, h) < 256) { URL.revokeObjectURL(url); return reject(new Error('Foto terlalu kecil. Gunakan minimal 256 × 256 piksel.')); }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      let dataUrl = c.toDataURL('image/jpeg', 0.86);
      if (dataUrl.length > 2.6e6) dataUrl = c.toDataURL('image/jpeg', 0.72);
      if (dataUrl.length > 2.6e6) dataUrl = c.toDataURL('image/jpeg', 0.6);
      resolve(dataUrl);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File tidak dapat dibaca sebagai gambar.')); };
    img.src = url;
  });
}

async function vtoPick(file) {
  try {
    VTO.dataUrl = await vtoCompress(file);
    VTO.result = null; VTO.error = '';
    vtoRenderPreview(); vtoRenderResult();
    toast('Foto siap. Sekarang pilih gaya rambut.');
  } catch (e) { toast(e.message); }
}

function vtoWireDrop() {
  const drop = $('#vtoDrop'), file = $('#vtoFile'); if (!drop || !file) return;
  file.onchange = e => { const f = e.target.files && e.target.files[0]; if (f) vtoPick(f); file.value = ''; };
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('drag'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) vtoPick(f); });
}

async function vtoGenerate() {
  if (!U) { toast('Masuk atau daftar dulu untuk memakai AI Try-On.'); return go('/masuk?next=/virtual-tryon'); }
  if (!VTO.dataUrl) return toast('Unggah Foto Wajah Dahulu.');
  if (!VTO.style) return toast('Pilih Gaya Rambut Dahulu.');
  if (VTO.busy) return;
  VTO.busy = true; VTO.error = ''; VTO.result = null;
  vtoRenderResult();
  try {
    VTO.result = await api('/api/vto/generate', 'POST', { gaya: VTO.style, gambar: VTO.dataUrl });
    toast('Hasil AI Siap.');
    vtoLoadHistory();
  } catch (e) {
    VTO.error = e.message;
  } finally {
    VTO.busy = false;
    vtoRenderResult();
  }
}

P['/virtual-tryon'] = () => {
  if (U && U.peran !== 'pelanggan') {
    history.replaceState(0, '', '/dashboard');
    return P['/dashboard']();
  }
  return `<section class="vto-hero">
  <span class="vto-badge">AI Virtual Try-On</span>
  <h1>Coba gaya rambut <em>sebelum</em> duduk di kursi.</h1>
  <p>Unggah satu foto wajah, pilih dari 12 gaya rambut, lalu lihat pratinjau AI dalam hitungan detik. Foto aslimu tidak disimpan permanen di server kami; foto dikirim ke layanan AI Hugging Face hanya untuk membuat hasil ini.</p>
</section>
<section class="vto-wrap">
  <div class="vto-grid">
    <div class="vto-col">
      <div class="vto-panel">
        <div class="vto-step"><span>1</span><div><h2>Foto wajah</h2><p>Menghadap kamera, pencahayaan cukup, tanpa penutup kepala.</p></div></div>
        ${vtoPreviewHtml()}
        <p class="vto-hint">JPG/PNG · otomatis dikompres ke 1024 px · foto asli tidak disimpan di server kami</p>
      </div>
      <div class="vto-panel">
        <div class="vto-step"><span>2</span><div><h2>Pilih gaya</h2><p>Ketuk salah satu dari 12 gaya rambut pria.</p></div></div>
        <div class="vto-styles" id="vtoStyles">${vtoStylesHtml()}</div>
      </div>
    </div>
    <div class="vto-col">
      <div class="vto-panel vto-sticky">
        <div class="vto-step"><span>3</span><div><h2>Hasil AI</h2><p>Bandingkan sebelum &amp; sesudah.</p></div></div>
        <div id="vtoResult">${vtoResultHtml()}</div>
        <button class="btn vto-generate" id="vtoGo" data-act="vto-generate">${uiIcon('sparkles', 18)} Coba Gaya Ini</button>
        ${U ? '' : '<p class="vto-hint">Masuk atau daftar gratis untuk memakai AI Try-On dan menyimpan riwayat.</p>'}
      </div>
    </div>
  </div>
  <div class="vto-panel vto-history-panel">
    <div class="vto-step"><span>↺</span><div><h2>Riwayat hasil</h2><p>Hanya kamu yang dapat melihat hasil ini.</p></div></div>
    <div id="vtoHistory">${vtoHistoryHtml()}</div>
  </div>
</section>`;
};
A['/virtual-tryon'] = () => { vtoWireDrop(); vtoRenderResult(); if (U) vtoLoadHistory(); };

// --- Booking (desain Figma: 3 langkah + ringkasan "Kunjunganmu") ---
let BK = { lid: '', kat: 'Semua', jam: '' };
const tglPanjang = t => new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const jamTxt = j => String(j).replace(':', '.');
const svcCards = () => D.layanan.filter(l => BK.kat === 'Semua' || (l.kategori || 'Rambut') === BK.kat).map(l =>
  `<button type="button" class="svc${String(l.id) === String(BK.lid) ? ' on' : ''}" data-act="svc" data-id="${l.id}" aria-pressed="${String(l.id) === String(BK.lid)}"><span class="kick">${esc(l.kategori || 'Rambut')}</span><h3>${esc(l.nama)}</h3>${l.keterangan ? `<p class="mut">${esc(l.keterangan)}</p>` : ''}<p class="svc-p"><b>${l.harga ? rp(l.harga) : 'Harga menyesuaikan'}</b>${l.durasi ? `<small class="mut">± ${l.durasi} menit</small>` : ''}</p></button>`).join('') || '<p class="mut">Belum ada layanan.</p>';
function bkSummary() {
  const box = $('#sum'); if (!box) return;
  const l = D.layanan.find(x => String(x.id) === String(BK.lid)), cs = D.capster.find(x => String(x.id) === String($('#bc').value)), tgl = $('#bt').value, hp = promoHitung(l, BK.jam);
  box.innerHTML = `<h2>Kunjunganmu</h2><span class="st">Menunggu</span><p class="sum-l"><b>${l ? esc(l.nama) : 'Pilih Layanan dulu'}</b></p>
<p class="mut sum-d">${tgl ? esc(tglPanjang(tgl)) : '–'}<br>${BK.jam ? jamTxt(BK.jam) : 'Pilih jam'}${l && l.durasi ? ' · ± ' + l.durasi + ' menit' : ''}<br>Capster: ${cs ? esc(cs.nama) : '–'}</p>
<div class="sum-t"><span>Total</span><b>${l ? (l.harga ? (hp.potongan ? `<s class="mut">${rp(hp.harga)}</s> ${rp(hp.bayar)}` : rp(l.harga)) : 'Menyesuaikan') : '–'}</b></div>
${hp.potongan ? `<p class="mut sum-n">Promo jam ${jamTxt(D.promoAturan.mulai)}–${jamTxt(D.promoAturan.selesai)}: potongan ${rp(hp.potongan)} sudah diterapkan.</p>` : ''}
<button class="btn" form="bkform" ${U ? '' : 'disabled'}>Lanjutkan Booking</button>
<p class="mut sum-n">${D.bayarOnline ? 'Booking dikonfirmasi kasir, atau otomatis setelah pembayaran online berhasil.' : 'Booking dikonfirmasi oleh kasir.'}</p>`;
  const stage = !BK.lid ? 1 : !BK.jam ? 2 : 3;
  document.querySelectorAll('.bk-steps span').forEach((e, i) => e.classList.toggle('on', i + 1 === stage));
}
P['/booking'] = async () => {
  if (U && U.peran !== 'pelanggan') {
    history.replaceState(0, '', '/dashboard');
    return P['/dashboard']();
  }
  const q = new URLSearchParams(location.search);
  BK = { lid: D.layanan.some(l => String(l.id) === q.get('layanan')) ? q.get('layanan') : '', kat: 'Semua', jam: '' };
  let to = []; if (U && U.peran === 'pelanggan') try { to = await api('/api/tryon'); } catch {}
  const gayaRef = q.get('gaya') ? (D.vto || []).find(s => s.slug === q.get('gaya')) : null;
  const catatanRef = gayaRef ? 'Acuan gaya: ' + gayaRef.nama : '';
  const kats = ['Semua', ...new Set(D.layanan.map(l => l.kategori || 'Rambut'))];
  return `<section class="bk-hero"><div class="wrap"><p class="eyebrow">Booking / Karua Barbershop Makassar</p><h1>Waktunya tampil<br>lebih berkarakter.</h1>
<p class="mut">Pilih Layanan, tentukan jadwal, dan biarkan kami merapikan harimu.</p>
<div class="bk-steps"><span class="on"><i>01</i> Layanan</span><span><i>02</i> Jadwal</span><span><i>03</i> Konfirmasi</span></div></div></section>
<section class="wrap bk-layout"><div class="bk-main">${U ? '' : '<p class="note"><b>Masuk dulu</b>Silakan <a href="/masuk?next=${encodeURIComponent(location.pathname + location.search)}" data-l>masuk atau daftar</a> agar booking tersimpan di dashboard.</p>'}
${gayaRef ? `<div class="note"><img src="${esc(gayaRef.gambar)}" alt="" style="width:54px;height:54px;object-fit:cover;border-radius:10px;float:left;margin:0 12px 4px 0"><b>Gaya acuan: ${esc(gayaRef.nama)}</b>Catatan booking sudah diisi otomatis. Tunjukkan referensi ini ke capster saat datang.</div>` : ''}
<form id="bkform" data-form="booking"><input type="hidden" name="id_layanan" value="${esc(BK.lid)}"><input type="hidden" name="jam">
<h2 class="sec">01 / Pilih Layanan</h2><div class="chips" id="bkcats">${kats.map(k => `<button type="button" class="chip ${k === 'Semua' ? 'on' : ''}" data-act="bkkat" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
<div class="svc-list" id="svcs">${svcCards()}</div>
<h2 class="sec">02 / Tentukan jadwal</h2>
<div class="row2"><label>Tanggal kunjungan<input type="date" id="bt" name="tanggal" min="${today()}" max="${maxTgl()}" value="${today()}" required></label>
<label>Pilih capster<select name="id_capster" id="bc" required>${opt(D.capster.map(c => [c.id, c.nama]), q.get('capster'))}</select></label></div>
<div class="bk-jam"><small class="mut">Jam Tersedia</small><div id="slots" class="slots"></div><small class="mut">Dicoret = terisi · Gold = pilihanmu · Buka 10.00–22.00</small></div>
<label>Nama lengkap<input name="nama_pelanggan" maxlength="80" placeholder="Masukkan nama lengkap" value="${esc(U && U.peran === 'pelanggan' ? U.nama : '')}" ${U ? (U.peran === 'pelanggan' ? 'readonly' : 'required') : 'disabled'}></label>
<label>Catatan untuk capster (opsional)<input name="catatan" maxlength="300" value="${esc(catatanRef)}" placeholder="mis. fade tipis di samping, atas dirapikan"></label>
${to.length ? `<div><small class="mut">Acuan Model dari Hasil Try-On (Opsional)</small><div class="thumbs" id="acuan">${to.map(x => `<img src="${x.gambar}" alt="Try-on" data-act="acuan" data-id="${x.id}" style="cursor:pointer">`).join('')}</div></div><input type="hidden" name="id_tryon">` : ''}
</form>
<p class="note"><b>Sebelum datang</b>Datang 10 menit lebih awal. Perlu mengubah jadwal? Hubungi kami melalui WhatsApp.</p><div id="hasil"></div></div>
<aside class="bk-sum card" id="sum"></aside></section>
<section class="wrap" style="padding-top:0"><h2>Cek Status Booking</h2><form class="form" data-form="cek"><label>Kode booking<input name="kode" placeholder="KA-XXXXXX" required></label><button class="btn o">Cek</button></form><div id="cekhasil"></div></section>`; };
A['/booking'] = () => { const load = async () => { const s = $('#slots'); s.innerHTML = '<span class="mut">Memuat…</span>'; BK.jam = ''; $('[name=jam]').value = ''; bkSummary();
  try { const d = await api(`/api/slot?capster=${$('#bc').value}&tanggal=${$('#bt').value}`);
    s.innerHTML = d.libur ? '<span class="mut">Capster libur pada tanggal ini. Coba tanggal atau capster lain.</span>' : d.jam.map(x => `<button type="button" class="slot" data-act="jam" data-j="${x.jam}" ${x.kosong ? '' : 'disabled'}>${jamTxt(x.jam)}</button>`).join('');
  } catch (e) { s.innerHTML = `<span class="mut">${esc(e.message)}</span>`; } };
  $('#bc').onchange = $('#bt').onchange = load; load(); };

// --- Login ---
let daftar = false;
P['/masuk'] = () => `<section class="wrap"><div class="card form" style="margin:auto"><h1 style="font-size:30px">${daftar ? 'Daftar Pelanggan' : 'Masuk'}</h1>
<form class="form" data-form="${daftar ? 'daftar' : 'masuk'}">${daftar ? '<label>Nama<input name="nama" required maxlength="80"></label><label>Nomor HP<input name="hp" required inputmode="tel" placeholder="08xxxxxxxxxx"></label>' : ''}
<label>Email<input name="email" type="email" required></label><label>Password${daftar ? ' (min. 8 karakter)' : ''}<input name="password" type="password" required minlength="${daftar ? 8 : 1}"></label>
<button class="btn">${daftar ? 'Daftar' : 'Masuk'}</button></form>${D.firebase ? '<p class="mut" style="text-align:center">atau</p><button type="button" class="btn o" data-act="fblogin">Lanjutkan dengan Google</button>' : '<div id="gbtn"></div>'}
<button class="btn o" data-act="swap">${daftar ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}</button></div></section>`;
// --- Login Google lewat Firebase Authentication ---
// SDK dimuat saat halaman Masuk dibuka (bukan saat tombol ditekan) supaya popup langsung terbuka
// dari klik pengguna dan tidak diblokir browser.
const FB = { auth: null, lib: null, loading: null };
function fbMuat() {
  if (!D.firebase) return Promise.resolve();
  FB.loading ??= (async () => {
    const V = 'https://www.gstatic.com/firebasejs/10.14.1/';
    const [{ initializeApp }, lib] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-auth.js')]);
    FB.lib = lib; FB.auth = lib.getAuth(initializeApp(D.firebase));
  })().catch(e => { FB.loading = null; throw e; });
  return FB.loading;
}
const FB_ERR = { 'auth/popup-closed-by-user': 'Login dibatalkan.', 'auth/cancelled-popup-request': 'Login dibatalkan.', 'auth/popup-blocked': 'Popup diblokir browser. Izinkan popup untuk situs ini.',
  'auth/unauthorized-domain': 'Domain ini belum diizinkan di Firebase (Authentication > Settings > Authorized domains).', 'auth/operation-not-allowed': 'Login Google belum diaktifkan di Firebase (Authentication > Sign-in method).',
  'auth/network-request-failed': 'Jaringan bermasalah. Periksa koneksi internet.' };
A['/masuk'] = () => { if (D.firebase) { fbMuat().catch(() => toast('Gagal memuat Firebase. Periksa koneksi internet lalu muat ulang.')); return; } if (!D.googleClientId) return;
  const init = () => { google.accounts.id.initialize({ client_id: D.googleClientId, callback: async r => { try { U = await api('/api/google', 'POST', { credential: r.credential }); await refreshCsrf(); nav(); go(lanjut()); } catch (e) { toast(e.message); } } });
    google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', text: 'continue_with' }); };
  if (window.google) return init(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = init; document.head.append(s); };

// --- Dashboard ---
const FLD = { layanan: [['nama', 'Nama'], ['harga', 'Harga (kosongkan jika menyesuaikan)'], ['keterangan', 'Keterangan'], ['kategori', 'Kategori (Rambut atau Perawatan)'], ['durasi', 'Perkiraan durasi (menit, opsional)']], promo: [['judul', 'Judul'], ['deskripsi', 'Deskripsi']],
  produk: [['nama', 'Nama'], ['deskripsi', 'Deskripsi']], galeri: [['judul', 'Judul'], ['kategori', 'Kategori'], ['foto', 'Foto (URL atau unggah)']],
  capster: [['nama', 'Nama'], ['keahlian', 'Keahlian'], ['pengalaman', 'Pengalaman'], ['foto', 'Foto (URL atau unggah)'], ['aktif', 'Aktif (1/0)']] };
const buktiBtn = x => x.status === 'berhasil' ? `<button class="btn s o" data-act="bukti" data-id="${x.id}">Bukti</button>` : '';
const aksiBuktiQris = x => {
  if (x.metode !== 'qris' || x.status !== 'menunggu' || x.status_bukti !== 'menunggu_verifikasi' || !x.bukti_qris) return '';
  return `<div class="qris-review-actions"><button type="button" class="btn s o" data-act="lihatBuktiQris" data-url="${esc(x.bukti_qris)}">Lihat Bukti</button>
    <button class="btn s" data-act="verifikasiQris" data-aksi="terima" data-id="${x.id}">Terima</button>
    <button class="btn s o" data-act="verifikasiQris" data-aksi="tolak" data-id="${x.id}">Tolak</button></div>`;
};
const labelStatus = s => ({
  berhasil: 'Berhasil',
  menunggu: 'Menunggu',
  batal: 'Dibatalkan',
  dibatalkan: 'Dibatalkan',
  menunggu_verifikasi: 'Menunggu Verifikasi',
  diterima: 'Diterima',
  ditolak: 'Ditolak'
}[s] || String(s || '').replaceAll('_', ' ').replace(/\\b\\w/g, x => x.toUpperCase()));

const badgePembayaran = x => {
  const status = x.metode === 'qris' && x.status_bukti && x.status_bukti !== 'belum_dikirim'
    ? (x.status_bukti === 'diterima' ? 'Berhasil · Diterima' : labelStatus(x.status_bukti))
    : labelStatus(x.status);
  const kelas = x.status === 'berhasil' || x.status_bukti === 'diterima'
    ? 'dikonfirmasi' : x.status === 'menunggu' ? 'menunggu' : 'batal';
  return `<span class="st payment-status ${kelas}">${esc(status)}</span>`;
};

const trxTable = (rows, bukti = false) => `<div class="tw"><table><tr><th>Waktu</th><th>Kode</th><th>Pelanggan / Layanan</th><th>Metode</th><th>Total</th><th>Status</th>${bukti ? '<th>Aksi</th>' : ''}</tr>${rows.length ? rows.map(x => `<tr><td>${esc((x.paid_at || x.created_at || '').slice(5, 16))}</td><td>${esc(x.kode_booking || x.kode_order)}</td><td>${esc(x.nama_pelanggan)}<br><small class="mut">${esc(x.layanan)}</small></td><td>${esc(x.metode)}${x.kembalian != null && x.metode === 'tunai' ? `<br><small class="mut">Kembali ${rp(x.kembalian)}</small>` : ''}</td><td>${rp(x.total)}</td><td>${badgePembayaran(x)}</td>${bukti ? `<td>${buktiBtn(x)}${aksiBuktiQris(x)}${x.metode === 'online' && x.status === 'menunggu' ? ` <button class="btn s o" data-act="sinkron" data-id="${x.id}">Cek Status</button>` : ''}</td>` : ''}</tr>`).join('') : `<tr><td colspan="${bukti ? 7 : 6}" class="mut">Belum Ada Transaksi.</td></tr>`}</table></div>`;
let rekapData = null;
const rekapBookingHtml = rb => { const st = ['menunggu', 'dikonfirmasi', 'selesai', 'batal'], cs = [...new Set(rb.rows.map(x => x.capster))];
  return `<h3 style="margin-top:18px">Rekap booking per capster · ${esc(rb.dari)} s/d ${esc(rb.sampai)}</h3><div class="tw"><table><tr><th>Capster</th>${st.map(x => `<th>${x}</th>`).join('')}<th>Total</th></tr>${cs.map(c => { const j = x => rb.rows.filter(r => r.capster === c && r.status === x).reduce((t, r) => t + r.jumlah, 0); return `<tr><td>${esc(c)}</td>${st.map(x => `<td>${j(x)}</td>`).join('')}<td>${st.reduce((t, x) => t + j(x), 0)}</td></tr>`; }).join('') || '<tr><td colspan="6" class="mut">Tidak ada booking pada periode ini.</td></tr>'}</table></div>`; };
const rekapHtml = (rk, tr, bukti = false) => `<h3>Rekap ${esc(rk.periode)} · ${esc(rk.dari)} s/d ${esc(rk.sampai)}</h3><div class="tw"><table><tr><th>${rk.periode === 'bulanan' ? 'Bulan' : 'Tanggal'}</th><th>Transaksi</th><th>Pemasukan</th></tr>${rk.rows.map(x => `<tr><td>${esc(x.periode)}</td><td>${x.jumlah}</td><td>${rp(x.omzet)}</td></tr>`).join('') || '<tr><td colspan="3" class="mut">Tidak ada transaksi berhasil.</td></tr>'}<tr><th>Total</th><th>${tr.ringkasan.jumlah}</th><th>${rp(tr.ringkasan.total)}</th></tr></table></div><h3 style="margin-top:18px">Riwayat transaksi</h3>${trxTable(tr.rows, bukti)}`;
const buktiHtml = x => { const baris = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`, kode = x.kode_booking || x.kode_order;
  return `<!doctype html><meta charset="utf-8"><title>Bukti pembayaran ${esc(kode)}</title><style>body{font:14px Inter,Arial,sans-serif;color:#1c1917;max-width:380px;margin:24px auto;padding:0 16px}h1{font-size:18px;margin:0}small{color:#666}table{width:100%;border-collapse:collapse}td{padding:4px 0;vertical-align:top}td:last-child{text-align:right}hr{border:0;border-top:1px dashed #999;margin:12px 0}.t td{font-weight:700;font-size:16px}.l{display:inline-block;border:2px solid #15803d;color:#15803d;padding:2px 10px;border-radius:6px;font-weight:700;margin-top:8px}button{margin-top:16px;padding:8px 14px}@media print{button{display:none}}</style>
<h1>Karua Barbershop</h1><small>${esc(x.alamat)}</small><hr><div class="l">LUNAS</div><hr><table>${baris('No. transaksi', esc(x.kode_order))}${x.kode_booking ? baris('Kode booking', esc(x.kode_booking)) : ''}${baris('Tanggal', esc((x.paid_at || x.created_at || '').slice(0, 16)))}${baris('Pelanggan', esc(x.nama_pelanggan))}${baris('Layanan', esc(x.layanan))}${baris('Metode', esc(x.metode))}${x.metode === 'tunai' && x.uang_diterima != null ? baris('Uang diterima', rp(x.uang_diterima)) + baris('Kembalian', rp(x.kembalian || 0)) : ''}</table><hr><table class="t">${baris('Total', rp(x.total))}</table><hr><small>Terima kasih sudah mempercayakan rambutmu kepada kami. Simpan bukti ini sebagai tanda pembayaran.</small><br><button id="cetak">Cetak / simpan PDF</button>`; };
function cetakRekap() { if (!rekapData) return toast('Tampilkan rekap dulu.'); const w = window.open('', '_blank'); if (!w) return toast('Izinkan pop-up untuk mencetak.');
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Rekap transaksi Karua Barbershop</title><style>body{font:13px Inter,Arial,sans-serif;color:#1c1917;padding:24px}table{width:100%;border-collapse:collapse;margin:8px 0}th,td{text-align:left;padding:6px;border-bottom:1px solid #ddd}h1{font-size:20px}</style><h1>Karua Barbershop – Rekap Transaksi</h1>${rekapHtml(rekapData.rk, rekapData.tr)}${rekapData.rb ? rekapBookingHtml(rekapData.rb) : ''}`);
  w.document.close(); w.focus(); w.print(); }
const kasirPanel = async () => { const tgl = kasirPanel.t || today(), [bk, lb, tr] = await Promise.all([api('/api/booking?tanggal=' + tgl), api('/api/libur'), api(`/api/transaksi?dari=${tgl}&sampai=${tgl}`)]);
  const msg = kasirPanel.msg; kasirPanel.msg = '';
  const online = tr.rows.filter(x => x.metode === 'online');
  const menunggu = online.filter(x => x.status === 'menunggu');
  const berhasil = online.filter(x => x.status === 'berhasil');
  const gagal = online.filter(x => ['gagal', 'kedaluwarsa'].includes(x.status));
  const nominal = rows => rows.reduce((sum, x) => sum + Number(x.total || 0), 0);
  const aksi = b => {
    const bayar = +b.dibayar ? '<span class="st dikonfirmasi">Lunas</span> ' : b.status !== 'batal' ? `<button class="btn s" data-act="isibayar" data-kode="${esc(b.kode)}">Catat Bayar</button> ` : '';
    const status = b.status === 'menunggu' ? ['dikonfirmasi', 'batal'] : b.status === 'dikonfirmasi' ? ['selesai', 'batal'] : [];
    const tombol = status.map(v => `<button class="btn s o" data-act="status" data-id="${b.id}" data-v="${v}">${v === 'dikonfirmasi' ? 'Konfirmasi' : v === 'selesai' ? 'Selesai' : 'Batal'}</button>`).join(' ');
    const jadwal = ['menunggu', 'dikonfirmasi'].includes(b.status) ? ` <button class="btn s o" data-act="ubah" data-id="${b.id}">Ubah Jadwal</button>` : '';
    return bayar + tombol + jadwal;
  };
  return `<section class="dash-view booking-panel" data-dash-view="booking"><div class="booking-panel-heading"><div><span class="admin-eyebrow">RESERVASI</span><h2>Booking & Jadwal</h2><p>Kelola jadwal dan status reservasi pelanggan.</p></div></div><label style="max-width:220px">Tanggal<input type="date" id="kt" value="${tgl}"></label><br>${bTable(bk, aksi)}
</section><section class="dash-view payment-panel" data-dash-view="pembayaran"><div class="booking-panel-heading"><div><span class="admin-eyebrow">KASIR</span><h2>Pembayaran di Tempat</h2><p>Catat pembayaran pelanggan secara langsung.</p></div></div>${msg ? `<p class="note"><b>Tercatat</b>${esc(msg)}</p>` : ''}
<form class="form" data-form="bayar"><label>Kode booking (kosongkan jika pelanggan datang langsung)<input name="kode_booking" placeholder="KA-XXXXXX"></label>
<label>Nama pelanggan (tanpa booking)<input name="nama_pelanggan" maxlength="80"></label><label>Layanan (tanpa booking)<select name="id_layanan">${opt(D.layanan.map(l => [l.id, l.nama + (l.harga ? ' – ' + rp(l.harga) : '')]))}</select></label>
<label>Total (hanya untuk layanan berharga menyesuaikan)<input name="total" type="number" min="0" inputmode="numeric"></label>
<label>Metode<select name="metode">${opt([['tunai', 'Tunai'], ['qris', 'QRIS']])}</select></label><label>Uang diterima (tunai)<input name="uang_diterima" type="number" min="0" inputmode="numeric"></label>
${D.promoAturan && D.promoAturan.potongan > 0 ? `<label><span><input type="checkbox" name="tanpa_promo" style="width:auto;margin-right:8px">Jangan terapkan potongan promo jam ${jamTxt(D.promoAturan.mulai)}–${jamTxt(D.promoAturan.selesai)}</span></label><p class="mut">Potongan ${rp(D.promoAturan.potongan)} diterapkan otomatis sesuai jam booking (atau jam sekarang bila tanpa booking) untuk layanan rambut berharga tetap.</p>` : ''}
<button class="btn">Catat Pembayaran</button></form>
</section><section class="dash-view transaction-panel" data-dash-view="transaksi"><div class="booking-panel-heading"><div><span class="admin-eyebrow">RIWAYAT KEUANGAN</span><h2>Riwayat Transaksi</h2><p>Catatan transaksi tanggal ${esc(tgl)}.</p></div></div><p class="mut">${tr.ringkasan.jumlah} transaksi berhasil · total <b>${rp(tr.ringkasan.total)}</b> (tunai ${rp(tr.ringkasan.tunai)}, QRIS ${rp(tr.ringkasan.qris)}, online ${rp(tr.ringkasan.online)})</p>
<div class="mut" style="display:flex;gap:18px;flex-wrap:wrap;margin:12px 0;padding:14px;border:1px solid #e5ded2;border-radius:10px">
  <span>Online Menunggu: <b>${menunggu.length}</b> · ${rp(nominal(menunggu))}</span>
  <span>Online Berhasil: <b>${berhasil.length}</b> · ${rp(nominal(berhasil))}</span>
  <span>Online Gagal/Kedaluwarsa: <b>${gagal.length}</b></span>
</div>${trxTable(tr.rows, true)}
</section><section class="dash-view booking-panel booking-create-panel" data-dash-view="booking"><div class="booking-panel-heading"><div><span class="admin-eyebrow">RESERVASI BARU</span><h2>Tambah Booking Langsung</h2><p>Buat reservasi untuk pelanggan yang datang langsung.</p></div></div><form class="form" data-form="manual"><label>Nama pelanggan<input name="nama_pelanggan" required></label>
<label>Layanan<select name="id_layanan">${opt(D.layanan.map(l => [l.id, l.nama]))}</select></label><label>Capster<select name="id_capster">${opt(D.capster.map(c => [c.id, c.nama]))}</select></label>
<label>Tanggal<input type="date" name="tanggal" min="${today()}" value="${tgl}" required></label><label>Jam<select name="jam">${opt(D.jam.map(j => [j, j]))}</select></label><button class="btn">Tambah</button></form>
<div class="booking-subsection"><h2>Hari Libur Capster</h2><p class="mut">Atur tanggal libur masing-masing capster.</p></div><form class="form" data-form="libur"><label>Capster<select name="id_capster">${opt(D.capster.map(c => [c.id, c.nama]))}</select></label><label>Tanggal<input type="date" name="tanggal" min="${today()}" required></label><button class="btn o">Tandai Libur</button></form>
<p>${lb.map(l => `<span class="st">${esc(l.nama)} · ${esc(l.tanggal)} <a href="#" data-act="hapuslibur" data-c="${l.id_capster}" data-t="${esc(l.tanggal)}">✕</a></span> `).join('')}</p></section>`; };
const adminPanel = async () => { const [r, semuaCapster, emailPelanggan, emailRiwayat] = await Promise.all([api('/api/ringkasan'), api('/api/admin/capster'), api('/api/admin/email/pelanggan').catch(() => []), api('/api/admin/email/riwayat').catch(() => [])]), t = Object.keys(FLD);
  const labelTampil = s => String(s).replace(/_/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
  const form = k => `<form class="form" data-form="crud" data-t="${k}"><input type="hidden" name="_id">${FLD[k].map(([n, l]) => `<label>${l}<input name="${n}">${['foto', 'gambar'].includes(n) ? '<input type="file" accept="image/png,image/jpeg,image/webp" data-up>' : ''}</label>`).join('')}<button class="btn s">Simpan</button></form>`;
  const items = k => `<div class="admin-content-list">${(k === 'capster' ? semuaCapster : D[k]).map(x => `<div class="admin-content-item"><b class="admin-content-name">${esc(x.nama || x.judul)}</b><div class="admin-content-actions"><button type="button" class="btn s o" data-act="edit" data-t="${k}" data-row="${esc(JSON.stringify(x))}">Ubah</button><button type="button" class="btn s o" data-act="hapus" data-t="${k}" data-id="${x.id}">Hapus</button></div></div>`).join('')}</div>`;
  const P_ = D.pengaturan;
  return `<section class="dash-view admin-overview" data-dash-view="ringkasan">
  <div class="admin-overview-heading">
    <div>
      <span class="admin-eyebrow">WORKSPACE / OVERVIEW</span>
      <h2>Ringkasan Operasional</h2>
      <p>Pantau aktivitas dan performa Karua Barbershop.</p>
    </div>
    <span class="admin-overview-date">${today()}</span>
  </div>
  <div class="admin-stat-grid">
    <article class="admin-stat-card">
      <div class="admin-stat-top"><span class="admin-stat-icon">${dashIcon('calendar', 21)}</span><span class="admin-stat-caption">HARI INI</span></div>
      <div class="admin-stat-value">${r.hariIni}</div>
      <div class="admin-stat-label">Booking Hari Ini</div>
      <div class="admin-stat-note">Reservasi pada hari ini</div>
    </article>
    <article class="admin-stat-card">
      <div class="admin-stat-top"><span class="admin-stat-icon">${dashIcon('users', 21)}</span><span class="admin-stat-caption">PERLU TINDAKAN</span></div>
      <div class="admin-stat-value">${r.menunggu}</div>
      <div class="admin-stat-label">Menunggu Konfirmasi</div>
      <div class="admin-stat-note">Booking yang perlu diperiksa</div>
    </article>
    <article class="admin-stat-card">
      <div class="admin-stat-top"><span class="admin-stat-icon">${dashIcon('check', 21)}</span><span class="admin-stat-caption">SELESAI</span></div>
      <div class="admin-stat-value">${r.selesai}</div>
      <div class="admin-stat-label">Booking Selesai</div>
      <div class="admin-stat-note">Layanan yang telah diselesaikan</div>
    </article>
    <article class="admin-stat-card">
      <div class="admin-stat-top"><span class="admin-stat-icon">${dashIcon('chart', 21)}</span><span class="admin-stat-caption">KESELURUHAN</span></div>
      <div class="admin-stat-value">${r.total}</div>
      <div class="admin-stat-label">Total Booking</div>
      <div class="admin-stat-note">Seluruh data booking tercatat</div>
    </article>
    <article class="admin-stat-card admin-stat-revenue">
      <div class="admin-stat-top"><span class="admin-stat-icon">${dashIcon('payment', 21)}</span><span class="admin-stat-caption">PENDAPATAN HARI INI</span></div>
      <div class="admin-stat-value">${rp(r.omzetHariIni)}</div>
      <div class="admin-stat-label">Pemasukan Hari Ini</div>
      <div class="admin-stat-note">Total pemasukan yang tercatat hari ini</div>
    </article>
  </div>
</section><section class="dash-view" data-dash-view="konten"><h2>Kelola Konten</h2>${t.map(k => `<details><summary>${labelTampil(k)}</summary>${items(k)}${form(k)}</details>`).join('')}</section>
<section class="dash-view" data-dash-view="pengaturan"><h2>Pengaturan</h2><details><summary>Kontak &amp; Media Sosial</summary><form class="form" data-form="pengaturan">${[['wa', 'WhatsApp (628xxx)'], ['maps', 'Link Google Maps'], ['ig', 'Instagram'], ['tiktok', 'TikTok'], ['alamat', 'Alamat']].map(([n, l]) => `<label>${l}<input name="${n}" value="${esc(P_[n])}"></label>`).join('')}
<label>Foto QRIS Karua
  <input type="file" accept="image/png,image/jpeg,image/webp" data-up>
  <input name="qris_foto" value="${esc(P_.qris_foto || '')}" placeholder="URL foto QRIS akan terisi setelah upload">
  <small class="mut">Pilih foto QRIS resmi Karua, lalu tekan Simpan.</small>
</label>
<button class="btn s">Simpan</button></form></details></section>
<section class="dash-view" data-dash-view="laporan"><h2>Laporan</h2><details><summary>Rekap Transaksi</summary><form class="form" data-form="rekap"><label>Dari<input type="date" name="dari" value="${today().slice(0, 8)}01" required></label><label>Sampai<input type="date" name="sampai" value="${today()}" required></label>
<label>Rekap per<select name="periode">${opt([['harian', 'Hari'], ['bulanan', 'Bulan']])}</select></label><button class="btn s">Tampilkan</button></form><div id="rekap"></div></details></section>
<section class="dash-view" data-dash-view="staf"><h2>Akun Staf</h2><details><summary>Buat Akun Staf</summary><form class="form" data-form="staf"><label>Nama<input name="nama" required></label><label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" minlength="8" required></label><label>Peran<select name="peran">${opt([['capster', 'capster'], ['kasir', 'kasir'], ['admin', 'admin']])}</select></label><button class="btn s">Buat</button></form></details></section>
<section class="dash-view" data-dash-view="email">
  <div class="email-marketing-head">
    <h2>Email Marketing</h2>
    <p class="mut">Kirim informasi dan promo kepada pelanggan yang sudah menyetujui email promosi.</p>
    <p class="email-eligible-count"><b>${emailPelanggan.length}</b> pelanggan berlangganan aktif</p>
  </div>
  <div class="email-marketing-grid">
    <form class="form card email-marketing-form" data-form="emailCampaign">
      <h3>Buat Kampanye</h3>
      <label>Target Penerima
        <select name="mode">
          <option value="semua">Semua pelanggan berlangganan</option>
          <option value="pernah_booking">Pernah melakukan booking</option>
          <option value="belum_booking">Belum pernah melakukan booking</option>
          <option value="pilih">Pilih pelanggan satu per satu</option>
        </select>
      </label>
      <label class="email-recipient-label">Pilih Pelanggan
        <select name="recipients" multiple size="7">
          ${emailPelanggan.map(x => `<option value="${x.id}">${esc(x.nama)} — ${esc(x.email)}</option>`).join('')}
        </select>
        <small class="mut">Pilihan ini digunakan jika target diatur ke Pilih pelanggan satu per satu.</small>
      </label>
      <label>Subjek Email<input name="subject" maxlength="180" required placeholder="Contoh: Promo spesial Karua Barbershop"></label>
      <label>Isi Email<textarea name="body" rows="8" maxlength="6000" required placeholder="Tulis informasi atau promo untuk pelanggan..."></textarea></label>
      <button class="btn s" type="submit">Kirim Kampanye</button>
      <p class="mut">Penerima dibatasi maksimal 500 pelanggan per kampanye. Pengiriman memerlukan konfigurasi layanan email.</p>
    </form>
    <div class="card email-history">
      <h3>Riwayat Kampanye</h3>
      ${emailRiwayat.length ? `<div class="tw"><table><thead><tr><th>Subjek</th><th>Status</th><th>Penerima</th><th>Waktu</th></tr></thead><tbody>${emailRiwayat.map(x => `<tr><td>${esc(x.judul)}</td><td><span class="st ${esc(x.status)}">${esc(x.status)}</span></td><td>${Number(x.berhasil)}/${Number(x.total)} berhasil</td><td>${esc(x.created_at)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mut">Belum ada kampanye email.</p>'}
    </div>
  </div>
</section>`; };
const passwordCard = async () => {
  const pref = U?.peran === 'pelanggan' ? await api('/api/email/preferensi').catch(() => ({ aktif: false })) : null;
  return `<section class="dash-view" data-dash-view="akun"><div class="dash-password card"><h2>Pengaturan Akun</h2><p class="mut">Kelola keamanan akun Karua Barbershop.</p>
  ${pref ? `<form class="email-optin" data-form="emailPreferensi"><label><input type="checkbox" name="aktif" ${pref.aktif ? 'checked' : ''}> <span><b>Terima Email Promosi</b><small class="mut">Izinkan Karua Barbershop mengirim informasi promo dan penawaran melalui email. Kamu bisa berhenti kapan saja.</small></span></label><button class="btn s o" type="submit">Simpan Preferensi Email</button></form>` : ''}
  <details><summary>Ganti Password</summary><form class="form" data-form="password"><label>Password Lama (kosongkan bila akunmu dibuat lewat Google)<input name="lama" type="password" autocomplete="current-password"></label><label>Password Baru (8–72 karakter)<input name="baru" type="password" minlength="8" maxlength="72" required autocomplete="new-password"></label><button class="btn s">Simpan Password</button></form></details></div></section>`;
};
P['/dashboard'] = async () => { if (!U) { history.replaceState(0, '', '/masuk'); return P['/masuk'](); }
  let h = `<section class="wrap">
    <header class="dash-topbar">
      <div class="dash-greeting">
        <h1>Halo, ${esc(U.nama)}</h1>
      </div>
      <button type="button" class="dash-logout" data-act="keluar">
        ${dashIcon('logout', 17)}<span>Keluar</span>
      </button>
    </header>`;
  try {
    if (U.peran === 'pelanggan') { let [bk, to, tx, vt] = await Promise.all([api('/api/booking'), api('/api/tryon'), api('/api/transaksi/saya'), api('/api/vto/riwayat').catch(() => [])]);
      if (D.bayarOnline) { let ubah = false; for (const x of tx.filter(t => t.status === 'menunggu' && t.snap_url).slice(0, 3)) { try { await api(`/api/pembayaran/${x.id}/sinkron`, 'POST'); ubah = true; } catch {} }
        if (ubah) [bk, tx] = await Promise.all([api('/api/booking'), api('/api/transaksi/saya')]); } // sinkron status setelah kembali dari halaman Midtrans
      const sel = bk.filter(b => b.status === 'selesai').length, aktif = b => ['menunggu', 'dikonfirmasi'].includes(b.status) && b.tanggal >= today();
      const aksiPel = b => (+b.dibayar ? '<span class="st dikonfirmasi">Lunas</span> ' : '') + (['menunggu', 'dikonfirmasi'].includes(b.status) ? (D.bayarOnline && b.harga && !+b.dibayar ? `<button class="btn s" data-act="bayar" data-kode="${esc(b.kode)}">Bayar QRIS ${rp(Math.round(b.harga_bayar * D.bayarPersen / 100))}</button> ` : '') + (+b.dibayar ? '' : `<button class="btn s o" data-act="batalku" data-id="${b.id}">Batalkan</button>`) : '');
      const aiOk = vt.filter(x => x.gambar).slice(0, 8);
      h += `<section class="dash-view" data-dash-view="ringkasan"><div class="card" style="max-width:420px"><b>Kartu Stempel</b><p class="price">${'★'.repeat(sel % 10)}${'☆'.repeat(10 - sel % 10)}</p><p class="mut">${sel % 10} dari 10 stempel${sel >= 10 ? ` · kamu sudah mengumpulkan ${Math.floor(sel / 10)}x gratis cukur (tunjukkan ke kasir)` : ' · 10 stempel = gratis cukur 1x'}</p></div>
</section><section class="dash-view" data-dash-view="booking"><h2 style="margin-top:24px">Booking Mendatang</h2>${bTable(bk.filter(aktif), aksiPel)}<p><a class="btn" href="/booking" data-l>Booking Baru</a></p>
</section><section class="dash-view" data-dash-view="riwayat"><h2 style="margin-top:30px">Riwayat Booking</h2>${bTable(bk.filter(b => !aktif(b)).reverse(), aksiPel)}
</section><section class="dash-view" data-dash-view="pembayaran"><h2 style="margin-top:30px">Riwayat Pembayaran</h2><div class="tw"><table><tr><th>Kode</th><th>Layanan</th><th>Total</th><th>Metode</th><th>Status</th><th></th></tr>${tx.map(x => `<tr><td>${esc(x.kode_booking || x.kode_order)}</td><td>${esc(x.layanan)}</td><td>${rp(x.total)}</td><td>${esc(x.metode)}</td><td>${badgePembayaran(x)}</td><td>${buktiBtn(x)}${x.metode === 'qris' && x.status === 'menunggu' && x.kode_booking ? `<button class="btn s" data-act="bayar" data-kode="${esc(x.kode_booking)}">${x.status_bukti === 'ditolak' ? 'Unggah Ulang Bukti' : x.status_bukti === 'menunggu_verifikasi' ? 'Lihat Tagihan' : 'Lanjut QRIS'}</button>` : ''}${x.metode === 'online' && x.status === 'menunggu' && x.snap_url ? `<button class="btn s" data-act="bayar" data-kode="${esc(x.kode_booking)}">Lanjut Bayar</button> <button class="btn s o" data-act="sinkron" data-id="${x.id}">Cek Status</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Belum ada pembayaran.</td></tr>'}</table></div>
</section><section class="dash-view" data-dash-view="tryon"><h2 style="margin-top:30px">Hasil Try-On Tersimpan</h2><div class="thumbs">${aiOk.map(x => `<img src="${esc(x.gambar)}" alt="Hasil AI gaya ${esc(vtoName(x.gaya))}" loading="lazy">`).join('')}${to.map(x => `<img src="${esc(x.gambar)}" alt="Hasil try-on" loading="lazy">`).join('')}${!aiOk.length && !to.length ? '<span class="mut">Belum ada hasil try-on.</span>' : ''}</div><p><a href="/virtual-tryon" data-l>Buka Virtual Try-On AI →</a></p></section>`; }
    else if (U.peran === 'capster') {
      const jadwalCapster = await api('/api/booking?dari=' + today());
      h += `<section class="dash-view" data-dash-view="ringkasan">
        <div class="dash-grid">
          <article class="card"><span class="mut">Jadwal Hari Ini</span>
            <div class="price">${jadwalCapster.length}</div>
            <small class="mut">Booking yang Tercatat Hari Ini</small>
          </article>
        </div>
      </section>
      <section class="dash-view" data-dash-view="jadwal">
        <h2>Jadwal Saya</h2>
        ${bTable(jadwalCapster, b => b.status === 'dikonfirmasi'
          ? `<button class="btn s" data-act="capster-selesai" data-id="${b.id}">Selesaikan Booking</button>`
          : '')}
      </section>`;
    }
    else if (U.peran === 'admin') h += await adminPanel() + await kasirPanel();
    else if (U.peran === 'kasir') h += await kasirPanel();
  } catch (e) { h += `<p class="note">${esc(e.message)}</p>`; }
  if (['admin', 'kasir', 'capster', 'pelanggan'].includes(U.peran)) {
    const role = U.peran;
    const menuKeys = dashMenu(role).map(([, , key]) => key);
    if (!menuKeys.includes(dashTabAktif)) {
      dashTabAktif = role === 'kasir' ? 'booking' : 'ringkasan';
    }
    const active = dashTabAktif;
    const headingEnd = h.indexOf('</header>') + 9;
    const heading = h.slice(0, headingEnd);
    let content = h.slice(headingEnd);

    content += await passwordCard();

    content = content.replace(
      /(<section\b[^>]*class="[^"]*\bdash-view\b[^"]*"[^>]*data-dash-view="([^"]+)"[^>]*)>/g,
      (match, tag, key) => key === active ? `${tag}>` : `${tag} hidden>`
    );

    const tabs = dashMenu(role)

      .map(([icon, label, key]) => `
        <button type="button" class="dash-nav-item${key === active ? ' active' : ''}"
          data-act="dash-tab" data-dash-tab="${key}"
          aria-selected="${key === active}">
          ${dashIcon(icon, 18)}<span>${label}</span>
        </button>`).join('');

    return `${heading}
      <div class="dash-shell">
        <div class="dash-brand">
          <span class="dash-brand-mark">K</span>
          <div><b>KARUA BARBERSHOP</b><small>Workspace</small></div>

        </div>
        <nav class="dash-side-nav" aria-label="Navigasi dashboard">${tabs}</nav>
        <main class="dash-main">${content}</main>
      </div>
    </section>`;
  }
  return h + await passwordCard() + '</section>'; };
A['/dashboard'] = () => { const k = $('#kt'); if (k) k.onchange = () => { kasirPanel.t = k.value; route(); }; };

// ---------- router & aksi ----------
async function route() {
  if (U && U.peran !== 'pelanggan' && location.pathname !== '/dashboard') {
    history.replaceState(0, '', '/dashboard');
  }
  document.body.classList.toggle('role-dashboard', !!U && U.peran !== 'pelanggan');
  let p = P[location.pathname] ? location.pathname : '/', ok = true;
  try { app.innerHTML = await P[p](); }
  catch (e) { ok = false; console.error(e); app.innerHTML = `<section class="wrap"><p class="note"><b>Halaman gagal dimuat</b>${esc(e.message)}. <a href="${esc(location.pathname + location.search)}">Muat ulang</a></p></section>`; }
  if (P[location.pathname]) p = location.pathname; if (ok) A[p]?.(); window.scrollTo(0, 0);
  if (D.halaman && D.halaman[p]) document.title = D.halaman[p][0]; // judul tab ikut berganti saat pindah halaman
  document.body.classList.toggle('vto-dark', p === '/virtual-tryon');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.pathname === p)); $('#nav').classList.remove('open');
}
const go = u => { history.pushState(0, '', u); return route(); };
window.onpopstate = route;
const nav = () => $('#auth').innerHTML = U ? '<a href="/dashboard" data-l>Dashboard</a>' : '<a class="btn s o" href="/masuk" data-l>Masuk</a>';
const refreshCsrf = async () => csrf = (await api('/api/csrf')).token;
const reload = async () => { D = await api('/api/publik'); await route(); };

// Modal pembayaran QRIS statis Karua.
const tutupQris = () => {
  document.getElementById('qris-payment-modal')?.remove();
  document.body.style.overflow = '';
};

const bukaQrisModal = async (data) => {
  tutupQris();
  const modal = document.createElement('div');
  modal.id = 'qris-payment-modal';
  modal.className = 'snap-payment-modal';
  modal.innerHTML = `<section class="snap-payment-panel qris-payment-panel" role="dialog" aria-modal="true" aria-labelledby="qris-payment-title">
    <header class="snap-payment-header">
      <div><h2 id="qris-payment-title">Pembayaran QRIS Karua</h2><p>Pindai QRIS dan bayar sesuai nominal berikut.</p></div>
      <button type="button" class="snap-payment-close" aria-label="Tutup pembayaran">×</button>
    </header>
    <div class="qris-payment-content">
      <p class="mut">Kode Transaksi</p>
      <b class="qris-order-code">${esc(data.kode_order)}</b>
      <div class="qris-amount">${rp(data.total)}</div>
      <img class="qris-payment-image" src="${esc(data.qr_url)}" alt="QRIS resmi Karua Barbershop">
      <p class="mut">Pindai kode QR di atas menggunakan aplikasi pembayaran yang mendukung QRIS. Pastikan nominal pembayaran sesuai.</p>
      ${data.status_bukti === 'menunggu_verifikasi'
        ? '<div class="note">Bukti pembayaran sudah dikirim dan sedang menunggu verifikasi kasir.</div>'
        : `<form class="qris-proof-form" data-form="buktiQris" data-id="${Number(data.id)}">
            <label>Unggah Bukti Pembayaran
              <input type="file" name="bukti" accept="image/png,image/jpeg,image/webp" required>
            </label>
            <p class="mut">Format PNG, JPG, atau WEBP. Maksimal 1,4 MB.</p>
            <button class="btn" type="submit">${data.status_bukti === 'ditolak' ? 'Unggah Ulang Bukti' : 'Kirim Bukti Pembayaran'}</button>
          </form>`}
    </div>
  </section>`;
  modal.querySelector('.snap-payment-close').addEventListener('click', tutupQris);
  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';
};

// Modal pratinjau bukti pembayaran Karua.
const tutupBuktiModal = () => {
  document.getElementById('karua-proof-modal')?.remove();
  document.body.style.overflow = '';
};

const bukaBuktiModal = ({ judul, url, html }) => {
  tutupBuktiModal();
  const modal = document.createElement('div');
  modal.id = 'karua-proof-modal';
  modal.className = 'snap-payment-modal karua-proof-modal';
  modal.innerHTML = `<section class="snap-payment-panel karua-proof-panel" role="dialog" aria-modal="true">
    <header class="snap-payment-header">
      <div><h2>${esc(judul)}</h2><p>Karua Barbershop</p></div>
      <button type="button" class="snap-payment-close" aria-label="Tutup">×</button>
    </header><div class="karua-proof-content"></div>
  </section>`;
  const content = modal.querySelector('.karua-proof-content');
  if (url) {
    const img = document.createElement('img');
    img.className = 'karua-proof-image';
    img.src = url;
    img.alt = 'Bukti pembayaran QRIS';
    content.appendChild(img);
  } else if (html) {
    const frame = document.createElement('iframe');
    frame.className = 'karua-proof-receipt';
    frame.title = 'Struk pembayaran Karua';
    frame.srcdoc = html;
    content.appendChild(frame);
    frame.addEventListener('load', () => {
      const btn = frame.contentDocument?.getElementById('cetak');
      if (btn) btn.onclick = () => frame.contentWindow.print();
    });
  }
  modal.querySelector('.snap-payment-close').addEventListener('click', tutupBuktiModal);
  modal.addEventListener('click', e => { if (e.target === modal) tutupBuktiModal(); });
  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';
};

// Midtrans Snap Embed: pembayaran tampil langsung di dalam dashboard.
let snapLoadPromise = null;
const tutupSnap = () => {
  document.getElementById('snap-payment-modal')?.remove();
  document.body.style.overflow = '';
};
const muatSnap = (clientKey, production) => {
  if (window.snap) return Promise.resolve();
  if (snapLoadPromise) return snapLoadPromise;
  snapLoadPromise = new Promise((resolve, reject) => {
    const host = production ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';
    const script = document.createElement('script');
    script.src = host + '/snap/snap.js';
    script.dataset.clientKey = clientKey;
    script.onload = resolve;
    script.onerror = () => { snapLoadPromise = null; reject(new Error('Gagal memuat layanan pembayaran Midtrans.')); };
    document.head.appendChild(script);
  });
  return snapLoadPromise;
};
const bukaSnapEmbed = async ({ token, clientKey, production }) => {
  if (!token || !clientKey) throw new Error('Token atau Client Key pembayaran tidak tersedia.');
  await muatSnap(clientKey, production);
  if (!window.snap?.embed) throw new Error('Snap Embed tidak berhasil dimuat.');
  tutupSnap();
  const modal = document.createElement('div');
  modal.id = 'snap-payment-modal';
  modal.className = 'snap-payment-modal';
  modal.innerHTML = `<section class="snap-payment-panel" role="dialog" aria-modal="true" aria-labelledby="snap-payment-title">
    <header class="snap-payment-header">
      <div><h2 id="snap-payment-title">Pembayaran Karua Barbershop</h2><p>Selesaikan pembayaran dengan QRIS.</p></div>
      <button type="button" class="snap-payment-close" aria-label="Tutup pembayaran">✕</button>
    </header>
    <div id="snap-container"></div>
    <p class="snap-payment-note">Jangan tutup halaman sebelum pembayaran selesai.</p>
  </section>`;
  modal.querySelector('.snap-payment-close').addEventListener('click', () => {
    window.snap?.hide?.();
    tutupSnap();
  });
  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';
  try {
    window.snap.embed(token, {
      embedId: 'snap-container',
      onSuccess: () => { tutupSnap(); toast('Pembayaran berhasil. Memperbarui status...'); route(); },
      onPending: () => { tutupSnap(); toast('Pembayaran menunggu konfirmasi.'); route(); },
      onError: () => toast('Pembayaran gagal. Silakan coba kembali.'),
      onClose: () => { tutupSnap(); toast('Pembayaran belum diselesaikan.'); }
    });
  } catch (e) {
    tutupSnap();
    throw e;
  }
};

const ACT = {
  menu: () => $('#nav').classList.toggle('open'),
  'dash-tab': e => {
    const root = e.closest('.dash-shell');
    if (!root) return;
    const target = e.dataset.dashTab;
    if (!dashMenu(U?.peran).some(([, , key]) => key === target)) return;
    dashTabAktif = target;
    root.querySelectorAll('[data-dash-view]').forEach(v => {
      v.hidden = v.dataset.dashView !== target;
    });
    root.querySelectorAll('[data-dash-tab]').forEach(b => {
      const active = b.dataset.dashTab === target;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
  },
  kat: e => { kat = e.dataset.k; route(); },
  lb: e => { const d = document.createElement('div'); d.className = 'lb'; d.innerHTML = `<div class="ph">${e.dataset.src ? `<img src="${esc(e.dataset.src)}" alt="${esc(e.dataset.alt || 'Foto hasil potongan Karua Barbershop')}">` : uiIcon('scissors', 34)}</div>`; d.onclick = () => d.remove(); document.body.append(d); },
  acuan: e => { const on = e.classList.contains('on'); document.querySelectorAll('#acuan img').forEach(i => i.classList.remove('on'));
    $('[name=id_tryon]').value = on ? '' : e.dataset.id; if (!on) e.classList.add('on'); },
  lihattryon: async e => { const x = await api('/api/tryon/' + e.dataset.id); const d = document.createElement('div'); d.className = 'lb';
    d.innerHTML = `<div class="ph"><img src="${esc(x.gambar)}" alt="Model pilihan pelanggan"></div>`; d.onclick = () => d.remove(); document.body.append(d); },
  jam: e => { document.querySelectorAll('.slot').forEach(s => s.classList.remove('on')); e.classList.add('on'); $('[name=jam]').value = BK.jam = e.dataset.j; bkSummary(); },
  svc: e => { BK.lid = e.dataset.id; $('[name=id_layanan]').value = BK.lid; $('#svcs').innerHTML = svcCards(); bkSummary(); },
  bkkat: e => { BK.kat = e.dataset.k; document.querySelectorAll('#bkcats .chip').forEach(c => c.classList.toggle('on', c.dataset.k === BK.kat)); $('#svcs').innerHTML = svcCards(); },
  bayar: async e => { const r = await api('/api/pembayaran/online', 'POST', { kode: e.dataset.kode }); await bukaQrisModal(r); },
  verifikasiQris: async e => {
    const aksi = e.dataset.aksi;
    if (aksi === 'tolak' && !confirm('Tolak bukti pembayaran ini? Pelanggan dapat mengunggah ulang.')) return;
    const r = await api('/api/pembayaran/' + e.dataset.id + '/verifikasi', 'POST', { aksi });
    toast(r.pesan);
    route();
  },
  sinkron: async e => { const r = await api(`/api/pembayaran/${e.dataset.id}/sinkron`, 'POST'); toast('Status pembayaran: ' + r.status); route(); },
  isibayar: async e => {
    const kode = e.dataset.kode;
    dashTabAktif = 'pembayaran';
    await route();
    const f = document.querySelector('[data-form=bayar]');
    if (!f) return;
    f.elements.kode_booking.value = kode;
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    f.elements.metode.focus();
  },
  cetak: () => cetakRekap(),
  lihatBuktiQris: e => bukaBuktiModal({ judul: 'Bukti Pembayaran QRIS', url: e.dataset.url }),
  bukti: async e => {
    const x = await api(`/api/transaksi/${e.dataset.id}/bukti`);
    bukaBuktiModal({ judul: 'Bukti Transaksi', html: buktiHtml(x) });
  },
  swap: () => { daftar = !daftar; route(); },
  fblogin: async () => {
    if (!FB.auth) { fbMuat().catch(() => {}); return toast('Firebase sedang dimuat. Coba tekan lagi sebentar lagi.'); }
    let cred; try { cred = await FB.lib.signInWithPopup(FB.auth, new FB.lib.GoogleAuthProvider()); } catch (e) { return toast(FB_ERR[e.code] || 'Login Google gagal.'); }
    const idToken = await cred.user.getIdToken();
    U = await api('/api/firebase', 'POST', { idToken }); FB.lib.signOut(FB.auth).catch(() => {}); // sesi dipegang server; sesi Firebase di browser tidak dipakai
    await refreshCsrf(); nav(); go(lanjut()); },
  keluar: async () => { await api('/api/keluar', 'POST'); U = null; await refreshCsrf(); nav(); go('/'); },
  status: async e => { try { const r = await api('/api/booking/' + e.dataset.id, 'PATCH', { status: e.dataset.v }); toast(r.pesan === 'ok' ? 'Status booking berhasil diperbarui.' : r.pesan); await route(); } catch (x) { toast(x.message || 'Status booking gagal diperbarui.'); } },
  ubah: async e => { const t = prompt('Tanggal baru (YYYY-MM-DD):'); if (!t) return; const j = prompt('Jam baru (mis. 14:00):'); if (!j) return;
    try { await api('/api/booking/' + e.dataset.id, 'PATCH', { tanggal: t, jam: j }); route(); } catch (x) { toast(x.message); } },
  batalku: async e => { if (confirm('Batalkan booking ini?')) { try { await api(`/api/booking/${e.dataset.id}/batal`, 'PATCH'); route(); } catch (x) { toast(x.message); } } },
  hapuslibur: async e => { await api('/api/libur', 'DELETE', { id_capster: e.dataset.c, tanggal: e.dataset.t }); route(); },
  edit: e => { const f = e.closest('details').querySelector('form'), r = JSON.parse(e.dataset.row); f._id.value = r.id; for (const k in r) if (f[k]) f[k].value = r[k] ?? ''; f.scrollIntoView({ block: 'center' }); },
  hapus: async e => { if (!confirm('Hapus data ini?')) return; try { await api(`/api/admin/${e.dataset.t}/${e.dataset.id}`, 'DELETE'); toast('Dihapus.'); reload(); } catch (x) { toast(x.message); } },
  'vto-style': e => { VTO.style = e.dataset.slug; VTO.result = null; VTO.error = '';
    document.querySelectorAll('.vto-style').forEach(b => b.classList.toggle('on', b.dataset.slug === VTO.style)); vtoRenderResult(); },
  'vto-generate': () => vtoGenerate(),
  'vto-open': e => { const h = VTO.history.find(x => String(x.id) === String(e.dataset.id)); if (!h || h.status !== 'selesai') return;
    const d = document.createElement('div'); d.className = 'lb vto-lb';
    d.innerHTML = `<div class="vto-lb-inner"><img src="${esc(h.gambar)}" alt="Hasil ${esc(vtoName(h.gaya))}"><div class="vto-lb-bar"><b>${esc(vtoName(h.gaya))}</b><a class="btn s" href="${esc(h.gambar)}?download=1" download>Unduh</a><button class="btn s o" data-act="vto-del" data-id="${h.id}">Hapus</button></div></div>`;
    d.onclick = ev => { if (!ev.target.closest('.vto-lb-inner')) d.remove(); };
    document.body.append(d); },
  'vto-del': async e => { if (!confirm('Hapus hasil ini?')) return; try { await api('/api/vto/' + e.dataset.id, 'DELETE');
    e.closest('.lb')?.remove(); await vtoLoadHistory(); toast('Hasil dihapus.'); } catch (x) { toast(x.message); } }
};
const FORM = {
  masuk: async d => { U = await api('/api/masuk', 'POST', d); await refreshCsrf(); nav(); go(lanjut()); },
  daftar: async d => { toast((await api('/api/daftar', 'POST', d)).pesan); daftar = false; route(); },
  booking: async d => { if (!d.id_layanan) return toast('Pilih Layanan terlebih dahulu.'); if (!d.jam) return toast('Pilih jam terlebih dahulu.'); const r = await api('/api/booking', 'POST', d);
    const l = D.layanan.find(x => String(x.id) === String(d.id_layanan));
    $('#hasil').innerHTML = `<div class="note"><b>Booking berhasil</b>Kode booking kamu: <b class="kode">${esc(r.kode)}</b>. Simpan kode ini. Status: menunggu konfirmasi.</div>` +
      (U.peran === 'pelanggan' && D.bayarOnline && l && l.harga ? `<p><button type="button" class="btn" data-act="bayar" data-kode="${esc(r.kode)}">Bayar QRIS ${rp(Math.round(promoHitung(l, d.jam).bayar * D.bayarPersen / 100))}</button> <span class="mut">atau bayar di tempat kepada kasir.</span></p>` : '<p class="mut">Pembayaran dilakukan di tempat kepada kasir.</p>');
    $('#hasil').scrollIntoView({ block: 'center', behavior: 'smooth' }); A['/booking'](); },
  buktiQris: async (d, f) => {
    const file = f.querySelector('[name=bukti]').files[0];
    if (!file) return toast('Pilih foto bukti pembayaran terlebih dahulu.');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return toast('Format foto harus PNG, JPG, atau WEBP.');
    const im = new Image();
    const url = URL.createObjectURL(file);
    im.onload = async () => {
      URL.revokeObjectURL(url);
      const skala = Math.min(1, 1200 / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * skala);
      c.height = Math.round(im.height * skala);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const png = file.type === 'image/png';
      const gambar = c.toDataURL(png ? 'image/png' : 'image/jpeg', .78);
      if (gambar.length > 1.9e6) return toast('Foto masih terlalu besar. Pilih foto lain.');
      try {
        const r = await api('/api/pembayaran/' + f.dataset.id + '/bukti-qris', 'POST', { gambar });
        toast(r.pesan);
        tutupQris();
        route();
      } catch (x) { toast(x.message); }
    };
    im.onerror = () => { URL.revokeObjectURL(url); toast('Foto tidak dapat dibaca.'); };
    im.src = url;
  },
  bayar: async d => { const r = await api('/api/transaksi', 'POST', d); kasirPanel.msg = `Pembayaran ${rp(r.total)} tercatat (${r.kode_order}).` + (r.kembalian != null ? ` Kembalian: ${rp(r.kembalian)}.` : '') + (r.potongan ? ` Potongan promo ${rp(r.potongan)} sudah diterapkan.` : ''); route(); },
  rekap: async (d, f) => { const qs = `dari=${d.dari}&sampai=${d.sampai}`; const [rk, tr, rb] = await Promise.all([api(`/api/rekap?${qs}&periode=${d.periode}`), api(`/api/transaksi?${qs}`), api(`/api/rekap/booking?${qs}`)]);
    rekapData = { rk, tr, rb }; $('#rekap').innerHTML = rekapHtml(rk, tr, true) + rekapBookingHtml(rb) + `<p class="no-print"><a class="btn s" href="/api/transaksi/ekspor?${qs}" download>Unduh Excel (CSV)</a> <button type="button" class="btn s o" data-act="cetak">Cetak / simpan PDF</button></p>`; if (window.renderRekapCharts) window.renderRekapCharts(rk, tr, rb); },
  cek: async d => { try { const r = await api('/api/booking/kode/' + encodeURIComponent(d.kode)); $('#cekhasil').innerHTML = `<div class="note">${esc(r.layanan)} dengan ${esc(r.capster)} · ${esc(r.tanggal)} ${esc(r.jam)} · <span class="st ${esc(r.status)}">${esc(r.status)}</span></div>`; } catch (e) { $('#cekhasil').innerHTML = `<div class="note">${esc(e.message)}</div>`; } },
  manual: async d => { await api('/api/booking', 'POST', d); toast('Booking ditambahkan.'); route(); },
  libur: async d => { await api('/api/libur', 'POST', d); route(); },
  emailPreferensi: async (d, f) => { toast((await api('/api/email/preferensi', 'POST', { aktif: f.elements.aktif.checked })).pesan); route(); },
  emailCampaign: async (d, f) => {
    if (d.mode === 'pilih') d.recipients = [...f.elements.recipients.selectedOptions].map(o => Number(o.value));
    else delete d.recipients;
    if (d.mode === 'pilih' && !d.recipients.length) return toast('Pilih minimal satu pelanggan.');
    if (!confirm('Kirim kampanye email kepada target yang dipilih?')) return;
    const result = await api('/api/admin/email/kirim', 'POST', d);
    toast(result.pesan);
    route();
  },
  password: async (d, f) => { toast((await api('/api/akun/password', 'POST', d)).pesan); f.reset(); },
  pengaturan: async d => { const r = await api('/api/admin/pengaturan', 'PUT', d); await reload(); toast(r.pesan); },
  staf: async d => toast((await api('/api/admin/staf', 'POST', d)).pesan),
  crud: async (d, f) => { const id = d._id; delete d._id; const t = f.dataset.t; await api(id ? `/api/admin/${t}/${id}` : '/api/admin/' + t, id ? 'PUT' : 'POST', d); await reload(); toast('Tersimpan.'); }
};
// Foto yang gagal dimuat diganti ikon (handler inline diblokir CSP, jadi memakai listener global).
document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.closest('.ph')) { const t = document.createElement('span'); t.innerHTML = uiIcon('scissors', 24); i.replaceWith(t); } }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelector('.lb')?.remove();
    tutupBuktiModal();
  }
});
document.addEventListener('click', e => {
  const l = e.target.closest('a[data-l]'); if (l) { e.preventDefault(); return go(l.getAttribute('href')); }
  const a = e.target.closest('[data-act]'); if (a) { e.preventDefault(); Promise.resolve(ACT[a.dataset.act]?.(a)).catch(x => toast(x.message)); }
});
document.addEventListener('change', e => { const f = e.target.files?.[0]; if (!f || e.target.dataset.up === undefined) return;
  const png = f.type === 'image/png', im = new Image(), box = e.target.closest('label');
  im.onload = async () => { const s = Math.min(1, (png ? 600 : 1000) / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    try { const r = await api('/api/admin/upload', 'POST', { gambar: c.toDataURL(png ? 'image/png' : 'image/jpeg', .82) });
      const target = box.querySelector('input[name="qris_foto"]') || box.querySelector('input:not([type=file])');
      if (!target || !r.url) throw new Error('Upload berhasil, tetapi URL gambar tidak diterima.');
      target.value = r.url;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      toast('Gambar terunggah. URL berhasil diisi. Tekan Simpan.'); }
    catch (x) { toast(x.message); } };
  im.onerror = () => toast('File bukan gambar yang valid.'); im.src = URL.createObjectURL(f); });
document.addEventListener('submit', async e => { const n = e.target.dataset.form; if (!n) return; e.preventDefault();
  try { await FORM[n](Object.fromEntries(new FormData(e.target)), e.target); } catch (x) { toast(x.message); } });

(async () => {
  await refreshCsrf(); [D, U] = await Promise.all([api('/api/publik'), api('/api/saya')]);
  const s = D.pengaturan; $('#fwa').href = 'https://wa.me/' + s.wa; $('#fmap').href = s.maps;
  $('#foot').innerHTML = `<div class="ft"><div><a href="/" data-l class="logo">KARUA <span>BARBERSHOP</span></a><div class="ft-l"><a href="/booking" data-l>Booking</a><a href="https://wa.me/${esc(s.wa)}" target="_blank" rel="noopener">WhatsApp</a><a href="${esc(s.maps)}" target="_blank" rel="noopener">Lokasi</a><a href="${esc(s.ig)}" target="_blank" rel="noopener">Instagram</a><a href="${esc(s.tiktok)}" target="_blank" rel="noopener">TikTok</a></div>
<p class="ft-c">${esc(s.alamat)} · Buka setiap hari 10.00–22.00</p><p class="ft-c">© 2026 Karua Barbershop · Makassar</p></div><p class="ft-tag">Barbershop di Makassar.<br>Rapi untuk setiap cerita.</p></div>`;
  nav(); route();
})();
