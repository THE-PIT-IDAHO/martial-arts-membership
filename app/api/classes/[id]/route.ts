import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientId } from "@/lib/tenant";
import { cleanupGhostBookings } from "@/lib/ghost-bookings";

type Params = {
  params: Promise<{ id: string }>;
};

// GET /api/classes/:id
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;

  try {
    const clientId = await getClientId(req);
    const classSession = await prisma.classSession.findUnique({
      where: { id },
      include: {
        program: true,
        attendances: {
          include: {
            member: true,
          },
        },
      },
    });

    if (!classSession || classSession.clientId !== clientId) {
      return NextResponse.json(
        { error: "Class not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ class: classSession });
  } catch (err) {
    console.error(`GET /api/classes/${id} error:`, err);
    return NextResponse.json(
      { error: "Failed to load class" },
      { status: 500 }
    );
  }
}

// PATCH /api/classes/:id
export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;

  try {
    const clientId = await getClientId(req);

    // Verify the class belongs to this tenant
    const existing = await prisma.classSession.findUnique({
      where: { id },
      select: { clientId: true },
    });
    if (!existing || existing.clientId !== clientId) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));

    const {
      name,
      startsAt,
      endsAt,
      classType,
      classTypes,
      styleIds,
      styleNames,
      styleId,
      styleName,
      minRankId,
      minRankName,
      minRankIds,
      programId,
      color,
      excludedDates,
      coachId,
      coachName,
      coachAttendsAsStudent,
      maxCapacity,
      bookingEnabled,
      bookingCutoffMins,
      cancellationCutoffMins,
      bookingAdvanceDays,
      kioskEnabled,
      mobileConfirm,
      locationId,
      spaceId,
      minAge,
      maxAge,
    } = body || {};

    // If classType is being changed, get the old value first.
    // We also capture the old coachId so we can transfer existing coach
    // attendance rows (past and future) to the new coach when it changes.
    let oldClassType: string | null = null;
    let oldCoachId: string | null = null;
    if (classType !== undefined || coachId !== undefined) {
      const existingClass = await prisma.classSession.findUnique({
        where: { id },
        select: { classType: true, coachId: true },
      });
      oldClassType = existingClass?.classType || null;
      oldCoachId = existingClass?.coachId || null;
    }

    const updateData: any = {};

    if (name !== undefined) updateData.name = name;
    if (startsAt !== undefined) updateData.startsAt = new Date(startsAt);
    if (endsAt !== undefined) updateData.endsAt = new Date(endsAt);
    if (classType !== undefined) updateData.classType = classType;
    if (classTypes !== undefined) updateData.classTypes = classTypes;
    if (styleIds !== undefined) updateData.styleIds = styleIds;
    if (styleNames !== undefined) updateData.styleNames = styleNames;
    if (styleId !== undefined) updateData.styleId = styleId;
    if (styleName !== undefined) updateData.styleName = styleName;
    if (minRankId !== undefined) updateData.minRankId = minRankId;
    if (minRankName !== undefined) updateData.minRankName = minRankName;
    if (minRankIds !== undefined) updateData.minRankIds = minRankIds;
    if (programId !== undefined) updateData.programId = programId;
    if (color !== undefined) updateData.color = color;
    if (excludedDates !== undefined) updateData.excludedDates = excludedDates;

    // addExcludedDates / removeExcludedDates: merge into the CURRENT
    // stored list here on the server. The calendar used to GET the
    // class, append a date and send the whole list back -- but that GET
    // includes the full attendance history and fails on long-running
    // classes, and on failure the client sent a list with ONLY the new
    // date, wiping every earlier exclusion (deleting Dec 18 brought
    // Dec 25 back, and vice versa).
    const addEx: string[] = Array.isArray(body?.addExcludedDates) ? body.addExcludedDates.filter((d: unknown) => typeof d === "string") : [];
    const removeEx: string[] = Array.isArray(body?.removeExcludedDates) ? body.removeExcludedDates.filter((d: unknown) => typeof d === "string") : [];
    if (excludedDates === undefined && (addEx.length > 0 || removeEx.length > 0)) {
      const current = await prisma.classSession.findUnique({ where: { id }, select: { excludedDates: true } });
      let list: string[] = [];
      try { list = current?.excludedDates ? JSON.parse(current.excludedDates) : []; } catch { list = []; }
      if (!Array.isArray(list)) list = [];
      for (const d of addEx) if (!list.includes(d)) list.push(d);
      list = list.filter((d) => !removeEx.includes(d));
      updateData.excludedDates = JSON.stringify(list);
    }
    if (coachId !== undefined) updateData.coachId = coachId;
    if (coachName !== undefined) updateData.coachName = coachName;
    if (coachAttendsAsStudent !== undefined) updateData.coachAttendsAsStudent = !!coachAttendsAsStudent;
    if (maxCapacity !== undefined) updateData.maxCapacity = maxCapacity != null ? parseInt(maxCapacity) || null : null;
    if (bookingEnabled !== undefined) updateData.bookingEnabled = bookingEnabled;
    if (bookingCutoffMins !== undefined) updateData.bookingCutoffMins = bookingCutoffMins != null ? parseInt(bookingCutoffMins) || null : null;
    if (cancellationCutoffMins !== undefined) updateData.cancellationCutoffMins = cancellationCutoffMins != null ? parseInt(cancellationCutoffMins) || null : null;
    if (bookingAdvanceDays !== undefined) updateData.bookingAdvanceDays = bookingAdvanceDays != null ? parseInt(bookingAdvanceDays) || null : null;
    if (locationId !== undefined) updateData.locationId = locationId || null;
    if (spaceId !== undefined) updateData.spaceId = spaceId || null;
    if (kioskEnabled !== undefined) updateData.kioskEnabled = kioskEnabled;
    if (mobileConfirm !== undefined) updateData.mobileConfirm = mobileConfirm;
    // Schedule fields. Previously ignored here, so "delete all future"
    // (which sets scheduleEndDate) silently did nothing.
    if (body.isRecurring !== undefined) updateData.isRecurring = !!body.isRecurring;
    if (body.frequencyNumber !== undefined) updateData.frequencyNumber = parseInt(body.frequencyNumber) || 1;
    if (body.frequencyUnit !== undefined && ["Day", "Week"].includes(body.frequencyUnit)) updateData.frequencyUnit = body.frequencyUnit;
    if (body.scheduleStartDate !== undefined) updateData.scheduleStartDate = body.scheduleStartDate ? new Date(body.scheduleStartDate) : null;
    if (body.scheduleEndDate !== undefined) updateData.scheduleEndDate = body.scheduleEndDate ? new Date(body.scheduleEndDate) : null;
    if (body.isOngoing !== undefined) updateData.isOngoing = !!body.isOngoing;
    if (minAge !== undefined) updateData.minAge = minAge != null ? parseInt(minAge) || null : null;
    if (maxAge !== undefined) updateData.maxAge = maxAge != null ? parseInt(maxAge) || null : null;

    const classSession = await prisma.classSession.update({
      where: { id },
      data: updateData,
      include: {
        program: true,
      },
    });

    // If the coach changed, transfer auto-generated coach attendance rows
    // (past + future) to the new coach. The marker is source="COACH_AUTO",
    // a distinct value that ONLY the lazy-create + cron set. We used to
    // match on requirementOverride=true here, but that flag is also used
    // for manual check-ins where the student didn't meet rank requirements
    // — which meant swapping a coach could destroy real student attendance.
    // The new marker makes that impossible.
    const newCoachId: string | null = coachId !== undefined ? (coachId || null) : oldCoachId;
    if (coachId !== undefined && oldCoachId !== newCoachId) {
      if (oldCoachId && newCoachId) {
        const oldRows = await prisma.attendance.findMany({
          where: {
            classSessionId: id,
            memberId: oldCoachId,
            source: "COACH_AUTO",
          },
          select: { id: true, attendanceDate: true },
        });
        for (const row of oldRows) {
          try {
            await prisma.attendance.update({
              where: { id: row.id },
              data: { memberId: newCoachId },
            });
          } catch {
            // Unique-constraint hit (new coach already has a row on this date)
            // — drop the old one so we don't have duplicates.
            await prisma.attendance.delete({ where: { id: row.id } }).catch(() => {});
          }
        }
      } else if (oldCoachId && !newCoachId) {
        // Coach removed entirely — clear out the auto rows.
        await prisma.attendance.deleteMany({
          where: {
            classSessionId: id,
            memberId: oldCoachId,
            source: "COACH_AUTO",
          },
        });
      }
    }

    // If classType was changed, update all styles' beltConfig that
    // reference the old class type. Scoped to this tenant --
    // previously the migration ran over every gym's styles whose
    // beltConfig JSON happened to reference the same label.
    const newClassType = classType?.trim() || null;
    // Only treat it as a rename when no other class still uses the old
    // type. Moving one class onto another existing type (e.g. Kids ->
    // Adults) must not relabel the old type's belt requirements.
    let oldTypeStillUsed = false;
    if (oldClassType && newClassType && oldClassType !== newClassType) {
      oldTypeStillUsed = (await prisma.classSession.count({
        where: {
          clientId,
          id: { not: id },
          OR: [{ classType: oldClassType }, { classTypes: { contains: JSON.stringify(oldClassType) } }],
        },
      })) > 0;
    }
    if (oldClassType && newClassType && oldClassType !== newClassType && !oldTypeStillUsed) {
      const styles = await prisma.style.findMany({
        where: {
          clientId,
          beltConfig: {
            not: null,
          },
        },
        select: {
          id: true,
          beltConfig: true,
        },
      });

      for (const style of styles) {
        try {
          let config: any = null;
          if (typeof style.beltConfig === "string") {
            config = JSON.parse(style.beltConfig);
          } else if (style.beltConfig && typeof style.beltConfig === "object") {
            config = style.beltConfig;
          }

          if (!config || !config.ranks || !Array.isArray(config.ranks)) continue;

          let hasChanges = false;
          const updatedRanks = config.ranks.map((rank: any) => {
            if (!rank.classRequirements || !Array.isArray(rank.classRequirements)) {
              return rank;
            }
            const updatedReqs = rank.classRequirements.map((req: any) => {
              if (req.label === oldClassType) {
                hasChanges = true;
                return { ...req, label: newClassType };
              }
              return req;
            });
            return { ...rank, classRequirements: updatedReqs };
          });

          if (hasChanges) {
            const updatedConfig = { ...config, ranks: updatedRanks };
            await prisma.style.update({
              where: { id: style.id },
              data: {
                beltConfig: JSON.stringify(updatedConfig),
              },
            });
          }
        } catch (e) {
          console.error(`Error updating beltConfig for style ${style.id}:`, e);
        }
      }
    }

    // Sweep bookings that no longer fit the (possibly new) schedule.
    // Any change to startsAt, endsAt, or excludedDates can orphan
    // future ClassBooking rows — the portal would then show a class
    // that doesn't actually run on that date. Scoped to this class only.
    const scheduleTouched =
      startsAt !== undefined ||
      endsAt !== undefined ||
      excludedDates !== undefined ||
      updateData.excludedDates !== undefined ||
      updateData.frequencyNumber !== undefined ||
      updateData.frequencyUnit !== undefined ||
      updateData.scheduleStartDate !== undefined ||
      updateData.scheduleEndDate !== undefined ||
      updateData.isOngoing !== undefined;
    if (scheduleTouched) {
      try {
        await cleanupGhostBookings({ classSessionId: id });
      } catch (e) {
        console.error(`[classes/${id}] ghost-booking cleanup failed:`, e);
      }
    }

    return NextResponse.json({ class: classSession });
  } catch (err) {
    console.error(`PATCH /api/classes/${id} error:`, err);
    return NextResponse.json(
      { error: "Failed to update class" },
      { status: 500 }
    );
  }
}

// DELETE /api/classes/:id
export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;

  try {
    const clientId = await getClientId(req);

    // Verify the class belongs to this tenant
    const existing = await prisma.classSession.findUnique({
      where: { id },
      select: { clientId: true },
    });
    if (!existing || existing.clientId !== clientId) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }

    await prisma.classSession.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error(`DELETE /api/classes/${id} error:`, err);

    // If record doesn't exist, return 404
    if (err.code === 'P2025') {
      return NextResponse.json(
        { error: "Class not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete class" },
      { status: 500 }
    );
  }
}
