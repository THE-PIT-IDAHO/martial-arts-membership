import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientId } from "@/lib/tenant";
import { formatDateInTimezone, getDayOfWeekInTimezone, getGymTimezone, localMidnightUtc } from "@/lib/dates";
import { cleanupGhostBookings } from "@/lib/ghost-bookings";
import { endSeriesBeforeStart, findLaterSeries } from "@/lib/class-series";

type Params = {
  params: Promise<{ id: string }>;
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HM = /^\d{1,2}:\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const toInt = (v: unknown) => (v != null && v !== "" ? parseInt(String(v)) || null : null);

/**
 * POST /api/classes/:id/split-future
 *
 * "Edit all future classes" when the SCHEDULE changes (day, time, how
 * often). The original series stops the day before fromDate, so past
 * dates and their attendance stay exactly as they were; a new series
 * with the new schedule starts on fromDate. Bookings and attendance on
 * or after fromDate move to the new series (any that no longer line up
 * with the new schedule are then swept by the ghost-booking cleanup).
 *
 * Body: { fromDate (YYYY-MM-DD), day ("Monday"...), startTime, endTime
 *         (HH:MM), frequencyNumber, frequencyUnit ("Week" | "Day"),
 *         endDate (YYYY-MM-DD) | null, ...the class fields the edit form sends }
 */
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  try {
    const clientId = await getClientId(req);
    const body = await req.json();
    const { fromDate, day, startTime, endTime, endDate } = body || {};

    if (!YMD.test(fromDate || "")) return NextResponse.json({ error: "Missing start date" }, { status: 400 });
    if (!HM.test(startTime || "") || !HM.test(endTime || "")) {
      return NextResponse.json({ error: "Set a start and end time" }, { status: 400 });
    }
    if (endDate && (!YMD.test(endDate) || endDate < fromDate)) {
      return NextResponse.json({ error: "End date must be after the start date" }, { status: 400 });
    }
    const dow = DAYS.indexOf(day);
    if (dow < 0) return NextResponse.json({ error: "Pick a day" }, { status: 400 });
    const frequencyUnit = body.frequencyUnit === "Day" ? "Day" : "Week";
    const frequencyNumber = Math.max(1, parseInt(body.frequencyNumber) || 1);

    const original = await prisma.classSession.findUnique({ where: { id } });
    if (!original || original.clientId !== clientId) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }
    if (!original.isRecurring) {
      return NextResponse.json({ error: "Only repeating classes have future classes to change" }, { status: 400 });
    }

    const tz = await getGymTimezone(clientId);
    const noon = (ymd: string) => new Date(localMidnightUtc(ymd, tz) + 12 * 3600000);
    const ymdPlus = (ymd: string, days: number) => formatDateInTimezone(new Date(noon(ymd).getTime() + days * DAY_MS), tz);
    const dowOf = (ymd: string) => noon(ymd).getUTCDay(); // noon local is the same calendar day in UTC for US zones

    // First date on/after fromDate that falls on the chosen weekday
    // (weekly) -- daily series just start on fromDate.
    let first = fromDate;
    if (frequencyUnit === "Week") {
      for (let i = 0; i < 7 && dowOf(first) !== dow; i++) first = ymdPlus(first, 1);
    }
    const at = (ymd: string, hm: string) => {
      const [h, m] = hm.split(":").map(Number);
      return new Date(localMidnightUtc(ymd, tz) + h * 3600000 + m * 60000);
    };
    const dayBefore = ymdPlus(fromDate, -1);

    const has = (k: string) => body[k] !== undefined;
    const pick = <T,>(k: string, fallback: T, map?: (v: unknown) => T): T =>
      has(k) ? (map ? map(body[k]) : (body[k] as T)) : fallback;

    const {
      id: _id, excludedDates: origExcluded, startsAt: _s, endsAt: _e,
      scheduleStartDate: _ss, scheduleEndDate: _se, isOngoing: _o,
      frequencyNumber: _fn, frequencyUnit: _fu, createdAt: _c, updatedAt: _u, ...base
    } = original as typeof original & { createdAt?: Date; updatedAt?: Date };

    // Exclusions from fromDate on belong to the new series.
    let excluded: string[] = [];
    try { excluded = origExcluded ? JSON.parse(origExcluded) : []; } catch { excluded = []; }
    const futureExcluded = excluded.filter((d) => d >= fromDate);

    const origDow = getDayOfWeekInTimezone(original.startsAt, tz);

    const result = await prisma.$transaction(async (tx) => {
      // Series left over from an earlier change of this class that start
      // on/after fromDate -- the new schedule replaces them.
      const later = await findLaterSeries(tx, original, fromDate, tz, Array.from(new Set([origDow, dow])), true);

      const copy = await tx.classSession.create({
        data: {
          ...base,
          name: pick("name", original.name),
          classType: pick("classType", original.classType),
          classTypes: pick("classTypes", original.classTypes),
          styleIds: pick("styleIds", original.styleIds),
          styleNames: pick("styleNames", original.styleNames),
          styleId: pick("styleId", original.styleId),
          styleName: pick("styleName", original.styleName),
          minRankId: pick("minRankId", original.minRankId),
          minRankIds: pick("minRankIds", original.minRankIds),
          coachId: pick("coachId", original.coachId),
          coachName: pick("coachName", original.coachName),
          bookingEnabled: pick("bookingEnabled", original.bookingEnabled, (v) => !!v),
          kioskEnabled: pick("kioskEnabled", original.kioskEnabled, (v) => !!v),
          maxCapacity: pick("maxCapacity", original.maxCapacity, toInt),
          bookingCutoffMins: pick("bookingCutoffMins", original.bookingCutoffMins, toInt),
          bookingAdvanceDays: pick("bookingAdvanceDays", original.bookingAdvanceDays, toInt),
          cancellationCutoffMins: pick("cancellationCutoffMins", original.cancellationCutoffMins, toInt),
          minAge: pick("minAge", original.minAge, toInt),
          maxAge: pick("maxAge", original.maxAge, toInt),
          color: pick("color", original.color, (v) => (v as string) || original.color),
          coachAttendsAsStudent: pick("coachAttendsAsStudent", original.coachAttendsAsStudent, (v) => !!v),
          mobileConfirm: pick("mobileConfirm", original.mobileConfirm, (v) => !!v),
          locationId: pick("locationId", original.locationId, (v) => (v as string) || null),
          spaceId: pick("spaceId", original.spaceId, (v) => (v as string) || null),
          startsAt: at(first, startTime),
          endsAt: at(first, endTime),
          isRecurring: true,
          frequencyNumber,
          frequencyUnit,
          scheduleStartDate: noon(first),
          scheduleEndDate: endDate ? noon(endDate) : null,
          isOngoing: !endDate,
          excludedDates: futureExcluded.length > 0 ? JSON.stringify(futureExcluded) : null,
        },
      });

      // Move bookings + attendance from fromDate on.
      const fromMs = localMidnightUtc(fromDate, tz);
      const lo = new Date(fromMs - DAY_MS);
      const bookings = await tx.classBooking.findMany({
        where: { classSessionId: id, bookingDate: { gte: lo } },
        select: { id: true, bookingDate: true },
      });
      const bookingIds = bookings.filter((b) => formatDateInTimezone(b.bookingDate, tz) >= fromDate).map((b) => b.id);
      if (bookingIds.length > 0) {
        await tx.classBooking.updateMany({ where: { id: { in: bookingIds } }, data: { classSessionId: copy.id } });
      }
      const attendance = await tx.attendance.findMany({
        where: { classSessionId: id, attendanceDate: { gte: lo } },
        select: { id: true, attendanceDate: true },
      });
      const attendanceIds = attendance.filter((a) => formatDateInTimezone(a.attendanceDate, tz) >= fromDate).map((a) => a.id);
      if (attendanceIds.length > 0) {
        await tx.attendance.updateMany({ where: { id: { in: attendanceIds } }, data: { classSessionId: copy.id } });
      }

      // Fold the replaced series into the new one: bookings and
      // attendance move over (skipping any member/date the new series
      // already has), then those series stop before their first date.
      let laterMoved = 0;
      if (later.length > 0) {
        const laterIds = later.map((r) => r.id);
        const key = (m: string, d: Date) => `${m}|${d.toISOString()}`;
        const haveB = new Set((await tx.classBooking.findMany({ where: { classSessionId: copy.id }, select: { memberId: true, bookingDate: true } })).map((b) => key(b.memberId, b.bookingDate)));
        const moveB: string[] = [];
        for (const b of await tx.classBooking.findMany({ where: { classSessionId: { in: laterIds } }, select: { id: true, memberId: true, bookingDate: true } })) {
          const k = key(b.memberId, b.bookingDate);
          if (!haveB.has(k)) { haveB.add(k); moveB.push(b.id); }
        }
        if (moveB.length > 0) await tx.classBooking.updateMany({ where: { id: { in: moveB } }, data: { classSessionId: copy.id } });
        const haveA = new Set((await tx.attendance.findMany({ where: { classSessionId: copy.id }, select: { memberId: true, attendanceDate: true } })).map((a) => key(a.memberId, a.attendanceDate)));
        const moveA: string[] = [];
        for (const a of await tx.attendance.findMany({ where: { classSessionId: { in: laterIds } }, select: { id: true, memberId: true, attendanceDate: true } })) {
          const k = key(a.memberId, a.attendanceDate);
          if (!haveA.has(k)) { haveA.add(k); moveA.push(a.id); }
        }
        if (moveA.length > 0) await tx.attendance.updateMany({ where: { id: { in: moveA } }, data: { classSessionId: copy.id } });
        laterMoved = moveB.length + moveA.length;
        for (const r of later) await endSeriesBeforeStart(tx, r);
      }

      // Original stops the day before.
      await tx.classSession.update({
        where: { id },
        data: { scheduleEndDate: noon(dayBefore), isOngoing: false },
      });

      return { copyId: copy.id, movedBookings: bookingIds.length, movedAttendance: attendanceIds.length, replacedSeries: later.length, laterMoved };
    });

    try {
      await cleanupGhostBookings({ classSessionId: result.copyId });
    } catch (e) {
      console.error(`[classes/${id}/split-future] ghost-booking cleanup failed:`, e);
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error(`POST /api/classes/${id}/split-future error:`, err);
    return NextResponse.json({ error: "Failed to change future classes" }, { status: 500 });
  }
}
