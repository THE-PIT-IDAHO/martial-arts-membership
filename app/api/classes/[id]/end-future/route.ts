import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientId } from "@/lib/tenant";
import { getDayOfWeekInTimezone, getGymTimezone, localMidnightUtc } from "@/lib/dates";
import { cleanupGhostBookings } from "@/lib/ghost-bookings";
import { endSeriesBeforeStart, findLaterSeries } from "@/lib/class-series";

type Params = {
  params: Promise<{ id: string }>;
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * POST /api/classes/:id/end-future  body: { fromDate: "YYYY-MM-DD" }
 *
 * "Delete all future classes" on a repeating class. The class stops the
 * day before fromDate, and any later series of the same class (left
 * over from an earlier "edit all future" schedule change) stop too, so
 * nothing keeps showing from fromDate on. Past attendance is kept;
 * bookings that no longer line up are swept by the ghost-booking cleanup.
 */
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  try {
    const clientId = await getClientId(req);
    const { fromDate } = (await req.json()) || {};
    if (!YMD.test(fromDate || "")) return NextResponse.json({ error: "Missing date" }, { status: 400 });

    const original = await prisma.classSession.findUnique({ where: { id } });
    if (!original || original.clientId !== clientId) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }
    if (!original.isRecurring) {
      return NextResponse.json({ error: "Only repeating classes have future classes" }, { status: 400 });
    }

    const tz = await getGymTimezone(clientId);
    // Noon local on the day before fromDate.
    const endAt = new Date(localMidnightUtc(fromDate, tz) - DAY_MS + 12 * 3600000);
    const dow = getDayOfWeekInTimezone(original.startsAt, tz);

    const later = await prisma.$transaction(async (tx) => {
      const rows = await findLaterSeries(tx, original, fromDate, tz, [dow], false);
      for (const r of rows) await endSeriesBeforeStart(tx, r);
      await tx.classSession.update({
        where: { id },
        data: { scheduleEndDate: endAt, isOngoing: false },
      });
      return rows;
    });

    for (const sid of [id, ...later.map((r) => r.id)]) {
      try {
        await cleanupGhostBookings({ classSessionId: sid });
      } catch (e) {
        console.error(`[classes/${id}/end-future] ghost-booking cleanup failed for ${sid}:`, e);
      }
    }

    return NextResponse.json({ ended: 1 + later.length });
  } catch (err) {
    console.error(`POST /api/classes/${id}/end-future error:`, err);
    return NextResponse.json({ error: "Failed to delete future classes" }, { status: 500 });
  }
}
