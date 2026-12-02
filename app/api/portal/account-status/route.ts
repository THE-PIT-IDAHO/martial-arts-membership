import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedMember } from "@/lib/portal-auth";
import { prisma } from "@/lib/prisma";
import { getActiveProcessor } from "@/lib/payment";
import { getStripeClient } from "@/lib/stripe";

// GET /api/portal/account-status
//
// Plain-English reasons a member's account isn't working, for the
// banner on the portal home page. Members whose membership lapsed (or
// whose card expired, or who owe money) used to just find classes and
// board channels missing with no explanation.
//
// Returns { issues: [{ level, title, message, action? }] }, most
// serious first. Empty array = everything's fine.

type Issue = {
  level: "error" | "warning" | "info";
  title: string;
  message: string;
  action?: { label: string; href: string };
};

const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtMoney = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedMember(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const member = await prisma.member.findUnique({
    where: { id: auth.memberId },
    select: {
      id: true,
      clientId: true,
      firstName: true,
      status: true,
      stylesNotes: true,
      primaryStyle: true,
      memberships: {
        select: {
          status: true,
          startDate: true,
          endDate: true,
          pauseEndDate: true,
          cancellationEffectiveDate: true,
          remainingClassCredits: true,
          creditsExpireAt: true,
          membershipPlan: { select: { name: true, autoRenew: true, billingCycle: true } },
        },
        orderBy: { startDate: "desc" },
      },
    },
  });
  if (!member) return NextResponse.json({ issues: [] });

  const now = new Date();
  const issues: Issue[] = [];
  const membershipsLink = { label: "View Membership", href: "/portal/memberships" };

  // ---- Unpaid invoices (mine + anyone I pay for) ----
  const paysFor = await prisma.memberRelationship.findMany({
    where: { fromMemberId: member.id, relationship: "PAYS_FOR" },
    select: { toMemberId: true },
  });
  const billedIds = [member.id, ...paysFor.map((r) => r.toMemberId)];
  const unpaid = await prisma.invoice.findMany({
    where: {
      memberId: { in: billedIds },
      OR: [
        { status: { in: ["PAST_DUE", "FAILED"] } },
        { status: "PENDING", dueDate: { lt: now } },
      ],
    },
    select: { amountCents: true, dueDate: true },
    orderBy: { dueDate: "asc" },
  });

  // ---- Membership state ----
  const isLive = (m: (typeof member.memberships)[number]) =>
    m.status === "ACTIVE" && (!m.endDate || m.endDate > now);
  const active = member.memberships.find(isLive) || null;

  if (active) {
    if (typeof active.remainingClassCredits === "number" && active.remainingClassCredits <= 0) {
      issues.push({
        level: "error",
        title: "You're out of classes",
        message: `Your ${active.membershipPlan.name} has no classes left. Contact the gym to add more.`,
        action: membershipsLink,
      });
    } else if (active.creditsExpireAt && active.creditsExpireAt <= now) {
      issues.push({
        level: "error",
        title: "Your class pack expired",
        message: `Your ${active.membershipPlan.name} expired on ${fmtDate(active.creditsExpireAt)}. Contact the gym to renew.`,
        action: membershipsLink,
      });
    }
    if (active.cancellationEffectiveDate && active.cancellationEffectiveDate > now) {
      issues.push({
        level: "info",
        title: "Your membership is ending",
        message: `Your ${active.membershipPlan.name} is set to end on ${fmtDate(active.cancellationEffectiveDate)}.`,
        action: membershipsLink,
      });
    }
  } else {
    const paused = member.memberships.find((m) => m.status === "PAUSED");
    const latest = member.memberships[0];
    if (paused) {
      const missedPayments = unpaid.length > 0 && !paused.pauseEndDate;
      issues.push({
        level: missedPayments ? "error" : "warning",
        title: missedPayments ? "Membership paused: payment past due" : "Your membership is paused",
        message: missedPayments
          ? `Your ${paused.membershipPlan.name} was paused because a payment didn't go through. Pay the past-due balance (and update your card if needed) to get back on the schedule.`
          : paused.pauseEndDate
          ? `Your ${paused.membershipPlan.name} is paused until ${fmtDate(paused.pauseEndDate)}. You won't be able to book classes until it resumes.`
          : `Your ${paused.membershipPlan.name} is paused. You won't be able to book classes until it resumes. Contact the gym to restart it.`,
        action: membershipsLink,
      });
    } else if (latest) {
      const plan = latest.membershipPlan.name;
      let message: string;
      if (latest.status === "SUSPENDED") {
        message = `Your ${plan} was suspended because of missed payments. Pay the past-due balance to get back on the schedule.`;
      } else if (latest.status === "CANCELED" || latest.status === "CANCELLED") {
        const ended = latest.cancellationEffectiveDate || latest.endDate;
        message = `Your ${plan} was canceled${ended ? ` on ${fmtDate(ended)}` : ""}. Contact the gym to sign up again.`;
      } else {
        // EXPIRED, or ACTIVE with an end date that has passed.
        message = `Your ${plan} ${latest.endDate ? `ended on ${fmtDate(latest.endDate)}` : "has expired"}. Contact the gym to renew.`;
      }
      issues.push({
        level: "error",
        title: "Your membership is inactive",
        message: `${message} Until then, classes and some portal features won't be available.`,
        action: membershipsLink,
      });
    } else {
      // Never had a membership. Parents who only manage their kids'
      // accounts are normal -- don't nag them.
      const hasFamily = await prisma.memberRelationship.count({
        where: { fromMemberId: member.id },
      });
      const hasTrial = await prisma.trialPass
        .count({ where: { memberId: member.id, status: "ACTIVE" } })
        .catch(() => 0);
      if (!hasFamily && !hasTrial) {
        issues.push({
          level: "warning",
          title: "No membership yet",
          message: "You don't have a membership on file, so you can't book classes yet. Contact the gym to get started.",
        });
      }
    }
  }

  // ---- No style enrollment (booking is style-gated) ----
  if (active) {
    let styles: string[] = [];
    try {
      const arr = member.stylesNotes ? JSON.parse(member.stylesNotes) : null;
      if (Array.isArray(arr)) styles = arr.filter((s) => s?.name && s.active !== false).map((s) => s.name);
    } catch { /* ignore */ }
    if (styles.length === 0 && member.primaryStyle && !member.stylesNotes) styles = [member.primaryStyle];
    if (styles.length === 0) {
      issues.push({
        level: "warning",
        title: "Not enrolled in a program",
        message: "Your account isn't set up for a class program yet, so you can't book classes. Contact the gym and they'll get you added.",
      });
    }
  }

  if (unpaid.length > 0) {
    const total = unpaid.reduce((s, i) => s + i.amountCents, 0);
    issues.push({
      level: "error",
      title: "Payment past due",
      message: `You have ${unpaid.length} unpaid ${unpaid.length === 1 ? "payment" : "payments"} totaling ${fmtMoney(total)} (oldest due ${fmtDate(unpaid[0].dueDate)}).${active ? " Your membership may be paused if it isn't paid." : ""}`,
      action: { label: "Pay Now", href: "/portal/memberships" },
    });
  }

  // ---- Card on file (Stripe) ----
  // Only matters when something will be auto-charged.
  const autoCharges =
    (active && active.membershipPlan.autoRenew && active.membershipPlan.billingCycle !== "ONE_TIME") ||
    unpaid.length > 0;
  if (autoCharges) {
    try {
      const processor = await getActiveProcessor(member.clientId);
      if (processor === "stripe") {
        // Cards live on the payer (a parent paying for a kid), if any.
        const payerRow = await prisma.memberRelationship.findFirst({
          where: { relationship: "PAYS_FOR", toMemberId: member.id },
          select: { fromMemberId: true },
        });
        const payerId = payerRow?.fromMemberId || member.id;
        const payer = await prisma.member.findUnique({
          where: { id: payerId },
          select: { firstName: true, lastName: true, stripeCustomerId: true, defaultPaymentMethodId: true },
        });
        const paidByOther = payerId !== member.id;
        const whose = paidByOther && payer ? `${payer.firstName} ${payer.lastName}'s` : "Your";
        const cardAction = paidByOther && payerId !== auth.sessionMemberId
          ? undefined
          : { label: "Update Card", href: "/portal/memberships" };

        let cards: { id: string; last4: string; expMonth: number; expYear: number }[] = [];
        if (payer?.stripeCustomerId) {
          const stripe = await getStripeClient(member.clientId);
          if (stripe) {
            const list = await stripe.paymentMethods.list({ customer: payer.stripeCustomerId, type: "card" });
            cards = list.data.map((pm) => ({
              id: pm.id,
              last4: pm.card?.last4 || "****",
              expMonth: pm.card?.exp_month || 0,
              expYear: pm.card?.exp_year || 0,
            }));
          }
        }

        if (cards.length === 0) {
          issues.push({
            level: "warning",
            title: "No card on file",
            message: `${whose === "Your" ? "You don't" : `${whose.replace(/'s$/, "")} doesn't`} have a card saved for automatic payments. Add one so your membership doesn't lapse.`,
            action: cardAction ? { label: "Add Card", href: cardAction.href } : undefined,
          });
        } else {
          const card = cards.find((c) => c.id === payer?.defaultPaymentMethodId) || cards[0];
          const nowY = now.getUTCFullYear();
          const nowM = now.getUTCMonth() + 1;
          const expired = card.expYear < nowY || (card.expYear === nowY && card.expMonth < nowM);
          const expiringSoon = !expired && card.expYear === nowY && card.expMonth === nowM;
          const exp = `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}`;
          if (expired) {
            issues.push({
              level: "error",
              title: "Card expired",
              message: `${whose} card ending in ${card.last4} expired ${exp}, so payments can't go through. Update it to keep your membership active.`,
              action: cardAction,
            });
          } else if (expiringSoon) {
            issues.push({
              level: "warning",
              title: "Card expiring soon",
              message: `${whose} card ending in ${card.last4} expires at the end of this month (${exp}). Update it to avoid a missed payment.`,
              action: cardAction,
            });
          }
        }
      }
    } catch (err) {
      console.error("[portal/account-status] card check failed:", err);
    }
  }

  // ---- Member flagged inactive with nothing else explaining it ----
  if (member.status === "INACTIVE" && !issues.some((i) => i.level === "error")) {
    issues.push({
      level: "error",
      title: "Your account is inactive",
      message: "Your account is currently marked inactive. Contact the gym to get it reactivated.",
    });
  }

  const rank = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => rank[a.level] - rank[b.level]);
  return NextResponse.json({ issues });
}
