"use client";

import { useEffect, useMemo, useState } from "react";

type Row = {
  rowId: string;
  itemId: string;
  item: string;
  variant: string;
  type: string;
  category: string;
  sku: string;
  quantity: number;
  costCents: number | null;
  priceCents: number;
  reorderThreshold: number | null;
  active: boolean;
  online: boolean;
};

type ColKey =
  | "item" | "variant" | "type" | "category" | "sku" | "quantity"
  | "cost" | "price" | "margin" | "stockCost" | "stockRetail";

const COLUMNS: { key: ColKey; label: string; numeric?: boolean; defaultOn: boolean }[] = [
  { key: "item", label: "Item", defaultOn: true },
  { key: "variant", label: "Variant", defaultOn: true },
  { key: "type", label: "Type", defaultOn: true },
  { key: "category", label: "Category", defaultOn: false },
  { key: "sku", label: "SKU", defaultOn: false },
  { key: "quantity", label: "Qty", numeric: true, defaultOn: true },
  { key: "cost", label: "Cost", numeric: true, defaultOn: true },
  { key: "price", label: "Price", numeric: true, defaultOn: true },
  { key: "margin", label: "Margin", numeric: true, defaultOn: false },
  { key: "stockCost", label: "Stock Value (Cost)", numeric: true, defaultOn: false },
  { key: "stockRetail", label: "Stock Value (Retail)", numeric: true, defaultOn: false },
];

const COLS_STORAGE = "reports.inventory.columns";
const money = (c: number | null) => (c == null ? "" : `$${(c / 100).toFixed(2)}`);

// Sortable / displayable value for a column.
function value(r: Row, k: ColKey): string | number | null {
  switch (k) {
    case "item": return r.item;
    case "variant": return r.variant;
    case "type": return r.type;
    case "category": return r.category;
    case "sku": return r.sku;
    case "quantity": return r.quantity;
    case "cost": return r.costCents;
    case "price": return r.priceCents;
    case "margin": return r.costCents == null ? null : r.priceCents - r.costCents;
    case "stockCost": return r.costCents == null ? null : r.costCents * r.quantity;
    case "stockRetail": return r.priceCents * r.quantity;
  }
}

function display(r: Row, k: ColKey): string {
  const v = value(r, k);
  if (k === "quantity") return String(v);
  if (["cost", "price", "margin", "stockCost", "stockRetail"].includes(k)) return money(v as number | null);
  return (v as string) || "";
}

