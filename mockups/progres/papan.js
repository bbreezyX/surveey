const INFO = {
  a: ['A. Batang bernama', 'Nama tahap masuk ke dalam batang. Kalimat di atasnya menyebut kondisi titik atau tahap yang harus diperbaiki.'],
  b: ['B. Daftar tahap', 'Satu baris per tahap, dengan status di kanan. Setiap status tertulis, jadi arti warna tidak perlu dihafal.'],
  c: ['C. Cincin dan kelompok', 'Cincin empat bagian mengikuti lencana di pin. Tahap dikelompokkan menurut status, dan yang harus diperbaiki ada di atas.'],
};
const main = document.querySelector('main');
const layar = (cls, title, d, s) => `<div class="${cls}"><h3>${title}</h3><div class="bingkai"><iframe title="${title}, desain ${d.toUpperCase()}" src="kartu.html?d=${d}&s=${s}"></iframe></div></div>`;
for (const [d, [title, text]] of Object.entries(INFO)) main.insertAdjacentHTML('beforeend', `<section id="${d}"><h2>${title}</h2><p>${text}</p><div class="layar">${layar('hp', 'Mobile, tanpa temuan', d, 'terpasang')}${layar('hp', 'Mobile, dengan temuan', d, 'temuan')}${layar('pc', 'Desktop, dengan temuan', d, 'temuan')}</div></section>`);
main.insertAdjacentHTML('beforeend', `<section id="kondisi"><h2>Semua kondisi</h2><p>Jumlah titik diambil dari data produksi pada 26 Desember 2026.</p><div class="tabel"><table><thead><tr><th></th><th scope="col">Sekarang</th><th scope="col">A</th><th scope="col">B</th><th scope="col">C</th></tr></thead><tbody>${Object.entries(STATES).map(([key, s]) => `<tr><th scope="row">${s.label}<span>${s.count} titik</span></th>${['kini', 'a', 'b', 'c'].map(d => `<td>${d === 'kini' && s.reported ? '<p class="reported-repair">' + wrench('#006bbb') + 'Perbaikan Dilaporkan</p>' : ''}${renderBlock(d, key)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`);
