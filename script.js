let durasiTripTeks = "Durasi: - Hari - Malam";
let activeTripIndex = null;
let tempFasilitasData = [];
let activeDealIndexLogistik = null;
let activeDealIndexKeuangan = null;
let bulanPajakAktif = "";
let bulanPph21Aktif = "";
let lamanAktif = "kalkulator";
let subPajakAktif = "umkm";
let subLogistikAktif = "stok";
let syncTimer = null;
let githubTemplateCache = {};

/* State Kalender Perjalanan */
let calTahun = new Date().getFullYear();
let calBulan = new Date().getMonth();
let calSelectedYMD = null;
let autoTugasCache = [];

/* === MODE TERANG / GELAP === */
function initTheme() {
    const saved = localStorage.getItem('aitrans_theme');
    if (saved === 'dark') document.body.classList.add('dark-mode');
    updateThemeButton();
}

function toggleTheme() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('aitrans_theme', isDark ? 'dark' : 'light');
    updateThemeButton();
}

function updateThemeButton() {
    const btn = document.getElementById('btn-theme-toggle');
    if (!btn) return;
    btn.innerText = document.body.classList.contains('dark-mode') ? '☀️ Mode Terang' : '🌙 Mode Gelap';
}

/* === KONFIGURASI SINKRONISASI 2 ARAH GOOGLE SHEETS === */
const LINK_GOOGLE_SHEETS = 'https://script.google.com/macros/s/AKfycbwyMbmwBa127A16fCaMLVcnTg71WhqmVGe0KDoqGiRnlZnmtOEsdjGqbmA-IQ9XGM28Uw/exec';
const SYNC_KEYS = ['masterDataTravel_v2', 'historiPenawaran', 'historiDeal', 'dataStok', 'dataPajak', 'counterDokumen', 'masterKaryawan', 'dataPph21', 'statusPph21'];

function kumpulkanDataLokal() {
    const bundle = {};
    SYNC_KEYS.forEach(key => {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
            try { bundle[key] = JSON.parse(raw); }
            catch (e) { bundle[key] = raw; }
        }
    });
    return bundle;
}

function adaDataPentingLokal() {
    const penawaran = JSON.parse(localStorage.getItem('historiPenawaran') || '[]');
    const deal = JSON.parse(localStorage.getItem('historiDeal') || '[]');
    const stok = JSON.parse(localStorage.getItem('dataStok') || '[]');
    const pajak = JSON.parse(localStorage.getItem('dataPajak') || '{}');
    const kar = JSON.parse(localStorage.getItem('masterKaryawan') || '[]');
    const pph21 = JSON.parse(localStorage.getItem('dataPph21') || '[]');
    return penawaran.length > 0 || deal.length > 0 || stok.length > 0 || Object.keys(pajak).length > 0 || kar.length > 0 || pph21.length > 0;
}

function simpanDanSync(key, valueObj) {
    localStorage.setItem(key, JSON.stringify(valueObj));
    jadwalkanSyncCloud();
}

function jadwalkanSyncCloud() {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { kirimSemuaKeCloud(); }, 800);
}

async function kirimSemuaKeCloud() {
    try {
        const payload = { action: 'syncAll', data: kumpulkanDataLokal() };
        const res = await fetch(LINK_GOOGLE_SHEETS, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json.status === 'ok') console.log('Cloud sync tersimpan.');
    } catch (err) {
        console.error('Gagal sync ke Cloud:', err);
    }
}

async function tarikDataDariCloud() {
    try {
        const res = await fetch(LINK_GOOGLE_SHEETS + '?t=' + Date.now());
        const json = await res.json();
        if (json.status === 'ok' && json.data) {
            const keysCloud = Object.keys(json.data);
            if (keysCloud.length > 0) {
                keysCloud.forEach(key => {
                    if (SYNC_KEYS.includes(key)) {
                        const val = typeof json.data[key] === 'string'
                            ? json.data[key]
                            : JSON.stringify(json.data[key]);
                        localStorage.setItem(key, val);
                    }
                });
                refreshLamanAktif();
                console.log('Cloud sync ditarik.');
            } else if (adaDataPentingLokal()) {
                await kirimSemuaKeCloud();
            }
        }
    } catch (err) {
        console.error('Gagal tarik data Cloud:', err);
    }
}

function refreshLamanAktif() {
    const tujuanEl = document.getElementById('tujuan');
    initMasterData(tujuanEl ? tujuanEl.value : '');
    if (lamanAktif === 'data-penawaran') {
        if (activeTripIndex !== null) {
            const h = JSON.parse(localStorage.getItem('historiPenawaran')) || [];
            if (h[activeTripIndex]) pilihTripPenawaran(activeTripIndex);
            else muatPencarianTrip();
        } else {
            muatPencarianTrip();
        }
    }
    if (lamanAktif === 'rekap-deal') renderTabelDeal();
    if (lamanAktif === 'logistik-tugas') {
        renderStokMaster();
        if (activeDealIndexLogistik !== null) {
            const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
            if (deals[activeDealIndexLogistik]) pilihDealLogistik(activeDealIndexLogistik);
            else initLamanLogistik();
        } else {
            initLamanLogistik();
        }
        initKalenderDanKru(true);
    }
    if (lamanAktif === 'keuangan') initLamanKeuangan();
    if (lamanAktif === 'pajak') {
        muatDataPajak();
        renderMasterKaryawan();
        muatDataPph21();
    }
    if (lamanAktif === 'invoice') initLamanInvoice();
    if (lamanAktif === 'tagihan') renderDashboardTagihan();
}

/* === FUNGSI UMUM & FORMAT === */
function getSalamWaktu() {
    const jam = new Date().getHours();
    if (jam >= 4 && jam < 11) return 'pagi';
    if (jam >= 11 && jam < 15) return 'siang';
    if (jam >= 15 && jam < 18) return 'sore';
    return 'malam';
}

function tutupModal() { document.getElementById('modal-rincian').style.display = 'none'; }
function getAngka(str) { return parseFloat(str.toString().replace(/\./g, '')) || 0; }
function formatInputRupiah(el) {
    let val = el.value.replace(/[^,\d]/g, '').toString();
    el.value = val ? parseInt(val).toLocaleString('id-ID') : '';
    if (el.id !== 'nominal-trx' && el.id !== 'deep-profit-global' && !el.id.startsWith('cetak-') && !el.id.startsWith('pph21-') && !el.id.startsWith('kru-')) {
        hitungSemua();
    }
}

flatpickr("#tanggal-trip", {
    mode: "range",
    dateFormat: "d F Y",
    onChange: function(d) {
        if (d.length === 2) {
            const hari = Math.round((d[1] - d[0]) / (1000 * 3600 * 24));
            durasiTripTeks = `${hari + 1} Hari ${hari} Malam`;
            document.getElementById('keterangan-hari').innerText = durasiTripTeks;
        }
    }
});

/* === NAVIGASI TAB & SUB-TAB === */
function bukaLaman(id) {
    lamanAktif = id;
    ['kalkulator', 'data-penawaran', 'rekap-deal', 'logistik-tugas', 'keuangan', 'pajak', 'invoice', 'tagihan'].forEach(l => {
        document.getElementById('laman-' + l).style.display = 'none';
    });
    document.getElementById('laman-' + id).style.display = 'block';
    document.querySelectorAll('.btn-tab').forEach(b => b.classList.remove('active'));
    document.getElementById('tab-' + id.split('-')[0]).classList.add('active');

    if (id === 'data-penawaran') muatPencarianTrip();
    if (id === 'rekap-deal') renderTabelDeal();
    if (id === 'logistik-tugas') {
        initLamanLogistik();
        initKalenderDanKru(false);
    }
    if (id === 'keuangan') initLamanKeuangan();
    if (id === 'pajak') {
        const blnSkrg = new Date().toISOString().slice(0, 7);
        if (!document.getElementById('pilih-bulan-pajak').value) document.getElementById('pilih-bulan-pajak').value = blnSkrg;
        if (!document.getElementById('pilih-bulan-pph21').value) document.getElementById('pilih-bulan-pph21').value = blnSkrg;
        muatDataPajak();
        renderMasterKaryawan();
        muatDataPph21();
    }
    if (id === 'invoice') initLamanInvoice();
}

function bukaSubLogistik(sub) {
    subLogistikAktif = sub;
    document.getElementById('subpanel-logistik-stok').style.display = sub === 'stok' ? 'block' : 'none';
    document.getElementById('subpanel-logistik-kalender').style.display = sub === 'kalender' ? 'block' : 'none';
    document.getElementById('subtab-log-stok').classList.toggle('active', sub === 'stok');
    document.getElementById('subtab-log-kalender').classList.toggle('active', sub === 'kalender');
    if (sub === 'kalender') initKalenderDanKru(false);
}

function bukaSubPajak(sub) {
    subPajakAktif = sub;
    document.getElementById('subpanel-pajak-umkm').style.display = sub === 'umkm' ? 'block' : 'none';
    document.getElementById('subpanel-pajak-pph21').style.display = sub === 'pph21' ? 'block' : 'none';
    document.getElementById('subtab-umkm').classList.toggle('active', sub === 'umkm');
    document.getElementById('subtab-pph21').classList.toggle('active', sub === 'pph21');
    if (sub === 'pph21') {
        renderMasterKaryawan();
        muatDataPph21();
    }
}

/* === KALENDER PERJALANAN & PENUGASAN KRU === */
const NAMA_BULAN_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const MAP_BULAN = {
    january:0, januari:0, jan:0,
    february:1, februari:1, feb:1,
    march:2, maret:2, mar:2,
    april:3, apr:3,
    may:4, mei:4,
    june:5, juni:5, jun:5,
    july:6, juli:6, jul:6,
    august:7, agustus:7, aug:7, agu:7,
    september:8, sep:8, sept:8,
    october:9, oktober:9, oct:9, okt:9,
    november:10, nov:10,
    december:11, desember:11, dec:11, des:11
};

function toYMD(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function parseSatuTanggal(str) {
    if (!str) return null;
    const s = str.toString().trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        const [y, m, d] = s.split('-').map(Number);
        return new Date(y, m - 1, d);
    }
    const m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
    if (m) {
        const day = parseInt(m[1], 10);
        const mon = MAP_BULAN[m[2].toLowerCase()];
        const yr = parseInt(m[3], 10);
        if (mon !== undefined) return new Date(yr, mon, day);
    }
    return null;
}

function parseRentangTanggalDeal(deal) {
    if (!deal) return null;
    let start = null, end = null, isFallback = false;

    if (deal.tglBerangkat) {
        start = parseSatuTanggal(deal.tglBerangkat);
        end = deal.tglPulang ? parseSatuTanggal(deal.tglPulang) : start;
    }
    if (!start && deal.tanggalString && deal.tanggalString !== '-') {
        const parts = deal.tanggalString.split(/\s+to\s+|\s+s\/d\s+|\s+-\s+/i);
        start = parseSatuTanggal(parts[0]);
        end = parts[1] ? parseSatuTanggal(parts[1]) : start;
    }
    if (!start && deal.tglDeal) {
        start = parseSatuTanggal(deal.tglDeal);
        end = start;
        isFallback = true;
    }
    if (!start) return null;
    if (!end || end < start) end = start;
    const days = Math.round((end - start) / (1000 * 3600 * 24)) + 1;
    return { start, end, startStr: toYMD(start), endStr: toYMD(end), days: Math.max(1, days), isFallback };
}

function formatTanggalID(ymd) {
    const dt = parseSatuTanggal(ymd);
    if (!dt) return ymd || '-';
    return `${dt.getDate()} ${NAMA_BULAN_ID[dt.getMonth()]} ${dt.getFullYear()}`;
}

function initKalenderDanKru(preserveSelection = false) {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const selDeal = document.getElementById('pilih-deal-kru');
    const prevVal = preserveSelection && selDeal ? selDeal.value : '';

    if (selDeal) {
        selDeal.innerHTML = '<option value="">-- Pilih Trip dari Rekap Deal --</option>';
        deals.forEach((d, i) => {
            const rng = parseRentangTanggalDeal(d);
            const infoTgl = rng ? (rng.startStr === rng.endStr ? rng.startStr : `${rng.startStr} s/d ${rng.endStr}`) : 'Tgl belum diatur';
            const jmlKru = (d.kruBertugas || []).length;
            selDeal.innerHTML += `<option value="${i}">${d.nama} - ${d.tujuan} (${infoTgl} | ${jmlKru} kru)</option>`;
        });
        if (prevVal !== '' && deals[prevVal]) selDeal.value = prevVal;
    }

    isiDropdownMasterKru();
    renderKalenderPerjalanan();
    muatPanelKruTrip();
}

function isiDropdownMasterKru() {
    const list = getMasterKaryawan();
    const sel = document.getElementById('kru-pilih-master');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Pilih Nama Kru / Karyawan --</option>';
    list.forEach((k, i) => {
        const jns = k.jenis === 'harian' ? 'Kru Harian' : 'Tetap';
        sel.innerHTML += `<option value="${i}">${k.nama} (${k.jabatan} | ${jns})</option>`;
    });
}

function geserBulanKalender(delta) {
    calBulan += delta;
    if (calBulan < 0) { calBulan = 11; calTahun--; }
    if (calBulan > 11) { calBulan = 0; calTahun++; }
    renderKalenderPerjalanan();
}

function keBulanIniKalender() {
    const now = new Date();
    calTahun = now.getFullYear();
    calBulan = now.getMonth();
    calSelectedYMD = toYMD(now);
    renderKalenderPerjalanan();
    tampilkanDetailTanggalKalender(calSelectedYMD);
}

function getTripsByDateMap() {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const map = {};
    deals.forEach((d, idx) => {
        const rng = parseRentangTanggalDeal(d);
        if (!rng) return;
        const cur = new Date(rng.start.getTime());
        let guard = 0;
        while (cur <= rng.end && guard < 60) {
            const key = toYMD(cur);
            if (!map[key]) map[key] = [];
            map[key].push({ idx, deal: d, rng });
            cur.setDate(cur.getDate() + 1);
            guard++;
        }
    });
    return map;
}

