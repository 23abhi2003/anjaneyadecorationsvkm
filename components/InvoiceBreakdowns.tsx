"use client";

import { useState } from "react";
import { Button, Chip, Input, Select, SelectItem } from "@heroui/react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import type { InvoiceInfo, InvoiceInvestmentItem, PaymentRecord } from "@/lib/types";

export function normalizeInitialPayments(
  invoice?: Partial<InvoiceInfo> | null,
  fallbackDate?: string | null
): PaymentRecord[] {
  if (invoice?.payments && invoice.payments.length > 0) {
    return invoice.payments;
  }
  if (invoice?.advancePaid && parseFloat(invoice.advancePaid) > 0) {
    return [
      {
        id: "init_advance",
        amount: invoice.advancePaid,
        date: fallbackDate || new Date().toISOString().slice(0, 10),
        method: invoice.paymentType || "Cash",
        note: "Advance",
      },
    ];
  }
  return [];
}

export function normalizeInitialInvestments(
  invoice?: Partial<InvoiceInfo> | null,
  fallbackDate?: string | null
): InvoiceInvestmentItem[] {
  if (invoice?.investmentItems && invoice.investmentItems.length > 0) {
    return invoice.investmentItems;
  }
  if (invoice?.investment && parseFloat(invoice.investment) > 0) {
    return [
      {
        id: "init_investment",
        itemName: "Initial investment",
        amount: invoice.investment,
        date: fallbackDate || new Date().toISOString().slice(0, 10),
      },
    ];
  }
  return [];
}

