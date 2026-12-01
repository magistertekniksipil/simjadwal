/* =====================================================================
 * SIMJADWAL — frontend (vanilla JS, tanpa build)
 * Magister Teknik Sipil, Universitas Janabadra
 * ===================================================================== */
(function () {
  'use strict';

  var CFG = window.SIMJADWAL_CONFIG || {};
  var S = {
    token: localStorage.getItem('simjadwal_token') || '',
    user: safeJSON(localStorage.getItem('simjadwal_user')),
    meta: null, J: null, P: null, selMk: null, mine: localStorage.getItem('simjadwal_mine') === '1', poll: null
  };
  var app = document.getElementById('app');

  // ------------------------------------------------------------ helpers
  function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(iso) {
    if (!iso) return '-';
    var d = new Date(iso); if (isNaN(d)) return esc(iso);
    return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function go(h) { if (location.hash === h) router(); else location.hash = h; }
  function opt(list, val, ph) {
    return (ph !== undefined ? '<option value="">' + esc(ph) + '</option>' : '') + list.map(function (x) {
      var v = typeof x === 'object' ? x.v : x, l = typeof x === 'object' ? x.l : x;
      return '<option value="' + esc(v) + '"' + (String(v) === String(val === undefined || val === null ? '' : val) ? ' selected' : '') + '>' + esc(l) + '</option>';
    }).join('');
  }
  function toast(msg, type) {
    var t = $('#toast');
    t.textContent = msg; t.className = 'toast show ' + (type || '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = 'toast'; }, type === 'err' ? 6000 : 3200);
  }
  function busy(btn, fn) {
    if (btn && btn.disabled) return Promise.resolve();
    var html = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> ' + (btn.dataset.busy || 'Memproses…'); }
    return Promise.resolve().then(fn).catch(function (e) { toast(e.message || String(e), 'err'); })
      .then(function () { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = html; } });
  }
  function formData(form) {
    var o = {};
    $$('input,select,textarea', form).forEach(function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') { if (el.dataset.multi) { (o[el.name] = o[el.name] || []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
      else o[el.name] = el.value;
    });
    return o;
  }

  // ------------------------------------------------------------ API
  function api(action, data) {
    if (!CFG.API_URL || CFG.API_URL.indexOf('GANTI_DENGAN') >= 0)
      return Promise.reject(new Error('API_URL belum diatur. Buka config.js dan isi dengan URL Web App Apps Script SIMJADWAL.'));
    return fetch(CFG.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: action, data: data || {}, token: S.token })
    }).catch(function () {
      throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet atau URL API.');
    }).then(function (res) {
      return res.json().catch(function () {
        throw new Error('Respons server tidak valid. Pastikan Web App di-deploy dengan akses "Siapa saja".');
      });
    }).then(function (j) {
      if (!j.ok) {
        if (j.code === 'AUTH' && action !== 'login') { clearSession(); setTimeout(function () { go('#/login'); }, 0); }
        throw new Error(j.error || 'Terjadi kesalahan.');
      }
      return j.data;
    });
  }
  function saveSession(token, user) {
    S.token = token; S.user = user;
    localStorage.setItem('simjadwal_token', token);
    localStorage.setItem('simjadwal_user', JSON.stringify(user));
  }
  function clearSession() {
    S.token = ''; S.user = null; S.J = null; S.selMk = null;
    localStorage.removeItem('simjadwal_token'); localStorage.removeItem('simjadwal_user');
  }

  // ------------------------------------------------------------ data kurikulum & periode
  function M() { return S.meta; }
  function konsList() { return M().konsentrasi; }
  function namaKons(k) { if (k === 'MST') return 'MK bersama (3 konsentrasi)'; var x = konsList().filter(function (c) { return c.k === k; })[0]; return x ? x.nama : k; }
  function mkBy(k) { return M().mk.filter(function (m) { return m.kunci === k; })[0] || null; }
  function dosenBy(un) { return M().dosen.filter(function (d) { return d.username === un; })[0] || null; }
  function dn(un) { var d = dosenBy(un); return d ? d.nama : un; }
  // hanya dosen yang terdaftar di SIMTESIS yang ditampilkan
  function teamOf(m, k) {
    var out = [];
    (k ? [k] : ['M', 'S', 'T']).forEach(function (x) { (m.tim[x] || []).forEach(function (u) { if (out.indexOf(u) < 0 && dosenBy(u)) out.push(u); }); });
    return out;
  }
  function slotBy(b) { return M().slot.filter(function (s) { return s.baris === Number(b); })[0] || null; }
  function slotTxt(b) { var s = slotBy(b); return s ? s.hari + ', ' + s.mulai + '–' + s.selesai : '-'; }

  function nowP() { var d = new Date(Date.now() + 7 * 3600000), m = d.getUTCMonth() + 1, y = d.getUTCFullYear(); return m >= 9 ? [y, 1] : m >= 3 ? [y - 1, 2] : [y - 1, 1]; }
  function pid(p) { return p[0] + '-' + p[1]; }
  function plabel(p) { return (p[1] === 1 ? 'Gasal ' : 'Genap ') + p[0] + '/' + (p[0] + 1); }
  function pmon(p) { return p[1] === 1 ? 'September ' + p[0] + ' – Februari ' + (p[0] + 1) : 'Maret – Agustus ' + (p[0] + 1); }
  function nxt(p) { return p[1] === 1 ? [p[0], 2] : [p[0] + 1, 1]; }
  function prv(p) { return p[1] === 2 ? [p[0], 1] : [p[0] - 1, 2]; }
  function paketOf(p, set) {
    set = set || M().pengaturan;
    var idx = (p[0] - Number(set.acuan_tahun)) * 2 + (p[1] - Number(set.acuan_semester));
    return ((Number(set.acuan_paket) - 1 + idx) % 3 + 3) % 3 + 1;
  }
  function mkFor(k, paket) { return M().mk.filter(function (m) { return m.konsentrasi.indexOf(k) >= 0 && m.paket === paket; }); }
  function kuliahPeriode() { var pk = paketOf(S.P); return M().mk.filter(function (m) { return m.kuliah && m.paket === pk; }); }
  function sksSum(a) { return a.reduce(function (s, m) { return s + m.sks; }, 0); }
  function sifat(m) { return m.sifat === 'W' ? 'Wajib' : 'Pilihan'; }
  function isStaff() { return !!S.token && !!S.user && (S.user.role === 'dosen' || S.user.role === 'admin'); }
  function isAdmin() { return !!S.token && !!S.user && S.user.role === 'admin'; }
  function isDosen() { return !!S.token && !!S.user && S.user.role === 'dosen'; }

  // ------------------------------------------------------------ router
  var ROUTES = [
    { re: /^#\/login$/, view: viewLogin, pub: true },
    { re: /^(#\/?)?$/, view: viewJadwal, open: true },
    { re: /^#\/mk$/, view: viewMK, open: true },
    { re: /^#\/rekap$/, view: viewRekap, open: true },
    { re: /^#\/pengaturan$/, view: viewPengaturan, role: 'admin' },
    { re: /^#\/akun$/, view: viewAkun }
  ];

  function router() {
    var h = location.hash || '#/';
    var r = null, m = null;
    for (var i = 0; i < ROUTES.length; i++) { m = h.match(ROUTES[i].re); if (m) { r = ROUTES[i]; break; } }
    if (!r) { go('#/'); return; }
    if (!r.pub && !r.open && !S.token) { go('#/login'); return; }
    if (r.pub && S.token) { go('#/'); return; }
    if (r.role && S.user && [].concat(r.role).indexOf(S.user.role) < 0) { go('#/'); return; }
    clearInterval(S.poll); S.poll = null;
    app.onclick = null; app.onchange = null; app.onsubmit = null; app.oninput = null;
    renderTopbar(h);
    app.innerHTML = '<div class="loading-page"><div class="spinner"></div></div>';
    window.scrollTo(0, 0);
    loadMeta().then(function () {
      if (!S.P) { var sp = safeJSON(sessionStorage.getItem('simjadwal_p')); S.P = sp && sp.length === 2 ? sp : nowP(); }
      return r.view.apply(null, m.slice(1));
    }).catch(function (e) {
      app.innerHTML = '<div class="card pad" style="max-width:640px;margin:40px auto"><h3>Gagal memuat</h3><p class="muted">' + esc(e.message) +
        '</p><button class="btn primary" onclick="location.reload()">Muat ulang</button></div>';
    });
  }
  function loadMeta() {
    if (S.meta) return Promise.resolve(S.meta);
    var cached = safeJSON(sessionStorage.getItem('simjadwal_meta'));
    return api('meta').then(function (m) { S.meta = m; sessionStorage.setItem('simjadwal_meta', JSON.stringify(m)); return m; })
      .catch(function (e) { if (cached) { S.meta = cached; return cached; } throw e; });
  }

  function renderTopbar(h) {
    var bar = $('#topbar');
    if (h.indexOf('#/login') === 0) { bar.hidden = true; return; }
    bar.hidden = false;
    var items = [['#/', 'Jadwal Kuliah'], ['#/mk', 'MK Ditawarkan'], ['#/rekap', 'Rekap 5 Tahun']];
    if (isAdmin()) items.push(['#/pengaturan', 'Pengaturan']);
    if (S.token) items.push(['#/akun', 'Akun']);
    $('#nav').innerHTML = items.map(function (x) {
      var on = (x[0] === '#/' && (h === '#/' || h === '' || h === '#')) || (x[0] !== '#/' && h.indexOf(x[0]) === 0);
      return '<a href="' + x[0] + '" class="' + (on ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('');
    if (!S.token || !S.user) { $('#who').innerHTML = '<a class="btn sm" href="#/login" style="background:transparent;border-color:rgba(255,255,255,.3);color:#fff">Masuk dosen</a>'; return; }
    var peran = { admin: 'Admin Prodi', dosen: 'Dosen', pimpinan: 'Pemantauan', mahasiswa: 'Mahasiswa' }[S.user.role] || S.user.role;
    $('#who').innerHTML = '<div class="name"><b>' + esc(S.user.nama) + '</b><small>' + esc(peran) + ' · ' + esc(S.user.username) + '</small></div><button id="btnLogout">Keluar</button>';
    $('#btnLogout').onclick = function () { api('logout').catch(function () { }); clearSession(); toast('Anda telah keluar.'); go('#/'); };
  }

  // ------------------------------------------------------------ login
  function viewLogin() {
    app.innerHTML = '<div class="auth-wrap"><div class="auth-hero">' +
      '<span class="eyebrow">MAGISTER TEKNIK SIPIL · FT UNIVERSITAS JANABADRA</span>' +
      '<h1>Atur jadwal kuliah, <span>pilih slot Anda sendiri.</span></h1>' +
      '<p>Dosen memilih jam kuliah Jumat dan Sabtu untuk mata kuliah yang diampu. Slot yang sudah dipilih tertutup untuk dosen lain di konsentrasi yang sama, dan jadwal langsung tampil online untuk mahasiswa.</p>' +
      '<div class="flow"><div>MK Ditawarkan</div><div>Pilih Slot</div><div>Tim Pengajar</div><div>Jadwal Online</div></div>' +
      '</div><div class="card auth-card">' +
      '<h2>Masuk dosen</h2><p class="sub">Gunakan akun SIMTESIS Anda: username dan password yang sama.</p>' +
      '<form id="fLogin"><div class="field"><label class="f" for="lu">Username / NIM / Email</label><input type="text" id="lu" autocomplete="username" required></div>' +
      '<div class="field"><label class="f" for="lp">Password</label><input type="password" id="lp" autocomplete="current-password" required></div>' +
      '<button class="btn primary block" type="submit" data-busy="Masuk…">Masuk</button></form>' +
      '<p class="small muted" style="margin-top:18px">Hanya ingin melihat jadwal? <a href="#/"><b>Buka jadwal kuliah</b></a> tanpa login.<br>Lupa password? Akun dibuat dan direset oleh admin prodi melalui SIMTESIS.</p></div></div>';
    $('#lu').focus();
    $('#fLogin').onsubmit = function (e) {
      e.preventDefault();
      busy(e.submitter || $('#fLogin button'), function () {
        return api('login', { username: $('#lu').value, password: $('#lp').value }).then(function (r) {
          saveSession(r.token, r.user); toast('Selamat datang, ' + r.user.nama, 'ok'); go('#/');
        });
      });
    };
  }

  // ------------------------------------------------------------ pemilih periode
  function perBar() {
    var p = S.P, np = nowP(), isNow = pid(p) === pid(np), pk = paketOf(p);
    var ys = []; for (var y = M().tahunMin; y <= M().tahunMax; y++) ys.push({ v: y, l: y + '/' + (y + 1) });
    return '<section class="card per-bar"><div class="ctl">' +
      '<button class="btn sm" data-per="prev" aria-label="Periode sebelumnya"' + (p[0] === M().tahunMin && p[1] === 1 ? ' disabled' : '') + '>◀</button>' +
      '<select id="perY" aria-label="Tahun akademik">' + opt(ys, p[0]) + '</select>' +
      '<span class="seg"><button data-sem="1" class="' + (p[1] === 1 ? 'on' : '') + '">Gasal</button><button data-sem="2" class="' + (p[1] === 2 ? 'on' : '') + '">Genap</button></span>' +
      '<button class="btn sm" data-per="next" aria-label="Periode berikutnya"' + (p[0] === M().tahunMax && p[1] === 2 ? ' disabled' : '') + '>▶</button>' +
      (isNow ? '<span class="per-now">Periode berjalan</span>' : '<button class="btn sm link" data-per="now">Ke periode berjalan</button>') +
      '</div><div class="paket"><div class="n">' + pk + '</div><div class="l">MK yang keluar<b>Paket semester ' + pk + '</b>' + esc(pmon(p)) + '</div></div></section>';
  }
  function setP(p, rerender) {
    if (p[0] < M().tahunMin || p[0] > M().tahunMax) return;
    S.P = p; S.selMk = null; sessionStorage.setItem('simjadwal_p', JSON.stringify(p)); rerender();
  }
  function perClick(e, rerender) {
    var b = e.target.closest('[data-per]');
    if (b) { var a = b.dataset.per; setP(a === 'prev' ? prv(S.P) : a === 'next' ? nxt(S.P) : nowP(), rerender); return true; }
    var s = e.target.closest('[data-sem]');
    if (s) { setP([S.P[0], Number(s.dataset.sem)], rerender); return true; }
    return false;
  }
  function perChange(e, rerender) { if (e.target.id === 'perY') { setP([Number(e.target.value), S.P[1]], rerender); return true; } return false; }

  // ------------------------------------------------------------ JADWAL KULIAH
  function viewJadwal() {
    return api('jadwal', { periode: pid(S.P) }).then(function (J) { S.J = J; renderJadwal(); startPoll(); });
  }
  function startPoll() {
    clearInterval(S.poll);
    S.poll = setInterval(function () {
      if (document.hidden || !$('#modal').hidden || !$('#jdBody')) return;
      var want = pid(S.P);
      api('jadwal', { periode: want }).then(function (J) {
        if (want !== pid(S.P) || !$('#jdBody')) return;
        if (JSON.stringify(J.jadwal) !== JSON.stringify(S.J.jadwal)) { S.J = J; drawJadwal(); }
      }).catch(function () { });
    }, 30000);
  }
  function rows() { return (S.J && S.J.jadwal) || []; }
  function bookingOf(k) { return rows().filter(function (r) { return r.mk === k; })[0] || null; }
  function cellAt(baris, k) { return rows().filter(function (r) { return r.baris === baris && r.konsentrasi.indexOf(k) >= 0; })[0] || null; }
  function inSlot(r, un) { return r.koordinator === un || r.tim.indexOf(un) >= 0; }
  function busyAt(baris, un, kecuali) { return rows().filter(function (r) { return r.baris === baris && r.mk !== kecuali && inSlot(r, un); })[0] || null; }
  function canEdit(r) { return isAdmin() || (isStaff() && (r.oleh === S.user.id || r.koordinator === S.user.username)); }
  function mineMk(m) { return isStaff() && (teamOf(m).indexOf(S.user.username) >= 0 || (bookingOf(m.kunci) && inSlot(bookingOf(m.kunci), S.user.username))); }

  function renderJadwal() {
    var L = kuliahPeriode(), done = L.filter(function (m) { return bookingOf(m.kunci); }).length;
    var mineN = isDosen() ? rows().filter(function (r) { return inSlot(r, S.user.username); }).length : null;
    var warn = '';
    if (!S.token) warn = '<div class="alert info" style="margin-bottom:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="grow">Jadwal ini dapat dilihat siapa saja. Dosen yang akan memilih atau mengubah jadwal silakan masuk dengan akun SIMTESIS.</span><a class="btn sm primary" href="#/login">Masuk dosen</a></div>';
    app.innerHTML = warn + '<div class="page-head"><div><h1>Jadwal kuliah</h1><p>' + esc(plabel(S.P)) + ' · kuliah tatap muka hari Jumat dan Sabtu</p></div>' +
      (isAdmin() ? '<div class="row"><button class="btn" id="btnXl" data-busy="Menyiapkan…">⬇ Unduh Excel (format resmi)</button><button class="btn warn" id="btnClr">Kosongkan periode</button></div>' : '') + '</div>' +
      perBar() +
      '<div class="stats" style="margin-top:16px">' + stat(L.length, 'MK kuliah periode ini', true) + stat(done, 'Sudah terjadwal') + stat(L.length - done, 'Belum terjadwal') +
      (mineN !== null ? stat(mineN, 'Jadwal saya (koordinator/anggota)') : '') + '</div>' +
      '<div id="jdBody"></div>';
    drawJadwal();
    app.onclick = function (e) {
      if (perClick(e, viewJadwalRe)) return;
      if (e.target.closest('#btnXl')) { busy(e.target.closest('#btnXl'), exportXlsx); return; }
      if (e.target.closest('#btnClr')) { kosongkanModal(); return; }
      var it = e.target.closest('[data-mk]');
      if (it) { S.selMk = S.selMk === it.dataset.mk ? null : it.dataset.mk; drawJadwal(); return; }
      if (e.target.closest('[data-unsel]')) { S.selMk = null; drawJadwal(); return; }
      var pk = e.target.closest('[data-pick]');
      if (pk) { pilihModal(Number(pk.dataset.pick)); return; }
      var c = e.target.closest('[data-cell]');
      if (c) { detailModal(c.dataset.cell); return; }
    };
    app.onchange = function (e) {
      if (perChange(e, viewJadwalRe)) return;
      if (e.target.id === 'fMine') { S.mine = e.target.checked; localStorage.setItem('simjadwal_mine', S.mine ? '1' : '0'); drawJadwal(); }
    };
  }
  function viewJadwalRe() { app.innerHTML = '<div class="loading-page"><div class="spinner"></div></div>'; viewJadwal().catch(function (e) { toast(e.message, 'err'); }); }
  function stat(v, l, hl) { return '<div class="card stat' + (hl ? ' hl' : '') + '"><div class="v">' + v + '</div><div class="l">' + esc(l) + '</div></div>'; }

  function drawJadwal() {
    var staff = isStaff();
    var html = '<div class="jd-grid' + (staff ? '' : ' full') + '">';
    if (staff) html += mkPanel();
    html += '<section class="card" style="overflow:hidden">' + pickBar() + '<div class="table-wrap">' + tabelJadwal() + '</div></section></div>';
    html += '<p class="small muted" style="margin-top:10px">Jadwal diperbarui otomatis setiap 30 detik. ' + (staff ? 'Klik jadwal yang sudah terisi untuk melihat rincian, mengubah tim, memindah, atau membatalkan.' : 'Klik jadwal untuk melihat dosen pengampu. *) koordinator.') + '</p>';
    $('#jdBody').innerHTML = html;
  }

  function mkPanel() {
    var L = kuliahPeriode();
    if (S.mine && isDosen()) L = L.filter(mineMk);
    var grp = ['MST', 'M', 'S', 'T'].map(function (k) {
      var a = L.filter(function (m) { return m.konsentrasi === k; });
      if (!a.length) return '';
      return '<div class="mk-grp">' + esc(namaKons(k)) + '</div>' + a.map(function (m) {
        var b = bookingOf(m.kunci);
        var st = b ? '<div class="st ok">✓ ' + esc(slotTxt(b.baris)) + ' · ' + esc(dn(b.koordinator).split(',')[0]) + '</div>' : '<div class="st muted">Belum dijadwalkan</div>';
        return '<button class="mk-it' + (S.selMk === m.kunci ? ' on' : '') + '" data-mk="' + esc(m.kunci) + '"><span class="nm">' + esc(m.nama) +
          (isDosen() && teamOf(m).indexOf(S.user.username) >= 0 ? '<span class="mine-tag">tim Anda</span>' : '') + '</span>' +
          '<span class="sm">' + esc(m.kode) + ' · ' + m.sks + ' SKS · ' + sifat(m) + '</span>' + st + '</button>';
      }).join('');
    }).join('');
    return '<section class="card" style="overflow:hidden"><div class="toolbar" style="align-items:center"><b class="grow" style="font-size:15px">Mata kuliah · paket ' + paketOf(S.P) + '</b>' +
      (isDosen() ? '<label class="row small" style="gap:6px"><input type="checkbox" id="fMine"' + (S.mine ? ' checked' : '') + '> MK saya</label>' : '') + '</div>' +
      '<div class="mk-list">' + (grp || '<div class="empty">Tidak ada MK yang mencantumkan nama Anda pada periode ini. Matikan filter "MK saya" untuk melihat semua.</div>') + '</div></section>';
  }

  function pickBar() {
    if (!isStaff()) return '';
    var m = S.selMk && mkBy(S.selMk);
    if (!m) return '<div class="pick-bar"><span class="muted">Pilih mata kuliah di daftar kiri, lalu klik <b>Pilih jam ini</b> pada slot yang tersedia.</span></div>';
    var b = bookingOf(m.kunci);
    return '<div class="pick-bar"><span class="grow">Memilih jam untuk <b>' + esc(m.nama) + '</b> · ' + esc(namaKons(m.konsentrasi)) +
      (b ? ' · saat ini ' + esc(slotTxt(b.baris)) + ' (pilih slot lain untuk memindah)' : '') + '</span><button class="btn sm" data-unsel="1">Batal memilih</button></div>';
  }

  function tabelJadwal() {
    var K = konsList(), m = isStaff() && S.selMk ? mkBy(S.selMk) : null;
    var meDosen = isDosen() ? S.user.username : null;
    var h = '<table class="jd"><thead><tr><th>Jam</th>' + K.map(function (k) { return '<th>' + esc(k.nama) + '</th>'; }).join('') + '</tr></thead><tbody>';
    var hari = '';
    M().slot.forEach(function (s) {
      if (s.hari !== hari) { hari = s.hari; h += '<tr class="hari"><td colspan="' + (K.length + 1) + '">Hari: ' + esc(hari) + '</td></tr>'; }
      h += '<tr><td class="jam">' + esc(s.mulai) + '<small>– ' + esc(s.selesai) + '</small></td>';
      var shared = rows().filter(function (r) { return r.baris === s.baris && r.konsentrasi === 'MST'; })[0];
      if (shared) h += '<td colspan="' + K.length + '">' + cellHtml(shared) + '</td>';
      else K.forEach(function (k) {
        var r = cellAt(s.baris, k.k);
        h += '<td>' + (r ? cellHtml(r) : freeHtml(s.baris, k.k, m, meDosen)) + '</td>';
      });
      h += '</tr>';
      M().istirahat.forEach(function (x) { if (x.setelah === s.baris) h += '<tr class="ist"><td colspan="' + (K.length + 1) + '">Istirahat ' + esc(x.jam) + '</td></tr>'; });
    });
    return h + '</tbody></table>';
  }
  function cellHtml(r) {
    var mk = mkBy(r.mk), mine = isStaff() && inSlot(r, S.user.username);
    return '<div class="cell k-' + esc(r.konsentrasi) + (mine ? ' mine' : '') + '" data-cell="' + esc(r.mk) + '" title="Lihat rincian"><b>' + esc(mk ? mk.nama : r.mk) + '</b>' +
      '<div class="ds">' + esc(dn(r.koordinator)) + '*' + (r.tim.length ? '<br>' + r.tim.map(function (u) { return esc(dn(u)); }).join('<br>') : '') + '</div></div>';
  }
  function freeHtml(baris, k, m, meDosen) {
    if (!m) return '<div class="slot-free">Tersedia</div>';
    if (m.konsentrasi.indexOf(k) < 0) return '<div class="slot-free" style="opacity:.5">—</div>';
    var b = bookingOf(m.kunci);
    if (b && !canEdit(b)) return '<div class="slot-free no">MK sudah dijadwalkan dosen lain</div>';
    var other = m.konsentrasi.split('').filter(function (x) { var c = cellAt(baris, x); return c && c.mk !== m.kunci; });
    if (other.length) return '<div class="slot-free no">Konsentrasi lain di jam ini sudah terisi</div>';
    var bz = meDosen && busyAt(baris, meDosen, m.kunci);
    if (bz) return '<div class="slot-free no">Bentrok: Anda mengajar ' + esc((mkBy(bz.mk) || {}).nama || bz.mk) + '</div>';
    return '<div class="slot-free ok"><button class="btn sm primary" data-pick="' + baris + '">Pilih jam ini</button></div>';
  }

  // ------------------------------------------------------------ modal
  function modal(html, onSubmit) {
    var m = $('#modal');
    m.innerHTML = '<div class="card box">' + html + '</div>';
    m.hidden = false;
    var close = function () { m.hidden = true; m.innerHTML = ''; };
    m.onclick = function (e) { if (e.target === m || e.target.closest('[data-close]')) close(); };
    var f = $('form', m);
    if (f) f.onsubmit = function (e) {
      e.preventDefault();
      var btn = e.submitter && e.submitter.type === 'submit' ? e.submitter : $('button[type=submit]', f);
      busy(btn, function () { return onSubmit(formData(f), btn && btn.value).then(function (keep) { if (keep !== true) close(); }); });
    };
    var first = $('input,select', m); if (first) first.focus();
    return m;
  }

  function teamBox(pool, checked, koor) {
    var list = pool.filter(function (u, i) { return u !== koor && pool.indexOf(u) === i; });
    var others = M().dosen.filter(function (d) { return d.username !== koor && list.indexOf(d.username) < 0; });
    return '<div class="team-box" id="teamBox">' + (list.length ? list.map(function (u) {
      return '<label><input type="checkbox" name="tim" data-multi="1" value="' + esc(u) + '"' + (checked.indexOf(u) >= 0 ? ' checked' : '') + '> ' + esc(dn(u)) + '</label>';
    }).join('') : '<div class="small faint" style="padding:3px 0">Belum ada anggota tim di kurikulum (dosen SIMTESIS).</div>') +
      '<select id="addTim" style="margin-top:6px">' + opt(others.map(function (d) { return { v: d.username, l: d.nama }; }), '', '+ Tambah anggota tim…') + '</select></div>';
  }
  function bindTeamBox(m) {
    var sel = $('#addTim', m);
    if (sel) sel.onchange = function () {
      if (!sel.value) return;
      var lab = document.createElement('label');
      lab.innerHTML = '<input type="checkbox" name="tim" data-multi="1" value="' + esc(sel.value) + '" checked> ' + esc(dn(sel.value));
      sel.parentNode.insertBefore(lab, sel);
      sel.querySelector('option[value="' + sel.value.replace(/"/g, '') + '"]').remove(); sel.value = '';
    };
  }
  function warnTim(baris, list, kecuali) {
    return list.map(function (u) { var b = busyAt(baris, u, kecuali); return b ? dn(u) + ' sudah mengajar ' + ((mkBy(b.mk) || {}).nama || b.mk) + ' di jam ini.' : ''; }).filter(String);
  }

  function pilihModal(baris) {
    var m = mkBy(S.selMk); if (!m) return;
    var b = bookingOf(m.kunci), s = slotBy(baris), admin = isAdmin();
    var tim0 = teamOf(m);
    var koor = b ? b.koordinator : (admin ? (tim0[0] || '') : S.user.username);
    var checked = b ? b.tim : tim0.filter(function (u) { return u !== koor; });
    var pool = tim0.concat(b ? b.tim : []);
    var bukanTim = !admin && tim0.length && tim0.indexOf(S.user.username) < 0;
    var md = modal('<h3>' + (b ? 'Pindahkan jadwal' : 'Simpan jadwal') + '</h3>' +
      '<dl class="kv"><dt>Mata kuliah</dt><dd>' + esc(m.nama) + '<div class="small muted">' + esc(m.kode) + ' · ' + m.sks + ' SKS · ' + sifat(m) + '</div></dd>' +
      '<dt>Konsentrasi</dt><dd><span class="chip nodot k-' + esc(m.konsentrasi) + '">' + esc(namaKons(m.konsentrasi)) + '</span></dd>' +
      '<dt>Hari, jam</dt><dd>' + esc(s.hari + ', ' + s.mulai + '–' + s.selesai) + (b ? '<div class="small muted">sebelumnya ' + esc(slotTxt(b.baris)) + '</div>' : '') + '</dd>' +
      '<dt>Periode</dt><dd>' + esc(plabel(S.P)) + '</dd></dl><form>' +
      '<div class="field"><label class="f">Dosen koordinator</label>' + (admin
        ? '<select name="koordinator" required>' + opt(M().dosen.map(function (d) { return { v: d.username, l: d.nama }; }), koor, '— pilih dosen —') + '</select>'
        : '<input type="text" value="' + esc(dn(koor)) + '" disabled>') + '</div>' +
      '<div class="field"><label class="f">Anggota tim pengajar</label>' + teamBox(pool, checked, koor) + '<div class="hint">Diambil dari tim di kurikulum. Centang yang ikut mengajar; tambahkan dosen lain bila perlu.</div></div>' +
      '<div id="pWarn"></div>' +
      (bukanTim ? '<div class="alert info" style="margin-bottom:14px">Nama Anda tidak tercantum di tim MK ini pada kurikulum. Jadwal tetap bisa disimpan.</div>' : '') +
      '<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary" data-busy="Menyimpan…">' + (b ? 'Pindahkan ke jam ini' : 'Simpan jadwal') + '</button></div></form>',
      function (d) {
        return api('pilih', { periode: pid(S.P), baris: baris, mk: m.kunci, koordinator: d.koordinator, tim: d.tim || [] }).then(function (J) {
          S.J = J; S.selMk = null; renderJadwal(); toast('Jadwal tersimpan: ' + m.nama + ', ' + slotTxt(baris) + '.', 'ok');
        });
      });
    bindTeamBox(md);
    var upd = function () {
      var d = formData($('form', md)), k = admin ? d.koordinator : koor;
      var w = warnTim(baris, (d.tim || []).filter(function (u) { return u !== k; }), m.kunci);
      if (admin && k) { var bk = busyAt(baris, k, m.kunci); if (bk) w.unshift(dn(k) + ' (koordinator) sudah mengajar ' + ((mkBy(bk.mk) || {}).nama || bk.mk) + ' di jam ini.'); }
      $('#pWarn', md).innerHTML = w.length ? '<div class="alert warn" style="margin-bottom:14px"><b>Bentrok jadwal:</b><ul>' + w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '';
    };
    md.onchange = upd; upd();
  }

  function detailModal(k) {
    var r = bookingOf(k), m = mkBy(k); if (!r) return;
    var ed = canEdit(r) && isStaff();
    var md = modal('<h3>' + esc(m ? m.nama : k) + '</h3>' +
      '<dl class="kv"><dt>Kode · SKS</dt><dd>' + esc(m ? m.kode + ' · ' + m.sks + ' SKS · ' + sifat(m) : '-') + '</dd>' +
      '<dt>Konsentrasi</dt><dd><span class="chip nodot k-' + esc(r.konsentrasi) + '">' + esc(namaKons(r.konsentrasi)) + '</span></dd>' +
      '<dt>Hari, jam</dt><dd>' + esc(slotTxt(r.baris)) + '</dd>' +
      '<dt>Koordinator</dt><dd>' + esc(dn(r.koordinator)) + '</dd>' +
      '<dt>Anggota tim</dt><dd>' + (r.tim.length ? r.tim.map(function (u) { return esc(dn(u)); }).join('<br>') : '<span class="faint">—</span>') + '</dd>' +
      '<dt>Diperbarui</dt><dd class="small">' + fmt(r.waktu) + '</dd></dl>' +
      (ed ? '<form><div class="field"><label class="f">Ubah anggota tim</label>' + teamBox(teamOf(m || { tim: {} }).concat(r.tim), r.tim, r.koordinator) + '</div>' +
        (isAdmin() ? '<div class="field"><label class="f">Koordinator</label><select name="koordinator">' + opt(M().dosen.map(function (d) { return { v: d.username, l: d.nama }; }), r.koordinator) + '</select></div>' : '') +
        '<div class="row between"><div class="row"><button type="submit" class="btn warn" name="aksi" value="batal" data-busy="Membatalkan…">Batalkan jadwal</button><button type="button" class="btn" data-pindah="1">Pindahkan jam</button></div>' +
        '<div class="row"><button type="button" class="btn" data-close>Tutup</button><button type="submit" class="btn primary" name="aksi" value="tim" data-busy="Menyimpan…">Simpan tim</button></div></div></form>'
        : '<p class="small muted">' + (isStaff() ? 'Hanya koordinator, dosen yang memilih jadwal ini, atau admin prodi yang dapat mengubahnya.' : '') + '</p><div class="row" style="justify-content:flex-end"><button class="btn" data-close>Tutup</button></div>'),
      function (d, aksi) {
        if (aksi === 'batal') {
          if (!md.dataset.yakin) { md.dataset.yakin = '1'; toast('Klik "Batalkan jadwal" sekali lagi untuk memastikan.'); return Promise.resolve(true); }
          return api('batal', { periode: pid(S.P), mk: k }).then(function (J) { S.J = J; renderJadwal(); toast('Jadwal ' + (m ? m.nama : k) + ' dibatalkan.', 'ok'); });
        }
        return api('ubahTim', { periode: pid(S.P), mk: k, tim: d.tim || [], koordinator: d.koordinator }).then(function (J) { S.J = J; renderJadwal(); toast('Tim pengajar disimpan.', 'ok'); });
      });
    bindTeamBox(md);
    var pd = $('[data-pindah]', md);
    if (pd) pd.onclick = function () { md.hidden = true; md.innerHTML = ''; S.selMk = k; drawJadwal(); toast('Pilih slot baru untuk ' + (m ? m.nama : k) + '.'); };
  }

  function kosongkanModal() {
    modal('<h3>Kosongkan jadwal ' + esc(plabel(S.P)) + '?</h3><p class="muted">Semua jadwal pada periode ini (' + rows().length + ' MK) akan dihapus. Tindakan ini tidak dapat dibatalkan.</p>' +
      '<form><div class="field"><label class="f">Ketik KOSONGKAN untuk melanjutkan</label><input type="text" name="ok" autocomplete="off"></div>' +
      '<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn warn" data-busy="Menghapus…">Kosongkan</button></div></form>',
      function (d) {
        if (String(d.ok).trim().toUpperCase() !== 'KOSONGKAN') return Promise.reject(new Error('Ketik KOSONGKAN untuk melanjutkan.'));
        return api('kosongkan', { periode: pid(S.P) }).then(function (J) { S.J = J; renderJadwal(); toast('Jadwal periode ini dikosongkan.', 'ok'); });
      });
  }

  // ------------------------------------------------------------ unduh
  function bookedRows() {
    return rows().slice().sort(function (a, b) { return a.baris - b.baris || a.konsentrasi.localeCompare(b.konsentrasi); });
  }
  function exportCsv() {
    var q = function (v) { v = String(v === null || v === undefined ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var head = ['Periode', 'Paket', 'Hari', 'Jam', 'Konsentrasi', 'Kode', 'Mata kuliah', 'SKS', 'Koordinator', 'Anggota tim'];
    var lines = [head.map(q).join(',')].concat(bookedRows().map(function (r) {
      var m = mkBy(r.mk) || {}, s = slotBy(r.baris) || {};
      return [plabel(S.P), paketOf(S.P), s.hari, s.mulai + '–' + s.selesai, namaKons(r.konsentrasi), m.kode, m.nama, m.sks, dn(r.koordinator), r.tim.map(dn).join('; ')].map(q).join(',');
    }));
    unduh(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'jadwal-kuliah-' + pid(S.P) + '.csv');
  }
  function unduh(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  function loadExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
      s.onload = function () { ok(window.ExcelJS); }; s.onerror = function () { no(new Error('Pustaka Excel gagal dimuat. Periksa koneksi internet, atau gunakan tombol CSV.')); };
      document.head.appendChild(s);
    });
  }
  function tglIndo() {
    var d = new Date(Date.now() + 7 * 3600000);
    return d.getUTCDate() + ' ' + ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  function exportXlsx() {
    return loadExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook(); wb.creator = 'SIMJADWAL';
      var set = M().pengaturan, K = konsList(), sem = S.P[1] === 1 ? 'GASAL' : 'GENAP', ta = S.P[0] + '/' + (S.P[0] + 1);
      var thin = { style: 'thin' }, box = { top: thin, left: thin, bottom: thin, right: thin };
      var F = 'Arial';
      var title = function (ws, lines, ncol) {
        lines.forEach(function (t, i) {
          var r = ws.addRow([t]); ws.mergeCells(r.number, 1, r.number, ncol);
          r.getCell(1).font = { name: F, bold: true, size: i === 0 ? 13 : 11 }; r.getCell(1).alignment = { horizontal: 'center' };
        });
        ws.addRow([]);
      };
      var ttd = function (ws, col) {
        ws.addRow([]);
        var put = function (t, bold) { var r = ws.addRow([]); var c = r.getCell(col); c.value = t; c.font = { name: F, bold: !!bold, underline: !!bold }; };
        put((set.ttd_kota || 'Yogyakarta') + ', ' + tglIndo()); put(set.ttd_jabatan || ''); ws.addRow([]); ws.addRow([]); ws.addRow([]); put(set.ttd_nama || '', true);
      };
      var head = function (r) { r.eachCell(function (c) { c.font = { name: F, bold: true }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = box; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F0' } }; }); };
      var dayGroups = []; M().slot.forEach(function (s) { var g = dayGroups[dayGroups.length - 1]; if (!g || g.hari !== s.hari) dayGroups.push(g = { hari: s.hari, slot: [] }); g.slot.push(s); });

      // 1) lembar gabungan (format Gasal 2025/2026)
      var ws = wb.addWorksheet('JADWAL KULIAH MTS', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
      ws.columns = [{ width: 16 }].concat(K.map(function () { return { width: 42 }; }));
      title(ws, ['JADWAL KULIAH SEMESTER ' + sem + ' TAHUN AKADEMIK ' + ta, 'MAGISTER TEKNIK SIPIL FAKULTAS TEKNIK UNIVERSITAS JANABADRA'], K.length + 1);
      dayGroups.forEach(function (g) {
        ws.addRow(['Hari : ' + g.hari]).getCell(1).font = { name: F, bold: true };
        head(ws.addRow(['JAM'].concat(K.map(function (k) { return k.nama.toUpperCase(); }))));
        g.slot.forEach(function (s) {
          var shared = rows().filter(function (r) { return r.baris === s.baris && r.konsentrasi === 'MST'; })[0];
          var vals = K.map(function (k) { var r = shared || cellAt(s.baris, k.k); if (!r) return ''; var m = mkBy(r.mk); return (m ? m.nama : r.mk) + '\n' + dn(r.koordinator) + '*)' + r.tim.map(function (u) { return '\n' + dn(u); }).join(''); });
          var row = ws.addRow([s.mulai.replace('.', ':') + ' - ' + s.selesai.replace('.', ':')].concat(vals));
          if (shared) ws.mergeCells(row.number, 2, row.number, K.length + 1);
          row.eachCell({ includeEmpty: true }, function (c, i) { c.border = box; c.font = { name: F, size: 10 }; c.alignment = { vertical: 'middle', horizontal: i === 1 ? 'center' : 'left', wrapText: true }; });
          var n = Math.max.apply(null, vals.map(function (v) { return v ? v.split('\n').length : 1; }));
          row.height = Math.max(30, 14 * n + 4);
          M().istirahat.forEach(function (x) {
            if (x.setelah !== s.baris) return;
            var ir = ws.addRow([x.jam.replace(/\./g, ':').replace('–', '-'), 'Istirahat']);
            ws.mergeCells(ir.number, 2, ir.number, K.length + 1);
            ir.eachCell({ includeEmpty: true }, function (c) { c.border = box; c.font = { name: F, italic: true, size: 10 }; c.alignment = { horizontal: 'center' }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } }; });
          });
        });
        ws.addRow([]);
      });
      ws.addRow(['*) Koordinator']).getCell(1).font = { name: F, italic: true, size: 9 };
      ttd(ws, K.length + 1);

      // 2) lembar per bidang (format Genap 2023/2024)
      K.forEach(function (k) {
        var w = wb.addWorksheet(k.k === 'M' ? 'Jadwal Menkon' : k.k === 'S' ? 'Jadwal PSDA' : 'Transportasi', { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
        w.columns = [{ width: 18 }, { width: 44 }, { width: 46 }];
        title(w, ['JADWAL KULIAH SEMESTER ' + sem + ' TAHUN AKADEMIK ' + ta, k.bidang, 'MAGISTER TEKNIK SIPIL FAKULTAS TEKNIK UNIVERSITAS JANABADRA'], 3);
        dayGroups.forEach(function (g) {
          var isi = g.slot.map(function (s) { return { s: s, r: cellAt(s.baris, k.k) }; }).filter(function (x) { return x.r; });
          w.addRow(['Hari : ' + (g.hari === 'Jumat' ? "Jum'at" : g.hari)]).getCell(1).font = { name: F, bold: true };
          head(w.addRow(['JAM', 'MATA KULIAH', 'DOSEN PENGASUH']));
          if (!isi.length) { var er = w.addRow(['', '(belum ada jadwal)', '']); er.eachCell({ includeEmpty: true }, function (c) { c.border = box; c.font = { name: F, italic: true, size: 10, color: { argb: 'FF888888' } }; }); }
          isi.forEach(function (x) {
            var m = mkBy(x.r.mk), ds = [dn(x.r.koordinator) + '*)'].concat(x.r.tim.map(dn));
            var row = w.addRow([x.s.mulai + ' ~ ' + x.s.selesai, (m ? m.nama : x.r.mk) + (m ? '\n(' + m.kode + ', ' + m.sks + ' SKS)' : ''), ds.join('\n')]);
            row.eachCell({ includeEmpty: true }, function (c, i) { c.border = box; c.font = { name: F, size: 10 }; c.alignment = { vertical: 'middle', horizontal: i === 1 ? 'center' : 'left', wrapText: true }; });
            row.height = Math.max(32, 14 * Math.max(ds.length, 2) + 4);
          });
          w.addRow([]);
        });
        w.addRow(['*) Koordinator']).getCell(1).font = { name: F, italic: true, size: 9 };
        ttd(w, 3);
      });
      return wb.xlsx.writeBuffer().then(function (buf) {
        unduh(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
          'jadwal_kuliah_semester_' + (S.P[1] === 1 ? 'ganjil' : 'genap') + '_' + S.P[0] + '-' + (S.P[0] + 1) + '.xlsx');
        toast('File Excel jadwal ' + plabel(S.P) + ' diunduh.', 'ok');
      });
    });
  }

  // ------------------------------------------------------------ MK DITAWARKAN
  function viewMK() {
    var p = S.P, pk = paketOf(p), q = p, path = [];
    for (var i = 0; i < 3; i++) { path.push('<div class="' + (i === 0 ? 'on' : '') + '">Smt ' + (i + 1) + ': paket ' + paketOf(q) + ' · ' + esc(plabel(q)) + '</div>'); q = nxt(q); }
    var K = konsList();
    app.innerHTML = '<div class="page-head"><div><h1>Mata kuliah yang keluar</h1><p>Setiap periode, gasal maupun genap, satu paket MK keluar untuk ketiga konsentrasi. Urutan paket 1 → 2 → 3 berulang.</p></div></div>' +
      perBar() +
      '<div class="section-title">Alur mahasiswa yang masuk ' + esc(plabel(p)) + '</div><div class="flow path" style="margin-top:0">' + path.join('') + '</div>' +
      '<div class="section-title">Paket semester ' + pk + ' · ' + esc(plabel(p)) + '</div>' +
      '<div class="grid3" style="gap:16px">' + K.map(function (k) {
        var a = mkFor(k.k, pk), z = mkFor(k.k, 0);
        return '<section class="card kbar-' + k.k + '" style="overflow:hidden"><div class="pad" style="padding-bottom:10px"><h3 style="font-size:16px">' + esc(k.nama) + '</h3>' +
          '<div class="small muted">Paket ' + pk + ' · ' + sksSum(a) + ' SKS · ' + a.length + ' MK</div></div>' + mkTable(a, k.k) +
          '<div class="mk-grp" style="position:static;border-top:1px solid var(--line)">Semester 0 · bisa diambil kapan saja</div>' + mkTable(z, k.k) + '</section>';
      }).join('') + '</div>';
    app.onclick = function (e) { perClick(e, viewMK); };
    app.onchange = function (e) { perChange(e, viewMK); };
  }
  function mkTable(a, k) {
    return '<table class="t compact"><tbody>' + a.map(function (m) {
      var t = teamOf(m, k);
      return '<tr><td><b style="display:block">' + esc(m.nama) + '</b><span class="small muted">' + esc(m.kode) + ' · ' + sifat(m) + (m.konsentrasi === 'MST' && m.kuliah ? ' · kelas bersama' : '') + (m.catatan ? ' · ' + esc(m.catatan) : '') + '</span>' +
        '<div class="small" style="margin-top:3px">' + (t.length ? t.map(function (u) { return esc(dn(u)); }).join('; ') : '<span class="faint">pengampu belum dicantumkan</span>') + '</div></td><td style="text-align:right;white-space:nowrap"><b>' + m.sks + '</b> SKS</td></tr>';
    }).join('') + '</tbody></table>';
  }

  // ------------------------------------------------------------ REKAP 5 TAHUN
  function rekapPeriods() { var out = [], p = nowP(); for (var i = 0; i < 10; i++) { out.push(p); p = nxt(p); } return out; }
  function viewRekap() {
    var L = rekapPeriods(), K = konsList();
    app.innerHTML = '<div class="page-head"><div><h1>Rekap 5 tahun</h1><p>Mata kuliah yang keluar ' + esc(plabel(L[0])) + ' sampai ' + esc(plabel(L[L.length - 1])) + '. Klik baris untuk membuka rinciannya.</p></div>' +
      '<button class="btn" id="btnRk">⬇ Unduh CSV</button></div>' +
      '<div class="card table-wrap"><table class="t"><thead><tr><th>Periode</th><th>Mulai</th><th>Paket</th>' + K.map(function (k) { return '<th>' + esc(k.nama) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      L.map(function (p) {
        var pk = paketOf(p);
        return '<tr class="click" data-p="' + pid(p) + '"><td><b>' + esc(plabel(p)) + '</b>' + (pid(p) === pid(nowP()) ? '<br><span class="per-now">berjalan</span>' : '') + '</td><td style="white-space:nowrap">' + (p[1] === 1 ? 'Sep ' + p[0] : 'Mar ' + (p[0] + 1)) + '</td>' +
          '<td><span class="chip nodot k-MST">Paket ' + pk + '</span></td>' + K.map(function (k) {
            return '<td class="cl small">' + mkFor(k.k, pk).map(function (m) { return '<div>' + esc(m.nama) + ' (' + m.sks + ')</div>'; }).join('') + '</td>';
          }).join('') + '</tr>';
      }).join('') + '</tbody></table></div><p class="small muted" style="margin-top:10px">Semester 0 (Tesis 1, Tesis 2, Publikasi) keluar di setiap periode.</p>';
    app.onclick = function (e) {
      if (e.target.closest('#btnRk')) {
        var q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
        var out = [['Periode', 'Mulai', 'Paket', 'Konsentrasi', 'Kode', 'Mata kuliah', 'SKS', 'Sifat', 'Tim (kurikulum)'].map(q).join(',')];
        L.forEach(function (p) { var pk = paketOf(p); K.forEach(function (k) { mkFor(k.k, pk).concat(mkFor(k.k, 0)).forEach(function (m) { out.push([plabel(p), p[1] === 1 ? 'Sep ' + p[0] : 'Mar ' + (p[0] + 1), m.paket ? 'Semester ' + pk : 'Semester 0', k.nama, m.kode, m.nama, m.sks, sifat(m), teamOf(m, k.k).map(dn).join('; ')].map(q).join(',')); }); }); });
        unduh(new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'rekap-mk-5-tahun.csv'); return;
      }
      var tr = e.target.closest('[data-p]');
      if (tr) { var a = tr.dataset.p.split('-').map(Number); S.P = a; sessionStorage.setItem('simjadwal_p', JSON.stringify(a)); go('#/mk'); }
    };
  }

  // ------------------------------------------------------------ PENGATURAN (admin)
  function viewPengaturan() {
    var st = M().pengaturan, ys = []; for (var y = M().tahunMin; y <= M().tahunMax; y++) ys.push({ v: y, l: y + '/' + (y + 1) });
    app.innerHTML = '<div class="page-head"><div><h1>Pengaturan</h1><p>Acuan rotasi paket MK dan penanda tangan jadwal resmi.</p></div></div>' +
      '<form id="fSet" class="stack"><section class="card pad"><h3 style="font-size:16px;margin-bottom:6px">Acuan rotasi paket</h3>' +
      '<p class="small muted mt0" style="margin-bottom:14px">Tetapkan satu periode dan paket yang keluar pada periode itu. Periode lain dihitung otomatis (1 → 2 → 3 → 1 …).</p>' +
      '<div class="grid3"><div class="field"><label class="f">Tahun akademik</label><select name="acuan_tahun">' + opt(ys, st.acuan_tahun) + '</select></div>' +
      '<div class="field"><label class="f">Semester</label><select name="acuan_semester">' + opt([{ v: '1', l: 'Gasal' }, { v: '2', l: 'Genap' }], st.acuan_semester) + '</select></div>' +
      '<div class="field"><label class="f">Paket yang keluar</label><select name="acuan_paket">' + opt(['1', '2', '3'].map(function (x) { return { v: x, l: 'Paket semester ' + x }; }), st.acuan_paket) + '</select></div></div>' +
      '<div class="small muted">Pratinjau:</div><div class="prev-rot" id="prev"></div></section>' +
      '<section class="card pad"><h3 style="font-size:16px;margin-bottom:14px">Penanda tangan jadwal resmi (Excel)</h3>' +
      '<div class="grid3"><div class="field"><label class="f">Kota</label><input type="text" name="ttd_kota" value="' + esc(st.ttd_kota) + '"></div>' +
      '<div class="field"><label class="f">Jabatan</label><input type="text" name="ttd_jabatan" value="' + esc(st.ttd_jabatan) + '"></div>' +
      '<div class="field"><label class="f">Nama & gelar</label><input type="text" name="ttd_nama" value="' + esc(st.ttd_nama) + '"></div></div></section>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit" data-busy="Menyimpan…">Simpan pengaturan</button></div></form>' +
      '<div class="section-title">Data dosen & mata kuliah</div><div class="card pad small muted">Daftar dosen diambil langsung dari akun berperan <b>Dosen</b> di SIMTESIS (' + M().dosen.length + ' dosen aktif). Tambah atau ubah dosen melalui menu Pengguna di SIMTESIS. Data mata kuliah dan tim pengajarnya (username SIMTESIS) tersimpan di sheet <b>MataKuliah</b> pada spreadsheet SIMJADWAL; ubah langsung di Google Sheets, lalu muat ulang halaman ini.</div>';
    var prev = function () {
      var d = formData($('#fSet')), p = nowP(), out = [];
      for (var i = 0; i < 6; i++) { out.push('<span>' + esc(plabel(p)) + ': <b>paket ' + paketOf(p, d) + '</b></span>'); p = nxt(p); }
      $('#prev').innerHTML = out.join('');
    };
    prev();
    app.onchange = prev;
    $('#fSet').onsubmit = function (e) {
      e.preventDefault();
      busy($('#fSet button[type=submit]'), function () {
        return api('simpanPengaturan', formData($('#fSet'))).then(function (m) { S.meta = m; sessionStorage.setItem('simjadwal_meta', JSON.stringify(m)); toast('Pengaturan disimpan.', 'ok'); viewPengaturan(); });
      });
    };
  }

  // ------------------------------------------------------------ AKUN
  function viewAkun() {
    var u = S.user, peran = { admin: 'Admin Prodi', dosen: 'Dosen', pimpinan: 'Pimpinan (pemantauan)', mahasiswa: 'Mahasiswa' }[u.role] || u.role;
    app.innerHTML = '<div class="page-head"><div><h1>Akun</h1><p>Akun SIMJADWAL sama dengan akun SIMTESIS.</p></div></div>' +
      '<section class="card pad" style="max-width:640px"><dl class="kv"><dt>Nama</dt><dd>' + esc(u.nama) + '</dd><dt>Username</dt><dd>' + esc(u.username) + '</dd>' +
      '<dt>Peran</dt><dd><span class="role-chip ' + esc(u.role) + '">' + esc(peran) + '</span></dd>' + (u.email ? '<dt>Email</dt><dd>' + esc(u.email) + '</dd>' : '') +
      '</dl>' +
      '<div class="alert info">Password, nama, dan email diubah melalui menu <b>Akun</b> di SIMTESIS. Perubahan langsung berlaku di SIMJADWAL saat login berikutnya.</div>' +
      (M().simtesisUrl ? '<div style="margin-top:14px"><a class="btn primary" href="' + esc(M().simtesisUrl) + '" target="_blank" rel="noopener">Buka SIMTESIS ↗</a></div>' : '') + '</section>';
  }

  window.addEventListener('hashchange', router);
  router();
})();