function renderKalenderPerjalanan() {
    const label = document.getElementById('cal-month-label');
    const grid = document.getElementById('cal-grid-container');
    if (!label || !grid) return;

    label.innerText = `${NAMA_BULAN_ID[calBulan]} ${calTahun}`;
    const firstDay = new Date(calTahun, calBulan, 1).getDay();
    const totalDays = new Date(calTahun, calBulan + 1, 0).getDate();
    const todayYMD = toYMD(new Date());
    const mapTrips = getTripsByDateMap();

    let html = '';
    for (let i = 0; i < firstDay; i++) html += `<div class="cal-cell empty"></div>`;
    for (let day = 1; day <= totalDays; day++) {
        const ymd = `${calTahun}-${String(calBulan + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const trips = mapTrips[ymd] || [];
        const cls = ['cal-cell'];
        if (ymd === todayYMD) cls.push('today');
        if (trips.length > 0) cls.push('has-trip');
        if (ymd === calSelectedYMD) cls.push('selected');

        let pills = '';
        trips.slice(0, 2).forEach(t => {
            pills += `<span class="cal-trip-pill" title="${t.deal.nama} - ${t.deal.tujuan}">${t.deal.tujuan}</span>`;
        });
        if (trips.length > 2) pills += `<span class="cal-trip-pill" style="opacity:0.8;">+${trips.length - 2} trip</span>`;

        let dots = '';
        trips.slice(0, 4).forEach(() => { dots += `<span class="cal-dot"></span>`; });
        const badge = trips.length > 0 ? `<span class="cal-count-badge">${trips.length}</span>` : '';

        html += `
            <div class="${cls.join(' ')}" onclick="pilihTanggalKalender('${ymd}')">
                <div class="cal-day-num"><span>${day}</span>${badge}</div>
                ${pills}
                <div class="cal-mobile-dots">${dots}</div>
            </div>
        `;
    }
    grid.innerHTML = html;
    if (calSelectedYMD) tampilkanDetailTanggalKalender(calSelectedYMD);
}

function pilihTanggalKalender(ymd) {
    calSelectedYMD = ymd;
    renderKalenderPerjalanan();
    tampilkanDetailTanggalKalender(ymd);
}

function tampilkanDetailTanggalKalender(ymd) {
    const box = document.getElementById('cal-detail-hari');
    if (!box) return;
    const mapTrips = getTripsByDateMap();
    const trips = mapTrips[ymd] || [];

    let html = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <strong style="font-size:0.9rem;">📌 Jadwal ${formatTanggalID(ymd)}</strong>
        <span class="subtext" style="margin:0;">${trips.length} trip</span>
    </div>`;

    if (trips.length === 0) {
        html += `<p class="subtext" style="margin-top:8px; margin-bottom:0;">Tidak ada jadwal trip di tanggal ini.</p>`;
    } else {
        trips.forEach(t => {
            const kruList = t.deal.kruBertugas || [];
            const kruHtml = kruList.length > 0
                ? kruList.map(k => `<span class="crew-chip">👤 <b>${k.nama}</b> (${k.peran})</span>`).join('')
                : `<span class="subtext" style="color:#e67e22; margin-top:4px;">Belum ada kru ditugaskan.</span>`;
            const noteTgl = t.rng.isFallback ? ' <small style="color:#e67e22;">(pakai tgl order, silakan atur tgl berangkat)</small>' : '';

            html += `
                <div class="cal-trip-item">
                    <div class="cal-trip-item-head">
                        <div>
                            <b>${t.deal.nama}</b> - <span style="color:var(--accent); font-weight:700;">${t.deal.tujuan}</span><br>
                            <small style="color:var(--text-muted);">${t.deal.pax} Pax | ${formatTanggalID(t.rng.startStr)}${t.rng.startStr !== t.rng.endStr ? ' s/d ' + formatTanggalID(t.rng.endStr) : ''}${noteTgl}</small>
                        </div>
                        <button class="btn-add" onclick="bukaPenugasanDariKalender(${t.idx})" style="width:auto; padding:6px 10px; font-size:0.74rem; background-color:#2C3E50;">👥 Atur Kru</button>
                    </div>
                    <div style="margin-top:6px;">${kruHtml}</div>
                </div>
            `;
        });
    }
    box.innerHTML = html;
    box.style.display = 'block';
}

function bukaPenugasanDariKalender(dealIdx) {
    const sel = document.getElementById('pilih-deal-kru');
    if (!sel) return;
    sel.value = String(dealIdx);
    muatPanelKruTrip();
    const card = document.getElementById('card-penugasan-kru');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function muatPanelKruTrip() {
    const sel = document.getElementById('pilih-deal-kru');
    const panel = document.getElementById('panel-form-kru');
    if (!sel || !panel) return;
    const idx = sel.value;
    if (idx === '') { panel.style.display = 'none'; return; }
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const deal = deals[idx];
    if (!deal) { panel.style.display = 'none'; return; }

    panel.style.display = 'block';
    const rng = parseRentangTanggalDeal(deal);
    document.getElementById('kru-tgl-berangkat').value = rng ? rng.startStr : '';
    document.getElementById('kru-tgl-pulang').value = rng ? rng.endStr : '';
    document.getElementById('kru-hari').value = rng ? rng.days : 1;
    renderTabelKruTrip(idx);
}

function simpanTanggalTripDeal() {
    const idx = document.getElementById('pilih-deal-kru').value;
    if (idx === '') return;
    const berangkat = document.getElementById('kru-tgl-berangkat').value;
    const pulang = document.getElementById('kru-tgl-pulang').value || berangkat;
    if (!berangkat) { alert('Isi Tanggal Berangkat dulu.'); return; }

    let deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    deals[idx].tglBerangkat = berangkat;
    deals[idx].tglPulang = pulang >= berangkat ? pulang : berangkat;
    deals[idx].tanggalString = deals[idx].tglBerangkat === deals[idx].tglPulang
        ? formatTanggalID(deals[idx].tglBerangkat)
        : `${formatTanggalID(deals[idx].tglBerangkat)} - ${formatTanggalID(deals[idx].tglPulang)}`;
    simpanDanSync('historiDeal', deals);

    const dtStart = parseSatuTanggal(deals[idx].tglBerangkat);
    if (dtStart) {
        calTahun = dtStart.getFullYear();
        calBulan = dtStart.getMonth();
        calSelectedYMD = deals[idx].tglBerangkat;
    }
    initKalenderDanKru(true);
    alert('Jadwal perjalanan diperbarui di Kalender!');
}

function autoIsiPeranKru() {
    const idxKar = document.getElementById('kru-pilih-master').value;
    if (idxKar === '') return;
    const kar = getMasterKaryawan()[idxKar];
    if (kar && kar.jabatan && kar.jabatan !== '-') {
        document.getElementById('kru-peran').value = kar.jabatan;
    }
}

function tambahKruKeTrip() {
    const dealIdx = document.getElementById('pilih-deal-kru').value;
    const karIdx = document.getElementById('kru-pilih-master').value;
    if (dealIdx === '') { alert('Pilih Trip dulu.'); return; }
    if (karIdx === '') { alert('Pilih Nama Kru dari Master dulu. Jika belum ada, tambahkan di tab Pajak > Master Data Karyawan & Kru.'); return; }

    const kar = getMasterKaryawan()[karIdx];
    const peran = document.getElementById('kru-peran').value.trim() || kar.jabatan || 'Kru';
    const hari = Math.max(1, parseInt(document.getElementById('kru-hari').value) || 1);
    const fee = getAngka(document.getElementById('kru-fee').value);
    const makan = getAngka(document.getElementById('kru-makan').value);

    let deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    if (!deals[dealIdx].kruBertugas) deals[dealIdx].kruBertugas = [];
    deals[dealIdx].kruBertugas.push({
        idTugas: 'T' + Date.now(),
        karId: kar.id,
        nama: kar.nama,
        nik: kar.nik,
        peran,
        hari,
        feeHarian: fee,
        uangMakanHarian: makan
    });
    simpanDanSync('historiDeal', deals);

    document.getElementById('kru-pilih-master').value = '';
    document.getElementById('kru-peran').value = '';
    document.getElementById('kru-fee').value = '';
    document.getElementById('kru-makan').value = '';
    initKalenderDanKru(true);
}

function hapusKruDariTrip(dealIdx, kruIdx) {
    if (!confirm('Hapus penugasan kru ini dari trip?')) return;
    let deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    deals[dealIdx].kruBertugas.splice(kruIdx, 1);
    simpanDanSync('historiDeal', deals);
    initKalenderDanKru(true);
}

function renderTabelKruTrip(dealIdx) {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const kruList = (deals[dealIdx] && deals[dealIdx].kruBertugas) || [];
    const tb = document.getElementById('tabel-kru-trip');
    if (!tb) return;
    tb.innerHTML = '';

    if (kruList.length === 0) {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">Belum ada kru yang ditugaskan di trip ini.</td></tr>';
        return;
    }

    kruList.forEach((k, i) => {
        const totalBruto = (k.feeHarian + (k.uangMakanHarian || 0)) * k.hari;
        tb.innerHTML += `
            <tr>
                <td><b>${k.nama}</b><br><small style="color:var(--text-muted);">${k.peran}</small></td>
                <td>${k.hari} hr</td>
                <td>Rp ${(k.feeHarian || 0).toLocaleString('id-ID')}</td>
                <td>Rp ${(k.uangMakanHarian || 0).toLocaleString('id-ID')}</td>
                <td style="font-weight:bold; color:#27ae60;">Rp ${totalBruto.toLocaleString('id-ID')}</td>
                <td style="text-align:center;"><button class="btn-icon" style="color:#e74c3c;" onclick="hapusKruDariTrip(${dealIdx}, ${i})">🗑️</button></td>
            </tr>
        `;
    });
}

/* === LOGIKA PPH 21 KARYAWAN & KRU (TER PP 58/2023 + AUTO TARIK TUGAS) === */
const TER_A = [
    [5400000,0],[5650000,0.25],[5950000,0.5],[6300000,0.75],[6750000,1],[7500000,1.25],
    [8550000,1.5],[9650000,1.75],[10050000,2],[10350000,2.25],[10700000,2.5],[11050000,3],
    [11600000,3.5],[12500000,4],[13750000,5],[15100000,6],[16950000,7],[19750000,8],
    [24150000,9],[26450000,10],[28000000,11],[30050000,12],[32400000,13],[35400000,14],
    [39100000,15],[43850000,16],[47800000,17],[51400000,18],[56300000,19],[62200000,20],
    [68600000,21],[77500000,22],[89000000,23],[103000000,24],[125000000,25],[157000000,26],
    [206000000,27],[337000000,28],[454000000,29],[550000000,30],[695000000,31],[910000000,32],
    [1400000000,33],[Infinity,34]
];
const TER_B = [
    [6200000,0],[6500000,0.25],[6850000,0.5],[7300000,0.75],[9200000,1],[10750000,1.5],
    [11250000,2],[11600000,2.5],[12600000,3],[13600000,4],[14950000,5],[16400000,6],
    [18450000,7],[21850000,8],[26000000,9],[27700000,10],[29350000,11],[31450000,12],
    [33950000,13],[37100000,14],[41100000,15],[45800000,16],[49500000,17],[53800000,18],
    [58500000,19],[64000000,20],[71000000,21],[80000000,22],[93000000,23],[109000000,24],
    [129000000,25],[163000000,26],[211000000,27],[374000000,28],[459000000,29],[555000000,30],
    [704000000,31],[957000000,32],[1405000000,33],[Infinity,34]
];
const TER_C = [
    [6600000,0],[6950000,0.25],[7350000,0.5],[7800000,0.75],[8850000,1],[9800000,1.25],
    [10950000,1.5],[11200000,1.75],[12050000,2],[12950000,3],[14150000,4],[15550000,5],
    [17050000,6],[19500000,7],[22700000,8],[26600000,9],[28100000,10],[30100000,11],
    [32600000,12],[35400000,13],[38900000,14],[43000000,15],[47400000,16],[51200000,17],
    [55800000,18],[60400000,19],[66700000,20],[74500000,21],[83200000,22],[95600000,23],
    [110500000,24],[134000000,25],[169000000,26],[221000000,27],[390000000,28],[463000000,29],
    [561000000,30],[709000000,31],[965000000,32],[1419000000,33],[Infinity,34]
];

function getKategoriTER(ptkp) {
    if (['TK/0', 'TK/1', 'K/0'].includes(ptkp)) return 'TER A';
    if (['TK/2', 'TK/3', 'K/1', 'K/2'].includes(ptkp)) return 'TER B';
    return 'TER C';
}

function cariTarifTERBulanan(ptkp, bruto) {
    const kat = getKategoriTER(ptkp);
    const tabel = kat === 'TER A' ? TER_A : (kat === 'TER B' ? TER_B : TER_C);
    for (let i = 0; i < tabel.length; i++) {
        if (bruto <= tabel[i][0]) return { kategori: kat, tarif: tabel[i][1] };
    }
    return { kategori: kat, tarif: 34 };
}

function hitungPph21Karyawan(kar, brutoBulanan, upahHarian, jmlHari, uangMakan = 0) {
    if (!kar) return { kategori: '-', tarif: 0, bruto: 0, pph21: 0, bersih: 0, labelTarif: '0%', totalFee: 0, totalMakan: 0 };
    if (kar.jenis === 'harian') {
        const hari = Math.max(1, parseInt(jmlHari) || 1);
        const feeHr = upahHarian || 0;
        const makanHr = uangMakan || 0;
        const brutoHr = feeHr + makanHr;
        const totalBruto = brutoHr * hari;
        const totalFee = feeHr * hari;
        const totalMakan = makanHr * hari;
        if (brutoHr <= 450000) {
            return { kategori: 'TER Harian', tarif: 0, bruto: totalBruto, pph21: 0, bersih: totalBruto, labelTarif: '0%', totalFee, totalMakan };
        } else if (brutoHr <= 2500000) {
            const pph = Math.round(totalBruto * 0.005);
            return { kategori: 'TER Harian', tarif: 0.5, bruto: totalBruto, pph21: pph, bersih: totalBruto - pph, labelTarif: '0,5%', totalFee, totalMakan };
        } else {
            const dpp = totalBruto * 0.5;
            let pph = 0;
            if (dpp <= 60000000) pph = Math.round(dpp * 0.05);
            else if (dpp <= 250000000) pph = Math.round(60000000 * 0.05 + (dpp - 60000000) * 0.15);
            else pph = Math.round(60000000 * 0.05 + 190000000 * 0.15 + (dpp - 250000000) * 0.25);
            return { kategori: 'Psl 17 (>2,5jt/hr)', tarif: 0, bruto: totalBruto, pph21: pph, bersih: totalBruto - pph, labelTarif: 'Progresif', totalFee, totalMakan };
        }
    } else {
        const totalFee = brutoBulanan || 0;
        const totalMakan = uangMakan || 0;
        const bruto = totalFee + totalMakan;
        const hasil = cariTarifTERBulanan(kar.ptkp, bruto);
        const pph = Math.round(bruto * (hasil.tarif / 100));
        return { kategori: hasil.kategori, tarif: hasil.tarif, bruto: bruto, pph21: pph, bersih: bruto - pph, labelTarif: `${hasil.tarif}%`, totalFee, totalMakan };
    }
}

function kumpulkanTugasKruBulan(kar, bulanYYYYMM) {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const hasil = [];
    if (!kar || !bulanYYYYMM) return hasil;

    deals.forEach((deal, dealIdx) => {
        const rng = parseRentangTanggalDeal(deal);
        const blnTrip = rng ? rng.startStr.substring(0, 7) : (deal.tglDeal ? deal.tglDeal.substring(0, 7) : '');
        if (blnTrip !== bulanYYYYMM) return;

        (deal.kruBertugas || []).forEach((k, kruIdx) => {
            const cocok = (k.karId && kar.id && k.karId === kar.id) ||
                          (k.nama && kar.nama && k.nama.toLowerCase() === kar.nama.toLowerCase());
            if (cocok) {
                const hit = hitungPph21Karyawan(kar, (k.feeHarian || 0) * k.hari, k.feeHarian || 0, k.hari, k.uangMakanHarian || 0);
                hasil.push({
                    sumberKey: k.idTugas || `${dealIdx}_${kruIdx}_${bulanYYYYMM}`,
                    dealNama: deal.nama,
                    tujuan: deal.tujuan,
                    tglLabel: rng ? formatTanggalID(rng.startStr) : '-',
                    peran: k.peran,
                    hari: k.hari,
                    feeHarian: k.feeHarian || 0,
                    uangMakanHarian: k.uangMakanHarian || 0,
                    totalFee: (k.feeHarian || 0) * k.hari,
                    totalMakan: (k.uangMakanHarian || 0) * k.hari,
                    totalBruto: ((k.feeHarian || 0) + (k.uangMakanHarian || 0)) * k.hari,
                    hitHarian: hit
                });
            }
        });
    });
    return hasil;
}

function renderAutoTugasPph21() {
    const box = document.getElementById('box-auto-tugas-pph21');
    if (!box) return;
    const idx = document.getElementById('pph21-pilih-karyawan').value;
    const bln = document.getElementById('pilih-bulan-pph21').value;
    if (idx === '' || !bln) {
        box.style.display = 'none';
        autoTugasCache = [];
        return;
    }
    const kar = getMasterKaryawan()[idx];
    const tugas = kumpulkanTugasKruBulan(kar, bln);
    autoTugasCache = tugas;

    if (tugas.length === 0) {
        box.innerHTML = `<span style="color:var(--text-muted);">📅 Belum ada jadwal penugasan untuk <b>${kar.nama}</b> di bulan <b>${bln}</b> pada Kalender Perjalanan. Kamu tetap bisa input gaji/fee manual di bawah.</span>`;
        box.style.display = 'block';
        return;
    }

    const totalHari = tugas.reduce((a, b) => a + b.hari, 0);
    const totalFee = tugas.reduce((a, b) => a + b.totalFee, 0);
    const totalMakan = tugas.reduce((a, b) => a + b.totalMakan, 0);
    const totalBruto = totalFee + totalMakan;

    const listHtml = tugas.map(t => {
        const makanTxt = t.uangMakanHarian > 0 ? ` + Makan Tunai Rp ${t.uangMakanHarian.toLocaleString('id-ID')}/hr` : '';
        return `<li><b>${t.tglLabel}</b> - ${t.dealNama} (${t.tujuan}) [${t.peran}]: ${t.hari} hr x Rp ${t.feeHarian.toLocaleString('id-ID')}${makanTxt} = <b>Rp ${t.totalBruto.toLocaleString('id-ID')}</b></li>`;
    }).join('');

    const tombolAksi = kar.jenis === 'harian'
        ? `<button class="btn-add" onclick="tarikTugasHarianKeRekapPph21()" style="background-color:#27ae60; margin-top:4px;">⚡ Masukkan Semua (${tugas.length} Trip) ke Rekap PPh 21</button>`
        : `<button class="btn-add" onclick="isiFormTetapDariTugas()" style="background-color:#27ae60; margin-top:4px;">⚡ Isi Total Fee & Makan Tugas ke Form Gaji</button>`;

    box.innerHTML = `
        <div><b>📅 Rekap Otomatis dari Kalender (${bln}):</b> <b>${kar.nama}</b> bertugas <b>${tugas.length} kali</b> (total <b>${totalHari} hari</b>)</div>
        <ul>${listHtml}</ul>
        <div style="margin-bottom:8px;">Total Fee: <b>Rp ${totalFee.toLocaleString('id-ID')}</b> | Uang Makan Tunai: <b>Rp ${totalMakan.toLocaleString('id-ID')}</b> | Total Bruto Tugas: <b style="color:#27ae60;">Rp ${totalBruto.toLocaleString('id-ID')}</b></div>
        ${tombolAksi}
    `;
    box.style.display = 'block';
}

function tarikTugasHarianKeRekapPph21() {
    const idx = document.getElementById('pph21-pilih-karyawan').value;
    const bln = document.getElementById('pilih-bulan-pph21').value;
    if (idx === '' || !bln || autoTugasCache.length === 0) return;

    const kar = getMasterKaryawan()[idx];
    let data = JSON.parse(localStorage.getItem('dataPph21')) || [];
    let jumlahDitambah = 0;

    autoTugasCache.forEach(t => {
        const sudahAda = data.some(x => x.sumberKey && x.sumberKey === t.sumberKey && x.bulan === bln);
        if (sudahAda) return;

        const h = t.hitHarian;
        const detailMakan = t.uangMakanHarian > 0 ? ` + Mkn Rp ${t.uangMakanHarian.toLocaleString('id-ID')}` : '';
        data.push({
            id: 'P' + Date.now() + Math.floor(Math.random() * 1000),
            sumberKey: t.sumberKey,
            bulan: bln,
            nama: kar.nama,
            nik: kar.nik,
            jabatan: kar.jabatan,
            jenis: kar.jenis,
            ptkp: kar.ptkp,
            kategoriTer: h.kategori,
            tarifLabel: h.labelTarif,
            gajiFee: h.totalFee,
            uangMakan: h.totalMakan,
            bruto: h.bruto,
            pph21: h.pph21,
            bersih: h.bersih,
            keterangan: `${t.peran} - ${t.dealNama} (${t.tujuan})`,
            detailHarian: `${t.hari} hr x Rp ${t.feeHarian.toLocaleString('id-ID')}${detailMakan}`,
            statusBupot: false
        });
        jumlahDitambah++;
    });

    if (jumlahDitambah === 0) {
        alert('Semua tugas kru ini di bulan tersebut sudah pernah dimasukkan ke Rekap PPh 21.');
        return;
    }
    simpanDanSync('dataPph21', data);
    muatDataPph21();
    alert(`${jumlahDitambah} catatan tugas berhasil masuk ke Rekap PPh 21!`);
}

function isiFormTetapDariTugas() {
    if (autoTugasCache.length === 0) return;
    const totalFee = autoTugasCache.reduce((a, b) => a + b.totalFee, 0);
    const totalMakan = autoTugasCache.reduce((a, b) => a + b.totalMakan, 0);
    const saatIniFee = getAngka(document.getElementById('pph21-bruto').value);

    document.getElementById('pph21-bruto').value = (saatIniFee + totalFee).toLocaleString('id-ID');
    document.getElementById('pph21-makan-tetap').value = totalMakan > 0 ? totalMakan.toLocaleString('id-ID') : '';
    document.getElementById('pph21-keterangan').value = `Gaji & Fee (${autoTugasCache.length} trip)`;
    hitungPreviewPph21();
    alert('Total fee dan uang makan dari Kalender sudah diisikan ke form. Jika ada gaji pokok bulanan, tambahkan ke nominal Gaji + Fee lalu klik Simpan.');
}

function toggleMasterKaryawan() {
    const area = document.getElementById('area-master-karyawan');
    area.style.display = area.style.display === 'none' ? 'block' : 'none';
}

function getMasterKaryawan() { return JSON.parse(localStorage.getItem('masterKaryawan')) || []; }

function tambahMasterKaryawan() {
    const nama = document.getElementById('kar-nama').value.trim();
    const nik = document.getElementById('kar-nik').value.trim();
    const jabatan = document.getElementById('kar-jabatan').value.trim() || '-';
    const jenis = document.getElementById('kar-jenis').value;
    const ptkp = document.getElementById('kar-ptkp').value;

    if (!nama) { alert('Isi Nama Lengkap terlebih dahulu.'); return; }
    if (nik.length !== 16) {
        if (!confirm('NIK biasanya 16 digit (wajib untuk Coretax). Tetap simpan dengan NIK ini?')) return;
    }

    let list = getMasterKaryawan();
    list.push({ id: 'K' + Date.now(), nama, nik: nik || '-', jabatan, jenis, ptkp });
    simpanDanSync('masterKaryawan', list);

    document.getElementById('kar-nama').value = '';
    document.getElementById('kar-nik').value = '';
    document.getElementById('kar-jabatan').value = '';
    renderMasterKaryawan();
    isiDropdownMasterKru();
    alert('Data Karyawan / Kru tersimpan!');
}

function hapusMasterKaryawan(idx) {
    if (!confirm('Hapus data karyawan/kru ini dari Master?')) return;
    let list = getMasterKaryawan();
    list.splice(idx, 1);
    simpanDanSync('masterKaryawan', list);
    renderMasterKaryawan();
    isiDropdownMasterKru();
}

function renderMasterKaryawan() {
    const list = getMasterKaryawan();
    const tb = document.getElementById('tabel-master-karyawan');
    const sel = document.getElementById('pph21-pilih-karyawan');
    if (!tb || !sel) return;

    tb.innerHTML = '';
    sel.innerHTML = '<option value="">-- Pilih Karyawan / Kru dari Master --</option>';

    if (list.length === 0) {
        tb.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Belum ada data karyawan/kru. Tambahkan dulu di atas.</td></tr>';
    } else {
        list.forEach((k, i) => {
            const kat = k.jenis === 'harian' ? 'TER Harian' : getKategoriTER(k.ptkp);
            const labelJenis = k.jenis === 'harian' ? 'Kru Harian' : 'Pegawai Tetap';
            tb.innerHTML += `
                <tr>
                    <td><b>${k.nama}</b><br><small style="color:var(--text-muted);">${k.jabatan}</small></td>
                    <td>${k.nik}</td>
                    <td>${labelJenis}</td>
                    <td><b>${k.ptkp}</b> <span class="ter-badge">${kat}</span></td>
                    <td style="text-align:center;"><button class="btn-icon" style="color:#e74c3c;" onclick="hapusMasterKaryawan(${i})">🗑️</button></td>
                </tr>
            `;
            sel.innerHTML += `<option value="${i}">${k.nama} (${labelJenis} - ${k.ptkp})</option>`;
        });
    }
    ubahPilihanKaryawanPph21();
}

function ubahPilihanKaryawanPph21() {
    const idx = document.getElementById('pph21-pilih-karyawan').value;
    const list = getMasterKaryawan();
    const kar = idx !== '' ? list[idx] : null;
    const boxTetap = document.getElementById('pph21-input-tetap');
    const boxHarian = document.getElementById('pph21-input-harian');

    if (kar && kar.jenis === 'harian') {
        boxTetap.style.display = 'none';
        boxHarian.style.display = 'flex';
    } else {
        boxTetap.style.display = 'flex';
        boxHarian.style.display = 'none';
    }
    renderAutoTugasPph21();
    hitungPreviewPph21();
}

function hitungPreviewPph21() {
    const idx = document.getElementById('pph21-pilih-karyawan').value;
    const list = getMasterKaryawan();
    const kar = idx !== '' ? list[idx] : null;
    const bruto = getAngka(document.getElementById('pph21-bruto').value);
    const makanTetap = getAngka(document.getElementById('pph21-makan-tetap').value);
    const upahHarian = getAngka(document.getElementById('pph21-upah-harian').value);
    const makanHarian = getAngka(document.getElementById('pph21-makan-harian').value);
    const jmlHari = document.getElementById('pph21-jumlah-hari').value;

    const uangMakan = (kar && kar.jenis === 'harian') ? makanHarian : makanTetap;
    const hasil = hitungPph21Karyawan(kar, bruto, upahHarian, jmlHari, uangMakan);
    document.getElementById('prev-ter-kat').innerText = hasil.kategori;
    document.getElementById('prev-ter-persen').innerText = hasil.labelTarif;
    document.getElementById('prev-pph21-nom').innerText = `Rp ${hasil.pph21.toLocaleString('id-ID')}`;
    document.getElementById('prev-thp-nom').innerText = `Rp ${hasil.bersih.toLocaleString('id-ID')}`;
}

function simpanCatatanPph21() {
    bulanPph21Aktif = document.getElementById('pilih-bulan-pph21').value;
    if (!bulanPph21Aktif) { alert('Pilih bulan pajak dulu.'); return; }

    const idx = document.getElementById('pph21-pilih-karyawan').value;
    if (idx === '') { alert('Pilih nama karyawan / kru terlebih dahulu.'); return; }

    const kar = getMasterKaryawan()[idx];
    const ket = document.getElementById('pph21-keterangan').value.trim() || (kar.jenis === 'harian' ? 'Fee Kru Lepas' : 'Gaji Bulanan');
    const bruto = getAngka(document.getElementById('pph21-bruto').value);
    const makanTetap = getAngka(document.getElementById('pph21-makan-tetap').value);
    const upahHarian = getAngka(document.getElementById('pph21-upah-harian').value);
    const makanHarian = getAngka(document.getElementById('pph21-makan-harian').value);
    const jmlHari = parseInt(document.getElementById('pph21-jumlah-hari').value) || 1;

    const uangMakan = kar.jenis === 'harian' ? makanHarian : makanTetap;
    const hasil = hitungPph21Karyawan(kar, bruto, upahHarian, jmlHari, uangMakan);
    if (hasil.bruto <= 0) { alert('Isi nominal penghasilan bruto / upah harian terlebih dahulu.'); return; }

    const detailMakan = makanHarian > 0 ? ` + Mkn Rp ${makanHarian.toLocaleString('id-ID')}` : '';
    let data = JSON.parse(localStorage.getItem('dataPph21')) || [];
    data.push({
        id: 'P' + Date.now(),
        bulan: bulanPph21Aktif,
        nama: kar.nama,
        nik: kar.nik,
        jabatan: kar.jabatan,
        jenis: kar.jenis,
        ptkp: kar.ptkp,
        kategoriTer: hasil.kategori,
        tarifLabel: hasil.labelTarif,
        gajiFee: hasil.totalFee,
        uangMakan: hasil.totalMakan,
        bruto: hasil.bruto,
        pph21: hasil.pph21,
        bersih: hasil.bersih,
        keterangan: ket,
        detailHarian: kar.jenis === 'harian' ? `${jmlHari} hr x Rp ${upahHarian.toLocaleString('id-ID')}${detailMakan}` : 'Bulanan',
        statusBupot: false
    });
    simpanDanSync('dataPph21', data);

    document.getElementById('pph21-bruto').value = '';
    document.getElementById('pph21-makan-tetap').value = '';
    document.getElementById('pph21-upah-harian').value = '';
    document.getElementById('pph21-makan-harian').value = '';
    document.getElementById('pph21-jumlah-hari').value = '1';
    document.getElementById('pph21-keterangan').value = '';
    hitungPreviewPph21();
    muatDataPph21();
}

function muatDataPph21() {
    bulanPph21Aktif = document.getElementById('pilih-bulan-pph21').value;
    if (!bulanPph21Aktif) return;

    const all = JSON.parse(localStorage.getItem('dataPph21')) || [];
    const filtered = all.map((item, idx) => ({ item, idx })).filter(x => x.item.bulan === bulanPph21Aktif);

    let totalBruto = 0;
    let totalPph21 = 0;
    const tb = document.getElementById('tabel-rekap-pph21');
    tb.innerHTML = '';

    if (filtered.length === 0) {
        tb.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--text-muted);">Belum ada catatan gaji/fee di bulan ini.</td></tr>';
    } else {
        filtered.forEach(({ item, idx }) => {
            totalBruto += item.bruto;
            totalPph21 += item.pph21;
            const clsBupot = item.statusBupot ? 'bupot-sudah' : 'bupot-belum';
            const txtBupot = item.statusBupot ? '✅ Sudah Bupot' : '⏳ Belum Bupot';
            const jenisTxt = item.jenis === 'harian' ? `Kru (${item.detailHarian})` : 'Tetap';
            const infoMakan = item.uangMakan > 0 ? `<br><small style="color:var(--text-muted);">(Inc. Mkn Rp ${item.uangMakan.toLocaleString('id-ID')})</small>` : '';

            tb.innerHTML += `
                <tr>
                    <td><b>${item.nama}</b><br><small style="color:var(--text-muted);">NIK: ${item.nik} | ${item.keterangan}</small></td>
                    <td><b>${item.ptkp}</b><br><small style="color:var(--text-muted);">${jenisTxt}</small></td>
                    <td>Rp ${item.bruto.toLocaleString('id-ID')}${infoMakan}</td>
                    <td><span class="ter-badge">${item.kategoriTer}</span><br><small>${item.tarifLabel}</small></td>
                    <td style="color:#e74c3c; font-weight:bold;">Rp ${item.pph21.toLocaleString('id-ID')}</td>
                    <td style="color:#27ae60; font-weight:bold;">Rp ${item.bersih.toLocaleString('id-ID')}</td>
                    <td style="text-align:center;"><button class="bupot-badge ${clsBupot}" onclick="toggleBupotPph21(${idx})">${txtBupot}</button></td>
                    <td style="text-align:center;"><button class="btn-icon" style="color:#e74c3c;" onclick="hapusCatatanPph21(${idx})">🗑️</button></td>
                </tr>
            `;
        });
    }

    document.getElementById('dash-pph21-bruto').innerText = `Rp ${totalBruto.toLocaleString('id-ID')}`;
    document.getElementById('dash-pph21-potong').innerText = `Rp ${totalPph21.toLocaleString('id-ID')}`;
    muatStatusPph21();
}

function toggleBupotPph21(idx) {
    let all = JSON.parse(localStorage.getItem('dataPph21')) || [];
    if (!all[idx]) return;
    all[idx].statusBupot = !all[idx].statusBupot;
    simpanDanSync('dataPph21', all);
    muatDataPph21();
}

function hapusCatatanPph21(idx) {
    if (!confirm('Hapus catatan gaji/PPh 21 ini?')) return;
    let all = JSON.parse(localStorage.getItem('dataPph21')) || [];
    all.splice(idx, 1);
    simpanDanSync('dataPph21', all);
    muatDataPph21();
}

function muatStatusPph21() {
    const st = JSON.parse(localStorage.getItem('statusPph21')) || {};
    const status = st[bulanPph21Aktif] || 'belum';
    const badge = document.getElementById('status-badge-pph21');
    if (status === 'lunas') {
        badge.className = 'status-badge status-lunas';
        badge.innerText = 'SUDAH LAPOR';
    } else {
        badge.className = 'status-badge status-belum';
        badge.innerText = 'BELUM LAPOR (KLIK)';
    }
}

function toggleStatusPph21() {
    let st = JSON.parse(localStorage.getItem('statusPph21')) || {};
    if (st[bulanPph21Aktif] === 'lunas') {
        if (confirm('Ubah status SPT Masa PPh 21 menjadi Belum Lapor?')) st[bulanPph21Aktif] = 'belum';
    } else {
        if (confirm('Tandai SPT Masa PPh 21 bulan ini SUDAH LAPOR di Coretax?')) st[bulanPph21Aktif] = 'lunas';
    }
    simpanDanSync('statusPph21', st);
    muatStatusPph21();
}

function eksporPph21Excel() {
    const bln = document.getElementById('pilih-bulan-pph21').value;
    const all = (JSON.parse(localStorage.getItem('dataPph21')) || []).filter(x => x.bulan === bln);
    if (all.length === 0) { alert('Belum ada data PPh 21 di bulan ini untuk diekspor.'); return; }

    const header = ['Masa Pajak', 'Nama Karyawan/Kru', 'NIK', 'Jabatan', 'Jenis Pegawai', 'Status PTKP', 'Kategori TER', 'Keterangan', 'Gaji/Fee (Rp)', 'Uang Makan Tunai (Rp)', 'Total Bruto (Rp)', 'Tarif TER', 'PPh 21 Dipotong (Rp)', 'Diterima Bersih (Rp)', 'Status Bukti Potong'];
    const rows = all.map(x => [
        x.bulan, x.nama, x.nik, x.jabatan,
        x.jenis === 'harian' ? 'Pegawai Tidak Tetap / Harian' : 'Pegawai Tetap',
        x.ptkp, x.kategoriTer, x.keterangan,
        x.gajiFee !== undefined ? x.gajiFee : x.bruto,
        x.uangMakan || 0, x.bruto, x.tarifLabel, x.pph21, x.bersih,
        x.statusBupot ? 'Sudah Dibuat' : 'Belum Dibuat'
    ]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap PPh21');
    XLSX.writeFile(wb, `Rekap_PPh21_${bln}.xlsx`);
}

/* === DASHBOARD TAGIHAN & PIUTANG === */
function renderDashboardTagihan() {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const tb = document.getElementById('tabel-body-tagihan');
    const searchEl = document.getElementById('cari-tagihan');
    const keyword = searchEl ? searchEl.value.toLowerCase() : '';
    tb.innerHTML = '';

    if (deals.length === 0) {
        tb.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:15px;">Belum ada data transaksi.</td></tr>';
        return;
    }

    let html = '';
    deals.forEach((deal, idx) => {
        const nama = deal.nama.toLowerCase();
        const tujuan = deal.tujuan.toLowerCase();
        const inv = (deal.noInvoice || "").toLowerCase();
        const kui = (deal.noKwitansi || "").toLowerCase();

        if (keyword && !nama.includes(keyword) && !tujuan.includes(keyword) && !inv.includes(keyword) && !kui.includes(keyword)) return;

        let adaPenginapanWisata = false;
        if (deal.fasilitasLengkap) {
            deal.fasilitasLengkap.forEach(f => { if (f.kategori === 'Penginapan' || f.kategori === 'Wisata') adaPenginapanWisata = true; });
        }
        const isVip = !adaPenginapanWisata;
        const segmenHTML = isVip
            ? '<span style="background:#D4AF37; color:white; padding:3px 8px; border-radius:4px; font-size:0.8rem; font-weight:bold; box-shadow: 0 2px 4px rgba(212,175,55,0.4);">👑 VIP/DINAS</span>'
            : '<span style="background:#3498db; color:white; padding:3px 8px; border-radius:4px; font-size:0.8rem;">UMUM (RTL)</span>';

        let terbayar = 0;
        (deal.keuangan || []).forEach(k => { if (k.tipe === 'Masuk' && k.kategori === 'Pelunasan/DP Klien') terbayar += k.nominal; });

        let sisa = deal.grandTotal - terbayar;
        let status = '';
        if (sisa <= 0) { status = '<span style="color:#27ae60; font-weight:bold;">✅ LUNAS</span>'; sisa = 0; }
        else if (terbayar > 0) { status = '<span style="color:#f39c12; font-weight:bold;">⏳ NYICIL / DP</span>'; }
        else { status = '<span style="color:#e74c3c; font-weight:bold;">❌ BELUM BAYAR</span>'; }

        const tglJatuhTempo = deal.jatuhTempo || '';
        const teksInv = deal.noInvoice ? `<br><span style="color:#8e44ad; font-weight:bold; font-size:0.75rem;">📄 ${deal.noInvoice}</span>` : '<br><span style="color:#e74c3c; font-size:0.75rem;"><i>Inv blm dicetak</i></span>';
        const teksKui = deal.noKwitansi ? `<br><span style="color:#27ae60; font-weight:bold; font-size:0.75rem;">🧾 ${deal.noKwitansi}</span>` : '';

        html = `
            <tr style="border-bottom:1px solid #eee;">
                <td style="padding:12px; line-height:1.4;"><b>${deal.nama}</b><br><small style="color:var(--text-muted);">${deal.tujuan}</small>${teksInv}${teksKui}</td>
                <td style="padding:12px;">${segmenHTML}</td>
                <td style="padding:12px; text-align:right;">Rp ${deal.grandTotal.toLocaleString('id-ID')}</td>
                <td style="padding:12px; text-align:right; color:#27ae60;">Rp ${terbayar.toLocaleString('id-ID')}</td>
                <td style="padding:12px; text-align:right; color:#e74c3c; font-weight:bold;">Rp ${sisa.toLocaleString('id-ID')}</td>
                <td style="padding:12px; text-align:center;"><input type="date" value="${tglJatuhTempo}" onchange="simpanJatuhTempoTagihan(${idx}, this.value)" style="padding:6px; border:1px solid #ccc; border-radius:4px;" ${sisa<=0 ? 'disabled' : ''}></td>
                <td style="padding:12px; text-align:center;">${status}</td>
            </tr>
        ` + html;
    });
    tb.innerHTML = html || '<tr><td colspan="7" style="text-align:center; padding:15px; color:#e74c3c;">Tidak ada data.</td></tr>';
}

function simpanJatuhTempoTagihan(idx, val) {
    let deals = JSON.parse(localStorage.getItem('historiDeal'));
    deals[idx].jatuhTempo = val;
    simpanDanSync('historiDeal', deals);
    alert("Tanggal Jatuh Tempo Disimpan!");
}

/* === KALKULATOR === */
function getMasterData() {
    let md = JSON.parse(localStorage.getItem('masterDataTravel_v2'));
    if (!md) {
        md = {
            Operasional: [{ nama: "Tour Leader", harga: 300000, lokasi: "Umum" }],
            Transportasi: [{ nama: "Hiace Commuter", harga: 950000, lokasi: "Umum" }],
            Penginapan: [{ nama: "Hotel Tentrem", harga: 1200000, lokasi: "Jogja" }],
            Wisata: [{ nama: "Candi Prambanan", harga: 50000, lokasi: "Jogja" }],
            Makan: [{ nama: "Makan Pagi Box", harga: 25000, lokasi: "Umum" }],
            Tujuan: [{ nama: "Jogja" }]
        };
        localStorage.setItem('masterDataTravel_v2', JSON.stringify(md));
    }
    return md;
}

function initMasterData(filterLokasi = "") {
    const md = getMasterData();
    const container = document.getElementById('datalist-container');
    container.innerHTML = '';
    filterLokasi = filterLokasi.toLowerCase().trim();
    for (const kat in md) {
        let html = `<datalist id="list-${kat}">`;
        if (kat === 'Tujuan') {
            md[kat].forEach(item => { html += `<option value="${item.nama}">`; });
        } else {
            md[kat].forEach(item => {
                const lokItem = item.lokasi ? item.lokasi.toLowerCase() : 'umum';
                if (lokItem === 'umum' || filterLokasi === "" || lokItem.includes(filterLokasi) || filterLokasi.includes(lokItem)) {
                    html += `<option value="${item.nama}">`;
                }
            });
        }
        html += `</datalist>`;
        container.innerHTML += html;
    }
}

function filterDataSesuaiTujuan() { initMasterData(document.getElementById('tujuan').value); }
function updateSemuaPax() { const pax = document.getElementById('pax-utama').value; document.querySelectorAll('.input-pax').forEach(i => i.value = pax); }

function tambahBaris(id, kat) {
    const row = document.createElement('div');
    row.className = 'row baris-data';
    row.setAttribute('data-kategori', kat);
    row.innerHTML = `<input type="text" placeholder="Keterangan" class="nama-item" list="list-${kat}" onchange="cekAutoHarga(this, '${kat}')"><input type="number" placeholder="Pax" value="${document.getElementById('pax-utama').value || 1}" class="input-pax pax-item" oninput="hitungSemua()" style="max-width: 70px;"><input type="text" placeholder="Harga Dasar (Rp)" class="harga-item" oninput="formatInputRupiah(this)"><input type="text" placeholder="Profit (Rp)" class="profit-item" oninput="formatInputRupiah(this)" value="0"><span style="min-width: 110px; text-align: right; font-weight: bold;">Rp <span class="subtotal-item">0</span></span><button class="btn-icon" style="color:#e74c3c;" onclick="this.parentElement.remove(); hitungSemua();">❌</button>`;
    document.getElementById(`${id}-container`).appendChild(row);
}

function cekAutoHarga(el, kat) {
    const md = getMasterData();
    if (!md[kat]) return;
    const item = md[kat].find(x => x.nama.toLowerCase() === el.value.toLowerCase());
    if (item) {
        el.closest('.baris-data').querySelector('.harga-item').value = item.harga.toLocaleString('id-ID');
        hitungSemua();
    }
}

function hitungSemua() {
    let modal = 0, profitBaris = 0;
    const sub = { Operasional: 0, Transportasi: 0, Penginapan: 0, Wisata: 0, Makan: 0 };
    document.querySelectorAll('.baris-data').forEach(b => {
        const k = b.getAttribute('data-kategori');
        const p = parseFloat(b.querySelector('.pax-item').value) || 0;
        const h = getAngka(b.querySelector('.harga-item').value);
        const pr = getAngka(b.querySelector('.profit-item').value);
        const tot = (h * p) + (pr * p);
        b.querySelector('.subtotal-item').innerText = tot.toLocaleString('id-ID');
        modal += (h * p);
        profitBaris += (pr * p);
        if (sub[k] !== undefined) sub[k] += tot;
    });
    Object.keys(sub).forEach(k => document.getElementById(`sub-${k.toLowerCase()}`).innerText = `Rp ${sub[k].toLocaleString('id-ID')}`);
    document.getElementById('grand-total-dasar').innerText = modal.toLocaleString('id-ID');
    const margin = parseFloat(document.getElementById('persen-margin').value) || 0;
    const pMargin = modal * (margin / 100);
    document.getElementById('nominal-keuntungan').innerText = pMargin.toLocaleString('id-ID');
    document.getElementById('total-profit-keseluruhan').innerText = (profitBaris + pMargin).toLocaleString('id-ID');
    const final = modal + profitBaris + pMargin;
    document.getElementById('final-total').innerText = final.toLocaleString('id-ID');
    document.getElementById('harga-per-pax').innerText = Math.round(final / (parseFloat(document.getElementById('pax-utama').value) || 1)).toLocaleString('id-ID');
}

function ubahModeKalkulator() {
    const mode = document.getElementById('mode-kalkulator').value;
    if (mode === 'rental') {
        document.getElementById('card-penginapan').style.display = 'none';
        document.getElementById('card-wisata').style.display = 'none';
        document.getElementById('penginapan-container').innerHTML = '';
        document.getElementById('wisata-container').innerHTML = '';
        document.getElementById('ringkasan-penginapan').style.display = 'none';
        document.getElementById('ringkasan-wisata').style.display = 'none';
    } else {
        document.getElementById('card-penginapan').style.display = 'block';
        document.getElementById('card-wisata').style.display = 'block';
        document.getElementById('ringkasan-penginapan').style.display = 'flex';
        document.getElementById('ringkasan-wisata').style.display = 'flex';
    }
    hitungSemua();
}

function simpanKalkulasi() {
    let md = getMasterData();
    let isMasterUpdated = false;
    const tujuanVal = document.getElementById('tujuan').value.trim() || 'Tanpa Tujuan';
    if (tujuanVal !== 'Tanpa Tujuan' && !md.Tujuan.find(x => x.nama.toLowerCase() === tujuanVal.toLowerCase())) {
        md.Tujuan.push({ nama: tujuanVal });
        isMasterUpdated = true;
    }
    let f = [];
    document.querySelectorAll('.baris-data').forEach(b => {
        const kat = b.getAttribute('data-kategori');
        const n = b.querySelector('.nama-item').value.trim();
        const h = getAngka(b.querySelector('.harga-item').value);
        if (n) {
            f.push({ kategori: kat, nama: n, pax: parseFloat(b.querySelector('.pax-item').value) || 0, harga: h, profit: getAngka(b.querySelector('.profit-item').value) });
            if (!md[kat].find(x => x.nama.toLowerCase() === n.toLowerCase())) {
                const locToSave = (kat === 'Operasional' || kat === 'Transportasi') ? 'Umum' : tujuanVal;
                md[kat].push({ nama: n, harga: h, lokasi: locToSave });
                isMasterUpdated = true;
            }
        }
    });
    if (isMasterUpdated) { simpanDanSync('masterDataTravel_v2', md); initMasterData(tujuanVal); }
    const profitKeseluruhan = getAngka(document.getElementById('nominal-keuntungan').innerText);
    let h = JSON.parse(localStorage.getItem('historiPenawaran')) || [];
    h.push({
        namaKlien: document.getElementById('nama').value || 'Tanpa Nama',
        tujuan: tujuanVal,
        durasi: durasiTripTeks,
        tanggalString: document.getElementById('tanggal-trip').value || '-',
        pax: document.getElementById('pax-utama').value || 1,
        fasilitas: f,
        profitGlobal: profitKeseluruhan
    });
    simpanDanSync('historiPenawaran', h);
    alert("Trip Tersimpan!");
    bukaLaman('data-penawaran');
}

/* === DATA PENAWARAN === */
function muatPencarianTrip() {
    activeTripIndex = null;
    document.getElementById('search-histori-trip').value = '';
    document.getElementById('dropdown-hasil-trip').style.display = 'none';
    document.getElementById('panel-tabel-terpilih').style.display = 'none';
    document.getElementById('deep-edit-container').style.display = 'none';
    document.getElementById('tgl-closing-deal').valueAsDate = new Date();
}

function filterDropdownTrip() {
    const h = JSON.parse(localStorage.getItem('historiPenawaran')) || [];
    const input = document.getElementById('search-histori-trip');
    const dropdown = document.getElementById('dropdown-hasil-trip');
    const keyword = input.value.trim().toLowerCase();

    if (h.length === 0) {
        dropdown.innerHTML = '<div class="dropdown-trip-empty">Belum ada data penawaran tersimpan.</div>';
        dropdown.style.display = 'block';
        return;
    }

    let daftar = h.map((t, i) => ({ t, i }));
    if (keyword !== '') {
        daftar = daftar.filter(item => {
            const nama = (item.t.namaKlien || '').toLowerCase();
            const tujuan = (item.t.tujuan || '').toLowerCase();
            return nama.includes(keyword) || tujuan.includes(keyword) || `${nama} - ${tujuan}`.includes(keyword);
        });
        daftar.sort((a, b) => {
            const aStarts = (a.t.namaKlien || '').toLowerCase().startsWith(keyword) || (a.t.tujuan || '').toLowerCase().startsWith(keyword);
            const bStarts = (b.t.namaKlien || '').toLowerCase().startsWith(keyword) || (b.t.tujuan || '').toLowerCase().startsWith(keyword);
            if (aStarts && !bStarts) return -1;
            if (!aStarts && bStarts) return 1;
            return b.i - a.i;
        });
    } else {
        daftar.reverse();
    }

    if (daftar.length === 0) {
        dropdown.innerHTML = '<div class="dropdown-trip-empty">Trip tidak ditemukan.</div>';
    } else {
        dropdown.innerHTML = daftar.map(item => `
            <div class="dropdown-trip-item" onclick="pilihTripPenawaran(${item.i})">
                <span class="trip-title">${item.t.namaKlien} - ${item.t.tujuan}</span>
                <span class="trip-meta">${item.t.pax} Pax | ${item.t.tanggalString || '-'}</span>
            </div>
        `).join('');
    }
    dropdown.style.display = 'block';
}

function pilihTripPenawaran(idx) {
    const h = JSON.parse(localStorage.getItem('historiPenawaran')) || [];
    const t = h[idx];
    if (!t) return;

    activeTripIndex = idx;
    document.getElementById('search-histori-trip').value = `${t.namaKlien} - ${t.tujuan}`;
    document.getElementById('dropdown-hasil-trip').style.display = 'none';
    document.getElementById('panel-tabel-terpilih').style.display = 'block';
    document.getElementById('deep-edit-container').style.display = 'none';

    document.getElementById('horiz-nama').value = t.namaKlien;
    document.getElementById('horiz-tujuan').value = t.tujuan;
    document.getElementById('horiz-pax').value = t.pax;

    let m = 0, pr = t.profitGlobal || 0;
    t.fasilitas.forEach(f => { m += (f.harga * f.pax); pr += (f.profit * f.pax); });
    document.getElementById('horiz-modal').innerText = m.toLocaleString('id-ID');
    document.getElementById('horiz-profit').innerText = pr.toLocaleString('id-ID');
    document.getElementById('horiz-total').innerText = (m + pr).toLocaleString('id-ID');
    document.getElementById('horiz-hargapax').innerText = Math.round((m + pr) / t.pax).toLocaleString('id-ID');

    let html = '';
    t.fasilitas.forEach(f => html += `<label style="display:block; margin: 8px 0;"><input type="checkbox" class="cb-fasilitas" data-kategori="${f.kategori}" value="${f.nama}" onchange="rangkaiTeksPenawaran()" checked> <b>[${f.kategori}]</b> ${f.nama}</label>`);
    document.getElementById('area-checkbox-fasilitas').innerHTML = html;
    rangkaiTeksPenawaran();
}

/* === PENCARIAN LIVE LOGISTIK & TUGAS === */
function initLamanLogistik() {
    renderStokMaster();
    activeDealIndexLogistik = null;
    const inp = document.getElementById('search-deal-logistik');
    const dd = document.getElementById('dropdown-hasil-logistik');
    if (inp) inp.value = '';
    if (dd) dd.style.display = 'none';
    document.getElementById('panel-logistik-tugas').style.display = 'none';
}

function filterDropdownLogistik() {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const input = document.getElementById('search-deal-logistik');
    const dropdown = document.getElementById('dropdown-hasil-logistik');
    const keyword = input.value.trim().toLowerCase();

    if (deals.length === 0) {
        dropdown.innerHTML = '<div class="dropdown-trip-empty">Belum ada trip di Rekap Deal.</div>';
        dropdown.style.display = 'block';
        return;
    }

    let daftar = deals.map((d, i) => ({ d, i }));
    if (keyword !== '') {
        daftar = daftar.filter(item => {
            const nama = (item.d.nama || '').toLowerCase();
            const tujuan = (item.d.tujuan || '').toLowerCase();
            return nama.includes(keyword) || tujuan.includes(keyword) || `${nama} - ${tujuan}`.includes(keyword);
        });
        daftar.sort((a, b) => {
            const aStarts = (a.d.nama || '').toLowerCase().startsWith(keyword) || (a.d.tujuan || '').toLowerCase().startsWith(keyword);
            const bStarts = (b.d.nama || '').toLowerCase().startsWith(keyword) || (b.d.tujuan || '').toLowerCase().startsWith(keyword);
            if (aStarts && !bStarts) return -1;
            if (!aStarts && bStarts) return 1;
            return b.i - a.i;
        });
    } else {
        daftar.reverse();
    }

    if (daftar.length === 0) {
        dropdown.innerHTML = '<div class="dropdown-trip-empty">Trip deal tidak ditemukan.</div>';
    } else {
        dropdown.innerHTML = daftar.map(item => `
            <div class="dropdown-trip-item" onclick="pilihDealLogistik(${item.i})">
                <span class="trip-title">${item.d.nama} - ${item.d.tujuan}</span>
                <span class="trip-meta">${item.d.pax} Pax | Order: ${item.d.tglDeal || '-'}</span>
            </div>
        `).join('');
    }
    dropdown.style.display = 'block';
}

function pilihDealLogistik(idx) {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const d = deals[idx];
    if (!d) return;

    activeDealIndexLogistik = idx;
    document.getElementById('search-deal-logistik').value = `${d.nama} - ${d.tujuan}`;
    document.getElementById('dropdown-hasil-logistik').style.display = 'none';
    document.getElementById('panel-logistik-tugas').style.display = 'grid';
    renderAlokasiTrip();
    renderTasks();
    document.getElementById('notif-stok').innerText = '';
}

document.addEventListener('click', function(e) {
    const wrapPenawaran = document.getElementById('wrapper-search-penawaran');
    const ddPenawaran = document.getElementById('dropdown-hasil-trip');
    if (wrapPenawaran && ddPenawaran && !wrapPenawaran.contains(e.target)) ddPenawaran.style.display = 'none';
    const wrapLogistik = document.getElementById('wrapper-search-logistik');
    const ddLogistik = document.getElementById('dropdown-hasil-logistik');
    if (wrapLogistik && ddLogistik && !wrapLogistik.contains(e.target)) ddLogistik.style.display = 'none';
});

function updateHoriz() {
    if (activeTripIndex === null) return;
    let h = JSON.parse(localStorage.getItem('historiPenawaran'));
    h[activeTripIndex].namaKlien = document.getElementById('horiz-nama').value;
    h[activeTripIndex].tujuan = document.getElementById('horiz-tujuan').value;
    h[activeTripIndex].pax = parseFloat(document.getElementById('horiz-pax').value) || 1;
    document.getElementById('horiz-hargapax').innerText = Math.round(getAngka(document.getElementById('horiz-total').innerText) / h[activeTripIndex].pax).toLocaleString('id-ID');
    simpanDanSync('historiPenawaran', h);
    rangkaiTeksPenawaran();
}

function duplikatTrip() {
    let h = JSON.parse(localStorage.getItem('historiPenawaran'));
    let c = JSON.parse(JSON.stringify(h[activeTripIndex]));
    c.namaKlien += " (Copy)";
    h.push(c);
    simpanDanSync('historiPenawaran', h);
    muatPencarianTrip();
    alert("Diduplikat!");
}

function hapusTrip() {
    if (confirm("Yakin hapus?")) {
        let h = JSON.parse(localStorage.getItem('historiPenawaran'));
        h.splice(activeTripIndex, 1);
        simpanDanSync('historiPenawaran', h);
        muatPencarianTrip();
    }
}

function kalkulasiProfitPersen(el, i) {
    const persen = parseFloat(el.value) || 0;
    const profit = tempFasilitasData[i].harga * (persen / 100);
    tempFasilitasData[i].profit = profit;
    document.getElementById(`input-profit-${i}`).value = profit.toLocaleString('id-ID');
    updateDeepTotal();
}

function formatDeepInput(el, i, fld) {
    const v = el.value.replace(/[^,\d]/g, '');
    el.value = v ? parseInt(v).toLocaleString('id-ID') : '';
    tempFasilitasData[i][fld] = getAngka(el.value);
    updateDeepTotal();
}

function bukaDeepEdit() {
    const trip = JSON.parse(localStorage.getItem('historiPenawaran'))[activeTripIndex];
    tempFasilitasData = JSON.parse(JSON.stringify(trip.fasilitas));
    document.getElementById('deep-profit-global').value = (trip.profitGlobal || 0).toLocaleString('id-ID');
    renderDeepEditItems();
    document.getElementById('deep-edit-container').style.display = 'block';
}

function tutupDeepEdit() { document.getElementById('deep-edit-container').style.display = 'none'; }

function renderDeepEditItems() {
    const c = document.getElementById('deep-edit-items-container');
    c.innerHTML = '';
    ['Operasional', 'Transportasi', 'Penginapan', 'Wisata', 'Makan'].forEach(kat => {
        const items = tempFasilitasData.map((f, i) => ({ f, i })).filter(o => o.f.kategori === kat);
        if (items.length > 0) {
            let html = `<div class="kategori-header">${kat}</div>`;
            html += `<div class="deep-edit-grid-header"><span>Keterangan</span><span>Unit/Pax</span><span>Harga (Rp)</span><span>%</span><span>Profit (Rp)</span><span>Subtotal</span><span>Aksi</span></div>`;
            items.forEach(o => {
                const sub = (o.f.harga * o.f.pax) + (o.f.profit * o.f.pax);
                html += `
                    <div class="deep-edit-row">
                        <div class="deep-field field-nama">
                            <label class="deep-mobile-label">Keterangan</label>
                            <input type="text" value="${o.f.nama}" oninput="tempFasilitasData[${o.i}].nama=this.value">
                        </div>
                        <div class="deep-field field-pax">
                            <label class="deep-mobile-label">Unit/Pax</label>
                            <input type="number" value="${o.f.pax}" oninput="tempFasilitasData[${o.i}].pax=parseFloat(this.value)||0; updateDeepTotal()">
                        </div>
                        <div class="deep-field field-harga">
                            <label class="deep-mobile-label">Harga (Rp)</label>
                            <input type="text" value="${o.f.harga.toLocaleString('id-ID')}" oninput="formatDeepInput(this, ${o.i}, 'harga')">
                        </div>
                        <div class="deep-field field-persen">
                            <label class="deep-mobile-label">Profit (%)</label>
                            <input type="number" placeholder="%" oninput="kalkulasiProfitPersen(this, ${o.i})">
                        </div>
                        <div class="deep-field field-profit">
                            <label class="deep-mobile-label">Profit (Rp)</label>
                            <input type="text" id="input-profit-${o.i}" value="${o.f.profit.toLocaleString('id-ID')}" oninput="formatDeepInput(this, ${o.i}, 'profit')">
                        </div>
                        <div class="deep-field field-sub">
                            <label class="deep-mobile-label">Subtotal</label>
                            <span id="deep-sub-${o.i}" style="font-weight:bold; color:#f1c40f;">Rp ${sub.toLocaleString('id-ID')}</span>
                        </div>
                        <div class="deep-field field-aksi">
                            <button class="btn-icon" style="color:#e74c3c;" onclick="hapusBarisDeepEdit(${o.i})">🗑️</button>
                        </div>
                    </div>
                `;
            });
            c.innerHTML += html;
        }
    });
}

function tambahBarisDeepEdit() {
    tempFasilitasData.push({ kategori: document.getElementById('deep-tambah-kategori').value, nama: 'Baru', pax: document.getElementById('horiz-pax').value || 1, harga: 0, profit: 0 });
    renderDeepEditItems();
}

function hapusBarisDeepEdit(i) {
    tempFasilitasData.splice(i, 1);
    renderDeepEditItems();
    updateDeepTotal();
}

function updateDeepTotal() {
    tempFasilitasData.forEach((f, i) => {
        const el = document.getElementById(`deep-sub-${i}`);
        if (el) el.innerText = `Rp ${((f.harga * f.pax) + (f.profit * f.pax)).toLocaleString('id-ID')}`;
    });
}

function simpanDeepEdit() {
    let h = JSON.parse(localStorage.getItem('historiPenawaran'));
    h[activeTripIndex].fasilitas = tempFasilitasData;
    h[activeTripIndex].profitGlobal = getAngka(document.getElementById('deep-profit-global').value);
    simpanDanSync('historiPenawaran', h);
    tutupDeepEdit();
    pilihTripPenawaran(activeTripIndex);
    alert("Rincian Diperbarui!");
}

function rangkaiTeksPenawaran() {
    const t = JSON.parse(localStorage.getItem('historiPenawaran'))[activeTripIndex];
    const salam = getSalamWaktu();
    const nama = document.getElementById('horiz-nama').value;
    const tujuan = document.getElementById('horiz-tujuan').value;
    let teks = `Selamat ${salam}, ${nama}\nBerikut penawaran harga dari PT AITrans Tour Travel untuk tujuan ke *${tujuan}*\nTanggal: ${t.tanggalString}\n${t.durasi}\nHarga: *Rp ${document.getElementById('horiz-hargapax').innerText} / pax*\n\n*FASILITAS:*\n`;
    let grp = {};
    document.querySelectorAll('.cb-fasilitas:checked').forEach(cb => {
        const k = cb.getAttribute('data-kategori');
        if (!grp[k]) grp[k] = [];
        grp[k].push(cb.value);
    });
    for (const [k, d] of Object.entries(grp)) {
        teks += `\n[${k}]\n`;
        d.forEach(n => teks += `- ${n}\n`);
    }
    document.getElementById('box-copypaste').value = teks;
}

function copyKeClipboard() {
    const box = document.getElementById('box-copypaste');
    const salamSekarang = getSalamWaktu();
    box.value = box.value.replace(/^Selamat (pagi|siang|sore|malam)/i, `Selamat ${salamSekarang}`);
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(box.value).catch(() => {
            box.select();
            document.execCommand('copy');
        });
    } else {
        box.select();
        document.execCommand('copy');
    }
    const btn = document.getElementById('btn-salin-penawaran');
    if (btn) {
        btn.innerText = '✅ Teks Tersalin!';
        setTimeout(() => { btn.innerText = '📋 Salin Teks'; }, 1500);
    }
}

function simpanKeDeal() {
    const tglClosing = document.getElementById('tgl-closing-deal').value;
    if (!tglClosing) { alert("Isi Tanggal Closing/Order!"); return; }
    const t = JSON.parse(localStorage.getItem('historiPenawaran'))[activeTripIndex];
    let f = [];
    document.querySelectorAll('.cb-fasilitas:checked').forEach(cb => {
        const ori = t.fasilitas.find(x => x.nama === cb.value && x.kategori === cb.getAttribute('data-kategori'));
        if (ori) f.push(ori);
    });
    let h = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const pProfit = getAngka(document.getElementById('horiz-profit').innerText);
    const pTotal = getAngka(document.getElementById('horiz-total').innerText);
    const pNama = document.getElementById('horiz-nama').value;
    const pTujuan = document.getElementById('horiz-tujuan').value;
    const pPax = document.getElementById('horiz-pax').value;
    const rngTmp = parseRentangTanggalDeal({ tanggalString: t.tanggalString });

    h.push({
        tglDeal: tglClosing,
        tglBerangkat: rngTmp ? rngTmp.startStr : '',
        tglPulang: rngTmp ? rngTmp.endStr : '',
        nama: pNama, tujuan: pTujuan, pax: pPax,
        profit: pProfit, grandTotal: pTotal, fasilitasLengkap: f,
        tanggalString: t.tanggalString, tasks: [], logistikDipakai: [], keuangan: [], kruBertugas: []
    });
    simpanDanSync('historiDeal', h);
    alert("Deal Tersimpan!");
    bukaLaman('rekap-deal');
}

/* === REKAP DEAL === */
function renderTabelDeal() {
    const h = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const tb = document.getElementById('isi-tabel-deal');
    tb.innerHTML = '';
    h.forEach((d, i) => {
        const bln = d.tglDeal ? d.tglDeal.substring(0, 7) : '-';
        const hargapax = Math.round(d.grandTotal / d.pax);
        tb.innerHTML += `<tr><td><b>${bln}</b></td><td>${d.nama}</td><td>${d.tujuan}</td><td>${d.pax}</td><td>Rp ${parseInt(d.grandTotal - d.profit).toLocaleString('id-ID')}</td><td style="color:#2980b9; font-weight:bold;">Rp ${parseInt(d.profit).toLocaleString('id-ID')}</td><td>Rp ${parseInt(d.grandTotal).toLocaleString('id-ID')}</td><td>Rp ${hargapax.toLocaleString('id-ID')}</td><td style="text-align:center;"><button class="btn-icon" onclick="lihatDetailDeal(${i})">📄</button><button class="btn-icon" onclick="hapusDeal(${i})" style="color:#e74c3c;">🗑️</button></td></tr>`;
    });
}

function hapusDeal(i) {
    if (confirm("Hapus?")) {
        let h = JSON.parse(localStorage.getItem('historiDeal'));
        h.splice(i, 1);
        simpanDanSync('historiDeal', h);
        renderTabelDeal();
    }
}

function lihatDetailDeal(i) {
    const d = JSON.parse(localStorage.getItem('historiDeal'))[i];
    document.getElementById('modal-judul').innerText = `Rincian: ${d.nama}`;
    let html = `<div class="modal-summary-header" style="display:flex; justify-content:space-between; border-bottom:2px solid var(--accent); padding-bottom:10px; margin-bottom:12px;"><div><b>Tujuan:</b> ${d.tujuan}<br><b>Pax:</b> ${d.pax}</div><div style="text-align:right;"><b>Profit:</b> Rp ${parseInt(d.profit).toLocaleString('id-ID')}<br><b class="modal-total-akhir" style="font-size:1.1rem; color:var(--text-main);">Total Akhir: Rp ${parseInt(d.grandTotal).toLocaleString('id-ID')}</b></div></div>`;
    ['Operasional', 'Transportasi', 'Penginapan', 'Wisata', 'Makan'].forEach(k => {
        const fKat = d.fasilitasLengkap.filter(x => x.kategori === k);
        if (fKat.length > 0) {
            html += `<div class="modal-kat-badge" style="background:#f1f2f6; padding:5px 10px; font-weight:bold; margin-top:10px;">[${k}]</div><ul style="padding-left:20px;">`;
            fKat.forEach(f => html += `<li><b>${f.nama}</b> - ${f.pax} Unit - @ Rp ${f.harga.toLocaleString('id-ID')} <br><small style="color:var(--text-muted);">(Subtotal: Rp ${((f.harga * f.pax) + (f.profit * f.pax)).toLocaleString('id-ID')})</small></li>`);
            html += `</ul>`;
        }
    });
    document.getElementById('modal-isi').innerHTML = html;
    document.getElementById('modal-rincian').style.display = 'flex';
}

function eksporRekapDeal(format) {
    const h = JSON.parse(localStorage.getItem('historiDeal')) || [];
    if (h.length === 0) return alert("Kosong.");
    const header = ["Bulan", "Nama", "Tujuan", "Pax", "Grand Total (Modal)", "Profit (Rp)", "Total Akhir (Rp)", "Harga/Pax"];
    const data = h.map(d => [d.tglDeal ? d.tglDeal.substring(0, 7) : '-', d.nama, d.tujuan, d.pax, (d.grandTotal - d.profit), d.profit, d.grandTotal, Math.round(d.grandTotal / d.pax)]);
    if (format === 'excel') {
        const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Rekap Deal");
        XLSX.writeFile(wb, "Rekap_Deal.xlsx");
    }
}

/* === STOK LOGISTIK & TUGAS === */
function getStok() { return JSON.parse(localStorage.getItem('dataStok')) || []; }

function tambahStokMaster() {
    const n = document.getElementById('nama-stok-baru').value.trim();
    const q = parseInt(document.getElementById('qty-stok-baru').value);
    if (!n || isNaN(q) || q <= 0) return;
    let s = getStok();
    const index = s.findIndex(x => x.nama.toLowerCase() === n.toLowerCase());
    if (index > -1) s[index].qty += q;
    else s.push({ nama: n, qty: q });
    simpanDanSync('dataStok', s);
    document.getElementById('nama-stok-baru').value = '';
    document.getElementById('qty-stok-baru').value = '';
    renderStokMaster();
}

function renderStokMaster() {
    const stok = getStok();
    const tb = document.getElementById('tabel-stok-master');
    tb.innerHTML = '';
    const selAlok = document.getElementById('pilih-barang-alokasi');
    selAlok.innerHTML = '';
    stok.forEach((s, i) => {
        tb.innerHTML += `<tr><td>${s.nama}</td><td><b style="font-size:1.05rem; color:var(--text-main);">${s.qty}</b></td><td><button class="btn-icon" style="color:#e74c3c;" onclick="hapusStok(${i})">X</button></td></tr>`;
        selAlok.innerHTML += `<option value="${i}">${s.nama} (Sisa: ${s.qty})</option>`;
    });
}

function hapusStok(i) {
    let s = getStok();
    s.splice(i, 1);
    simpanDanSync('dataStok', s);
    renderStokMaster();
}

function alokasikanBarang() {
    const iStok = document.getElementById('pilih-barang-alokasi').value;
    const butuh = parseInt(document.getElementById('qty-alokasi').value);
    if (iStok === "" || !butuh) return;
    let stok = getStok();
    const barang = stok[iStok];
    if (butuh > barang.qty) { document.getElementById('notif-stok').innerText = `⚠️ Kurang!`; return; }
    barang.qty -= butuh;
    simpanDanSync('dataStok', stok);
    let deals = JSON.parse(localStorage.getItem('historiDeal'));
    if (!deals[activeDealIndexLogistik].logistikDipakai) deals[activeDealIndexLogistik].logistikDipakai = [];
    const idxAlok = deals[activeDealIndexLogistik].logistikDipakai.findIndex(x => x.nama === barang.nama);
    if (idxAlok > -1) deals[activeDealIndexLogistik].logistikDipakai[idxAlok].qty += butuh;
    else deals[activeDealIndexLogistik].logistikDipakai.push({ nama: barang.nama, qty: butuh });
    simpanDanSync('historiDeal', deals);
    document.getElementById('qty-alokasi').value = '';
    document.getElementById('notif-stok').innerText = '';
    renderStokMaster();
    renderAlokasiTrip();
}

function renderAlokasiTrip() {
    const deals = JSON.parse(localStorage.getItem('historiDeal'));
    const jajanTrip = deals[activeDealIndexLogistik].logistikDipakai || [];
    const ul = document.getElementById('list-alokasi-trip');
    ul.innerHTML = '';
    if (jajanTrip.length === 0) ul.innerHTML = "<li>Kosong.</li>";
    else jajanTrip.forEach(j => ul.innerHTML += `<li>✅ ${j.nama} : <b>${j.qty}</b></li>`);
}

function renderTasks() {
    const deals = JSON.parse(localStorage.getItem('historiDeal'));
    const tasks = deals[activeDealIndexLogistik].tasks || [];
    const c = document.getElementById('container-tugas');
    c.innerHTML = '';
    if (tasks.length === 0) c.innerHTML = "<p style='color:var(--text-muted); font-size:0.9rem;'>Kosong.</p>";
    tasks.forEach((t, i) => {
        const isDone = t.status ? 'checked' : '';
        const clDone = t.status ? 'done' : '';
        c.innerHTML += `<div class="task-item ${clDone}"><input type="checkbox" onchange="toggleTask(${i})" ${isDone}><span style="flex:1;">${t.teks}</span><button class="btn-icon" style="color:#e74c3c;" onclick="hapusTask(${i})">X</button></div>`;
    });
}

function tambahTugas() {
    const input = document.getElementById('input-tugas-baru');
    if (!input.value) return;
    let deals = JSON.parse(localStorage.getItem('historiDeal'));
    if (!deals[activeDealIndexLogistik].tasks) deals[activeDealIndexLogistik].tasks = [];
    deals[activeDealIndexLogistik].tasks.push({ teks: input.value, status: false });
    simpanDanSync('historiDeal', deals);
    input.value = '';
    renderTasks();
}

function toggleTask(i) {
    let deals = JSON.parse(localStorage.getItem('historiDeal'));
    deals[activeDealIndexLogistik].tasks[i].status = !deals[activeDealIndexLogistik].tasks[i].status;
    simpanDanSync('historiDeal', deals);
    renderTasks();
}

function hapusTask(i) {
    let deals = JSON.parse(localStorage.getItem('historiDeal'));
    deals[activeDealIndexLogistik].tasks.splice(i, 1);
    simpanDanSync('historiDeal', deals);
    renderTasks();
}

/* === ARUS KAS === */
function initLamanKeuangan() {
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const sel = document.getElementById('pilih-deal-keuangan');
    sel.innerHTML = '<option value="">-- Pilih Trip --</option>';
    deals.forEach((d, i) => sel.innerHTML += `<option value="${i}">${d.nama} - ${d.tujuan}</option>`);
    document.getElementById('mode-keuangan').value = 'trip';
    ubahModeKeuangan();
    document.getElementById('tgl-trx').valueAsDate = new Date();
}

function ubahModeKeuangan() {
    const mode = document.getElementById('mode-keuangan').value;
    if (mode === 'trip') {
        document.getElementById('pilih-deal-keuangan').style.display = 'block';
        document.getElementById('pilih-bulan-keuangan').style.display = 'none';
        document.getElementById('panel-input-trx').style.display = 'block';
        muatDataKeuangan();
    } else {
        document.getElementById('pilih-deal-keuangan').style.display = 'none';
        document.getElementById('pilih-bulan-keuangan').style.display = 'block';
        document.getElementById('panel-input-trx').style.display = 'none';
        muatDataKeuanganBulanan();
    }
}

function muatDataKeuangan() {
    activeDealIndexKeuangan = document.getElementById('pilih-deal-keuangan').value;
    if (activeDealIndexKeuangan === "") { document.getElementById('panel-keuangan').style.display = 'none'; return; }
    document.getElementById('panel-keuangan').style.display = 'block';
    document.getElementById('thead-keuangan').innerHTML = `<tr><th>Tanggal</th><th>Tipe</th><th>Kategori</th><th>Keterangan</th><th>Masuk (Rp)</th><th>Keluar (Rp)</th><th style="text-align:center;">Aksi</th></tr>`;
    renderDashboardKeuangan();
    renderTabelKeuangan();
}

function renderDashboardKeuangan() {
    const deals = JSON.parse(localStorage.getItem('historiDeal'));
    const trip = deals[activeDealIndexKeuangan];
    const trx = trip.keuangan || [];
    let totalMasuk = 0, totalKeluar = 0;
    trx.forEach(t => { if (t.tipe === 'Masuk') totalMasuk += t.nominal; else if (t.tipe === 'Keluar') totalKeluar += t.nominal; });

    const targetPemasukan = trip.grandTotal;
    const targetPengeluaran = trip.grandTotal - trip.profit;
    const targetProfit = trip.profit;
    const selisihPengeluaran = targetPengeluaran - totalKeluar;
    const profitKotorAktual = totalMasuk - totalKeluar;
    const estimasiPajak = totalMasuk * 0.005;
    const profitBersihAktual = profitKotorAktual - estimasiPajak;

    const rekapKategori = {
        'Operasional': { rencanaTotal: 0, rincian: [], aktualTotal: 0 },
        'Transportasi': { rencanaTotal: 0, rincian: [], aktualTotal: 0 },
        'Penginapan': { rencanaTotal: 0, rincian: [], aktualTotal: 0 },
        'Wisata': { rencanaTotal: 0, rincian: [], aktualTotal: 0 },
        'Makan': { rencanaTotal: 0, rincian: [], aktualTotal: 0 },
        'Lain-lain': { rencanaTotal: 0, rincian: [], aktualTotal: 0 }
    };

    (trip.fasilitasLengkap || []).forEach(f => {
        if (rekapKategori[f.kategori]) {
            rekapKategori[f.kategori].rencanaTotal += f.harga * f.pax;
            rekapKategori[f.kategori].rincian.push(`- ${f.nama} (${f.pax} pax)`);
        }
    });

    trx.forEach(t => {
        if (t.tipe === 'Keluar') {
            if (rekapKategori[t.kategori]) rekapKategori[t.kategori].aktualTotal += t.nominal;
            else rekapKategori['Lain-lain'].aktualTotal += t.nominal;
        }
    });

    let tabelRincianHtml = '';
    for (const [kat, data] of Object.entries(rekapKategori)) {
        if (data.rencanaTotal > 0 || data.aktualTotal > 0) {
            const selisihKat = data.rencanaTotal - data.aktualTotal;
            let warnaSelisih = selisihKat < 0 ? '#e74c3c' : '#27ae60';
            let tandaSelisih = selisihKat < 0 ? 'Over' : 'Hemat';
            if (selisihKat === 0) { warnaSelisih = '#7f8c8d'; tandaSelisih = 'Pas'; }

            tabelRincianHtml += `
                <tr style="border-bottom:1px solid #eee;">
                    <td style="padding:10px; font-weight:bold;">${kat}</td>
                    <td style="padding:10px; color:var(--text-muted); font-size:0.8rem; line-height:1.4;">${data.rincian.length > 0 ? data.rincian.join('<br>') : '<i>Tidak ada rencana</i>'}</td>
                    <td style="padding:10px; text-align:right;">Rp ${data.rencanaTotal.toLocaleString('id-ID')}</td>
                    <td style="padding:10px; text-align:right; color:#e74c3c;">Rp ${data.aktualTotal.toLocaleString('id-ID')}</td>
                    <td style="padding:10px; text-align:right; font-weight:bold; color:${warnaSelisih};">${tandaSelisih} Rp ${Math.abs(selisihKat).toLocaleString('id-ID')}</td>
                </tr>
            `;
        }
    }

    document.getElementById('wadah-dashboard-keuangan').innerHTML = `
        <div class="keuangan-summary-grid">
            <div class="card" style="background:#fdfbf7; border:1px solid #bdc3c7; margin-bottom:0; padding:15px;">
                <h3 style="margin-top:0; border-bottom:1px solid #ccc; font-size:1rem; padding-bottom:5px;">🎯 Rencana Awal (Target)</h3>
                <p style="margin:5px 0; font-size:0.9rem;">Pemasukan: <b>Rp ${targetPemasukan.toLocaleString('id-ID')}</b></p>
                <p style="margin:5px 0; font-size:0.9rem;">Modal Keluar: <b>Rp ${targetPengeluaran.toLocaleString('id-ID')}</b></p>
                <p style="margin:5px 0; font-size:0.9rem; color:#2980b9;">Laba Kotor: <b>Rp ${targetProfit.toLocaleString('id-ID')}</b></p>
            </div>
            <div class="card" style="background:#fdfbf7; border:1px solid #bdc3c7; margin-bottom:0; padding:15px;">
                <h3 style="margin-top:0; border-bottom:1px solid #ccc; font-size:1rem; padding-bottom:5px;">💸 Realisasi Aktual</h3>
                <p style="margin:5px 0; font-size:0.9rem; color:#27ae60;">Masuk (Kas): <b>Rp ${totalMasuk.toLocaleString('id-ID')}</b></p>
                <p style="margin:5px 0; font-size:0.9rem; color:#e74c3c;">Keluar (Kas): <b>Rp ${totalKeluar.toLocaleString('id-ID')}</b></p>
                <p style="margin:5px 0; font-size:0.9rem; color:#2980b9;">Laba Kotor: <b>Rp ${profitKotorAktual.toLocaleString('id-ID')}</b></p>
            </div>
            <div class="card keuangan-card-analisis" style="background:#2c3e50; color:white; border:none; margin-bottom:0; padding:15px;">
                <h3 style="margin-top:0; border-bottom:1px solid #7f8c8d; font-size:1rem; color:#f1c40f; padding-bottom:5px;">📊 Analisis & Laba Bersih</h3>
                <p style="margin:5px 0; font-size:0.85rem;">Efisiensi Pengeluaran: <b style="color:${selisihPengeluaran < 0 ? '#e74c3c' : '#2ecc71'};">Rp ${selisihPengeluaran.toLocaleString('id-ID')}</b></p>
                <p style="margin:5px 0; font-size:0.85rem;">Pajak (0.5% Pemasukan): <b>Rp ${estimasiPajak.toLocaleString('id-ID')}</b></p>
                <hr style="border:0; border-top:1px dashed #7f8c8d; margin:8px 0;">
                <p class="nilai-bersih" style="margin:5px 0; font-size:1.1rem; color:#2ecc71;"><b>Bersih: Rp ${profitBersihAktual.toLocaleString('id-ID')}</b></p>
            </div>
        </div>

        <div style="margin-top: 20px; background: white; border-radius: 8px; border: 1px solid #bdc3c7; overflow: hidden;">
            <h3 style="margin:0; padding:12px 15px; background:var(--table-head-bg); color:white; font-size:0.95rem;">📋 Komparasi Anggaran vs Aktual Lapangan per Kategori</h3>
            <div style="overflow-x:auto; -webkit-overflow-scrolling: touch;">
                <table style="width:100%; border-collapse: collapse; font-size: 0.9rem; margin-bottom:0;">
                    <thead>
                        <tr style="background:#f1f2f6; color:#2c3e50;">
                            <th style="padding:10px; border-bottom:1px solid #ccc; text-align:left;">Kategori</th>
                            <th style="padding:10px; border-bottom:1px solid #ccc; min-width:140px; text-align:left;">Item Rencana (Target)</th>
                            <th style="padding:10px; border-bottom:1px solid #ccc; text-align:right;">Target Modal</th>
                            <th style="padding:10px; border-bottom:1px solid #ccc; text-align:right;">Kas Keluar</th>
                            <th style="padding:10px; border-bottom:1px solid #ccc; text-align:right;">Status Efisiensi</th>
                        </tr>
                    </thead>
                    <tbody>${tabelRincianHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

function tambahTransaksi() {
    const tgl = document.getElementById('tgl-trx').value;
    const tipe = document.getElementById('tipe-trx').value;
    const kat = document.getElementById('kategori-trx').value;
    const ket = document.getElementById('ket-trx').value.trim();
    const nom = getAngka(document.getElementById('nominal-trx').value);
    if (!tgl || !ket || nom <= 0) return;
    let deals = JSON.parse(localStorage.getItem('historiDeal'));
    if (!deals[activeDealIndexKeuangan].keuangan) deals[activeDealIndexKeuangan].keuangan = [];
    deals[activeDealIndexKeuangan].keuangan.push({ tanggal: tgl, tipe: tipe, kategori: kat, keterangan: ket, nominal: nom });
    simpanDanSync('historiDeal', deals);
    document.getElementById('ket-trx').value = '';
    document.getElementById('nominal-trx').value = '';
    renderDashboardKeuangan();
    renderTabelKeuangan();
}

function hapusTransaksi(i) {
    if (confirm("Hapus?")) {
        let deals = JSON.parse(localStorage.getItem('historiDeal'));
        deals[activeDealIndexKeuangan].keuangan.splice(i, 1);
        simpanDanSync('historiDeal', deals);
        renderDashboardKeuangan();
        renderTabelKeuangan();
    }
}

function renderTabelKeuangan() {
    const deals = JSON.parse(localStorage.getItem('historiDeal'));
    const trx = deals[activeDealIndexKeuangan].keuangan || [];
    const tbody = document.getElementById('tabel-transaksi-keuangan');
    tbody.innerHTML = '';
    if (trx.length === 0) { tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">Kosong.</td></tr>`; return; }
    trx.forEach((t, i) => {
        const masuk = t.tipe === 'Masuk' ? `Rp ${t.nominal.toLocaleString('id-ID')}` : '-';
        const keluar = t.tipe === 'Keluar' ? `Rp ${t.nominal.toLocaleString('id-ID')}` : '-';
        tbody.innerHTML += `<tr><td>${t.tanggal}</td><td>${t.tipe}</td><td>${t.kategori}</td><td>${t.keterangan}</td><td style="${t.tipe==='Masuk'?'color:#27ae60;font-weight:bold;':''}">${masuk}</td><td style="${t.tipe==='Keluar'?'color:#e74c3c;font-weight:bold;':''}">${keluar}</td><td style="text-align:center;"><button class="btn-icon" style="color:#e74c3c; font-size:1rem;" onclick="hapusTransaksi(${i})">X</button></td></tr>`;
    });
}

