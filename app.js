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
    { re: /^#\/plotting$/, view: viewPlotting, role: 'admin' },
    { re: /^#\/mk$/, view: viewMK, role: 'admin' },
    { re: /^#\/rekap$/, view: viewRekap, role: 'admin' },
    { re: /^#\/dosen$/, view: viewDosen, role: 'admin' },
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
    if (r.role && (!S.user || [].concat(r.role).indexOf(S.user.role) < 0)) { go('#/'); return; }
    clearInterval(S.poll); S.poll = null;
    app.onclick = null; app.onchange = null; app.onsubmit = null; app.oninput = null;
    renderTopbar(h);
    app.innerHTML = '<div class="loading-page"><div class="spinner"></div></div>';
    window.scrollTo(0, 0);
    loadMeta().then(function () {
      var aktif = String(M().periodeAktif).split('-').map(Number);
      if (!isAdmin()) S.P = aktif;                       // umum & dosen: hanya periode aktif
      else if (!S.P) { var sp = safeJSON(sessionStorage.getItem('simjadwal_p')); S.P = sp && sp.length === 2 ? sp : aktif; }
      return r.view.apply(null, m.slice(1));
    }).catch(function (e) {
      app.innerHTML = '<div class="card pad" style="max-width:640px;margin:40px auto"><h3>Gagal memuat</h3><p class="muted">' + esc(e.message) +
        '</p><button class="btn primary" onclick="location.reload()">Muat ulang</button></div>';
    });
  }
  function loadMeta(paksa) {
    if (S.meta && !paksa) return Promise.resolve(S.meta);
    var cached = safeJSON(sessionStorage.getItem('simjadwal_meta'));
    return api('meta').then(function (m) { S.meta = m; sessionStorage.setItem('simjadwal_meta', JSON.stringify(m)); return m; })
      .catch(function (e) { if (cached) { S.meta = cached; return cached; } throw e; });
  }

  function renderTopbar(h) {
    var bar = $('#topbar');
    if (h.indexOf('#/login') === 0) { bar.hidden = true; return; }
    bar.hidden = false;
    var items = [['#/', 'Jadwal Kuliah']];
    if (isAdmin()) items = items.concat([['#/plotting', 'Plotting Dosen'], ['#/mk', 'MK Ditawarkan'], ['#/rekap', 'Rekap 5 Tahun'], ['#/dosen', 'Akun Dosen'], ['#/pengaturan', 'Pengaturan']]);
    if (S.token) items.push(['#/akun', 'Akun']);
    $('#nav').innerHTML = items.map(function (x) {
      var on = (x[0] === '#/' && (h === '#/' || h === '' || h === '#')) || (x[0] !== '#/' && h.indexOf(x[0]) === 0);
      return '<a href="' + x[0] + '" class="' + (on ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('');
    if (!S.token || !S.user) { $('#who').innerHTML = '<a class="btn sm" href="#/login" style="background:transparent;border-color:rgba(255,255,255,.3);color:#fff">Masuk dosen</a>'; return; }
    var peran = { admin: 'Admin Prodi', dosen: 'Dosen', pimpinan: 'Pemantauan' }[S.user.role] || S.user.role;
    $('#who').innerHTML = '<div class="name"><b>' + esc(S.user.nama) + '</b><small>' + esc(peran) + ' · ' + esc(S.user.username) + '</small></div><button id="btnLogout">Keluar</button>';
    $('#btnLogout').onclick = function () { api('logout').catch(function () { }); clearSession(); S.P = null; toast('Anda telah keluar.'); go('#/'); };
  }

  // ------------------------------------------------------------ login
  function viewLogin() {
    app.innerHTML = '<div class="auth-wrap"><div class="auth-hero">' +
      '<span class="eyebrow">MAGISTER TEKNIK SIPIL · FT UNIVERSITAS JANABADRA</span>' +
      '<h1>Atur jadwal kuliah, <span>pilih slot Anda sendiri.</span></h1>' +
      '<p>Prodi memplot dosen pengampu setiap mata kuliah, lalu dosen memilih sendiri jam kuliah Jumat dan Sabtu. Slot yang sudah dipilih tertutup untuk MK lain di konsentrasi yang sama, dan jadwal langsung tampil online.</p>' +
      '<div class="flow"><div>Plotting Dosen</div><div>Pilih Slot</div><div>Jadwal Online</div></div>' +
      '</div><div class="card auth-card">' +
      '<h2>Masuk dosen</h2><p class="sub">Gunakan akun SIMTESIS Anda: username dan password yang sama.</p>' +
      '<form id="fLogin"><div class="field"><label class="f" for="lu">Username / NIM / Email</label><input type="text" id="lu" autocomplete="username" required></div>' +
      '<div class="field"><label class="f" for="lp">Password</label><input type="password" id="lp" autocomplete="current-password" required></div>' +
      '<button class="btn primary block" type="submit" data-busy="Masuk…">Masuk</button></form>' +
      '<p class="small muted" style="margin-top:18px">Hanya ingin melihat jadwal? <a href="#/"><b>Buka jadwal kuliah</b></a> tanpa login.<br>Belum punya akun atau lupa password? Hubungi admin prodi.</p></div></div>';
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
    var p = S.P, pk = paketOf(p), aktif = pid(p) === M().periodeAktif;
    var info = '<div class="paket"><div class="n">' + pk + '</div><div class="l">MK yang keluar<b>Paket semester ' + pk + '</b>' + esc(pmon(p)) + '</div></div>';
    if (!isAdmin()) {
      return '<section class="card per-bar"><div><div class="small muted" style="font-weight:700">Periode aktif</div><div style="font-size:20px;font-weight:800">' + esc(plabel(p)) + '</div></div>' + info + '</section>';
    }
    var ys = []; for (var y = M().tahunMin; y <= M().tahunMax; y++) ys.push({ v: y, l: y + '/' + (y + 1) });
    return '<section class="card per-bar"><div class="ctl">' +
      '<button class="btn sm" data-per="prev" aria-label="Periode sebelumnya"' + (p[0] === M().tahunMin && p[1] === 1 ? ' disabled' : '') + '>◀</button>' +
      '<select id="perY" aria-label="Tahun akademik">' + opt(ys, p[0]) + '</select>' +
      '<span class="seg"><button data-sem="1" class="' + (p[1] === 1 ? 'on' : '') + '">Gasal</button><button data-sem="2" class="' + (p[1] === 2 ? 'on' : '') + '">Genap</button></span>' +
      '<button class="btn sm" data-per="next" aria-label="Periode berikutnya"' + (p[0] === M().tahunMax && p[1] === 2 ? ' disabled' : '') + '>▶</button>' +
      (aktif ? '<span class="per-now" title="Tampil untuk umum dan dibuka untuk dipilih dosen">Periode aktif</span>' : '<button class="btn sm link" data-per="now">Ke periode aktif</button>') +
      '</div>' + info + '</section>' +
      (aktif ? '' : '<div class="alert info" style="margin-top:12px">Periode ini hanya terlihat oleh admin. Umum dan dosen melihat periode aktif (' + esc(plabel(String(M().periodeAktif).split('-').map(Number))) + '). Ubah periode aktif di menu <a href="#/pengaturan"><b>Pengaturan</b></a>.</div>');
  }
  function setP(p, rerender) {
    if (!isAdmin() || p[0] < M().tahunMin || p[0] > M().tahunMax) return;
    S.P = p; S.selMk = null; sessionStorage.setItem('simjadwal_p', JSON.stringify(p)); rerender();
  }
  function perClick(e, rerender) {
    var b = e.target.closest('[data-per]');
    if (b) { var a = b.dataset.per; setP(a === 'prev' ? prv(S.P) : a === 'next' ? nxt(S.P) : String(M().periodeAktif).split('-').map(Number), rerender); return true; }
    var s = e.target.closest('[data-sem]');
    if (s) { setP([S.P[0], Number(s.dataset.sem)], rerender); return true; }
    return false;
  }
  function perChange(e, rerender) { if (e.target.id === 'perY') { setP([Number(e.target.value), S.P[1]], rerender); return true; } return false; }

  // ------------------------------------------------------------ data jadwal & plotting
  function rows() { return (S.J && S.J.jadwal) || []; }
  function plotOf(k) { return ((S.J && S.J.plot) || []).filter(function (p) { return p.mk === k; })[0] || null; }
  function pengampu(p) { return p ? [p.koordinator].concat(p.tim).filter(String) : []; }
  function bookingOf(k) { return rows().filter(function (r) { return r.mk === k; })[0] || null; }
  function cellAt(baris, k) { return rows().filter(function (r) { return r.baris === baris && r.konsentrasi.indexOf(k) >= 0; })[0] || null; }
  function inSlot(r, un) { return r.koordinator === un || r.tim.indexOf(un) >= 0; }
  function busyAt(baris, un, kecuali) { return rows().filter(function (r) { return r.baris === baris && r.mk !== kecuali && inSlot(r, un); })[0] || null; }
  function bolehAtur(k) { return isAdmin() || (isDosen() && S.J.aktif && pengampu(plotOf(k)).indexOf(S.user.username) >= 0); }
  function pengampuTxt(p, sep) { return p ? [esc(dn(p.koordinator)) + '*)'].concat(p.tim.map(function (u) { return esc(dn(u)); })).join(sep || '<br>') : '<span class="faint">belum diplot</span>'; }

  // ------------------------------------------------------------ JADWAL KULIAH
  function viewJadwal() {
    return api('jadwal', { periode: pid(S.P) }).then(function (J) { S.J = J; S.P = J.periode.split('-').map(Number); renderJadwal(); startPoll(); });
  }
  function startPoll() {
    clearInterval(S.poll);
    S.poll = setInterval(function () {
      if (document.hidden || !$('#modal').hidden || !$('#jdBody')) return;
      var want = pid(S.P);
      api('jadwal', { periode: want }).then(function (J) {
        if (want !== pid(S.P) || !$('#jdBody')) return;
        if (JSON.stringify([J.jadwal, J.plot]) !== JSON.stringify([S.J.jadwal, S.J.plot])) { S.J = J; drawJadwal(); }
      }).catch(function () { });
    }, 30000);
  }
  function mkSaya() { return isDosen() ? kuliahPeriode().filter(function (m) { return pengampu(plotOf(m.kunci)).indexOf(S.user.username) >= 0; }) : []; }

  function renderJadwal() {
    var L = kuliahPeriode(), done = L.filter(function (m) { return bookingOf(m.kunci); }).length;
    var warn = '', st;
    if (!S.token) warn = '<div class="alert info" style="margin-bottom:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="grow">Jadwal kuliah periode aktif. Dosen yang akan memilih slot jadwal silakan masuk dengan akun SIMTESIS.</span><a class="btn sm primary" href="#/login">Masuk dosen</a></div>';
    if (isDosen()) {
      var ms = mkSaya(), msDone = ms.filter(function (m) { return bookingOf(m.kunci); }).length;
      if (!ms.length) warn = '<div class="alert warn" style="margin-bottom:16px">Anda belum diplot mengajar pada ' + esc(plabel(S.P)) + '. Hubungi admin prodi bila seharusnya mengampu MK periode ini.</div>';
      else if (msDone < ms.length) warn = '<div class="alert info" style="margin-bottom:16px"><b>' + (ms.length - msDone) + ' MK yang Anda ampu belum dijadwalkan.</b> Pilih MK di daftar kiri, lalu klik <b>Pilih jam ini</b> pada slot yang tersedia.</div>';
      st = stat(ms.length, 'MK yang Anda ampu', true) + stat(msDone, 'Sudah dijadwalkan') + stat(ms.length - msDone, 'Belum dijadwalkan') + stat(done + '/' + L.length, 'Seluruh MK terjadwal');
    } else if (isAdmin()) {
      var belumPlot = L.filter(function (m) { return !plotOf(m.kunci); }).length;
      if (belumPlot) warn = '<div class="alert warn" style="margin-bottom:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="grow"><b>' + belumPlot + ' MK belum diplot dosen pengampunya.</b> Dosen baru bisa memilih slot setelah MK diplot.</span><a class="btn sm primary" href="#/plotting">Plotting dosen</a></div>';
      st = stat(L.length, 'MK kuliah periode ini', true) + stat(L.length - belumPlot, 'Sudah diplot') + stat(done, 'Sudah terjadwal') + stat(L.length - done, 'Belum terjadwal');
    } else {
      st = stat(L.length, 'MK kuliah periode ini', true) + stat(done, 'Sudah terjadwal') + stat(L.length - done, 'Belum terjadwal');
    }
    app.innerHTML = warn + '<div class="page-head"><div><h1>Jadwal kuliah</h1><p>' + esc(plabel(S.P)) + ' · kuliah tatap muka hari Jumat dan Sabtu · Kurikulum 2025</p></div>' +
      (isAdmin() ? '<div class="row"><button class="btn" id="btnXl" data-busy="Menyiapkan…">⬇ Unduh Excel (format resmi)</button><button class="btn warn" id="btnClr">Kosongkan periode</button></div>' : '') + '</div>' +
      perBar() + '<div class="stats" style="margin-top:16px">' + st + '</div><div id="jdBody"></div>';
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
    app.onchange = function (e) { perChange(e, viewJadwalRe); };
  }
  function viewJadwalRe() { app.innerHTML = '<div class="loading-page"><div class="spinner"></div></div>'; viewJadwal().catch(function (e) { toast(e.message, 'err'); }); }
  function stat(v, l, hl) { return '<div class="card stat' + (hl ? ' hl' : '') + '"><div class="v">' + v + '</div><div class="l">' + esc(l) + '</div></div>'; }

  function drawJadwal() {
    var panel = isAdmin() || (isDosen() && S.J.aktif);
    var html = '<div class="jd-grid' + (panel ? '' : ' full') + '">';
    if (panel) html += mkPanel();
    html += '<section class="card" style="overflow:hidden">' + pickBar() + '<div class="table-wrap">' + tabelJadwal() + '</div></section></div>';
    html += '<p class="small muted" style="margin-top:10px">*) koordinator. Jadwal diperbarui otomatis setiap 30 detik. Klik jadwal untuk melihat dosen pengampu' + (panel ? ', memindah, atau membatalkan.' : '.') + '</p>';
    $('#jdBody').innerHTML = html;
  }

  function mkPanel() {
    var L = isAdmin() ? kuliahPeriode() : mkSaya();
    var grp = ['MST', 'M', 'S', 'T'].map(function (k) {
      var a = L.filter(function (m) { return m.konsentrasi === k; });
      if (!a.length) return '';
      return '<div class="mk-grp">' + esc(namaKons(k)) + '</div>' + a.map(function (m) {
        var b = bookingOf(m.kunci), p = plotOf(m.kunci);
        var st = b ? '<div class="st ok">✓ ' + esc(slotTxt(b.baris)) + '</div>' : !p ? '<div class="st" style="color:var(--rev);font-weight:700">Belum diplot dosen</div>' : '<div class="st muted">Belum dijadwalkan</div>';
        return '<button class="mk-it' + (S.selMk === m.kunci ? ' on' : '') + '" data-mk="' + esc(m.kunci) + '"><span class="nm">' + esc(m.nama) + '</span>' +
          '<span class="sm">' + esc(m.kode) + ' · ' + m.sks + ' SKS' + (p ? ' · ' + esc(dn(p.koordinator).split(',')[0]) + (p.tim.length ? ' +' + p.tim.length : '') : '') + '</span>' + st + '</button>';
      }).join('');
    }).join('');
    return '<section class="card" style="overflow:hidden"><div class="toolbar" style="align-items:center"><b class="grow" style="font-size:15px">' + (isAdmin() ? 'Mata kuliah · paket ' + paketOf(S.P) : 'MK yang Anda ampu') + '</b></div>' +
      '<div class="mk-list">' + (grp || '<div class="empty">Belum ada MK yang diplot untuk Anda pada periode ini.</div>') + '</div></section>';
  }

  function pickBar() {
    if (!(isAdmin() || (isDosen() && S.J.aktif))) return '';
    var m = S.selMk && mkBy(S.selMk);
    if (!m) return '<div class="pick-bar"><span class="muted">Pilih mata kuliah di daftar kiri, lalu klik <b>Pilih jam ini</b> pada slot yang tersedia.</span></div>';
    var b = bookingOf(m.kunci), p = plotOf(m.kunci);
    if (!p) return '<div class="pick-bar" style="background:var(--rev-bg)"><span class="grow"><b>' + esc(m.nama) + '</b> belum diplot dosen pengampunya.</span><a class="btn sm primary" href="#/plotting">Plotting dosen</a><button class="btn sm" data-unsel="1">Batal</button></div>';
    return '<div class="pick-bar"><span class="grow">Memilih jam untuk <b>' + esc(m.nama) + '</b> · ' + esc(namaKons(m.konsentrasi)) +
      (b ? ' · saat ini ' + esc(slotTxt(b.baris)) + ' (pilih slot lain untuk memindah)' : '') + '</span><button class="btn sm" data-unsel="1">Batal memilih</button></div>';
  }

  function tabelJadwal() {
    var K = konsList(), m = S.selMk && bolehAtur(S.selMk) ? mkBy(S.selMk) : null;
    var h = '<table class="jd"><thead><tr><th>Jam</th>' + K.map(function (k) { return '<th>' + esc(k.nama) + '</th>'; }).join('') + '</tr></thead><tbody>';
    var hari = '';
    M().slot.forEach(function (s) {
      if (s.hari !== hari) { hari = s.hari; h += '<tr class="hari"><td colspan="' + (K.length + 1) + '">Hari: ' + esc(hari) + '</td></tr>'; }
      h += '<tr><td class="jam">' + esc(s.mulai) + '<small>– ' + esc(s.selesai) + '</small></td>';
      var shared = rows().filter(function (r) { return r.baris === s.baris && r.konsentrasi === 'MST'; })[0];
      if (shared) h += '<td colspan="' + K.length + '">' + cellHtml(shared) + '</td>';
      else K.forEach(function (k) { var r = cellAt(s.baris, k.k); h += '<td>' + (r ? cellHtml(r) : freeHtml(s.baris, k.k, m)) + '</td>'; });
      h += '</tr>';
      M().istirahat.forEach(function (x) { if (x.setelah === s.baris) h += '<tr class="ist"><td colspan="' + (K.length + 1) + '">Istirahat ' + esc(x.jam) + '</td></tr>'; });
    });
    return h + '</tbody></table>';
  }
  function cellHtml(r) {
    var mk = mkBy(r.mk), mine = isDosen() && inSlot(r, S.user.username);
    return '<div class="cell k-' + esc(r.konsentrasi) + (mine ? ' mine' : '') + '" data-cell="' + esc(r.mk) + '" title="Lihat rincian"><b>' + esc(mk ? mk.nama : r.mk) + '</b>' +
      '<div class="ds">' + pengampuTxt(r.koordinator ? r : null) + '</div></div>';
  }
  function freeHtml(baris, k, m) {
    if (!m) return '<div class="slot-free">' + (S.token ? 'Tersedia' : '') + '</div>';
    if (m.konsentrasi.indexOf(k) < 0) return '<div class="slot-free" style="opacity:.5">—</div>';
    var p = plotOf(m.kunci);
    if (!p) return '<div class="slot-free no">Plot dosen dulu</div>';
    var other = m.konsentrasi.split('').filter(function (x) { var c = cellAt(baris, x); return c && c.mk !== m.kunci; });
    if (other.length) return '<div class="slot-free no">Konsentrasi lain di jam ini sudah terisi</div>';
    for (var i = 0, P = pengampu(p); i < P.length; i++) {
      var bz = busyAt(baris, P[i], m.kunci);
      if (bz) return '<div class="slot-free no">Bentrok: ' + esc(dn(P[i]).split(',')[0]) + ' mengajar ' + esc((mkBy(bz.mk) || {}).nama || bz.mk) + '</div>';
    }
    return '<div class="slot-free ok"><button class="btn sm primary" data-pick="' + baris + '">Pilih jam ini</button></div>';
  }

  // ------------------------------------------------------------ modal
  function modal(html, onSubmit) {
    var m = $('#modal');
    m.innerHTML = '<div class="card box">' + html + '</div>';
    m.hidden = false;
    var close = function () { m.hidden = true; m.innerHTML = ''; };
    m.onclick = function (e) { if (e.target === m || e.target.closest('[data-close]')) close(); };
    m.onchange = null;
    var f = $('form', m);
    if (f) f.onsubmit = function (e) {
      e.preventDefault();
      var btn = e.submitter && e.submitter.type === 'submit' ? e.submitter : $('button[type=submit]', f);
      busy(btn, function () { return onSubmit(formData(f), btn && btn.value).then(function (keep) { if (keep !== true) close(); }); });
    };
    var first = $('input:not([type=checkbox]),select', m); if (first) first.focus();
    return m;
  }

  function pilihModal(baris) {
    var m = mkBy(S.selMk); if (!m) return;
    var b = bookingOf(m.kunci), s = slotBy(baris), p = plotOf(m.kunci);
    modal('<h3>' + (b ? 'Pindahkan jadwal' : 'Simpan jadwal') + '</h3>' +
      '<dl class="kv"><dt>Mata kuliah</dt><dd>' + esc(m.nama) + '<div class="small muted">' + esc(m.kode) + ' · ' + m.sks + ' SKS · ' + sifat(m) + '</div></dd>' +
      '<dt>Konsentrasi</dt><dd><span class="chip nodot k-' + esc(m.konsentrasi) + '">' + esc(namaKons(m.konsentrasi)) + '</span></dd>' +
      '<dt>Hari, jam</dt><dd>' + esc(s.hari + ', ' + s.mulai + '–' + s.selesai) + (b ? '<div class="small muted">sebelumnya ' + esc(slotTxt(b.baris)) + '</div>' : '') + '</dd>' +
      '<dt>Dosen pengampu</dt><dd>' + pengampuTxt(p) + '</dd>' +
      '<dt>Periode</dt><dd>' + esc(plabel(S.P)) + '</dd></dl>' +
      '<p class="small muted">Setelah disimpan, jam ini tertutup untuk MK lain di ' + esc(m.konsentrasi === 'MST' ? 'ketiga konsentrasi' : 'konsentrasi ' + namaKons(m.konsentrasi)) + '.</p>' +
      '<form><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary" data-busy="Menyimpan…">' + (b ? 'Pindahkan ke jam ini' : 'Simpan jadwal') + '</button></div></form>',
      function () {
        return api('pilih', { periode: pid(S.P), baris: baris, mk: m.kunci }).then(function (J) {
          S.J = J; S.selMk = null; renderJadwal(); toast('Jadwal tersimpan: ' + m.nama + ', ' + slotTxt(baris) + '.', 'ok');
        });
      });
  }

  function detailModal(k) {
    var r = bookingOf(k), m = mkBy(k); if (!r) return;
    var ed = bolehAtur(k);
    var md = modal('<h3>' + esc(m ? m.nama : k) + '</h3>' +
      '<dl class="kv"><dt>Kode · SKS</dt><dd>' + esc(m ? m.kode + ' · ' + m.sks + ' SKS · ' + sifat(m) : '-') + '</dd>' +
      '<dt>Konsentrasi</dt><dd><span class="chip nodot k-' + esc(r.konsentrasi) + '">' + esc(namaKons(r.konsentrasi)) + '</span></dd>' +
      '<dt>Hari, jam</dt><dd>' + esc(slotTxt(r.baris)) + '</dd>' +
      '<dt>Dosen pengampu</dt><dd>' + pengampuTxt(r.koordinator ? r : null) + '</dd></dl>' +
      (ed ? '<form><div class="row between"><div class="row"><button type="submit" class="btn warn" name="aksi" value="batal" data-busy="Membatalkan…">Batalkan jadwal</button><button type="button" class="btn" data-pindah="1">Pindahkan jam</button></div>' +
        '<div class="row">' + (isAdmin() ? '<a class="btn" href="#/plotting" data-close>Ubah pengampu</a>' : '') + '<button type="button" class="btn" data-close>Tutup</button></div></div></form>'
        : '<div class="row" style="justify-content:flex-end"><button class="btn" data-close>Tutup</button></div>'),
      function () {
        if (!md.dataset.yakin) { md.dataset.yakin = '1'; toast('Klik "Batalkan jadwal" sekali lagi untuk memastikan.'); return Promise.resolve(true); }
        return api('batal', { periode: pid(S.P), mk: k }).then(function (J) { S.J = J; renderJadwal(); toast('Jadwal ' + (m ? m.nama : k) + ' dibatalkan.', 'ok'); });
      });
    var pd = $('[data-pindah]', md);
    if (pd) pd.onclick = function () { md.hidden = true; md.innerHTML = ''; S.selMk = k; drawJadwal(); toast('Pilih slot baru untuk ' + (m ? m.nama : k) + '.'); };
  }

  function kosongkanModal() {
    modal('<h3>Kosongkan jadwal ' + esc(plabel(S.P)) + '?</h3><p class="muted">Semua jadwal pada periode ini (' + rows().length + ' MK) akan dihapus. Plotting dosen tidak ikut terhapus. Tindakan ini tidak dapat dibatalkan.</p>' +
      '<form><div class="field"><label class="f">Ketik KOSONGKAN untuk melanjutkan</label><input type="text" name="ok" autocomplete="off"></div>' +
      '<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn warn" data-busy="Menghapus…">Kosongkan</button></div></form>',
      function (d) {
        if (String(d.ok).trim().toUpperCase() !== 'KOSONGKAN') return Promise.reject(new Error('Ketik KOSONGKAN untuk melanjutkan.'));
        return api('kosongkan', { periode: pid(S.P) }).then(function (J) { S.J = J; renderJadwal(); toast('Jadwal periode ini dikosongkan.', 'ok'); });
      });
  }

  // ------------------------------------------------------------ PLOTTING DOSEN (admin)
  function viewPlotting() {
    return api('jadwal', { periode: pid(S.P) }).then(function (J) { S.J = J; renderPlotting(); });
  }
  function viewPlottingRe() { app.innerHTML = '<div class="loading-page"><div class="spinner"></div></div>'; viewPlotting().catch(function (e) { toast(e.message, 'err'); }); }
  function renderPlotting() {
    var L = kuliahPeriode(), sudah = L.filter(function (m) { return plotOf(m.kunci); }).length;
    var K = [{ k: 'MST', nama: 'MK bersama (3 konsentrasi)' }].concat(konsList());
    app.innerHTML = '<div class="page-head"><div><h1>Plotting dosen</h1><p>Tetapkan dosen pengampu setiap mata kuliah. Satu MK boleh diampu beberapa dosen; dosen yang diplot dapat memilih slot jadwalnya.</p></div>' +
      '<button class="btn" id="btnIsi" data-busy="Mengisi…">Isi dari tim kurikulum</button></div>' + perBar() +
      '<div class="stats" style="margin-top:16px">' + stat(L.length, 'MK kuliah periode ini', true) + stat(sudah, 'Sudah diplot') + stat(L.length - sudah, 'Belum diplot') + stat(rows().length, 'Sudah terjadwal') + '</div>' +
      K.map(function (k) {
        var a = L.filter(function (m) { return m.konsentrasi === k.k; });
        if (!a.length) return '';
        return '<div class="section-title">' + esc(k.nama) + '</div><div class="card table-wrap"><table class="t"><thead><tr><th>Mata kuliah</th><th>Dosen pengampu</th><th>Jadwal</th><th></th></tr></thead><tbody>' +
          a.map(function (m) {
            var p = plotOf(m.kunci), b = bookingOf(m.kunci), kur = teamOf(m);
            return '<tr><td style="min-width:220px"><b style="display:block">' + esc(m.nama) + '</b><span class="small muted">' + esc(m.kode) + ' · ' + m.sks + ' SKS · ' + sifat(m) + '</span>' +
              (!p && kur.length ? '<div class="small faint" style="margin-top:3px">Kurikulum: ' + kur.map(function (u) { return esc(dn(u).split(',')[0]); }).join('; ') + '</div>' : '') + '</td>' +
              '<td class="small" style="min-width:220px">' + (p ? pengampuTxt(p) : '<span class="chip s-REVISI">Belum diplot</span>') + '</td>' +
              '<td class="small" style="white-space:nowrap">' + (b ? esc(slotTxt(b.baris)) : '<span class="faint">—</span>') + '</td>' +
              '<td style="text-align:right"><button class="btn sm' + (p ? '' : ' primary') + '" data-plot="' + esc(m.kunci) + '">' + (p ? 'Ubah' : 'Plot dosen') + '</button></td></tr>';
          }).join('') + '</tbody></table></div>';
      }).join('') + '<p class="small muted" style="margin-top:12px">*) koordinator. "Isi dari tim kurikulum" hanya mengisi MK yang belum diplot, memakai dosen di sheet MataKuliah yang punya akun dosen.</p>';
    app.onclick = function (e) {
      if (perClick(e, viewPlottingRe)) return;
      var b = e.target.closest('[data-plot]');
      if (b) { plotModal(b.dataset.plot); return; }
      if (e.target.closest('#btnIsi')) {
        busy(e.target.closest('#btnIsi'), function () {
          return api('isiPlotKurikulum', { periode: pid(S.P) }).then(function (J) { S.J = J; renderPlotting(); toast(J.terisi ? J.terisi + ' MK diplot dari tim kurikulum.' : 'Tidak ada MK yang bisa diisi otomatis.', J.terisi ? 'ok' : ''); });
        });
      }
    };
    app.onchange = function (e) { perChange(e, viewPlottingRe); };
  }
  function plotModal(k) {
    var m = mkBy(k), p = plotOf(k), b = bookingOf(k), kur = teamOf(m);
    var koor = p ? p.koordinator : (kur[0] || ''), tim = p ? p.tim : kur.slice(1);
    var urut = M().dosen.slice().sort(function (a, c) { return (kur.indexOf(c.username) >= 0) - (kur.indexOf(a.username) >= 0); });
    var md = modal('<h3>Plotting dosen</h3><dl class="kv"><dt>Mata kuliah</dt><dd>' + esc(m.nama) + '<div class="small muted">' + esc(m.kode) + ' · ' + m.sks + ' SKS · ' + esc(namaKons(m.konsentrasi)) + '</div></dd>' +
      '<dt>Periode</dt><dd>' + esc(plabel(S.P)) + '</dd>' + (b ? '<dt>Jadwal</dt><dd>' + esc(slotTxt(b.baris)) + '</dd>' : '') + '</dl><form>' +
      '<div class="field"><label class="f">Dosen koordinator</label><select name="koordinator">' + opt(urut.map(function (d) { return { v: d.username, l: d.nama + (kur.indexOf(d.username) >= 0 ? ' · kurikulum' : '') }; }), koor, '— pilih dosen —') + '</select></div>' +
      '<div class="field"><label class="f">Anggota tim pengajar</label><div class="team-box" style="max-height:260px;overflow:auto">' + urut.map(function (d) {
        return '<label data-u="' + esc(d.username) + '"><input type="checkbox" name="tim" data-multi="1" value="' + esc(d.username) + '"' + (tim.indexOf(d.username) >= 0 ? ' checked' : '') + '> ' + esc(d.nama) + (kur.indexOf(d.username) >= 0 ? ' <span class="mine-tag">kurikulum</span>' : '') + '</label>';
      }).join('') + '</div><div class="hint">Centang dosen lain yang ikut mengajar. Koordinator tidak perlu dicentang.</div></div>' +
      (b ? '<div class="alert info" style="margin-bottom:14px">MK ini sudah dijadwalkan. Perubahan pengampu ditolak bila dosen baru sudah mengajar MK lain di jam yang sama.</div>' : '') +
      '<div class="row between"><div>' + (p ? '<button type="submit" class="btn warn" name="aksi" value="hapus" data-busy="Menghapus…">Hapus plotting</button>' : '') + '</div>' +
      '<div class="row"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary" name="aksi" value="simpan" data-busy="Menyimpan…">Simpan</button></div></div></form>',
      function (d, aksi) {
        var body = aksi === 'hapus' ? { periode: pid(S.P), mk: k, koordinator: '', tim: [] } : { periode: pid(S.P), mk: k, koordinator: d.koordinator, tim: d.tim || [] };
        if (aksi !== 'hapus' && !d.koordinator) return Promise.reject(new Error('Pilih dosen koordinator.'));
        return api('simpanPlot', body).then(function (J) { S.J = J; renderPlotting(); toast(aksi === 'hapus' ? 'Plotting dihapus.' : 'Plotting ' + m.nama + ' disimpan.', 'ok'); });
      });
    var sync = function () { var kv = $('select[name=koordinator]', md).value; $$('label[data-u]', md).forEach(function (l) { l.style.display = l.dataset.u === kv ? 'none' : ''; }); };
    md.onchange = sync; sync();
  }

  // ------------------------------------------------------------ AKUN DOSEN (admin)
  function viewDosen() {
    return api('akunDosen').then(function (A) { renderDosen(A); });
  }
  function renderDosen(A) {
    var simt = A.sumber === 'SIMTESIS';
    app.innerHTML = '<div class="page-head"><div><h1>Akun dosen</h1><p>' + A.dosen.length + ' akun dosen · dosen login dengan akun ini untuk memilih slot jadwal.</p></div><button class="btn primary" id="btnAdd">＋ Tambah akun dosen</button></div>' +
      (simt ? '<div class="alert info" style="margin-bottom:16px">Akun dosen tersimpan di <b>SIMTESIS</b>, sehingga berlaku di SIMTESIS dan SIMJADWAL. Akun yang ditambahkan di sini juga muncul di menu Pengguna SIMTESIS.</div>' : '') +
      '<div class="card"><div class="toolbar"><input type="search" id="q" placeholder="Cari nama atau username…"></div><div class="table-wrap" id="tbl"></div></div>';
    var draw = function () {
      var q = $('#q').value.toLowerCase();
      var L = A.dosen.filter(function (d) { return !q || (d.nama + ' ' + d.username).toLowerCase().indexOf(q) >= 0; });
      $('#tbl').innerHTML = L.length ? '<table class="t"><thead><tr><th>Nama</th><th>Username</th><th>Email</th><th>Status</th><th></th></tr></thead><tbody>' + L.map(function (d) {
        return '<tr><td><b>' + esc(d.nama) + '</b></td><td>' + esc(d.username) + '</td><td class="small">' + (d.email ? esc(d.email) : '<span class="faint">—</span>') + '</td>' +
          '<td>' + (d.aktif ? '<span class="chip s-SELESAI">Aktif</span>' : '<span class="chip s-BELUM">Nonaktif</span>') + '</td>' +
          '<td style="text-align:right;white-space:nowrap"><button class="btn sm" data-ubah="' + esc(d.id) + '">Ubah</button> <button class="btn sm" data-reset="' + esc(d.id) + '">Reset password</button></td></tr>';
      }).join('') + '</tbody></table>' : '<div class="empty">Tidak ada akun dosen.</div>';
    };
    draw();
    app.oninput = draw;
    app.onclick = function (e) {
      if (e.target.closest('#btnAdd')) { akunModal(null, A); return; }
      var u = e.target.closest('[data-ubah]'); if (u) { akunModal(A.dosen.filter(function (d) { return d.id === u.dataset.ubah; })[0], A); return; }
      var r = e.target.closest('[data-reset]'); if (r) { resetModal(A.dosen.filter(function (d) { return d.id === r.dataset.reset; })[0]); }
    };
  }
  function akunModal(d, A) {
    var baru = !d; d = d || { aktif: true };
    modal('<h3>' + (baru ? 'Tambah akun dosen' : 'Ubah akun dosen') + '</h3><form>' +
      '<div class="field"><label class="f">Nama lengkap (dengan gelar)</label><input type="text" name="nama" value="' + esc(d.nama || '') + '" required placeholder="mis. Rizki Budi Utomo, S.T., M.T."></div>' +
      '<div class="grid2"><div class="field"><label class="f">Username</label><input type="text" name="username" value="' + esc(d.username || '') + '" required autocomplete="off" autocapitalize="off" spellcheck="false"><div class="hint">Huruf kecil tanpa spasi, mis. nama panggilan.</div></div>' +
      '<div class="field"><label class="f">Email</label><input type="email" name="email" value="' + esc(d.email || '') + '" autocomplete="off"></div></div>' +
      (baru ? '<div class="field"><label class="f">Password awal</label><input type="text" name="password" minlength="8" required autocomplete="off" value="DosenMTS2026"><div class="hint">Minimal 8 karakter. Sampaikan ke dosen dan minta diganti di menu Akun SIMTESIS.</div></div>'
        : '<label class="row small" style="gap:6px;margin-bottom:14px"><input type="checkbox" name="aktif"' + (d.aktif ? ' checked' : '') + '> Akun aktif (dapat login dan diplot mengajar)</label>') +
      '<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary" data-busy="Menyimpan…">Simpan</button></div></form>',
      function (f) {
        f.id = d.id || ''; if (!baru) f.aktif = f.aktif ? 'YA' : 'TIDAK';
        return api('simpanAkunDosen', f).then(function (R) {
          renderDosen(R); toast(baru ? 'Akun dosen ' + f.username + ' dibuat.' : 'Akun dosen disimpan.', 'ok');
          return loadMeta(true);
        });
      });
  }
  function resetModal(d) {
    modal('<h3>Reset password</h3><p class="muted">' + esc(d.nama) + ' (' + esc(d.username) + ')</p><form>' +
      '<div class="field"><label class="f">Password baru</label><input type="text" name="password" minlength="8" required autocomplete="off"></div>' +
      '<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Batal</button><button type="submit" class="btn primary" data-busy="Menyimpan…">Reset password</button></div></form>',
      function (f) { return api('resetPassword', { id: d.id, password: f.password }).then(function () { toast('Password ' + d.username + ' direset.', 'ok'); }); });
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
      '<section class="card pad"><h3 style="font-size:16px;margin-bottom:6px">Periode aktif</h3>' +
      '<p class="small muted mt0" style="margin-bottom:14px">Periode yang tampil untuk umum tanpa login dan dibuka untuk dipilih dosen. Periode lain hanya terlihat oleh admin.</p>' +
      '<div class="field" style="max-width:420px"><select name="periode_aktif">' + opt([{ v: '', l: 'Otomatis mengikuti tanggal (' + plabel(String(M().periodeTanggal).split('-').map(Number)) + ')' }].concat(perList()), st.periode_aktif) + '</select>' +
      '<div class="hint">Mis. pilih periode berikutnya beberapa minggu sebelum semester dimulai agar dosen bisa memilih slot lebih awal.</div></div></section>' +
      '<section class="card pad"><h3 style="font-size:16px;margin-bottom:14px">Penanda tangan jadwal resmi (Excel)</h3>' +
      '<div class="grid3"><div class="field"><label class="f">Kota</label><input type="text" name="ttd_kota" value="' + esc(st.ttd_kota) + '"></div>' +
      '<div class="field"><label class="f">Jabatan</label><input type="text" name="ttd_jabatan" value="' + esc(st.ttd_jabatan) + '"></div>' +
      '<div class="field"><label class="f">Nama & gelar</label><input type="text" name="ttd_nama" value="' + esc(st.ttd_nama) + '"></div></div></section>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit" data-busy="Menyimpan…">Simpan pengaturan</button></div></form>' +
      '<div class="section-title">Data dosen & mata kuliah</div><div class="card pad small muted">Daftar dosen diambil dari akun berperan <b>Dosen</b> di SIMTESIS (' + M().dosen.length + ' dosen aktif). Tambah atau ubah akun di menu <a href="#/dosen"><b>Akun Dosen</b></a>. Data mata kuliah dan tim pengajarnya (username SIMTESIS) tersimpan di sheet <b>MataKuliah</b> pada spreadsheet SIMJADWAL; ubah langsung di Google Sheets, lalu muat ulang halaman ini.</div>';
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

  function perList() { var out = [], p = prv(prv(String(M().periodeTanggal).split('-').map(Number))); for (var i = 0; i < 8; i++) { out.push({ v: pid(p), l: plabel(p) }); p = nxt(p); } return out; }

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
