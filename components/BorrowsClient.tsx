"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Table,
  TableHeader,
  TableColumn,
  TableBody,
  TableRow,
  TableCell,
  Input,
  Button,
  Chip,
  Card,
  CardBody,
  Select,
  SelectItem,
  DateRangePicker,
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  useDisclosure,
} from "@heroui/react";
import type { DateValue } from "@react-types/datepicker";
import type { RangeValue } from "@react-types/shared";
import { getLocalTimeZone, today } from "@internationalized/date";
import { LayoutGrid, List as ListIcon, Phone, Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { inr, parseAmt, todayLocalISO } from "@/lib/staffPay";
import { INVESTMENT_CATEGORIES } from "@/lib/types";
import type { BusinessBorrow, BusinessBorrowStatus, InvestmentCategory } from "@/lib/types";
import Pagination from "@/components/pagination";
import { MIN_PAGE_SIZE, clampPage, paginate } from "@/lib/pagination";

type CategoryFilter = "all" | InvestmentCategory;
type StatusFilter = "all" | BusinessBorrowStatus;

const BORROW_STATUSES: BusinessBorrowStatus[] = ["due", "paid", "completed"];

const STATUS_LABELS: Record<BusinessBorrowStatus, string> = {
  due: "Due",
  paid: "Paid",
  completed: "Completed",
};

const STATUS_COLORS: Record<BusinessBorrowStatus, "warning" | "success" | "primary"> = {
  due: "warning",
  paid: "success",
  completed: "primary",
};

const LOCAL_BORROWS_KEY = "anjaneya_owner_borrows_v1";

const CATEGORY_LABELS: Record<InvestmentCategory, string> = {
  decoration: "Decoration",
  tenthouse: "Tenthouse",
  lighting: "Lighting",
  dj: "DJ",
  food: "Food",
  flowers: "Flowers",
  others: "Others",
};

const CATEGORY_COLORS: Record<
  InvestmentCategory,
  "primary" | "secondary" | "success" | "warning" | "danger" | "default"
> = {
  decoration: "secondary",
  tenthouse: "primary",
  lighting: "warning",
  dj: "danger",
  food: "success",
  flowers: "default",
  others: "default",
};

function toDate(d?: string | null): Date | null {
  if (!d) return null;
  const parsed = new Date(d + "T00:00:00");
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function withinRange(dateStr: string | null | undefined, range: RangeValue<DateValue> | null): boolean {
  if (!range) return true;
  const d = toDate(dateStr);
  if (!d) return false;
  const start = range.start.toDate(getLocalTimeZone());
  const end = range.end.toDate(getLocalTimeZone());
  end.setHours(23, 59, 59, 999);
  return d >= start && d <= end;
}

function matchesSearch(b: BusinessBorrow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystacks = [
    b.itemName || "",
    b.personName || "",
    b.personPhone || "",
    CATEGORY_LABELS[b.category] || b.category || "",
  ];
  return haystacks.some((h) => h.toLowerCase().includes(q));
}

function cleanDialNumber(phone?: string): string {
  return (phone || "").replace(/[^\d+]/g, "");
}

export function readLocalBorrows(): BusinessBorrow[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BORROWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BusinessBorrow[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalBorrows(list: BusinessBorrow[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_BORROWS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export default function BorrowsClient({
  borrows: initialBorrows,
  usingLocalFallback = false,
  onChanged,
}: {
  borrows: BusinessBorrow[];
  usingLocalFallback?: boolean;
  onChanged?: () => void;
}) {
  const [borrows, setBorrows] = useState<BusinessBorrow[]>(initialBorrows);

  // ---- add form ----
  const [itemName, setItemName] = useState("");
  const [personName, setPersonName] = useState("");
  const [personPhone, setPersonPhone] = useState("");
  const [category, setCategory] = useState<InvestmentCategory>("others");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayLocalISO());
  const [status, setStatus] = useState<BusinessBorrowStatus>("due");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // ---- filters, view, pagination ----
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [range, setRange] = useState<RangeValue<DateValue> | null>(null);
  const [view, setView] = useState<"list" | "grid">("list");
  const [page, setPage] = useState(1);
  const pageSize = MIN_PAGE_SIZE;

  const filtersActive = !!search || categoryFilter !== "all" || statusFilter !== "all" || !!range;

  function clearFilters(): void {
    setSearch("");
    setCategoryFilter("all");
    setStatusFilter("all");
    setRange(null);
    setPage(1);
  }

  // ---- edit, delete & toggle state ----
  const [editTarget, setEditTarget] = useState<BusinessBorrow | null>(null);
  const [editItemName, setEditItemName] = useState("");
  const [editPersonName, setEditPersonName] = useState("");
  const [editPersonPhone, setEditPersonPhone] = useState("");
  const [editCategory, setEditCategory] = useState<InvestmentCategory>("others");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editStatus, setEditStatus] = useState<BusinessBorrowStatus>("due");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const { isOpen: editOpen, onOpen: openEdit, onOpenChange: onEditOpenChange } = useDisclosure();

  const [target, setTarget] = useState<BusinessBorrow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState("");
  const { isOpen: deleteOpen, onOpen: openDelete, onOpenChange: onDeleteOpenChange } = useDisclosure();

  useEffect(() => {
    setBorrows(initialBorrows);
  }, [initialBorrows]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(id);
  }, [notice]);

  async function addBorrow(): Promise<void> {
    setFormError("");
    if (!itemName.trim()) {
      setFormError("Enter the borrow item name.");
      return;
    }
    if (!personName.trim()) {
      setFormError("Enter the person name.");
      return;
    }
    if (amount.trim() && Number.isNaN(parseFloat(amount))) {
      setFormError("Enter a valid amount.");
      return;
    }

    setSaving(true);
    const payload = {
      itemName: itemName.trim(),
      personName: personName.trim(),
      personPhone: personPhone.trim(),
      category,
      amount: amount.trim(),
      date: date || todayLocalISO(),
      status,
    };

    try {
      const res = await apiFetch("/api/borrows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setItemName("");
        setPersonName("");
        setPersonPhone("");
        setAmount("");
        setCategory("others");
        setDate(todayLocalISO());
        setStatus("due");
        onChanged?.();
        return;
      }

      if (res.status === 404) {
        const localItem: BusinessBorrow = {
          id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
          ...payload,
          createdAt: new Date().toISOString(),
        };
        const updated = [localItem, ...readLocalBorrows()];
        writeLocalBorrows(updated);
        setBorrows(updated);
        setItemName("");
        setPersonName("");
        setPersonPhone("");
        setAmount("");
        setCategory("others");
        setDate(todayLocalISO());
        setStatus("due");
        setNotice(`Saved "${localItem.itemName}" locally on this browser.`);
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setFormError(data.error || "Could not save this borrow.");
    } catch {
      setFormError("Could not save this borrow. Check your connection.");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(b: BusinessBorrow, nextStatus: BusinessBorrowStatus): Promise<void> {
    if ((b.status || "due") === nextStatus) return;
    setTogglingId(b.id);
    try {
      const res = await apiFetch(`/api/borrows/${encodeURIComponent(b.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });

      if (res.ok) {
        setBorrows((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: nextStatus } : x)));
        onChanged?.();
        return;
      }

      if (res.status === 404 && usingLocalFallback) {
        const updated = readLocalBorrows().map((x) =>
          x.id === b.id ? { ...x, status: nextStatus } : x
        );
        writeLocalBorrows(updated);
        setBorrows(updated);
      }
    } finally {
      setTogglingId(null);
    }
  }

  function startEdit(b: BusinessBorrow): void {
    setEditTarget(b);
    setEditItemName(b.itemName || "");
    setEditPersonName(b.personName || "");
    setEditPersonPhone(b.personPhone || "");
    setEditCategory(b.category || "others");
    setEditAmount(b.amount || "");
    setEditDate(b.date || todayLocalISO());
    setEditStatus(b.status || "due");
    setEditError("");
    openEdit();
  }

  async function saveEdit(close: () => void): Promise<void> {
    if (!editTarget) return;
    setEditError("");
    if (!editItemName.trim()) {
      setEditError("Enter the borrow item name.");
      return;
    }
    if (!editPersonName.trim()) {
      setEditError("Enter the person name.");
      return;
    }
    if (editAmount.trim() && Number.isNaN(parseFloat(editAmount))) {
      setEditError("Enter a valid amount.");
      return;
    }

    setEditSaving(true);
    const patch = {
      itemName: editItemName.trim(),
      personName: editPersonName.trim(),
      personPhone: editPersonPhone.trim(),
      category: editCategory,
      amount: editAmount.trim(),
      date: editDate || todayLocalISO(),
      status: editStatus,
    };

    try {
      const res = await apiFetch(`/api/borrows/${encodeURIComponent(editTarget.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });

      if (res.status === 404 && usingLocalFallback) {
        const updated = readLocalBorrows().map((x) =>
          x.id === editTarget.id ? { ...x, ...patch } : x
        );
        writeLocalBorrows(updated);
        setBorrows(updated);
        setNotice(`Updated "${patch.itemName}".`);
        setEditTarget(null);
        close();
        return;
      }

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setEditError(data.error || "Could not update this borrow.");
        return;
      }

      const updatedItem = (await res.json()) as BusinessBorrow;
      setBorrows((prev) => prev.map((x) => (x.id === editTarget.id ? updatedItem : x)));
      setNotice(`Updated "${updatedItem.itemName}".`);
      setEditTarget(null);
      close();
      onChanged?.();
    } catch {
      setEditError("Could not update this borrow. Check your connection.");
    } finally {
      setEditSaving(false);
    }
  }

  function askDelete(b: BusinessBorrow): void {
    setTarget(b);
    setDeleteError("");
    openDelete();
  }

  async function confirmDelete(close: () => void): Promise<void> {
    if (!target) return;
    setDeleting(true);
    setDeleteError("");

    try {
      const res = await apiFetch(`/api/borrows/${encodeURIComponent(target.id)}`, { method: "DELETE" });

      if (res.status === 404 && usingLocalFallback) {
        const updated = readLocalBorrows().filter((i) => i.id !== target.id);
        writeLocalBorrows(updated);
        setBorrows(updated);
        setNotice(`Deleted "${target.itemName}".`);
        setTarget(null);
        close();
        return;
      }

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setDeleteError(data.error || "Could not delete this borrow.");
        return;
      }

      setBorrows((prev) => prev.filter((i) => i.id !== target.id));
      setNotice(`Deleted "${target.itemName}".`);
      setTarget(null);
      close();
      onChanged?.();
    } finally {
      setDeleting(false);
    }
  }

  const filtered = useMemo(() => {
    return borrows
      .filter((b) => matchesSearch(b, search))
      .filter((b) => categoryFilter === "all" || b.category === categoryFilter)
      .filter((b) => statusFilter === "all" || (b.status || "due") === statusFilter)
      .filter((b) => withinRange(b.date, range))
      .sort((a, b) => {
        const da = toDate(a.date)?.getTime() ?? 0;
        const db = toDate(b.date)?.getTime() ?? 0;
        return db - da;
      });
  }, [borrows, search, categoryFilter, statusFilter, range]);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, statusFilter, range]);

  const currentPage = clampPage(page, filtered.length, pageSize);
  const paged = useMemo(() => paginate(filtered, currentPage, pageSize), [filtered, currentPage, pageSize]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, b) => {
        const amt = parseAmt(b.amount);
        acc.total += amt;
        if (b.status === "paid") acc.paid += amt;
        else if (b.status === "completed") acc.completed += amt;
        else acc.due += amt;
        return acc;
      },
      { total: 0, due: 0, paid: 0, completed: 0 }
    );
  }, [filtered]);

  return (
    <div className="space-y-6">
      {usingLocalFallback && (
        <div className="bg-warning/15 border border-warning/40 text-warning rounded-lg px-4 py-2.5 text-xs sm:text-sm no-print">
          Backend `/api/borrows` is not deployed on the live API worker yet. Entries are being saved locally on this browser and will sync automatically once the API worker is updated.
        </div>
      )}

      {notice && (
        <div className="bg-success/10 border border-success/40 text-success rounded-lg px-4 py-2 text-sm no-print">
          {notice}
        </div>
      )}

      {/* ---- add form ---- */}
      <div className="bg-content1 rounded-lg p-5 flex flex-wrap items-end gap-3">
        <Input
          label="Borrow item name"
          placeholder="e.g. New LED lights"
          variant="bordered"
          value={itemName}
          onValueChange={setItemName}
          className="w-full sm:max-w-xs"
        />
        <Input
          label="Person name"
          placeholder="e.g. Ramesh"
          variant="bordered"
          value={personName}
          onValueChange={setPersonName}
          className="w-full sm:max-w-48"
        />
        <Input
          label="Mobile number (optional)"
          placeholder="e.g. 9876543210"
          type="tel"
          inputMode="tel"
          variant="bordered"
          value={personPhone}
          onValueChange={(v) => setPersonPhone(v.replace(/[^\d+\s-]/g, ""))}
          className="w-full sm:max-w-48"
        />
        <Select
          label="Category"
          variant="bordered"
          selectedKeys={[category]}
          onSelectionChange={(keys) => {
            const next = Array.from(keys)[0] as InvestmentCategory | undefined;
            if (next) setCategory(next);
          }}
          disallowEmptySelection
          className="w-full sm:max-w-40"
        >
          {INVESTMENT_CATEGORIES.map((cat) => (
            <SelectItem key={cat}>{CATEGORY_LABELS[cat]}</SelectItem>
          ))}
        </Select>
        <Input
          label="Amount (₹, optional)"
          variant="bordered"
          inputMode="decimal"
          value={amount}
          onValueChange={(v) => setAmount(v.replace(/[^\d.]/g, ""))}
          className="w-full sm:max-w-44"
        />
        <Select
          label="Status"
          variant="bordered"
          selectedKeys={[status]}
          onSelectionChange={(keys) => {
            const next = Array.from(keys)[0] as BusinessBorrowStatus | undefined;
            if (next) setStatus(next);
          }}
          disallowEmptySelection
          className="w-full sm:max-w-36"
        >
          {BORROW_STATUSES.map((st) => (
            <SelectItem key={st}>{STATUS_LABELS[st]}</SelectItem>
          ))}
        </Select>
        <Input
          label="Date"
          type="date"
          variant="bordered"
          value={date}
          onValueChange={setDate}
          className="w-full sm:max-w-40"
        />
        <Button color="primary" radius="sm" onPress={addBorrow} isLoading={saving} className="font-semibold w-full sm:w-auto">
          + Add borrow
        </Button>
      </div>
      {formError && <p className="text-sm text-danger">{formError}</p>}

      {/* ---- filters ---- */}
      <div className="bg-content1 rounded-lg p-4 flex flex-wrap items-end gap-3 no-print">
        <Input
          label="Search"
          placeholder="Item, person, mobile, or category"
          variant="bordered"
          value={search}
          onValueChange={setSearch}
          isClearable
          onClear={() => setSearch("")}
          startContent={<Search size={16} className="text-foreground/50" />}
          className="w-full sm:max-w-xs"
        />
        <Select
          label="Category"
          variant="bordered"
          selectedKeys={[categoryFilter]}
          onSelectionChange={(keys) => {
            const next = Array.from(keys)[0] as CategoryFilter | undefined;
            if (next) setCategoryFilter(next);
          }}
          disallowEmptySelection
          className="w-full sm:max-w-44"
        >
          {(["all", ...INVESTMENT_CATEGORIES] as CategoryFilter[]).map((cat) => (
            <SelectItem key={cat}>{cat === "all" ? "All categories" : CATEGORY_LABELS[cat]}</SelectItem>
          ))}
        </Select>
        <Select
          label="Status"
          variant="bordered"
          selectedKeys={[statusFilter]}
          onSelectionChange={(keys) => {
            const next = Array.from(keys)[0] as StatusFilter | undefined;
            if (next) setStatusFilter(next);
          }}
          disallowEmptySelection
          className="w-full sm:max-w-36"
        >
          <SelectItem key="all">All statuses</SelectItem>
          <SelectItem key="due">Due</SelectItem>
          <SelectItem key="paid">Paid</SelectItem>
          <SelectItem key="completed">Completed</SelectItem>
        </Select>
        <DateRangePicker
          label="Date range"
          variant="bordered"
          value={range}
          onChange={setRange}
          maxValue={today(getLocalTimeZone())}
          className="w-full sm:max-w-xs"
        />
        {filtersActive && (
          <Button size="sm" variant="light" onPress={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      {/* ---- summary + view toggle ---- */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-foreground/50" style={{ fontFamily: "var(--font-mono)" }}>
          {filtered.length} {filtered.length === 1 ? "borrow" : "borrows"}
        </p>
        <div className="flex items-center gap-1 bg-content2 rounded-md p-1 no-print">
          <Button
            isIconOnly
            size="sm"
            radius="sm"
            variant={view === "list" ? "solid" : "light"}
            color={view === "list" ? "primary" : "default"}
            onPress={() => setView("list")}
            aria-label="List view"
            title="List view"
          >
            <ListIcon size={16} />
          </Button>
          <Button
            isIconOnly
            size="sm"
            radius="sm"
            variant={view === "grid" ? "solid" : "light"}
            color={view === "grid" ? "primary" : "default"}
            onPress={() => setView("grid")}
            aria-label="Grid view"
            title="Grid view"
          >
            <LayoutGrid size={16} />
          </Button>
        </div>
      </div>

      {/* ---- list / grid ---- */}
      {view === "list" ? (
        <div className="bg-content1 rounded-lg p-2 overflow-x-auto">
          <Table removeWrapper aria-label="Borrows" className="min-w-[820px]">
            <TableHeader>
              <TableColumn>BORROW ITEM NAME</TableColumn>
              <TableColumn>PERSON NAME</TableColumn>
              <TableColumn>MOBILE NUMBER</TableColumn>
              <TableColumn>CATEGORY</TableColumn>
              <TableColumn>AMOUNT</TableColumn>
              <TableColumn>DATE</TableColumn>
              <TableColumn>STATUS</TableColumn>
              <TableColumn>ACTIONS</TableColumn>
            </TableHeader>
            <TableBody emptyContent="No borrows match these filters.">
              {paged.map((b) => {
                const currentStatus: BusinessBorrowStatus = b.status || "due";
                const dialNumber = cleanDialNumber(b.personPhone);
                const amtVal = parseAmt(b.amount);
                return (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.itemName}</TableCell>
                    <TableCell className="font-medium text-foreground/85">{b.personName}</TableCell>
                    <TableCell>
                      {dialNumber ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-foreground/80">{b.personPhone}</span>
                          <Button
                            as="a"
                            href={`tel:${dialNumber}`}
                            size="sm"
                            isIconOnly
                            variant="flat"
                            color="primary"
                            radius="full"
                            aria-label={`Call ${b.personName}`}
                            title={`Call ${b.personPhone}`}
                            className="w-7 h-7 min-w-7 no-print"
                          >
                            <Phone size={13} />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-foreground/40">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip size="sm" variant="flat" color={CATEGORY_COLORS[b.category] || "default"}>
                        {CATEGORY_LABELS[b.category] || b.category}
                      </Chip>
                    </TableCell>
                    <TableCell>{amtVal > 0 ? inr(amtVal) : "—"}</TableCell>
                    <TableCell>{b.date || "—"}</TableCell>
                    <TableCell>
                      <Select
                        aria-label={`Status for ${b.itemName}`}
                        size="sm"
                        variant="flat"
                        color={STATUS_COLORS[currentStatus]}
                        selectedKeys={[currentStatus]}
                        isDisabled={togglingId === b.id}
                        onSelectionChange={(keys) => {
                          const next = Array.from(keys)[0] as BusinessBorrowStatus | undefined;
                          if (next) updateStatus(b, next);
                        }}
                        disallowEmptySelection
                        className="w-32"
                      >
                        {BORROW_STATUSES.map((st) => (
                          <SelectItem key={st}>{STATUS_LABELS[st]}</SelectItem>
                        ))}
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2 no-print">
                        <Button size="sm" variant="flat" color="primary" radius="sm" onPress={() => startEdit(b)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="bordered" color="danger" radius="sm" onPress={() => askDelete(b)}>
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : paged.length === 0 ? (
        <div className="bg-content1 rounded-lg py-16 text-center text-sm text-foreground/50">
          No borrows match these filters.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {paged.map((b) => {
            const currentStatus: BusinessBorrowStatus = b.status || "due";
            const dialNumber = cleanDialNumber(b.personPhone);
            const amtVal = parseAmt(b.amount);
            return (
              <Card key={b.id} className="bg-content1 border border-divider">
                <CardBody className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{b.itemName}</p>
                      <p className="text-xs text-foreground/60 truncate">Person: {b.personName}</p>
                      {dialNumber && (
                        <p className="text-xs font-mono text-foreground/60 truncate">{b.personPhone}</p>
                      )}
                    </div>
                    <Chip size="sm" variant="flat" color={CATEGORY_COLORS[b.category] || "default"}>
                      {CATEGORY_LABELS[b.category] || b.category}
                    </Chip>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-lg text-secondary" style={{ fontFamily: "var(--font-display)" }}>
                      {amtVal > 0 ? inr(amtVal) : "—"}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {dialNumber && (
                        <Button
                          as="a"
                          href={`tel:${dialNumber}`}
                          size="sm"
                          variant="flat"
                          color="primary"
                          radius="sm"
                          startContent={<Phone size={13} />}
                          className="no-print font-semibold"
                        >
                          Call
                        </Button>
                      )}
                      <Chip size="sm" variant="flat" color={STATUS_COLORS[currentStatus]}>
                        {STATUS_LABELS[currentStatus]}
                      </Chip>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-divider/60">
                    <span className="text-xs text-foreground/50 shrink-0" style={{ fontFamily: "var(--font-mono)" }}>
                      {b.date || "no date"}
                    </span>
                    <div className="flex items-center gap-1.5 no-print">
                      <Select
                        aria-label={`Status for ${b.itemName}`}
                        size="sm"
                        variant="flat"
                        color={STATUS_COLORS[currentStatus]}
                        selectedKeys={[currentStatus]}
                        isDisabled={togglingId === b.id}
                        onSelectionChange={(keys) => {
                          const next = Array.from(keys)[0] as BusinessBorrowStatus | undefined;
                          if (next) updateStatus(b, next);
                        }}
                        disallowEmptySelection
                        className="w-28"
                      >
                        {BORROW_STATUSES.map((st) => (
                          <SelectItem key={st}>{STATUS_LABELS[st]}</SelectItem>
                        ))}
                      </Select>
                      <Button size="sm" variant="flat" color="primary" radius="sm" onPress={() => startEdit(b)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="bordered" color="danger" radius="sm" onPress={() => askDelete(b)}>
                        Delete
                      </Button>
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} itemLabel="borrows" onPageChange={setPage} />

      {/* ---- total borrowed ---- */}
      <div className="bg-content1 rounded-lg p-5 flex items-center justify-between flex-wrap gap-3">
        <div className="space-y-1">
          <p className="text-sm text-foreground/60" style={{ fontFamily: "var(--font-mono)" }}>
            {filtersActive ? "Total borrowed (filtered)" : "Total borrowed"}
          </p>
          <div className="flex items-center gap-3 text-xs font-mono flex-wrap">
            <span className="text-warning">Due: {inr(totals.due)}</span>
            <span className="text-foreground/30">&middot;</span>
            <span className="text-success">Paid: {inr(totals.paid)}</span>
            <span className="text-foreground/30">&middot;</span>
            <span className="text-primary">Completed: {inr(totals.completed)}</span>
          </div>
        </div>
        <p className="text-2xl text-secondary" style={{ fontFamily: "var(--font-display)" }}>
          {inr(totals.total)}
        </p>
      </div>

      {/* ---- edit modal ---- */}
      <Modal isOpen={editOpen} onOpenChange={onEditOpenChange} size="lg" scrollBehavior="inside">
        <ModalContent>
          {(onClose) => {
            if (!editTarget) return null;
            return (
              <>
                <ModalHeader style={{ fontFamily: "var(--font-display)" }}>Edit borrow</ModalHeader>
                <ModalBody className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Borrow item name"
                      placeholder="e.g. New LED lights"
                      variant="bordered"
                      value={editItemName}
                      onValueChange={setEditItemName}
                    />
                    <Input
                      label="Person name"
                      placeholder="e.g. Ramesh"
                      variant="bordered"
                      value={editPersonName}
                      onValueChange={setEditPersonName}
                    />
                    <Input
                      label="Mobile number (optional)"
                      placeholder="e.g. 9876543210"
                      type="tel"
                      inputMode="tel"
                      variant="bordered"
                      value={editPersonPhone}
                      onValueChange={(v) => setEditPersonPhone(v.replace(/[^\d+\s-]/g, ""))}
                    />
                    <Select
                      label="Category"
                      variant="bordered"
                      selectedKeys={[editCategory]}
                      onSelectionChange={(keys) => {
                        const next = Array.from(keys)[0] as InvestmentCategory | undefined;
                        if (next) setEditCategory(next);
                      }}
                      disallowEmptySelection
                    >
                      {INVESTMENT_CATEGORIES.map((cat) => (
                        <SelectItem key={cat}>{CATEGORY_LABELS[cat]}</SelectItem>
                      ))}
                    </Select>
                    <Input
                      label="Amount (₹, optional)"
                      variant="bordered"
                      inputMode="decimal"
                      value={editAmount}
                      onValueChange={(v) => setEditAmount(v.replace(/[^\d.]/g, ""))}
                    />
                    <Select
                      label="Status"
                      variant="bordered"
                      selectedKeys={[editStatus]}
                      onSelectionChange={(keys) => {
                        const next = Array.from(keys)[0] as BusinessBorrowStatus | undefined;
                        if (next) setEditStatus(next);
                      }}
                      disallowEmptySelection
                    >
                      {BORROW_STATUSES.map((st) => (
                        <SelectItem key={st}>{STATUS_LABELS[st]}</SelectItem>
                      ))}
                    </Select>
                    <Input
                      label="Date"
                      type="date"
                      variant="bordered"
                      value={editDate}
                      onValueChange={setEditDate}
                      className="sm:col-span-2"
                    />
                  </div>
                  {editError && <p className="text-sm text-danger">{editError}</p>}
                </ModalBody>
                <ModalFooter>
                  <Button variant="bordered" radius="sm" onPress={onClose} isDisabled={editSaving}>
                    Cancel
                  </Button>
                  <Button color="primary" radius="sm" className="font-semibold" isLoading={editSaving} onPress={() => saveEdit(onClose)}>
                    Save changes
                  </Button>
                </ModalFooter>
              </>
            );
          }}
        </ModalContent>
      </Modal>

      {/* ---- delete confirmation ---- */}
      <Modal isOpen={deleteOpen} onOpenChange={onDeleteOpenChange} size="md">
        <ModalContent>
          {(onClose) => {
            if (!target) return null;
            const targetAmt = parseAmt(target.amount);
            return (
              <>
                <ModalHeader style={{ fontFamily: "var(--font-display)" }}>Delete borrow</ModalHeader>
                <ModalBody className="space-y-3">
                  <p className="text-sm text-foreground/80">
                    Delete <span className="font-semibold">{target.itemName}</span> ({target.personName}
                    {targetAmt > 0 ? ` · ${inr(targetAmt)}` : ""})? This can&apos;t be undone.
                  </p>
                  {deleteError && <p className="text-sm text-danger">{deleteError}</p>}
                </ModalBody>
                <ModalFooter>
                  <Button variant="bordered" radius="sm" onPress={onClose} isDisabled={deleting}>
                    Cancel
                  </Button>
                  <Button color="danger" radius="sm" className="font-semibold" isLoading={deleting} onPress={() => confirmDelete(onClose)}>
                    Delete borrow
                  </Button>
                </ModalFooter>
              </>
            );
          }}
        </ModalContent>
      </Modal>
    </div>
  );
}