function muatDataKeuanganBulanan() {
    const bln = document.getElementById('pilih-bulan-keuangan').value;
    if (!bln) { document.getElementById('panel-keuangan').style.display = 'none'; return; }
    document.getElementById('panel-keuangan').style.display = 'block';
    document.getElementById('thead-keuangan').innerHTML = `<tr><th>Trip</th><th>Tujuan</th><th>Masuk (Rp)</th><th>Keluar (Rp)</th><th>Laba Bersih (Rp)</th><th style="text-align:center;">Aksi</th></tr>`;

    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    let tMasuk = 0, tKeluar = 0, rekap = [];
    deals.forEach((trip, idx) => {
        const trx = trip.keuangan || [];
        let mTrip = 0, kTrip = 0, hasTrx = false;
        trx.forEach(t => {
            if (t.tanggal.startsWith(bln)) {
                hasTrx = true;
                if (t.tipe === 'Masuk') { mTrip += t.nominal; tMasuk += t.nominal; }
                else { kTrip += t.nominal; tKeluar += t.nominal; }
            }
        });
        if (hasTrx) {
            const bersih = (mTrip - kTrip) - (mTrip * 0.005);
            rekap.push({ idx, nama: trip.nama, tujuan: trip.tujuan, masuk: mTrip, keluar: kTrip, bersih });
        }
    });

    const tPajak = tMasuk * 0.005;
    const tBersih = (tMasuk - tKeluar) - tPajak;

    document.getElementById('wadah-dashboard-keuangan').innerHTML = `
        <div class="keuangan-summary-grid">
            <div class="card" style="background:#eafaf1; border:1px solid #27ae60; margin-bottom:0; padding:15px; text-align:center;">
                <h3 style="margin-top:0; color:#27ae60; font-size:1rem;">Total Pemasukan</h3>
                <p class="nilai-bulanan" style="font-size:1.4rem; margin:0; font-weight:bold; color:#27ae60;">Rp ${tMasuk.toLocaleString('id-ID')}</p>
            </div>
            <div class="card" style="background:#fdf2f0; border:1px solid #e74c3c; margin-bottom:0; padding:15px; text-align:center;">
                <h3 style="margin-top:0; color:#e74c3c; font-size:1rem;">Total Pengeluaran</h3>
                <p class="nilai-bulanan" style="font-size:1.4rem; margin:0; font-weight:bold; color:#e74c3c;">Rp ${tKeluar.toLocaleString('id-ID')}</p>
            </div>
            <div class="card keuangan-card-analisis" style="background:#2c3e50; color:white; border:none; margin-bottom:0; padding:15px; text-align:center;">
                <h3 style="margin-top:0; color:#f1c40f; font-size:1rem;">Laba Bersih Akhir</h3>
                <p class="nilai-bersih" style="font-size:1.4rem; margin:0; font-weight:bold; color:#2ecc71;">Rp ${tBersih.toLocaleString('id-ID')}</p>
                <p style="margin:5px 0 0 0; font-size:0.8rem; color:#bdc3c7;">(Setelah Pajak 0.5%: Rp ${tPajak.toLocaleString('id-ID')})</p>
            </div>
        </div>
    `;

    const tb = document.getElementById('tabel-transaksi-keuangan');
    tb.innerHTML = '';
    if (rekap.length === 0) { tb.innerHTML = `<tr><td colspan="6" style="text-align:center;">Kosong.</td></tr>`; return; }
    rekap.forEach(r => {
        tb.innerHTML += `<tr><td><b>${r.nama}</b></td><td>${r.tujuan}</td><td style="color:#27ae60;font-weight:bold;">Rp ${r.masuk.toLocaleString('id-ID')}</td><td style="color:#e74c3c;font-weight:bold;">Rp ${r.keluar.toLocaleString('id-ID')}</td><td style="font-weight:bold;">Rp ${r.bersih.toLocaleString('id-ID')}</td><td style="text-align:center;"><button class="btn-add" style="width:auto; padding:5px 10px; font-size:0.85rem;" onclick="lihatDetailKeuanganBulanan(${r.idx}, '${bln}')">Rincian</button></td></tr>`;
    });
}

