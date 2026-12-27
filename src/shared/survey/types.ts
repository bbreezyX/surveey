import type { FeatureCollection, Feature, Polygon, MultiPolygon } from 'geojson';
export type SurveyProperties = Record<string, unknown>;
export interface PointFlags { cadangan: boolean; belum: boolean; duplikat: boolean }
export type StatusFilter = keyof PointFlags | null;
export interface CoordinatePair { lat: number; lon: number }
export interface DisplayParts { code: string; primary: string; secondary: string; showsKeterangan: boolean; desa: string; kecamatan: string }
export interface SurveyPoint extends PointFlags {
  repair?: string;
  /** Live evidence from ESDM, independent of any outstanding survey findings. */
  finishingReported?: boolean;
  /** Flagged stages already reported again (reportedRepairs); absent when there is none. */
  repairedStages?: readonly number[];
  /** Stages whose repair Admin Survey has verified, so no longer flagged; absent when there is none. */
  verifiedRepairs?: readonly number[];
  findings?: readonly number[];
  id: string; nomor: string; nama: string; jalur: string; alamat: string;
  keterangan: string; tanggal: string; photo: string; catatan: string;
  latNum: number; lonNum: number; kabupaten: string; display: DisplayParts;
  // Programme year (shared/survey/years.ts); the sidebar rail shows one year at a time.
  tahun: number;
  koordinat: string; koordinatSingkat: string; searchText: string;
}
export type RegionFeature = Feature<Polygon | MultiPolygon, Record<string, unknown>>;
// storedAt: when the offline copy being shown was saved (ms since epoch); null when the data came from the network.
// signature: a hash of the points file as received, so a reload can tell whether anything actually changed.
// versionTag: server-provided publication/ETag token used by lightweight HEAD polling to skip unchanged downloads.
export interface SurveyDataset { points: SurveyPoint[]; boundaries: RegionFeature[]; dissolved: FeatureCollection; storedAt?: number | null; signature?: string; versionTag?: string | null }
