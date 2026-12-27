<script lang="ts">
  import { FINISHING_ICON } from '../../shared/survey/repair';
  import type { SurveyPoint, SurveyDataset } from '../../shared/survey/types';
  import { legacyPhotoUrl } from '../../shared/survey/media';
  import { googleMapsUrl } from '../../shared/survey/coordinates';
  import { finishingReportUrl, progressReportUrl } from '../../shared/survey/report';
  import { recognized, BUILD_STAGES, PENDING_CLOCK_SVG, lampAwaitsNight, openPendingStages, pendingSummary, stageDone, type ReportReceipt } from '../../shared/survey/progress';
  import { STATUS_LABEL } from '../../shared/survey/status';
  import { regionKey } from '../data/regions';
  import Shape from './Shape.svelte';
  import Icon from './Icon.svelte';
  // stage is null until energytech.id has answered, so a slow or failed fetch shows nothing rather than "Belum Dimulai".
  // pending: open stages reported on energytech.id/lapangan awaiting review, so crews see reports already in flight.
  // reported: the stage a crew just sent from energytech.id/lapangan, set only once the feed holds that report.
  // points: the state's points, not dataset.points, so the inset's dots drop a verification mark the pins dropped.
  let { point, points, dataset, progressFailed = false, stage = null, pending = null, reported = null }: { progressFailed?: boolean; point: SurveyPoint; points: readonly SurveyPoint[]; dataset: SurveyDataset; stage?: number | null; pending?: readonly number[] | null; reported?: { stage: number; receipt: ReportReceipt } | null } = $props();
  // Tick, exclamation and pause: status never rests on colour alone.
  const STEP_MARK: Record<string, string> = { done: 'M3 7.4 5.8 10 11 4.4', fix: 'M7 2.6v5M7 11.2v.1', held: 'M5 4v6M9 4v6' };
  const finishing = $derived(point.finishingReported);
  const findings = $derived(point.findings ?? []);
  const countedStage = $derived(stage === null ? 0 : recognized(stage, findings, !!point.repair));
  const names = new Intl.ListFormat('id', { type: 'conjunction' });
  const installed = $derived(stage !== null && stageDone(stage));
  // Under a Temuan the flagged stages were accepted once, so new photos of them wait from the counted stage on.
  const openPending = $derived(stage !== null ? openPendingStages(findings.length ? countedStage : stage, pending) : []);
  // Flagged stages the crew has reported again. They stay out of the count until Admin Survey verifies them, but
  // the card must not ask for them a second time: Galian 010 and 019 stayed red the moment energytech.id accepted them.
  const repaired = $derived(point.repairedStages ?? []);
  const openIssue = $derived(!!point.repair || findings.length > 0);
  // One bar for every unit, with or without a Temuan, so the same colour and word mean the same thing everywhere.
  // "Ditahan" is only for a stage already built above a flagged one: 66 units used to read "Ditahan" on a Tiang
  // and Lampu nobody had built yet. Perlu Perbaikan takes Lampu out of the count whatever is broken, so Lampu is
  // flagged only when the lamp itself is the fault; a broken Tiang or battery merely holds it.
  const lampRepair = $derived(!!point.repair?.startsWith('Lampu'));
  const steps = $derived(BUILD_STAGES.map((name, index) => {
    const number = index + 1;
    if (repaired.includes(number)) return { name, kind: 'reported', status: 'perbaikan sudah dilaporkan' };
    if (findings.includes(number) || (lampRepair && number === BUILD_STAGES.length)) return { name, kind: 'fix', status: 'perlu diperbaiki' };
    if (stage === null) return { name, kind: 'todo', status: '' };
    if (index < countedStage) return { name, kind: 'done', status: 'selesai' };
    if (index < stage) return { name, kind: 'held', status: 'ditahan' };
    if (openPending.includes(number)) return { name, kind: 'pending', status: 'menunggu diperiksa' };
    if (index === stage && lampAwaitsNight(stage) && !findings.length) return { name, kind: 'partial', status: 'terpasang, menunggu foto malam' };
    return { name, kind: 'todo', status: 'belum' };
  }));
  const heldNames = $derived(steps.filter(step => step.kind === 'held').map(step => step.name));
  const flaggedNames = $derived(names.format(BUILD_STAGES.filter((_, index) => findings.includes(index + 1))));
  const stageNames = (stages: readonly number[]) => names.format(stages.map(number => BUILD_STAGES[number - 1]));
  // What still waits comes first; a verified repair is named once nothing does. The finishing form names no stage.
  const repairNote = $derived(repaired.length ? `Perbaikan ${stageNames(repaired)} sudah dilaporkan` : point.verifiedRepairs ? `Perbaikan ${stageNames(point.verifiedRepairs)} sudah diverifikasi` : 'Perbaikan sudah dilaporkan');
  const toRepair = $derived(findings.filter(number => !repaired.includes(number)));
  const complete = $derived(stage !== null && stageDone(countedStage));
  const headline = $derived(findings.length ? toRepair.length ? `Perbaiki ${stageNames(toRepair)}` : 'Perbaikan menunggu verifikasi' : point.repair ? point.repair === 'Lainnya' ? 'Perlu perbaikan' : `Perbaiki: ${point.repair}` : complete ? 'Terpasang' : stage ? `${BUILD_STAGES[stage - 1]} selesai` : 'Belum dimulai');
  const photo = $derived(legacyPhotoUrl(point.photo));
  const kind = $derived(point.belum ? 'belum' : point.duplikat ? 'duplikat' : point.cadangan ? 'cadangan' : null);
  const sharedCoordinateCount = $derived(points.filter(p => p.latNum.toFixed(6) === point.latNum.toFixed(6) && p.lonNum.toFixed(6) === point.lonNum.toFixed(6)).length);
  const note = $derived(point.catatan && (point.belum || point.duplikat) ? point.catatan : point.belum ? 'Pin perkiraan. Lokasi pasti ditentukan di lapangan bersama RT.' : point.duplikat ? sharedCoordinateCount > 1 ? `${sharedCoordinateCount} unit di satu koordinat. Konfirmasi posisi tiap tiang ke RT/desa setempat.` : 'Konfirmasi posisi tiang ke RT/desa setempat.' : point.cadangan ? 'Di luar jatah. Dipasang hanya jika ada titik lain yang batal.' : '');
  const region = $derived(dataset.boundaries.find(region => regionKey(String(region.properties.KABUPATEN_)) === regionKey(point.kabupaten)));