function lihatDetailKeuanganBulanan(idx, bln) {
    const trip = JSON.parse(localStorage.getItem('historiDeal'))[idx];
    const trx = (trip.keuangan || []).filter(t => t.tanggal.startsWith(bln));
    document.getElementById('modal-judul').innerText = `Kas: ${trip.nama} (${bln})`;
    let html = `<table style="width:100%; border-collapse: collapse; font-size: 0.9rem;"><thead><tr style="background:#2C3E50; color:white;"><th style="padding:8px;">Tanggal</th><th style="padding:8px;">Keterangan</th><th style="padding:8px;">Nominal (Rp)</th></tr></thead><tbody>`;
    trx.forEach(t => {
        const color = t.tipe === 'Masuk' ? 'color:#27ae60;' : 'color:#e74c3c;';
        const nom = `${t.tipe === 'Masuk' ? '+' : '-'} Rp ${t.nominal.toLocaleString('id-ID')}`;
        html += `<tr style="border-bottom:1px solid #eee;"><td style="padding:8px;">${t.tanggal}</td><td style="padding:8px;">${t.keterangan}</td><td style="padding:8px; font-weight:bold; ${color}">${nom}</td></tr>`;
    });
    html += `</tbody></table>`;
    document.getElementById('modal-isi').innerHTML = html;
    document.getElementById('modal-rincian').style.display = 'flex';
}

