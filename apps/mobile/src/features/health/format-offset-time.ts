/**
 * Formats an instant at its record's own UTC offset, not at the device or profile timezone:
 * `start_at + utc_offset_minutes`, read as UTC. Returns the input unchanged if it is invalid.
 */
export function formatOffsetDateTime(isoString: string, utcOffsetMinutes: number): string {
  const instant = new Date(isoString).getTime();
  if (Number.isNaN(instant) || !Number.isFinite(utcOffsetMinutes)) {
    return isoString;
  }
  const shifted = new Date(instant + utcOffsetMinutes * 60_000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(
    shifted.getUTCDate(),
  )} · ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}
