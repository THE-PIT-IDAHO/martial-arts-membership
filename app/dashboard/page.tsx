"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { AppLayout } from "@/components/app-layout";
import dynamic from "next/dynamic";
import { checkMemberRequirements, type ReqMember, type ReqStyle } from "@/lib/class-requirements";
import { getMemberStatusBadgeClasses } from "@/lib/member-status-colors";

const DashboardCharts = dynamic(() => import("@/components/dashboard-charts"), { ssr: false });

type Attendee = {
  id: string;
  memberId: string;
  firstName: string;
  lastName: string;
  confirmed: boolean;
  checkedInAt: string;
  source: string;
};

type ClassToday = {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  styleName: string | null;
  styleIds?: string | null;
  styleId?: string | null;
  minRankId?: string | null;
  minRankName?: string | null;
  minRankIds?: string | null;
  minAge?: number | null;
  maxAge?: number | null;
  classType: string | null;
  color: string | null;
  coachName: string | null;
  attendanceCount: number;
  attendees: Attendee[];
};

type DashboardData = {
  members: {
    total: number;
    active: number;
    prospects: number;
    recent: Array<{
      id: string;
      firstName: string;
      lastName: string;
      status: string;
      createdAt: string;
    }>;
  };
  classesToday: ClassToday[];
  attendance: {
    todayCount: number;
    recentCheckins: Array<{
      id: string;
      checkedInAt: string;
      confirmed: boolean;
      source: string | null;
      member: { id: string; firstName: string; lastName: string };
      classSession: { name: string } | null;
    }>;
  };
  tasks: {
    open: Array<{
      id: string;
      title: string;
      priority: string;
      dueDate: string | null;
      recurrence: string | null;
      assignedRole: string | null;
    }>;
    overdueCount: number;
  };
  revenue: {
    todayPosCents: number;
    todayTransactionCount: number;
    monthPosCents: number;
    monthTransactionCount: number;
    monthlyRecurringRevenue: number;
    activeMembershipCount: number;
  };
  appointments: Array<{
    id: string;
    startTime: string;
    endTime: string;
    memberName: string | null;
    coachName: string | null;
    status: string;
    appointment: { title: string; color: string | null };
  }>;
  billing: {
    pastDueCount: number;
    upcomingBillings: Array<{
      id: string;
      nextPaymentDate: string;
      customPriceCents: number | null;
      // What the member will ACTUALLY be charged next cycle after their
      // MEMBERSHIP + ALL scope discounts. Server-computed and always
      // > 0 (rows that would resolve to $0 are dropped by the API).
      displayPriceCents: number;
      member: { id: string; firstName: string; lastName: string };
      membershipPlan: { name: string; priceCents: number | null; billingCycle: string };
    }>;
    pastDueInvoices: Array<{
      id: string;
      amountCents: number;
      dueDate: string;
      status: string;
      retryCount: number;
      lastChargeError: string | null;
      lastChargeErrorAt: string | null;
      member: { id: string; firstName: string; lastName: string };
      membership: { membershipPlan: { name: string } };
      // If this member has a PAYS_FOR relationship, the payer is
      // named here. Row is clickable through to the payer's
      // profile so the admin follows up with whoever's card
      // will actually be charged next.
      payer: { id: string; firstName: string; lastName: string } | null;
    }>;
  };
  expiringMemberships: Array<{
    id: string;
    endDate: string;
    member: { id: string; firstName: string; lastName: string };
    membershipPlan: { name: string };
  }>;
  expiringSoonMemberships: Array<{
    id: string;
    endDate: string;
    member: { id: string; firstName: string; lastName: string };
    membershipPlan: { name: string };
  }>;
  newMessages?: Array<{
    id: string;
    conversationId: string;
    senderName: string;
    snippet: string;
    createdAt: string;
  }>;
  lowStockItems: Array<{
    id: string;
    name: string;
    // Present when this row is for a specific variant of a multi-variant
    // item (e.g. "Small / Blue"). Null for items without variants.
    variantLabel: string | null;
    stock: number;
    threshold: number;
  }>;
  eligibleForPromotion: Array<{
    memberId: string;
    memberName: string;
    styleName: string;
    currentRank: string;
    nextRank: string;
    requirementsMet: Array<{ label: string; count: number; required: number }>;
  }>;
  activeTrials: Array<{
    id: string;
    memberId: string;
    memberName: string;
    classesUsed: number;
    maxClasses: number;
    expiresAt: string;
    daysRemaining: number;
  }>;
};

type SearchMember = {
  id: string;
  firstName: string;
  lastName: string;
};

// Full member record we cache for requirement checks during a modal session.
// `stylesNotes` is the JSON-encoded per-style rank list from the Member row.
type CachedMember = {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: string | null;
  primaryStyle?: string | null;
  stylesNotes?: string | null;
  rank?: string | null;
};

type DashboardSection = {
  id: string;
  label: string;
  visible: boolean;
};

const DEFAULT_SECTIONS: DashboardSection[] = [
  { id: "stats", label: "Stat Cards", visible: true },
  { id: "schedule", label: "Today's Schedule & Attendance", visible: true },
  { id: "revenue", label: "Revenue Summary", visible: true },
  { id: "tasks", label: "Tasks", visible: true },
  { id: "checkins", label: "Recent Check-ins", visible: true },
  { id: "pastdue", label: "Past Due Members", visible: true },
  { id: "billing", label: "Upcoming Billings", visible: true },
  { id: "promotions", label: "Promotion Eligible", visible: true },
  { id: "trials", label: "Trial Members", visible: true },
  { id: "expiring", label: "Expired Memberships", visible: true },
  { id: "expiringsoon", label: "Expiring Soon (Next 30 Days)", visible: true },
  { id: "messages", label: "New Messages", visible: true },
  { id: "lowstock", label: "Low Stock Items", visible: true },
  { id: "newmembers", label: "New Members This Week", visible: true },
  { id: "charts", label: "Analytics Charts", visible: true },
];

