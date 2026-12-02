"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const quickLinks = [
  { label: "My Styles", href: "/portal/styles", featureKey: "styles" },
  { label: "My Bookings", href: "/portal/bookings", featureKey: "bookings" },
  { label: "Attendance", href: "/portal/attendance", featureKey: "attendance" },
  { label: "Memberships", href: "/portal/memberships", featureKey: "memberships" },
  { label: "Dojo Board", href: "/portal/board", featureKey: "board" },
  { label: "Appointments", href: "/portal/appointments", featureKey: "appointments" },
  { label: "Documents", href: "/portal/documents", featureKey: "documents" },
  { label: "Belt Testing", href: "/portal/testing", featureKey: "testing" },
];

interface MemberInfo {
  id: string;
  firstName: string;
  lastName: string;
  photoUrl?: string;
  rank?: string;
  primaryStyle?: string;
  accountCreditCents?: number;
  memberships: {
    id: string;
    status: string;
    remainingClassCredits?: number | null;
    creditsExpireAt?: string | null;
    membershipPlan: { name: string; billingCycle: string };
  }[];
}

interface BookingInfo {
  id: string;
  bookingDate: string;
  status: string;
  classSession: { name: string; startsAt: string; endsAt: string };
}

interface TrialInfo {
  id: string;
  classesUsed: number;
  maxClasses: number;
  expiresAt: string;
  status: string;
}

interface AccountIssue {
  level: "error" | "warning" | "info";
  title: string;
  message: string;
  action?: { label: string; href: string };
}

interface ChildInfo {
  id: string;
  firstName: string;
  lastName: string;
  photoUrl?: string;
  rank?: string;
  primaryStyle?: string;
  status: string;
  relationship: string;
  activePlan: string | null;
  activeTrial: { classesUsed: number; maxClasses: number; expiresAt: string } | null;
}

