import { dayLength, dayStart, studioDay } from './hr-policy.js';

// The active pin is a configured work location. Device coordinates stay in the attendance register.
export function liveAttendance(row) {
  if (!row || (row.clock_out !== null && !row.resume_pending)) return null;
  const { id, employee_id, clock_in, clock_out, site, resume_pending, last_verified_at } = row;
  return { id, employee_id, clock_in, clock_out, site, resume_pending, last_verified_at };
}

export function personalAttendance(records, now) {
  const days = new Map();
  for (const { clock_in, clock_out } of records) {
    const stop = Math.min(clock_out ?? now, now);
    const clockDay = dayStart(studioDay(clock_in));
    for (let start = clockDay; start <= stop; start += dayLength) {
      const checkIn = Math.max(clock_in, start);
      const end = start + dayLength;
      const checkOut = clock_out === null && now < end ? null : Math.min(stop, end);
      if (checkOut === checkIn && start !== clockDay) continue;
      const date = studioDay(start);
      const previous = days.get(date);
      if (previous) {
        previous.in = Math.min(previous.in, checkIn);
        previous.out = previous.out === null || checkOut === null ? null : Math.max(previous.out, checkOut);
      } else days.set(date, { date, in: checkIn, out: checkOut });
    }
  }
  return [...days.values()].sort((first, second) => second.date.localeCompare(first.date));
}