function eksporKeuangan(format) {
    const mode = document.getElementById('mode-keuangan').value;
    let data = [], header = [], filename = "";
    if (mode === 'trip') {
        const trip = JSON.parse(localStorage.getItem('historiDeal'))[activeDealIndexKeuangan];
        if (!trip.keuangan || trip.keuangan.length === 0) { alert("Kosong!"); return; }
        header = ["Tanggal", "Tipe", "Kategori", "Keterangan", "Pemasukan (Rp)", "Pengeluaran (Rp)"];
        trip.keuangan.forEach(t => data.push([t.tanggal, t.tipe, t.kategori, t.keterangan, t.tipe === 'Masuk' ? t.nominal : 0, t.tipe === 'Keluar' ? t.nominal : 0]));
        filename = `Arus_Kas_${trip.nama.replace(/\s+/g, '_')}`;
    } else {
        const bulanVal = document.getElementById('pilih-bulan-keuangan').value;
        const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
        header = ["Trip", "Tanggal", "Tipe", "Kategori", "Keterangan", "Pemasukan (Rp)", "Pengeluaran (Rp)"];
        deals.forEach(trip => {
            (trip.keuangan || []).forEach(t => {
                if (t.tanggal.startsWith(bulanVal)) {
                    data.push([trip.nama, t.tanggal, t.tipe, t.kategori, t.keterangan, t.tipe === 'Masuk' ? t.nominal : 0, t.tipe === 'Keluar' ? t.nominal : 0]);
                }
            });
        });
        if (data.length === 0) return;
        filename = `Rekap_Kas_Bulanan_${bulanVal}`;
    }
    if (format === 'excel') {
        const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Arus Kas");
        XLSX.writeFile(wb, `${filename}.xlsx`);
    }
}