export default function PortalDashboard() {
  const router = useRouter();
  const [member, setMember] = useState<MemberInfo | null>(null);
  const [bookings, setBookings] = useState<BookingInfo[]>([]);
  const [trial, setTrial] = useState<TrialInfo | null>(null);
  const [children, setChildren] = useState<ChildInfo[]>([]);
  const [features, setFeatures] = useState<Record<string, boolean> | null>(null);
  const [loading, setLoading] = useState(true);
  // Unread notification count (direct messages today; board posts in
  // phase 2). Powers the red "N New Messages" pill next to the
  // greeting -- fetched separately from the main page data so it can
  // refresh on nav without re-pulling everything else.
  const [unread, setUnread] = useState(0);
  // Why the account isn't working (inactive membership, past-due
  // payment, expired card...). Loaded separately -- it hits Stripe for
  // card expiry, so it shouldn't hold up the rest of the page.
  const [issues, setIssues] = useState<AccountIssue[]>([]);

  useEffect(() => {
    Promise.all([
      fetch("/api/portal/auth/me").then((r) => r.json()),
      fetch("/api/portal/bookings").then((r) => r.json()).catch(() => []),
      fetch("/api/portal/trial").then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch("/api/portal/family").then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch("/api/portal/features").then((r) => r.json()).catch(() => ({})),
    ]).then(([me, bk, tr, fam, feat]) => {
      setMember(me);
      // Sort chronologically: bookingDate asc (soonest day first),
      // then start-time-of-day asc (earliest class of the day first).
      // API sorts by bookingDate only, so same-day bookings tie there
      // and end up in insert order without this second-pass sort. We
      // pull start-of-day from classSession.startsAt's hour+minute
      // rather than the full timestamp because the template's DATE
      // portion is the schedule-creation date (often years old) and
      // would scramble same-day ordering.
      const sortedBookings = Array.isArray(bk)
        ? [...bk]
            .filter((b: BookingInfo) => b.status === "CONFIRMED")
            .sort((a, b) => {
              const dayDiff = new Date(a.bookingDate).getTime() - new Date(b.bookingDate).getTime();
              if (dayDiff !== 0) return dayDiff;
              const aStart = new Date(a.classSession.startsAt);
              const bStart = new Date(b.classSession.startsAt);
              return (aStart.getHours() * 60 + aStart.getMinutes()) - (bStart.getHours() * 60 + bStart.getMinutes());
            })
            .slice(0, 3)
        : [];
      setBookings(sortedBookings);
      if (tr?.trial) setTrial(tr.trial);
      if (fam?.children) setChildren(fam.children);
      if (feat?.features) setFeatures(feat.features);
      setLoading(false);
    });
    fetch("/api/portal/account-status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.issues)) setIssues(data.issues);
      })
      .catch(() => {});
    fetch("/api/portal/notifications/unread")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.total === "number") setUnread(data.total);
      })
      .catch(() => {});
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!member) return null;

  const activePlan = member.memberships?.[0];

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      {/* Welcome Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-bold text-gray-900">
            Hi, {member.firstName}!
          </h1>
          {unread > 0 && (
            <Link
              href="/portal/messages"
              className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-sm font-semibold text-white shadow-sm hover:bg-red-700 active:scale-95 transition-all"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path fillRule="evenodd" d="M4.848 2.771A49.144 49.144 0 0112 2.25c2.43 0 4.817.178 7.152.52 1.978.292 3.348 2.024 3.348 3.97v6.02c0 1.946-1.37 3.678-3.348 3.97a48.901 48.901 0 01-3.476.383.39.39 0 00-.297.17l-2.755 4.133a.75.75 0 01-1.248 0l-2.755-4.133a.39.39 0 00-.297-.17 48.9 48.9 0 01-3.476-.384c-1.978-.29-3.348-2.024-3.348-3.97V6.741c0-1.946 1.37-3.68 3.348-3.97z" clipRule="evenodd" />
              </svg>
              {unread} New {unread === 1 ? "Message" : "Messages"}
            </Link>
          )}
        </div>
        <p className="text-gray-500 mt-0.5">Welcome back to your portal.</p>
      </div>

      {/* Account status: tells the member WHY classes/features are
          missing instead of leaving them guessing. */}
      {issues.length > 0 && (
        <div className="mb-6 space-y-3">
          {issues.map((issue, i) => {
            const styles =
              issue.level === "error"
                ? { box: "bg-red-50 border-red-200", title: "text-red-800", text: "text-red-700", btn: "bg-red-600 hover:bg-red-700" }
                : issue.level === "warning"
                  ? { box: "bg-amber-50 border-amber-200", title: "text-amber-800", text: "text-amber-700", btn: "bg-amber-600 hover:bg-amber-700" }
                  : { box: "bg-blue-50 border-blue-200", title: "text-blue-800", text: "text-blue-700", btn: "bg-blue-600 hover:bg-blue-700" };
            return (
              <div key={i} className={`rounded-2xl border p-4 ${styles.box}`}>
                <div className="flex items-start gap-2">
                  <svg className={`w-5 h-5 flex-shrink-0 mt-0.5 ${styles.title}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                  </svg>
                  <div className="flex-1 min-w-0">
                    <p className={`font-semibold text-sm ${styles.title}`}>{issue.title}</p>
                    <p className={`text-sm mt-0.5 ${styles.text}`}>{issue.message}</p>
                    {issue.action && (
                      <Link
                        href={issue.action.href}
                        className={`inline-block mt-2 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${styles.btn}`}
                      >
                        {issue.action.label}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-sm">
          <p className="text-xs text-gray-500 uppercase tracking-wide">Membership</p>
          <p className="text-base font-semibold text-gray-900 mt-1">
            {activePlan ? activePlan.membershipPlan.name : "No Plan"}
          </p>
          <span className={`inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full ${
            activePlan ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"
          }`}>
            {activePlan ? "Active" : "Inactive"}
          </span>
          {/* Class-pack members see credits left instead of a plain
              Active pill -- the balance IS the important number for
              them. Falls back to the pill above for time-based plans. */}
          {activePlan && typeof activePlan.remainingClassCredits === "number" && (
            <p className="mt-1 text-xs text-gray-600">
              <span className="font-semibold text-gray-900">{activePlan.remainingClassCredits}</span>{" "}
              {activePlan.remainingClassCredits === 1 ? "class" : "classes"} left
              {activePlan.creditsExpireAt && (
                <span className="text-gray-400"> · expires {new Date(activePlan.creditsExpireAt).toLocaleDateString()}</span>
              )}
            </p>
          )}
        </div>

        <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-sm">
          <p className="text-xs text-gray-500 uppercase tracking-wide">Upcoming</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{bookings.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">booked classes</p>
        </div>

        <div className={`bg-white rounded-2xl p-4 border shadow-sm col-span-2 ${
          (member.accountCreditCents ?? 0) < 0 ? "border-red-200" : "border-gray-200"
        }`}>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Account Balance</p>
          <p className={`text-2xl font-bold mt-1 ${
            (member.accountCreditCents ?? 0) < 0
              ? "text-red-600"
              : (member.accountCreditCents ?? 0) > 0
                ? "text-green-600"
                : "text-gray-900"
          }`}>
            {(member.accountCreditCents ?? 0) < 0
              ? `Due $${(Math.abs(member.accountCreditCents!) / 100).toFixed(2)}`
              : (member.accountCreditCents ?? 0) > 0
                ? `Balance $${(member.accountCreditCents! / 100).toFixed(2)}`
                : "$0.00"}
          </p>
        </div>
      </div>

      {/* Trial Pass Card */}
      {trial && trial.status === "ACTIVE" && (
        <div className="mb-6 bg-purple-50 rounded-2xl border border-purple-200 p-4">
          <p className="text-xs text-purple-600 uppercase tracking-wide font-semibold">Trial Pass</p>
          <div className="flex items-center justify-between mt-2">
            <div>
              <p className="text-2xl font-bold text-purple-900">
                {trial.classesUsed}/{trial.maxClasses}
              </p>
              <p className="text-xs text-purple-600">classes used</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold text-purple-900">
                {Math.max(0, Math.ceil((new Date(trial.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))} days left
              </p>
              <p className="text-xs text-purple-500">
                Expires {new Date(trial.expiresAt).toLocaleDateString()}
              </p>
            </div>
          </div>
          <button
            onClick={() => router.push("/portal/classes")}
            className="mt-3 w-full py-2 bg-purple-600 text-white text-sm rounded-lg font-medium hover:bg-purple-700"
          >
            Browse Classes
          </button>
        </div>
      )}

      {/* Upcoming Bookings */}
      {bookings.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-gray-900">Upcoming Classes</h2>
            <Link href="/portal/bookings" className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark">
              View All
            </Link>
          </div>
          <div className="space-y-2">
            {bookings.map((b) => {
              // classSession.startsAt is the TEMPLATE's original
              // datetime -- fine for pulling the time-of-day, but
              // its DATE is when the schedule was first created
              // (May 2026 for these long-standing recurring classes).
              // The actual class occurrence lives on bookingDate.
              // Bug before this fix: portal home showed the template
              // date, so "next Kore BJJ" read "May 28" instead of
              // "Aug 28." Matches how /portal/bookings already
              // renders its rows.
              const bookDate = new Date(b.bookingDate);
              const start = new Date(b.classSession.startsAt);
              return (
                <div key={b.id} className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
                  <p className="font-semibold text-gray-900">{b.classSession.name}</p>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {bookDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                    {" at "}
                    {start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* My Children */}
      {children.length > 0 && (
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-3">My Children</h2>
          <div className="space-y-2">
            {children.map((child) => (
              <Link
                key={child.id}
                href={`/portal/family/${child.id}`}
                className="flex items-center gap-3 bg-white rounded-xl p-4 border border-gray-200 shadow-sm active:scale-[0.98] transition-all"
              >
                <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-sm font-bold text-blue-600 flex-shrink-0">
                  {child.firstName[0]}{child.lastName[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 text-sm">{child.firstName} {child.lastName}</p>
                  <p className="text-xs text-gray-500 truncate">
                    {child.activePlan || (child.activeTrial ? `Trial (${child.activeTrial.classesUsed}/${child.activeTrial.maxClasses} classes)` : child.rank || "No plan")}
                  </p>
                </div>
                <svg className="w-5 h-5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Quick Links */}
      <div className="mb-6">
        <div className="grid grid-cols-2 gap-2">
          {quickLinks
            .filter((item) => !features || features[item.featureKey] !== false)
            .map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="bg-primary text-white text-center py-3 rounded-xl font-semibold text-sm hover:bg-primaryDark active:scale-[0.98] transition-all"
              >
                {item.label}
              </Link>
            ))}
        </div>
      </div>

      {/* Sign Out */}
      <button
        onClick={async () => {
          await fetch("/api/portal/auth/logout", { method: "POST" });
          // "/login" not "/portal/login" -- middleware rewrites the
          // bare gym subdomain root path to the portal file, so URL
          // bar stays clean.
          router.replace("/login");
        }}
        className="w-full bg-white text-gray-700 border border-gray-300 py-3 rounded-2xl font-semibold active:scale-[0.98] transition-all"
      >
        Sign Out
      </button>
    </div>
  );
}
