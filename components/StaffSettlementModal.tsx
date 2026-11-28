"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
  Chip,
  Card,
  CardBody,
} from "@heroui/react";
import {
  Receipt,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Wallet,
} from "lucide-react";
import type { Order, StaffAssignmentRecord, StaffBorrow, StaffMember } from "@/lib/types";
import { apiFetch } from "@/lib/api";
import {
  groupAssignmentsBySettlement,
  inr,
  nextSettlementNumber,
  parseAmt,
  type StaffSettlementSummary,
} from "@/lib/staffPay";

interface StaffSettlementModalProps {
  isOpen: boolean;
  onOpenChange: () => void;
  staff: StaffMember;
  selectedOrderIds: Set<string>;
  onClearSelection: () => void;
  onSelectAllUnsettled?: () => void;
  onSettlementCreated?: () => void;
  isOwner: boolean;
}

export default function StaffSettlementModal({
  isOpen,
  onOpenChange,
  staff,
  selectedOrderIds,
  onClearSelection,
  onSelectAllUnsettled,
  onSettlementCreated,
  isOwner,
}: StaffSettlementModalProps) {
  const suggestedNumber = useMemo(() => nextSettlementNumber(staff), [staff]);
  const [settlementNumberInput, setSettlementNumberInput] = useState<string>(String(suggestedNumber));
  const [internalSelectedOrderIds, setInternalSelectedOrderIds] = useState<Set<string>>(new Set(selectedOrderIds));
  const [selectedBorrowIds, setSelectedBorrowIds] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  // Deleting settlement state
  const [deletingNum, setDeletingNum] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Expanded previous settlement rows
  const [expandedSettlement, setExpandedSettlement] = useState<number | null>(null);

  // Grouped previous settlements (including settled borrows)
  const { settlements, totalSettledAmount, totalSettledOrders } = useMemo(
    () => groupAssignmentsBySettlement(staff.assignments, staff.borrows),
    [staff.assignments, staff.borrows]
  );

  // All unsettled assignments (pending settlement)
  const unsettledAssignments = useMemo(() => {
    return (staff.assignments || []).filter(
      (a) => !a.settlementNumber || Number(a.settlementNumber) <= 0
    );
  }, [staff.assignments]);

  // Unsettled assignments that are already marked paid
  const paidUnsettledAssignments = useMemo(() => {
    return unsettledAssignments.filter((a) => a.paymentStatus === "paid");
  }, [unsettledAssignments]);

  // Sync default input and selections when modal opens or suggestedNumber changes
  useEffect(() => {
    if (isOpen) {
      setSettlementNumberInput(String(suggestedNumber));
      setSelectedBorrowIds(new Set());
      setCreateError("");
      setCreateSuccess("");
      setDeleteError("");
      setDeletingNum(null);

      if (selectedOrderIds && selectedOrderIds.size > 0) {
        setInternalSelectedOrderIds(new Set(selectedOrderIds));
      } else if (paidUnsettledAssignments.length > 0) {
        // Auto-check pending paid assignments if opened without explicit selection
        setInternalSelectedOrderIds(new Set(paidUnsettledAssignments.map((a) => a.orderId)));
      } else {
        setInternalSelectedOrderIds(new Set());
      }
    }
  }, [isOpen, suggestedNumber, selectedOrderIds, paidUnsettledAssignments]);

  // Target settlement calculation: is this an existing old settlement (like typing 3)?
  const targetNum = parseInt(settlementNumberInput, 10);
  const existingSettlement = useMemo(() => {
    if (!Number.isFinite(targetNum) || targetNum <= 0) return null;
    return settlements.find((s) => s.settlementNumber === targetNum) || null;
  }, [targetNum, settlements]);
  const isExistingSettlement = existingSettlement !== null;

  // Selected orders details based on internal selection
  const selectedAssignments = useMemo(() => {
    const list = staff.assignments || [];
    return list.filter((a) => internalSelectedOrderIds.has(a.orderId));
  }, [staff.assignments, internalSelectedOrderIds]);

  const selectedOrdersTotal = useMemo(() => {
    return selectedAssignments.reduce((sum, a) => sum + parseAmt(a.amount), 0);
  }, [selectedAssignments]);

  // Outstanding / due borrows that can be settled
  const dueBorrows = useMemo(() => {
    return (staff.borrows || []).filter(
      (b) => b.paymentStatus === "due" || (!b.paymentStatus && !b.settlementNumber)
    );
  }, [staff.borrows]);

  const selectedBorrows = useMemo(() => {
    return (staff.borrows || []).filter((b) => selectedBorrowIds.has(b.id));
  }, [staff.borrows, selectedBorrowIds]);

  const selectedBorrowsTotal = useMemo(() => {
    return selectedBorrows.reduce((sum, b) => sum + parseAmt(b.amount), 0);
  }, [selectedBorrows]);

  const netPayout = Math.max(0, selectedOrdersTotal - selectedBorrowsTotal);

  function toggleOrder(orderId: string): void {
    setInternalSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }

  function selectAllPaid(): void {
    setInternalSelectedOrderIds(new Set(paidUnsettledAssignments.map((a) => a.orderId)));
  }

  function selectAllUnsettled(): void {
    setInternalSelectedOrderIds(new Set(unsettledAssignments.map((a) => a.orderId)));
  }

  function deselectAllOrders(): void {
    setInternalSelectedOrderIds(new Set());
    onClearSelection?.();
  }

  function toggleBorrow(id: string): void {
    setSelectedBorrowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCreateSettlement(): Promise<void> {
    if (!isOwner) return;
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setCreateError("Please enter a valid positive settlement number (e.g. 3).");
      return;
    }
    if (internalSelectedOrderIds.size === 0 && selectedBorrowIds.size === 0) {
      setCreateError("Please select at least one pending order or borrow to add to this settlement.");
      return;
    }

    setCreating(true);
    setCreateError("");
    setCreateSuccess("");

    try {
      let batchSuccess = false;
      try {
        const res = await apiFetch(`/api/staff/${encodeURIComponent(staff.id)}/settlements`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            settlementNumber: targetNum,
            orderIds: Array.from(internalSelectedOrderIds),
            borrowIds: Array.from(selectedBorrowIds),
          }),
        });
        if (res.ok) {
          batchSuccess = true;
        }
      } catch {
        // Fall back to direct order & borrow updates
      }

      if (!batchSuccess) {
        // Fallback: update each selected order directly via GET -> PUT /api/orders/:id
        const today = new Date().toISOString().slice(0, 10);
        const orderIdList = Array.from(internalSelectedOrderIds);

        await Promise.all(
          orderIdList.map(async (orderId) => {
            const getRes = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`);
            if (!getRes.ok) return;
            const order = (await getRes.json()) as Order;
            const currentStaffAssigned = Array.isArray(order.staffAssigned) ? [...order.staffAssigned] : [];
            const idx = currentStaffAssigned.findIndex((a) => a.staffId === staff.id);
            if (idx >= 0) {
              currentStaffAssigned[idx] = {
                ...currentStaffAssigned[idx],
                settlementNumber: targetNum,
                paymentStatus: "paid",
                settledAt: today,
              };
            } else {
              currentStaffAssigned.push({
                staffId: staff.id,
                name: staff.name,
                amount: "",
                paymentStatus: "paid",
                settlementNumber: targetNum,
                settledAt: today,
              });
            }
            await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...order, staffAssigned: currentStaffAssigned }),
            });
          })
        );

        // Update any selected borrows via PUT /api/staff/:staffId/borrows/:borrowId
        const borrowIdList = Array.from(selectedBorrowIds);
        await Promise.all(
          borrowIdList.map(async (borrowId) => {
            await apiFetch(
              `/api/staff/${encodeURIComponent(staff.id)}/borrows/${encodeURIComponent(borrowId)}`,
              {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  paymentStatus: "settled",
                  settlementNumber: targetNum,
                  settledAt: today,
                }),
              }
            );
          })
        );
      }

      const count = internalSelectedOrderIds.size;
      setCreateSuccess(
        isExistingSettlement
          ? `Successfully added ${count} pending item${count === 1 ? "" : "s"} to existing Settlement #${targetNum}!`
          : `Settlement #${targetNum} created successfully!`
      );
      setInternalSelectedOrderIds(new Set());
      onClearSelection?.();
      setSelectedBorrowIds(new Set());
      onSettlementCreated?.();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : "Failed to save settlement.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteSettlement(settlementNum: number): Promise<void> {
    if (!isOwner) return;
    setDeleting(true);
    setDeleteError("");

    try {
      let batchSuccess = false;
      try {
        const res = await apiFetch(
          `/api/staff/${encodeURIComponent(staff.id)}/settlements/${encodeURIComponent(settlementNum)}`,
          {
            method: "DELETE",
          }
        );
        if (res.ok) {
          batchSuccess = true;
        }
      } catch {
        // Fall back
      }

      if (!batchSuccess) {
        // Fallback: unset settlementNumber on matching orders
        const matchingOrderIds = (staff.assignments || [])
          .filter((a) => Number(a.settlementNumber) === settlementNum)
          .map((a) => a.orderId);

        await Promise.all(
          matchingOrderIds.map(async (orderId) => {
            const getRes = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`);
            if (!getRes.ok) return;
            const order = (await getRes.json()) as Order;
            const currentStaffAssigned = Array.isArray(order.staffAssigned) ? [...order.staffAssigned] : [];
            const idx = currentStaffAssigned.findIndex((a) => a.staffId === staff.id);
            if (idx >= 0) {
              const updatedAssignment = { ...currentStaffAssigned[idx] };
              delete updatedAssignment.settlementNumber;
              delete updatedAssignment.settledAt;
              currentStaffAssigned[idx] = updatedAssignment;
              await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...order, staffAssigned: currentStaffAssigned }),
              });
            }
          })
        );

        // Also unset matching borrows
        const matchingBorrows = (staff.borrows || []).filter(
          (b) => Number(b.settlementNumber) === settlementNum
        );
        await Promise.all(
          matchingBorrows.map(async (b) => {
            await apiFetch(
              `/api/staff/${encodeURIComponent(staff.id)}/borrows/${encodeURIComponent(b.id)}`,
              {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  paymentStatus: "due",
                  settlementNumber: null,
                  settledAt: null,
                }),
              }
            );
          })
        );
      }

      setDeletingNum(null);
      onSettlementCreated?.();
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete settlement.");
    } finally {
      setDeleting(false);
    }
  }

  function toggleExpand(num: number): void {
    setExpandedSettlement((prev) => (prev === num ? null : num));
  }

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="2xl"
      scrollBehavior="inside"
      className="max-h-[92vh]"
    >
      <ModalContent>
        {(onClose) => (
          <>
            <ModalHeader className="flex items-center gap-2 border-b border-divider pb-3">
              <Receipt size={22} className="text-primary shrink-0" />
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-foreground" style={{ fontFamily: "var(--font-display)" }}>
                  Settlements — {staff.name}
                </h2>
                <p className="text-xs text-foreground/50 font-normal">
                  Manage payout settlements and view settlement history
                </p>
              </div>
            </ModalHeader>

            <ModalBody className="space-y-5 py-4">
              {/* SECTION 1: CREATE OR ADD TO SETTLEMENT (OWNER ONLY) */}
              {isOwner && (
                <div className="space-y-3 bg-content2/50 rounded-xl p-3.5 sm:p-4 border border-divider">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-foreground" style={{ fontFamily: "var(--font-display)" }}>
                        {isExistingSettlement
                          ? `Add to Existing Settlement #${targetNum}`
                          : "Create New Settlement"}
                      </h3>
                      <p className="text-xs text-foreground/50">
                        {isExistingSettlement
                          ? `Items will be saved and merged directly into Settlement #${targetNum}`
                          : "Select pending orders and borrows to record a payout settlement"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {internalSelectedOrderIds.size > 0 && (
                        <Chip color="primary" variant="flat" size="sm">
                          {internalSelectedOrderIds.size} {internalSelectedOrderIds.size === 1 ? "order" : "orders"} &middot; {inr(selectedOrdersTotal)}
                        </Chip>
                      )}
                      {selectedBorrowIds.size > 0 && (
                        <Chip color="warning" variant="flat" size="sm">
                          -{inr(selectedBorrowsTotal)} borrow
                        </Chip>
                      )}
                    </div>
                  </div>

                  {/* Informational banner when target is an existing settlement */}
                  {isExistingSettlement && existingSettlement && (
                    <div className="p-3 bg-[#D9A427]/15 border border-[#D9A427]/40 rounded-xl space-y-1 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-[#D9A427]">
                        <CheckCircle2 size={15} />
                        <span>Adding to Existing Settlement #{existingSettlement.settlementNumber}</span>
                      </div>
                      <p className="text-foreground/80">
                        Settlement #{existingSettlement.settlementNumber} already contains{" "}
                        <strong className="text-foreground">{existingSettlement.orderCount} orders</strong> ({inr(existingSettlement.total)}).
                        Adding <strong className="text-foreground">{selectedAssignments.length} new orders</strong> will update Settlement #{existingSettlement.settlementNumber} to total{" "}
                        <strong className="text-[#D9A427] font-mono font-bold text-sm">
                          {inr(existingSettlement.total + selectedOrdersTotal - selectedBorrowsTotal)}
                        </strong>.
                      </p>
                    </div>
                  )}

                  {/* Pending / Unsettled Orders Selection */}
                  {unsettledAssignments.length > 0 ? (
                    <div className="space-y-2 p-3 bg-content1 rounded-lg border border-divider">
                      <div className="flex items-center justify-between text-xs text-foreground/70 flex-wrap gap-2">
                        <span className="font-semibold text-foreground flex items-center gap-1.5">
                          <Receipt size={14} className="text-primary" />
                          Pending / Unsettled Orders ({unsettledAssignments.length})
                        </span>
                        <div className="flex items-center gap-2">
                          {paidUnsettledAssignments.length > 0 && (
                            <button
                              type="button"
                              onClick={selectAllPaid}
                              className="text-success hover:underline text-xs font-semibold"
                            >
                              Select All Paid ({paidUnsettledAssignments.length})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={selectAllUnsettled}
                            className="text-primary hover:underline text-xs font-medium"
                          >
                            Select All ({unsettledAssignments.length})
                          </button>
                          {internalSelectedOrderIds.size > 0 && (
                            <button
                              type="button"
                              onClick={deselectAllOrders}
                              className="text-foreground/50 hover:underline text-xs"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                        {unsettledAssignments.map((a) => {
                          const isChecked = internalSelectedOrderIds.has(a.orderId);
                          const amt = parseAmt(a.amount);
                          return (
                            <label
                              key={a.orderId}
                              className={`flex items-center justify-between p-2 rounded cursor-pointer text-xs border transition-colors ${
                                isChecked
                                  ? "bg-primary/10 border-primary/40 text-foreground"
                                  : "bg-content2/40 hover:bg-content2/70 border-divider/50 text-foreground/80"
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleOrder(a.orderId)}
                                  className="rounded border-foreground/30 accent-primary w-4 h-4 shrink-0"
                                />
                                <span className="font-mono font-bold text-xs text-primary shrink-0">
                                  {a.orderId}
                                </span>
                                <span className="font-medium truncate">
                                  {a.program || a.customerName || "Order"}
                                </span>
                                {a.date && (
                                  <span className="text-foreground/50 font-mono text-[11px] shrink-0">
                                    {a.date}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Chip
                                  size="sm"
                                  variant="flat"
                                  color={a.paymentStatus === "paid" ? "success" : "warning"}
                                  className="h-5 text-[10px] capitalize px-1 font-semibold"
                                >
                                  {a.paymentStatus === "paid" ? "Paid" : "Due"}
                                </Chip>
                                <span className="font-mono font-bold text-foreground">
                                  {inr(amt)}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-content1 rounded-lg border border-divider text-xs text-foreground/50 text-center">
                      No unsettled orders found for {staff.name}.
                    </div>
                  )}

                  {/* Optional: Deduct Due Borrows in this settlement */}
                  {dueBorrows.length > 0 && (
                    <div className="p-3 bg-content1 rounded-lg border border-warning/30 space-y-2">
                      <div className="flex items-center justify-between text-xs text-foreground/70">
                        <span className="font-semibold flex items-center gap-1.5 text-warning">
                          <Wallet size={14} />
                          Deduct Due Borrows in this Settlement (Optional)
                        </span>
                        <span className="text-[11px] text-foreground/50">
                          {dueBorrows.length} due
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                        {dueBorrows.map((b) => (
                          <label
                            key={b.id}
                            className="flex items-center justify-between p-2 rounded bg-content2/40 hover:bg-content2/70 cursor-pointer text-xs border border-divider/50"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedBorrowIds.has(b.id)}
                                onChange={() => toggleBorrow(b.id)}
                                className="rounded border-foreground/30 accent-primary w-4 h-4"
                              />
                              <span className="text-foreground font-medium">{b.reason || "Borrow"}</span>
                              <span className="text-foreground/50 font-mono text-[11px]">{b.date}</span>
                            </div>
                            <span className="font-mono font-bold text-warning">
                              {inr(parseAmt(b.amount))}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Summary Net Calculation */}
                  <div className="flex items-center justify-between p-2.5 bg-content1 rounded-lg text-xs font-mono border border-divider">
                    <span className="text-foreground/80">
                      Orders: <strong className="text-success">{inr(selectedOrdersTotal)}</strong>
                      {selectedBorrowsTotal > 0 && (
                        <> - Borrows: <strong className="text-warning">{inr(selectedBorrowsTotal)}</strong></>
                      )}
                    </span>
                    <span>
                      Net: <strong className="text-primary text-sm font-bold">{inr(netPayout)}</strong>
                    </span>
                  </div>

                  {/* Settlement Number Input & Confirm */}
                  <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                    <Input
                      label="Settlement Number"
                      description={
                        isExistingSettlement
                          ? `Existing Settlement #${targetNum} (items will be merged here)`
                          : `Next recommended: #${suggestedNumber}`
                      }
                      variant="bordered"
                      type="number"
                      min={1}
                      value={settlementNumberInput}
                      onValueChange={setSettlementNumberInput}
                      isRequired
                      className="w-full sm:max-w-xs"
                    />

                    <Button
                      color={isExistingSettlement ? "warning" : "primary"}
                      radius="sm"
                      onPress={handleCreateSettlement}
                      isLoading={creating}
                      className="w-full sm:w-auto font-bold shrink-0 h-10"
                      startContent={!creating && (isExistingSettlement ? <CheckCircle2 size={16} /> : <Receipt size={16} />)}
                    >
                      {isExistingSettlement
                        ? `Save to Settlement #${targetNum}`
                        : `Confirm & Create Settlement #${settlementNumberInput || "?"}`}
                    </Button>
                  </div>

                  {createError && (
                    <p className="text-xs sm:text-sm text-danger flex items-center gap-1.5 bg-danger/10 p-2.5 rounded-lg border border-danger/30">
                      <AlertCircle size={15} className="shrink-0" />
                      {createError}
                    </p>
                  )}
                  {createSuccess && (
                    <div className="flex items-center justify-between gap-2 p-2.5 bg-success/10 border border-success/30 rounded-lg text-xs sm:text-sm text-success flex-wrap">
                      <span className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 size={16} className="shrink-0" />
                        {createSuccess}
                      </span>
                      <Link
                        href={`/settlements/detail?id=${encodeURIComponent(staff.id)}`}
                        className="text-xs font-bold text-primary hover:underline"
                      >
                        Open Settlements Page &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 2: PREVIOUS SETTLEMENTS */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-foreground" style={{ fontFamily: "var(--font-display)" }}>
                      Previous Settlements
                    </h3>
                    <p className="text-xs text-foreground/50">
                      History of settled payout batches for {staff.name}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Chip color="success" variant="flat" size="sm" className="font-semibold font-mono">
                      Total: {inr(totalSettledAmount)}
                    </Chip>
                    <Chip color="default" variant="bordered" size="sm" className="font-mono">
                      {settlements.length} {settlements.length === 1 ? "batch" : "batches"}
                    </Chip>
                  </div>
                </div>

                {deleteError && (
                  <p className="text-xs sm:text-sm text-danger flex items-center gap-1.5 bg-danger/10 p-2.5 rounded-lg border border-danger/30">
                    <AlertCircle size={15} className="shrink-0" />
                    {deleteError}
                  </p>
                )}

                {settlements.length === 0 ? (
                  <div className="text-center py-6 bg-content2/30 rounded-xl border border-divider space-y-1">
                    <p className="text-xs sm:text-sm text-foreground/60">No settlements created yet for {staff.name}.</p>
                    <p className="text-xs text-foreground/40">
                      Select assigned orders above and create a settlement to record payouts.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {settlements.map((s: StaffSettlementSummary) => {
                      const isExpanded = expandedSettlement === s.settlementNumber;
                      const isConfirmingDelete = deletingNum === s.settlementNumber;

                      return (
                        <Card key={s.settlementNumber} className="bg-content1 border border-divider shadow-xs">
                          <CardBody className="p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-primary font-mono px-2 py-0.5 rounded bg-primary/10 border border-primary/20">
                                  #{s.settlementNumber}
                                </span>
                                <div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-xs sm:text-sm text-foreground">
                                      Settlement #{s.settlementNumber}
                                    </span>
                                    <Chip size="sm" variant="flat" color="success" className="font-semibold h-5 text-[11px]">
                                      {inr(s.total)}
                                    </Chip>
                                    {s.borrowsTotal > 0 && (
                                      <Chip size="sm" variant="flat" color="warning" className="font-semibold h-5 text-[11px]">
                                        -{inr(s.borrowsTotal)} borrow
                                      </Chip>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 text-[11px] text-foreground/50 mt-0.5 font-mono">
                                    <Calendar size={11} className="text-primary" />
                                    <span>{s.startDate === s.endDate ? s.startDate : `${s.startDate || "—"} → ${s.endDate || "—"}`}</span>
                                    <span>&middot;</span>
                                    <span>{s.orderCount} orders</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {isOwner && (
                                  isConfirmingDelete ? (
                                    <div className="flex items-center gap-1 bg-danger/10 px-2 py-0.5 rounded border border-danger/30 text-[11px]">
                                      <span className="text-danger font-medium">Delete?</span>
                                      <Button
                                        size="sm"
                                        color="danger"
                                        radius="sm"
                                        isLoading={deleting}
                                        onPress={() => handleDeleteSettlement(s.settlementNumber)}
                                        className="h-5 text-[11px] px-2 min-w-0 font-bold"
                                      >
                                        Yes
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="light"
                                        radius="sm"
                                        isDisabled={deleting}
                                        onPress={() => setDeletingNum(null)}
                                        className="h-5 text-[11px] px-1 min-w-0 text-foreground/60"
                                      >
                                        No
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="light"
                                      color="danger"
                                      radius="sm"
                                      onPress={() => setDeletingNum(s.settlementNumber)}
                                      className="h-6 text-xs px-2"
                                      startContent={<Trash2 size={12} />}
                                      title="Delete this settlement batch"
                                    >
                                      Delete
                                    </Button>
                                  )
                                )}

                                <Button
                                  size="sm"
                                  variant="bordered"
                                  radius="sm"
                                  onPress={() => toggleExpand(s.settlementNumber)}
                                  className="h-6 text-xs px-2"
                                  endContent={isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                >
                                  {isExpanded ? "Hide" : `View (${s.orderCount})`}
                                </Button>
                              </div>
                            </div>

                            {/* Collapsible orders & borrows list */}
                            {isExpanded && (
                              <div className="mt-2 pt-2 border-t border-divider/60 space-y-1.5">
                                <div className="text-[11px] text-foreground/50 font-semibold px-1">
                                  Items in Settlement #{s.settlementNumber}:
                                </div>
                                <div className="grid gap-1.5 sm:grid-cols-2">
                                  {s.assignments.map((a: StaffAssignmentRecord) => (
                                    <div
                                      key={a.orderId}
                                      className="flex items-center justify-between p-2 bg-content2/40 rounded-lg border border-divider/40 text-xs"
                                    >
                                      <div className="min-w-0 flex-1 mr-2">
                                        <div className="flex items-center gap-1.5">
                                          <Link
                                            href={`/orders/${encodeURIComponent(a.orderId)}`}
                                            className="font-bold text-primary font-mono hover:underline"
                                          >
                                            {a.orderId}
                                          </Link>
                                          <span className="text-foreground/40 text-[11px] truncate">
                                            {a.date || "—"}
                                          </span>
                                        </div>
                                        <p className="text-foreground/70 truncate text-[11px]">
                                          {a.customerName || a.program || "Order"}
                                        </p>
                                      </div>
                                      <span className="font-mono font-bold text-success shrink-0">
                                        {inr(parseAmt(a.amount))}
                                      </span>
                                    </div>
                                  ))}

                                  {s.borrows.map((b: StaffBorrow) => (
                                    <div
                                      key={b.id}
                                      className="flex items-center justify-between p-2 bg-warning/5 rounded-lg border border-warning/20 text-xs"
                                    >
                                      <div className="min-w-0 flex-1 mr-2">
                                        <span className="font-semibold text-warning">
                                          Borrow: {b.reason || "Staff Borrow"}
                                        </span>
                                        <span className="text-foreground/40 text-[11px] ml-1">
                                          {b.date || "—"}
                                        </span>
                                      </div>
                                      <span className="font-mono font-bold text-warning shrink-0">
                                        -{inr(parseAmt(b.amount))}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </CardBody>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            </ModalBody>

            <ModalFooter className="border-t border-divider py-2">
              <Button
                variant="light"
                radius="sm"
                onPress={onClose}
                className="text-xs sm:text-sm font-medium"
              >
                Close
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
}