/* === PAJAK UMKM 0,5% === */
function muatDataPajak() {
    bulanPajakAktif = document.getElementById('pilih-bulan-pajak').value;
    if (!bulanPajakAktif) return;
    document.getElementById('panel-pajak').style.display = 'block';
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    let totalPemasukanBulanIni = 0;
    let rincianOrder = [];
    deals.forEach(trip => {
        const trx = trip.keuangan || [];
        let uangMasukTripIni = 0;
        trx.forEach(t => {
            if (t.tanggal.startsWith(bulanPajakAktif) && t.tipe === 'Masuk' && t.kategori === 'Pelunasan/DP Klien') {
                uangMasukTripIni += t.nominal;
                totalPemasukanBulanIni += t.nominal;
            }
        });
        if (uangMasukTripIni > 0) rincianOrder.push({ nama: trip.nama, tujuan: trip.tujuan, masuk: uangMasukTripIni });
    });
    document.getElementById('dash-pajak-omzet').innerText = `Rp ${totalPemasukanBulanIni.toLocaleString('id-ID')}`;
    document.getElementById('dash-pajak-terutang').innerText = `Rp ${(totalPemasukanBulanIni * 0.005).toLocaleString('id-ID')}`;
    const tbody = document.getElementById('tabel-rincian-omzet');
    tbody.innerHTML = '';
    if (rincianOrder.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;">Kosong.</td></tr>`;
    } else {
        rincianOrder.forEach(trip => {
            tbody.innerHTML += `<tr><td>${bulanPajakAktif}</td><td>${trip.nama}</td><td>${trip.tujuan}</td><td style="font-weight:bold; color:#27ae60;">Rp ${trip.masuk.toLocaleString('id-ID')}</td></tr>`;
        });
    }
    muatStatusPajak();
}

