import type { Prisma, PrismaClient } from "@prisma/client";
import { formatDateInTimezone, getDayOfWeekInTimezone, localMidnightUtc } from "@/lib/dates";

type Tx = Prisma.TransactionClient | PrismaClient;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Later series of the same class that start on/after fromDate.
 *
 * "Edit all future" with a new schedule splits a class into the
 * original (ends the day before) plus a new row. Editing again from an
 * EARLIER date then splits the original a second time, but the first
 * new row kept running, so two every-2-weeks series on opposite weeks
 * looked like a weekly class. Same for "delete all future" from an
 * earlier date. These are the rows that a change from fromDate should
 * replace.
 *
 * Matched by: same gym, same name, repeating, starts on/after fromDate,
 * still running on/after fromDate, and falls on one of the given
 * weekdays (the original's day, plus the new day when it changed).
 * onlyOngoing skips rows with a fixed end date (date-range overrides),
 * which a schedule change should leave alone.
 */
export async function findLaterSeries(
  tx: Tx,
  original: { id: string; clientId: string; name: string },
  fromDate: string,
  tz: string,
  weekdays: number[],
  onlyOngoing: boolean,
) {
  const fromMs = localMidnightUtc(fromDate, tz);
  const rows = await tx.classSession.findMany({
    where: {
      clientId: original.clientId,
      id: { not: original.id },
      name: original.name,
      isRecurring: true,
      scheduleStartDate: { gte: new Date(fromMs - DAY_MS) },
      ...(onlyOngoing ? { isOngoing: true } : {}),
    },
    select: { id: true, startsAt: true, scheduleStartDate: true, scheduleEndDate: true, isOngoing: true },
  });
  return rows.filter((r) => {
    const start = formatDateInTimezone(r.scheduleStartDate!, tz);
    if (start < fromDate) return false;
    if (!r.isOngoing && r.scheduleEndDate && formatDateInTimezone(r.scheduleEndDate, tz) < start) return false; // already ended
    return weekdays.includes(getDayOfWeekInTimezone(r.startsAt, tz));
  });
}

/** Stop a series before its first date so it no longer shows anywhere. */
export async function endSeriesBeforeStart(tx: Tx, row: { id: string; scheduleStartDate: Date | null }) {
  const start = row.scheduleStartDate ? row.scheduleStartDate.getTime() : Date.now();
  await tx.classSession.update({
    where: { id: row.id },
    data: { scheduleEndDate: new Date(start - DAY_MS), isOngoing: false },
  });
}