</script>
<div class="feature-popup" class:is-cadangan={point.cadangan} class:is-duplikat={point.duplikat} class:is-belum={point.belum}>
  {#if photo}
    <a class="feature-popup__media" href={photo} target="_blank" rel="noopener" aria-label={`Buka foto lokasi ${point.nomor} di tab baru`}>
      <img src={photo} alt={`Foto lokasi ${point.nomor}`} decoding="async"/>
      <span class="feature-popup__media-badge"><Icon name="external" size={16}/><span>Lihat Foto</span></span>
      <span class="popup-inset"><Shape {region} points={points.filter(p => p.kabupaten === point.kabupaten)} width={70} height={52} selected={point.nomor} inset/></span>
    </a>
  {/if}
  {#if kind}<div class={`feature-popup__note feature-popup__note--${kind}`} role="note"><span class="feature-popup__note-mark" aria-hidden="true">{kind === 'belum' ? '?' : kind === 'duplikat' ? '!' : ''}</span><p><strong class="feature-popup__note-title">{STATUS_LABEL[kind].legend}</strong> {note}</p></div>{/if}
  <div class="feature-popup__body">
    {#if reported}
      <!-- Back from reporting: the ring and tick draw once, as on energytech.id's own "Laporan Terkirim" screen. It leads
           the card: lower down, short phones (320x568) hid it under the pinned action row until the card was scrolled. -->
      <p class="feature-popup__reported" role="status">
        <svg class="feature-popup__reported-mark" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle class="feature-popup__reported-disc" cx="14" cy="14" r="12"/><circle class="feature-popup__reported-ring" cx="14" cy="14" r="12" pathLength="1"/><path class="feature-popup__reported-tick" d="M8.8 14.4 12.4 17.9 19.4 10.6" pathLength="1"/></svg>
        <span class="feature-popup__reported-text"><strong>Laporan {BUILD_STAGES[reported.stage - 1]} Terkirim</strong><span>{reported.receipt === 'accepted' ? 'Sudah Diterima' : 'Menunggu Diperiksa'}</span></span>
      </p>
    {/if}
    <!-- Code and region read as one line; the coordinate moves out of the meta list into a compact badge that wraps under them when the region name is long. -->
    <p class="feature-popup__eyebrow"><span class="feature-popup__id">Titik {point.display.code} · {point.kabupaten}</span><span class="feature-popup__coord" title={point.belum ? 'Koordinat Perkiraan' : 'Koordinat'}>{#if point.belum}<span aria-hidden="true">≈ </span><span class="visually-hidden">Koordinat Perkiraan </span>{:else}<span class="visually-hidden">Koordinat </span>{/if}{point.koordinat}</span></p>
    <h3 class="feature-popup__title">{point.display.primary}</h3>
    <dl class="feature-popup__meta">
      {#each [{ label: 'Alamat', value: point.alamat }, { label: 'Dokumentasi', value: point.tanggal }, { label: 'Keterangan', value: point.display.showsKeterangan ? '' : point.keterangan }] as row (row.label)}
        {#if row.value}<div class="feature-popup__meta-row"><div class="meta-icon" aria-hidden="true"><Icon name={row.label === 'Alamat' ? 'location' : row.label.startsWith('Koordinat') ? 'coordinate' : row.label === 'Dokumentasi' ? 'calendar' : 'info'} size={16}/></div><div><dt>{row.label}</dt><dd>{row.value}</dd></div></div>{/if}
      {/each}
    </dl>
    {#if stage !== null || openIssue}
      <!-- The whole block opens the point on energytech.id/lapangan, which lists its stages and every report
           behind them, so a reader who wonders "since when?" reaches the evidence in one tap. One number only:
           "Progres fisik 4/4" beside "Progres 1/4" read as a contradiction. A flagged or held cell already
           says the stage was built. -->
      <a class="feature-popup__progress" class:is-complete={complete} class:has-issue={openIssue} href={progressReportUrl(point.nomor)} target="_blank" rel="noopener" title="Buka riwayat tahap titik ini di energytech.id">
        <p class="feature-popup__progress-head"><strong>{headline}</strong>{#if stage !== null}<span class="feature-popup__progress-count" aria-hidden="true">{countedStage}/{BUILD_STAGES.length}</span><span class="visually-hidden">, {countedStage} dari {BUILD_STAGES.length} tahap selesai</span>{/if}<span class="feature-popup__progress-go" aria-hidden="true"></span></p>
        <ol class="feature-popup__stages">
          {#each steps as step (step.name)}
            <li class={`is-${step.kind}`}>{#if STEP_MARK[step.kind]}<svg viewBox="0 0 14 14" aria-hidden="true"><path d={STEP_MARK[step.kind]}/></svg>{:else if step.kind === 'pending'}{@html PENDING_CLOCK_SVG}{:else if step.kind === 'reported'}{@html FINISHING_ICON}{/if}{step.name}<span class="visually-hidden">{` ${step.status}`}</span></li>
          {/each}
        </ol>
        {#if stage === null}<p class="feature-popup__progress-note">{progressFailed ? 'Progres belum tersedia.' : 'Memuat progres…'}</p>{/if}
        {#if findings.length && point.repair}<p class="feature-popup__progress-note">Perlu perbaikan: {point.repair}</p>{/if}
        {#if heldNames.length}<p class="feature-popup__progress-note">{names.format(heldNames)} ditahan sampai {findings.length ? `${flaggedNames} diperbaiki` : 'perbaikan selesai'}</p>{/if}
        {#if openPending.length}<p class="feature-popup__progress-note feature-popup__pending">{@html PENDING_CLOCK_SVG}<span>{pendingSummary(openPending)}</span></p>{/if}
        {#if finishing}<p class="feature-popup__progress-note reported-repair">{@html FINISHING_ICON}{repairNote}</p>{/if}
      </a>
    {/if}
    <div class="feature-popup__rule"></div>
  </div>
  <!-- Wait for progress before offering a report. Submitted repair evidence leaves only directions,
       unless admin still has a Temuan or Perlu Perbaikan open: then the crew can send evidence again.
       A finished point takes a Tindak Lanjut only while Perlu Perbaikan is open: accepting a Tiang also records the
       lamp on it, so the button used to appear at once and Kemuning 017's lamp photos were filed as a repair.
       A Temuan names stages, and only /lapangan's report says which one was redone and can be accepted or
       rejected; the finishing form stores photos without a stage, so its reports left all four cells red. -->
  <div class="feature-popup__actions">
    {#if !point.belum}<a class="feature-popup__route" href={googleMapsUrl(point)} target="_blank" rel="noopener noreferrer" title="Buka titik ini di Google Maps; rute bisa dimulai dari sana"><span class="feature-popup__route-icon"><Icon name="route" size={18}/></span><span class="feature-popup__route-text"><strong>Google Maps</strong></span><span class="feature-popup__route-ext"><Icon name="external" size={12}/></span></a>{/if}
    {#if installed && !findings.length && point.repair}
      <a class="feature-popup__report feature-popup__repair" href={finishingReportUrl(point.nomor)} title="Kirim foto hasil finishing" aria-label={`${finishing ? 'Lapor Lagi' : 'Tindak Lanjut'} titik ${point.display.code}`}>
        <Icon name="camera" size={16}/><span>{finishing ? 'Lapor Lagi' : 'Tindak Lanjut'}</span>
      </a>
    {:else if (!installed || findings.length) && (stage !== null || progressFailed)}
      <a class="feature-popup__report" href={progressReportUrl(point.nomor)} title="Lapor progres galian, cor, tiang, atau lampu untuk titik ini" aria-label="Lapor progres titik ini"><Icon name="camera" size={16}/><span>Lapor</span></a>
    {/if}
  </div>
</div>