function getDataPajak() { return JSON.parse(localStorage.getItem('dataPajak')) || {}; }

function muatStatusPajak() {
    const info = getDataPajak()[bulanPajakAktif] || { status: 'belum', gambar: null };
    const badge = document.getElementById('status-badge-pajak');
    if (info.status === 'lunas') {
        badge.className = "status-badge status-lunas";
        badge.innerText = "LUNAS DIBAYAR";
    } else {
        badge.className = "status-badge status-belum";
        badge.innerText = "BELUM BAYAR (KLIK LUNAS)";
    }
    const areaGbr = document.getElementById('area-gambar-pajak');
    if (info.gambar) {
        areaGbr.innerHTML = `<img src="${info.gambar}" style="max-width:100%; max-height:200px; border-radius:8px;"><br><button class="btn-icon" style="color:#e74c3c;" onclick="hapusBuktiPajak()">🗑️ Hapus Bukti</button>`;
    } else {
        areaGbr.innerHTML = `<span style="color:#e74c3c;">Belum ada arsip bukti.</span>`;
    }
}

function toggleStatusPajak() {
    let dp = getDataPajak();
    if (!dp[bulanPajakAktif]) dp[bulanPajakAktif] = { status: 'belum', gambar: null };
    if (dp[bulanPajakAktif].status === 'belum') {
        if (confirm("Tandai LUNAS?")) dp[bulanPajakAktif].status = 'lunas';
    } else {
        if (confirm("Batalkan Lunas?")) dp[bulanPajakAktif].status = 'belum';
    }
    simpanDanSync('dataPajak', dp);
    muatStatusPajak();
}

function simpanBuktiPajak() {
    const fileIn = document.getElementById('upload-bukti-pajak');
    if (fileIn.files.length === 0) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        let dp = getDataPajak();
        if (!dp[bulanPajakAktif]) dp[bulanPajakAktif] = { status: 'belum', gambar: null };
        dp[bulanPajakAktif].gambar = e.target.result;
        dp[bulanPajakAktif].status = 'lunas';
        simpanDanSync('dataPajak', dp);
        fileIn.value = '';
        muatStatusPajak();
    };
    reader.readAsDataURL(fileIn.files[0]);
}