// Built-in "Inventory" report tab on /reports: every POS item (one row
// per variant), with Item / Variant / Type / Cost / Price and optional
// extra columns, filters, totals, Print and CSV.
export default function InventoryReportPanel() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortKey, setSortKey] = useState<ColKey>("item");
  const [sortAsc, setSortAsc] = useState(true);

  const [cols, setCols] = useState<ColKey[]>(COLUMNS.filter((c) => c.defaultOn).map((c) => c.key));
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLS_STORAGE) || "null");
      if (Array.isArray(saved) && saved.length > 0) setCols(saved.filter((k) => COLUMNS.some((c) => c.key === k)));
    } catch { /* ignore */ }
  }, []);
  const toggleCol = (k: ColKey) => {
    const next = cols.includes(k) ? cols.filter((c) => c !== k) : COLUMNS.map((c) => c.key).filter((c) => c === k || cols.includes(c));
    setCols(next);
    try { localStorage.setItem(COLS_STORAGE, JSON.stringify(next)); } catch { /* ignore */ }
  };

  useEffect(() => {
    fetch("/api/reports/inventory")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => setRows(d.rows || []))
      .catch(() => setError("Couldn't load inventory."))
      .finally(() => setLoading(false));
  }, []);

  const types = useMemo(() => Array.from(new Set(rows.map((r) => r.type).filter(Boolean))).sort(), [rows]);
  const categories = useMemo(() => Array.from(new Set(rows.map((r) => r.category).filter(Boolean))).sort(), [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (!showInactive && !r.active) return false;
      if (typeFilter && r.type !== typeFilter) return false;
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (inStockOnly && r.quantity <= 0) return false;
      if (lowStockOnly && !(r.reorderThreshold != null ? r.quantity <= r.reorderThreshold : r.quantity <= 0)) return false;
      if (q && ![r.item, r.variant, r.sku, r.type, r.category].some((s) => s.toLowerCase().includes(q))) return false;
      return true;
    });
    return list.sort((a, b) => {
      const va = value(a, sortKey);
      const vb = value(b, sortKey);
      let d: number;
      if (va == null && vb == null) d = 0;
      else if (va == null) d = 1;
      else if (vb == null) d = -1;
      else if (typeof va === "number" && typeof vb === "number") d = va - vb;
      else d = String(va).localeCompare(String(vb), undefined, { numeric: true });
      if (d === 0 && sortKey !== "item") d = a.item.localeCompare(b.item) || a.variant.localeCompare(b.variant, undefined, { numeric: true });
      return sortAsc || va == null || vb == null ? d : -d;
    });
  }, [rows, search, typeFilter, categoryFilter, showInactive, lowStockOnly, inStockOnly, sortKey, sortAsc]);

  const totals = useMemo(() => ({
    quantity: shown.reduce((s, r) => s + r.quantity, 0),
    stockCost: shown.reduce((s, r) => s + (r.costCents ?? 0) * r.quantity, 0),
    stockRetail: shown.reduce((s, r) => s + r.priceCents * r.quantity, 0),
    missingCost: shown.filter((r) => r.costCents == null).length,
  }), [shown]);

  const visibleCols = COLUMNS.filter((c) => cols.includes(c.key));

  const clickSort = (k: ColKey) => {
    if (sortKey === k) setSortAsc(!sortAsc);
    else { setSortKey(k); setSortAsc(true); }
  };

  const downloadCsv = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [
      visibleCols.map((c) => esc(c.label)).join(","),
      ...shown.map((r) => visibleCols.map((c) => esc(display(r, c.key))).join(",")),
      visibleCols.map((c, i) =>
        i === 0 ? "Total"
        : c.key === "quantity" ? String(totals.quantity)
        : c.key === "stockCost" ? money(totals.stockCost)
        : c.key === "stockRetail" ? money(totals.stockRetail)
        : "").join(","),
    ];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const chk = "accent-red-600";

  if (loading) return <div className="py-8 text-sm text-gray-500">Loading inventory...</div>;
  if (error) return <div className="py-8 text-sm text-red-600">{error}</div>;

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-lg border border-gray-200 bg-white p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium uppercase text-gray-500 mb-1">Search</label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Item, variant, SKU..."
              className="rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase text-gray-500 mb-1">Type</label>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm">
              <option value="">All Types</option>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {categories.length > 0 && (
            <div>
              <label className="block text-[11px] font-medium uppercase text-gray-500 mb-1">Category</label>
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm">
                <option value="">All Categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}
          <label className="flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className={chk} checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
            In stock only
          </label>
          <label className="flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className={chk} checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
            Low / out of stock
          </label>
          <label className="flex items-center gap-1.5 text-sm text-gray-700">
            <input type="checkbox" className={chk} checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Include inactive items
          </label>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase text-gray-500 mb-1">Columns</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {COLUMNS.map((c) => (
              <label key={c.key} className="flex items-center gap-1.5 text-sm text-gray-700">
                <input type="checkbox" className={chk} checked={cols.includes(c.key)} onChange={() => toggleCol(c.key)} />
                {c.label}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Summary + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          <span className="font-semibold text-gray-900">{shown.length}</span> {shown.length === 1 ? "line" : "lines"} ·{" "}
          <span className="font-semibold text-gray-900">{totals.quantity}</span> units ·{" "}
          stock at cost <span className="font-semibold text-gray-900">{money(totals.stockCost)}</span> ·{" "}
          at retail <span className="font-semibold text-gray-900">{money(totals.stockRetail)}</span>
          {totals.missingCost > 0 && (
            <span className="text-amber-600"> ({totals.missingCost} without a cost)</span>
          )}
        </p>
        <div className="flex gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark">Print</button>
          <button type="button" onClick={downloadCsv} className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primaryDark">Download CSV</button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              {visibleCols.map((c) => (
                <th
                  key={c.key}
                  onClick={() => clickSort(c.key)}
                  className={`cursor-pointer select-none whitespace-nowrap px-3 py-2 text-xs font-semibold uppercase text-gray-500 hover:text-gray-800 ${c.numeric ? "text-right" : "text-left"}`}
                >
                  {c.label}{sortKey === c.key ? (sortAsc ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.length === 0 ? (
              <tr><td colSpan={visibleCols.length} className="px-3 py-6 text-center text-gray-500">No items match these filters.</td></tr>
            ) : shown.map((r) => {
              const low = r.reorderThreshold != null ? r.quantity <= r.reorderThreshold : r.quantity <= 0;
              return (
                <tr key={r.rowId} className={r.active ? "" : "text-gray-400"}>
                  {visibleCols.map((c) => (
                    <td
                      key={c.key}
                      className={`whitespace-nowrap px-3 py-1.5 ${c.numeric ? "text-right tabular-nums" : ""} ${c.key === "quantity" && low ? "font-semibold text-red-600" : ""}`}
                    >
                      {display(r, c.key)}
                      {c.key === "item" && !r.active && <span className="ml-1 text-[10px] uppercase">(inactive)</span>}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {shown.length > 0 && (
            <tfoot className="bg-gray-50 font-semibold">
              <tr>
                {visibleCols.map((c, i) => (
                  <td key={c.key} className={`px-3 py-2 ${c.numeric ? "text-right tabular-nums" : ""}`}>
                    {i === 0 ? "Total"
                      : c.key === "quantity" ? totals.quantity
                      : c.key === "stockCost" ? money(totals.stockCost)
                      : c.key === "stockRetail" ? money(totals.stockRetail)
                      : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
