const q = new URLSearchParams(location.search), design = q.get('d') || 'a', key = q.get('s') || 'temuan', m = read(key);
const icon = (d, size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const photo = '../../images/' + encodeURIComponent('D__011. ESDM_Penerangan Jalan Umum Tenaga Surya 2026_2026_03. Foto_SAROLANGUN-SINGKUT-PAYO LEBAR-018.jpg');
const open = m.findings.length || m.repair;
const report = m.stage === 4 ? (m.reported && !open ? '' : m.reported ? 'Lapor Lagi' : 'Tindak Lanjut') : 'Lapor';
document.getElementById('kartu').innerHTML = `<button class="ol-popup-closer" type="button" aria-label="Tutup info titik"></button>
<div id="popup-content"><div class="feature-popup">
<a class="feature-popup__media" href="${photo}"><img src="${photo}" alt="Foto lokasi Titik 018"><span class="feature-popup__media-badge">${icon('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', 16)}<span>Lihat Foto</span></span><span class="popup-inset">${window.INSET || ''}</span></a>
<div class="feature-popup__body">
<p class="feature-popup__eyebrow"><span class="feature-popup__id">Titik 018 · Kab. Sarolangun</span><span class="feature-popup__coord">-2.48986, 102.73199</span></p>
<h3 class="feature-popup__title">Desa Payo Lebar, Kec. Singkut</h3>
${design === 'kini' && m.reported ? `<p class="reported-repair">${wrench('#006bbb')}Perbaikan Dilaporkan</p>` : ''}
<dl class="feature-popup__meta"><div class="feature-popup__meta-row"><div><dt>Alamat</dt><dd>Desa Payo Lebar, Kecamatan Singkut, Kabupaten Sarolangun</dd></div></div><div class="feature-popup__meta-row"><div><dt>Dokumentasi</dt><dd>09/07/2026</dd></div></div></dl>
${renderBlock(design, key)}
</div>
<div class="feature-popup__actions"><a class="feature-popup__route" href="#maps"><span class="feature-popup__route-icon">${icon('<path d="M21.4 2.6a1 1 0 0 0-1.06-.23L3.3 8.87a1 1 0 0 0 .06 1.88l6.86 2.29 2.29 6.86a1 1 0 0 0 .93.68h.03a1 1 0 0 0 .92-.62l6.5-17.04a1 1 0 0 0-.49-1.32z" fill="currentColor" stroke="none"/>', 18)}</span><span class="feature-popup__route-text"><strong>Google Maps</strong></span></a>
${report ? `<a class="feature-popup__report feature-popup__repair" href="#lapor">${icon('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>', 16)}<span>${report}</span></a>` : ''}</div>
</div></div>`;
// Peta: ubin Esri World Imagery (peta dasar yang sama dengan aplikasi), berpusat di koordinat Titik 018.
const Z = 17, lon = 102.73199, lat = -2.48986 * Math.PI / 180, n = 2 ** Z;
const tx = (lon + 180) / 360 * n, ty = (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n;
function place() {
  const phone = innerWidth < 960, card = document.getElementById('kartu'), x = innerWidth / 2;
  const y = phone ? card.getBoundingClientRect().bottom + 66 : Math.min(innerHeight - 60, card.offsetHeight + 90);
  if (!phone) Object.assign(card.style, { left: x + 'px', bottom: innerHeight - y + 56 + 'px' });
  Object.assign(document.getElementById('pin').style, { left: x + 'px', top: y + 'px' });
  let html = '';
  for (let i = Math.floor(tx - x / 256); i <= tx + x / 256; i++) for (let j = Math.floor(ty - y / 256); j <= ty + (innerHeight - y) / 256; j++) html += `<img alt="" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${j}/${i}" style="left:${(i - tx) * 256 + x}px;top:${(j - ty) * 256 + y}px">`;
  document.getElementById('peta').innerHTML = html;
}
document.getElementById('pin').innerHTML = `<path d="M20 47C9 33 3 26 3 18a17 17 0 0 1 34 0c0 8-6 15-17 29Z" fill="${m.findings.length ? '#c12529' : m.repair ? '#ce5705' : '#fee50f'}" stroke="#fff" stroke-width="2.4"/>${open ? '<path d="M20 9v11M20 26.4v.2" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' : '<circle cx="20" cy="18" r="6" fill="#293d50"/>'}`;
document.fonts.ready.then(place); addEventListener('resize', place);