function hapusBuktiPajak() {
    if (confirm("Hapus bukti?")) {
        let dp = getDataPajak();
        if (dp[bulanPajakAktif]) {
            dp[bulanPajakAktif].gambar = null;
            simpanDanSync('dataPajak', dp);
            muatStatusPajak();
        }
    }
}

/* === TEMPLATE DOKUMEN & CETAK PDF === */
const GITHUB_TEMPLATE_FILES = {
    invoice: ['template-invoice.jpg', 'template-invoice.jpeg', 'template-invoice.png'],
    kwitansi: ['template-kwitansi.jpg', 'template-kwitansi.jpeg', 'template-kwitansi.png'],
    kwitansi_vip: ['template-kwitansi-vip.jpg', 'template-kwitansi-vip.jpeg', 'template-kwitansi-vip.png']
};

async function ambilTemplateDariGithub(tipe) {
    if (githubTemplateCache[tipe]) return githubTemplateCache[tipe];
    const kandidat = GITHUB_TEMPLATE_FILES[tipe] || [];
    for (const namaFile of kandidat) {
        try {
            const res = await fetch(namaFile + '?v=' + Date.now());
            if (res.ok) {
                const blob = await res.blob();
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(blob);
                });
                const fmt = namaFile.endsWith('.png') ? 'PNG' : 'JPEG';
                githubTemplateCache[tipe] = { dataUrl, format: fmt, source: namaFile };
                return githubTemplateCache[tipe];
            }
        } catch (e) {}
    }
    return null;
}

async function ambilTemplateDoc(tipe) {
    const lokal = localStorage.getItem(`template_${tipe}_travel`);
    if (lokal) {
        const fmt = lokal.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        return { dataUrl: lokal, format: fmt, source: 'lokal' };
    }
    return await ambilTemplateDariGithub(tipe);
}

function terbilang(a) {
    const b = ["","Satu","Dua","Tiga","Empat","Lima","Enam","Tujuh","Delapan","Sembilan","Sepuluh","Sebelas"];
    if (a < 12) return b[a];
    else if (a < 20) return terbilang(a - 10) + " Belas";
    else if (a < 100) return terbilang(Math.floor(a / 10)) + " Puluh " + terbilang(a % 10);
    else if (a < 200) return "Seratus " + terbilang(a - 100);
    else if (a < 1000) return terbilang(Math.floor(a / 100)) + " Ratus " + terbilang(a % 100);
    else if (a < 2000) return "Seribu " + terbilang(a - 1000);
    else if (a < 1000000) return terbilang(Math.floor(a / 1000)) + " Ribu " + terbilang(a % 1000);
    else if (a < 1000000000) return terbilang(Math.floor(a / 1000000)) + " Juta " + terbilang(a % 1000000);
    return "";
}

function initLamanInvoice() {
    cekStatusTemplateDoc('invoice');
    cekStatusTemplateDoc('kwitansi');
    cekStatusTemplateDoc('kwitansi_vip');
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const sel = document.getElementById('pilih-deal-invoice');
    sel.innerHTML = '<option value="">-- Pilih Trip --</option>';
    deals.forEach((d, i) => sel.innerHTML += `<option value="${i}">${d.nama} - ${d.tujuan}</option>`);
    document.getElementById('cetak-jatuh-tempo').valueAsDate = new Date();
}

function simpanTemplateDoc(tipe) {
    const fileIn = document.getElementById(`upload-template-${tipe}`);
    if (fileIn.files.length === 0) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            localStorage.setItem(`template_${tipe}_travel`, e.target.result);
            alert(`Template Berhasil Tersimpan!`);
            fileIn.value = '';
            cekStatusTemplateDoc(tipe);
        } catch (error) {
            alert("❌ GAGAL MENYIMPAN!\n\nUkuran gambar terlalu besar dan memori browser penuh. Kompres di bawah 500 KB atau unggah langsung ke GitHub.");
            fileIn.value = '';
        }
    };
    reader.readAsDataURL(fileIn.files[0]);
}

async function cekStatusTemplateDoc(tipe) {
    const sEl = document.getElementById(`status-template-${tipe}`);
    const lokal = localStorage.getItem(`template_${tipe}_travel`);
    if (lokal) {
        sEl.style.color = '#27ae60';
        sEl.innerText = '✅ Template siap (upload perangkat ini).';
        return;
    }
    const gh = await ambilTemplateDariGithub(tipe);
    if (gh) {
        sEl.style.color = '#27ae60';
        sEl.innerText = `✅ Template siap otomatis dari GitHub (${gh.source}).`;
    } else {
        sEl.style.color = '#e74c3c';
        sEl.innerText = '❌ Belum ada template (upload di sini atau ke GitHub).';
    }
}

function toggleCicilanField() { document.getElementById('col-cicilan').style.display = (document.getElementById('cetak-tipe-bayar').value === 'cicilan') ? 'block' : 'none'; }
function toggleMetodeField() { document.getElementById('col-metode-lain').style.display = (document.getElementById('cetak-metode-bayar').value === 'lainnya') ? 'block' : 'none'; }

function kalkulasiOtomatisCetak() {
    const idx = document.getElementById('pilih-deal-invoice').value;
    if (idx === "") return;
    const deal = JSON.parse(localStorage.getItem('historiDeal'))[idx];
    let sudahDibayar = 0;
    if (deal.keuangan) {
        deal.keuangan.forEach(t => { if (t.tipe === 'Masuk' && t.kategori === 'Pelunasan/DP Klien') sudahDibayar += t.nominal; });
    }
    const bayarSekarang = getAngka(document.getElementById('cetak-bayar-sekarang').value);
    const sisa = deal.grandTotal - sudahDibayar - bayarSekarang;
    document.getElementById('cetak-sisa-tagihan').value = `Rp ${sisa.toLocaleString('id-ID')}`;
}

function generateNomorDokumen(tipe) {
    const tgl = new Date();
    const tahun = tgl.getFullYear();
    const romawi = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
    const bulanRomawi = romawi[tgl.getMonth() + 1];
    const kodeDok = tipe === 'invoice' ? 'INV' : 'KUI';

    let segmen = "RTL";
    const deals = JSON.parse(localStorage.getItem('historiDeal')) || [];
    const idxPilih = document.getElementById('pilih-deal-invoice') ? document.getElementById('pilih-deal-invoice').value : "";
    if (idxPilih !== "") {
        const dealAktif = deals[idxPilih];
        if (dealAktif && dealAktif.fasilitasLengkap) {
            let adaPenginapanWisata = false;
            dealAktif.fasilitasLengkap.forEach(f => { if (f.kategori === 'Penginapan' || f.kategori === 'Wisata') adaPenginapanWisata = true; });
            if (!adaPenginapanWisata) segmen = "VIP";
        }
    }

    let counter = JSON.parse(localStorage.getItem('counterDokumen')) || {};
    if (counter.tahun !== tahun) counter = { tahun: tahun, inv: 0, kui: 0 };
    if (tipe === 'invoice') counter.inv += 1; else counter.kui += 1;

    simpanDanSync('counterDokumen', counter);
    const urut = (tipe === 'invoice' ? counter.inv : counter.kui).toString().padStart(3, '0');
    return `${kodeDok}/AIT/${segmen}/${bulanRomawi}/${tahun}/${urut}`;
}

async function cetakDokumenPDF(tipe) {
    const idx = document.getElementById('pilih-deal-invoice').value;
    if (idx === "") { alert("Pilih Trip!"); return; }

    let allDeals = JSON.parse(localStorage.getItem('historiDeal'));
    const deal = allDeals[idx];

    let isVip = false;
    if (deal.fasilitasLengkap) {
        let adaPenginapanWisata = false;
        deal.fasilitasLengkap.forEach(f => { if (f.kategori === 'Penginapan' || f.kategori === 'Wisata') adaPenginapanWisata = true; });
        isVip = !adaPenginapanWisata;
    }

    let tipeTemplate = tipe;
    if (tipe === 'kwitansi' && isVip) tipeTemplate = 'kwitansi_vip';

    const tpl = await ambilTemplateDoc(tipeTemplate);
    if (!tpl) { alert(`Upload Template ${tipeTemplate.toUpperCase().replace('_', ' ')} dulu (di sini atau ke GitHub) ya!`); return; }

    const nomorDoc = generateNomorDokumen(tipe);
    if (tipe === 'invoice') allDeals[idx].noInvoice = nomorDoc;
    if (tipe === 'kwitansi') allDeals[idx].noKwitansi = nomorDoc;
    simpanDanSync('historiDeal', allDeals);

    const opsiTgl = { day: 'numeric', month: 'long', year: 'numeric' };
    const tglSekarang = new Date().toLocaleDateString('id-ID', opsiTgl);

    let sudahDibayar = 0;
    if (deal.keuangan) {
        deal.keuangan.forEach(t => { if (t.tipe === 'Masuk' && t.kategori === 'Pelunasan/DP Klien') sudahDibayar += t.nominal; });
    }

    const bayarNominal = getAngka(document.getElementById('cetak-bayar-sekarang').value);
    const sisaNominal = deal.grandTotal - sudahDibayar - bayarNominal;
    const tipeBayar = document.getElementById('cetak-tipe-bayar').value;
    const cicilanKe = document.getElementById('cetak-cicilan-ke').value;
    const metodeBayar = document.getElementById('cetak-metode-bayar').value;
    const metodeLain = document.getElementById('cetak-metode-lain').value;
    const tglJatuhTempo = document.getElementById('cetak-jatuh-tempo').value ? new Date(document.getElementById('cetak-jatuh-tempo').value).toLocaleDateString('id-ID', opsiTgl) : '-';
    const instansi = document.getElementById('cetak-instansi').value || '-';
    const ditempat = document.getElementById('cetak-ditempat').value || '-';

    const { jsPDF } = window.jspdf;
    let doc;

    if (tipe === 'invoice') {
        doc = new jsPDF('p', 'mm', 'a4');
        doc.addImage(tpl.dataUrl, tpl.format, 0, 0, 210, 297);
    } else if (tipe === 'kwitansi') {
        doc = new jsPDF('p', 'mm', [100, 150]);
        doc.addImage(tpl.dataUrl, tpl.format, 0, 0, 100, 150);
    }

    doc.setTextColor(5, 49, 108);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");

    if (tipe === 'invoice') {
        doc.text(`${nomorDoc}`, 136.1, 52);
        doc.text(`${tglSekarang}`, 130.6, 75);
        const splitNama = doc.splitTextToSize(deal.nama.toUpperCase(), 60);
        doc.text(splitNama, 131.7, 85);
        const splitDitempat = doc.splitTextToSize(ditempat, 60);
        doc.text(splitDitempat, 131.8, 108);

        const teksLayanan = `Paket Perjalanan Wisata - ${deal.tujuan.toUpperCase()}`;
        const splitLayanan = doc.splitTextToSize(teksLayanan, 70);
        doc.text(splitLayanan, 33, 160);

        doc.text(`${deal.pax} Pax`, 106.4, 160);
        doc.text(`Rp ${deal.grandTotal.toLocaleString('id-ID')}`, 133.6, 160);
        doc.text(`Rp ${bayarNominal.toLocaleString('id-ID')}`, 132.6, 197);
        doc.text(`Rp ${sisaNominal.toLocaleString('id-ID')}`, 132.6, 210);

        doc.setFontSize(16);
        doc.text(`Rp ${sisaNominal.toLocaleString('id-ID')}`, 145, 250);
    } else if (tipe === 'kwitansi') {
        doc.setFontSize(7);
        doc.text(`${nomorDoc}`, 62, 22.8);

        const startX = 39.9;
        doc.text(`${deal.nama.toUpperCase()}`, startX, 50);
        doc.text(`${tglSekarang}`, startX, 53.4);
        doc.text(`${instansi}`, startX, 56.5);
        doc.text(`Rp ${bayarNominal.toLocaleString('id-ID')}`, startX, 59.8);

        doc.setFont("helvetica", "italic");
        const teksTerbilang = terbilang(bayarNominal) + " Rupiah";
        const splitTerbilang = doc.splitTextToSize(teksTerbilang, 45);
        doc.text(splitTerbilang, startX, 63.5);

        doc.setFont("helvetica", "bold");
        if (tipeBayar === 'dp') doc.text(`V`, 40.7, 70);
        else if (tipeBayar === 'cicilan') { doc.text(`V`, 61.6, 70); doc.text(`${cicilanKe}`, 75, 70); }
        else if (tipeBayar === 'pelunasan') doc.text(`V`, 78, 70);

        let rincianY = 73;
        if (isVip && deal.noInvoice) {
            doc.setFontSize(6);
            doc.setTextColor(142, 68, 173);
            doc.text(`${deal.noInvoice}`, startX + 12, rincianY);
            doc.setFontSize(7);
            doc.setTextColor(5, 49, 108);
            rincianY += 3.5;
        }

        doc.text(`${deal.tujuan.toUpperCase()}`, startX, rincianY);
        const tglPerjalanan = deal.tanggalString && deal.tanggalString !== '-' ? deal.tanggalString : 'Sesuai Penawaran';
        doc.text(`${tglPerjalanan}`, startX, rincianY + 3.5);
        doc.text(`${deal.pax} Pax`, startX, rincianY + 6.8);

        const keuanganY = rincianY + (isVip ? +14.5 : 15.5);
        const nilaiX = 58.0;
        doc.text(`Rp ${deal.grandTotal.toLocaleString('id-ID')}`, nilaiX, keuanganY);
        doc.text(`Rp ${bayarNominal.toLocaleString('id-ID')}`, nilaiX, keuanganY + 3.3);
        doc.text(`Rp ${sisaNominal.toLocaleString('id-ID')}`, nilaiX, keuanganY + 7);
        doc.text(`${tglJatuhTempo}`, nilaiX, keuanganY + 10);

        const metodeY = keuanganY + (isVip ? +17.5 : 19);
        if (metodeBayar === 'tunai') doc.text(`V`, 43.2, metodeY - 2);
        else if (metodeBayar === 'transfer') doc.text(`V`, 60.7, metodeY - 2);
        else if (metodeBayar === 'qris') doc.text(`V`, 43.2, metodeY + 1);
        else if (metodeBayar === 'lainnya') { doc.text(`V`, 60.7, metodeY + 1.3); doc.text(`${metodeLain}`,76, metodeY + 1.4); }
    }

    doc.save(`${tipe.toUpperCase()}_${deal.nama.replace(/\s+/g, '_')}.pdf`);
    renderDashboardTagihan();

    if (bayarNominal > 0) {
        if (confirm(`Sisa Tagihan sekarang: Rp ${sisaNominal.toLocaleString('id-ID')}.\n\nApakah Anda ingin mencatat pembayaran ini ke dalam Arus Kas?`)) {
            let freshDeals = JSON.parse(localStorage.getItem('historiDeal'));
            if (!freshDeals[idx].keuangan) freshDeals[idx].keuangan = [];
            freshDeals[idx].keuangan.push({
                tanggal: new Date().toISOString().slice(0, 10),
                tipe: 'Masuk',
                kategori: 'Pelunasan/DP Klien',
                keterangan: `Bayar via Cetak ${tipe.toUpperCase()}`,
                nominal: bayarNominal
            });
            simpanDanSync('historiDeal', freshDeals);
            alert("Berhasil dicatat di Arus Kas.");
            renderDashboardTagihan();
        }
    }
}

window.onload = () => {
    initTheme();
    initMasterData();
    ['operasional', 'transportasi', 'penginapan', 'wisata', 'makan'].forEach(k => tambahBaris(k, k.charAt(0).toUpperCase() + k.slice(1)));
    tarikDataDariCloud();
};
