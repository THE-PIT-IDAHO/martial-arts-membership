"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppLayout } from "@/components/app-layout";
import BeltOrderPanel from "@/components/reports/BeltOrderPanel";
import InventoryReportPanel from "@/components/reports/InventoryReportPanel";
import { generateReportPdf } from "@/lib/report-pdf";
import { formatDateDisplay } from "@/lib/dates";
import {
  countAttendanceByType,
  attendanceCountsForStyle,
  parseEnrolledStyles,
  type AttendanceRow,
  type EnrolledStyle,
} from "@/lib/rank-progress";
import {
  BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

type ReportDateRange = "today" | "week" | "month" | "quarter" | "year" | "custom";

type ReportType = "membership" | "attendance" | "revenue" | "retention" | "recurring" | "beltOrder" | "inventory" | "custom";

// All possible data fields that can be included in reports
type ReportDataFields = {
  // Membership Stats
  showTotalMembers: boolean;
  showActiveMembers: boolean;
  showProspects: boolean;
  showInactiveMembers: boolean;
  showBannedMembers: boolean;
  showCoaches: boolean;
  showParents: boolean;
  // Revenue Filter toggles. OR-combined with each other AND with
  // the Member Status Filter, so an admin can build things like
  // "Active + Past-Due" or "Past-Due only" or "Everyone owing
  // money" without needing intersect semantics. All read from
  // fields the /api/members endpoint already computes
  // (pastDueBalanceCents, outstandingBalanceCents, autoRenew).
  showPastDueMembers: boolean;
  showMembersWithBalance: boolean;
  showMembersInGoodStanding: boolean;
  showAutoRenewMembers: boolean;
  showNonAutoRenewMembers: boolean;
  showNewMembers: boolean;
  showCanceledMembers: boolean;
  showStatusDistribution: boolean;
  showMembershipPlanDistribution: boolean;
  showMembershipTypeDistribution: boolean;

  // Member Details
  showMemberNames: boolean;
  showMemberStatus: boolean;
  showMemberEmails: boolean;
  showMemberPhones: boolean;
  showMemberAddresses: boolean;
  showMemberDOB: boolean;
  showMemberAge: boolean;
  showMemberNumber: boolean;
  showHasPhoto: boolean;
  showJoinDate: boolean;
  showEmergencyContacts: boolean;
  showMedicalNotes: boolean;
  showWaiverStatus: boolean;

  // Styles & Belt Ranks. Each "*ByStyle" flag drives a per-style
  // column that renders inside the row expanded for that style. Belt
  // Text + Coach per-style are the retired variants -- ONLY Current
  // Rank, Next Rank, and Belt Size survive as per-style options.
  showStyleBreakdown: boolean;
  showRankDistribution: boolean;
  // Belt Order Tally -- aggregate count of style + rank + size for
  // every member in the current filter set. Answers "how many belts
  // do I need to order for the next promotion?" A per-member view
  // was considered but dropped as redundant with the existing per-
  // style Belt Size column in Section 2.
  showBeltOrderRoster: boolean;
  showUpcomingPromotions: boolean;
  showLatestPromotion: boolean;
  // Coach who promoted the member -- primary style entry's `coach`
  // value out of stylesNotes. NOT rendered as a Column option (Cruz
  // removed it from the UI); kept on the type + gate for legacy
  // reports that still have it enabled.
  showCoach: boolean;
  // "Ready to promote" flag from /api/promotions/eligible. Cell shows
  // the styles a member is currently eligible in, or a dash.
  showPromotionEligible: boolean;
  // Per-selected-style columns. Combined with row expansion, each
  // row gets its own style's values.
  showRankByStyle: boolean;
  showNextRankByStyle: boolean;
  showBeltSizeByStyle: boolean;

  // Memberships & Payments
  showMembershipTypes: boolean;
  showMembershipPlans: boolean;
  showMonthlyPayments: boolean;
  showNextPaymentDate: boolean;
  showLastPaymentDate: boolean;
  showFailedPayments: boolean;
  showPendingPayments: boolean;
  showPaymentHistory: boolean;
  showMembershipExpiring: boolean;
  showTrialMembers: boolean;
  showAutoRenewStatus: boolean;
  // Sum of unpaid invoice amounts (PENDING / FAILED / PAST_DUE) per
  // member. Comes from /api/members's outstandingBalanceCents.
  showOutstandingBalance: boolean;

  // Attendance
  showTotalCheckIns: boolean;
  showAvgDailyCheckIns: boolean;
  showUniqueAttendees: boolean;
  showTopAttendees: boolean;
  showAttendanceByDay: boolean;
  showAttendanceByClass: boolean;
  showAttendanceByStyle: boolean;
  showNoShowMembers: boolean;
  noShowThreshold: "1week" | "1month" | "3months";
  checkInPeriod: "daily" | "weekly" | "monthly" | "yearly" | "total";
  showAttendanceTrends: boolean;

  // Revenue & Sales
  showTotalRevenue: boolean;
  showMembershipRevenue: boolean;
  showPosRevenue: boolean;
  showAvgTransaction: boolean;
  showTransactionCount: boolean;
  showTopProducts: boolean;
  showSalesByCategory: boolean;
  showRefunds: boolean;
  showRevenueTrend: boolean;
  // Per-tile toggles for the Revenue by Type row. Each tile is
  // independently switchable so an admin can show any combination.
  // "Regardless of where sold" -- POS-rung sales AND recurring
  // auto-billed invoices both fold into the memberships bucket;
  // POS-rung product sales AND portal-store product sales both
  // fold into products; etc.
  showRevMemberships: boolean;
  showRevProducts: boolean;
  showRevServices: boolean;
  showRevPromotions: boolean;
  showRevBundles: boolean;
  showRevGiftCards: boolean;
  showRevCredit: boolean;
  // Per-source tiles: where the sale ORIGINATED. Uses the new
  // POSTransaction.source column.
  //   showRevPosAdmin    -> STAFF (admin rang it up in the POS panel)
  //   showRevMemberPortal-> PORTAL (member self-checkout in the portal)
  showRevPosAdmin: boolean;
  showRevMemberPortal: boolean;
  // Purchase columns on the Member List. Each toggle adds one
  // column showing the member's purchases in the report's date
  // range (rolled up per member).
  showSalesLogItem: boolean;
  showSalesLogType: boolean;
  showSalesLogAmount: boolean;
  showSalesLogDate: boolean;
  // Include POS sales that weren't linked to a member (walk-in
  // retail). When on and at least one purchase column is enabled,
  // each walk-in line item shows as its own row at the bottom of
  // the Member List with "Walk-in" in the name columns, and gets
  // folded into the Revenue Statistics tile totals.
  showNonMemberSales: boolean;

  // Classes & Programs
  showClassSchedule: boolean;
  showClassAttendance: boolean;
  showPopularClasses: boolean;
  showClassCapacity: boolean;
  showProgramEnrollment: boolean;

  // Retention & Growth
  showRetentionRate: boolean;
  showChurnRate: boolean;
  showNetGrowth: boolean;
  showMemberLifetime: boolean;
  showReactivatedMembers: boolean;

  // Attendance Requirements (per member columns)
  showTotalClassCount: boolean;
};

const DEFAULT_FIELDS: ReportDataFields = {
  showTotalMembers: true,
  showActiveMembers: true,
  showProspects: true,
  showInactiveMembers: true,
  showBannedMembers: false,
  showCoaches: false,
  showParents: false,
  showPastDueMembers: false,
  showMembersWithBalance: false,
  showMembersInGoodStanding: false,
  showAutoRenewMembers: false,
  showNonAutoRenewMembers: false,
  showNewMembers: true,
  showCanceledMembers: true,
  showStatusDistribution: true,
  showMembershipPlanDistribution: false,
  showMembershipTypeDistribution: false,
  showMemberNames: false,
  // Default true so existing reports loaded from localStorage keep
  // their Status column visible after this migration (the field used
  // to be hardcoded on). Users can uncheck it from Manage Reports.
  showMemberStatus: true,
  showMemberEmails: false,
  showMemberPhones: false,
  showMemberAddresses: false,
  showMemberDOB: false,
  showMemberAge: false,
  showMemberNumber: false,
  showHasPhoto: false,
  showJoinDate: false,
  showEmergencyContacts: false,
  showMedicalNotes: false,
  showWaiverStatus: false,
  showStyleBreakdown: false,
  showRankDistribution: false,
  showBeltOrderRoster: false,
  showUpcomingPromotions: false,
  showLatestPromotion: false,
  showCoach: false,
  showPromotionEligible: false,
  showRankByStyle: false,
  showNextRankByStyle: false,
  showBeltSizeByStyle: false,
  showMembershipTypes: false,
  showMembershipPlans: false,
  showMonthlyPayments: false,
  showNextPaymentDate: false,
  showLastPaymentDate: false,
  showFailedPayments: false,
  showPendingPayments: false,
  showPaymentHistory: false,
  showMembershipExpiring: false,
  showTrialMembers: false,
  showAutoRenewStatus: false,
  showOutstandingBalance: false,
  showTotalCheckIns: true,
  showAvgDailyCheckIns: true,
  showUniqueAttendees: true,
  showTopAttendees: true,
  showAttendanceByDay: true,
  showAttendanceByClass: false,
  showAttendanceByStyle: false,
  showNoShowMembers: false,
  noShowThreshold: "1month",
  checkInPeriod: "total",
  showAttendanceTrends: false,
  showTotalRevenue: true,
  showMembershipRevenue: true,
  showPosRevenue: true,
  showAvgTransaction: true,
  showTransactionCount: true,
  showTopProducts: true,
  showSalesByCategory: false,
  showRefunds: false,
  showRevenueTrend: false,
  showRevMemberships: true,
  showRevProducts: true,
  showRevServices: false,
  showRevPromotions: false,
  showRevBundles: false,
  showRevGiftCards: false,
  showRevCredit: false,
  showRevPosAdmin: false,
  showRevMemberPortal: false,
  showSalesLogItem: false,
  showSalesLogType: false,
  showSalesLogAmount: false,
  showSalesLogDate: false,
  showNonMemberSales: false,
  showClassSchedule: false,
  showClassAttendance: false,
  showPopularClasses: false,
  showClassCapacity: false,
  showProgramEnrollment: false,
  showRetentionRate: true,
  showChurnRate: false,
  showNetGrowth: true,
  showMemberLifetime: false,
  showReactivatedMembers: false,
  showTotalClassCount: false,
};

// FILTER FIELDS - Control which members appear in the list
const FILTER_FIELDS = [
  {
    name: "Member Status Filter",
    description: "Select which member types to include in the report",
    fields: [
      { key: "showActiveMembers", label: "Active Members" },
      { key: "showProspects", label: "Prospects" },
      { key: "showInactiveMembers", label: "Inactive Members" },
      { key: "showBannedMembers", label: "Banned Members" },
      { key: "showCoaches", label: "Coaches" },
      { key: "showParents", label: "Parents/Guardians" },
    ],
  },
  {
    name: "Revenue Filter",
    description: "Include members based on their billing / payment state (OR-combined with each other and with Member Status Filter)",
    fields: [
      { key: "showPastDueMembers", label: "Past-Due Members" },
      { key: "showMembersWithBalance", label: "Members With Outstanding Balance" },
      { key: "showMembersInGoodStanding", label: "Members In Good Standing (no balance)" },
      { key: "showAutoRenewMembers", label: "Members On Auto-Renew" },
      { key: "showNonAutoRenewMembers", label: "Members Not On Auto-Renew" },
    ],
  },
  {
    name: "Style Filter",
    description: "Filter by martial arts style",
    fields: [],
    hasStyleCheckboxes: true,
  },
  {
    name: "Rank Filter",
    description: "Filter by rank",
    fields: [],
    hasRankCheckboxes: true,
  },
  {
    name: "Membership Type Filter",
    description: "Filter by membership type",
    fields: [],
    hasMembershipTypeFilter: true,
  },
  {
    name: "Membership Plan Filter",
    description: "Filter by membership plan",
    fields: [],
    hasMembershipPlanFilter: true,
  },
  {
    name: "Coach Filter",
    description: "Filter to members promoted by specific coaches",
    fields: [],
    hasCoachFilter: true,
  },
  {
    name: "Testing Event Filter",
    description: "Only include members signed up for specific testing events (Belt Order Tally then counts the belt they're testing FOR)",
    fields: [],
    hasTestingEventFilter: true,
  },
];

// COLUMN FIELDS - Control what information columns are displayed in the member list
const COLUMN_FIELDS = [
  {
    name: "Member Details",
    fields: [
      { key: "showMemberNames", label: "Member Names" },
      { key: "showMemberStatus", label: "Status" },
      { key: "showMemberNumber", label: "Member Number" },
      { key: "showHasPhoto", label: "Has Photo" },
      { key: "showMemberEmails", label: "Email Address" },
      { key: "showMemberPhones", label: "Phone Numbers" },
      { key: "showMemberAddresses", label: "Addresses" },
      { key: "showMemberDOB", label: "Date of Birth" },
      { key: "showMemberAge", label: "Age" },
      { key: "showJoinDate", label: "Join/Start Date" },
      { key: "showEmergencyContacts", label: "Emergency Contacts" },
      { key: "showMedicalNotes", label: "Medical Notes" },
      { key: "showWaiverStatus", label: "Waiver Status" },
    ],
  },
  {
    // Renamed per Cruz -- style comes first, ranks second, both in
    // the section title and in the modal layout. The Style subsection
    // (selectedStylesForRank checkboxes) renders above the Ranks
    // subsection; see the "Styles & Belt Ranks" branch in the
    // COLUMN_FIELDS render block.
    name: "Styles & Belt Ranks",
    fields: [
      { key: "showRankByStyle", label: "Current Rank" },
      { key: "showNextRankByStyle", label: "Next Rank" },
      { key: "showBeltSizeByStyle", label: "Belt Size" },
      { key: "showLatestPromotion", label: "Latest Promotion" },
      { key: "showPromotionEligible", label: "Promotion Eligible" },
    ],
  },
  {
    name: "Membership Info",
    fields: [
      { key: "showMembershipTypes", label: "Membership Type" },
      { key: "showMembershipPlans", label: "Membership Plan" },
      { key: "showMonthlyPayments", label: "Monthly Payment" },
      { key: "showOutstandingBalance", label: "Outstanding Balance" },
      { key: "showNextPaymentDate", label: "Next Payment Date" },
      { key: "showLastPaymentDate", label: "Last Payment Date" },
      { key: "showAutoRenewStatus", label: "Auto-Renew Status" },
      { key: "showMembershipExpiring", label: "Expiration Date" },
    ],
  },
  {
    name: "Attendance Counts",
    fields: [
      { key: "showTotalClassCount", label: "Total Classes" },
    ],
    hasClassTypeSelector: true, // Shows dynamic class type checkboxes
  },
];

// STATISTICS FIELDS - Summary stats and charts (not per-member columns)
const STATISTICS_FIELDS = [
  {
    name: "Membership Statistics",
    fields: [
      { key: "showTotalMembers", label: "Total Members Count" },
      { key: "showNewMembers", label: "New Members (Period)" },
      { key: "showCanceledMembers", label: "Canceled Members" },
      { key: "showStatusDistribution", label: "Status Distribution Chart" },
      { key: "showMembershipPlanDistribution", label: "Membership Plans Breakdown" },
      { key: "showMembershipTypeDistribution", label: "Membership Types Breakdown" },
    ],
  },
  {
    name: "Style & Rank Statistics",
    fields: [
      { key: "showStyleBreakdown", label: "Style Breakdown" },
      // Renders as a table, not a chart -- old label lied.
      { key: "showRankDistribution", label: "Rank Distribution" },
      { key: "showBeltOrderRoster", label: "Belt Order Tally" },
      { key: "showUpcomingPromotions", label: "Upcoming Promotions" },
    ],
  },
  {
    name: "Attendance Statistics",
    fields: [
      { key: "showTotalCheckIns", label: "Check-Ins" },
      { key: "showAvgDailyCheckIns", label: "Avg Daily Check-Ins" },
      { key: "showUniqueAttendees", label: "Unique Attendees" },
      { key: "showTopAttendees", label: "Top Attendees" },
      { key: "showAttendanceByDay", label: "Attendance by Day" },
      { key: "showAttendanceByClass", label: "Attendance by Class" },
      { key: "showAttendanceByStyle", label: "Attendance by Style" },
      { key: "showNoShowMembers", label: "No-Show Members" },
      { key: "showAttendanceTrends", label: "Attendance Trends" },
    ],
  },
  {
    name: "Revenue & Sales",
    fields: [
      { key: "showTotalRevenue", label: "Total Revenue" },
      { key: "showAvgTransaction", label: "Avg Transaction Value" },
      { key: "showTransactionCount", label: "Transaction Count" },
      // Per-item-type tiles -- each independently toggleable.
      // "Regardless of where sold" means POS-rung + portal-sold +
      // recurring auto-bills all fold into the same bucket.
      { key: "showRevMemberships", label: "Memberships Revenue (all)" },
      { key: "showRevProducts", label: "Products Revenue (all)" },
      { key: "showRevServices", label: "Services Revenue" },
      { key: "showRevPromotions", label: "Promotions Revenue" },
      { key: "showRevBundles", label: "Bundles Revenue" },
      { key: "showRevGiftCards", label: "Gift Certificates Revenue" },
      { key: "showRevCredit", label: "Credit Applied Revenue" },
      // Per-source tiles -- where the sale originated.
      { key: "showRevPosAdmin", label: "POS Revenue (admin-rung)" },
      { key: "showRevMemberPortal", label: "Member Portal Revenue" },
      { key: "showTopProducts", label: "Top Products" },
      { key: "showSalesByCategory", label: "Sales by Category (chart)" },
      // Purchase columns land on the Member List (not a separate
      // log). Each toggles one column of the members table with the
      // member's rolled-up purchases in the report's date range.
      { key: "showSalesLogItem", label: "Member List · Purchases (column)" },
      { key: "showSalesLogType", label: "Member List · Purchase Types (column)" },
      { key: "showSalesLogAmount", label: "Member List · Total Spent (column)" },
      { key: "showSalesLogDate", label: "Member List · Purchase Date (column)" },
      { key: "showNonMemberSales", label: "Member List · Include Walk-in Sales" },
      { key: "showRefunds", label: "Refunds" },
      { key: "showRevenueTrend", label: "Revenue Trend (chart)" },
      // Legacy keys kept for backwards-compat with saved report
      // configs so existing toggles don't disappear. Deprecated in
      // favor of the individual per-type toggles above.
      { key: "showMembershipRevenue", label: "Membership Revenue (legacy)" },
      { key: "showPosRevenue", label: "POS Revenue (legacy)" },
    ],
  },
  {
    name: "Payments",
    fields: [
      { key: "showMonthlyPayments", label: "Monthly Payments" },
      { key: "showFailedPayments", label: "Failed Payments" },
      { key: "showPendingPayments", label: "Pending Payments" },
      { key: "showPaymentHistory", label: "Payment History" },
      { key: "showTrialMembers", label: "Trial Members" },
    ],
  },
  {
    name: "Classes & Programs",
    fields: [
      { key: "showClassSchedule", label: "Class Schedule" },
      { key: "showClassAttendance", label: "Class Attendance" },
      { key: "showPopularClasses", label: "Popular Classes" },
      { key: "showClassCapacity", label: "Class Capacity" },
      { key: "showProgramEnrollment", label: "Program Enrollment" },
    ],
  },
  {
    name: "Retention & Growth",
    fields: [
      { key: "showRetentionRate", label: "Retention Rate" },
      { key: "showChurnRate", label: "Churn Rate" },
      { key: "showNetGrowth", label: "Net Growth" },
      { key: "showMemberLifetime", label: "Avg Member Lifetime" },
      { key: "showReactivatedMembers", label: "Reactivated Members" },
    ],
  },
];


type MembershipSummary = {
  totalMembers: number;
  activeMembers: number;
  prospects: number;
  inactiveMembers: number;
  bannedMembers: number;
  canceledMembers: number;
  coaches: number;
  parents: number;
  newMembersThisPeriod: number;
  canceledThisPeriod: number;
  membersList: any[];
  styleBreakdown: { style: string; count: number }[];
  rankDistribution: { rank: string; style: string; count: number }[];
  membershipPlanBreakdown: { plan: string; count: number }[];
  membershipTypeBreakdown: { type: string; count: number }[];
};

type AttendanceSummary = {
  totalCheckIns: number;
  dailyCheckIns: number;
  weeklyCheckIns: number;
  monthlyCheckIns: number;
  yearlyCheckIns: number;
  avgDailyCheckIns: number;
  uniqueAttendees: number;
  topAttendees: { name: string; count: number }[];
  attendanceByDay: { day: string; count: number }[];
  attendanceByClass: { className: string; count: number }[];
  attendanceByStyle: { style: string; count: number }[];
  noShowMembers: { name: string; lastAttendance: string }[];
};

type RevenueSummary = {
  totalRevenue: number;
  // Revenue split by ITEM TYPE across BOTH POS line items AND paid
  // invoices (recurring-membership auto-bills). Keys are the POS
  // line-item types: membership, product, promotion, service,
  // bundle, credit, gift. Auto-billed invoice amounts fold into
  // "membership" -- those are always recurring-membership charges.
  // Replaces the old membershipRevenue / posRevenue split which
  // classified by SOURCE (invoice vs POS) and misled admins whose
  // membership sales flow through POS.
  revenueByType: Record<string, number>;
  // Revenue split by ORIGIN. Auto-billed invoices roll into the
  // "auto" bucket alongside the transaction sources.
  //   staff  = POS panel (admin rang it up)
  //   portal = member self-checkout via the portal store
  //   auto   = Stripe off-session auto-billing invoices
  revenueBySource: { staff: number; portal: number; auto: number };
  // Per-line-item sales log for the reporting period. Rolled up
  // per-member into columns on the members list -- see the
  // salesItems / salesTypes / salesAmount columns and the render
  // path that builds a purchasesByMember map from these rows.
  salesLog: { date: string; memberId: string | null; memberName: string; itemName: string; type: string; amountCents: number }[];
  avgTransactionValue: number;
  transactionCount: number;
  topProducts: { name: string; revenue: number; quantity: number }[];
  salesByCategory: { category: string; revenue: number }[];
  refunds: number;
  outstandingBalance: number;
  monthlyPosRevenue: Record<string, number>;
  monthlyMembershipRevenue: Record<string, number>;
};

type PaymentSummary = {
  monthlyPayments: number;
  failedPayments: { memberName: string; amount: number; date: string }[];
  pendingPayments: { memberName: string; amount: number; dueDate: string }[];
  expiringMemberships: { memberName: string; expiryDate: string; plan: string }[];
};

// Base column identifiers for the member list table
type BaseColumnId = "firstName" | "lastName" | "status" | "memberNumber" | "hasPhoto" | "email" | "phone" | "address" | "dateOfBirth" | "age" | "emergencyContact" | "style" | "rank" | "nextRank" | "latestPromotion" | "coach" | "promotionEligible" | "joinDate" | "waiver" | "membershipType" | "membershipPlan" | "monthlyPayment" | "outstandingBalance" | "nextPaymentDate" | "lastPaymentDate" | "autoRenew" | "expirationDate" | "totalClasses" | "salesItems" | "salesTypes" | "salesAmount" | "salesDate";

// Column ID can be a base column, a class type column, or one of the
// per-style extras (current rank / belt size / belt text / next rank).
type ColumnId =
  | BaseColumnId
  | `classType:${string}`
  | `styleRank:${string}`
  | `styleBeltSize:${string}`
  | `styleBeltText:${string}`
  | `styleCoach:${string}`
  | `styleNextRank:${string}`;

// Base columns kept left-aligned: the whole Member Details block plus
// Membership Plan (plan names are long and read better anchored to the
// left edge). Everything else -- belt ranks, other membership metadata,
// attendance, per-style + class-type columns -- centers.
const MEMBER_DETAIL_COLUMNS = new Set<string>([
  "firstName",
  "lastName",
  "status",
  "memberNumber",
  "hasPhoto",
  "email",
  "phone",
  "address",
  "dateOfBirth",
  "age",
  "emergencyContact",
  "joinDate",
  "waiver",
  "membershipPlan",
]);

// Default column order (base columns only - class type columns are appended dynamically)
const DEFAULT_COLUMN_ORDER: BaseColumnId[] = [
  "firstName",
  "lastName",
  "status",
  "memberNumber",
  "hasPhoto",
  "email",
  "phone",
  "address",
  "dateOfBirth",
  "age",
  "emergencyContact",
  "style",
  "rank",
  "nextRank",
  "latestPromotion",
  "coach",
  "promotionEligible",
  "joinDate",
  "waiver",
  "membershipType",
  "membershipPlan",
  "monthlyPayment",
  "outstandingBalance",
  "nextPaymentDate",
  "lastPaymentDate",
  "autoRenew",
  "expirationDate",
  "totalClasses",
  "salesItems",
  "salesTypes",
  "salesAmount",
  "salesDate",
];

// Column display names for base columns
const COLUMN_LABELS: Record<BaseColumnId, string> = {
  firstName: "First Name",
  lastName: "Last Name",
  status: "Status",
  memberNumber: "Member #",
  hasPhoto: "Has Photo",
  email: "Email",
  phone: "Phone",
  address: "Address",
  dateOfBirth: "Date of Birth",
  age: "Age",
  emergencyContact: "Emergency Contact",
  style: "Style",
  rank: "Rank",
  nextRank: "Next Rank",
  latestPromotion: "Latest Promotion",
  coach: "Coach",
  promotionEligible: "Promotion Eligible",
  joinDate: "Joined",
  waiver: "Waiver",
  membershipType: "Membership Type",
  membershipPlan: "Membership Plan",
  monthlyPayment: "Monthly Payment",
  outstandingBalance: "Outstanding Balance",
  nextPaymentDate: "Next Payment",
  lastPaymentDate: "Last Payment",
  autoRenew: "Auto-Renew",
  expirationDate: "Expiration",
  totalClasses: "Total Classes",
  salesItems: "Purchase",
  salesTypes: "Purchase Type",
  salesAmount: "Purchase Price",
  salesDate: "Purchase Date",
};

// Member-detail formatters shared by the table, sort and CSV export.
function formatMemberAddress(m: any): string {
  const cityState = [m?.city, m?.state].filter(Boolean).join(", ");
  const tail = [cityState, m?.zipCode].filter(Boolean).join(" ");
  return [m?.address, tail].filter(Boolean).join(", ");
}

// DOB is stored as a DateTime at midnight UTC; read the UTC parts so
// it doesn't shift a day back in US timezones.
function formatMemberDOB(m: any): string {
  if (!m?.dateOfBirth) return "";
  const d = new Date(m.dateOfBirth);
  if (isNaN(d.getTime())) return "";
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
}

function computeMemberAge(m: any): number | null {
  if (!m?.dateOfBirth) return null;
  const d = new Date(m.dateOfBirth);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getUTCFullYear();
  const beforeBirthday =
    now.getMonth() < d.getUTCMonth() ||
    (now.getMonth() === d.getUTCMonth() && now.getDate() < d.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

function formatEmergencyContact(m: any): string {
  return [m?.emergencyContactName, m?.emergencyContactPhone].filter(Boolean).join(" — ");
}

// Helper to check if a column is a class type column
function isClassTypeColumn(colId: ColumnId): colId is `classType:${string}` {
  return colId.startsWith("classType:");
}

// Helper to extract class type name from column ID
function getClassTypeName(colId: ColumnId): string {
  return colId.replace("classType:", "");
}

// Helper to check if a column is a style rank column
function isStyleBeltSizeColumn(colId: ColumnId): colId is `styleBeltSize:${string}` {
  return colId.startsWith("styleBeltSize:");
}

function getStyleBeltSizeName(colId: ColumnId): string {
  return colId.replace("styleBeltSize:", "");
}

function isStyleBeltTextColumn(colId: ColumnId): colId is `styleBeltText:${string}` {
  return colId.startsWith("styleBeltText:");
}

function getStyleBeltTextName(colId: ColumnId): string {
  return colId.replace("styleBeltText:", "");
}

function isStyleCoachColumn(colId: ColumnId): colId is `styleCoach:${string}` {
  return colId.startsWith("styleCoach:");
}

function getStyleCoachName(colId: ColumnId): string {
  return colId.replace("styleCoach:", "");
}

function isStyleNextRankColumn(colId: ColumnId): colId is `styleNextRank:${string}` {
  return colId.startsWith("styleNextRank:");
}

function getStyleNextRankName(colId: ColumnId): string {
  return colId.replace("styleNextRank:", "");
}

function isStyleRankColumn(colId: ColumnId): colId is `styleRank:${string}` {
  return colId.startsWith("styleRank:");
}

// Helper to extract style name from style rank column ID
function getStyleRankName(colId: ColumnId): string {
  return colId.replace("styleRank:", "");
}

// Compute the "next rank" in a member's primary style from that
// style's beltConfig progression. Returns "" when the member is at
// the top rank, missing a style, or the style has no beltConfig. Used
// by the standalone "Next Rank" column (the per-style variant has
// its own inline logic below).
type AvailableStyleForNextRank = {
  name: string;
  beltConfig?: string | null;
  ranks?: Array<{ name: string; order: number }>;
};
function computeNextRankFromPrimary(
  m: { primaryStyle?: string | null; rank?: string | null },
  availableStyles: AvailableStyleForNextRank[],
): string {
  const styleName = m.primaryStyle;
  const currentRank = m.rank;
  if (!styleName || !currentRank) return "";
  const styleDef = availableStyles.find(
    (s) => s.name.toLowerCase() === styleName.toLowerCase(),
  );
  if (!styleDef) return "";
  let progression: Array<{ name: string; order: number }> = [];
  if (styleDef.beltConfig) {
    try {
      const parsed = JSON.parse(styleDef.beltConfig);
      if (Array.isArray(parsed?.ranks)) {
        progression = [...parsed.ranks].sort(
          (a: { order?: number }, b: { order?: number }) => (a.order ?? 0) - (b.order ?? 0),
        );
      }
    } catch { /* ignore */ }
  }
  if (progression.length === 0 && styleDef.ranks) {
    progression = [...styleDef.ranks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  const idx = progression.findIndex((r) => r.name.toLowerCase() === currentRank.toLowerCase());
  if (idx < 0 || idx >= progression.length - 1) return "";
  return progression[idx + 1].name;
}

// Pick the most recent lastPromotionDate across every style listed in
// the member's stylesNotes JSON. Returns the timestamp (0 when the
// member has no promotions recorded, so no-promotion rows sort to the
// bottom in ascending order). Consumers wanting a display string call
// computeLatestPromotion.
// Set of the member's currently-ACTIVE style names, lowercased.
// Source of truth is stylesNotes[].active -- the placard's "Mark
// Active / Mark Inactive" toggle writes here. `primaryStyle` is
// only used as a legacy fallback when stylesNotes is missing or
// unparseable (older imports); once a member has proper stylesNotes,
// an inactive style must NEVER leak back in through primaryStyle,
// otherwise a member who quit Hawaiian Kempo still shows on the
// Hawaiian Kempo report.
function getMemberActiveStyleNames(
  m: { primaryStyle?: string | null; stylesNotes?: string | null },
): Set<string> {
  const out = new Set<string>();
  let sawStylesNotes = false;
  if (m.stylesNotes) {
    try {
      const arr = JSON.parse(m.stylesNotes);
      if (Array.isArray(arr)) {
        sawStylesNotes = true;
        for (const s of arr as Array<{ name?: string; active?: boolean }>) {
          if (s?.name && s.active !== false) {
            out.add(String(s.name).toLowerCase());
          }
        }
      }
    } catch { /* ignore -- treat as legacy */ }
  }
  if (!sawStylesNotes && m.primaryStyle) {
    out.add(m.primaryStyle.toLowerCase());
  }
  return out;
}

function latestPromotionTime(m: { stylesNotes?: string | null }): number {
  if (!m.stylesNotes) return 0;
  try {
    const arr = JSON.parse(m.stylesNotes);
    if (!Array.isArray(arr)) return 0;
    let latest = 0;
    for (const s of arr as Array<{ lastPromotionDate?: string | null }>) {
      if (!s?.lastPromotionDate) continue;
      const t = new Date(s.lastPromotionDate).getTime();
      if (!Number.isNaN(t) && t > latest) latest = t;
    }
    return latest;
  } catch {
    return 0;
  }
}
function computeLatestPromotion(m: { stylesNotes?: string | null }): string {
  // Pull the raw YMD string out of stylesNotes (not the UTC-shifted
  // number `latestPromotionTime` returns) so the display is stable
  // across timezones -- otherwise "2026-08-01" would render as
  // "7/31/2026" for viewers west of UTC.
  if (!m.stylesNotes) return "";
  try {
    const arr = JSON.parse(m.stylesNotes);
    if (!Array.isArray(arr)) return "";
    let latestYmd = "";
    for (const s of arr as Array<{ lastPromotionDate?: string | null }>) {
      if (!s?.lastPromotionDate) continue;
      const ymd = String(s.lastPromotionDate).split("T")[0];
      if (ymd > latestYmd) latestYmd = ymd;
    }
    return latestYmd ? formatDateDisplay(latestYmd) : "";
  } catch {
    return "";
  }
}

// Coach recorded on the member's PRIMARY style entry (matches how
// the placard dropdown saves it). Falls back to the first non-empty
// coach across other styles so a member with a primary style that
// has no coach set still shows something instead of an empty cell.
function computeCoachFromPrimary(m: { primaryStyle?: string | null; stylesNotes?: string | null }): string {
  if (!m.stylesNotes) return "";
  try {
    const arr = JSON.parse(m.stylesNotes);
    if (!Array.isArray(arr)) return "";
    const primaryName = (m.primaryStyle || "").toLowerCase();
    if (primaryName) {
      const primaryEntry = (arr as Array<{ name?: string; coach?: string | null }>)
        .find((s) => (s?.name || "").toLowerCase() === primaryName);
      if (primaryEntry?.coach) return String(primaryEntry.coach);
    }
    for (const s of arr as Array<{ coach?: string | null }>) {
      if (s?.coach) return String(s.coach);
    }
    return "";
  } catch {
    return "";
  }
}
// Look up the coach on a member's entry for a specific style.
// Empty string when the style isn't enrolled or has no coach set.
function coachForStyle(m: { stylesNotes?: string | null }, styleName: string): string {
  if (!m.stylesNotes) return "";
  try {
    const arr = JSON.parse(m.stylesNotes);
    if (!Array.isArray(arr)) return "";
    const target = styleName.toLowerCase();
    const entry = (arr as Array<{ name?: string; coach?: string | null }>)
      .find((s) => (s?.name || "").toLowerCase() === target);
    return entry?.coach ? String(entry.coach) : "";
  } catch {
    return "";
  }
}

type ReportConfig = {
  id: string;
  name: string;
  description: string;
  type: ReportType;
  enabled: boolean;
  dateRange: ReportDateRange;
  customStartDate?: string;
  customEndDate?: string;
  fields: ReportDataFields;
  selectedStylesForRank?: string[]; // Styles to show rank columns for in member list
  filterByStyles?: string[]; // Filter members by styles (empty = all styles)
  filterByRanks?: string[]; // Filter members by belt ranks (empty = all ranks)
  filterByMembershipTypes?: string[]; // Filter members by membership types (empty = all)
  filterByMembershipPlans?: string[]; // Filter members by membership plans (empty = all)
  // Coach names to include (matched against any style's `coach` value
  // in stylesNotes). Empty / undefined means "all coaches / no filter".
  // Special value "No Coach" targets members with no coach set on any
  // style, mirroring the "No Membership" convention above.
  filterByCoaches?: string[];
  // TestingEvent ids. When set, only members signed up for one of
  // these tests are included, and the Belt Order Tally counts the rank
  // they're testing FOR instead of their current rank.
  filterByTestingEvents?: string[];
  selectedClassTypes?: string[]; // Class types to show as columns (e.g., ["Regular", "Sparring"])
  columnOrder?: ColumnId[]; // Order of columns in the member list table
};

// Base filters: Active, Prospects, Inactive
const BASE_FILTERS = {
  showActiveMembers: true,
  showProspects: true,
  showInactiveMembers: true,
  showBannedMembers: false,
  showCoaches: false,
  showParents: false,
};

const DEFAULT_REPORTS: ReportConfig[] = [
  {
    id: "recurring",
    name: "Monthly Payments",
    description: "All upcoming monthly payments, soonest first",
    type: "recurring",
    enabled: true,
    dateRange: "month",
    fields: {
      ...DEFAULT_FIELDS,
      ...BASE_FILTERS,
      // Show the member list itself
      showMemberNames: true,
      // Member list columns we want shown
      showMembershipPlans: true,
      showMonthlyPayments: true,
      showNextPaymentDate: true,
      // Hide all stats blocks — this report is a flat list with a total
      showTotalMembers: false,
      showActiveMembers: true,
      showProspects: false,
      showInactiveMembers: false,
      showNewMembers: false,
      showCanceledMembers: false,
      showStatusDistribution: false,
      showMembershipPlanDistribution: false,
      showMembershipTypeDistribution: false,
      showTotalCheckIns: false,
      showAvgDailyCheckIns: false,
      showUniqueAttendees: false,
      showTopAttendees: false,
      showAttendanceByDay: false,
      showTotalRevenue: false,
      showMembershipRevenue: false,
      showPosRevenue: false,
      showAvgTransaction: false,
      showTransactionCount: false,
      showTopProducts: false,
      showRetentionRate: false,
      showNetGrowth: false,
    },
    columnOrder: [
      "firstName",
      "lastName",
      "status",
      "membershipPlan",
      "monthlyPayment",
      "nextPaymentDate",
    ],
  },
  {
    id: "membership",
    name: "Membership Summary",
    description: "Overview of member counts, status distribution, and growth",
    type: "membership",
    enabled: true,
    dateRange: "month",
    fields: {
      ...DEFAULT_FIELDS,
      ...BASE_FILTERS,
      // Membership-specific stats
      showTotalMembers: true,
      showNewMembers: true,
      showCanceledMembers: true,
      showStatusDistribution: true,
      showMembershipPlanDistribution: true,
      showMembershipTypeDistribution: true,
      // Disable non-membership stats
      showTotalCheckIns: false,
      showAvgDailyCheckIns: false,
      showUniqueAttendees: false,
      showTopAttendees: false,
      showAttendanceByDay: false,
      showTotalRevenue: false,
      showMembershipRevenue: false,
      showPosRevenue: false,
      showAvgTransaction: false,
      showTransactionCount: false,
      showTopProducts: false,
      showRetentionRate: false,
      showNetGrowth: false,
    },
  },
  {
    id: "attendance",
    name: "Attendance Report",
    description: "Check-in statistics, attendance trends, and top attendees",
    type: "attendance",
    enabled: true,
    dateRange: "month",
    fields: {
      ...DEFAULT_FIELDS,
      ...BASE_FILTERS,
      // Attendance-specific stats
      showTotalCheckIns: true,
      showAvgDailyCheckIns: true,
      showUniqueAttendees: true,
      showTopAttendees: true,
      showAttendanceByDay: true,
      showAttendanceByClass: true,
      showAttendanceByStyle: true,
      showNoShowMembers: true,
      // Disable non-attendance stats
      showTotalMembers: false,
      showNewMembers: false,
      showCanceledMembers: false,
      showStatusDistribution: false,
      showTotalRevenue: false,
      showMembershipRevenue: false,
      showPosRevenue: false,
      showAvgTransaction: false,
      showTransactionCount: false,
      showTopProducts: false,
      showRetentionRate: false,
      showNetGrowth: false,
    },
  },
  {
    id: "revenue",
    name: "Revenue Report",
    description: "Financial summary including POS sales and membership fees",
    type: "revenue",
    enabled: true,
    dateRange: "month",
    fields: {
      ...DEFAULT_FIELDS,
      ...BASE_FILTERS,
      // Revenue-specific stats
      showTotalRevenue: true,
      showMembershipRevenue: true,
      showPosRevenue: true,
      showAvgTransaction: true,
      showTransactionCount: true,
      showTopProducts: true,
      showSalesByCategory: true,
      // Disable non-revenue stats
      showTotalMembers: false,
      showNewMembers: false,
      showCanceledMembers: false,
      showStatusDistribution: false,
      showTotalCheckIns: false,
      showAvgDailyCheckIns: false,
      showUniqueAttendees: false,
      showTopAttendees: false,
      showAttendanceByDay: false,
      showRetentionRate: false,
      showNetGrowth: false,
    },
  },
  {
    id: "retention",
    name: "Member Retention",
    description: "New signups, cancellations, and retention rate",
    type: "retention",
    enabled: true,
    dateRange: "quarter",
    fields: {
      ...DEFAULT_FIELDS,
      ...BASE_FILTERS,
      // Retention-specific stats
      showRetentionRate: true,
      showChurnRate: true,
      showNetGrowth: true,
      showNewMembers: true,
      showCanceledMembers: true,
      showReactivatedMembers: true,
      // Disable non-retention stats
      showTotalMembers: false,
      showStatusDistribution: false,
      showTotalCheckIns: false,
      showAvgDailyCheckIns: false,
      showUniqueAttendees: false,
      showTopAttendees: false,
      showAttendanceByDay: false,
      showTotalRevenue: false,
      showMembershipRevenue: false,
      showPosRevenue: false,
      showAvgTransaction: false,
      showTransactionCount: false,
      showTopProducts: false,
    },
  },
  {
    // Built-in belt order sheet (Belt | Size | Count). Renders its own
    // panel with simple choices instead of the field-driven report body.
    id: "belt-order",
    name: "Belt Order",
    description: "How many of each belt and size to order, from a testing event or a style",
    type: "beltOrder",
    enabled: true,
    dateRange: "year", // unused -- the panel has its own choices
    fields: { ...DEFAULT_FIELDS },
  },
  {
    // Built-in inventory sheet: every POS item / variant with type,
    // cost and price. Own panel, like Belt Order.
    id: "inventory",
    name: "Inventory",
    description: "Every store item and variant with type, quantity, cost and price",
    type: "inventory",
    enabled: true,
    dateRange: "year", // unused -- inventory is a point-in-time snapshot
    fields: { ...DEFAULT_FIELDS },
  },
];

const STORAGE_KEY = "reports.config";

export default function ReportsPage() {
  const searchParams = useSearchParams();
  const tabFromUrl = searchParams.get("tab");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reportConfigs, setReportConfigs] = useState<ReportConfig[]>(DEFAULT_REPORTS);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [editingReport, setEditingReport] = useState<string | null>(null);
  const [editingConfig, setEditingConfig] = useState<ReportConfig | null>(null); // Temp state for editing
  const [expandedFilterCategories, setExpandedFilterCategories] = useState<Set<string>>(new Set()); // Track expanded filter categories
  const [showManageModal, setShowManageModal] = useState(false);
  const [initialTabSet, setInitialTabSet] = useState(false);
  const [hasLoadedFromStorage, setHasLoadedFromStorage] = useState(false);

  const [membershipData, setMembershipData] = useState<MembershipSummary | null>(null);
  const [attendanceData, setAttendanceData] = useState<AttendanceSummary | null>(null);
  const [revenueData, setRevenueData] = useState<RevenueSummary | null>(null);
  // Full POS-transaction dump for the tenant. Kept as-is so the
  // Member List purchase columns can filter to the ACTIVE report's
  // date range on render (rather than being locked to whatever
  // revenue-type report's range the initial revenue fetch used).
  const [allPosTransactions, setAllPosTransactions] = useState<any[]>([]);
  // Paid invoices for recurring auto-billing. Kept separately from
  // allPosTransactions because auto-billed cycles live on the Invoice
  // table (handlePaymentSucceeded just flips status to PAID -- no
  // POSTransaction is created), so the sales log has to read both
  // sources to show recurring charges alongside point-of-sale ones.
  const [allPaidInvoices, setAllPaidInvoices] = useState<any[]>([]);
  const [paymentData, setPaymentData] = useState<PaymentSummary | null>(null);
  const [availableStyles, setAvailableStyles] = useState<{
    id: string;
    name: string;
    // Optional short name from the Style form -- surfaces in per-style
    // report column headers ("Kempo" instead of "Hawaiian Kempo - Adult").
    shortName?: string | null;
    beltConfig?: string | null;
    ranks?: Array<{ id: string; name: string; order: number }>;
  }[]>([]);
  const [availableRanks, setAvailableRanks] = useState<{ id: string; name: string; styleId: string; styleName: string; order: number }[]>([]);
  const [availableClassTypes, setAvailableClassTypes] = useState<string[]>([]);
  // Global (tenant-scoped) map of class-type name -> short "Class ID"
  // label shown in per-class-type column headers. Persisted via the
  // Settings KV table under key "class_type_aliases" so every report
  // shares one canonical short label per class type.
  const [classTypeAliases, setClassTypeAliases] = useState<Record<string, string>>({});
  const [availableMembershipTypes, setAvailableMembershipTypes] = useState<{ id: string; name: string }[]>([]);
  const [availableMembershipPlans, setAvailableMembershipPlans] = useState<{ id: string; name: string }[]>([]);
  // Testing events (roster only) for the Testing Event Filter + the
  // belt-order-by-test tally.
  type ReportTestingEvent = {
    id: string;
    name: string;
    date: string;
    endDate: string | null;
    status: string;
    styleName: string;
    styleNames: string | null;
    participants: Array<{ memberId: string; currentRank: string | null; testingForRank: string | null; status: string }>;
  };
  const [availableTestingEvents, setAvailableTestingEvents] = useState<ReportTestingEvent[]>([]);
  useEffect(() => {
    fetch("/api/testing?lite=1")
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .then((d) => setAvailableTestingEvents(d.events || []))
      .catch(() => {});
  }, []);

  // Map<memberId, "Style1, Style2"> of members currently promotion-
  // eligible (from /api/promotions/eligible). Powers the optional
  // Promotion Eligible column. Missing memberId => not eligible.
  const [eligibleByMember, setEligibleByMember] = useState<Map<string, string>>(new Map());
  // One-shot fetch on mount. Lightweight enough to run alongside the
  // main dashboard-data load without gating on it.
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/promotions/eligible");
        if (!res.ok) return;
        const data = await res.json();
        const map = new Map<string, string[]>();
        for (const row of (data.promotions || []) as Array<{ memberId: string; styleName: string; allRequirementsMet: boolean }>) {
          if (!row.allRequirementsMet) continue;
          const cur = map.get(row.memberId) || [];
          cur.push(row.styleName);
          map.set(row.memberId, cur);
        }
        const collapsed = new Map<string, string>();
        for (const [id, styles] of map.entries()) collapsed.set(id, styles.join(", "));
        setEligibleByMember(collapsed);
      } catch { /* silent — column just stays empty */ }
    })();
  }, []);

  // Pagination state
  const [membersPerPage, setMembersPerPage] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Sorting state for member list
  const [sortColumn, setSortColumn] = useState<ColumnId | null>(null);
  const [sortAscending, setSortAscending] = useState<boolean>(true);

  function handleColumnSort(colId: ColumnId) {
    if (sortColumn === colId) {
      // Toggle direction
      setSortAscending(!sortAscending);
    } else {
      // New column, start ascending
      setSortColumn(colId);
      setSortAscending(true);
    }
    // Reset to first page when sorting changes
    setCurrentPage(1);
  }

  // Drag and drop state for column reordering
  const [draggingColumn, setDraggingColumn] = useState<ColumnId | null>(null);

  function handleDragStart(colId: ColumnId) {
    setDraggingColumn(colId);
  }

  function handleDrop(targetColId: ColumnId) {
    if (!draggingColumn || draggingColumn === targetColId || !activeTab) return;

    const activeReport = reportConfigs.find((r) => r.id === activeTab);
    if (!activeReport) return;

    // Build the full list of available columns including class type and style rank columns
    const classTypeColumns: ColumnId[] = (activeReport.selectedClassTypes || []).map(
      (ct) => `classType:${ct}` as ColumnId
    );
    const styleRankColumns: ColumnId[] = activeReport.fields.showRankByStyle
      ? (activeReport.selectedStylesForRank || []).map((style) => `styleRank:${style}` as ColumnId)
      : [];
    const styleBeltSizeColumns: ColumnId[] = activeReport.fields.showBeltSizeByStyle
      ? (activeReport.selectedStylesForRank || []).map((style) => `styleBeltSize:${style}` as ColumnId)
      : [];
    // Belt Text + per-style Coach retired for good (not re-added when
    // Cruz reshaped the Ranks subsection). Leave the ColumnId variants
    // so legacy columnOrder arrays still parse.
    const styleBeltTextColumns: ColumnId[] = [];
    const styleCoachColumns: ColumnId[] = [];
    const styleNextRankColumns: ColumnId[] = activeReport.fields.showNextRankByStyle
      ? (activeReport.selectedStylesForRank || []).map(
          (style) => `styleNextRank:${style}` as ColumnId
        )
      : [];
    const allBaseColumns: ColumnId[] = [...DEFAULT_COLUMN_ORDER];
    const allColumns: ColumnId[] = [
      ...allBaseColumns,
      ...styleRankColumns,
      ...styleBeltSizeColumns,
      ...styleBeltTextColumns,
      ...styleCoachColumns,
      ...styleNextRankColumns,
      ...classTypeColumns,
    ];

    // Get saved column order, filter to valid columns, then append missing ones
    const savedOrder = activeReport.columnOrder || [];
    const currentOrder: ColumnId[] = [
      ...savedOrder.filter((col) => allColumns.includes(col)),
      ...allColumns.filter((col) => !savedOrder.includes(col))
    ];

    const fromIndex = currentOrder.indexOf(draggingColumn);
    const toIndex = currentOrder.indexOf(targetColId);

    if (fromIndex === -1 || toIndex === -1) return;

    const newOrder = [...currentOrder];
    newOrder.splice(fromIndex, 1);
    newOrder.splice(toIndex, 0, draggingColumn);

    // Update the report config with new column order
    setReportConfigs((prev) =>
      prev.map((r) =>
        r.id === activeTab ? { ...r, columnOrder: newOrder } : r
      )
    );

    setDraggingColumn(null);
  }

  // Reset page to 1 when switching reports
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab]);

  const enabledReports = reportConfigs.filter((r) => r.enabled);

  // Set active tab from URL parameter or default to first enabled report.
  //
  // Fallback for a disabled activeTab lives OUTSIDE the initialTabSet
  // guard so it runs any time enabledReports changes -- e.g. the user
  // unchecks the currently-viewed report in Manage Reports. Previously
  // this branch was gated to the first mount only, so unchecking the
  // active report left it stuck on screen with no way to hop off (or,
  // worse, made the page look like it hard-defaults to whichever
  // report happened to sit first in DEFAULT_REPORTS regardless of the
  // user's own enabled set).
  useEffect(() => {
    if (tabFromUrl && enabledReports.find((r) => r.id === tabFromUrl)) {
      if (activeTab !== tabFromUrl) setActiveTab(tabFromUrl);
      setInitialTabSet(true);
      return;
    }
    if (!initialTabSet && activeTab === null && enabledReports.length > 0) {
      setActiveTab(enabledReports[0].id);
      setInitialTabSet(true);
      return;
    }
    if (activeTab && !enabledReports.find((r) => r.id === activeTab)) {
      setActiveTab(enabledReports[0]?.id || null);
    }
  }, [enabledReports, activeTab, tabFromUrl, initialTabSet]);

  // Load saved configs from the server on mount. Falls back to a
  // one-time migration from localStorage so reports built on the old
  // client-only storage carry over to the new tenant-wide store the
  // first time this device loads /reports after the upgrade.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/reports");
        if (!res.ok) throw new Error(`server ${res.status}`);
        const data = await res.json();
        const serverConfigs: ReportConfig[] = (data.reports || []).map((r: { config: unknown }) => {
          const c = (r.config as Partial<ReportConfig>) || {};
          return {
            ...c,
            fields: { ...DEFAULT_FIELDS, ...(c.fields || {}) },
          } as ReportConfig;
        });

        // One-time localStorage -> server migration. Only runs when the
        // server has nothing yet AND localStorage has something -- so a
        // reset from another device can't come back on next login.
        if (serverConfigs.length === 0) {
          try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
              const parsed = JSON.parse(stored) as ReportConfig[];
              await Promise.all(parsed.map((r) => fetch("/api/reports", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: r.id, name: r.name || r.id, config: r }),
              })));
              // Refetch after upload
              const res2 = await fetch("/api/reports");
              if (res2.ok) {
                const data2 = await res2.json();
                const migrated: ReportConfig[] = (data2.reports || []).map((r: { config: unknown }) => {
                  const c = (r.config as Partial<ReportConfig>) || {};
                  return { ...c, fields: { ...DEFAULT_FIELDS, ...(c.fields || {}) } } as ReportConfig;
                });
                if (!cancelled) hydrateConfigs(migrated);
                // Retire the localStorage copy so future edits don't
                // race with the server copy.
                localStorage.removeItem(STORAGE_KEY);
                setHasLoadedFromStorage(true);
                return;
              }
            }
          } catch (err) {
            console.warn("[reports] localStorage migration skipped:", err);
          }
        }

        if (!cancelled) hydrateConfigs(serverConfigs);
      } catch (err) {
        console.warn("[reports] failed to load from server, falling back to localStorage:", err);
        // Server offline / auth issue -- keep the old localStorage path
        // as a soft fallback so the page still renders.
        try {
          const stored = localStorage.getItem(STORAGE_KEY);
          if (stored) {
            const parsed = JSON.parse(stored) as ReportConfig[];
            const withDefaults = parsed.map((r) => ({
              ...r,
              type: r.type || (r.id as ReportType),
              fields: { ...DEFAULT_FIELDS, ...(r.fields || {}) },
            }));
            if (!cancelled) hydrateConfigs(withDefaults);
          }
        } catch { /* ignore */ }
      } finally {
        if (!cancelled) setHasLoadedFromStorage(true);
      }
    })();
    return () => { cancelled = true; };

    function hydrateConfigs(configs: ReportConfig[]) {
      // Force the tab order to: (1) built-in defaults in the order
      // they appear in DEFAULT_REPORTS, (2) then any tenant-created
      // custom reports in creation order (the API sorts by createdAt).
      // Previously the server list came in as one bucket sorted by
      // updatedAt, so opening a default report shuffled it past the
      // custom ones -- the tab order changed every visit.
      const defaultIds = new Set(DEFAULT_REPORTS.map((r) => r.id));
      const byId = new Map(configs.map((r) => [r.id, r]));
      // Prefer the server-side saved copy of a default report (it holds
      // per-tenant tweaks -- filters, column order); fall back to the
      // bundled default if the tenant hasn't saved it yet.
      const defaultsInOrder = DEFAULT_REPORTS.map((d) => byId.get(d.id) ?? d);
      const customInOrder = configs.filter((r) => !defaultIds.has(r.id));
      setReportConfigs([...defaultsInOrder, ...customInOrder]);
    }
  }, []);

  // Persist config changes to the server whenever reportConfigs
  // changes (but only after initial load). Debounced so a burst of
  // toggles / renames coalesces into one POST per report.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hasLoadedFromStorage) return;
    const t = setTimeout(() => {
      // Push every report -- server upsert is idempotent so this is
      // safe to run over-eagerly. If a report was deleted client-side,
      // handleDeleteReport already called DELETE, so it's not here.
      for (const cfg of reportConfigs) {
        fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: cfg.id, name: cfg.name || cfg.id, config: cfg }),
        }).catch((err) => console.warn("[reports] save failed for", cfg.id, err));
      }
    }, 400);
    return () => clearTimeout(t);
  }, [reportConfigs, hasLoadedFromStorage]);

  // Hydrate class-type aliases from the Settings KV once on mount.
  // Separate from the big report fetch so an aliases lookup failure
  // can't blow up the whole page.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/settings?key=class_type_aliases");
        if (!res.ok) return;
        const data = await res.json();
        const raw = data?.setting?.value;
        if (!raw || cancelled) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          setClassTypeAliases(parsed as Record<string, string>);
        }
      } catch { /* ignore -- fall back to raw class type names */ }
    })();
    return () => { cancelled = true; };
  }, []);

  // Persist a single class-type alias to the Settings KV. Called on
  // blur so the operator can type freely without hammering the API.
  // Empty / whitespace-only values remove the alias entry.
  async function saveClassTypeAlias(classType: string, alias: string) {
    const trimmed = alias.trim();
    const next: Record<string, string> = { ...classTypeAliases };
    if (trimmed) next[classType] = trimmed;
    else delete next[classType];
    setClassTypeAliases(next);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "class_type_aliases", value: JSON.stringify(next) }),
      });
    } catch (err) {
      console.warn("Failed to save class-type alias:", err);
    }
  }

  useEffect(() => {
    async function fetchReportData() {
      try {
        setLoading(true);
        setError(null);

        // Fire the five independent "page setup" fetches in parallel.
        // Previously these were awaited one after the other, costing about
        // a full second of cold-Neon latency for no reason. Using
        // Promise.allSettled so one failing endpoint can't block the others.
        const [stylesSettled, classTypesSettled, mTypesSettled, mPlansSettled, membersSettled] =
          await Promise.allSettled([
            fetch("/api/styles").then((r) => r.json()),
            fetch("/api/classes?types=true").then((r) => r.json()),
            fetch("/api/membership-types").then((r) => r.json()),
            fetch("/api/membership-plans").then((r) => r.json()),
            fetch("/api/members").then((r) => r.json()),
          ]);

        if (stylesSettled.status === "fulfilled") {
          const styles = stylesSettled.value.styles || [];
          setAvailableStyles(styles);

          const allRanks: { id: string; name: string; styleId: string; styleName: string; order: number }[] = [];
          styles.forEach((style: any) => {
            if (style.ranks && Array.isArray(style.ranks)) {
              const sortedRanks = [...style.ranks].sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
              sortedRanks.forEach((rank: any) => {
                allRanks.push({
                  id: rank.id,
                  name: rank.name,
                  styleId: style.id,
                  styleName: style.name,
                  order: rank.order || 0,
                });
              });
            }
          });
          setAvailableRanks(allRanks);
        } else {
          setAvailableStyles([]);
          setAvailableRanks([]);
        }

        if (classTypesSettled.status === "fulfilled") {
          const classTypes = (classTypesSettled.value.classTypes || []).filter((ct: string) => ct && ct !== "Imported");
          setAvailableClassTypes(classTypes);
        } else {
          setAvailableClassTypes([]);
        }

        if (mTypesSettled.status === "fulfilled") {
          const membershipTypes = (mTypesSettled.value.membershipTypes || []).map((mt: any) => ({
            id: mt.id,
            name: mt.name,
          }));
          setAvailableMembershipTypes(membershipTypes);
        } else {
          setAvailableMembershipTypes([]);
        }

        if (mPlansSettled.status === "fulfilled") {
          const membershipPlans = (mPlansSettled.value.membershipPlans || []).map((mp: any) => ({
            id: mp.id,
            name: mp.name,
          }));
          setAvailableMembershipPlans(membershipPlans);
        } else {
          setAvailableMembershipPlans([]);
        }

        const members = membersSettled.status === "fulfilled"
          ? (membersSettled.value.members || [])
          : [];

        const membershipConfig = reportConfigs.find((r) => r.type === "membership");
        const dateRange = getDateRange(membershipConfig?.dateRange || "month", membershipConfig?.customStartDate, membershipConfig?.customEndDate);

        const activeMembers = members.filter((m: any) => (m.status || "").toUpperCase().includes("ACTIVE") && !(m.status || "").toUpperCase().includes("INACTIVE")).length;
        const prospects = members.filter((m: any) => (m.status || "").toUpperCase().includes("PROSPECT")).length;
        const inactiveMembers = members.filter((m: any) => (m.status || "").toUpperCase().includes("INACTIVE")).length;
        const bannedMembers = members.filter((m: any) => (m.status || "").toUpperCase().includes("BANNED")).length;
        const coaches = members.filter((m: any) => (m.status || "").toUpperCase().includes("COACH")).length;
        const parents = members.filter((m: any) => (m.status || "").toUpperCase().includes("PARENT")).length;

        const newMembersThisPeriod = members.filter((m: any) => {
          const createdAt = new Date(m.createdAt);
          return createdAt >= dateRange.start && createdAt <= dateRange.end;
        }).length;

        // Count canceled members (status contains CANCELED) - use updatedAt as proxy for when canceled
        const canceledMembers = members.filter((m: any) => (m.status || "").toUpperCase().includes("CANCEL")).length;
        const canceledThisPeriod = members.filter((m: any) => {
          if (!(m.status || "").toUpperCase().includes("CANCEL")) return false;
          const updatedAt = new Date(m.updatedAt);
          return updatedAt >= dateRange.start && updatedAt <= dateRange.end;
        }).length;

        // Style breakdown
        const styleMap: Record<string, number> = {};
        members.forEach((m: any) => {
          const style = m.primaryStyle || "Not Set";
          styleMap[style] = (styleMap[style] || 0) + 1;
        });
        const styleBreakdown = Object.entries(styleMap).map(([style, count]) => ({ style, count })).sort((a, b) => b.count - a.count);

        // Rank distribution
        const rankMap: Record<string, { rank: string; style: string; count: number }> = {};
        members.forEach((m: any) => {
          if (m.rank) {
            const key = `${m.rank}-${m.primaryStyle || "Unknown"}`;
            if (!rankMap[key]) {
              rankMap[key] = { rank: m.rank, style: m.primaryStyle || "Unknown", count: 0 };
            }
            rankMap[key].count++;
          }
        });
        const rankDistribution = Object.values(rankMap).sort((a, b) => b.count - a.count);

        // Membership plan breakdown
        const planMap: Record<string, number> = {};
        members.forEach((m: any) => {
          const plan = m.membershipPlanName || "No Membership";
          planMap[plan] = (planMap[plan] || 0) + 1;
        });
        const membershipPlanBreakdown = Object.entries(planMap)
          .map(([plan, count]) => ({ plan, count }))
          .sort((a, b) => b.count - a.count);

        // Membership type breakdown
        const typeMap: Record<string, number> = {};
        members.forEach((m: any) => {
          const type = m.membershipTypeName || "No Membership";
          typeMap[type] = (typeMap[type] || 0) + 1;
        });
        const membershipTypeBreakdown = Object.entries(typeMap)
          .map(([type, count]) => ({ type, count }))
          .sort((a, b) => b.count - a.count);

        setMembershipData({
          totalMembers: members.length,
          activeMembers,
          prospects,
          inactiveMembers,
          bannedMembers,
          coaches,
          parents,
          newMembersThisPeriod,
          canceledThisPeriod,
          canceledMembers,
          membersList: members,
          styleBreakdown,
          rankDistribution,
          membershipPlanBreakdown,
          membershipTypeBreakdown,
        });

        // Fetch attendance
        try {
          const attendanceConfig = reportConfigs.find((r) => r.type === "attendance");
          const attDateRange = getDateRange(attendanceConfig?.dateRange || "month", attendanceConfig?.customStartDate, attendanceConfig?.customEndDate);

          const attendanceRes = await fetch(
            `/api/reports/attendance?startDate=${attDateRange.start.toISOString()}&endDate=${attDateRange.end.toISOString()}`
          );
          const attendanceJson = await attendanceRes.json();
          const attendances = attendanceJson.attendances || [];

          const daysInRange = Math.max(1, Math.ceil((attDateRange.end.getTime() - attDateRange.start.getTime()) / (1000 * 60 * 60 * 24)));
          const uniqueMembers = new Set(attendances.map((a: any) => a.memberId));

          const attendeeMap: Record<string, { name: string; count: number }> = {};
          attendances.forEach((a: any) => {
            const key = a.memberId;
            if (!attendeeMap[key]) {
              attendeeMap[key] = { name: a.member?.firstName ? `${a.member.firstName} ${a.member.lastName || ""}`.trim() : "Unknown", count: 0 };
            }
            attendeeMap[key].count++;
          });
          const topAttendees = Object.values(attendeeMap).sort((a, b) => b.count - a.count).slice(0, 10);

          const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
          const dayMap: Record<string, number> = {};
          dayNames.forEach((d) => (dayMap[d] = 0));
          attendances.forEach((a: any) => {
            const date = new Date(a.attendanceDate);
            dayMap[dayNames[date.getDay()]]++;
          });
          const attendanceByDay = dayNames.map((day) => ({ day, count: dayMap[day] }));

          // Attendance by class
          const classMap: Record<string, number> = {};
          attendances.forEach((a: any) => {
            const className = a.classSession?.name || "Unknown Class";
            classMap[className] = (classMap[className] || 0) + 1;
          });
          const attendanceByClass = Object.entries(classMap).map(([className, count]) => ({ className, count })).sort((a, b) => b.count - a.count).slice(0, 10);

          // Attendance by style
          const styleAttMap: Record<string, number> = {};
          attendances.forEach((a: any) => {
            const style = a.classSession?.styleName || "Unknown";
            styleAttMap[style] = (styleAttMap[style] || 0) + 1;
          });
          const attendanceByStyle = Object.entries(styleAttMap).map(([style, count]) => ({ style, count })).sort((a, b) => b.count - a.count);

          // For per-member columns and no-show calculation, we need ALL attendance (not date-filtered)
          // Fetch all attendance for accurate totals
          const allAttendanceRes = await fetch("/api/reports/attendance?allTime=true");
          const allAttendanceJson = await allAttendanceRes.json();
          const allAttendances = allAttendanceJson.attendances || [];

          // No-show members (members who haven't attended within the threshold period)
          // Get the threshold from the attendance config
          const noShowThreshold = attendanceConfig?.fields?.noShowThreshold || "1month";
          const now = new Date();
          let thresholdDate = new Date();

          switch (noShowThreshold) {
            case "1week":
              thresholdDate.setDate(now.getDate() - 7);
              break;
            case "1month":
              thresholdDate.setMonth(now.getMonth() - 1);
              break;
            case "3months":
              thresholdDate.setMonth(now.getMonth() - 3);
              break;
            default:
              thresholdDate.setMonth(now.getMonth() - 1);
          }

          // Build a map of memberId to their last attendance date from ALL attendances
          const memberLastAttendance: Record<string, Date> = {};
          allAttendances.forEach((a: any) => {
            const attDate = new Date(a.attendanceDate);
            if (!memberLastAttendance[a.memberId] || attDate > memberLastAttendance[a.memberId]) {
              memberLastAttendance[a.memberId] = attDate;
            }
          });

          // Filter active members whose last attendance is before the threshold (or never attended)
          const noShowMembers = members
            .filter((m: any) => {
              if ((m.status || "").toUpperCase() !== "ACTIVE") return false;
              const lastAtt = memberLastAttendance[m.id];
              // Include if never attended OR last attendance is before threshold
              return !lastAtt || lastAtt < thresholdDate;
            })
            .map((m: any) => {
              const lastAtt = memberLastAttendance[m.id];
              return {
                name: `${m.firstName} ${m.lastName}`,
                lastAttendance: lastAtt ? lastAtt.toLocaleDateString() : "Never"
              };
            })
            .sort((a: { name: string; lastAttendance: string }, b: { name: string; lastAttendance: string }) => {
              // Sort by last attendance - "Never" first, then oldest to newest
              if (a.lastAttendance === "Never") return -1;
              if (b.lastAttendance === "Never") return 1;
              return new Date(a.lastAttendance).getTime() - new Date(b.lastAttendance).getTime();
            });

          // Per-member per-classType counts via the shared rank-progress lib
          // — same filter used by admin profile, portal, promotions, dashboard,
          // and the calendar sign-in window. Ensures the reports column shows
          // the same number the admin sees on the member profile.
          const memberEnrolledStyles: Record<string, EnrolledStyle[]> = {};
          members.forEach((m: any) => {
            let enrolled = parseEnrolledStyles(m.stylesNotes ?? null).filter((s) => s.active !== false);
            if (enrolled.length === 0 && m.primaryStyle) {
              enrolled = [{ name: m.primaryStyle }];
            }
            memberEnrolledStyles[m.id] = enrolled;
          });

          const attsByMember: Record<string, AttendanceRow[]> = {};
          for (const a of allAttendances as AttendanceRow[] & { memberId?: string }[]) {
            const memberId = (a as { memberId?: string }).memberId;
            if (!memberId) continue;
            if (!attsByMember[memberId]) attsByMember[memberId] = [];
            attsByMember[memberId].push(a);
          }

          members.forEach((m: any) => {
            const enrolled = memberEnrolledStyles[m.id] || [];
            const atts = attsByMember[m.id] || [];
            if (enrolled.length === 0) {
              m.attendanceCounts = { total: 0 };
              return;
            }
            const perType = countAttendanceByType(atts, enrolled);
            // Total = unique attendances that pass ANY enrolled-style filter
            // (not the sum of classType hits, which would double-count a
            // multi-tag class).
            const total = atts.filter((a) =>
              enrolled.some((s) => attendanceCountsForStyle(a, s)),
            ).length;
            m.attendanceCounts = { total, ...perType };
          });

          // Calculate check-ins for different periods
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          const startOfWeek = new Date(today);
          startOfWeek.setDate(today.getDate() - today.getDay()); // Sunday

          const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

          const startOfYear = new Date(today.getFullYear(), 0, 1);

          const dailyCheckIns = allAttendances.filter((a: any) => {
            const d = new Date(a.attendanceDate);
            d.setHours(0, 0, 0, 0);
            return d.getTime() === today.getTime();
          }).length;

          const weeklyCheckIns = allAttendances.filter((a: any) => {
            const d = new Date(a.attendanceDate);
            return d >= startOfWeek && d <= now;
          }).length;

          const monthlyCheckIns = allAttendances.filter((a: any) => {
            const d = new Date(a.attendanceDate);
            return d >= startOfMonth && d <= now;
          }).length;

          const yearlyCheckIns = allAttendances.filter((a: any) => {
            const d = new Date(a.attendanceDate);
            return d >= startOfYear && d <= now;
          }).length;

          setAttendanceData({
            totalCheckIns: allAttendances.length,
            dailyCheckIns,
            weeklyCheckIns,
            monthlyCheckIns,
            yearlyCheckIns,
            avgDailyCheckIns: Math.round((attendances.length / daysInRange) * 10) / 10,
            uniqueAttendees: uniqueMembers.size,
            topAttendees,
            attendanceByDay,
            attendanceByClass,
            attendanceByStyle,
            noShowMembers,
          });
        } catch {
          setAttendanceData({
            totalCheckIns: 0,
            dailyCheckIns: 0,
            weeklyCheckIns: 0,
            monthlyCheckIns: 0,
            yearlyCheckIns: 0,
            avgDailyCheckIns: 0,
            uniqueAttendees: 0,
            topAttendees: [],
            attendanceByDay: [],
            attendanceByClass: [],
            attendanceByStyle: [],
            noShowMembers: [],
          });
        }

        // Fetch POS transactions
        try {
          const posRes = await fetch("/api/pos/transactions");
          const posJson = await posRes.json();
          const transactions = posJson.transactions || [];
          setAllPosTransactions(transactions);

          const revenueConfig = reportConfigs.find((r) => r.type === "revenue");
          const revDateRange = getDateRange(revenueConfig?.dateRange || "month", revenueConfig?.customStartDate, revenueConfig?.customEndDate);

          const filteredTransactions = transactions.filter((t: any) => {
            const date = new Date(t.createdAt);
            return date >= revDateRange.start && date <= revDateRange.end && t.status === "COMPLETED";
          });

          const totalRevenue = filteredTransactions.reduce((sum: number, t: any) => sum + (t.totalCents || 0), 0);
          const avgTransactionValue = filteredTransactions.length > 0 ? totalRevenue / filteredTransactions.length : 0;

          // Split transactions by origin so the report can surface
          // "POS (admin-rung)" vs "Member Portal" as separate tiles.
          // Historical rows have source=null; treat those as STAFF
          // -- before this column existed, everything except invoiced
          // auto-bills went through the admin POS panel.
          const staffRevenue = filteredTransactions
            .filter((t: any) => !t.source || t.source === "STAFF")
            .reduce((sum: number, t: any) => sum + (t.totalCents || 0), 0);
          const portalRevenue = filteredTransactions
            .filter((t: any) => t.source === "PORTAL")
            .reduce((sum: number, t: any) => sum + (t.totalCents || 0), 0);
          const autoBillRevenue = filteredTransactions
            .filter((t: any) => t.source === "AUTO_BILL")
            .reduce((sum: number, t: any) => sum + (t.totalCents || 0), 0);

          const productMap: Record<string, { name: string; revenue: number; quantity: number }> = {};
          // categoryMap accumulates revenue keyed by POS line-item type
          // (membership, product, promotion, service, bundle, credit,
          // gift). Auto-billed invoice amounts get added to
          // "membership" below so the by-type breakdown shows the
          // FULL membership revenue -- POS-sold + recurring both.
          const categoryMap: Record<string, number> = {};
          // Per-line-item log for the Sales Log table. One row per
          // POS line item, timestamped with its parent transaction.
          const salesLog: { date: string; memberId: string | null; memberName: string; itemName: string; type: string; amountCents: number }[] = [];

          filteredTransactions.forEach((t: any) => {
            (t.POSLineItem || []).forEach((item: any) => {
              const key = item.itemName || "Unknown";
              if (!productMap[key]) {
                productMap[key] = { name: key, revenue: 0, quantity: 0 };
              }
              productMap[key].revenue += item.subtotalCents || 0;
              productMap[key].quantity += item.quantity || 0;

              const category = item.type || "product";
              categoryMap[category] = (categoryMap[category] || 0) + (item.subtotalCents || 0);

              salesLog.push({
                date: t.createdAt,
                memberId: t.memberId || null,
                memberName: t.memberName || "",
                itemName: item.itemName || "Unknown",
                type: item.type || "product",
                amountCents: item.subtotalCents || 0,
              });
            });
          });
          // Newest first so the log reads as a running feed.
          salesLog.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

          const topProducts = Object.values(productMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
          const salesByCategory = Object.entries(categoryMap).map(([category, revenue]) => ({ category, revenue })).sort((a, b) => b.revenue - a.revenue);

          // Bucket POS by month
          const posByMonth: Record<string, number> = {};
          filteredTransactions.forEach((t: any) => {
            const d = new Date(t.createdAt);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            posByMonth[key] = (posByMonth[key] || 0) + (t.totalCents || 0);
          });

          // Fetch paid invoices for membership revenue
          let membershipRevenueCents = 0;
          const invByMonth: Record<string, number> = {};
          try {
            const invRes = await fetch("/api/invoices?status=PAID");
            const invJson = await invRes.json();
            const allInvoices = invJson.invoices || [];
            // Stash the raw list so the member-list purchase columns
            // can re-filter to the ACTIVE report's date range at
            // render time (same pattern as allPosTransactions).
            setAllPaidInvoices(allInvoices);
            const filteredInvoices = allInvoices.filter((inv: any) => {
              const date = new Date(inv.paidAt || inv.createdAt);
              return date >= revDateRange.start && date <= revDateRange.end;
            });
            membershipRevenueCents = filteredInvoices.reduce(
              (sum: number, inv: any) => sum + (inv.amountCents || 0), 0
            );
            filteredInvoices.forEach((inv: any) => {
              const d = new Date(inv.paidAt || inv.createdAt);
              const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
              invByMonth[key] = (invByMonth[key] || 0) + (inv.amountCents || 0);
            });
          } catch { /* invoices optional */ }

          // Fold invoiced membership revenue into the by-type bucket
          // so "Memberships" reflects BOTH the POS-sold packs AND the
          // recurring auto-bills. Without this, the pie chart /
          // Memberships tile understated by whichever channel wasn't
          // going through POS at the time.
          categoryMap.membership = (categoryMap.membership || 0) + membershipRevenueCents;

          const revenueByType = { ...categoryMap };
          // Rebuild sales-by-category off the same numbers so the pie
          // chart matches the tiles.
          const salesByCategoryFinal = Object.entries(revenueByType)
            .map(([category, revenue]) => ({ category, revenue }))
            .sort((a, b) => b.revenue - a.revenue);

          setRevenueData({
            totalRevenue: totalRevenue + membershipRevenueCents,
            revenueByType,
            revenueBySource: {
              staff: staffRevenue,
              portal: portalRevenue,
              auto: autoBillRevenue + membershipRevenueCents,
            },
            salesLog,
            avgTransactionValue,
            transactionCount: filteredTransactions.length,
            topProducts,
            salesByCategory: salesByCategoryFinal,
            refunds: 0,
            outstandingBalance: 0,
            monthlyPosRevenue: posByMonth,
            monthlyMembershipRevenue: invByMonth,
          });
        } catch {
          setRevenueData({
            totalRevenue: 0,
            revenueByType: {},
            revenueBySource: { staff: 0, portal: 0, auto: 0 },
            salesLog: [],
            avgTransactionValue: 0,
            transactionCount: 0,
            topProducts: [],
            salesByCategory: [],
            refunds: 0,
            outstandingBalance: 0,
            monthlyPosRevenue: {},
            monthlyMembershipRevenue: {},
          });
        }

        // Payment data - calculate from actual membership data (keep in cents for formatCurrency)
        const totalMonthlyPayments = members.reduce((sum: number, m: any) => sum + (m.monthlyPaymentCents || 0), 0);

        // Find expiring memberships (next 30 days)
        const now = new Date();
        const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const expiringMemberships = members
          .filter((m: any) => m.membershipEndDate && new Date(m.membershipEndDate) <= thirtyDaysFromNow && new Date(m.membershipEndDate) >= now)
          .map((m: any) => ({
            memberName: `${m.firstName} ${m.lastName}`,
            expiryDate: formatDateDisplay(m.membershipEndDate),
            plan: m.membershipPlanName || "Unknown",
          }));

        setPaymentData({
          monthlyPayments: totalMonthlyPayments,
          failedPayments: [],
          pendingPayments: [],
          expiringMemberships,
        });

      } catch (err: any) {
        console.error("Error fetching report data:", err);
        setError(err.message || "Failed to load report data");
      } finally {
        setLoading(false);
      }
    }

    fetchReportData();
  }, [reportConfigs]);

  function getDateRange(range: ReportDateRange, customStart?: string, customEnd?: string): { start: Date; end: Date } {
    const now = new Date();
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    let start = new Date(now);
    start.setHours(0, 0, 0, 0);

    switch (range) {
      case "today":
        break;
      case "week":
        start.setDate(start.getDate() - 7);
        break;
      case "month":
        start.setMonth(start.getMonth() - 1);
        break;
      case "quarter":
        start.setMonth(start.getMonth() - 3);
        break;
      case "year":
        start.setFullYear(start.getFullYear() - 1);
        break;
      case "custom":
        if (customStart) start = new Date(customStart);
        if (customEnd) {
          const customEndDate = new Date(customEnd);
          customEndDate.setHours(23, 59, 59, 999);
          return { start, end: customEndDate };
        }
        break;
    }

    return { start, end };
  }

  function formatCurrency(cents: number): string {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(cents / 100);
  }

  function getDateRangeLabel(range: ReportDateRange, customStart?: string, customEnd?: string): string {
    switch (range) {
      case "today":
        return "Today";
      case "week":
        return "Last 7 Days";
      case "month":
        return "Last 30 Days";
      case "quarter":
        return "Last 3 Months";
      case "year":
        return "Last 12 Months";
      case "custom":
        if (customStart && customEnd) {
          return `${formatDateDisplay(customStart)} - ${formatDateDisplay(customEnd)}`;
        }
        return "Custom Range";
      default:
        return "";
    }
  }

  function updateReportConfig(id: string, updates: Partial<ReportConfig>) {
    setReportConfigs((current) =>
      current.map((r) => (r.id === id ? { ...r, ...updates } : r))
    );
  }

  function deleteReport(id: string) {
    setReportConfigs((current) => current.filter((r) => r.id !== id));
    if (activeTab === id) {
      const remaining = reportConfigs.filter((r) => r.id !== id && r.enabled);
      setActiveTab(remaining[0]?.id || null);
    }
    // Mirror the local delete to the server so it doesn't reappear
    // on next load. Fire-and-forget: local UI already updated.
    fetch(`/api/reports/${id}`, { method: "DELETE" }).catch((err) => {
      console.warn("[reports] server delete failed for", id, err);
    });
  }

  // Clone an existing report as a new custom report. Everything the
  // user configured comes across -- column visibility, column order,
  // filters, per-style selections, date range, sort state. The clone
  // is always type "custom" (even when duplicating a built-in like
  // "Membership Overview") so the two behave independently and the
  // trial limit + delete button both apply, and lands as the active
  // tab so the user can rename / tweak it immediately.
  async function duplicateReport(id: string) {
    const source = reportConfigs.find((r) => r.id === id);
    if (!source) return;

    // Trial limit: match addReport so the duplicate button can't
    // sneak past the customCount cap.
    try {
      const res = await fetch("/api/trial");
      if (res.ok) {
        const trial = await res.json();
        if (trial.isTrial) {
          const customCount = reportConfigs.filter((r) => r.id.startsWith("custom-")).length;
          if (customCount >= (trial.limits?.maxReports ?? Infinity)) {
            alert(`Report limit reached (${trial.limits.maxReports}). Upgrade your plan to add more reports.`);
            return;
          }
        }
      }
    } catch { /* trial API is best-effort here */ }

    // Deep clone via JSON so nested arrays (columnOrder, filters, etc.)
    // aren't shared with the source.
    const cloned: ReportConfig = JSON.parse(JSON.stringify(source));
    cloned.id = `custom-${Date.now()}`;
    cloned.type = "custom";
    cloned.name = `${source.name} (Copy)`;
    cloned.enabled = true;

    setReportConfigs((current) => [...current, cloned]);
    setActiveTab(cloned.id);
  }

  // Opens the edit modal and preserves existing config values
  function openEditModal(id: string) {
    const existingConfig = reportConfigs.find((r) => r.id === id);
    if (!existingConfig) return;

    // Preserve the existing config as-is (including fields, selectedClassTypes, filters, etc.)
    setEditingConfig({ ...existingConfig });
    setEditingReport(id);
  }

  // Update temporary editing config (not the actual reportConfigs)
  function updateEditingConfig(updates: Partial<ReportConfig>) {
    if (!editingConfig) return;
    setEditingConfig({ ...editingConfig, ...updates });
  }

  // Update a field in the temporary editing config
  function updateEditingField(fieldKey: keyof ReportDataFields, value: boolean) {
    if (!editingConfig) return;
    setEditingConfig({
      ...editingConfig,
      fields: { ...editingConfig.fields, [fieldKey]: value },
    });
  }

  // Toggle all fields in a category for the temp editing config
  function toggleEditingCategoryFields(categoryFields: { key: string; label: string }[], enable: boolean) {
    if (!editingConfig) return;
    const updatedFields = { ...editingConfig.fields };
    categoryFields.forEach((f) => {
      (updatedFields as any)[f.key] = enable;
    });
    setEditingConfig({ ...editingConfig, fields: updatedFields });
  }

  // Save the temporary editing config to reportConfigs
  function saveEditingConfig() {
    if (!editingConfig || !editingReport) return;

    // Check if this is a new report (not yet in reportConfigs)
    const existingIndex = reportConfigs.findIndex((r) => r.id === editingConfig.id);

    if (existingIndex >= 0) {
      // Update existing report
      setReportConfigs((current) =>
        current.map((r) => (r.id === editingConfig.id ? editingConfig : r))
      );
    } else {
      // Add new report
      setReportConfigs((current) => [...current, editingConfig]);
    }

    setEditingConfig(null);
    setEditingReport(null);
  }

  // Cancel editing and discard changes
  function cancelEditing() {
    // If this was a new report that wasn't saved, we need to handle it
    if (editingConfig && editingReport) {
      const existsInConfigs = reportConfigs.some((r) => r.id === editingConfig.id);
      if (!existsInConfigs) {
        // This was a new report that wasn't saved, reset activeTab if needed
        if (activeTab === editingConfig.id) {
          setActiveTab(reportConfigs[0]?.id || null);
        }
      }
    }
    setEditingConfig(null);
    setEditingReport(null);
  }

  async function addReport() {
    // Check trial limit (count only custom reports, not defaults)
    try {
      const res = await fetch("/api/trial");
      if (res.ok) {
        const trial = await res.json();
        if (trial.isTrial) {
          const customCount = reportConfigs.filter(r => r.id.startsWith("custom-")).length;
          if (customCount >= (trial.limits?.maxReports ?? Infinity)) {
            alert(`Report limit reached (${trial.limits.maxReports}). Upgrade your plan to add more reports.`);
            return;
          }
        }
      }
    } catch {}

    const newId = `custom-${Date.now()}`;
    // These fields should default to TRUE for new reports
    const defaultTrueFields = [
      "showMemberNames", "showMemberAddresses", "showMemberNumber",
      "showMemberEmails", "showMemberDOB", "showMemberPhones", "showMemberAge"
    ];

    // Create all-false fields, then set specific ones to true
    const newFields: ReportDataFields = Object.keys(DEFAULT_FIELDS).reduce((acc, key) => {
      (acc as any)[key] = false;
      return acc;
    }, {} as ReportDataFields);

    defaultTrueFields.forEach((key) => {
      (newFields as any)[key] = true;
    });

    const newReport: ReportConfig = {
      id: newId,
      name: "New Report",
      description: "Custom report",
      type: "custom",
      enabled: true,
      dateRange: "month",
      fields: newFields,
    };

    // Don't add to reportConfigs yet - just set as editing config
    // It will be added when Save Changes is clicked
    setEditingConfig(newReport);
    setActiveTab(newId);
    setEditingReport(newId);
  }

  function resetToDefaults() {
    // Grab current ids BEFORE state resets so we can wipe them from
    // the server -- otherwise custom reports come back on reload.
    const idsToWipe = reportConfigs.map((r) => r.id);
    const defaultIds = new Set(DEFAULT_REPORTS.map((r) => r.id));
    setReportConfigs(DEFAULT_REPORTS);
    setActiveTab(DEFAULT_REPORTS[0].id);
    if (typeof window !== "undefined") {
      localStorage.removeItem(STORAGE_KEY);
    }
    // Server-side: delete every non-default report row for this
    // tenant. Fire-and-forget; the debounced save effect above will
    // resave the DEFAULT_REPORTS afterwards.
    for (const id of idsToWipe) {
      if (defaultIds.has(id)) continue;
      fetch(`/api/reports/${id}`, { method: "DELETE" }).catch(() => {});
    }
  }

  function getReportConfig(id: string): ReportConfig | undefined {
    return reportConfigs.find((r) => r.id === id);
  }

  // Apply the same member-visibility filters that the Member List
  // uses (styles, ranks, membership type/plan, coach, status
  // toggles, recurring-only special case) so the Revenue
  // Statistics tiles can sum ONLY purchases attributed to
  // members that actually appear on this report. Kept in sync
  // with the inline filter inside the render body -- when one
  // changes, the other has to change too. Duplicating is safer
  // than restructuring the render body for now.
  function filterMembersForReport(report: ReportConfig, list: any[]): any[] {
    const isRecurringReport = report.id === "recurring";
    return list.filter((m: any) => {
      if (isRecurringReport) {
        if (!m.nextPaymentDate) return false;
        if (!m.monthlyPaymentCents || m.monthlyPaymentCents <= 0) return false;
      }
      if (report.filterByStyles && report.filterByStyles.length > 0) {
        const filterStylesLower = report.filterByStyles.map((s) => s.toLowerCase());
        const activeNames = getMemberActiveStyleNames(m);
        if (!filterStylesLower.some((f) => activeNames.has(f))) return false;
      }
      if (report.filterByRanks && report.filterByRanks.length > 0) {
        const filterRanksLower = report.filterByRanks.map((r) => r.toLowerCase());
        let memberHasSelectedRank = false;
        if (m.primaryStyle && m.rank) {
          const primaryKey = `${m.primaryStyle}:${m.rank}`.toLowerCase();
          if (filterRanksLower.includes(primaryKey)) memberHasSelectedRank = true;
        }
        if (!memberHasSelectedRank && m.stylesNotes) {
          try {
            const stylesArray = JSON.parse(m.stylesNotes);
            if (Array.isArray(stylesArray)) {
              memberHasSelectedRank = stylesArray.some((s: any) => {
                if (s.name && s.rank) {
                  const styleRankKey = `${s.name}:${s.rank}`.toLowerCase();
                  return filterRanksLower.includes(styleRankKey);
                }
                return false;
              });
            }
          } catch { /* ignore */ }
        }
        if (!memberHasSelectedRank) return false;
      }
      if (report.filterByMembershipTypes && report.filterByMembershipTypes.length > 0) {
        const memberMembershipType = m.membershipTypeName || "No Membership";
        if (!report.filterByMembershipTypes.includes(memberMembershipType)) return false;
      }
      if (report.filterByMembershipPlans && report.filterByMembershipPlans.length > 0) {
        const memberMembershipPlan = m.membershipPlanName || "No Plan";
        if (!report.filterByMembershipPlans.includes(memberMembershipPlan)) return false;
      }
      if (report.filterByCoaches && report.filterByCoaches.length > 0) {
        const coaches = new Set<string>();
        if (m.stylesNotes) {
          try {
            const arr = JSON.parse(m.stylesNotes);
            if (Array.isArray(arr)) {
              for (const s of arr as Array<{ coach?: string | null }>) {
                if (s?.coach && String(s.coach).trim()) coaches.add(String(s.coach).trim());
              }
            }
          } catch { /* ignore */ }
        }
        const memberCoaches = coaches.size > 0 ? Array.from(coaches) : ["No Coach"];
        const overlap = memberCoaches.some((c) => report.filterByCoaches!.includes(c));
        if (!overlap) return false;
      }
      // Testing Event Filter: member must be on one of the picked tests'
      // rosters. Acts as a hard scope (like style/coach), and the status
      // toggles below still apply on top.
      if (report.filterByTestingEvents && report.filterByTestingEvents.length > 0) {
        const onRoster = availableTestingEvents.some(
          (ev) => report.filterByTestingEvents!.includes(ev.id)
            && ev.participants.some((p) => p.memberId === m.id),
        );
        if (!onRoster) return false;
      }
      const status = (m.status || "").toUpperCase();
      const anyStatusToggle =
        report.fields.showActiveMembers || report.fields.showProspects
        || report.fields.showInactiveMembers || report.fields.showBannedMembers
        || report.fields.showCoaches || report.fields.showParents
        || report.fields.showPastDueMembers
        || report.fields.showMembersWithBalance
        || report.fields.showMembersInGoodStanding
        || report.fields.showAutoRenewMembers
        || report.fields.showNonAutoRenewMembers;
      if (!anyStatusToggle) return true;
      if (report.fields.showActiveMembers && status.includes("ACTIVE") && !status.includes("INACTIVE")) return true;
      if (report.fields.showProspects && status.includes("PROSPECT")) return true;
      if (report.fields.showInactiveMembers && status.includes("INACTIVE")) return true;
      if (report.fields.showBannedMembers && status.includes("BANNED")) return true;
      if (report.fields.showCoaches && status.includes("COACH")) return true;
      if (report.fields.showParents && status.includes("PARENT")) return true;
      // Revenue filters are billing signals, not stored on
      // Member.status. Read from the fields /api/members already
      // computes (pastDueBalanceCents, outstandingBalanceCents,
      // autoRenew). OR-combined with the status toggles above.
      if (report.fields.showPastDueMembers && (m.pastDueBalanceCents || 0) > 0) return true;
      if (report.fields.showMembersWithBalance && (m.outstandingBalanceCents || 0) > 0) return true;
      if (report.fields.showMembersInGoodStanding && (m.outstandingBalanceCents || 0) === 0) return true;
      if (report.fields.showAutoRenewMembers && m.autoRenew === true) return true;
      if (report.fields.showNonAutoRenewMembers && m.autoRenew !== true) return true;
      if (report.fields.showActiveMembers) {
        const hasKnownStatus = status.includes("ACTIVE") || status.includes("INACTIVE")
          || status.includes("PROSPECT") || status.includes("BANNED")
          || status.includes("COACH") || status.includes("PARENT")
          || status.includes("CANCEL");
        if (!hasKnownStatus) return true;
      }
      return false;
    });
  }

  const activeReport = activeTab ? getReportConfig(activeTab) : null;

  // Recompute the Revenue Statistics tiles at render time so the
  // tile totals equal the SUM of the purchase rows visible in the
  // Member List below -- same date range, same member filter,
  // same amount > 0 / valid memberId gates. Cruz's expectation:
  // "the total revenue for the dates set should match what the
  // dates set" -- i.e. add up the visible Purchase Price column.
  // The fetch-time revenueData is still used for the pie chart,
  // top products, and monthly trend below; only the tile values
  // are re-derived here.
  //
  // Semantics for each tile:
  //   - totalRevenue        = sum of line-item + invoice amounts on
  //                           this report
  //   - transactionCount    = number of purchase rows shown
  //   - avgTransactionValue = totalRevenue / transactionCount
  //   - revenueByType.<t>   = subtotal per line-item type (invoices
  //                           are typed as "membership")
  //   - revenueBySource.*   = split by transaction origin
  //                           (POS line items inherit their
  //                           transaction's source; invoices count
  //                           as "auto")
  const activeRevenueTiles = (() => {
    if (!activeReport) return null;
    const range = getDateRange(activeReport.dateRange || "month", activeReport.customStartDate, activeReport.customEndDate);
    // Membership data drives the visible-member set. If it hasn't
    // loaded yet, fall back to counting everything so the tile
    // isn't stuck at $0 during the initial fetch -- once it lands,
    // this re-derives and settles on the filtered number.
    const visibleMemberIds: Set<string> | null = membershipData
      ? new Set(filterMembersForReport(activeReport, membershipData.membersList).map((m: any) => m.id))
      : null;
    const isVisible = (memberId: string | null | undefined) =>
      !!memberId && (visibleMemberIds === null || visibleMemberIds.has(memberId));

    let totalCents = 0;
    let rowCount = 0;
    const categoryMap: Record<string, number> = {};
    const sourceMap: { staff: number; portal: number; auto: number } = { staff: 0, portal: 0, auto: 0 };

    // 1) POS transactions -- one purchase row per line item. Skip
    //    $0-total transactions (comped) and skip $0 line items.
    //    Member-linked purchases require the member to be visible
    //    on this report; walk-in (no memberId) purchases are only
    //    included when showNonMemberSales is on.
    const includeWalkIns = !!activeReport.fields.showNonMemberSales;
    for (const t of allPosTransactions) {
      if (t.status !== "COMPLETED") continue;
      if ((t.totalCents || 0) <= 0) continue;
      if (t.memberId) {
        if (!isVisible(t.memberId)) continue;
      } else {
        if (!includeWalkIns) continue;
      }
      const date = new Date(t.createdAt);
      if (date < range.start || date > range.end) continue;
      const sourceBucket: "staff" | "portal" | "auto" =
        t.source === "PORTAL" ? "portal"
        : t.source === "AUTO_BILL" ? "auto"
        : "staff";
      for (const item of (t.POSLineItem || [])) {
        const amount = item.subtotalCents || 0;
        if (amount <= 0) continue;
        totalCents += amount;
        rowCount += 1;
        const category = item.type || "product";
        categoryMap[category] = (categoryMap[category] || 0) + amount;
        sourceMap[sourceBucket] += amount;
      }
    }
    // 2) Paid invoices -- recurring auto-billing cycles that
    //    handlePaymentSucceeded never mints a POSTransaction for.
    //    Each paid invoice = one purchase row typed "membership"
    //    and sourced as "auto".
    for (const inv of allPaidInvoices) {
      const memberId = inv.member?.id;
      if (!memberId) continue;
      const amount = inv.amountCents || 0;
      if (amount <= 0) continue;
      if (!isVisible(memberId)) continue;
      const paidAt = inv.paidAt || inv.createdAt;
      if (!paidAt) continue;
      const date = new Date(paidAt);
      if (date < range.start || date > range.end) continue;
      totalCents += amount;
      rowCount += 1;
      categoryMap.membership = (categoryMap.membership || 0) + amount;
      sourceMap.auto += amount;
    }

    return {
      totalRevenue: totalCents,
      avgTransactionValue: rowCount > 0 ? totalCents / rowCount : 0,
      transactionCount: rowCount,
      revenueByType: categoryMap,
      revenueBySource: sourceMap,
    };
  })();

  return (
    <AppLayout>
      {/* Print scoping: when the user hits "Print" on a report, we only
          want the report card contents to show up on paper -- not the app
          sidebar, page header, tab strip, section title/edit buttons, or
          the list toolbar. The visibility trick blanks everything outside
          .report-print-area in one shot (so we don't have to sprinkle
          print:hidden on AppLayout / shared chrome), and print:hidden on
          the internal toolbars strips them too. */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body * { visibility: hidden !important; }
          .report-print-area, .report-print-area * { visibility: visible !important; }
          .report-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .report-print-area .rounded-lg { border: none !important; box-shadow: none !important; }
        }
      ` }} />
      <div className="space-y-4">
        {/* Header with action buttons */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold">Reports</h1>
            <p className="text-sm text-gray-600">
              Membership analytics, attendance tracking, and revenue summaries
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowManageModal(true)}
              className="text-xs rounded-md bg-primary px-3 py-1 font-semibold text-white hover:bg-primaryDark"
            >
              Manage Reports
            </button>
            {/* Print + Download CSV moved to the per-report toolbar so
                each report exports its own filtered columns + rows
                instead of always dumping the generic 'members' CSV. */}
          </div>
        </div>

        {/* Tabs -- chip-style so they wrap cleanly onto multiple rows on
            narrow screens instead of hiding behind a horizontal scroll.
            Active tab is a filled primary pill; inactive tabs are quiet
            outlines. No shared underline (which looked disjointed once
            a row wrapped). */}
        <div className="flex flex-wrap items-center gap-1.5">
          {enabledReports.map((report) => (
            <button
              key={report.id}
              type="button"
              onClick={() => setActiveTab(report.id)}
              className={`px-3 py-1.5 text-sm font-medium rounded-full border transition-colors ${
                activeTab === report.id
                  ? "bg-primary text-white border-primary"
                  : "bg-white text-gray-600 border-gray-200 hover:text-gray-900 hover:border-gray-300"
              }`}
            >
              {report.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => addReport()}
            className="px-2.5 py-1.5 rounded-full border border-dashed border-gray-300 text-gray-400 hover:text-gray-600 hover:border-gray-400 flex items-center"
            title="Add Report"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-primary">
            {error}
          </div>
        )}

        {/* Loading */}
        {activeReport?.type === "beltOrder" ? (
          // Built-in Belt Order report: its own simple choices, not the
          // field-driven report body (no Edit / Duplicate -- nothing to
          // configure beyond the choices on the panel itself).
          <div className="space-y-4 report-print-area">
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <div className="mb-4">
                <h3 className="text-lg font-semibold">{activeReport.name}</h3>
                <p className="text-xs text-gray-500">How many of each belt and size to order.</p>
              </div>
              <BeltOrderPanel />
            </div>
          </div>
        ) : activeReport?.type === "inventory" ? (
          <div className="space-y-4 report-print-area">
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <div className="mb-4">
                <h3 className="text-lg font-semibold">{activeReport.name}</h3>
                <p className="text-xs text-gray-500">Current stock: item, variant, type, cost and price.</p>
              </div>
              <InventoryReportPanel />
            </div>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="text-sm text-gray-500">Loading report data...</div>
          </div>
        ) : activeReport ? (
          <div className="space-y-4 report-print-area">
            <ReportSection
              title={activeReport.name}
              dateRangeLabel={getDateRangeLabel(activeReport.dateRange, activeReport.customStartDate, activeReport.customEndDate)}
              onEdit={() => openEditModal(activeReport.id)}
              onDuplicate={() => duplicateReport(activeReport.id)}
              onDelete={() => { if (confirm(`Delete "${activeReport.name}"?`)) deleteReport(activeReport.id); }}
            >
              {/* Membership Stats — only on the built-in default reports.
                  User-created (custom) reports don't render this block
                  because those users want just the member list they built,
                  not the gym-wide summary counts on top. */}
              {activeReport.type !== "custom" &&
                (activeReport.fields.showTotalMembers || activeReport.fields.showActiveMembers || activeReport.fields.showProspects ||
                activeReport.fields.showInactiveMembers || activeReport.fields.showBannedMembers || activeReport.fields.showCoaches ||
                activeReport.fields.showParents || activeReport.fields.showNewMembers || activeReport.fields.showCanceledMembers) && membershipData && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Membership Statistics</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {activeReport.fields.showTotalMembers && <StatCard label="Total Members" value={membershipData.totalMembers} />}
                    {activeReport.fields.showActiveMembers && <StatCard label="Active" value={membershipData.activeMembers} color="green" />}
                    {activeReport.fields.showProspects && <StatCard label="Prospects" value={membershipData.prospects} color="yellow" />}
                    {activeReport.fields.showInactiveMembers && <StatCard label="Inactive" value={membershipData.inactiveMembers} color="gray" />}
                    {activeReport.fields.showBannedMembers && <StatCard label="Banned" value={membershipData.bannedMembers} color="red" />}
                    {activeReport.fields.showCoaches && <StatCard label="Coaches" value={membershipData.coaches} color="blue" />}
                    {activeReport.fields.showParents && <StatCard label="Parents" value={membershipData.parents} />}
                    {activeReport.fields.showNewMembers && <StatCard label="New This Period" value={membershipData.newMembersThisPeriod} color="green" />}
                    {activeReport.fields.showCanceledMembers && <StatCard label="Canceled but Active" value={membershipData.canceledMembers} color="red" />}
                  </div>
                </div>
              )}

              {/* Status Distribution */}
              {activeReport.fields.showStatusDistribution && membershipData && membershipData.totalMembers > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Status Distribution</h4>
                  <div className="flex gap-1 h-8 rounded-md overflow-hidden">
                    {membershipData.activeMembers > 0 && (
                      <div
                        className="bg-green-500 flex items-center justify-center text-white text-xs font-medium"
                        style={{ width: `${(membershipData.activeMembers / membershipData.totalMembers) * 100}%` }}
                        title={`Active: ${membershipData.activeMembers}`}
                      >
                        {Math.round((membershipData.activeMembers / membershipData.totalMembers) * 100)}%
                      </div>
                    )}
                    {membershipData.prospects > 0 && (
                      <div
                        className="bg-yellow-500 flex items-center justify-center text-white text-xs font-medium"
                        style={{ width: `${(membershipData.prospects / membershipData.totalMembers) * 100}%` }}
                        title={`Prospects: ${membershipData.prospects}`}
                      >
                        {Math.round((membershipData.prospects / membershipData.totalMembers) * 100)}%
                      </div>
                    )}
                    {membershipData.inactiveMembers > 0 && (
                      <div
                        className="bg-gray-400 flex items-center justify-center text-white text-xs font-medium"
                        style={{ width: `${(membershipData.inactiveMembers / membershipData.totalMembers) * 100}%` }}
                        title={`Inactive: ${membershipData.inactiveMembers}`}
                      >
                        {Math.round((membershipData.inactiveMembers / membershipData.totalMembers) * 100)}%
                      </div>
                    )}
                  </div>
                  <div className="flex gap-4 mt-2 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><span className="w-3 h-3 bg-green-500 rounded"></span> Active</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 bg-yellow-500 rounded"></span> Prospects</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 bg-gray-400 rounded"></span> Inactive</span>
                  </div>
                </div>
              )}

              {/* Membership Plans Breakdown */}
              {activeReport.fields.showMembershipPlanDistribution && membershipData && membershipData.membershipPlanBreakdown.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Members by Membership Plan</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {membershipData.membershipPlanBreakdown.map((item, i) => (
                      <div key={i} className="rounded-lg border border-gray-200 p-3">
                        <p className="text-sm font-medium text-gray-900">{item.plan}</p>
                        <p className="text-xl font-bold text-primary">{item.count}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Membership Types Breakdown */}
              {activeReport.fields.showMembershipTypeDistribution && membershipData && membershipData.membershipTypeBreakdown.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Members by Membership Type</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {membershipData.membershipTypeBreakdown.map((item, i) => (
                      <div key={i} className="rounded-lg border border-gray-200 p-3">
                        <p className="text-sm font-medium text-gray-900">{item.type}</p>
                        <p className="text-xl font-bold text-primary">{item.count}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Style Breakdown */}
              {activeReport.fields.showStyleBreakdown && membershipData && membershipData.styleBreakdown.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Members by Style</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {membershipData.styleBreakdown.map((item, i) => (
                      <div key={i} className="rounded-lg border border-gray-200 p-3">
                        <p className="text-sm font-medium text-gray-900">{item.style}</p>
                        <p className="text-xl font-bold text-primary">{item.count}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Rank Distribution */}
              {activeReport.fields.showRankDistribution && membershipData && membershipData.rankDistribution.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Rank Distribution</h4>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500 uppercase">
                          <th className="pb-2 font-medium">Rank</th>
                          <th className="pb-2 font-medium">Style</th>
                          <th className="pb-2 font-medium text-right">Count</th>
                        </tr>
                      </thead>
                      <tbody>
                        {membershipData.rankDistribution.slice(0, 15).map((item, i) => (
                          <tr key={i} className="border-t border-gray-100">
                            <td className="py-2 text-gray-900 font-medium">{item.rank}</td>
                            <td className="py-2 text-gray-600">{item.style}</td>
                            <td className="py-2 text-right font-medium text-gray-900">{item.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Member List */}
              {activeReport.fields.showMemberNames && membershipData && (
                <div className="mb-6">
                  {(() => {
                    // Filter members via the shared helper so this
                    // list and the Revenue Statistics tiles above
                    // are guaranteed to see the same member set --
                    // otherwise the tile total can disagree with
                    // the visible Purchase Price column.
                    const isRecurringReport = activeReport.id === "recurring";
                    const filteredMembers = filterMembersForReport(activeReport, membershipData.membersList);

                    // Build filter description
                    const activeFilters: string[] = [];
                    if (activeReport.filterByStyles && activeReport.filterByStyles.length > 0) {
                      activeFilters.push(`Styles: ${activeReport.filterByStyles.join(", ")}`);
                    }
                    if (activeReport.filterByRanks && activeReport.filterByRanks.length > 0) {
                      // Group ranks by style for display
                      const ranksByStyle: Record<string, string[]> = {};
                      activeReport.filterByRanks.forEach(rankKey => {
                        const [styleName, rankName] = rankKey.split(":");
                        if (!ranksByStyle[styleName]) ranksByStyle[styleName] = [];
                        ranksByStyle[styleName].push(rankName);
                      });
                      const rankDisplay = Object.entries(ranksByStyle)
                        .map(([style, ranks]) => `${style}: ${ranks.join(", ")}`)
                        .join(" | ");
                      activeFilters.push(`Ranks: ${rankDisplay}`);
                    }
                    if (activeReport.fields.showActiveMembers) activeFilters.push("Active");
                    if (activeReport.fields.showProspects) activeFilters.push("Prospects");
                    if (activeReport.fields.showInactiveMembers) activeFilters.push("Inactive");
                    if (activeReport.fields.showBannedMembers) activeFilters.push("Banned");
                    if (activeReport.fields.showCoaches) activeFilters.push("Coaches");
                    if (activeReport.fields.showParents) activeFilters.push("Parents");
                    if (activeReport.filterByMembershipTypes && activeReport.filterByMembershipTypes.length > 0) {
                      activeFilters.push(`Types: ${activeReport.filterByMembershipTypes.join(", ")}`);
                    }
                    if (activeReport.filterByMembershipPlans && activeReport.filterByMembershipPlans.length > 0) {
                      activeFilters.push(`Plans: ${activeReport.filterByMembershipPlans.join(", ")}`);
                    }
                    if (activeReport.filterByCoaches && activeReport.filterByCoaches.length > 0) {
                      activeFilters.push(`Coaches: ${activeReport.filterByCoaches.join(", ")}`);
                    }
                    if (activeReport.filterByTestingEvents && activeReport.filterByTestingEvents.length > 0) {
                      const names = availableTestingEvents
                        .filter((ev) => activeReport.filterByTestingEvents!.includes(ev.id))
                        .map((ev) => ev.name);
                      activeFilters.push(`Testing: ${names.join(", ") || "(deleted test)"}`);
                    }

                    // Hoisted purchase collection so row expansion +
                    // sort see the same per-line-item entries. Details
                    // (comments, semantics) mirrored in the second
                    // reference below.
                    const _hoistedAnyPurchaseCol =
                      activeReport.fields.showSalesLogItem
                      || activeReport.fields.showSalesLogType
                      || activeReport.fields.showSalesLogAmount
                      || activeReport.fields.showSalesLogDate;
                    const _hoistedActiveRange = _hoistedAnyPurchaseCol
                      ? getDateRange(activeReport.dateRange || "month", activeReport.customStartDate, activeReport.customEndDate)
                      : null;
                    // `date` is the ISO timestamp the purchase happened
                    // -- POS uses createdAt, invoices use paidAt (or
                    // createdAt as fallback) -- surfaced by the
                    // Purchase Date column and used to sort by when.
                    type _HoistedPurchaseEntry = { itemName: string; type: string; amountCents: number; date: string };
                    const _hoistedPurchasesByMember: Record<string, _HoistedPurchaseEntry[]> = {};
                    if (_hoistedActiveRange) {
                      // 1) POS transactions (point-of-sale + portal
                      //    self-checkout). Skip \$0-total (comped) so
                      //    sticker-price line items on a comped
                      //    transaction don't leak in.
                      for (const t of allPosTransactions) {
                        if (t.status !== "COMPLETED") continue;
                        if (!t.memberId) continue;
                        if ((t.totalCents || 0) <= 0) continue;
                        const date = new Date(t.createdAt);
                        if (date < _hoistedActiveRange.start || date > _hoistedActiveRange.end) continue;
                        for (const item of (t.POSLineItem || [])) {
                          const amount = item.subtotalCents || 0;
                          if (amount <= 0) continue;
                          (_hoistedPurchasesByMember[t.memberId] = _hoistedPurchasesByMember[t.memberId] || []).push({
                            itemName: item.itemName || "Unknown",
                            type: item.type || "product",
                            amountCents: amount,
                            date: t.createdAt,
                          });
                        }
                      }
                      // 2) Paid invoices (recurring auto-billing).
                      //    handlePaymentSucceeded flips Invoice.status
                      //    to PAID without minting a POSTransaction,
                      //    so recurring charges only live here. Each
                      //    paid invoice = one purchase row typed as
                      //    "membership".
                      for (const inv of allPaidInvoices) {
                        if (inv.status !== "PAID") continue;
                        const memberId = inv.member?.id;
                        if (!memberId) continue;
                        const amount = inv.amountCents || 0;
                        if (amount <= 0) continue;
                        const paidAt = inv.paidAt || inv.createdAt;
                        if (!paidAt) continue;
                        const date = new Date(paidAt);
                        if (date < _hoistedActiveRange.start || date > _hoistedActiveRange.end) continue;
                        const planName = inv.membership?.membershipPlan?.name || "Membership";
                        (_hoistedPurchasesByMember[memberId] = _hoistedPurchasesByMember[memberId] || []).push({
                          itemName: planName,
                          type: "membership",
                          amountCents: amount,
                          date: paidAt,
                        });
                      }
                    }
                    // Walk-in POS purchases (no linked member). Only
                    // collected when the admin opted in via
                    // "Include Walk-in Sales" -- most reports are
                    // member-scoped and shouldn't have anonymous
                    // rows tacked on. Each line item = one pseudo-
                    // row, with a synthetic id so React keys stay
                    // unique and firstName/lastName render as plain
                    // "Walk-in" / dash instead of a Link.
                    type _WalkInRow = {
                      _isWalkIn: true;
                      id: string;
                      firstName: string;
                      lastName: string;
                      _purchase: _HoistedPurchaseEntry;
                      _purchaseIdx: number;
                    };
                    const _hoistedWalkInRows: _WalkInRow[] = [];
                    if (_hoistedActiveRange && _hoistedAnyPurchaseCol && activeReport.fields.showNonMemberSales) {
                      for (const t of allPosTransactions) {
                        if (t.status !== "COMPLETED") continue;
                        if (t.memberId) continue;
                        if ((t.totalCents || 0) <= 0) continue;
                        const date = new Date(t.createdAt);
                        if (date < _hoistedActiveRange.start || date > _hoistedActiveRange.end) continue;
                        const items = (t.POSLineItem || []) as any[];
                        for (let i = 0; i < items.length; i++) {
                          const item = items[i];
                          const amount = item.subtotalCents || 0;
                          if (amount <= 0) continue;
                          _hoistedWalkInRows.push({
                            _isWalkIn: true,
                            id: `__walkin_${t.id}_${i}`,
                            firstName: "Walk-in",
                            lastName: "—",
                            _purchase: {
                              itemName: item.itemName || "Unknown",
                              type: item.type || "product",
                              amountCents: amount,
                              date: t.createdAt,
                            },
                            _purchaseIdx: i,
                          });
                        }
                      }
                    }

                    // Row-expansion: one row per purchase when purchase
                    // columns are on; drops members with no in-range
                    // purchases. When no purchase column is on, passes
                    // the list through unchanged. Walk-in pseudo-rows
                    // (if enabled) get appended so they sort/paginate
                    // alongside real members.
                    const membersToSort = (() => {
                      if (!_hoistedAnyPurchaseCol) return filteredMembers;
                      const out: any[] = [];
                      for (const m of filteredMembers) {
                        const entries = _hoistedPurchasesByMember[m.id];
                        if (!entries || entries.length === 0) continue;
                        for (let i = 0; i < entries.length; i++) {
                          // _purchaseIdx keeps rows distinct even when
                          // the same member buys the same item/amount
                          // twice -- otherwise two identical-looking
                          // purchase rows would collide on the React
                          // key downstream.
                          out.push({ ...m, _purchase: entries[i], _purchaseIdx: i });
                        }
                      }
                      for (const w of _hoistedWalkInRows) out.push(w);
                      return out;
                    })();

                    // Sort members if a sort column is selected
                    const sortedMembers = sortColumn ? [...membersToSort].sort((a: any, b: any) => {
                      let aVal: any;
                      let bVal: any;

                      // Get values based on column type
                      if (isClassTypeColumn(sortColumn)) {
                        const classTypeName = getClassTypeName(sortColumn);
                        aVal = a.attendanceCounts?.[classTypeName] || 0;
                        bVal = b.attendanceCounts?.[classTypeName] || 0;
                      } else if (isStyleRankColumn(sortColumn)) {
                        const styleName = getStyleRankName(sortColumn);
                        // Sort by the rank's `order` from the style's
                        // beltConfig, NOT alphabetically -- otherwise
                        // "1st Degree" lands next to "10th Degree" and
                        // "White" sorts after "Purple". Build the
                        // name -> order lookup once for this column so
                        // we don't re-parse beltConfig per comparison.
                        const styleDef = availableStyles.find(
                          (s) => s.name.toLowerCase() === styleName.toLowerCase(),
                        );
                        const rankOrderByName = new Map<string, number>();
                        const beltConfig = (styleDef as { beltConfig?: string | null } | undefined)?.beltConfig;
                        if (beltConfig) {
                          try {
                            const parsed = JSON.parse(beltConfig);
                            if (parsed && Array.isArray(parsed.ranks)) {
                              for (const r of parsed.ranks as Array<{ name?: string; order?: number }>) {
                                if (r?.name && typeof r.order === "number") {
                                  rankOrderByName.set(r.name.toLowerCase(), r.order);
                                }
                              }
                            }
                          } catch { /* ignore */ }
                        }
                        // Members whose rank isn't in the beltConfig
                        // (deleted rank, typo, no rank at all) sort to
                        // the bottom regardless of direction so they
                        // don't scramble the top of the list.
                        const noRankSentinel = Number.MAX_SAFE_INTEGER;
                        const getRankOrder = (member: any) => {
                          let name: string | null = null;
                          if (member.primaryStyle === styleName) name = member.rank || null;
                          if (!name && member.stylesNotes) {
                            try {
                              const stylesArray = JSON.parse(member.stylesNotes);
                              if (Array.isArray(stylesArray)) {
                                const styleEntry = stylesArray.find((s: any) => s.name === styleName);
                                if (styleEntry?.rank) name = styleEntry.rank;
                              }
                            } catch { /* ignore */ }
                          }
                          if (!name) return noRankSentinel;
                          const idx = rankOrderByName.get(name.toLowerCase());
                          return typeof idx === "number" ? idx : noRankSentinel;
                        };
                        aVal = getRankOrder(a);
                        bVal = getRankOrder(b);
                      } else {
                        switch (sortColumn) {
                          case "firstName":
                            aVal = (a.firstName || "").toLowerCase();
                            bVal = (b.firstName || "").toLowerCase();
                            break;
                          case "lastName":
                            aVal = (a.lastName || "").toLowerCase();
                            bVal = (b.lastName || "").toLowerCase();
                            break;
                          case "status":
                            aVal = (a.status || "").toLowerCase();
                            bVal = (b.status || "").toLowerCase();
                            break;
                          case "memberNumber":
                            aVal = a.memberNumber || "";
                            bVal = b.memberNumber || "";
                            break;
                          case "email":
                            aVal = (a.email || "").toLowerCase();
                            bVal = (b.email || "").toLowerCase();
                            break;
                          case "phone":
                            aVal = a.phone || "";
                            bVal = b.phone || "";
                            break;
                          case "address":
                            aVal = formatMemberAddress(a).toLowerCase();
                            bVal = formatMemberAddress(b).toLowerCase();
                            break;
                          case "dateOfBirth":
                          case "age":
                            // Older members first on ascending age; DOB ascending = oldest first too.
                            aVal = a.dateOfBirth ? new Date(a.dateOfBirth).getTime() : Number.MAX_SAFE_INTEGER;
                            bVal = b.dateOfBirth ? new Date(b.dateOfBirth).getTime() : Number.MAX_SAFE_INTEGER;
                            if (sortColumn === "age") { const t = aVal; aVal = bVal; bVal = t; }
                            break;
                          case "emergencyContact":
                            aVal = formatEmergencyContact(a).toLowerCase();
                            bVal = formatEmergencyContact(b).toLowerCase();
                            break;
                          case "style":
                            aVal = (a.primaryStyle || "").toLowerCase();
                            bVal = (b.primaryStyle || "").toLowerCase();
                            break;
                          case "rank": {
                            // Same "sort by belt order, not alphabet"
                            // reasoning as the per-style rank column
                            // above. Each member's rank is scored via
                            // their primaryStyle's beltConfig.ranks[].order
                            // -- so "White (order 0)" always sorts
                            // before "Black 10th Degree (order 15)"
                            // even though "1" < "W" alphabetically.
                            const orderFor = (member: any): number => {
                              const styleName: string | null = member.primaryStyle || null;
                              const rankName: string | null = member.rank || null;
                              if (!styleName || !rankName) return Number.MAX_SAFE_INTEGER;
                              const styleDef = availableStyles.find(
                                (s) => s.name.toLowerCase() === styleName.toLowerCase(),
                              );
                              const beltConfig = (styleDef as { beltConfig?: string | null } | undefined)?.beltConfig;
                              if (!beltConfig) return Number.MAX_SAFE_INTEGER;
                              try {
                                const parsed = JSON.parse(beltConfig);
                                if (parsed && Array.isArray(parsed.ranks)) {
                                  const hit = (parsed.ranks as Array<{ name?: string; order?: number }>)
                                    .find((r) => r?.name?.toLowerCase() === rankName.toLowerCase());
                                  if (hit && typeof hit.order === "number") return hit.order;
                                }
                              } catch { /* ignore */ }
                              return Number.MAX_SAFE_INTEGER;
                            };
                            aVal = orderFor(a);
                            bVal = orderFor(b);
                            break;
                          }
                          case "nextRank":
                            // Alphabetical is fine here -- next-rank
                            // labels can span styles so there's no
                            // shared "belt order" scale to sort by.
                            aVal = computeNextRankFromPrimary(a, availableStyles).toLowerCase();
                            bVal = computeNextRankFromPrimary(b, availableStyles).toLowerCase();
                            break;
                          case "coach":
                            aVal = computeCoachFromPrimary(a).toLowerCase();
                            bVal = computeCoachFromPrimary(b).toLowerCase();
                            break;
                          case "promotionEligible":
                            // Eligible rows first (non-empty > empty),
                            // then alphabetically by style list within
                            // each group.
                            aVal = eligibleByMember.get(a.id) ? `0${eligibleByMember.get(a.id)}` : "1";
                            bVal = eligibleByMember.get(b.id) ? `0${eligibleByMember.get(b.id)}` : "1";
                            break;
                          case "latestPromotion":
                            // Sort by underlying timestamp so newest/oldest
                            // is correct instead of locale-string lex order
                            // ("7/1/2026" beats "12/2/2025" alphabetically).
                            aVal = latestPromotionTime(a);
                            bVal = latestPromotionTime(b);
                            break;
                          case "joinDate":
                            aVal = a.startDate ? new Date(a.startDate).getTime() : 0;
                            bVal = b.startDate ? new Date(b.startDate).getTime() : 0;
                            break;
                          case "waiver":
                            aVal = a.waiverSigned ? 1 : 0;
                            bVal = b.waiverSigned ? 1 : 0;
                            break;
                          case "hasPhoto":
                            aVal = a.photoUrl ? 1 : 0;
                            bVal = b.photoUrl ? 1 : 0;
                            break;
                          case "membershipType":
                            aVal = (a.membershipTypeName || "").toLowerCase();
                            bVal = (b.membershipTypeName || "").toLowerCase();
                            break;
                          case "membershipPlan":
                            aVal = (a.membershipPlanName || "").toLowerCase();
                            bVal = (b.membershipPlanName || "").toLowerCase();
                            break;
                          case "monthlyPayment":
                            aVal = a.monthlyPaymentCents || 0;
                            bVal = b.monthlyPaymentCents || 0;
                            break;
                          case "outstandingBalance":
                            aVal = a.outstandingBalanceCents || 0;
                            bVal = b.outstandingBalanceCents || 0;
                            break;
                          case "nextPaymentDate":
                            aVal = a.nextPaymentDate ? new Date(a.nextPaymentDate).getTime() : Number.MAX_SAFE_INTEGER;
                            bVal = b.nextPaymentDate ? new Date(b.nextPaymentDate).getTime() : Number.MAX_SAFE_INTEGER;
                            break;
                          case "lastPaymentDate":
                            aVal = a.lastPaymentDate ? new Date(a.lastPaymentDate).getTime() : 0;
                            bVal = b.lastPaymentDate ? new Date(b.lastPaymentDate).getTime() : 0;
                            break;
                          case "autoRenew":
                            aVal = a.autoRenew === true ? 1 : 0;
                            bVal = b.autoRenew === true ? 1 : 0;
                            break;
                          case "expirationDate":
                            aVal = a.membershipEndDate ? new Date(a.membershipEndDate).getTime() : Number.MAX_SAFE_INTEGER;
                            bVal = b.membershipEndDate ? new Date(b.membershipEndDate).getTime() : Number.MAX_SAFE_INTEGER;
                            break;
                          case "totalClasses":
                            aVal = a.attendanceCounts?.total || 0;
                            bVal = b.attendanceCounts?.total || 0;
                            break;
                          case "salesItems":
                            aVal = (a._purchase?.itemName || "").toLowerCase();
                            bVal = (b._purchase?.itemName || "").toLowerCase();
                            break;
                          case "salesTypes":
                            aVal = (a._purchase?.type || "").toLowerCase();
                            bVal = (b._purchase?.type || "").toLowerCase();
                            break;
                          case "salesAmount":
                            aVal = a._purchase?.amountCents || 0;
                            bVal = b._purchase?.amountCents || 0;
                            break;
                          case "salesDate":
                            aVal = a._purchase?.date ? new Date(a._purchase.date).getTime() : Number.MAX_SAFE_INTEGER;
                            bVal = b._purchase?.date ? new Date(b._purchase.date).getTime() : Number.MAX_SAFE_INTEGER;
                            break;
                          default:
                            aVal = "";
                            bVal = "";
                        }
                      }

                      // Compare values
                      if (typeof aVal === "number" && typeof bVal === "number") {
                        return sortAscending ? aVal - bVal : bVal - aVal;
                      }
                      const comparison = String(aVal).localeCompare(String(bVal));
                      return sortAscending ? comparison : -comparison;
                    }) : (
                      // Default sort for Monthly Payments report: soonest nextPaymentDate first.
                      isRecurringReport
                        ? [...membersToSort].sort((a: any, b: any) => {
                            const aT = a.nextPaymentDate ? new Date(a.nextPaymentDate).getTime() : Number.MAX_SAFE_INTEGER;
                            const bT = b.nextPaymentDate ? new Date(b.nextPaymentDate).getTime() : Number.MAX_SAFE_INTEGER;
                            return aT - bT;
                          })
                        : membersToSort
                    );

                    // Pagination calculations
                    const totalMembers = sortedMembers.length;
                    const totalPages = Math.ceil(totalMembers / membersPerPage);
                    const startIndex = (currentPage - 1) * membersPerPage;
                    const endIndex = Math.min(startIndex + membersPerPage, totalMembers);
                    const paginatedMembers = sortedMembers.slice(startIndex, endIndex);

                    // Row-expansion helper: emits one row per (member x
                    // selected style they have). Members with none of the
                    // chosen styles are dropped. When no styles are
                    // selected for display, passes the list through
                    // unchanged. Reused by the CSV + PDF export paths so
                    // downloads mirror the on-screen table.
                    const expandForReport = (list: any[]): any[] => {
                      const selectedStyles: string[] = activeReport.selectedStylesForRank || [];
                      if (selectedStyles.length === 0) return list;
                      const out: any[] = [];
                      for (const mBase of list) {
                        const activeNames = getMemberActiveStyleNames(mBase);
                        // Preserve the operator's cased spelling for
                        // the row label, but match on lowercase.
                        const matching = selectedStyles.filter((s) => activeNames.has(s.toLowerCase()));
                        if (matching.length === 0) continue;
                        for (const rowStyle of matching) out.push({ ...mBase, _reportStyle: rowStyle });
                      }
                      return out;
                    };

                    // Purchase collection + row expansion happen above
                    // via the hoisted block near `membersToSort` --
                    // needed there so sort can key on _purchase.* --
                    // and sortedMembers is now already expanded, so
                    // no additional helper is required here.

                    // Build enabledColIds + headerFor + cellText ONCE per render
                    // instead of inside every click handler. Both the CSV export
                    // and the PDF export (below) now walk the exact same column
                    // set and cell values -- previously the CSV handler owned
                    // this logic inline and any new export would have to
                    // duplicate ~200 lines to stay in sync.
                    const exportClassTypeCols: ColumnId[] = (activeReport.selectedClassTypes || []).map(
                      (ct) => `classType:${ct}` as ColumnId,
                    );
                    const exportStyleRankCols: ColumnId[] = activeReport.fields.showRankByStyle
                      ? (activeReport.selectedStylesForRank || []).map((style) => `styleRank:${style}` as ColumnId)
                      : [];
                    const exportStyleBeltSizeCols: ColumnId[] = activeReport.fields.showBeltSizeByStyle
                      ? (activeReport.selectedStylesForRank || []).map((style) => `styleBeltSize:${style}` as ColumnId)
                      : [];
                    // Belt Text + Coach per-style are retired for good.
                    const exportStyleBeltTextCols: ColumnId[] = [];
                    const exportStyleCoachCols: ColumnId[] = [];
                    const exportStyleNextRankCols: ColumnId[] = activeReport.fields.showNextRankByStyle
                      ? (activeReport.selectedStylesForRank || []).map((style) => `styleNextRank:${style}` as ColumnId)
                      : [];
                    const exportSavedOrder = activeReport.columnOrder || [];
                    const exportAllColumns: ColumnId[] = [
                      ...DEFAULT_COLUMN_ORDER,
                      ...exportStyleRankCols,
                      ...exportStyleBeltSizeCols,
                      ...exportStyleBeltTextCols,
                      ...exportStyleCoachCols,
                      ...exportStyleNextRankCols,
                      ...exportClassTypeCols,
                    ];
                    const exportColumnOrder: ColumnId[] = [
                      ...exportSavedOrder.filter((col) => exportAllColumns.includes(col)),
                      ...exportAllColumns.filter((col) => !exportSavedOrder.includes(col)),
                    ];
                    const enabledColIds: ColumnId[] = exportColumnOrder.filter((colId) => {
                      if (isClassTypeColumn(colId)) return (activeReport.selectedClassTypes || []).includes(getClassTypeName(colId));
                      if (isStyleRankColumn(colId)) return activeReport.fields.showRankByStyle && (activeReport.selectedStylesForRank || []).includes(getStyleRankName(colId));
                      if (isStyleBeltSizeColumn(colId)) return activeReport.fields.showBeltSizeByStyle && (activeReport.selectedStylesForRank || []).includes(getStyleBeltSizeName(colId));
                      if (isStyleBeltTextColumn(colId)) return false;
                      if (isStyleCoachColumn(colId)) return false;
                      if (isStyleNextRankColumn(colId)) return activeReport.fields.showNextRankByStyle && (activeReport.selectedStylesForRank || []).includes(getStyleNextRankName(colId));
                      switch (colId) {
                        case "firstName":
                        case "lastName": return true;
                        case "status": return activeReport.fields.showMemberStatus;
                        case "memberNumber": return activeReport.fields.showMemberNumber;
                        case "email": return activeReport.fields.showMemberEmails;
                        case "phone": return activeReport.fields.showMemberPhones;
                        case "address": return activeReport.fields.showMemberAddresses;
                        case "dateOfBirth": return activeReport.fields.showMemberDOB;
                        case "age": return activeReport.fields.showMemberAge;
                        case "emergencyContact": return activeReport.fields.showEmergencyContacts;
                        case "hasPhoto": return activeReport.fields.showHasPhoto;
                        // Legacy "primary" columns retired -- fall through
                        // to default: return false.
                        case "latestPromotion": return activeReport.fields.showLatestPromotion;
                        case "coach": return activeReport.fields.showCoach;
                        case "promotionEligible": return activeReport.fields.showPromotionEligible;
                        case "joinDate": return activeReport.fields.showJoinDate;
                        case "waiver": return activeReport.fields.showWaiverStatus;
                        case "membershipType": return activeReport.fields.showMembershipTypes;
                        case "membershipPlan": return activeReport.fields.showMembershipPlans;
                        case "monthlyPayment": return activeReport.fields.showMonthlyPayments;
                        case "outstandingBalance": return activeReport.fields.showOutstandingBalance;
                        case "nextPaymentDate": return activeReport.fields.showNextPaymentDate;
                        case "lastPaymentDate": return activeReport.fields.showLastPaymentDate;
                        case "autoRenew": return activeReport.fields.showAutoRenewStatus;
                        case "expirationDate": return activeReport.fields.showMembershipExpiring;
                        case "totalClasses": return activeReport.fields.showTotalClassCount;
                        case "salesItems": return activeReport.fields.showSalesLogItem;
                        case "salesTypes": return activeReport.fields.showSalesLogType;
                        case "salesAmount": return activeReport.fields.showSalesLogAmount;
                        case "salesDate": return activeReport.fields.showSalesLogDate;
                        default: return false;
                      }
                    });
                    // Prefer the Style's shortName in export headers too
                    // ("Kempo Current Rank" instead of "Hawaiian Kempo -
                    // Adult Current Rank"). Falls back to the full name.
                    const exportStyleLabel = (styleName: string): string => {
                      const match = availableStyles.find(
                        (s) => s.name.toLowerCase() === styleName.toLowerCase(),
                      );
                      return match?.shortName?.trim() || styleName;
                    };
                    const exportHeaderFor = (colId: ColumnId): string => {
                      if (isClassTypeColumn(colId)) {
                        const raw = getClassTypeName(colId);
                        return classTypeAliases[raw]?.trim() || raw;
                      }
                      // Flat CSV/PDF headers keep the style name inline so
                      // each column is unambiguous. The on-screen table
                      // stacks the same info on two lines instead.
                      if (isStyleRankColumn(colId)) return `${exportStyleLabel(getStyleRankName(colId))} Current Rank`;
                      if (isStyleBeltSizeColumn(colId)) return `${exportStyleLabel(getStyleBeltSizeName(colId))} Belt Size`;
                      if (isStyleNextRankColumn(colId)) return `${exportStyleLabel(getStyleNextRankName(colId))} Next Rank`;
                      if (isStyleBeltTextColumn(colId)) return "Belt Text";
                      if (isStyleCoachColumn(colId)) return "Coach";
                      if (colId === "totalClasses") return "Total Classes";
                      return COLUMN_LABELS[colId as BaseColumnId] || String(colId);
                    };
                    const exportCellText = (m: any, colId: ColumnId): string => {
                      if (isClassTypeColumn(colId)) return String(m.attendanceCounts?.[getClassTypeName(colId)] || 0);
                      if (isStyleRankColumn(colId)) {
                        const styleName = getStyleRankName(colId);
                        // Row-expanded exports: blank the cell in every
                        // per-style column that doesn't match this row's
                        // assigned style, mirroring the on-screen table.
                        if (m._reportStyle && m._reportStyle !== styleName) return "";
                        if (m.primaryStyle === styleName) return m.rank || "";
                        if (m.stylesNotes) {
                          try {
                            const arr = JSON.parse(m.stylesNotes);
                            if (Array.isArray(arr)) {
                              const e = arr.find((s: any) => s?.name === styleName);
                              if (e?.rank) return String(e.rank);
                            }
                          } catch { /* ignore */ }
                        }
                        return "";
                      }
                      if (isStyleBeltSizeColumn(colId)) {
                        const styleName = getStyleBeltSizeName(colId);
                        if (m._reportStyle && m._reportStyle !== styleName) return "";
                        if (m.stylesNotes) {
                          try {
                            const arr = JSON.parse(m.stylesNotes);
                            if (Array.isArray(arr)) {
                              const e = arr.find((s: any) => s?.name === styleName);
                              if (e?.beltSize) return String(e.beltSize);
                            }
                          } catch { /* ignore */ }
                        }
                        return "";
                      }
                      if (isStyleBeltTextColumn(colId)) {
                        const styleName = getStyleBeltTextName(colId);
                        if (m.stylesNotes) {
                          try {
                            const arr = JSON.parse(m.stylesNotes);
                            if (Array.isArray(arr)) {
                              const e = arr.find((s: any) => s?.name === styleName);
                              if (e?.beltText) return String(e.beltText);
                            }
                          } catch { /* ignore */ }
                        }
                        return "";
                      }
                      if (isStyleCoachColumn(colId)) {
                        return coachForStyle(m, getStyleCoachName(colId));
                      }
                      if (isStyleNextRankColumn(colId)) {
                        const styleName = getStyleNextRankName(colId);
                        if (m._reportStyle && m._reportStyle !== styleName) return "";
                        let currentRank: string | null = null;
                        if (m.stylesNotes) {
                          try {
                            const arr = JSON.parse(m.stylesNotes);
                            if (Array.isArray(arr)) {
                              const e = arr.find((s: any) => s?.name === styleName);
                              if (e?.rank) currentRank = String(e.rank);
                            }
                          } catch { /* ignore */ }
                        }
                        if (!currentRank && m.primaryStyle === styleName) currentRank = m.rank || null;
                        if (!currentRank) return "";
                        const styleDef = availableStyles.find((s) => s.name.toLowerCase() === styleName.toLowerCase());
                        let progression: Array<{ name: string; order: number }> = [];
                        const beltConfig = (styleDef as { beltConfig?: string | null } | undefined)?.beltConfig;
                        if (beltConfig) {
                          try {
                            const parsed = JSON.parse(beltConfig);
                            if (Array.isArray(parsed?.ranks)) {
                              progression = [...parsed.ranks].sort(
                                (a: { order?: number }, b: { order?: number }) => (a.order ?? 0) - (b.order ?? 0),
                              );
                            }
                          } catch { /* ignore */ }
                        }
                        if (progression.length === 0 && styleDef?.ranks) {
                          progression = [...styleDef.ranks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                        }
                        const idx = progression.findIndex((r) => r.name.toLowerCase() === currentRank!.toLowerCase());
                        if (idx < 0 || idx >= progression.length - 1) return "";
                        return progression[idx + 1].name;
                      }
                      switch (colId) {
                        case "firstName": return m.firstName || "";
                        case "lastName": return m.lastName || "";
                        case "status": return m.status || "";
                        case "memberNumber": return m.memberNumber ? String(m.memberNumber) : "";
                        case "hasPhoto": return m.photoUrl ? "Yes" : "No";
                        case "email": return m.email || "";
                        case "phone": return m.phone || "";
                        case "address": return formatMemberAddress(m);
                        case "dateOfBirth": return formatMemberDOB(m);
                        case "age": { const a = computeMemberAge(m); return a === null ? "" : String(a); }
                        case "emergencyContact": return formatEmergencyContact(m);
                        case "style": return m.primaryStyle || "";
                        case "rank": return m.rank || "";
                        case "nextRank": return computeNextRankFromPrimary(m, availableStyles);
                        case "latestPromotion": return computeLatestPromotion(m);
                        case "coach": return computeCoachFromPrimary(m);
                        case "promotionEligible": return eligibleByMember.get(m.id) || "";
                        case "joinDate": return formatDateDisplay(m.startDate);
                        case "waiver": return m.waiverSigned ? "Signed" : "Not Signed";
                        case "membershipType": return m.membershipTypeName || "";
                        case "membershipPlan": return m.membershipPlanName || "";
                        case "monthlyPayment": return `$${((m.monthlyPaymentCents || 0) / 100).toFixed(2)}`;
                        case "outstandingBalance": return `$${((m.outstandingBalanceCents || 0) / 100).toFixed(2)}`;
                        case "nextPaymentDate": return formatDateDisplay(m.nextPaymentDate);
                        case "lastPaymentDate": return formatDateDisplay(m.lastPaymentDate);
                        case "autoRenew": return m.autoRenew ? "Yes" : "No";
                        case "expirationDate": return formatDateDisplay(m.membershipEndDate);
                        case "totalClasses": return String(m.attendanceCounts?.total || 0);
                        case "salesItems": return m._purchase?.itemName || "";
                        case "salesTypes": return m._purchase?.type || "";
                        case "salesAmount": return m._purchase ? `$${(m._purchase.amountCents / 100).toFixed(2)}` : "";
                        case "salesDate": return m._purchase?.date ? formatDateDisplay(m._purchase.date) : "";
                        default: return "";
                      }
                    };

                    // Snapshot the Revenue Statistics tiles that are
                    // currently visible so PDF / CSV / print exports
                    // include them alongside the member table. Reads
                    // from activeRevenueTiles (render-time, filtered
                    // to this report's date range) so the exported
                    // numbers always match whichever report Cruz is
                    // viewing. Order mirrors the on-screen tiles.
                    const exportSummaryTiles: { label: string; value: string }[] = [];
                    if (activeRevenueTiles) {
                      if (activeReport.fields.showTotalRevenue) exportSummaryTiles.push({ label: "Total Revenue", value: formatCurrency(activeRevenueTiles.totalRevenue) });
                      if (activeReport.fields.showAvgTransaction) exportSummaryTiles.push({ label: "Avg Transaction", value: formatCurrency(activeRevenueTiles.avgTransactionValue) });
                      if (activeReport.fields.showTransactionCount) exportSummaryTiles.push({ label: "Transactions", value: String(activeRevenueTiles.transactionCount) });
                      if (activeReport.fields.showRevMemberships) exportSummaryTiles.push({ label: "Memberships", value: formatCurrency(activeRevenueTiles.revenueByType.membership || 0) });
                      if (activeReport.fields.showRevProducts) exportSummaryTiles.push({ label: "Products", value: formatCurrency(activeRevenueTiles.revenueByType.product || 0) });
                      if (activeReport.fields.showRevServices) exportSummaryTiles.push({ label: "Services", value: formatCurrency(activeRevenueTiles.revenueByType.service || 0) });
                      if (activeReport.fields.showRevPromotions) exportSummaryTiles.push({ label: "Promotions", value: formatCurrency(activeRevenueTiles.revenueByType.promotion || 0) });
                      if (activeReport.fields.showRevBundles) exportSummaryTiles.push({ label: "Bundles", value: formatCurrency(activeRevenueTiles.revenueByType.bundle || 0) });
                      if (activeReport.fields.showRevGiftCards) exportSummaryTiles.push({ label: "Gift Certificates", value: formatCurrency(activeRevenueTiles.revenueByType.gift || 0) });
                      if (activeReport.fields.showRevCredit) exportSummaryTiles.push({ label: "Credit Applied", value: formatCurrency(activeRevenueTiles.revenueByType.credit || 0) });
                      if (activeReport.fields.showRevPosAdmin) exportSummaryTiles.push({ label: "POS (admin)", value: formatCurrency(activeRevenueTiles.revenueBySource.staff) });
                      if (activeReport.fields.showRevMemberPortal) exportSummaryTiles.push({ label: "Member Portal", value: formatCurrency(activeRevenueTiles.revenueBySource.portal) });
                    }

                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 print:hidden">
                          <h4 className="text-xs font-medium text-gray-500 uppercase">
                            Member List ({filteredMembers.length})
                            {activeFilters.length > 0 && (
                              <span className="ml-2 text-gray-400 font-normal normal-case">
                                — {activeFilters.join(", ")}
                              </span>
                            )}
                            {activeReport.selectedStylesForRank && activeReport.selectedStylesForRank.length > 0 && (
                              <span className="ml-2 text-primary font-normal">
                                (Showing {activeReport.selectedStylesForRank.join(", ")} Ranks)
                              </span>
                            )}
                          </h4>
                          <div className="flex items-center gap-2 text-sm">
                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="text-xs rounded-md bg-primary px-3 py-1 font-semibold text-white hover:bg-primaryDark"
                            >
                              Print
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                // Client-side PDF export in the app's standard
                                // page format (letter, landscape). Same
                                // columns + rows + row order as the on-screen
                                // table (via the shared enabledColIds /
                                // exportHeaderFor / exportCellText hoisted
                                // above), so the printed PDF matches what
                                // the user sees.
                                const pdfHeaders = enabledColIds.map((c) => exportHeaderFor(c));
                                // Mirror on-screen row expansion so the PDF
                                // matches the table (one row per member x
                                // selected style they have).
                                const pdfRows = expandForReport(sortedMembers).map((m: any) => enabledColIds.map((c) => exportCellText(m, c)));
                                // Match the on-screen "text-primary" cells --
                                // the first-name / last-name columns are
                                // rendered as red Link labels in the table
                                // above, so their PDF twin should be too.
                                const primaryColumns: number[] = [];
                                enabledColIds.forEach((cid, i) => {
                                  if (cid === "firstName" || cid === "lastName") primaryColumns.push(i);
                                });
                                const pdf = generateReportPdf({
                                  title: activeReport.name,
                                  headers: pdfHeaders,
                                  rows: pdfRows,
                                  primaryColumns,
                                  summaryTiles: exportSummaryTiles,
                                });
                                const safeName = (activeReport.name || "report").replace(/[^a-z0-9-_ ]/gi, "").trim() || "report";
                                pdf.save(`${safeName}.pdf`);
                              }}
                              className="text-xs rounded-md bg-primary px-3 py-1 font-semibold text-white hover:bg-primaryDark"
                            >
                              Download PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                // Client-side CSV export of exactly the rows +
                                // columns currently shown for this report.
                                // Filtered members (pre-pagination) are the
                                // export set so the file has everything, not
                                // just the current page. Shares column /
                                // header / cell helpers with the PDF button
                                // above via hoisted enabledColIds /
                                // exportHeaderFor / exportCellText -- keeping
                                // this in one place stops the two exports
                                // from drifting.
                                const escapeCsv = (v: string): string => {
                                  if (v.includes(",") || v.includes('"') || v.includes("\n")) {
                                    return `"${v.replace(/"/g, '""')}"`;
                                  }
                                  return v;
                                };
                                // Summary tiles as key/value rows at the
                                // top of the CSV so the same numbers the
                                // admin sees on-screen ship with the file.
                                // Blank row separates the summary from the
                                // member table.
                                const summaryLines = exportSummaryTiles.length > 0
                                  ? [
                                      ...exportSummaryTiles.map((tile) => `${escapeCsv(tile.label)},${escapeCsv(tile.value)}`),
                                      "",
                                    ]
                                  : [];
                                const csvLines = [
                                  ...summaryLines,
                                  enabledColIds.map((c) => escapeCsv(exportHeaderFor(c))).join(","),
                                  ...expandForReport(sortedMembers).map((m: any) =>
                                    enabledColIds.map((c) => escapeCsv(exportCellText(m, c))).join(","),
                                  ),
                                ];
                                const csvBody = csvLines.join("\r\n");
                                const bom = "﻿"; // Excel recognizes UTF-8 with BOM
                                const blob = new Blob([bom + csvBody], { type: "text/csv;charset=utf-8;" });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = url;
                                const safeName = (activeReport.name || "report").replace(/[^a-z0-9-_ ]/gi, "").trim() || "report";
                                a.download = `${safeName}.csv`;
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                URL.revokeObjectURL(url);
                              }}
                              className="text-xs rounded-md bg-primary px-3 py-1 font-semibold text-white hover:bg-primaryDark"
                            >
                              Download CSV
                            </button>
                            <label className="text-gray-500">Show:</label>
                            <select
                              value={membersPerPage}
                              onChange={(e) => {
                                setMembersPerPage(Number(e.target.value));
                                setCurrentPage(1);
                              }}
                              className="border border-gray-300 rounded px-2 py-1 text-sm"
                            >
                              <option value={25}>25</option>
                              <option value={50}>50</option>
                              <option value={100}>100</option>
                            </select>
                            <span className="text-gray-500">per page</span>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          {(() => {
                            // Build the full list of available columns including class type, style rank, and per-style extras
                            const classTypeColumns: ColumnId[] = (activeReport.selectedClassTypes || []).map(
                              (ct) => `classType:${ct}` as ColumnId
                            );
                            const styleRankColumns: ColumnId[] = activeReport.fields.showRankByStyle
                              ? (activeReport.selectedStylesForRank || []).map((style) => `styleRank:${style}` as ColumnId)
                              : [];
                            const styleBeltSizeColumns: ColumnId[] = activeReport.fields.showBeltSizeByStyle
                              ? (activeReport.selectedStylesForRank || []).map((style) => `styleBeltSize:${style}` as ColumnId)
                              : [];
                            // Belt Text + Coach per-style are retired for good.
                            const styleBeltTextColumns: ColumnId[] = [];
                            const styleCoachColumns: ColumnId[] = [];
                            const styleNextRankColumns: ColumnId[] = activeReport.fields.showNextRankByStyle
                              ? (activeReport.selectedStylesForRank || []).map(
                                  (style) => `styleNextRank:${style}` as ColumnId
                                )
                              : [];

                            // Get saved column order, or use default + dynamic columns
                            const savedOrder = activeReport.columnOrder || [];

                            // Build column order: start with saved order, then add any missing columns
                            const allBaseColumns: ColumnId[] = [...DEFAULT_COLUMN_ORDER];
                            const allColumns: ColumnId[] = [
                              ...allBaseColumns,
                              ...styleRankColumns,
                              ...styleBeltSizeColumns,
                              ...styleBeltTextColumns,
                              ...styleCoachColumns,
                              ...styleNextRankColumns,
                              ...classTypeColumns,
                            ];

                            // Filter saved order to only include valid columns, then append any missing ones
                            const columnOrder: ColumnId[] = [
                              ...savedOrder.filter((col) => allColumns.includes(col)),
                              ...allColumns.filter((col) => !savedOrder.includes(col))
                            ];

                            const enabledColumns = columnOrder.filter((colId) => {
                              // Handle class type columns
                              if (isClassTypeColumn(colId)) {
                                const classTypeName = getClassTypeName(colId);
                                return (activeReport.selectedClassTypes || []).includes(classTypeName);
                              }
                              // Handle style rank columns
                              if (isStyleRankColumn(colId)) {
                                const styleName = getStyleRankName(colId);
                                return activeReport.fields.showRankByStyle
                                  && (activeReport.selectedStylesForRank || []).includes(styleName);
                              }
                              // Belt Size restored -- gated on showBeltSizeByStyle
                              // + the style being in selectedStylesForRank.
                              if (isStyleBeltSizeColumn(colId)) {
                                const styleName = getStyleBeltSizeName(colId);
                                return activeReport.fields.showBeltSizeByStyle
                                  && (activeReport.selectedStylesForRank || []).includes(styleName);
                              }
                              // Belt Text + Coach per-style retired for good.
                              if (isStyleBeltTextColumn(colId)) return false;
                              if (isStyleCoachColumn(colId)) return false;
                              // Handle style next-rank columns
                              if (isStyleNextRankColumn(colId)) {
                                const styleName = getStyleNextRankName(colId);
                                return activeReport.fields.showNextRankByStyle
                                  && (activeReport.selectedStylesForRank || []).includes(styleName);
                              }
                              // Handle base columns
                              switch (colId) {
                                case "firstName":
                                case "lastName":
                                  return true;
                                case "status":
                                  return activeReport.fields.showMemberStatus;
                                case "memberNumber":
                                  return activeReport.fields.showMemberNumber;
                                case "hasPhoto":
                                  return activeReport.fields.showHasPhoto;
                                case "email":
                                  return activeReport.fields.showMemberEmails;
                                case "phone":
                                  return activeReport.fields.showMemberPhones;
                                case "address":
                                  return activeReport.fields.showMemberAddresses;
                                case "dateOfBirth":
                                  return activeReport.fields.showMemberDOB;
                                case "age":
                                  return activeReport.fields.showMemberAge;
                                case "emergencyContact":
                                  return activeReport.fields.showEmergencyContacts;
                                // "style" / "rank" / "nextRank" base columns
                                // retired -- fall through to default: false.
                                // Row expansion + per-style columns replace
                                // the old "primary" concept.
                                case "latestPromotion":
                                  return activeReport.fields.showLatestPromotion;
                                case "coach":
                                  return activeReport.fields.showCoach;
                                case "promotionEligible":
                                  return activeReport.fields.showPromotionEligible;
                                case "joinDate":
                                  return activeReport.fields.showJoinDate;
                                case "waiver":
                                  return activeReport.fields.showWaiverStatus;
                                case "membershipType":
                                  return activeReport.fields.showMembershipTypes;
                                case "membershipPlan":
                                  return activeReport.fields.showMembershipPlans;
                                case "monthlyPayment":
                                  return activeReport.fields.showMonthlyPayments;
                                case "outstandingBalance":
                                  return activeReport.fields.showOutstandingBalance;
                                case "nextPaymentDate":
                                  return activeReport.fields.showNextPaymentDate;
                                case "lastPaymentDate":
                                  return activeReport.fields.showLastPaymentDate;
                                case "autoRenew":
                                  return activeReport.fields.showAutoRenewStatus;
                                case "expirationDate":
                                  return activeReport.fields.showMembershipExpiring;
                                case "totalClasses":
                                  return activeReport.fields.showTotalClassCount;
                                case "salesItems":
                                  return activeReport.fields.showSalesLogItem;
                                case "salesTypes":
                                  return activeReport.fields.showSalesLogType;
                                case "salesAmount":
                                  return activeReport.fields.showSalesLogAmount;
                                default:
                                  return false;
                              }
                            });

                            // Prefer the Style's shortName ("Kempo") over the
                            // full name ("Hawaiian Kempo - Adult") in per-style
                            // headers so long style names don't dominate the
                            // header row. Falls back to the full name when no
                            // shortName is set. Case-insensitive match on name.
                            const styleHeaderLabel = (styleName: string): string => {
                              const match = availableStyles.find(
                                (s) => s.name.toLowerCase() === styleName.toLowerCase(),
                              );
                              return match?.shortName?.trim() || styleName;
                            };

                            // Helper to render header for a column. Returns
                            // ReactNode (not string) so per-style columns can
                            // stack "Style / Rank" on two lines per Cruz's
                            // preferred header format.
                            const renderHeader = (colId: ColumnId): React.ReactNode => {
                              if (isClassTypeColumn(colId)) {
                                // Prefer the tenant-wide Class ID alias when
                                // set (e.g. "KB" for "Adults Kickboxing").
                                const raw = getClassTypeName(colId);
                                return classTypeAliases[raw]?.trim() || raw;
                              }
                              // Style-scoped columns show the style short name
                              // on the top line and the metric ("Current Rank"
                              // / "Next Rank" / "Belt Size") on the bottom.
                              if (isStyleRankColumn(colId)) {
                                return (
                                  <div className="leading-tight">
                                    <div>{styleHeaderLabel(getStyleRankName(colId))}</div>
                                    <div>Current Rank</div>
                                  </div>
                                );
                              }
                              if (isStyleNextRankColumn(colId)) {
                                return (
                                  <div className="leading-tight">
                                    <div>{styleHeaderLabel(getStyleNextRankName(colId))}</div>
                                    <div>Next Rank</div>
                                  </div>
                                );
                              }
                              if (isStyleBeltSizeColumn(colId)) {
                                return (
                                  <div className="leading-tight">
                                    <div>{styleHeaderLabel(getStyleBeltSizeName(colId))}</div>
                                    <div>Belt Size</div>
                                  </div>
                                );
                              }
                              // Retired per-style column types kept for type
                              // exhaustiveness even though the generator no
                              // longer emits them for new reports.
                              if (isStyleBeltTextColumn(colId)) return "Belt Text";
                              if (isStyleCoachColumn(colId)) return "Coach";
                              switch (colId) {
                                case "totalClasses":
                                  return "Total Classes";
                                default:
                                  return COLUMN_LABELS[colId as BaseColumnId];
                              }
                            };

                            return (
                              <table className="min-w-full text-sm">
                                <thead className="bg-white">
                                  <tr className="text-xs text-gray-500 uppercase">
                                    {enabledColumns.map((colId) => {
                                      // Every header centers except the
                                      // Member Details columns -- those stay
                                      // left-aligned so contact info reads
                                      // naturally along the column edge.
                                      const leftAlign = MEMBER_DETAIL_COLUMNS.has(colId as string);
                                      return (
                                      <th
                                        key={colId}
                                        draggable
                                        onDragStart={() => handleDragStart(colId)}
                                        onDragOver={(e) => {
                                          e.preventDefault();
                                          e.dataTransfer.dropEffect = "move";
                                        }}
                                        onDrop={(e) => {
                                          e.preventDefault();
                                          handleDrop(colId);
                                        }}
                                        onClick={() => handleColumnSort(colId)}
                                        className={`pb-2 font-medium cursor-pointer select-none hover:text-primary ${
                                          leftAlign ? "text-left" : "text-center"
                                        } ${
                                          draggingColumn === colId ? "bg-gray-100" : ""
                                        } ${
                                          sortColumn === colId ? "text-primary" : ""
                                        }`}
                                      >
                                        {renderHeader(colId)}
                                      </th>
                                      );
                                    })}
                                  </tr>
                                </thead>
                                <tbody>
                                  {paginatedMembers.flatMap((mBase: any) => {
                                    // Row expansion: when the report has any styles
                                    // selected for rank display, emit one row per
                                    // (member x selected style they have). A member
                                    // enrolled in Kore BJJ + Kempo where both are
                                    // selected gets two rows; someone with only one
                                    // gets one row; someone with neither is dropped
                                    // (per Cruz -- no blank rows for missing styles).
                                    // When no styles are selected, fall back to one
                                    // row per member so the report still renders
                                    // before the operator picks any styles.
                                    const selectedStyles: string[] = activeReport.selectedStylesForRank || [];
                                    let rows: any[];
                                    if (selectedStyles.length === 0) {
                                      rows = [mBase];
                                    } else {
                                      const activeNames = getMemberActiveStyleNames(mBase);
                                      const matching = selectedStyles.filter((s) => activeNames.has(s.toLowerCase()));
                                      if (matching.length === 0) return [];
                                      rows = matching.map((rowStyle) => ({ ...mBase, _reportStyle: rowStyle }));
                                    }
                                    return rows.map((m: any, rowIdx: number) => {
                                    const displayRank = m.rank || "—";
                                    // Determine which status to display based on active filters
                                    let displayStatus = m.status || "—";
                                    const memberStatus = (m.status || "").toUpperCase();

                                    const activeStatusFilters: string[] = [];
                                    if (activeReport.fields.showActiveMembers && memberStatus.includes("ACTIVE") && !memberStatus.includes("INACTIVE")) {
                                      activeStatusFilters.push("ACTIVE");
                                    }
                                    if (activeReport.fields.showProspects && memberStatus.includes("PROSPECT")) {
                                      activeStatusFilters.push("PROSPECT");
                                    }
                                    if (activeReport.fields.showInactiveMembers && memberStatus.includes("INACTIVE")) {
                                      activeStatusFilters.push("INACTIVE");
                                    }
                                    if (activeReport.fields.showBannedMembers && memberStatus.includes("BANNED")) {
                                      activeStatusFilters.push("BANNED");
                                    }
                                    if (activeReport.fields.showCoaches && memberStatus.includes("COACH")) {
                                      activeStatusFilters.push("COACH");
                                    }
                                    if (activeReport.fields.showParents && memberStatus.includes("PARENT")) {
                                      activeStatusFilters.push("PARENT");
                                    }

                                    if (activeStatusFilters.length === 1) {
                                      displayStatus = activeStatusFilters[0];
                                    }

                                    // Helper to render cell content for a column
                                    const renderCell = (colId: ColumnId) => {
                                      // Handle class type columns
                                      if (isClassTypeColumn(colId)) {
                                        const classTypeName = getClassTypeName(colId);
                                        return m.attendanceCounts?.[classTypeName] || 0;
                                      }
                                      // Handle style rank columns. With row
                                      // expansion, only populate the cell in the
                                      // column matching THIS row's assigned style
                                      // (m._reportStyle) so a two-row member
                                      // doesn't repeat their rank in every column.
                                      if (isStyleRankColumn(colId)) {
                                        const styleName = getStyleRankName(colId);
                                        if (m._reportStyle && m._reportStyle !== styleName) return "";
                                        if (m.primaryStyle === styleName) {
                                          return m.rank || "—";
                                        }
                                        if (m.stylesNotes) {
                                          try {
                                            const stylesArray = JSON.parse(m.stylesNotes);
                                            if (Array.isArray(stylesArray)) {
                                              const styleEntry = stylesArray.find((s: any) => s.name === styleName);
                                              if (styleEntry?.rank) {
                                                return styleEntry.rank;
                                              }
                                            }
                                          } catch {}
                                        }
                                        return "—";
                                      }
                                      // Handle style belt-size columns — read
                                      // beltSize from the member's stylesNotes
                                      // entry for the matching style. Row
                                      // expanded, so blank the cell in every
                                      // per-style column that doesn't match
                                      // this row's assigned style.
                                      if (isStyleBeltSizeColumn(colId)) {
                                        const styleName = getStyleBeltSizeName(colId);
                                        if (m._reportStyle && m._reportStyle !== styleName) return "";
                                        if (m.stylesNotes) {
                                          try {
                                            const arr = JSON.parse(m.stylesNotes);
                                            if (Array.isArray(arr)) {
                                              const entry = arr.find((s: any) => s?.name === styleName);
                                              if (entry?.beltSize) return String(entry.beltSize);
                                            }
                                          } catch {}
                                        }
                                        return "—";
                                      }
                                      // Handle style belt-text columns — read
                                      // beltText (embroidery) from the member's
                                      // stylesNotes entry for the matching style.
                                      if (isStyleBeltTextColumn(colId)) {
                                        const styleName = getStyleBeltTextName(colId);
                                        if (m.stylesNotes) {
                                          try {
                                            const arr = JSON.parse(m.stylesNotes);
                                            if (Array.isArray(arr)) {
                                              const entry = arr.find((s: any) => s?.name === styleName);
                                              if (entry?.beltText) return String(entry.beltText);
                                            }
                                          } catch {}
                                        }
                                        return "—";
                                      }
                                      // Handle style coach columns — read
                                      // coach (promoted-by name) from the
                                      // member's stylesNotes entry for the
                                      // matching style.
                                      if (isStyleCoachColumn(colId)) {
                                        const value = coachForStyle(m, getStyleCoachName(colId));
                                        return value || "—";
                                      }
                                      // Handle style next-rank columns — find
                                      // the member's current rank in the
                                      // style's ranks list (from availableStyles,
                                      // ordered by .order) and return the next
                                      // one. Returns "—" if at the top rank or
                                      // no matching style is enrolled.
                                      if (isStyleNextRankColumn(colId)) {
                                        const styleName = getStyleNextRankName(colId);
                                        // Only populate the cell in the column
                                        // matching this row's assigned style.
                                        if (m._reportStyle && m._reportStyle !== styleName) return "";
                                        let currentRank: string | null = null;
                                        if (m.stylesNotes) {
                                          try {
                                            const arr = JSON.parse(m.stylesNotes);
                                            if (Array.isArray(arr)) {
                                              const entry = arr.find((s: any) => s?.name === styleName);
                                              if (entry?.rank) currentRank = String(entry.rank);
                                            }
                                          } catch {}
                                        }
                                        if (!currentRank && m.primaryStyle === styleName) {
                                          currentRank = m.rank || null;
                                        }
                                        if (!currentRank) return "—";
                                        const styleDef = availableStyles.find(
                                          (s) => s.name.toLowerCase() === styleName.toLowerCase(),
                                        );
                                        // Prefer the granular beltConfig ranks
                                        // (matches how the progress bars work);
                                        // fall back to Style.ranks otherwise.
                                        let progressionRanks: Array<{ name: string; order: number }> = [];
                                        const beltConfig = (styleDef as { beltConfig?: string | null } | undefined)?.beltConfig;
                                        if (beltConfig) {
                                          try {
                                            const parsed = JSON.parse(beltConfig);
                                            if (Array.isArray(parsed?.ranks)) {
                                              progressionRanks = [...parsed.ranks].sort(
                                                (a: { order?: number }, b: { order?: number }) => (a.order ?? 0) - (b.order ?? 0),
                                              );
                                            }
                                          } catch {}
                                        }
                                        if (progressionRanks.length === 0 && styleDef?.ranks) {
                                          progressionRanks = [...styleDef.ranks].sort(
                                            (a, b) => (a.order ?? 0) - (b.order ?? 0),
                                          );
                                        }
                                        const idx = progressionRanks.findIndex(
                                          (r) => r.name.toLowerCase() === currentRank!.toLowerCase(),
                                        );
                                        if (idx < 0 || idx >= progressionRanks.length - 1) return "—";
                                        return progressionRanks[idx + 1].name;
                                      }
                                      // Handle base columns
                                      switch (colId) {
                                        case "firstName":
                                          // Walk-in pseudo-rows have no member
                                          // page to link to -- render plain
                                          // text in a muted italic so they
                                          // read as "not a member" at a glance.
                                          if (m._isWalkIn) {
                                            return <span className="text-gray-500 italic">{m.firstName}</span>;
                                          }
                                          return (
                                            <Link
                                              href={`/members/${m.id}?fromReport=${activeReport.id}`}
                                              className="text-primary hover:text-primaryDark hover:underline font-medium"
                                            >
                                              {m.firstName}
                                            </Link>
                                          );
                                        case "lastName":
                                          if (m._isWalkIn) {
                                            return <span className="text-gray-500 italic">{m.lastName}</span>;
                                          }
                                          return (
                                            <Link
                                              href={`/members/${m.id}?fromReport=${activeReport.id}`}
                                              className="text-primary hover:text-primaryDark hover:underline font-medium"
                                            >
                                              {m.lastName}
                                            </Link>
                                          );
                                        case "status":
                                          return displayStatus;
                                        case "memberNumber":
                                          return m.memberNumber || "—";
                                        case "hasPhoto":
                                          return m.photoUrl ? (
                                            <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">Yes</span>
                                          ) : (
                                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">No</span>
                                          );
                                        case "email":
                                          return m.email || "—";
                                        case "phone":
                                          return m.phone || "—";
                                        case "address":
                                          return formatMemberAddress(m) || "—";
                                        case "dateOfBirth":
                                          return formatMemberDOB(m) || "—";
                                        case "age": {
                                          const age = computeMemberAge(m);
                                          return age === null ? "—" : age;
                                        }
                                        case "emergencyContact":
                                          return formatEmergencyContact(m) || "—";
                                        case "style":
                                          return m.primaryStyle || "—";
                                        case "rank":
                                          return displayRank;
                                        case "nextRank": {
                                          const nr = computeNextRankFromPrimary(m, availableStyles);
                                          return nr || "—";
                                        }
                                        case "latestPromotion": {
                                          const lp = computeLatestPromotion(m);
                                          return lp || "—";
                                        }
                                        case "coach": {
                                          const c = computeCoachFromPrimary(m);
                                          return c || "—";
                                        }
                                        case "promotionEligible": {
                                          const styles = eligibleByMember.get(m.id);
                                          if (!styles) return <span className="text-gray-400">—</span>;
                                          // Green "Ready" pill mirroring the dashboard.
                                          return (
                                            <span className="inline-block rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-700" title={styles}>
                                              Ready{styles.includes(",") ? ` (${styles.split(",").length})` : ""}
                                            </span>
                                          );
                                        }
                                        case "joinDate":
                                          return formatDateDisplay(m.startDate) || "—";
                                        case "waiver":
                                          return m.waiverSigned ? "Signed" : "Not Signed";
                                        case "membershipType":
                                          return m.membershipTypeName || "—";
                                        case "membershipPlan":
                                          return m.membershipPlanName || "—";
                                        case "monthlyPayment":
                                          // Always render a dollar amount when the column is enabled
                                          // (was rendering "—" for 0, which made it look like the data
                                          // was missing instead of "no active priced membership").
                                          return `$${((m.monthlyPaymentCents || 0) / 100).toFixed(2)}`;
                                        case "outstandingBalance": {
                                          const cents = m.outstandingBalanceCents || 0;
                                          if (cents === 0) return <span className="text-gray-400">$0.00</span>;
                                          // Non-zero balance rendered in a warning-red tint so a report
                                          // scanning for delinquent members surfaces them instantly.
                                          return <span className="text-red-600 font-semibold">${(cents / 100).toFixed(2)}</span>;
                                        }
                                        case "nextPaymentDate":
                                          return formatDateDisplay(m.nextPaymentDate) || "—";
                                        case "lastPaymentDate":
                                          return formatDateDisplay(m.lastPaymentDate) || "—";
                                        case "autoRenew":
                                          return m.autoRenew === true ? "Yes" : m.autoRenew === false ? "No" : "—";
                                        case "expirationDate":
                                          return formatDateDisplay(m.membershipEndDate) || "—";
                                        case "totalClasses":
                                          return m.attendanceCounts?.total || 0;
                                        case "salesItems":
                                          return m._purchase?.itemName || "—";
                                        case "salesTypes":
                                          return m._purchase?.type || "—";
                                        case "salesAmount":
                                          return m._purchase ? `$${(m._purchase.amountCents / 100).toFixed(2)}` : "—";
                                        case "salesDate":
                                          return m._purchase?.date ? formatDateDisplay(m._purchase.date) : "—";
                                        default:
                                          return "—";
                                      }
                                    };

                                    return (
                                      <tr
                                        key={
                                          // Compose a key that stays unique
                                          // when a member is expanded into
                                          // multiple rows -- by style AND / OR
                                          // by purchase. Sharing m.id across
                                          // duplicated rows made React
                                          // reconcile them as the same node
                                          // and stack extra copies on every
                                          // sort click (Cruz's "list gets
                                          // longer each click" bug).
                                          [
                                            m.id,
                                            m._reportStyle || "",
                                            m._purchase
                                              ? `${m._purchase.itemName}|${m._purchase.type}|${m._purchase.amountCents}|${m._purchaseIdx ?? rowIdx}`
                                              : "",
                                          ].join("::")
                                        }
                                        className="border-t border-gray-100"
                                      >
                                        {enabledColumns.map((colId) => {
                                          // Cell alignment mirrors the header:
                                          // Member Details columns stay left,
                                          // everything else centers.
                                          const leftAlign = MEMBER_DETAIL_COLUMNS.has(colId as string);
                                          const nameCol = colId === "firstName" || colId === "lastName";
                                          return (
                                          <td
                                            key={colId}
                                            className={`py-2 ${nameCol ? "" : "text-gray-600"} ${leftAlign ? "text-left" : "text-center"}`}
                                          >
                                            {renderCell(colId)}
                                          </td>
                                          );
                                        })}
                                      </tr>
                                    );
                                    });
                                  })}
                                </tbody>
                                {isRecurringReport && (() => {
                                  // Total monthly payments across the whole filtered set
                                  // (not just the current page).
                                  const totalCents = sortedMembers.reduce(
                                    (sum: number, m: any) => sum + (m.monthlyPaymentCents || 0),
                                    0
                                  );
                                  const monthlyIdx = enabledColumns.indexOf("monthlyPayment");
                                  return (
                                    <tfoot>
                                      <tr className="border-t-2 border-gray-300 bg-gray-50 font-semibold">
                                        {enabledColumns.map((colId, idx) => {
                                          if (idx === 0) {
                                            return (
                                              <td key={colId} className="py-2 text-gray-700">
                                                Total ({sortedMembers.length})
                                              </td>
                                            );
                                          }
                                          if (colId === "monthlyPayment") {
                                            return (
                                              <td key={colId} className="py-2 text-gray-900">
                                                ${(totalCents / 100).toFixed(2)}
                                              </td>
                                            );
                                          }
                                          // Leave other columns blank, but if there's no monthlyPayment
                                          // column, fall back to last cell showing total.
                                          if (monthlyIdx === -1 && idx === enabledColumns.length - 1) {
                                            return (
                                              <td key={colId} className="py-2 text-gray-900 text-right">
                                                ${(totalCents / 100).toFixed(2)}
                                              </td>
                                            );
                                          }
                                          return <td key={colId} className="py-2" />;
                                        })}
                                      </tr>
                                    </tfoot>
                                  );
                                })()}
                              </table>
                            );
                          })()}
                        </div>
                        {/* Pagination Controls */}
                        {totalPages > 1 && (
                          <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 print:hidden">
                            <div className="text-sm text-gray-500">
                              Showing {startIndex + 1} to {endIndex} of {totalMembers} members
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setCurrentPage(1)}
                                disabled={currentPage === 1}
                                className="px-3 py-1 text-xs border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                First
                              </button>
                              <button
                                onClick={() => setCurrentPage(currentPage - 1)}
                                disabled={currentPage === 1}
                                className="px-3 py-1 text-xs border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                Previous
                              </button>
                              <span className="px-3 py-1 text-xs">
                                Page {currentPage} of {totalPages}
                              </span>
                              <button
                                onClick={() => setCurrentPage(currentPage + 1)}
                                disabled={currentPage === totalPages}
                                className="px-3 py-1 text-xs border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                Next
                              </button>
                              <button
                                onClick={() => setCurrentPage(totalPages)}
                                disabled={currentPage === totalPages}
                                className="px-3 py-1 text-xs border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                Last
                              </button>
                            </div>
                          </div>
                        )}
                        {/* Belt Order Tally -- aggregate order sheet for
                            the current filtered members. Per-member
                            breakdown was dropped as redundant with the
                            per-style Belt Size column in Section 2. */}
                        {activeReport.fields.showBeltOrderRoster && (() => {
                          // Constrain enrolments to the styles this report
                          // is scoped to -- otherwise a Kore BJJ member
                          // who is also enrolled in Kempo would drop a
                          // Kempo belt into a "Kore BJJ promotion" order.
                          // Priority: Style Filter (the "who to include"
                          // filter) wins; if unset, fall back to the
                          // Styles picker in Section 2 (Columns).
                          const scopedStyleNames = (activeReport.filterByStyles && activeReport.filterByStyles.length > 0)
                            ? activeReport.filterByStyles
                            : (activeReport.selectedStylesForRank || []);
                          const styleFilter: Set<string> | null = scopedStyleNames.length > 0
                            ? new Set(scopedStyleNames.map((s) => s.toLowerCase()))
                            : null;
                          const styleAllowed = (name: string) =>
                            !styleFilter || styleFilter.has(name.toLowerCase());

                          type Enrol = { memberId: string; memberName: string; style: string; rank: string; size: string };
                          const enrolments: Enrol[] = [];

                          // Testing-event mode: order the belt each person is
                          // testing FOR (testingForRank), in that test's style,
                          // at their belt size. Skips FAILED / NO_SHOW /
                          // CANCELLED so a completed test only counts passers.
                          const pickedTests = (activeReport.filterByTestingEvents || []).length > 0
                            ? availableTestingEvents.filter((ev) => activeReport.filterByTestingEvents!.includes(ev.id))
                            : [];
                          if (pickedTests.length > 0) {
                            const inReport = new Map<string, any>(sortedMembers.map((m: any) => [m.id, m]));
                            const SKIP = new Set(["FAILED", "NO_SHOW", "CANCELLED", "CANCELED"]);
                            // Does this style's rank list contain the given rank?
                            // Used to tell which style a multi-style tester is
                            // actually testing in.
                            const styleHasRank = (styleName: string, rankName: string | null) => {
                              if (!rankName) return false;
                              const def = availableStyles.find((s) => s.name.toLowerCase() === styleName.toLowerCase()) as
                                { beltConfig?: string | null; ranks?: Array<{ name: string }> } | undefined;
                              if (!def) return false;
                              const target = rankName.toLowerCase();
                              if (def.beltConfig) {
                                try {
                                  const cfg = JSON.parse(def.beltConfig);
                                  if (Array.isArray(cfg?.ranks) && cfg.ranks.some((r: { name?: string }) => r?.name?.toLowerCase() === target)) return true;
                                } catch {}
                              }
                              return !!def.ranks?.some((r) => r.name?.toLowerCase() === target);
                            };
                            for (const ev of pickedTests) {
                              let evStyles: string[] = [];
                              if (ev.styleNames) {
                                try { const p = JSON.parse(ev.styleNames); if (Array.isArray(p)) evStyles = p; } catch {}
                              }
                              if (evStyles.length === 0 && ev.styleName) evStyles = [ev.styleName];
                              // Only the test's styles that the report allows.
                              // Never falls back to a style outside this set.
                              const usableStyles = evStyles.filter((s) => styleAllowed(s));
                              if (usableStyles.length === 0) continue;
                              const usableLower = new Set(usableStyles.map((s) => s.toLowerCase()));
                              for (const p of ev.participants) {
                                if (SKIP.has((p.status || "").toUpperCase())) continue;
                                const m = inReport.get(p.memberId);
                                if (!m) continue;
                                let notes: Array<{ name?: string; rank?: string; beltSize?: string; active?: boolean }> = [];
                                if (m.stylesNotes) {
                                  try { const parsed = JSON.parse(m.stylesNotes); if (Array.isArray(parsed)) notes = parsed; } catch {}
                                }
                                // Member's enrolments in the usable test styles.
                                const candidates = notes.filter((n) => n?.name && usableLower.has(n.name.toLowerCase()));
                                // Pick the style they're really testing in:
                                // 1. the one whose rank list has the rank they're testing FOR
                                // 2. the one whose current rank matches their registration
                                // 3. single usable style on the test
                                const entry =
                                  candidates.find((n) => styleHasRank(n.name!, p.testingForRank))
                                  || candidates.find((n) => p.currentRank && n.rank && n.rank.toLowerCase() === p.currentRank.toLowerCase())
                                  || (candidates.length === 1 ? candidates[0] : undefined);
                                let styleForRow = entry?.name;
                                if (!styleForRow) {
                                  // Not enrolled in any usable style: only place them
                                  // if the rank pins down exactly one usable style.
                                  const byRank = usableStyles.filter((s) => styleHasRank(s, p.testingForRank));
                                  if (byRank.length === 1) styleForRow = byRank[0];
                                  else if (usableStyles.length === 1) styleForRow = usableStyles[0];
                                }
                                if (!styleForRow) continue;
                                enrolments.push({
                                  memberId: m.id,
                                  memberName: `${m.firstName} ${m.lastName}`.trim(),
                                  style: styleForRow,
                                  rank: p.testingForRank || p.currentRank || "—",
                                  size: (entry?.beltSize || "").trim() || "—",
                                });
                              }
                            }
                          }

                          for (const m of (pickedTests.length > 0 ? [] : sortedMembers)) {
                            let notes: Array<{ name?: string; rank?: string; beltSize?: string; active?: boolean }> = [];
                            if (m.stylesNotes) {
                              try { const parsed = JSON.parse(m.stylesNotes); if (Array.isArray(parsed)) notes = parsed; } catch {}
                            }
                            // Prefer the per-style notes (includes belt
                            // size). Fall back to the member's
                            // primaryStyle + top-level rank if there's no
                            // matching notes entry.
                            let pushedAny = false;
                            for (const n of notes) {
                              if (n?.active === false) continue;
                              if (!n?.name) continue;
                              if (!styleAllowed(n.name)) continue;
                              enrolments.push({
                                memberId: m.id,
                                memberName: `${m.firstName} ${m.lastName}`.trim(),
                                style: n.name,
                                rank: n.rank || "—",
                                size: (n.beltSize || "").trim() || "—",
                              });
                              pushedAny = true;
                            }
                            if (!pushedAny && m.primaryStyle && styleAllowed(m.primaryStyle)) {
                              enrolments.push({
                                memberId: m.id,
                                memberName: `${m.firstName} ${m.lastName}`.trim(),
                                style: m.primaryStyle,
                                rank: m.rank || "—",
                                size: "—",
                              });
                            }
                          }

                          if (enrolments.length === 0) {
                            return (
                              <div className="mt-6 border-t border-gray-200 pt-4">
                                <h4 className="text-xs font-medium text-gray-500 uppercase mb-2">Belt Order</h4>
                                <p className="text-sm text-gray-500">No enrolled styles found for the current member set.</p>
                              </div>
                            );
                          }

                          // Aggregate: Style -> Rank -> Size -> count.
                          type Bucket = { style: string; rank: string; size: string; count: number };
                          const tally = new Map<string, Bucket>();
                          for (const e of enrolments) {
                            const k = `${e.style}|||${e.rank}|||${e.size}`;
                            const b = tally.get(k);
                            if (b) b.count++;
                            else tally.set(k, { style: e.style, rank: e.rank, size: e.size, count: 1 });
                          }
                          const buckets = Array.from(tally.values()).sort((a, b) =>
                            a.style.localeCompare(b.style) || a.rank.localeCompare(b.rank) || a.size.localeCompare(b.size),
                          );

                          return (
                            <div className="mt-6 border-t border-gray-200 pt-4">
                              <h4 className="text-xs font-medium text-gray-500 uppercase mb-2">
                                Belt Order Tally ({buckets.length} unique {buckets.length === 1 ? "combination" : "combinations"})
                              </h4>
                              {pickedTests.length > 0 && (
                                <p className="text-[11px] text-gray-500 mb-2">
                                  Belts members are testing <span className="font-semibold">for</span> in: {pickedTests.map((t) => t.name).join(", ")}. Failed / no-shows excluded.
                                </p>
                              )}
                              <div className="overflow-x-auto">
                                <table className="min-w-full text-sm">
                                  <thead>
                                    <tr className="text-left text-xs text-gray-500 uppercase">
                                      <th className="pb-2 font-medium">Style</th>
                                      <th className="pb-2 font-medium">Rank</th>
                                      <th className="pb-2 font-medium">Size</th>
                                      <th className="pb-2 font-medium text-right">Order Qty</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {buckets.map((b, i) => (
                                      <tr key={i} className="border-t border-gray-100">
                                        <td className="py-1.5 text-gray-900 font-medium">{b.style}</td>
                                        <td className="py-1.5 text-gray-700">{b.rank}</td>
                                        <td className="py-1.5 text-gray-700">{b.size}</td>
                                        <td className="py-1.5 text-right font-semibold text-gray-900">{b.count}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          );
                        })()}
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Attendance Stats */}
              {(activeReport.fields.showTotalCheckIns || activeReport.fields.showAvgDailyCheckIns || activeReport.fields.showUniqueAttendees) && attendanceData && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Attendance Statistics</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {activeReport.fields.showTotalCheckIns && (
                      <div className="bg-white rounded-lg border border-gray-200 p-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs text-gray-500">Check-Ins</span>
                          <select
                            value={activeReport.fields.checkInPeriod || "total"}
                            onChange={(e) => updateReportConfig(activeReport.id, {
                              fields: { ...activeReport.fields, checkInPeriod: e.target.value as "daily" | "weekly" | "monthly" | "yearly" | "total" }
                            })}
                            className="text-[10px] border border-gray-200 rounded px-1 py-0.5 text-gray-600 focus:outline-none focus:ring-1 focus:ring-primary"
                          >
                            <option value="daily">Daily</option>
                            <option value="weekly">Weekly</option>
                            <option value="monthly">Monthly</option>
                            <option value="yearly">Yearly</option>
                            <option value="total">Total</option>
                          </select>
                        </div>
                        <p className="text-xl font-bold text-gray-900">
                          {activeReport.fields.checkInPeriod === "daily" ? attendanceData.dailyCheckIns :
                           activeReport.fields.checkInPeriod === "weekly" ? attendanceData.weeklyCheckIns :
                           activeReport.fields.checkInPeriod === "monthly" ? attendanceData.monthlyCheckIns :
                           activeReport.fields.checkInPeriod === "yearly" ? attendanceData.yearlyCheckIns :
                           attendanceData.totalCheckIns}
                        </p>
                      </div>
                    )}
                    {activeReport.fields.showAvgDailyCheckIns && <StatCard label="Avg Daily Check-Ins" value={attendanceData.avgDailyCheckIns} />}
                    {activeReport.fields.showUniqueAttendees && <StatCard label="Unique Attendees" value={attendanceData.uniqueAttendees} />}
                  </div>
                </div>
              )}

              {/* Attendance Detail Boxes - 3 column grid */}
              {attendanceData && (activeReport.fields.showTopAttendees || activeReport.fields.showAttendanceByDay ||
                activeReport.fields.showAttendanceByClass || activeReport.fields.showAttendanceByStyle ||
                activeReport.fields.showNoShowMembers) && (
                <div className="mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Top Attendees */}
                  {activeReport.fields.showTopAttendees && attendanceData.topAttendees.length > 0 && (
                    <div className="border border-gray-200 rounded-lg p-4 bg-white">
                      <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Top Attendees</h4>
                      <div className="space-y-2">
                        {attendanceData.topAttendees.map((attendee, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className="text-gray-700">
                              <span className="text-gray-400 mr-2">{i + 1}.</span>
                              {attendee.name}
                            </span>
                            <span className="font-medium text-gray-900">{attendee.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Attendance by Day */}
                  {activeReport.fields.showAttendanceByDay && attendanceData.attendanceByDay.some(d => d.count > 0) && (
                    <div className="border border-gray-200 rounded-lg p-4 bg-white">
                      <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Attendance by Day</h4>
                      <div className="space-y-2">
                        {attendanceData.attendanceByDay.map((day) => {
                          const maxCount = Math.max(...attendanceData.attendanceByDay.map((d) => d.count), 1);
                          const width = (day.count / maxCount) * 100;
                          return (
                            <div key={day.day} className="flex items-center gap-3">
                              <span className="text-xs text-gray-500 w-12">{day.day.slice(0, 3)}</span>
                              <div className="flex-1 h-3 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full bg-primary rounded-full" style={{ width: `${width}%` }}></div>
                              </div>
                              <span className="text-xs font-medium text-gray-700 w-6 text-right">{day.count}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Attendance by Class */}
                  {activeReport.fields.showAttendanceByClass && attendanceData.attendanceByClass.length > 0 && (
                    <div className="border border-gray-200 rounded-lg p-4 bg-white">
                      <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Attendance by Class</h4>
                      <div className="space-y-2">
                        {attendanceData.attendanceByClass.map((item, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className="text-gray-700 truncate mr-2">{item.className}</span>
                            <span className="font-medium text-gray-900 shrink-0">{item.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Attendance by Style */}
                  {activeReport.fields.showAttendanceByStyle && attendanceData.attendanceByStyle.length > 0 && (
                    <div className="border border-gray-200 rounded-lg p-4 bg-white">
                      <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Attendance by Style</h4>
                      <div className="space-y-2">
                        {attendanceData.attendanceByStyle.map((item, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className="text-gray-700">{item.style}</span>
                            <span className="font-medium text-primary">{item.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* No-Show Members */}
                  {activeReport.fields.showNoShowMembers && attendanceData.noShowMembers.length > 0 && (
                    <div className="border border-gray-200 rounded-lg p-4 bg-white">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-xs font-medium text-gray-500 uppercase">No-Shows</h4>
                        <select
                          value={activeReport.fields.noShowThreshold || "1month"}
                          onChange={(e) => updateReportConfig(activeReport.id, {
                            fields: { ...activeReport.fields, noShowThreshold: e.target.value as "1week" | "1month" | "3months" }
                          })}
                          className="text-[10px] border border-gray-200 rounded px-1 py-0.5 text-gray-600 focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                          <option value="1week">1+ Week</option>
                          <option value="1month">1+ Month</option>
                          <option value="3months">3+ Months</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        {attendanceData.noShowMembers.map((member, i) => (
                          <div key={i} className="flex justify-between text-sm">
                            <span className="text-gray-700 truncate mr-2">{member.name}</span>
                            <span className="text-gray-400 text-xs shrink-0">{member.lastAttendance}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Revenue Stats */}
              {(activeReport.fields.showTotalRevenue || activeReport.fields.showAvgTransaction || activeReport.fields.showTransactionCount
                || activeReport.fields.showRevMemberships || activeReport.fields.showRevProducts
                || activeReport.fields.showRevServices || activeReport.fields.showRevPromotions
                || activeReport.fields.showRevBundles || activeReport.fields.showRevGiftCards
                || activeReport.fields.showRevCredit || activeReport.fields.showRevPosAdmin
                || activeReport.fields.showRevMemberPortal
                || activeReport.fields.showMembershipRevenue || activeReport.fields.showPosRevenue) && activeRevenueTiles && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Revenue Statistics</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {activeReport.fields.showTotalRevenue && <StatCard label="Total Revenue" value={formatCurrency(activeRevenueTiles.totalRevenue)} large />}
                    {activeReport.fields.showAvgTransaction && <StatCard label="Avg Transaction" value={formatCurrency(activeRevenueTiles.avgTransactionValue)} />}
                    {activeReport.fields.showTransactionCount && <StatCard label="Transactions" value={activeRevenueTiles.transactionCount} />}
                    {/* Per-item-type tiles. Each is independently
                        toggleable. "Memberships" folds in recurring
                        auto-bill invoices too (added to revenueByType
                        .membership by the render-time derivation
                        above so switching a report's date range
                        immediately re-splits the tiles). */}
                    {activeReport.fields.showRevMemberships && <StatCard label="Memberships" value={formatCurrency(activeRevenueTiles.revenueByType.membership || 0)} />}
                    {activeReport.fields.showRevProducts && <StatCard label="Products" value={formatCurrency(activeRevenueTiles.revenueByType.product || 0)} />}
                    {activeReport.fields.showRevServices && <StatCard label="Services" value={formatCurrency(activeRevenueTiles.revenueByType.service || 0)} />}
                    {activeReport.fields.showRevPromotions && <StatCard label="Promotions" value={formatCurrency(activeRevenueTiles.revenueByType.promotion || 0)} />}
                    {activeReport.fields.showRevBundles && <StatCard label="Bundles" value={formatCurrency(activeRevenueTiles.revenueByType.bundle || 0)} />}
                    {activeReport.fields.showRevGiftCards && <StatCard label="Gift Certificates" value={formatCurrency(activeRevenueTiles.revenueByType.gift || 0)} />}
                    {activeReport.fields.showRevCredit && <StatCard label="Credit Applied" value={formatCurrency(activeRevenueTiles.revenueByType.credit || 0)} />}
                    {/* Per-source tiles: where the sale originated. */}
                    {activeReport.fields.showRevPosAdmin && <StatCard label="POS (admin)" value={formatCurrency(activeRevenueTiles.revenueBySource.staff)} />}
                    {activeReport.fields.showRevMemberPortal && <StatCard label="Member Portal" value={formatCurrency(activeRevenueTiles.revenueBySource.portal)} />}
                    {/* Legacy toggles kept so existing saved report
                        configs still render something recognizable.
                        Map them to the total-membership and total-POS
                        equivalents. */}
                    {activeReport.fields.showMembershipRevenue && !activeReport.fields.showRevMemberships && (
                      <StatCard label="Membership Revenue" value={formatCurrency(activeRevenueTiles.revenueByType.membership || 0)} />
                    )}
                    {activeReport.fields.showPosRevenue && !activeReport.fields.showRevPosAdmin && (
                      <StatCard label="POS Revenue" value={formatCurrency(activeRevenueTiles.revenueBySource.staff)} />
                    )}
                  </div>
                </div>
              )}

              {/* Revenue Trend Chart — only shown when explicitly toggled on */}
              {activeReport.fields.showRevenueTrend && revenueData && (Object.keys(revenueData.monthlyPosRevenue).length > 0 || Object.keys(revenueData.monthlyMembershipRevenue).length > 0) && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Revenue Trend</h4>
                  <div className="rounded-lg border border-gray-100 p-3 bg-white">
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={(() => {
                        const allMonths = new Set([
                          ...Object.keys(revenueData.monthlyPosRevenue),
                          ...Object.keys(revenueData.monthlyMembershipRevenue),
                        ]);
                        const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
                        return [...allMonths].sort().map((month) => {
                          const [, m] = month.split("-");
                          return {
                            month: monthNames[parseInt(m, 10) - 1] || m,
                            "POS Sales": (revenueData.monthlyPosRevenue[month] || 0) / 100,
                            "Membership": (revenueData.monthlyMembershipRevenue[month] || 0) / 100,
                          };
                        });
                      })()}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v: any) => `$${v}`} />
                        <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(0)}`, undefined]} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="POS Sales" fill="#c41111" radius={[2, 2, 0, 0]} />
                        <Bar dataKey="Membership" fill="#2563eb" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Revenue by Category Pie Chart */}
              {activeReport.fields.showSalesByCategory && revenueData && revenueData.salesByCategory.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Revenue by Category</h4>
                  <div className="rounded-lg border border-gray-100 p-3 bg-white">
                    <ResponsiveContainer width="100%" height={250}>
                      <PieChart>
                        <Pie
                          data={revenueData.salesByCategory.map((s) => ({
                            name: s.category,
                            value: s.revenue / 100,
                          }))}
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          dataKey="value"
                          label={({ name, percent }: any) =>
                            `${name || ""} ${((percent || 0) * 100).toFixed(0)}%`
                          }
                          labelLine={false}
                          style={{ fontSize: 10 }}
                        >
                          {revenueData.salesByCategory.map((_, i) => (
                            <Cell
                              key={i}
                              fill={["#c41111","#2563eb","#16a34a","#f59e0b","#8b5cf6","#ec4899","#6b7280"][i % 7]}
                            />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(0)}`, undefined]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Top Products Bar Chart */}
              {activeReport.fields.showTopProducts && revenueData && revenueData.topProducts.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Top Products by Revenue</h4>
                  <div className="rounded-lg border border-gray-100 p-3 bg-white">
                    <ResponsiveContainer width="100%" height={Math.max(200, revenueData.topProducts.length * 35)}>
                      <BarChart
                        data={revenueData.topProducts.map((p) => ({
                          name: p.name.length > 20 ? p.name.slice(0, 20) + "..." : p.name,
                          Revenue: p.revenue / 100,
                        }))}
                        layout="vertical"
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v: any) => `$${v}`} />
                        <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={120} />
                        <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(0)}`, undefined]} />
                        <Bar dataKey="Revenue" fill="#c41111" radius={[0, 2, 2, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Top Products Table */}
              {activeReport.fields.showTopProducts && revenueData && revenueData.topProducts.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Top Products / Services</h4>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500 uppercase">
                          <th className="pb-2 font-medium">Product</th>
                          <th className="pb-2 font-medium text-right">Qty Sold</th>
                          <th className="pb-2 font-medium text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {revenueData.topProducts.map((product, i) => (
                          <tr key={i} className="border-t border-gray-100">
                            <td className="py-2 text-gray-700">{product.name}</td>
                            <td className="py-2 text-right text-gray-600">{product.quantity}</td>
                            <td className="py-2 text-right font-medium text-gray-900">{formatCurrency(product.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Sales by Category */}
              {activeReport.fields.showSalesByCategory && revenueData && revenueData.salesByCategory.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Sales by Category</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {revenueData.salesByCategory.map((item, i) => (
                      <div key={i} className="rounded-lg border border-gray-200 p-3">
                        <p className="text-sm font-medium text-gray-900 capitalize">{item.category}</p>
                        <p className="text-xl font-bold text-primary">{formatCurrency(item.revenue)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sales Log table removed -- per Cruz, purchase info
                  now lives as columns on the Member List (see the
                  salesItems / salesTypes / salesAmount ColumnIds in
                  the members table above). */}

              {/* Retention Stats */}
              {(activeReport.fields.showRetentionRate || activeReport.fields.showNetGrowth || activeReport.fields.showChurnRate) && membershipData && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Retention & Growth</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {activeReport.fields.showNewMembers && <StatCard label="New Members" value={membershipData.newMembersThisPeriod} color="green" />}
                    {activeReport.fields.showCanceledMembers && <StatCard label="Canceled but Active" value={membershipData.canceledMembers} color="red" />}
                    {activeReport.fields.showNetGrowth && (
                      <StatCard
                        label="Net Growth (Period)"
                        value={membershipData.newMembersThisPeriod - membershipData.canceledThisPeriod}
                        color={membershipData.newMembersThisPeriod >= membershipData.canceledThisPeriod ? "green" : "red"}
                      />
                    )}
                    {activeReport.fields.showRetentionRate && (
                      <StatCard
                        label="Retention Rate"
                        value={membershipData.totalMembers > 0 ? `${Math.round(((membershipData.totalMembers - membershipData.canceledMembers) / membershipData.totalMembers) * 100)}%` : "N/A"}
                        color="blue"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Payment Info */}
              {activeReport.fields.showMonthlyPayments && paymentData && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Payment Information</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {(() => {
                      // Compute the Monthly Payments tile from the
                      // filtered member set for THIS report -- the
                      // fetch-time paymentData.monthlyPayments sums
                      // every member regardless of filters, which
                      // made the tile disagree with the visible
                      // list total (Cruz's "$7,978 tile vs $6,631
                      // list total"). Reads through the same
                      // filterMembersForReport helper the list uses,
                      // so tile and list always match.
                      const list = membershipData
                        ? filterMembersForReport(activeReport, membershipData.membersList)
                        : [];
                      const total = list.reduce(
                        (sum: number, m: any) => sum + (m.monthlyPaymentCents || 0),
                        0,
                      );
                      return <StatCard label="Monthly Payments" value={formatCurrency(total)} />;
                    })()}
                  </div>
                </div>
              )}

              {/* Failed Payments */}
              {activeReport.fields.showFailedPayments && paymentData && paymentData.failedPayments.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Failed Payments</h4>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500 uppercase">
                          <th className="pb-2 font-medium">Member</th>
                          <th className="pb-2 font-medium text-right">Amount</th>
                          <th className="pb-2 font-medium text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paymentData.failedPayments.map((payment, i) => (
                          <tr key={i} className="border-t border-gray-100">
                            <td className="py-2 text-gray-700">{payment.memberName}</td>
                            <td className="py-2 text-right text-red-600 font-medium">{formatCurrency(payment.amount)}</td>
                            <td className="py-2 text-right text-gray-600">{payment.date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Expiring Memberships */}
              {activeReport.fields.showMembershipExpiring && paymentData && paymentData.expiringMemberships.length > 0 && (
                <div className="mb-6">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-3">Expiring Memberships</h4>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-gray-500 uppercase">
                          <th className="pb-2 font-medium">Member</th>
                          <th className="pb-2 font-medium">Plan</th>
                          <th className="pb-2 font-medium text-right">Expiry Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paymentData.expiringMemberships.map((item, i) => (
                          <tr key={i} className="border-t border-gray-100">
                            <td className="py-2 text-gray-700">{item.memberName}</td>
                            <td className="py-2 text-gray-600">{item.plan}</td>
                            <td className="py-2 text-right text-orange-600 font-medium">{item.expiryDate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </ReportSection>
          </div>
        ) : (
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <p className="text-sm text-gray-500 mb-3">No reports enabled</p>
              <button
                type="button"
                onClick={() => addReport()}
                className="text-xs rounded-md bg-primary px-3 py-1 font-semibold text-white hover:bg-primaryDark"
              >
                Add a Report
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Report Modal */}
      {editingReport && editingConfig && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-lg bg-white shadow-lg flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold">Edit Report Settings</h2>
              <button
                type="button"
                onClick={cancelEditing}
                className="text-gray-500 hover:text-gray-700"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <div className="space-y-6">
                {/* Basic Settings */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Report Name</label>
                    <input
                      type="text"
                      value={editingConfig.name}
                      onChange={(e) => updateEditingConfig({ name: e.target.value })}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Date Range</label>
                    <select
                      value={editingConfig.dateRange}
                      onChange={(e) => updateEditingConfig({ dateRange: e.target.value as ReportDateRange })}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    >
                      <option value="today">Today</option>
                      <option value="week">Last 7 Days</option>
                      <option value="month">Last 30 Days</option>
                      <option value="quarter">Last 3 Months</option>
                      <option value="year">Last 12 Months</option>
                      <option value="custom">Custom Range</option>
                    </select>
                  </div>
                </div>

                {editingConfig.dateRange === "custom" && (
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Start Date</label>
                      <input
                        type="date"
                        value={editingConfig.customStartDate || ""}
                        onChange={(e) => updateEditingConfig({ customStartDate: e.target.value })}
                        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">End Date</label>
                      <input
                        type="date"
                        value={editingConfig.customEndDate || ""}
                        onChange={(e) => updateEditingConfig({ customEndDate: e.target.value })}
                        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Description</label>
                  <textarea
                    value={editingConfig.description}
                    onChange={(e) => updateEditingConfig({ description: e.target.value })}
                    rows={2}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                  />
                </div>

                {/* SECTION 1: Filter - Which members to include */}
                <div className="border-2 border-blue-200 rounded-lg p-4 bg-blue-50/30">
                  <h3 className="text-sm font-semibold text-blue-900 mb-1">1. Filter: Which Members to Include</h3>
                  <p className="text-xs text-blue-700 mb-4">Select which member types should appear in the report list</p>

                  <div className="space-y-2">
                    {FILTER_FIELDS.map((category) => {
                      const isExpanded = expandedFilterCategories.has(category.name);
                      const toggleExpand = () => {
                        setExpandedFilterCategories(prev => {
                          const newSet = new Set(prev);
                          if (newSet.has(category.name)) {
                            newSet.delete(category.name);
                          } else {
                            newSet.add(category.name);
                          }
                          return newSet;
                        });
                      };

                      // Calculate summary for collapsed view
                      let filterSummary = "";
                      if (category.fields.length > 0) {
                        const activeCount = category.fields.filter(f => (editingConfig.fields as any)[f.key]).length;
                        filterSummary = activeCount > 0 ? `${activeCount} selected` : "None";
                      } else if ((category as any).hasStyleCheckboxes) {
                        const count = (editingConfig.filterByStyles || []).length;
                        filterSummary = count > 0 ? `${count} selected` : "All";
                      } else if ((category as any).hasRankCheckboxes) {
                        const count = (editingConfig.filterByRanks || []).length;
                        filterSummary = count > 0 ? `${count} selected` : "All";
                      } else if ((category as any).hasMembershipTypeFilter) {
                        const count = (editingConfig.filterByMembershipTypes || []).length;
                        filterSummary = count > 0 ? `${count} selected` : "All";
                      } else if ((category as any).hasMembershipPlanFilter) {
                        const count = (editingConfig.filterByMembershipPlans || []).length;
                        filterSummary = count > 0 ? `${count} selected` : "All";
                      } else if ((category as any).hasCoachFilter) {
                        const count = (editingConfig.filterByCoaches || []).length;
                        filterSummary = count > 0 ? `${count} selected` : "All";
                      } else if ((category as any).hasTestingEventFilter) {
                        const count = (editingConfig.filterByTestingEvents || []).length;
                        filterSummary = count > 0 ? `${count} selected` : "Off";
                      }

                      return (
                        <div key={category.name} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                          {/* Collapsible Header */}
                          <button
                            type="button"
                            onClick={toggleExpand}
                            className="w-full flex items-center justify-between px-3 py-2 hover:bg-gray-50 transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <svg
                                className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? "rotate-90" : ""}`}
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                              </svg>
                              <h4 className="text-xs font-semibold text-gray-700 uppercase">{category.name}</h4>
                            </div>
                            <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                              {filterSummary}
                            </span>
                          </button>

                          {/* Expandable Content */}
                          {isExpanded && (
                            <div className="px-3 pb-3 pt-1 border-t border-gray-100">
                              {/* Select All / Clear buttons for checkbox fields */}
                              {category.fields.length > 0 && (
                                <div className="flex justify-end gap-2 mb-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleEditingCategoryFields(category.fields, true)}
                                    className="text-[10px] text-primary hover:text-primaryDark"
                                  >
                                    Select All
                                  </button>
                                  <span className="text-gray-300">|</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleEditingCategoryFields(category.fields, false)}
                                    className="text-[10px] text-gray-500 hover:text-gray-700"
                                  >
                                    Clear All
                                  </button>
                                </div>
                              )}

                              {/* Regular checkbox fields */}
                              {category.fields.length > 0 && (
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  {category.fields.map((field) => (
                                    <label key={field.key} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                      <input
                                        type="checkbox"
                                        checked={(editingConfig.fields as any)[field.key] || false}
                                        onChange={(e) => updateEditingField(field.key as keyof ReportDataFields, e.target.checked)}
                                        className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                      />
                                      <span className="text-xs">{field.label}</span>
                                    </label>
                                  ))}
                                </div>
                              )}

                              {/* Style Filter Checkboxes */}
                              {(category as any).hasStyleCheckboxes && availableStyles.length > 0 && (
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <label className="block text-xs font-medium text-gray-700">
                                      Styles
                                    </label>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByStyles: availableStyles.map(s => s.name) })}
                                        className="text-[10px] text-primary hover:text-primaryDark"
                                      >
                                        Select All
                                      </button>
                                      <span className="text-gray-300">|</span>
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByStyles: [] })}
                                        className="text-[10px] text-gray-500 hover:text-gray-700"
                                      >
                                        Clear
                                      </button>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {availableStyles.map((style) => (
                                      <label key={style.id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                        <input
                                          type="checkbox"
                                          checked={(editingConfig.filterByStyles || []).includes(style.name)}
                                          onChange={(e) => {
                                            const current = editingConfig.filterByStyles || [];
                                            if (e.target.checked) {
                                              updateEditingConfig({ filterByStyles: [...current, style.name] });
                                            } else {
                                              updateEditingConfig({ filterByStyles: current.filter((s) => s !== style.name) });
                                            }
                                          }}
                                          className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                        />
                                        <span className="text-xs">{style.name}</span>
                                      </label>
                                    ))}
                                  </div>
                                  <p className="text-[10px] text-gray-400 mt-1">
                                    {(editingConfig.filterByStyles || []).length === 0
                                      ? "No filter - showing all styles"
                                      : `Showing ${(editingConfig.filterByStyles || []).length} style(s)`}
                                  </p>
                                </div>
                              )}

                              {/* Rank Filter Checkboxes - Grouped by Style */}
                              {(category as any).hasRankCheckboxes && availableRanks.length > 0 && (() => {
                                // Restrict the rank picker to styles the operator
                                // has selected in the Style Filter. Prevents a
                                // Kempo rank from appearing in the list when the
                                // report only targets Kore BJJ. When no styles are
                                // chosen (filterByStyles empty), fall back to all
                                // styles so the picker still works before a Style
                                // Filter is set.
                                const styleFilter = editingConfig.filterByStyles || [];
                                const pickerStyles = styleFilter.length > 0
                                  ? availableStyles.filter(s => styleFilter.includes(s.name))
                                  : availableStyles;
                                const pickerRanks = availableRanks.filter(r =>
                                  pickerStyles.some(s => s.id === r.styleId)
                                );
                                return (
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <label className="block text-xs font-medium text-gray-700">
                                      Ranks {styleFilter.length > 0 ? `(from ${styleFilter.length} chosen style${styleFilter.length === 1 ? "" : "s"})` : "(by Style)"}
                                    </label>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByRanks: pickerRanks.map(r => `${r.styleName}:${r.name}`) })}
                                        className="text-[10px] text-primary hover:text-primaryDark"
                                      >
                                        Select All
                                      </button>
                                      <span className="text-gray-300">|</span>
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByRanks: [] })}
                                        className="text-[10px] text-gray-500 hover:text-gray-700"
                                      >
                                        Clear
                                      </button>
                                    </div>
                                  </div>
                                  {/* Group ranks by style */}
                                  <div className="space-y-3">
                                    {pickerStyles
                                      .filter(style => pickerRanks.some(r => r.styleId === style.id))
                                      .map((style) => {
                                        const styleRanks = pickerRanks
                                          .filter(r => r.styleId === style.id)
                                          .sort((a, b) => a.order - b.order);
                                        const allStyleRanksSelected = styleRanks.every(r =>
                                          (editingConfig.filterByRanks || []).includes(`${r.styleName}:${r.name}`)
                                        );
                                        return (
                                          <div key={style.id} className="border border-gray-200 rounded-md p-2">
                                            <div className="flex items-center justify-between mb-1">
                                              <span className="text-xs font-medium text-gray-600">{style.name}</span>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const current = editingConfig.filterByRanks || [];
                                                  const styleRankKeys = styleRanks.map(r => `${r.styleName}:${r.name}`);
                                                  if (allStyleRanksSelected) {
                                                    // Deselect all ranks for this style
                                                    updateEditingConfig({ filterByRanks: current.filter(r => !styleRankKeys.includes(r)) });
                                                  } else {
                                                    // Select all ranks for this style
                                                    const newRanks = [...new Set([...current, ...styleRankKeys])];
                                                    updateEditingConfig({ filterByRanks: newRanks });
                                                  }
                                                }}
                                                className="text-[10px] text-primary hover:text-primaryDark"
                                              >
                                                {allStyleRanksSelected ? "Clear" : "Select All"}
                                              </button>
                                            </div>
                                            <div className="columns-2 sm:columns-3 gap-2">
                                              {styleRanks.map((rank) => {
                                                const rankKey = `${rank.styleName}:${rank.name}`;
                                                return (
                                                  <label key={rank.id} className="flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer hover:text-gray-900 break-inside-avoid mb-1">
                                                    <input
                                                      type="checkbox"
                                                      checked={(editingConfig.filterByRanks || []).includes(rankKey)}
                                                      onChange={(e) => {
                                                        const current = editingConfig.filterByRanks || [];
                                                        if (e.target.checked) {
                                                          updateEditingConfig({ filterByRanks: [...current, rankKey] });
                                                        } else {
                                                          updateEditingConfig({ filterByRanks: current.filter((r) => r !== rankKey) });
                                                        }
                                                      }}
                                                      className="h-3.5 w-3.5 rounded border-gray-300 text-primary focus:ring-primary"
                                                    />
                                                    <span className="text-[11px]">{rank.name}</span>
                                                  </label>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        );
                                      })}
                                  </div>
                                  <p className="text-[10px] text-gray-400 mt-2">
                                    {(editingConfig.filterByRanks || []).length === 0
                                      ? "No filter - showing all ranks"
                                      : `Showing ${(editingConfig.filterByRanks || []).length} rank(s)`}
                                  </p>
                                </div>
                                );
                              })()}

                              {/* Membership Type Filter Checkboxes */}
                              {(category as any).hasMembershipTypeFilter && availableMembershipTypes.length > 0 && (
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <label className="block text-xs font-medium text-gray-700">
                                      Membership Types
                                    </label>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByMembershipTypes: availableMembershipTypes.map(mt => mt.name) })}
                                        className="text-[10px] text-primary hover:text-primaryDark"
                                      >
                                        Select All
                                      </button>
                                      <span className="text-gray-300">|</span>
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByMembershipTypes: [] })}
                                        className="text-[10px] text-gray-500 hover:text-gray-700"
                                      >
                                        Clear
                                      </button>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {availableMembershipTypes.map((mt) => (
                                      <label key={mt.id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                        <input
                                          type="checkbox"
                                          checked={(editingConfig.filterByMembershipTypes || []).includes(mt.name)}
                                          onChange={(e) => {
                                            const current = editingConfig.filterByMembershipTypes || [];
                                            if (e.target.checked) {
                                              updateEditingConfig({ filterByMembershipTypes: [...current, mt.name] });
                                            } else {
                                              updateEditingConfig({ filterByMembershipTypes: current.filter((t) => t !== mt.name) });
                                            }
                                          }}
                                          className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                        />
                                        <span className="text-xs">{mt.name}</span>
                                      </label>
                                    ))}
                                    {/* Option for members with no membership */}
                                    <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                      <input
                                        type="checkbox"
                                        checked={(editingConfig.filterByMembershipTypes || []).includes("No Membership")}
                                        onChange={(e) => {
                                          const current = editingConfig.filterByMembershipTypes || [];
                                          if (e.target.checked) {
                                            updateEditingConfig({ filterByMembershipTypes: [...current, "No Membership"] });
                                          } else {
                                            updateEditingConfig({ filterByMembershipTypes: current.filter((t) => t !== "No Membership") });
                                          }
                                        }}
                                        className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                      />
                                      <span className="text-xs text-gray-500 italic">No Membership</span>
                                    </label>
                                  </div>
                                  <p className="text-[10px] text-gray-400 mt-1">
                                    {(editingConfig.filterByMembershipTypes || []).length === 0
                                      ? "No filter - showing all membership types"
                                      : `Showing ${(editingConfig.filterByMembershipTypes || []).length} membership type(s)`}
                                  </p>
                                </div>
                              )}

                              {/* Membership Plan Filter Checkboxes */}
                              {(category as any).hasMembershipPlanFilter && availableMembershipPlans.length > 0 && (
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <label className="block text-xs font-medium text-gray-700">
                                      Membership Plans
                                    </label>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByMembershipPlans: availableMembershipPlans.map(mp => mp.name) })}
                                        className="text-[10px] text-primary hover:text-primaryDark"
                                      >
                                        Select All
                                      </button>
                                      <span className="text-gray-300">|</span>
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByMembershipPlans: [] })}
                                        className="text-[10px] text-gray-500 hover:text-gray-700"
                                      >
                                        Clear
                                      </button>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {availableMembershipPlans.map((mp) => (
                                      <label key={mp.id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                        <input
                                          type="checkbox"
                                          checked={(editingConfig.filterByMembershipPlans || []).includes(mp.name)}
                                          onChange={(e) => {
                                            const current = editingConfig.filterByMembershipPlans || [];
                                            if (e.target.checked) {
                                              updateEditingConfig({ filterByMembershipPlans: [...current, mp.name] });
                                            } else {
                                              updateEditingConfig({ filterByMembershipPlans: current.filter((p) => p !== mp.name) });
                                            }
                                          }}
                                          className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                        />
                                        <span className="text-xs">{mp.name}</span>
                                      </label>
                                    ))}
                                    {/* Option for members with no plan */}
                                    <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                      <input
                                        type="checkbox"
                                        checked={(editingConfig.filterByMembershipPlans || []).includes("No Plan")}
                                        onChange={(e) => {
                                          const current = editingConfig.filterByMembershipPlans || [];
                                          if (e.target.checked) {
                                            updateEditingConfig({ filterByMembershipPlans: [...current, "No Plan"] });
                                          } else {
                                            updateEditingConfig({ filterByMembershipPlans: current.filter((p) => p !== "No Plan") });
                                          }
                                        }}
                                        className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                      />
                                      <span className="text-xs text-gray-500 italic">No Plan</span>
                                    </label>
                                  </div>
                                  <p className="text-[10px] text-gray-400 mt-1">
                                    {(editingConfig.filterByMembershipPlans || []).length === 0
                                      ? "No filter - showing all membership plans"
                                      : `Showing ${(editingConfig.filterByMembershipPlans || []).length} membership plan(s)`}
                                  </p>
                                </div>
                              )}

                              {/* Coach Filter Checkboxes.
                                  Coach list is derived from the members
                                  we already loaded -- unique coach names
                                  found on any style entry in each
                                  member's stylesNotes. Not COACH-status
                                  members, since a member could have a
                                  placard coach who has since lost COACH
                                  status. */}
                              {(category as any).hasCoachFilter && (() => {
                                const coachNames = new Set<string>();
                                for (const m of membershipData?.membersList || []) {
                                  if (!m.stylesNotes) continue;
                                  try {
                                    const arr = JSON.parse(m.stylesNotes);
                                    if (!Array.isArray(arr)) continue;
                                    for (const s of arr as Array<{ coach?: string | null }>) {
                                      if (s?.coach && String(s.coach).trim()) coachNames.add(String(s.coach).trim());
                                    }
                                  } catch { /* ignore */ }
                                }
                                const sortedCoaches = Array.from(coachNames).sort((a, b) => a.localeCompare(b));
                                if (sortedCoaches.length === 0) {
                                  return (
                                    <div>
                                      <label className="block text-xs font-medium text-gray-700 mb-2">Coaches</label>
                                      <p className="text-[11px] text-gray-500 italic">
                                        No coaches are set on any member's placard yet. Set a Coach on a member's style entry to filter by it here.
                                      </p>
                                    </div>
                                  );
                                }
                                return (
                                  <div>
                                    <div className="flex items-center justify-between mb-2">
                                      <label className="block text-xs font-medium text-gray-700">Coaches</label>
                                      <div className="flex gap-2">
                                        <button
                                          type="button"
                                          onClick={() => updateEditingConfig({ filterByCoaches: sortedCoaches })}
                                          className="text-[10px] text-primary hover:text-primaryDark"
                                        >
                                          Select All
                                        </button>
                                        <span className="text-gray-300">|</span>
                                        <button
                                          type="button"
                                          onClick={() => updateEditingConfig({ filterByCoaches: [] })}
                                          className="text-[10px] text-gray-500 hover:text-gray-700"
                                        >
                                          Clear
                                        </button>
                                      </div>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                      {sortedCoaches.map((name) => (
                                        <label key={name} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                          <input
                                            type="checkbox"
                                            checked={(editingConfig.filterByCoaches || []).includes(name)}
                                            onChange={(e) => {
                                              const current = editingConfig.filterByCoaches || [];
                                              if (e.target.checked) {
                                                updateEditingConfig({ filterByCoaches: [...current, name] });
                                              } else {
                                                updateEditingConfig({ filterByCoaches: current.filter((c) => c !== name) });
                                              }
                                            }}
                                            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                          />
                                          <span className="text-xs">{name}</span>
                                        </label>
                                      ))}
                                      {/* Option for members with no coach set on any style */}
                                      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                        <input
                                          type="checkbox"
                                          checked={(editingConfig.filterByCoaches || []).includes("No Coach")}
                                          onChange={(e) => {
                                            const current = editingConfig.filterByCoaches || [];
                                            if (e.target.checked) {
                                              updateEditingConfig({ filterByCoaches: [...current, "No Coach"] });
                                            } else {
                                              updateEditingConfig({ filterByCoaches: current.filter((c) => c !== "No Coach") });
                                            }
                                          }}
                                          className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                        />
                                        <span className="text-xs text-gray-500 italic">No Coach</span>
                                      </label>
                                    </div>
                                    <p className="text-[10px] text-gray-400 mt-1">
                                      {(editingConfig.filterByCoaches || []).length === 0
                                        ? "No filter - showing all members regardless of coach"
                                        : `Showing ${(editingConfig.filterByCoaches || []).length} coach(es)`}
                                    </p>
                                  </div>
                                );
                              })()}

                              {(category as any).hasTestingEventFilter && (() => {
                                const selected = editingConfig.filterByTestingEvents || [];
                                const fmt = (d: string) =>
                                  new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
                                if (availableTestingEvents.length === 0) {
                                  return <p className="text-xs text-gray-500">No testing events yet.</p>;
                                }
                                return (
                                  <div>
                                    <div className="flex items-center justify-end mb-2">
                                      <button
                                        type="button"
                                        onClick={() => updateEditingConfig({ filterByTestingEvents: [] })}
                                        className="text-[10px] text-gray-500 hover:text-gray-700"
                                      >
                                        Clear
                                      </button>
                                    </div>
                                    <div className="space-y-1 max-h-60 overflow-y-auto">
                                      {availableTestingEvents.map((ev) => (
                                        <label key={ev.id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                          <input
                                            type="checkbox"
                                            checked={selected.includes(ev.id)}
                                            onChange={(e) => {
                                              updateEditingConfig({
                                                filterByTestingEvents: e.target.checked
                                                  ? [...selected, ev.id]
                                                  : selected.filter((id) => id !== ev.id),
                                              });
                                            }}
                                            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                          />
                                          <span className="text-xs">
                                            {ev.name}
                                            <span className="text-gray-400">
                                              {" · "}{fmt(ev.date)}{ev.endDate ? ` – ${fmt(ev.endDate)}` : ""}
                                              {" · "}{ev.participants.length} signed up
                                              {ev.status === "COMPLETED" ? " · Completed" : ""}
                                            </span>
                                          </span>
                                        </label>
                                      ))}
                                    </div>
                                    <p className="text-[10px] text-gray-400 mt-1">
                                      {selected.length === 0
                                        ? "No filter - includes members regardless of testing"
                                        : "Only members on these tests' rosters. Turn on Belt Order Tally (Section 2) to get the order for the belts they're testing for."}
                                    </p>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* SECTION 2: Columns - What info to display */}
                <div className="border-2 border-green-200 rounded-lg p-4 bg-green-50/30">
                  <h3 className="text-sm font-semibold text-green-900 mb-1">2. Columns: What Info to Display</h3>
                  <p className="text-xs text-green-700 mb-4">Select which columns of information to show for each member</p>

                  <div className="space-y-3">
                    {COLUMN_FIELDS.map((category) => {
                      // The Styles & Belt Ranks card is split into two
                      // subsections: STYLES first (which styles get a
                      // column set), then RANKS (which per-style column
                      // types to show + the non-style-specific promotion
                      // extras). Every other category renders as a plain
                      // field grid.
                      const isStylesAndRanks = category.name === "Styles & Belt Ranks";
                      return (
                      <div key={category.name} className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="text-xs font-semibold text-gray-700 uppercase">{category.name}</h4>
                          {!isStylesAndRanks && (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => toggleEditingCategoryFields(category.fields, true)}
                                className="text-[10px] text-primary hover:text-primaryDark"
                              >
                                Select All
                              </button>
                              <span className="text-gray-300">|</span>
                              <button
                                type="button"
                                onClick={() => toggleEditingCategoryFields(category.fields, false)}
                                className="text-[10px] text-gray-500 hover:text-gray-700"
                              >
                                Clear All
                              </button>
                            </div>
                          )}
                        </div>
                        {/* Styles subsection FIRST for Styles & Belt Ranks --
                            hidden entirely if the gym has no styles yet. */}
                        {isStylesAndRanks && availableStyles.length > 0 && (
                          <div className="mb-3">
                            <div className="flex items-center justify-between mb-2">
                              <label className="block text-xs font-medium text-gray-700 uppercase tracking-wide">
                                Styles
                              </label>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateEditingConfig({ selectedStylesForRank: availableStyles.map(s => s.name) })}
                                  className="text-[10px] text-primary hover:text-primaryDark"
                                >
                                  Select All
                                </button>
                                <span className="text-gray-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => updateEditingConfig({ selectedStylesForRank: [] })}
                                  className="text-[10px] text-gray-500 hover:text-gray-700"
                                >
                                  Clear
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {availableStyles.map((style) => (
                                <label key={style.id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                                  <input
                                    type="checkbox"
                                    checked={(editingConfig.selectedStylesForRank || []).includes(style.name)}
                                    onChange={(e) => {
                                      const current = editingConfig.selectedStylesForRank || [];
                                      if (e.target.checked) {
                                        updateEditingConfig({ selectedStylesForRank: [...current, style.name] });
                                      } else {
                                        updateEditingConfig({ selectedStylesForRank: current.filter(s => s !== style.name) });
                                      }
                                    }}
                                    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                                  />
                                  <span className="text-xs">{style.name}</span>
                                </label>
                              ))}
                            </div>
                            <p className="text-[10px] text-gray-400 mt-1">
                              {(editingConfig.selectedStylesForRank || []).length === 0
                                ? "No styles selected -- rank columns hidden"
                                : `Row expands per (member x selected style) for ${(editingConfig.selectedStylesForRank || []).length} style(s)`}
                            </p>
                          </div>
                        )}
                        {isStylesAndRanks && (
                          <div className="flex items-center justify-between mb-2">
                            <label className="block text-xs font-medium text-gray-700 uppercase tracking-wide">
                              Ranks
                            </label>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => toggleEditingCategoryFields(category.fields, true)}
                                className="text-[10px] text-primary hover:text-primaryDark"
                              >
                                Select All
                              </button>
                              <span className="text-gray-300">|</span>
                              <button
                                type="button"
                                onClick={() => toggleEditingCategoryFields(category.fields, false)}
                                className="text-[10px] text-gray-500 hover:text-gray-700"
                              >
                                Clear All
                              </button>
                            </div>
                          </div>
                        )}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {category.fields.map((field) => (
                            <label key={field.key} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                              <input
                                type="checkbox"
                                checked={(editingConfig.fields as any)[field.key] || false}
                                onChange={(e) => updateEditingField(field.key as keyof ReportDataFields, e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                              />
                              <span className="text-xs">{field.label}</span>
                            </label>
                          ))}
                        </div>
                        {/* Dynamic Class Type Selector */}
                        {(category as any).hasClassTypeSelector && availableClassTypes.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-gray-100">
                            <label className="block text-xs font-medium text-gray-700 mb-2">
                              Class Types to Show (each as separate column)
                            </label>
                            {/* Stacked list so each row can host both the
                                enable-checkbox and an inline "Class ID"
                                input. Aliases persist globally so every
                                report uses the same short label. */}
                            <div className="space-y-1.5">
                              {availableClassTypes.map((classType) => {
                                const checked = (editingConfig.selectedClassTypes || []).includes(classType);
                                return (
                                <div key={classType} className="flex items-center gap-2">
                                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900 flex-1 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        const current = editingConfig.selectedClassTypes || [];
                                        if (e.target.checked) {
                                          updateEditingConfig({ selectedClassTypes: [...current, classType] });
                                        } else {
                                          updateEditingConfig({ selectedClassTypes: current.filter((ct) => ct !== classType) });
                                        }
                                      }}
                                      className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary shrink-0"
                                    />
                                    <span className="text-xs truncate">{classType}</span>
                                  </label>
                                  <input
                                    type="text"
                                    defaultValue={classTypeAliases[classType] || ""}
                                    onBlur={(e) => {
                                      const next = e.target.value;
                                      if ((classTypeAliases[classType] || "") !== next.trim()) {
                                        void saveClassTypeAlias(classType, next);
                                      }
                                    }}
                                    placeholder="Class ID"
                                    title="Short label for this class type in report column headers. Leave blank to use the full class type name."
                                    className="w-28 rounded-md border border-gray-200 px-2 py-1 text-[11px] text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                                  />
                                </div>
                                );
                              })}
                            </div>
                            <p className="text-[10px] text-gray-400 mt-1">
                              Each selected class type will appear as a separate column showing the count for each member. Set a Class ID to shorten the column header (applies to every report).
                            </p>
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>

                {/* SECTION 3: Statistics - Summary data */}
                <div className="border-2 border-gray-200 rounded-lg p-4">
                  <h3 className="text-sm font-semibold text-gray-900 mb-1">3. Statistics & Charts (Optional)</h3>
                  <p className="text-xs text-gray-500 mb-4">Additional summary statistics and charts to include</p>

                  <div className="space-y-3">
                    {STATISTICS_FIELDS.map((category) => (
                      <div key={category.name} className="border border-gray-200 rounded-lg p-3">
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="text-xs font-semibold text-gray-700 uppercase">{category.name}</h4>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => toggleEditingCategoryFields(category.fields, true)}
                              className="text-[10px] text-primary hover:text-primaryDark"
                            >
                              Select All
                            </button>
                            <span className="text-gray-300">|</span>
                            <button
                              type="button"
                              onClick={() => toggleEditingCategoryFields(category.fields, false)}
                              className="text-[10px] text-gray-500 hover:text-gray-700"
                            >
                              Clear All
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {category.fields.map((field) => (
                            <label key={field.key} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer hover:text-gray-900">
                              <input
                                type="checkbox"
                                checked={(editingConfig.fields as any)[field.key] || false}
                                onChange={(e) => updateEditingField(field.key as keyof ReportDataFields, e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                              />
                              <span className="text-xs">{field.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 p-4 border-t border-gray-200 bg-gray-50">
              <button
                type="button"
                onClick={saveEditingConfig}
                className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
              >
                Save Changes
              </button>
              <button
                type="button"
                onClick={cancelEditing}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Reports Modal */}
      {showManageModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-lg bg-white p-5 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold">Manage Reports</h2>
              <button type="button" onClick={() => setShowManageModal(false)} className="text-xs text-gray-500 hover:text-gray-700">✕</button>
            </div>

            <p className="text-xs text-gray-500 mb-4">Enable, disable, edit, or delete reports. Changes are saved automatically.</p>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {reportConfigs.map((config) => (
                <div key={config.id} className="flex items-center justify-between p-3 rounded-md border border-gray-200 hover:border-gray-300">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={config.enabled}
                      onChange={(e) => updateReportConfig(config.id, { enabled: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                    />
                    <div>
                      <p className="text-sm font-medium text-gray-900">{config.name}</p>
                      <p className="text-xs text-gray-500">{config.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setShowManageModal(false); openEditModal(config.id); }}
                      className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (confirm(`Delete "${config.name}"?`)) deleteReport(config.id); }}
                      className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => { if (confirm("Reset all reports to defaults?")) resetToDefaults(); }}
                className="text-xs text-gray-500 hover:text-gray-800 underline-offset-2 hover:underline"
              >
                Reset to defaults
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setShowManageModal(false); addReport(); }}
                  className="rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Add Report
                </button>
                <button
                  type="button"
                  onClick={() => setShowManageModal(false)}
                  className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </AppLayout>
  );
}

function StatCard({ label, value, color, large }: { label: string; value: string | number; color?: "green" | "yellow" | "red" | "blue" | "gray"; large?: boolean }) {
  const colorClasses = { green: "text-green-600", yellow: "text-yellow-600", red: "text-red-600", blue: "text-blue-600", gray: "text-gray-600" };
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <p className="text-xs text-gray-500 uppercase font-medium mb-1">{label}</p>
      <p className={`${large ? "text-2xl" : "text-xl"} font-bold ${color ? colorClasses[color] : "text-gray-900"}`}>{value}</p>
    </div>
  );
}

function ReportSection({ title, dateRangeLabel, onEdit, onDuplicate, onDelete, children }: { title: string; dateRangeLabel: string; onEdit: () => void; onDuplicate: () => void; onDelete: () => void; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between mb-4 print:hidden">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          <p className="text-xs text-gray-500">{dateRangeLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onEdit} className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark">Edit</button>
          <button type="button" onClick={onDuplicate} className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark" title="Create a copy of this report you can rename and tweak independently">Duplicate</button>
          <button type="button" onClick={onDelete} className="rounded-md border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100">Delete</button>
        </div>
      </div>
      {children}
    </section>
  );
}
