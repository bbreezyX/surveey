// Satu sumber kondisi untuk semua desain. Aturan hitung sama dengan recognized() di src/shared/survey/progress.ts.
const STAGES = ['Galian', 'Cor', 'Tiang', 'Lampu'];
const STATES = {
  mulai: { label: 'Belum dimulai', count: 61, stage: 0 },
  jalan: { label: 'Sedang dibangun', count: 45, stage: 1 },
  tunggu: { label: 'Laporan menunggu diperiksa', count: 0, stage: 1, pending: [2] },
  terpasang: { label: 'Terpasang, tanpa temuan', count: 235, stage: 4 },
  terpasangLapor: { label: 'Terpasang, perbaikan sudah dilaporkan', count: 42, stage: 4, reported: true },
  temuan: { label: 'Terpasang, ada temuan, sudah dilaporkan', count: 1, stage: 4, findings: [2, 3, 4], reported: true },
  temuanBaru: { label: 'Terpasang, ada temuan', count: 45, stage: 4, findings: [2, 3, 4] },
  temuanAwal: { label: 'Belum terpasang, ada temuan', count: 66, stage: 2, findings: [1, 2] },
  ditahan: { label: 'Tahap di atas temuan ikut ditahan', count: 0, stage: 3, findings: [2] },
  perbaikan: { label: 'Perlu Perbaikan', count: 5, stage: 4, repair: 'Lampu mati' },
};
const join = names => new Intl.ListFormat('id', { type: 'conjunction' }).format(names);
const svg = d => `<svg class="mark" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MARK = {
  done: svg('<path d="M3 7.4 5.8 10 11 4.4"/>'),
  fix: svg('<path d="M7 2.6v5M7 11.2v.1"/>'),
  held: svg('<path d="M5 4v6M9 4v6"/>'),
  wait: svg('<circle cx="7" cy="7" r="5" stroke-width="1.6"/><path d="M7 4.4V7l1.7 1.2" stroke-width="1.6"/>'),
  none: '',
};
const WORD = { done: 'Selesai', fix: 'Perbaiki', held: 'Ditahan', wait: 'Menunggu diperiksa', none: 'Belum' };
const wrench = fill => `<svg viewBox="-1 -1 26 26" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="${fill}"/><path fill="white" d="M18.8 5.9a5 5 0 0 1-6 6.4l-6.1 6.1a1.85 1.85 0 0 1-2.6-2.6l6.1-6.1a5 5 0 0 1 6.4-6L13 7.3l.5 2 2 .4z"/></svg>`;
function read(key) {
  const s = { findings: [], pending: [], ...STATES[key] };
  const counted = Math.min(s.stage, s.repair ? 3 : 4, ...s.findings.map(n => n - 1));
  // "Ditahan" hanya untuk tahap yang sudah dibangun. Tahap yang belum dibangun tetap "Belum".
  const steps = STAGES.map((name, i) => ({ name, kind: s.findings.includes(i + 1) || (s.repair && i === 3) ? 'fix' : i < counted ? 'done' : i < s.stage ? 'held' : s.pending.includes(i + 1) ? 'wait' : 'none' }));
  return { ...s, counted, steps, of: kind => steps.filter(x => x.kind === kind).map(x => x.name), lit: counted === 4 };
}
function headline(m) {
  if (m.findings.length) return `<span class="is-fix-text">Perbaiki ${join(m.of('fix'))}</span>`;
  if (m.repair) return `<span class="is-fix-text">Perbaiki: ${m.repair}</span>`;
  return m.lit ? '<span class="is-lit-text">Terpasang</span>' : `<span>${m.stage ? `${STAGES[m.stage - 1]} selesai` : 'Belum dimulai'}</span>`;
}
const count = m => `<span class="num" aria-label="${m.counted} dari 4 tahap selesai">${m.counted}/4</span>`;
const reported = m => m.reported ? `<p class="note">${wrench('#006bbb')}Perbaikan sudah dilaporkan</p>` : '';
const go = '<span class="go" aria-hidden="true"></span>';
const HREF = 'href="#riwayat" title="Buka riwayat tahap titik ini"';
const wrap = (m, html) => `<div class="blok${m.lit ? ' is-lit' : ''}"><a ${HREF}>${html}${reported(m)}</a></div>`;
const DESIGN = {
  a: m => wrap(m, `<div class="top">${headline(m)}${count(m)}${go}</div>
    <ol class="a-bar">${m.steps.map(x => `<li class="${x.kind}">${MARK[x.kind]}${x.name}<span class="visually-hidden"> ${WORD[x.kind]}</span></li>`).join('')}</ol>
    ${m.of('held').length ? `<p class="note">${join(m.of('held'))} ditahan sampai ${join(m.of('fix'))} diperbaiki</p>` : m.of('wait').length ? `<p class="note">${join(m.of('wait'))} menunggu diperiksa</p>` : ''}`),
  b: m => wrap(m, `<div class="top"><span>Progres Pembangunan</span>${count(m)}${go}</div>
    <ol class="b-list">${m.steps.map((x, i) => `<li class="${x.kind}"><span class="b-dot">${MARK[x.kind]}</span><span>${x.name}</span>${x.kind === 'none' ? '<span>Belum</span>' : `<b>${m.repair && i === 3 ? m.repair : WORD[x.kind]}</b>`}</li>`).join('')}</ol>`),
  c: m => {
    const tone = { done: 'var(--tone)', fix: 'var(--fix)', held: 'var(--held)', wait: 'var(--held)', none: 'var(--none)' };
    const label = { fix: 'Perbaiki', done: m.lit ? 'Terpasang' : 'Selesai', held: 'Ditahan', wait: 'Diperiksa', none: 'Belum' };
    return wrap(m, `<div class="c-row"><span class="c-ring" style="${m.steps.map((x, i) => `--q${i + 1}:${tone[x.kind]}`).join(';')}"><b aria-label="${m.counted} dari 4 tahap selesai">${m.counted}/4</b></span>
    <dl class="c-list">${['fix', 'held', 'wait', 'done', 'none'].filter(k => m.of(k).length).map(k => `<div class="${k}"><dt>${label[k]}</dt><dd>${m.repair && k === 'fix' ? m.repair : m.of(k).join(', ')}</dd></div>`).join('')}</dl>${go}</div>`);
  },
  // Salinan perilaku PointPopup.svelte saat ini.
  kini: m => {
    const first = Math.min(...m.findings), arrow = '<span class="feature-popup__progress-go" aria-hidden="true"></span>';
    if (m.findings.length) {
      const blocked = STAGES.filter((_, i) => i + 1 > first && !m.findings.includes(i + 1));
      return `<section class="finding"><h4><span aria-hidden="true">!</span>${join(m.of('fix'))} perlu diperbaiki</h4>${blocked.length ? `<p>${join(blocked)} ikut ditahan sampai perbaikan diverifikasi.</p>` : ''}
      <a class="feature-popup__progress" ${HREF}><div class="numbers">Progres fisik <b>${m.stage}/4</b><span></span>Progres <b>${m.counted}/4</b>${arrow}</div>
      <ol>${STAGES.map((name, i) => { const f = m.findings.includes(i + 1), c = i + 1 < first && m.stage > i; return `<li class="${f ? 'flagged' : c ? 'counted' : ''}"><strong>${name}</strong>${f ? 'Perbaiki' : c ? 'Dihitung' : i + 1 > first ? 'Ditahan' : 'Belum'}</li>`; }).join('')}</ol></a></section>`;
    }
    const word = m.repair ? 'Perbaikan' : m.stage >= 4 ? 'Terpasang' : m.stage ? `${STAGES[m.stage - 1]} Selesai` : 'Belum Dimulai';
    return `${m.repair ? `<div class="repair-box">${wrench('#ce5705')}<div><b>Perlu Perbaikan</b><span>${m.repair} · Lampu ditahan</span></div></div>` : ''}
    <a class="feature-popup__progress${m.stage ? ' is-started' : ''}${m.lit ? ' is-complete' : ''}" ${HREF}><p class="feature-popup__progress-head"><span>Progres Pembangunan</span><strong>${word}<span class="feature-popup__progress-count">${m.counted}/4</span>${arrow}</strong></p>
    <ol class="feature-popup__stages">${STAGES.map((name, i) => `<li class="${i < m.counted ? 'is-done' : m.pending.includes(i + 1) ? 'is-pending' : i === m.stage ? 'is-next' : ''}">${name}</li>`).join('')}</ol>${m.pending.length ? `<p class="feature-popup__pending">${join(m.of('wait'))} menunggu diperiksa</p>` : ''}</a>`;
  },
};
const renderBlock = (design, state) => DESIGN[design](read(state));
