// Home next workout rules (US-0030 AC-6, AC-7): which template to propose, and what "today" means.
import type { WorkoutTemplateSummaryResponse } from '@elumia/api-client';

import { quickLogMoment } from '@/ui/shell/QuickLogSheet';

type Candidate = Pick<WorkoutTemplateSummaryResponse, 'id' | 'created_at' | 'last_used_at'>;

const time = (iso: string) => Date.parse(iso);

/**
 * The template used least recently among the used ones; if none was ever used, the one created
 * first. A tie goes to the one created first, then to the lower `id`.
 */
export function pickNextTemplate<T extends Candidate>(templates: readonly T[]): T | null {
  const used = templates.filter((template) => template.last_used_at !== null);
  const candidates = used.length > 0 ? used : [...templates];
  return (
    candidates.sort(
      (a, b) =>
        (used.length > 0 ? time(a.last_used_at as string) - time(b.last_used_at as string) : 0) ||
        time(a.created_at) - time(b.created_at) ||
        a.id.localeCompare(b.id),
    )[0] ?? null
  );
}

/** The calendar day of an instant in `timeZone`, or on the device without a usable zone. */
const dayOf = (instant: Date, timeZone: string | null | undefined) =>
  quickLogMoment(instant, timeZone).date;

export function isToday(iso: string, now: Date, timeZone: string | null | undefined): boolean {
  const instant = new Date(iso);
  return !Number.isNaN(instant.getTime()) && dayOf(instant, timeZone) === dayOf(now, timeZone);
}

/** Counts calendar days in `timeZone`, not periods of 24 hours. */
export function lastDoneText(
  lastUsedAt: string | null,
  now: Date,
  timeZone: string | null | undefined,
): string {
  const instant = new Date(lastUsedAt ?? '');
  if (Number.isNaN(instant.getTime())) return 'Never used';
  // Both are `YYYY-MM-DD`, read as UTC, so the difference is a whole number of days.
  const days = (time(dayOf(now, timeZone)) - time(dayOf(instant, timeZone))) / 86_400_000;
  if (days <= 0) return 'Last done today';
  return days === 1 ? 'Last done yesterday' : `Last done ${days} days ago`;
}