function loadSections(): DashboardSection[] {
  try {
    const saved = localStorage.getItem("dashboard.sections");
    if (saved) {
      const parsed: DashboardSection[] = JSON.parse(saved);
      // Merge with defaults to pick up new sections
      const ids = new Set(parsed.map(s => s.id));
      const merged = [...parsed];
      for (const def of DEFAULT_SECTIONS) {
        if (!ids.has(def.id)) merged.push(def);
      }
      return merged;
    }
  } catch { /* ignore */ }
  return DEFAULT_SECTIONS.map(s => ({ ...s }));
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const [sections, setSections] = useState<DashboardSection[]>(loadSections);
  const [showSectionConfig, setShowSectionConfig] = useState(false);

  // Class attendance modal state
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [searchResults, setSearchResults] = useState<SearchMember[]>([]);
  const [searching, setSearching] = useState(false);
  const [checkedMembers, setCheckedMembers] = useState<Set<string>>(new Set());
  const [styleMembers, setStyleMembers] = useState<{ styleName: string; styleId: string; members: { id: string; firstName: string; lastName: string; photoUrl?: string | null; rank?: string }[] }[]>([]);
  const [showStyleMembersModal, setShowStyleMembersModal] = useState(false);
  const [styleModalFilter, setStyleModalFilter] = useState<string | null>(null);

  // Cached on openClassModal so addMemberToClass can run the same
  // requirement check the calendar runs without re-fetching per click.
  const [allMembersCache, setAllMembersCache] = useState<CachedMember[]>([]);
  const [stylesCache, setStylesCache] = useState<ReqStyle[]>([]);

  // Requirement-not-met popup state — mirrors the calendar's popup so the
  // dashboard's check-in flow can't silently add a non-qualifying member.
  const [showRequirementError, setShowRequirementError] = useState(false);
  const [requirementErrorMessage, setRequirementErrorMessage] = useState("");
  const [pendingAdd, setPendingAdd] = useState<{ classId: string; memberId: string } | null>(null);

  const isSectionVisible = (id: string) => sections.find(s => s.id === id)?.visible !== false;

  // Section display order comes from the sections state array — reordering
  // it in the Customize modal changes the CSS `order` value on each
  // section's grid item, and the browser reflows without unmounting
  // anything. Missing ids get a fallback higher than any real index so
  // new/unknown sections don't jump to the top.
  const sectionOrder: Record<string, number> = Object.fromEntries(
    sections.map((s, i) => [s.id, i]),
  );
  const orderOf = (id: string) => sectionOrder[id] ?? 999;

  function saveSections(updated: DashboardSection[]) {
    setSections(updated);
    localStorage.setItem("dashboard.sections", JSON.stringify(updated));
  }

  function toggleSection(id: string) {
    saveSections(sections.map(s => s.id === id ? { ...s, visible: !s.visible } : s));
  }

  function moveSection(index: number, direction: "up" | "down") {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= sections.length) return;
    const updated = [...sections];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    saveSections(updated);
  }

  function resetSections() {
    saveSections(DEFAULT_SECTIONS.map(s => ({ ...s })));
  }

  const loadDashboard = useCallback(() => {
    fetch("/api/dashboard")
      .then((res) => res.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // Auto-run billing + lifecycle emails on first dashboard load of the day (fire and forget)
    Promise.all([
      fetch("/api/billing/auto-run", { method: "POST" }).catch(() => {}),
      fetch("/api/lifecycle/auto-run", { method: "POST" }).catch(() => {}),
    ]).then(() => loadDashboard()).catch(() => loadDashboard());
  }, [loadDashboard]);

  const today = new Date();
  const dateStr = today.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  function formatTime(dateStr: string) {
    const d = new Date(dateStr);
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  function formatShortDate(dateStr: string) {
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function formatCents(cents: number) {
    return `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function isOverdue(dueDate: string | null) {
    if (!dueDate) return false;
    const d = new Date(dueDate);
    d.setHours(23, 59, 59, 999);
    return d < new Date();
  }

  function todayDateStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  const priorityBadge = (p: string) => {
    switch (p) {
      case "HIGH": return "bg-red-100 text-red-700";
      case "MEDIUM": return "bg-yellow-100 text-yellow-700";
      default: return "bg-gray-100 text-gray-600";
    }
  };

  // Route through the shared member-status palette so the New This
  // Week pills match the members list (previously PROSPECT was blue
  // here and yellow there). TRIAL isn't in the canonical set -- keep
  // its purple as a local override.
  const statusBadge = (s: string) => {
    if (s === "TRIAL") return "bg-purple-100 text-purple-700";
    return getMemberStatusBadgeClasses(s);
  };

  // --- Interactive class functions ---

  async function searchMembers(query: string) {
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/members?search=${encodeURIComponent(query)}&limit=8`);
      if (res.ok) {
        const json = await res.json();
        const members = json.members || json;
        setSearchResults(
          (Array.isArray(members) ? members : []).map((m: SearchMember) => ({
            id: m.id,
            firstName: m.firstName,
            lastName: m.lastName,
          }))
        );
      }
    } catch { /* ignore */ }
    setSearching(false);
  }

  function buildReqMember(memberId: string): ReqMember | null {
    const m = allMembersCache.find((x) => x.id === memberId);
    if (!m) return null;
    let styles: ReqMember["styles"] = [];
    if (m.stylesNotes) {
      try {
        const parsed = JSON.parse(m.stylesNotes);
        if (Array.isArray(parsed)) {
          styles = parsed
            .filter((s: { active?: boolean }) => s.active !== false)
            .map((s: { name?: string; rank?: string; startDate?: string; styleId?: string }) => {
              const matched = stylesCache.find(
                (st) => st.name.toLowerCase() === (s.name || "").toLowerCase(),
              );
              return {
                styleId: matched?.id || s.styleId || "",
                styleName: s.name || "",
                rank: s.rank || "",
                startDate: s.startDate || null,
              };
            });
        }
      } catch { /* ignore */ }
    }
    return {
      firstName: m.firstName,
      lastName: m.lastName,
      dateOfBirth: m.dateOfBirth ?? null,
      styles,
    };
  }

  async function addMemberToClass(classId: string, memberId: string, forceAdd: boolean = false) {
    const cls = data?.classesToday.find((c) => c.id === classId) ?? null;
    const reqMember = buildReqMember(memberId);

    if (cls && reqMember && !forceAdd) {
      const { meets, reason } = checkMemberRequirements(reqMember, cls, stylesCache, new Date());
      if (!meets) {
        setRequirementErrorMessage(reason);
        setPendingAdd({ classId, memberId });
        setShowRequirementError(true);
        setMemberSearch("");
        setSearchResults([]);
        return;
      }
    }

    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId,
          classSessionId: classId,
          attendanceDate: todayDateStr(),
          requirementOverride: forceAdd,
        }),
      });
      if (res.ok || res.status === 409) {
        setMemberSearch("");
        setSearchResults([]);
        loadDashboard();
      }
    } catch { /* ignore */ }
  }

  function handleJoinAnyways() {
    if (pendingAdd) {
      const { classId, memberId } = pendingAdd;
      setShowRequirementError(false);
      setPendingAdd(null);
      addMemberToClass(classId, memberId, true);
    }
  }

  async function toggleConfirm(attendee: Attendee, classId: string) {
    const endpoint = "/api/attendance/confirm";
    const method = attendee.confirmed ? "DELETE" : "POST";
    try {
      await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberIds: [attendee.memberId],
          classSessionId: classId,
          date: todayDateStr(),
        }),
      });
      loadDashboard();
    } catch { /* ignore */ }
  }

  async function removeMemberFromClass(attendanceId: string) {
    try {
      await fetch(`/api/attendance?id=${attendanceId}`, { method: "DELETE" });
      loadDashboard();
    } catch { /* ignore */ }
  }

  async function confirmAll(cls: ClassToday) {
    const unconfirmedIds = cls.attendees.filter((a) => !a.confirmed).map((a) => a.memberId);
    if (unconfirmedIds.length === 0) return;
    try {
      await fetch("/api/attendance/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberIds: unconfirmedIds,
          classSessionId: cls.id,
          date: todayDateStr(),
        }),
      });
      loadDashboard();
    } catch { /* ignore */ }
  }

  const selectedClass = data?.classesToday.find((c) => c.id === selectedClassId) ?? null;

  async function openClassModal(cls: ClassToday) {
    setSelectedClassId(cls.id);
    setMemberSearch("");
    setSearchResults([]);
    setCheckedMembers(new Set());
    setStyleMembers([]);

    // Load style-filtered members for the modal
    try {
      const [membersRes, stylesRes] = await Promise.all([
        fetch("/api/members"),
        fetch("/api/styles"),
      ]);
      if (membersRes.ok && stylesRes.ok) {
        const membersData = await membersRes.json();
        const stylesData = await stylesRes.json();
        const allStyles: { id: string; name: string; beltConfig?: string | null }[] = stylesData.styles || [];
        const allMembers: { id: string; firstName: string; lastName: string; photoUrl?: string | null; primaryStyle?: string; stylesNotes?: string; rank?: string; dateOfBirth?: string | null }[] = membersData.members || [];

        // Cache full data for requirement checks
        setStylesCache(
          allStyles.map((s) => ({ id: s.id, name: s.name, beltConfig: s.beltConfig })),
        );
        setAllMembersCache(
          allMembers.map((m) => ({
            id: m.id,
            firstName: m.firstName,
            lastName: m.lastName,
            dateOfBirth: m.dateOfBirth,
            primaryStyle: m.primaryStyle,
            stylesNotes: m.stylesNotes,
            rank: m.rank,
          })),
        );

        // Use class style requirements if set, otherwise all styles
        let classStyleIds: string[] = [];
        if (cls.styleIds) {
          try { classStyleIds = JSON.parse(cls.styleIds); } catch { /* ignore */ }
        } else if (cls.styleId) {
          classStyleIds = [cls.styleId];
        }
        classStyleIds = classStyleIds.filter(id => id && id !== "NO_STYLE");

        const styleIdsToLoad = classStyleIds.length > 0 ? classStyleIds : allStyles.map(s => s.id);

        const groups = styleIdsToLoad.map(styleId => {
          const style = allStyles.find(s => s.id === styleId);
          if (!style) return null;
          const members = allMembers.filter(m => {
            if (m.stylesNotes) {
              try {
                const parsed = JSON.parse(m.stylesNotes);
                if (Array.isArray(parsed) && parsed.some((s: { name?: string }) => s.name?.toLowerCase() === style.name.toLowerCase())) return true;
              } catch { /* ignore */ }
            }
            return m.primaryStyle?.toLowerCase() === style.name.toLowerCase();
          }).sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
          return {
            styleName: style.name,
            styleId: style.id,
            members: members.map(m => {
              let rank = "";
              if (m.stylesNotes) {
                try {
                  const parsed = JSON.parse(m.stylesNotes);
                  if (Array.isArray(parsed)) {
                    const entry = parsed.find((s: { name?: string }) => s.name?.toLowerCase() === style.name.toLowerCase());
                    if (entry?.rank) rank = entry.rank;
                  }
                } catch { /* ignore */ }
              }
              if (!rank && m.rank) rank = m.rank;
              return { id: m.id, firstName: m.firstName, lastName: m.lastName, photoUrl: m.photoUrl, rank };
            })
          };
        }).filter(Boolean) as { styleName: string; styleId: string; members: { id: string; firstName: string; lastName: string; photoUrl?: string | null; rank?: string }[] }[];

        setStyleMembers(groups);
      }
    } catch { /* ignore */ }
  }

  function closeClassModal() {
    setSelectedClassId(null);
    setMemberSearch("");
    setSearchResults([]);
    setCheckedMembers(new Set());
  }

  async function handleBulkConfirm(cls: ClassToday) {
    const ids = [...checkedMembers].filter((id) =>
      cls.attendees.some((a) => a.memberId === id && !a.confirmed)
    );
    if (ids.length === 0) return;
    try {
      await fetch("/api/attendance/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberIds: ids,
          classSessionId: cls.id,
          date: todayDateStr(),
        }),
      });
      setCheckedMembers(new Set());
      loadDashboard();
    } catch { /* ignore */ }
  }

  // Unconfirm = flip confirmed:true -> false on the existing
  // attendance row. Row stays put, so the member still counts as
  // "signed in" for SIGN_IN-mode class packs. Different from
  // handleBulkDelete which removes the row entirely (member marked
  // as not present at all). Wired to the "Unconfirm" bulk button.
  async function handleBulkUnconfirm(cls: ClassToday) {
    const ids = [...checkedMembers].filter((id) =>
      cls.attendees.some((a) => a.memberId === id && a.confirmed)
    );
    if (ids.length === 0) return;
    try {
      await fetch("/api/attendance/confirm", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberIds: ids,
          classSessionId: cls.id,
          date: todayDateStr(),
        }),
      });
      setCheckedMembers(new Set());
      loadDashboard();
    } catch { /* ignore */ }
  }

  async function handleBulkDelete(cls: ClassToday) {
    const toDelete = cls.attendees.filter((a) => checkedMembers.has(a.memberId));
    if (toDelete.length === 0) return;
    try {
      for (const att of toDelete) {
        await fetch(`/api/attendance?id=${att.id}`, { method: "DELETE" });
      }
      setCheckedMembers(new Set());
      loadDashboard();
    } catch { /* ignore */ }
  }

  // Determine class time status
  function classTimeStatus(cls: ClassToday) {
    const now = new Date();
    const start = new Date(cls.startsAt);
    const end = new Date(cls.endsAt);
    // Use only the time portion for today
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const startMins = start.getHours() * 60 + start.getMinutes();
    const endMins = end.getHours() * 60 + end.getMinutes();
    if (nowMins < startMins) return "upcoming";
    if (nowMins >= startMins && nowMins <= endMins) return "in-progress";
    return "completed";
  }

  return (
    <AppLayout>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Dashboard</h1>
            <p className="text-sm text-gray-500">{dateStr}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowSectionConfig(true)}
            className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" />
            </svg>
            Customize
          </button>
        </div>

        {loading ? (
          <div className="text-sm text-gray-500">Loading dashboard...</div>
        ) : !data ? (
          <div className="text-sm text-gray-500">Failed to load dashboard data.</div>
        ) : (
          <>
            {/* One main grid holds every dashboard section. Section order
                comes from the sections state array, applied via CSS
                `order` on each grid child, so reordering in the
                Customize modal reflows the boxes without any React
                remount. Full-width sections (stats, schedule, charts)
                use lg:col-span-2 so they still occupy both columns. */}
            <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
            {/* Stat Cards */}
            <div className="lg:col-span-2 grid gap-4 grid-cols-2 md:grid-cols-6" style={{ order: orderOf("stats"), display: isSectionVisible("stats") ? undefined : "none" }}>
              <div
                className="rounded-lg border border-gray-200 bg-white p-4 cursor-pointer hover:border-primary transition-colors"
                onClick={() => router.push("/members")}
              >
                <p className="text-xs font-semibold uppercase text-gray-500">Active Members</p>
                <p className="mt-1 text-2xl font-bold">{data.members.active}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {data.members.total} total &middot; {data.members.prospects} prospects
                </p>
              </div>

              <div
                className="rounded-lg border border-gray-200 bg-white p-4 cursor-pointer hover:border-primary transition-colors"
                onClick={() => router.push("/classes")}
              >
                <p className="text-xs font-semibold uppercase text-gray-500">Classes Today</p>
                <p className="mt-1 text-2xl font-bold">{data.classesToday.length}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {data.classesToday.length === 0
                    ? "No classes scheduled"
                    : `Next: ${formatTime(data.classesToday[0].startsAt)}`}
                </p>
              </div>

              <div
                className="rounded-lg border border-gray-200 bg-white p-4 cursor-pointer hover:border-primary transition-colors"
                onClick={() => router.push("/classes")}
              >
                <p className="text-xs font-semibold uppercase text-gray-500">Check-ins Today</p>
                <p className="mt-1 text-2xl font-bold">{data.attendance.todayCount}</p>
                <p className="text-xs text-gray-400 mt-1">Total attendance</p>
              </div>

              <div
                className="rounded-lg border border-gray-200 bg-white p-4 cursor-pointer hover:border-primary transition-colors"
                onClick={() => router.push("/tasks")}
              >
                <p className="text-xs font-semibold uppercase text-gray-500">Open Tasks</p>
                <p className="mt-1 text-2xl font-bold">{data.tasks.open.length}</p>
                {data.tasks.overdueCount > 0 ? (
                  <p className="text-xs text-red-600 font-semibold mt-1">
                    {data.tasks.overdueCount} overdue
                  </p>
                ) : (
                  <p className="text-xs text-gray-400 mt-1">All on track</p>
                )}
              </div>

              <div className="rounded-lg border border-gray-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase text-gray-500">Today&apos;s Revenue</p>
                <p className="mt-1 text-2xl font-bold">{formatCents(data.revenue.todayPosCents)}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {data.revenue.todayTransactionCount} transaction{data.revenue.todayTransactionCount !== 1 ? "s" : ""}
                </p>
              </div>

              <div
                className={`rounded-lg border bg-white p-4 cursor-pointer hover:border-primary transition-colors ${
                  data.billing.pastDueCount > 0 ? "border-red-300 bg-red-50" : "border-gray-200"
                }`}
                onClick={() => router.push("/invoices?status=PAST_DUE,FAILED")}
              >
                <p className="text-xs font-semibold uppercase text-gray-500">Past Due</p>
                <p className={`mt-1 text-2xl font-bold ${data.billing.pastDueCount > 0 ? "text-red-600" : ""}`}>
                  {data.billing.pastDueCount}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  {data.billing.upcomingBillings.length} upcoming
                </p>
              </div>
            </div>

              {/* Today's Schedule + Attendance Detail (side-by-side) */}
              <div className="lg:col-span-2 grid gap-4 grid-cols-1 lg:grid-cols-2" style={{ order: orderOf("schedule"), display: isSectionVisible("schedule") ? undefined : "none" }}>
                {/* Schedule List */}
                <div className="rounded-lg border border-gray-200 bg-white">
                  <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-gray-900">Today&apos;s Schedule</h2>
                    <button
                      onClick={() => router.push("/calendar")}
                      className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                    >
                      View Calendar
                    </button>
                  </div>
                  {data.classesToday.length === 0 && data.appointments.length === 0 ? (
                    <div className="p-4 text-center text-sm text-gray-400">
                      No classes or appointments today.
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {data.classesToday.map((cls) => {
                        const status = classTimeStatus(cls);
                        const confirmedCount = cls.attendees.filter((a) => a.confirmed).length;
                        const isSelected = selectedClassId === cls.id;

                        return (
                          <div
                            key={cls.id}
                            className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                              isSelected ? "bg-primary/5 border-l-2 border-l-primary" : "hover:bg-gray-50"
                            }`}
                            onClick={() => openClassModal(cls)}
                          >
                            <div
                              className="h-10 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: cls.color || "#a3a3a3" }}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-gray-900 truncate">{cls.name}</p>
                                {status === "in-progress" && (
                                  <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold bg-green-100 text-green-700 animate-pulse">
                                    LIVE
                                  </span>
                                )}
                                {status === "completed" && (
                                  <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold bg-gray-100 text-gray-500">
                                    DONE
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-gray-400">
                                {formatTime(cls.startsAt)} &ndash; {formatTime(cls.endsAt)}
                                {cls.coachName && <span> &middot; {cls.coachName}</span>}
                                {cls.styleName && <span> &middot; {cls.styleName}</span>}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-sm font-semibold text-gray-700">
                                {cls.attendees.length}
                              </span>
                              <span className="text-xs text-gray-400 ml-1">
                                signed in
                              </span>
                              {confirmedCount > 0 && (
                                <p className="text-xs text-green-600">{confirmedCount} confirmed</p>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Appointments */}
                      {data.appointments.map((appt) => (
                        <div key={appt.id} className="flex items-center gap-3 px-4 py-3">
                          <div
                            className="h-10 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: appt.appointment.color || "#6b7280" }}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">
                              {appt.appointment.title}
                            </p>
                            <p className="text-xs text-gray-400">
                              {appt.startTime} &ndash; {appt.endTime}
                              {appt.memberName && <span> &middot; {appt.memberName}</span>}
                            </p>
                          </div>
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            appt.status === "COMPLETED" ? "bg-green-100 text-green-700" : "bg-blue-100 text-blue-700"
                          }`}>
                            {appt.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Attendance Detail Panel */}
                <div className="rounded-lg border border-gray-200 bg-white">
                  {!selectedClass ? (
                    <div className="flex items-center justify-center h-full min-h-[200px] text-sm text-gray-400">
                      Select a class to view attendance
                    </div>
                  ) : (
                    <>
                      {/* Detail Header */}
                      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="h-6 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: selectedClass.color || "#a3a3a3" }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-gray-900 truncate">{selectedClass.name}</p>
                              {classTimeStatus(selectedClass) === "in-progress" && (
                                <span className="inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold bg-green-100 text-green-700 animate-pulse">
                                  LIVE
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-400">
                              {formatTime(selectedClass.startsAt)} &ndash; {formatTime(selectedClass.endsAt)}
                              {selectedClass.coachName && <span> &middot; {selectedClass.coachName}</span>}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={closeClassModal}
                          className="text-gray-400 hover:text-gray-600 transition-colors shrink-0"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>

                      {/* Add Member Search */}
                      <div className="border-b border-gray-100 px-4 py-2">
                        <div className="relative">
                          <input
                            type="text"
                            value={memberSearch}
                            onChange={(e) => {
                              setMemberSearch(e.target.value);
                              searchMembers(e.target.value);
                            }}
                            placeholder="Search member to add..."
                            className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                          {memberSearch.length >= 2 && (
                            <ul className="absolute z-10 mt-1 max-h-40 w-full overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
                              {searching ? (
                                <li className="px-3 py-2 text-xs text-gray-400">Searching...</li>
                              ) : searchResults.filter((m) => !selectedClass.attendees.some((a) => a.memberId === m.id)).length === 0 ? (
                                <li className="px-3 py-2 text-xs text-gray-400">No members found</li>
                              ) : (
                                searchResults
                                  .filter((m) => !selectedClass.attendees.some((a) => a.memberId === m.id))
                                  .map((m) => (
                                    <li
                                      key={m.id}
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        addMemberToClass(selectedClass.id, m.id);
                                      }}
                                      className="cursor-pointer px-3 py-2 text-sm text-gray-700 hover:bg-primary hover:text-white"
                                    >
                                      {m.firstName} {m.lastName}
                                    </li>
                                  ))
                              )}
                            </ul>
                          )}
                        </div>
                      </div>

                      {/* Style-Filtered Quick Add Buttons */}
                      {styleMembers.length > 0 && (() => {
                        let classStyleIds: string[] = [];
                        if (selectedClass.styleIds) {
                          try { classStyleIds = JSON.parse(selectedClass.styleIds); } catch { /* ignore */ }
                        } else if (selectedClass.styleId) {
                          classStyleIds = [selectedClass.styleId];
                        }
                        classStyleIds = classStyleIds.filter(id => id && id !== "NO_STYLE");

                        return (
                          <div className="border-b border-gray-100 px-4 py-2 flex flex-wrap justify-center gap-2">
                            {classStyleIds.length === 0 && (
                              <button
                                type="button"
                                onClick={() => { setStyleModalFilter(null); setShowStyleMembersModal(true); }}
                                className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primaryDark"
                              >
                                All Students
                              </button>
                            )}
                            {styleMembers.map(g => (
                              <button
                                key={g.styleName}
                                type="button"
                                onClick={() => { setStyleModalFilter(g.styleName); setShowStyleMembersModal(true); }}
                                className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primaryDark"
                              >
                                {g.styleName} Students
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Select All + Bulk Actions */}
                      <div className="px-4 py-2 bg-gray-50 border-b border-gray-100">
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checkedMembers.size === selectedClass.attendees.length && selectedClass.attendees.length > 0}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setCheckedMembers(new Set(selectedClass.attendees.map((a) => a.memberId)));
                                } else {
                                  setCheckedMembers(new Set());
                                }
                              }}
                              className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500 accent-red-600"
                            />
                            {checkedMembers.size === selectedClass.attendees.length && selectedClass.attendees.length > 0
                              ? "Deselect All"
                              : `Select All (${selectedClass.attendees.length})`}
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleBulkConfirm(selectedClass)}
                              disabled={checkedMembers.size === 0}
                              className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBulkUnconfirm(selectedClass)}
                              disabled={checkedMembers.size === 0}
                              className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Unconfirm
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBulkDelete(selectedClass)}
                              disabled={checkedMembers.size === 0}
                              className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Attendee List */}
                      <div className="overflow-y-auto" style={{ maxHeight: "calc(90vh - 300px)" }}>
                        {selectedClass.attendees.length === 0 ? (
                          <div className="text-center text-sm text-gray-400 py-8">
                            No one signed in yet.
                          </div>
                        ) : (
                          <ul className="divide-y divide-gray-100">
                            {selectedClass.attendees.map((att) => {
                              const isChecked = checkedMembers.has(att.memberId);
                              return (
                                <li key={att.id} className="px-4 py-2 hover:bg-gray-50">
                                  <div className="grid grid-cols-[24px_1fr_auto_70px] gap-2 items-center">
                                    {/* Checkbox */}
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        const next = new Set(checkedMembers);
                                        if (e.target.checked) {
                                          next.add(att.memberId);
                                        } else {
                                          next.delete(att.memberId);
                                        }
                                        setCheckedMembers(next);
                                      }}
                                      className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500 accent-red-600"
                                    />
                                    {/* Name + source */}
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <a
                                        href={`/members/${att.memberId}`}
                                        className="text-sm text-primary hover:underline truncate"
                                      >
                                        {att.firstName} {att.lastName}
                                      </a>
                                      {att.source === "KIOSK" && (
                                        <span className="text-[10px] rounded bg-blue-50 text-blue-600 px-1 shrink-0">KIOSK</span>
                                      )}
                                    </div>
                                    {/* Time */}
                                    <span className="text-[10px] text-gray-400 shrink-0">
                                      {formatTime(att.checkedInAt)}
                                    </span>
                                    {/* Status */}
                                    <div className="text-center">
                                      {att.confirmed ? (
                                        <span className="text-[11px] text-green-600 font-medium">Confirmed</span>
                                      ) : (
                                        <span className="text-[11px] text-gray-400">-</span>
                                      )}
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Revenue Summary */}
              <div className="rounded-lg border border-gray-200 bg-white" style={{ order: orderOf("revenue"), display: isSectionVisible("revenue") ? undefined : "none" }}>
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                  <h2 className="text-sm font-semibold text-gray-900">Revenue</h2>
                  <span className="text-xs text-gray-400">This Month</span>
                </div>
                <div className="p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500">Today&apos;s Sales</p>
                      <p className="text-lg font-bold text-gray-900">{formatCents(data.revenue.todayPosCents)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-500">Transactions</p>
                      <p className="text-lg font-bold text-gray-900">{data.revenue.todayTransactionCount}</p>
                    </div>
                  </div>
                  <div className="border-t border-gray-100 pt-3 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500">Month-to-Date</p>
                      <p className="text-lg font-bold text-gray-900">{formatCents(data.revenue.monthPosCents)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-gray-500">Transactions</p>
                      <p className="text-lg font-bold text-gray-900">{data.revenue.monthTransactionCount}</p>
                    </div>
                  </div>
                  <div className="border-t border-gray-100 pt-3">
                    <p className="text-xs text-gray-500">Monthly Recurring Revenue (MRR)</p>
                    <p className="text-lg font-bold text-green-600">{formatCents(data.revenue.monthlyRecurringRevenue)}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      From {data.revenue.activeMembershipCount} active membership{data.revenue.activeMembershipCount !== 1 ? "s" : ""}
                    </p>
                  </div>
                </div>
              </div>

              {/* Tasks */}
              <div className="rounded-lg border border-gray-200 bg-white" style={{ order: orderOf("tasks"), display: isSectionVisible("tasks") ? undefined : "none" }}>
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                  <h2 className="text-sm font-semibold text-gray-900">Tasks</h2>
                  <button
                    onClick={() => router.push("/tasks")}
                    className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                  >
                    View All
                  </button>
                </div>
                {data.tasks.open.length === 0 ? (
                  <div className="p-4 text-center text-sm text-gray-400">
                    No open tasks. Nice work!
                  </div>
                ) : (
                  <div className="divide-y divide-gray-50">
                    {data.tasks.open.map((task) => (
                      <div key={task.id} className="flex items-center gap-2 px-4 py-2.5">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-gray-900 truncate">{task.title}</p>
                          {task.dueDate && (
                            <p className={`text-xs ${isOverdue(task.dueDate) ? "text-red-600 font-semibold" : "text-gray-400"}`}>
                              {isOverdue(task.dueDate) ? "Overdue: " : "Due: "}
                              {formatShortDate(task.dueDate)}
                            </p>
                          )}
                        </div>
                        {task.assignedRole && (
                          <span className="inline-block rounded-full bg-purple-100 text-purple-700 px-2 py-0.5 text-[10px] font-semibold shrink-0">
                            {task.assignedRole === "FRONT_DESK" ? "Front Desk" : task.assignedRole.charAt(0) + task.assignedRole.slice(1).toLowerCase()}
                          </span>
                        )}
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${priorityBadge(task.priority)}`}>
                          {task.priority}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Check-ins */}
              <div className="rounded-lg border border-gray-200 bg-white" style={{ order: orderOf("checkins"), display: isSectionVisible("checkins") ? undefined : "none" }}>
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                  <h2 className="text-sm font-semibold text-gray-900">Recent Check-ins</h2>
                  <span className="text-xs text-gray-400">Today</span>
                </div>
                {data.attendance.recentCheckins.length === 0 ? (
                  <div className="p-4 text-center text-sm text-gray-400">
                    No check-ins yet today.
                  </div>
                ) : (
                  <div className="divide-y divide-gray-50">
                    {data.attendance.recentCheckins.map((checkin) => (
                      <div
                        key={checkin.id}
                        className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                        onClick={() => router.push(`/members/${checkin.member.id}`)}
                      >
                        <div>
                          <p className="text-sm font-medium text-gray-900">
                            {checkin.member.firstName} {checkin.member.lastName}
                          </p>
                          <div className="flex items-center gap-1.5">
                            {checkin.classSession && (
                              <span className="text-xs text-gray-400">{checkin.classSession.name}</span>
                            )}
                            {checkin.source === "KIOSK" && (
                              <span className="text-[10px] rounded bg-blue-50 text-blue-600 px-1">KIOSK</span>
                            )}
                            {checkin.confirmed && (
                              <span className="text-[10px] rounded bg-green-50 text-green-600 px-1">Confirmed</span>
                            )}
                          </div>
                        </div>
                        <span className="text-xs text-gray-400">
                          {formatTime(checkin.checkedInAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Alert / notice boxes — flow as regular single-column grid
                  children so they pair side-by-side on desktop (Past Due
                  next to Upcoming Billings, Expired next to Expiring
                  Soon, etc.) and stack cleanly on mobile. */}
                {/* Past Due Members */}
                {isSectionVisible("pastdue") && (
                  <div className="rounded-lg border border-red-200 bg-white" style={{ order: orderOf("pastdue") }}>
                    <div className="flex items-center justify-between border-b border-red-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-red-700">Past Due</h2>
                      <span className="text-xs text-red-400">{data.billing.pastDueCount} invoice{data.billing.pastDueCount !== 1 ? "s" : ""}</span>
                    </div>
                    {data.billing.pastDueInvoices.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-gray-400">
                        No past-due invoices.
                      </div>
                    ) : (
                      // Scroll internally so many past-due rows
                      // don't blow out the dashboard height. Cap
                      // matches the Recent Check-Ins card so the
                      // dashboard's column heights stay balanced.
                      <div className="divide-y divide-gray-50 max-h-[420px] overflow-y-auto">
                        {data.billing.pastDueInvoices.map((inv) => {
                          // Click routes to the PAYER's profile when
                          // one exists (that's whose card will get
                          // charged and who the admin needs to reach).
                          // Falls back to the payee's profile otherwise.
                          const routeTargetId = inv.payer?.id || inv.member.id;
                          return (
                            <div
                              key={inv.id}
                              className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                              onClick={() => router.push(`/members/${routeTargetId}`)}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-gray-900 truncate">
                                  {inv.member.firstName} {inv.member.lastName}
                                </p>
                                <p className="text-xs text-gray-400 truncate">{inv.membership.membershipPlan.name}</p>
                                {inv.payer && (
                                  <p className="text-[10px] text-gray-500 truncate">
                                    Paid by <span className="font-medium">{inv.payer.firstName} {inv.payer.lastName}</span>
                                  </p>
                                )}
                                {inv.lastChargeError && (
                                  <p className="text-[10px] text-red-500 truncate" title={inv.lastChargeError}>
                                    {inv.lastChargeError}
                                    {inv.retryCount > 0 && ` · ${inv.retryCount} attempt${inv.retryCount === 1 ? "" : "s"}`}
                                  </p>
                                )}
                                {!inv.lastChargeError && inv.retryCount > 0 && (
                                  <p className="text-[10px] text-gray-500">
                                    {inv.retryCount} attempt{inv.retryCount === 1 ? "" : "s"}
                                  </p>
                                )}
                                {inv.status === "FAILED" && (
                                  <span className="mt-0.5 inline-block text-[10px] font-semibold text-red-700 bg-red-100 rounded px-1 py-0.5">
                                    Suspended
                                  </span>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-xs font-semibold text-red-600">{formatCents(inv.amountCents)}</p>
                                <p className="text-[10px] text-gray-400">Due {formatShortDate(inv.dueDate)}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Upcoming Billings */}
                {isSectionVisible("billing") && (
                  <div className="rounded-lg border border-gray-200 bg-white" style={{ order: orderOf("billing") }}>
                    <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-gray-900">Upcoming Billings</h2>
                      <span className="text-xs text-gray-400">Next 7 days</span>
                    </div>
                    {data.billing.upcomingBillings.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-gray-400">
                        No billings scheduled in the next 7 days.
                      </div>
                    ) : (
                      <div className="divide-y divide-gray-50">
                        {data.billing.upcomingBillings.map((ms) => (
                          <div
                            key={ms.id}
                            className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                            onClick={() => router.push(`/members/${ms.member.id}`)}
                          >
                            <div>
                              <p className="text-sm font-medium text-gray-900">
                                {ms.member.firstName} {ms.member.lastName}
                              </p>
                              <p className="text-xs text-gray-400">{ms.membershipPlan.name}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs font-semibold text-gray-700">
                                {formatCents(ms.displayPriceCents)}
                              </p>
                              <p className="text-[10px] text-gray-400">{formatShortDate(ms.nextPaymentDate)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Promotion Eligible */}
                {isSectionVisible("promotions") && (
                  <div className="rounded-lg border border-green-200 bg-white" style={{ order: orderOf("promotions") }}>
                    <div className="flex items-center justify-between border-b border-green-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-green-700">Promotion Eligible</h2>
                      <button
                        onClick={() => router.push("/promotions")}
                        className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                      >
                        Promotions
                      </button>
                    </div>
                    {data.eligibleForPromotion.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-gray-400">
                        No members are currently promotion-eligible.
                      </div>
                    ) : (
                      // Show ALL eligible members instead of the old
                      // slice(0, 5) that was hiding everyone past the
                      // fifth. Cap height so long lists scroll inside
                      // the card rather than pushing the rest of the
                      // dashboard grid downward.
                      <div className="divide-y divide-gray-50 max-h-96 overflow-y-auto">
                        {data.eligibleForPromotion.map((p, i) => (
                          <div
                            key={`${p.memberId}-${p.styleName}-${i}`}
                            className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                            onClick={() => router.push(`/members/${p.memberId}`)}
                          >
                            <div>
                              <p className="text-sm font-medium text-gray-900">{p.memberName}</p>
                              <p className="text-xs text-gray-400">
                                {p.styleName}: {p.currentRank} → {p.nextRank}
                              </p>
                            </div>
                            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700">
                              Ready
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Trial Members */}
                {isSectionVisible("trials") && (
                  <div className="rounded-lg border border-purple-200 bg-white" style={{ order: orderOf("trials") }}>
                    <div className="flex items-center justify-between border-b border-purple-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-purple-700">Trial Members</h2>
                      <span className="text-xs text-purple-400">{data.activeTrials?.length ?? 0} active</span>
                    </div>
                    {!data.activeTrials || data.activeTrials.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-gray-400">
                        No active trial members.
                      </div>
                    ) : (
                      <div className="divide-y divide-gray-50">
                        {data.activeTrials.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                            onClick={() => router.push(`/members/${t.memberId}`)}
                          >
                            <div>
                              <p className="text-sm font-medium text-gray-900">{t.memberName}</p>
                              <p className="text-xs text-gray-400">
                                {t.classesUsed}/{t.maxClasses} classes used
                              </p>
                            </div>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              t.daysRemaining <= 2
                                ? "bg-red-100 text-red-700"
                                : "bg-purple-100 text-purple-700"
                            }`}>
                              {t.daysRemaining}d left
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Expiring Memberships */}
                <div className="rounded-lg border border-gray-200 bg-white" style={{ order: orderOf("expiring"), display: isSectionVisible("expiring") ? undefined : "none" }}>
                  <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-gray-900">Expired Memberships</h2>
                    <span className="text-xs text-gray-400">Non-recurring</span>
                  </div>
                  {data.expiringMemberships.length === 0 ? (
                    <div className="p-4 text-center text-sm text-gray-400">
                      No expired memberships.
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-50">
                      {data.expiringMemberships.map((ms) => (
                        <div
                          key={ms.id}
                          className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                          onClick={() => router.push(`/members/${ms.member.id}`)}
                        >
                          <div>
                            <p className="text-sm font-medium text-gray-900">
                              {ms.member.firstName} {ms.member.lastName}
                            </p>
                            <p className="text-xs text-gray-400">{ms.membershipPlan.name}</p>
                          </div>
                          <span className="text-xs font-semibold text-orange-600">
                            Expired {formatShortDate(ms.endDate)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expiring Soon — non-recurring memberships ending in the next
                    30 days. Placed right after Expired so on desktop the two
                    membership-status boxes pair up side-by-side. */}
                <div
                  className="rounded-lg border border-amber-200 bg-white"
                  style={{ order: orderOf("expiringsoon"), display: isSectionVisible("expiringsoon") ? undefined : "none" }}
                >
                  <div className="flex items-center justify-between border-b border-amber-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-amber-700">Expiring Soon</h2>
                    <span className="text-xs text-amber-400">Next 30 days</span>
                  </div>
                  {(!data.expiringSoonMemberships || data.expiringSoonMemberships.length === 0) ? (
                    <div className="p-4 text-center text-sm text-gray-400">
                      No memberships expiring in the next 30 days.
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-50">
                      {data.expiringSoonMemberships.map((ms) => {
                        const daysLeft = Math.max(
                          0,
                          Math.ceil((new Date(ms.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
                        );
                        return (
                          <div
                            key={ms.id}
                            className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                            onClick={() => router.push(`/members/${ms.member.id}`)}
                          >
                            <div>
                              <p className="text-sm font-medium text-gray-900">
                                {ms.member.firstName} {ms.member.lastName}
                              </p>
                              <p className="text-xs text-gray-400">
                                {ms.membershipPlan.name} · Expires {formatShortDate(ms.endDate)}
                              </p>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                daysLeft <= 7
                                  ? "bg-red-100 text-red-700"
                                  : daysLeft <= 14
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-gray-100 text-gray-700"
                              }`}
                            >
                              {daysLeft === 0 ? "Today" : `${daysLeft}d left`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* New Messages — unread member-sent messages, one row per
                    conversation. Row click jumps to the Dojo Board where
                    the admin can reply. */}
                {isSectionVisible("messages") && (
                  <div className="rounded-lg border border-blue-200 bg-white" style={{ order: orderOf("messages") }}>
                    <div className="flex items-center justify-between border-b border-blue-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-blue-700">New Messages</h2>
                      <button
                        onClick={() => router.push("/communication")}
                        className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                      >
                        Open Board
                      </button>
                    </div>
                    {(!data.newMessages || data.newMessages.length === 0) ? (
                      <div className="px-4 py-6 text-center text-xs text-gray-400">
                        No new messages.
                      </div>
                    ) : (
                      <div className="divide-y divide-gray-50">
                        {data.newMessages.slice(0, 5).map((m) => (
                          <div
                            key={m.id}
                            className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                            onClick={() => router.push(`/communication?conversationId=${m.conversationId}`)}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-gray-900 truncate">{m.senderName}</p>
                              <p className="text-xs text-gray-500 truncate">{m.snippet}</p>
                            </div>
                            <span className="text-[10px] text-gray-400 whitespace-nowrap flex-shrink-0">
                              {formatShortDate(m.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Low Stock Items */}
                {isSectionVisible("lowstock") && (
                  <div className="rounded-lg border border-yellow-200 bg-white" style={{ order: orderOf("lowstock") }}>
                    <div className="flex items-center justify-between border-b border-yellow-100 px-4 py-3">
                      <h2 className="text-sm font-semibold text-yellow-700">Low Stock</h2>
                      <button
                        onClick={() => router.push("/pos/items")}
                        className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                      >
                        View Inventory
                      </button>
                    </div>
                    {data.lowStockItems.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-gray-400">
                        No items below their reorder threshold.
                      </div>
                    ) : (
                      <div className="divide-y divide-gray-50">
                        {data.lowStockItems.map((item, idx) => (
                          // Key includes the variant label because one item
                          // can now yield multiple rows (one per low variant).
                          <div
                            key={`${item.id}-${item.variantLabel ?? "base"}-${idx}`}
                            className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                            onClick={() => router.push("/pos/items")}
                          >
                            <p className="text-sm font-medium text-gray-900">
                              {item.name}
                              {item.variantLabel && (
                                <span className="ml-1 text-xs font-normal text-gray-500">
                                  ({item.variantLabel})
                                </span>
                              )}
                            </p>
                            <span className="text-xs font-semibold text-yellow-600">
                              {item.stock} left (threshold: {item.threshold})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* New Members This Week */}
                <div className="rounded-lg border border-gray-200 bg-white" style={{ order: orderOf("newmembers"), display: isSectionVisible("newmembers") ? undefined : "none" }}>
                  <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-gray-900">New This Week</h2>
                    <button
                      onClick={() => router.push("/members")}
                      className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                    >
                      All Members
                    </button>
                  </div>
                  {data.members.recent.length === 0 ? (
                    <div className="p-4 text-center text-sm text-gray-400">
                      No new members this week.
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-50">
                      {data.members.recent.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                          onClick={() => router.push(`/members/${m.id}`)}
                        >
                          <p className="text-sm font-medium text-gray-900">
                            {m.firstName} {m.lastName}
                          </p>
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadge(m.status)}`}>
                            {m.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

            {/* Analytics Charts — inside the main grid so its section order
                is honored alongside the other boxes. */}
            <div className="lg:col-span-2" style={{ order: orderOf("charts"), display: isSectionVisible("charts") ? undefined : "none" }}>
              <DashboardCharts />
            </div>
            </div>
          </>
        )}
      </div>

      {/* Section Config Modal */}
      {showSectionConfig && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <h2 className="text-lg font-bold text-gray-900">Customize Dashboard</h2>
              <button
                onClick={() => setShowSectionConfig(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <p className="text-xs text-gray-500 mb-4">Toggle sections on or off. Use arrows to reorder.</p>
              <div className="space-y-1">
                {sections.map((section, idx) => (
                  <div
                    key={section.id}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                      section.visible ? "border-gray-200 bg-white" : "border-gray-100 bg-gray-50 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={section.visible}
                        onChange={() => toggleSection(section.id)}
                        className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500 accent-red-600"
                      />
                      <span className="text-sm font-medium text-gray-800">{section.label}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSection(idx, "up")}
                        disabled={idx === 0}
                        className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-30"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSection(idx, "down")}
                        disabled={idx === sections.length - 1}
                        className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-30"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="border-t border-gray-200 px-5 py-3 flex items-center justify-between">
              <button
                onClick={resetSections}
                className="text-xs text-gray-500 hover:text-gray-700"
              >
                Reset to Default
              </button>
              <button
                onClick={() => setShowSectionConfig(false)}
                className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Style Members Modal */}
      {showStyleMembersModal && selectedClass && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <h2 className="text-lg font-bold text-gray-900">Add Students to Class</h2>
              <button
                onClick={() => setShowStyleMembersModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {styleMembers.filter(g => !styleModalFilter || g.styleName === styleModalFilter).map(({ styleName, members }) => {
                const attendeeIds = new Set(selectedClass.attendees.map(a => a.memberId));
                const available = members.filter(m => !attendeeIds.has(m.id));
                return (
                  <div key={styleName} className="mb-6 last:mb-0">
                    <h3 className="text-sm font-bold text-gray-800 mb-3 border-b border-gray-200 pb-2">
                      {styleName} ({available.length} available)
                    </h3>
                    {available.length === 0 ? (
                      <p className="text-sm text-gray-400 italic">All students already signed in</p>
                    ) : (
                      <div className="space-y-2">
                        {available.map(member => (
                          <div
                            key={member.id}
                            className="flex items-center justify-between rounded-lg border border-gray-200 px-4 py-3 hover:bg-gray-50"
                          >
                            <div className="flex items-center gap-3">
                              {member.photoUrl ? (
                                <img
                                  src={member.photoUrl}
                                  alt={`${member.firstName} ${member.lastName}`}
                                  className="h-10 w-10 rounded-full object-cover border border-gray-200"
                                />
                              ) : (
                                <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center text-sm font-bold text-gray-500">
                                  {member.firstName[0]}{member.lastName[0]}
                                </div>
                              )}
                              <div>
                                <p className="text-sm font-semibold text-gray-900">{member.firstName} {member.lastName}</p>
                                {member.rank && (
                                  <p className="text-xs text-gray-500">{member.rank}</p>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                addMemberToClass(selectedClass.id, member.id);
                              }}
                              className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primaryDark"
                            >
                              Add
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="border-t border-gray-200 px-5 py-3 flex justify-end">
              <button
                onClick={() => setShowStyleMembersModal(false)}
                className="rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Requirement Error Popup — mirrors the calendar's popup */}
      {showRequirementError && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/20">
                <span className="text-xl text-primary">⚠</span>
              </div>
              <h3 className="text-lg font-bold text-gray-900">
                Requirement Not Met
              </h3>
            </div>
            <p className="mb-6 whitespace-pre-line text-xs text-gray-600">
              {requirementErrorMessage}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={handleJoinAnyways}
                className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
              >
                Join Anyways
              </button>
              <button
                onClick={() => {
                  setShowRequirementError(false);
                  setPendingAdd(null);
                }}
                className="rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