export function InvoicePaymentSection({
  payments,
  totalPaid,
  dueAmount,
  onChange,
}: {
  payments: PaymentRecord[];
  totalPaid: number;
  dueAmount: number;
  onChange: (nextPayments: PaymentRecord[], newSum: number) => void;
}) {
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newAmount, setNewAmount] = useState("");
  const [newMethod, setNewMethod] = useState("Cash");
  const [addError, setAddError] = useState("");

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editMethod, setEditMethod] = useState("Cash");

  function emit(updated: PaymentRecord[]): void {
    const newSum = updated.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    onChange(updated, newSum);
  }

  function handleAdd(): void {
    setAddError("");
    const amt = parseFloat(newAmount);
    if (!amt || amt <= 0) {
      setAddError("Enter a valid payment amount greater than 0.");
      return;
    }
    const item: PaymentRecord = {
      id: "pay_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      amount: String(amt),
      date: newDate || new Date().toISOString().slice(0, 10),
      method: newMethod || "Cash",
    };
    emit([...payments, item]);
    setNewAmount("");
  }

  function startEdit(idx: number, p: PaymentRecord): void {
    setAddError("");
    setEditingIndex(idx);
    setEditDate(p.date || new Date().toISOString().slice(0, 10));
    setEditAmount(p.amount || "");
    setEditMethod(p.method || "Cash");
  }

  function saveEdit(idx: number): void {
    setAddError("");
    const amt = parseFloat(editAmount);
    if (!amt || amt <= 0) {
      setAddError("Enter a valid payment amount greater than 0.");
      return;
    }
    const updated = payments.map((p, i) =>
      i === idx
        ? {
            ...p,
            date: editDate || p.date || new Date().toISOString().slice(0, 10),
            amount: String(amt),
            method: editMethod || "Cash",
          }
        : p
    );
    emit(updated);
    setEditingIndex(null);
  }

  function handleRemove(idx: number): void {
    if (editingIndex === idx) setEditingIndex(null);
    emit(payments.filter((_, i) => i !== idx));
  }

  return (
    <div className="p-4 rounded-xl bg-content2/70 border border-primary/20 space-y-3.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground" style={{ fontFamily: "var(--font-display)" }}>
            Payment History / Amounts with Date
          </h3>
          <p className="text-xs text-foreground/60">
            Add partial payments given on specific dates. Each payment subtracts from the total amount.
          </p>
        </div>
        <Chip
          size="sm"
          variant="flat"
          color={dueAmount <= 0 ? "success" : "warning"}
          className="font-mono font-bold"
        >
          Total Paid: ₹{totalPaid.toLocaleString("en-IN")}
        </Chip>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-content1 p-3 rounded-lg border border-primary/10">
        <div className="sm:col-span-4">
          <Input
            type="date"
            label="Payment date"
            size="sm"
            variant="bordered"
            value={newDate}
            onValueChange={setNewDate}
          />
        </div>
        <div className="sm:col-span-3">
          <Input
            type="number"
            label="Amount (₹)"
            size="sm"
            variant="bordered"
            value={newAmount}
            onValueChange={setNewAmount}
            placeholder="e.g. 500"
          />
        </div>
        <div className="sm:col-span-3">
          <Select
            label="Method"
            size="sm"
            variant="bordered"
            selectedKeys={[newMethod]}
            onSelectionChange={(keys) => {
              const val = Array.from(keys)[0] as string;
              if (val) setNewMethod(val);
            }}
            disallowEmptySelection
          >
            <SelectItem key="Cash" textValue="Cash">Cash</SelectItem>
            <SelectItem key="UPI" textValue="UPI / PhonePe">UPI / PhonePe</SelectItem>
            <SelectItem key="Bank" textValue="Bank Transfer">Bank Transfer</SelectItem>
            <SelectItem key="Other" textValue="Other">Other</SelectItem>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Button
            type="button"
            color="primary"
            size="sm"
            className="w-full font-bold h-10 shadow-sm"
            onPress={handleAdd}
          >
            + Add
          </Button>
        </div>
      </div>

      {addError && <p className="text-xs text-danger font-medium">{addError}</p>}

      {payments.length > 0 ? (
        <div className="space-y-2">
          {payments.map((p, idx) => (
            <div
              key={p.id || idx}
              className="p-2.5 bg-content1 rounded-lg border border-divider text-xs"
            >
              {editingIndex === idx ? (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <Input
                      type="date"
                      label="Date"
                      size="sm"
                      variant="bordered"
                      value={editDate}
                      onValueChange={setEditDate}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="number"
                      label="Amount (₹)"
                      size="sm"
                      variant="bordered"
                      value={editAmount}
                      onValueChange={setEditAmount}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      label="Method"
                      size="sm"
                      variant="bordered"
                      selectedKeys={[editMethod]}
                      onSelectionChange={(keys) => {
                        const val = Array.from(keys)[0] as string;
                        if (val) setEditMethod(val);
                      }}
                      disallowEmptySelection
                    >
                      <SelectItem key="Cash" textValue="Cash">Cash</SelectItem>
                      <SelectItem key="UPI" textValue="UPI / PhonePe">UPI / PhonePe</SelectItem>
                      <SelectItem key="Bank" textValue="Bank Transfer">Bank Transfer</SelectItem>
                      <SelectItem key="Other" textValue="Other">Other</SelectItem>
                    </Select>
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-end gap-1.5 no-print">
                    <Button
                      isIconOnly
                      size="sm"
                      color="success"
                      variant="flat"
                      onPress={() => saveEdit(idx)}
                      aria-label="Save payment"
                      title="Save"
                    >
                      <Check size={14} />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      onPress={() => setEditingIndex(null)}
                      aria-label="Cancel edit"
                      title="Cancel"
                    >
                      <X size={14} />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-foreground">
                      📅 {p.date}
                    </span>
                    <span className="font-mono font-bold text-success text-sm">
                      +₹{parseFloat(p.amount || "0").toLocaleString("en-IN")}
                    </span>
                    {p.method && (
                      <Chip size="sm" variant="flat" color="secondary" className="text-[11px] h-5">
                        {p.method}
                      </Chip>
                    )}
                    {p.note && <span className="text-foreground/60 italic">({p.note})</span>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0 no-print">
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      color="primary"
                      onPress={() => startEdit(idx, p)}
                      aria-label="Edit payment"
                      title="Edit payment"
                      className="h-7 w-7 min-w-7"
                    >
                      <Pencil size={13} />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      color="danger"
                      onPress={() => handleRemove(idx)}
                      aria-label="Remove payment"
                      title="Remove payment"
                      className="h-7 w-7 min-w-7"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-foreground/40 italic">
          No payments added yet. Enter date &amp; amount above and tap + Add.
        </p>
      )}
    </div>
  );
}

export function InvoiceInvestmentSection({
  items,
  totalInvested,
  onChange,
}: {
  items: InvoiceInvestmentItem[];
  totalInvested: number;
  onChange: (nextItems: InvoiceInvestmentItem[], newSum: number) => void;
}) {
  const [newItemName, setNewItemName] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [addError, setAddError] = useState("");

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editItemName, setEditItemName] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");

  function emit(updated: InvoiceInvestmentItem[]): void {
    const newSum = updated.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
    onChange(updated, newSum);
  }

  function handleAdd(): void {
    setAddError("");
    if (!newItemName.trim()) {
      setAddError("Enter an item name (e.g. Flowers, Drinks).");
      return;
    }
    const amt = parseFloat(newAmount);
    if (!amt || amt <= 0) {
      setAddError("Enter a valid amount greater than 0.");
      return;
    }
    const entry: InvoiceInvestmentItem = {
      id: "inv_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      itemName: newItemName.trim(),
      amount: String(amt),
      date: newDate || new Date().toISOString().slice(0, 10),
    };
    emit([...items, entry]);
    setNewItemName("");
    setNewAmount("");
  }

  function startEdit(idx: number, item: InvoiceInvestmentItem): void {
    setAddError("");
    setEditingIndex(idx);
    setEditItemName(item.itemName || "");
    setEditAmount(item.amount || "");
    setEditDate(item.date || new Date().toISOString().slice(0, 10));
  }

  function saveEdit(idx: number): void {
    setAddError("");
    if (!editItemName.trim()) {
      setAddError("Enter an item name.");
      return;
    }
    const amt = parseFloat(editAmount);
    if (!amt || amt <= 0) {
      setAddError("Enter a valid amount greater than 0.");
      return;
    }
    const updated = items.map((item, i) =>
      i === idx
        ? {
            ...item,
            itemName: editItemName.trim(),
            amount: String(amt),
            date: editDate || item.date || new Date().toISOString().slice(0, 10),
          }
        : item
    );
    emit(updated);
    setEditingIndex(null);
  }

  function handleRemove(idx: number): void {
    if (editingIndex === idx) setEditingIndex(null);
    emit(items.filter((_, i) => i !== idx));
  }

  return (
    <div className="p-4 rounded-xl bg-content2/70 border border-secondary/25 space-y-3.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground" style={{ fontFamily: "var(--font-display)" }}>
            Investments / Item Name, Amount &amp; Date
          </h3>
          <p className="text-xs text-foreground/60">
            Track money spent on flowers, drinks, food, or items for this order. Summed automatically into Investment.
          </p>
        </div>
        <Chip size="sm" variant="flat" color="secondary" className="font-mono font-bold">
          Total Invested: ₹{totalInvested.toLocaleString("en-IN")}
        </Chip>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-content1 p-3 rounded-lg border border-secondary/15">
        <div className="sm:col-span-4">
          <Input
            label="Item name"
            size="sm"
            variant="bordered"
            value={newItemName}
            onValueChange={setNewItemName}
            placeholder="e.g. Flowers, Drinks"
          />
        </div>
        <div className="sm:col-span-3">
          <Input
            type="number"
            label="Amount (₹)"
            size="sm"
            variant="bordered"
            value={newAmount}
            onValueChange={setNewAmount}
            placeholder="e.g. 500"
          />
        </div>
        <div className="sm:col-span-3">
          <Input
            type="date"
            label="Date"
            size="sm"
            variant="bordered"
            value={newDate}
            onValueChange={setNewDate}
          />
        </div>
        <div className="sm:col-span-2">
          <Button
            type="button"
            color="primary"
            size="sm"
            className="w-full font-bold h-10 shadow-sm"
            onPress={handleAdd}
          >
            + Add
          </Button>
        </div>
      </div>

      {addError && <p className="text-xs text-danger font-medium">{addError}</p>}

      {items.length > 0 ? (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div
              key={item.id || idx}
              className="p-2.5 bg-content1 rounded-lg border border-divider text-xs"
            >
              {editingIndex === idx ? (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <Input
                      label="Item name"
                      size="sm"
                      variant="bordered"
                      value={editItemName}
                      onValueChange={setEditItemName}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="number"
                      label="Amount (₹)"
                      size="sm"
                      variant="bordered"
                      value={editAmount}
                      onValueChange={setEditAmount}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="date"
                      label="Date"
                      size="sm"
                      variant="bordered"
                      value={editDate}
                      onValueChange={setEditDate}
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-end gap-1.5 no-print">
                    <Button
                      isIconOnly
                      size="sm"
                      color="success"
                      variant="flat"
                      onPress={() => saveEdit(idx)}
                      aria-label="Save investment item"
                      title="Save"
                    >
                      <Check size={14} />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      onPress={() => setEditingIndex(null)}
                      aria-label="Cancel edit"
                      title="Cancel"
                    >
                      <X size={14} />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-foreground">
                      📅 {item.date}
                    </span>
                    <span className="font-semibold text-foreground text-sm">
                      {item.itemName}
                    </span>
                    <span className="font-mono font-bold text-secondary text-sm">
                      ₹{parseFloat(item.amount || "0").toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 no-print">
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      color="primary"
                      onPress={() => startEdit(idx, item)}
                      aria-label="Edit investment item"
                      title="Edit investment item"
                      className="h-7 w-7 min-w-7"
                    >
                      <Pencil size={13} />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      color="danger"
                      onPress={() => handleRemove(idx)}
                      aria-label="Remove investment item"
                      title="Remove investment item"
                      className="h-7 w-7 min-w-7"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-foreground/40 italic">
          No investment items added yet. Enter item name, amount &amp; date above and tap + Add.
        </p>
      )}
    </div>
  );
}
