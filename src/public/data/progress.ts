import { PROGRESS_URL, parsePending, parseProgress, parseRepairs, parseToday, type SurveyPending, type SurveyProgress, type SurveyToday } from '../../shared/survey/progress';
import { FINISHING_ORIGIN, PROGRESS_REPORT_ORIGIN } from '../../shared/survey/report';
// Optional: the map is whole without it. A slow or failed esdm.cloud leaves the pins as they were.
const URL_OVERRIDE: string = import.meta.env.VITE_PROGRESS_URL ?? '';
export type ProgressFeed = { stages: SurveyProgress; pending: SurveyPending; repairs: SurveyPending; today: SurveyToday; repairsToday: SurveyToday; finishing: ReadonlySet<string> | null };
// fresh: a crew just back from reporting must see that report, so the request goes past the 60 s copy a
// shared cache may hold as well as the browser's (a query no cache has seen).
export async function loadProgress(signal: AbortSignal, fresh = false): Promise<ProgressFeed | null> {
  // AbortSignal.any is too new for the older phones crews carry, so one controller follows both.
  const attempt = new AbortController(), abort = () => attempt.abort();
  signal.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(abort, 15_000);
  try {
    // esdm.cloud lets browsers keep the list for 60 s, so a stage accepted there a moment ago stayed
    // hidden until a hard refresh. no-cache always asks esdm.cloud; the list is only a few KB.
    const url = URL_OVERRIDE || PROGRESS_URL;
    async function read(endpoint: string): Promise<{ finishing?: unknown } | null> {
      const request = fresh ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}fresh=${Date.now()}` : endpoint;
      const response = await fetch(request, { signal: attempt.signal, credentials: 'omit', cache: fresh ? 'reload' : 'no-cache' });
      return response.ok ? response.json() : null;
    }
    // A local Finishing preview stores inspections separately from the public construction stages.
    const preview = import.meta.env.DEV && FINISHING_ORIGIN !== PROGRESS_REPORT_ORIGIN
      ? `${FINISHING_ORIGIN}/api/public/survey-progress` : null;
    const [value, inspections] = await Promise.all([
      read(url), preview && preview !== url ? read(preview).catch(() => null) : null,
    ]);
    if (!value) return null;
    const numbers = inspections?.finishing ?? value.finishing;
    const finishing = Array.isArray(numbers) ? new Set(numbers.filter((n): n is string => typeof n === 'string')) : null;
    return { finishing, stages: parseProgress(value), pending: parsePending(value), repairs: parseRepairs(value), today: parseToday(value),
      repairsToday: parseToday({ todayStages: (value as { repairsToday?: unknown }).repairsToday }) };
  } catch {
    return null;
  } finally {
    clearTimeout(deadline); signal.removeEventListener('abort', abort);
  }
}
