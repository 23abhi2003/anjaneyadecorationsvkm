"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardBody,
  Input,
  Button,
  Progress,
  Divider,
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem,
  Textarea,
  Chip,
  Select,
  SelectItem,
} from "@heroui/react";
import { Trash2 } from "lucide-react";
import QtyGrid from "@/components/QtyGrid";
import QtyField from "@/components/QtyField";
import LocationField from "@/components/LocationField";
import FlowerBillScanner from "@/components/FlowerBillScanner";
import { CustomerNameSuggestInput, ReferralNameSuggestInput } from "@/components/CustomerAutocompleteField";
import { loadCustomerDirectory, type ContactDirectoryItem } from "@/lib/customerSuggestions";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/Auth";
import {
  PROGRAM_TYPES,
  TENT_SIZES,
  BOWL_TYPES,
  FRAME_SIZES,
  CEILING_SIZES,
  FLOWER_TYPES,
  CEILING_POLE_SIZES,
  FIBER_ITEMS,
  PAYMENT_TYPES,
  STOVE_TYPES,
} from "@/lib/catalog";
import type {
  ServiceType,
  CustomerType,
  QtyMap,
  BowlsInfo,
  TenthouseInfo,
  DecorationInfo,
  StaffAssignment,
  InvoiceInfo,
  PaymentRecord,
  GeoLocation,
  StaffMember,
  Order,
  Customer,
} from "@/lib/types";

interface WizardForm {
  customer: {
    name: string;
    phone: string;
    type: CustomerType;
    address: string;
    locationName?: string;
    location: GeoLocation | null;
    referredBy: string;
    referredPhone?: string;
  };
  serviceType: ServiceType;
  program: { type: string; name: string; images: string[] };
  eventDate: string;
  eventTime?: string;
  tenthouse: TenthouseInfo;
  decoration: DecorationInfo;
  staffAssigned: StaffAssignment[];
  invoice: InvoiceInfo;
  notes: string;
}

/** Given a program's { type, name }, return the label to display anywhere in the UI. */
function programLabel(program: { type?: string; name?: string } | null | undefined): string {
  if (!program) return "—";
  if (program.type === "Others") return program.name?.trim() || "—";
  return program.type || "—";
}

const emptyForm: WizardForm = {
  customer: { name: "", phone: "", type: "new", address: "", locationName: "", location: null, referredBy: "", referredPhone: "" },
  serviceType: "",
  program: { type: "", name: "", images: [] },
  eventDate: "",
  eventTime: "",
  tenthouse: {
    tents: {},
    bowls: { Baghoni: {}, Anda: {}, Lagan: {}, kanchudu: {} },
    tablesBig: "",
    tablesSmall: "",
    chairs: "",
    riceDishes: "",
    riceSpoons: "",
    curryBuckets: "",
    currySpoons: "",
    curryDonga: "",
    kabgir: "",
    jallithati: "",
    jalligante: "",
    jugs: "",
    kanchudu: "",
    stoveType: "",
    stands: "",
    drums: "",
    ledLights: "",
    djBoxes: "",
    woodenTables: "",
    wireboxes: "",
    utensilsExtra: {},
    extrasExtra: {},
  },
  decoration: {
    frames: {},
    woodenTables: "",
    mats: "",
    stageClothType: "",
    stageClothColor: "",
    stageClothQty: "",
    djBoxes: "",
    ledLights: "",
    fiberItems: {},
    ceiling: {},
    sidewalls: "",
    ceilingPoles: {},
    flowers: {},
    framesExtra: {},
    flowerItems: [],
    flowerTotalAmount: "",
    flowerReceiptImage: "",
  },
  staffAssigned: [],
  invoice: { totalAmount: "", advancePaid: "", paymentType: "", investment: "", payments: [] },
  notes: "",
};

/** Converts an existing Order (from the API) into the wizard's form shape, for edit mode. */
function orderToForm(order: Order): WizardForm {
  const existingPayments: PaymentRecord[] =
    order.invoice?.payments && order.invoice.payments.length > 0
      ? order.invoice.payments
      : order.invoice?.advancePaid && parseFloat(order.invoice.advancePaid) > 0
        ? [
            {
              id: "init_advance",
              amount: order.invoice.advancePaid,
              date: order.createdAt || order.eventDate || new Date().toISOString().slice(0, 10),
              method: order.invoice.paymentType || "Cash",
              note: "Advance",
            },
          ]
        : [];

  return {
    customer: {
      name: order.customer?.name || "",
      phone: order.customer?.phone || "",
      type: order.customer?.type || "new",
      address: order.customer?.address || "",
      locationName: order.customer?.locationName || "",
      location: order.customer?.location || null,
      referredBy: order.customer?.referredBy || "",
      referredPhone: order.customer?.referredPhone || "",
    },
    serviceType: order.serviceType || "",
    program: {
      type: order.program?.type || "",
      name: order.program?.name || "",
      images: order.program?.images || [],
    },
    eventDate: order.eventDate || "",
    eventTime: order.eventTime || "",
    tenthouse: order.tenthouse
      ? {
          ...emptyForm.tenthouse,
          ...order.tenthouse,
          bowls: { ...emptyForm.tenthouse.bowls, ...(order.tenthouse.bowls || {}) },
        }
      : emptyForm.tenthouse,
    decoration: order.decoration ? { ...emptyForm.decoration, ...order.decoration } : emptyForm.decoration,
    staffAssigned: order.staffAssigned || [],
    invoice: {
      totalAmount: order.invoice?.totalAmount || "",
      advancePaid: order.invoice?.advancePaid || "",
      paymentType: order.invoice?.paymentType || "",
      investment: order.invoice?.investment || "",
      payments: existingPayments,
    },
    notes: order.notes || "",
  };
}

type StepKey =
  | "customer"
  | "serviceType"
  | "program"
  | "tent-size"
  | "bowls"
  | "tent-utensils"
  | "tent-extras"
  | "frames-cloth"
  | "fiber-items"
  | "ceiling-poles"
  | "flowers"
  | "staff"
  | "invoice"
  | "review";

const STEP_TITLES: Record<StepKey, string> = {
  customer: "Create order",
  serviceType: "Tent house or decoration?",
  program: "Program",
  "tent-size": "Tent size",
  bowls: "Bowls / gas",
  "tent-utensils": "Tables, chairs & utensils",
  "tent-extras": "Stoves, stands & lighting",
  "frames-cloth": "Frames, stage & lighting",
  "fiber-items": "Fiber items",
  "ceiling-poles": "Ceiling & sidewalls",
  flowers: "Flowers",
  staff: "Assign staff",
  invoice: "Invoice & notes",
  review: "Review & save",
};

function useSteps(serviceType: ServiceType, includeInvoice: boolean): StepKey[] {
  return useMemo(() => {
    const steps: StepKey[] = ["customer", "serviceType"];
    if (!serviceType) return steps;
    steps.push("program");
    if (serviceType === "tenthouse" || serviceType === "both") {
      steps.push("tent-size", "bowls", "tent-utensils", "tent-extras");
    }
    if (serviceType === "decoration" || serviceType === "both") {
      steps.push("frames-cloth", "fiber-items", "ceiling-poles", "flowers");
    }
    steps.push("staff");
    // Staff accounts can create/edit orders but never touch invoice amounts —
    // that step (and its fields on the review screen) is owner-only.
    if (includeInvoice) steps.push("invoice");
    steps.push("review");
    return steps;
  }, [serviceType, includeInvoice]);
}

function ChoiceChips({
  options,
  value,
  onChange,
  color = "secondary" as const,
  allowClear = false,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  color?: "secondary" | "primary";
  /**
   * When true, tapping the already-selected chip a second time clears the
   * selection back to "none" instead of doing nothing. Used for choices that
   * are genuinely optional (e.g. Stove: single/double, or no stove at all).
   */
  allowClear?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => (
        <Button
          key={opt}
          size="sm"
          radius="full"
          variant={value === opt ? "solid" : "bordered"}
          color={value === opt ? color : "default"}
          onPress={() => onChange(value === opt && allowClear ? "" : opt)}
        >
          {opt}
        </Button>
      ))}
    </div>
  );
}

/**
 * Shown when the customer type is "older" — lets staff search past customers,
 * pick one to auto-fill contact details below, and preview that customer's
 * order history for context.
 */
function OlderCustomerPicker({
  onPick,
}: {
  onPick: (customer: {
    name: string;
    phone: string;
    address: string;
    locationName?: string;
    location: GeoLocation | null;
    referredBy: string;
    referredPhone?: string;
  }) => void;
}) {
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError("");
      try {
        const res = await apiFetch("/api/customers");
        if (!res.ok) throw new Error("failed");
        const data = (await res.json()) as Customer[];
        if (!cancelled) setCustomers(data);
      } catch {
        if (!cancelled) setError("Could not load past customers.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = customers.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return c.name?.toLowerCase().includes(q) || (c.phone || "").includes(q);
  });

  async function selectCustomer(c: Customer): Promise<void> {
    setSelectedId(c.id);
    setOrders([]);
    onPick({
      name: c.name || "",
      phone: c.phone || "",
      address: c.address || "",
      locationName: c.locationName || "",
      location: c.location || null,
      referredBy: c.referredBy || "",
      referredPhone: c.referredPhone || "",
    });
    setOrdersLoading(true);
    try {
      const res = await apiFetch(`/api/customers/${encodeURIComponent(c.id)}/orders`);
      if (res.ok) {
        const data = (await res.json()) as Order[];
        setOrders(data);
      }
    } catch {
      // Non-fatal — order history is a convenience, not required to continue.
    } finally {
      setOrdersLoading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border border-content3 bg-content2/50 p-4">
      <Input
        label="Search past customers"
        placeholder="Name or phone number"
        variant="bordered"
        size="sm"
        value={query}
        onValueChange={setQuery}
      />

      {loading && <p className="text-sm text-foreground/50">Loading customers…</p>}
      {error && <p className="text-sm text-danger">{error}</p>}

      {!loading && !error && (
        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
          {filtered.length === 0 && <p className="text-sm text-foreground/50">No matching customers.</p>}
          {filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => selectCustomer(c)}
              className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors ${
                selectedId === c.id ? "bg-primary/15 border border-primary/40" : "bg-content1 hover:bg-content3/60 border border-transparent"
              }`}
            >
              <span className="font-medium">{c.name}</span>
              {c.phone && <span className="text-foreground/50"> &middot; {c.phone}</span>}
            </button>
          ))}
        </div>
      )}

      {selectedId && (
        <div className="pt-2 border-t border-content3">
          <p className="text-xs uppercase tracking-wide text-secondary mb-2" style={{ fontFamily: "var(--font-mono)" }}>
            Past orders
          </p>
          {ordersLoading && <p className="text-sm text-foreground/50">Loading orders…</p>}
          {!ordersLoading && orders.length === 0 && <p className="text-sm text-foreground/50">No previous orders found.</p>}
          {!ordersLoading && orders.length > 0 && (
            <ul className="space-y-1 text-sm text-foreground/80">
              {orders.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2">
                  <span>
                    {programLabel(o.program) !== "—" ? programLabel(o.program) : o.serviceType} &middot; {o.eventDate || "no date"}
                  </span>
                  <span className="text-foreground/40 text-xs" style={{ fontFamily: "var(--font-mono)" }}>
                    {o.id}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Upload / Camera / thumbnail grid for capturing multiple decoration images.
 * Stores images as data URLs in memory (swap `filesToDataUrls` for a real
 * upload-to-storage call if you want to persist actual files instead).
 */
function ImageUploadField({
  images,
  onChange,
}: {
  images: string[];
  onChange: (images: string[]) => void;
}) {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  function compressImageFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const result = reader.result as string;
        if (!file.type.startsWith("image/") || file.size <= 350 * 1024) {
          resolve(result);
          return;
        }
        const img = new Image();
        img.onerror = () => resolve(result);
        img.onload = () => {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });
  }

  function filesToDataUrls(files: FileList | null): void {
    if (!files || files.length === 0) return;
    Promise.all(Array.from(files).map(compressImageFile))
      .then((dataUrls) => onChange([...images, ...dataUrls]))
      .catch(() => {
        /* ignore unreadable files */
      });
  }

  function removeImage(idx: number): void {
    onChange(images.filter((_, i) => i !== idx));
  }

  function handleMenuAction(key: React.Key): void {
    if (key === "upload") uploadInputRef.current?.click();
    if (key === "camera") cameraInputRef.current?.click();
  }

  return (
    <div className="space-y-3">
      <p className="text-xs uppercase tracking-wide text-foreground/50" style={{ fontFamily: "var(--font-mono)" }}>
        Decoration images
      </p>

      <div className="flex flex-wrap gap-3">
        <Button variant="bordered" radius="sm" className="font-semibold" onPress={() => uploadInputRef.current?.click()}>
          Upload
        </Button>
        <Button variant="bordered" radius="sm" className="font-semibold" onPress={() => cameraInputRef.current?.click()}>
          Camera
        </Button>
      </div>

      {/* Hidden native inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          filesToDataUrls(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          filesToDataUrls(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Thumbnails + trailing "+" add tile with Camera/Upload dropdown */}
      <div className="flex flex-wrap gap-3">
        {images.map((src, idx) => (
          <div key={idx} className="relative w-20 h-20 rounded-md overflow-hidden border border-content3 group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Decoration ${idx + 1}`} className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={() => removeImage(idx)}
              className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white text-xs leading-5 text-center opacity-0 group-hover:opacity-100 transition-opacity"
              aria-label="Remove image"
            >
              ×
            </button>
          </div>
        ))}

        <Dropdown placement="bottom-start">
          <DropdownTrigger>
            <button
              type="button"
              className="w-20 h-20 rounded-md border-2 border-dashed border-content3 flex items-center justify-center text-2xl text-foreground/40 hover:text-primary hover:border-primary transition-colors"
              aria-label="Add more images"
            >
              +
            </button>
          </DropdownTrigger>
          <DropdownMenu aria-label="Add image source" onAction={handleMenuAction}>
            <DropdownItem key="camera">Camera</DropdownItem>
            <DropdownItem key="upload">Upload</DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>
    </div>
  );
}

/** Deep-set a value at a dot path without any `any`. Keys are validated by caller convention. */
function setDeep<T extends object>(obj: T, path: string, value: unknown): T {
  const copy: T = structuredClone(obj);
  const parts = path.split(".");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let cursor: any = copy;
  for (let i = 0; i < parts.length - 1; i++) cursor = cursor[parts[i]];
  cursor[parts[parts.length - 1]] = value;
  return copy;
}

export default function OrderWizard({
  staffList,
  initialOrder,
}: {
  staffList: StaffMember[];
  /** When provided, the wizard edits this existing order (PUT) instead of creating a new one (POST). */
  initialOrder?: Order;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const isEdit = !!initialOrder;
  const [form, setForm] = useState<WizardForm>(() => (initialOrder ? orderToForm(initialOrder) : emptyForm));
  // Editing an existing order jumps straight to the review step, where every section has its
  // own "Edit" button that redirects back to the exact step for that item.
  const [stepIdx, setStepIdx] = useState(isEdit ? Number.MAX_SAFE_INTEGER : 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [directoryContacts, setDirectoryContacts] = useState<ContactDirectoryItem[]>([]);

  useEffect(() => {
    let isMounted = true;
    loadCustomerDirectory().then((contacts) => {
      if (isMounted) setDirectoryContacts(contacts);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const steps = useSteps(form.serviceType, isOwner);
  const step = steps[stepIdx] || "customer";

  useEffect(() => {
    if (stepIdx > steps.length - 1) setStepIdx(steps.length - 1);
  }, [steps, stepIdx]);

  function next(): void {
    setStepIdx((i) => Math.min(i + 1, steps.length - 1));
  }
  function back(): void {
    setStepIdx((i) => Math.max(i - 1, 0));
  }
  function goToStep(key: StepKey): void {
    const idx = steps.indexOf(key);
    if (idx !== -1) setStepIdx(idx);
  }

  function setPath(path: string, value: unknown): void {
    setForm((f) => setDeep(f, path, value));
  }

  function setQty(groupPath: string, key: string, value: string): void {
    setForm((f) => {
      const copy = structuredClone(f);
      const parts = groupPath.split(".");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let cursor: any = copy;
      for (const p of parts) cursor = cursor[p];
      if (value === "") delete cursor[key];
      else cursor[key] = value;
      return copy;
    });
  }

  const [newPaymentDate, setNewPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newPaymentAmount, setNewPaymentAmount] = useState("");
  const [newPaymentMethod, setNewPaymentMethod] = useState("Cash");
  const [newPaymentNote, setNewPaymentNote] = useState("");

  const totalAmount = parseFloat(form.invoice.totalAmount) || 0;
  const paymentsList = form.invoice.payments || [];
  const paymentsSum = paymentsList.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
  const rawAdvance = parseFloat(form.invoice.advancePaid) || 0;
  const totalPaid = paymentsList.length > 0 ? paymentsSum : rawAdvance;
  const dueAmount = Math.max(totalAmount - totalPaid, 0);

  function handleAddPayment(): void {
    const amt = parseFloat(newPaymentAmount);
    if (!amt || amt <= 0) return;
    const paymentItem: PaymentRecord = {
      id: "pay_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      amount: String(amt),
      date: newPaymentDate || new Date().toISOString().slice(0, 10),
      method: newPaymentMethod || "Cash",
      note: newPaymentNote.trim() || undefined,
    };
    const updated = [...(form.invoice.payments || []), paymentItem];
    const newSum = updated.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    setForm((f) => ({
      ...f,
      invoice: {
        ...f.invoice,
        payments: updated,
        advancePaid: String(newSum),
      },
    }));
    setNewPaymentAmount("");
    setNewPaymentNote("");
  }

  function handleRemovePayment(index: number): void {
    const updated = (form.invoice.payments || []).filter((_, i) => i !== index);
    const newSum = updated.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    setForm((f) => ({
      ...f,
      invoice: {
        ...f.invoice,
        payments: updated,
        advancePaid: String(newSum),
      },
    }));
  }

  async function onSave(): Promise<void> {
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        tenthouse: form.serviceType === "decoration" ? null : form.tenthouse,
        decoration: form.serviceType === "tenthouse" ? null : form.decoration,
        invoice: {
          ...form.invoice,
          advancePaid: String(totalPaid),
          dueAmount: String(dueAmount),
          payments: form.invoice.payments || [],
        },
        ...(isEdit
          ? {
              returnedItems: initialOrder?.returnedItems,
              itemReturnNotes: initialOrder?.itemReturnNotes,
            }
          : {}),
      };
      const res = isEdit
        ? await apiFetch(`/api/orders/${encodeURIComponent(initialOrder!.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await apiFetch("/api/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      if (!res.ok) throw new Error("failed");
      const saved = (await res.json()) as Order;
      router.push(`/orders/detail?id=${encodeURIComponent(saved.id)}`);
    } catch {
      setError(isEdit ? "Could not save changes. Please try again." : "Could not save the order. Please try again.");
      setSaving(false);
    }
  }

  const progressPct = ((stepIdx + 1) / steps.length) * 100;

  return (
    <Card className="bg-content1">
      <CardBody className="p-6 md:p-10">
        <Progress value={progressPct} color="primary" size="sm" className="mb-8" aria-label="Wizard progress" />

        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
          <p className="text-xs uppercase tracking-wide text-foreground/40" style={{ fontFamily: "var(--font-mono)" }}>
            Step {stepIdx + 1} of {steps.length}
          </p>
          {isEdit && step !== "review" && (
            <Button
              size="sm"
              color="primary"
              variant="flat"
              radius="sm"
              className="font-semibold"
              onPress={() => setStepIdx(steps.length - 1)}
            >
              Done Editing (Back to Review) &rarr;
            </Button>
          )}
        </div>
        <h2 className="text-2xl font-semibold text-foreground mb-4" style={{ fontFamily: "var(--font-display)" }}>
          {step === "customer" && isEdit ? "Edit order" : STEP_TITLES[step]}
        </h2>

        <div className="space-y-5">
          {step === "customer" && (
            <>
              <ChoiceChips
                options={["new", "older"]}
                value={form.customer.type}
                onChange={(v) => setPath("customer.type", v)}
              />

              {form.customer.type === "older" && (
                <OlderCustomerPicker
                  onPick={(c) =>
                    setForm((f) => ({
                      ...f,
                      customer: {
                        ...f.customer,
                        name: c.name,
                        phone: c.phone,
                        address: c.address || "",
                        locationName: c.locationName || "",
                        location: c.location,
                        referredBy: c.referredBy || "",
                        referredPhone: c.referredPhone || "",
                      },
                    }))
                  }
                />
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <CustomerNameSuggestInput
                  label="Customer name"
                  variant="bordered"
                  value={form.customer.name}
                  onChange={(v) => setPath("customer.name", v)}
                  onSelectSuggestion={(name, phone) => {
                    setForm((f) => ({
                      ...f,
                      customer: {
                        ...f.customer,
                        name,
                        ...(phone ? { phone } : {}),
                      },
                    }));
                  }}
                  contacts={directoryContacts}
                />
                <Input
                  label="Phone number"
                  variant="bordered"
                  value={form.customer.phone}
                  onValueChange={(v) => setPath("customer.phone", v)}
                />
              </div>
              <LocationField
                locationName={form.customer.locationName || ""}
                address={form.customer.address}
                location={form.customer.location}
                onLocationNameChange={(v) => setPath("customer.locationName", v)}
                onAddressChange={(v) => setPath("customer.address", v)}
                onLocationChange={(v) => setPath("customer.location", v)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ReferralNameSuggestInput
                  label="Referred by (optional)"
                  placeholder="Who referred this customer? (optional)"
                  variant="bordered"
                  value={form.customer.referredBy}
                  onChange={(v) => setPath("customer.referredBy", v)}
                  onSelectSuggestion={(referName, phone) => {
                    setForm((f) => ({
                      ...f,
                      customer: {
                        ...f.customer,
                        referredBy: referName,
                        referredPhone: phone || f.customer.referredPhone || "",
                      },
                    }));
                  }}
                  contacts={directoryContacts}
                />
                <Input
                  type="tel"
                  label="Referral phone number (optional)"
                  placeholder="Referral phone (optional)"
                  variant="bordered"
                  value={form.customer.referredPhone || ""}
                  onValueChange={(v) => setPath("customer.referredPhone", v)}
                />
              </div>
            </>
          )}

          {step === "serviceType" && (
            <div className="grid sm:grid-cols-3 gap-3">
              {(
                [
                  ["tenthouse", "Tent House"],
                  ["decoration", "Decoration"],
                  ["both", "Both"],
                ] as const
              ).map(([val, label]) => (
                <Card
                  key={val}
                  isPressable
                  onPress={() => setPath("serviceType", val)}
                  className={`p-6 text-center border-2 ${
                    form.serviceType === val ? "border-primary bg-primary/10" : "border-transparent bg-content2"
                  }`}
                >
                  <span className="text-lg font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                    {label}
                  </span>
                </Card>
              ))}
            </div>
          )}

          {step === "program" && (
            <>
              <ChoiceChips options={PROGRAM_TYPES} value={form.program.type} onChange={(v) => setPath("program.type", v)} />
              {form.program.type === "Others" && (
                <Input
                  label="Program name"
                  variant="bordered"
                  value={form.program.name}
                  onValueChange={(v) => setPath("program.name", v)}
                />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md">
                <Input
                  type="date"
                  label="Event date"
                  variant="bordered"
                  value={form.eventDate}
                  onValueChange={(v) => setPath("eventDate", v)}
                />
                <Input
                  type="time"
                  label="Event time (optional)"
                  variant="bordered"
                  value={form.eventTime || ""}
                  onValueChange={(v) => setPath("eventTime", v)}
                />
              </div>
              <ImageUploadField
                images={form.program.images}
                onChange={(images) => setPath("program.images", images)}
              />
            </>
          )}

          {step === "tent-size" && (
            <>
              <div className="flex justify-end">
                <Button size="sm" variant="bordered" color="warning" onPress={next}>
                  Skip
                </Button>
              </div>
              <QtyGrid options={TENT_SIZES} values={form.tenthouse.tents} onChange={(k, v) => setQty("tenthouse.tents", k, v)} />
            </>
          )}

          {step === "bowls" && (
            <>
              <div className="flex justify-end">
                <Button size="sm" variant="bordered" color="warning" onPress={next}>
                  Skip
                </Button>
              </div>
              <div className="space-y-5">
                {Object.entries(BOWL_TYPES).map(([type, sizes]) => (
                  <div key={type}>
                    <p className="text-xs uppercase tracking-wide text-secondary mb-2" style={{ fontFamily: "var(--font-mono)" }}>
                      {type}
                    </p>
                    <QtyGrid
                      options={sizes}
                      values={form.tenthouse.bowls[type as keyof BowlsInfo]}
                      onChange={(k, v) => setQty(`tenthouse.bowls.${type}`, k, v)}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
          {step === "tent-utensils" && (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <QtyField label="Tables, big" value={form.tenthouse.tablesBig} onChange={(v) => setPath("tenthouse.tablesBig", v)} />
                <QtyField label="Tables, small" value={form.tenthouse.tablesSmall} onChange={(v) => setPath("tenthouse.tablesSmall", v)} />
                <QtyField label="Chairs" value={form.tenthouse.chairs} onChange={(v) => setPath("tenthouse.chairs", v)} />
                <QtyField label="Rice dishes (thatlu)" value={form.tenthouse.riceDishes} onChange={(v) => setPath("tenthouse.riceDishes", v)} />
                <QtyField label="Rice spoons" value={form.tenthouse.riceSpoons} onChange={(v) => setPath("tenthouse.riceSpoons", v)} />
                <QtyField label="Curry buckets (bakitlu)" value={form.tenthouse.curryBuckets} onChange={(v) => setPath("tenthouse.curryBuckets", v)} />
                <QtyField label="Curry spoons" value={form.tenthouse.currySpoons} onChange={(v) => setPath("tenthouse.currySpoons", v)} />
                <QtyField label="Curry donga (big)" value={form.tenthouse.curryDonga} onChange={(v) => setPath("tenthouse.curryDonga", v)} />
                <QtyField label="Kabgir (big spoon)" value={form.tenthouse.kabgir} onChange={(v) => setPath("tenthouse.kabgir", v)} />
                <QtyField label="Jallithati (rice filter bowl)" value={form.tenthouse.jallithati} onChange={(v) => setPath("tenthouse.jallithati", v)} />
                <QtyField label="Jalligante" value={form.tenthouse.jalligante} onChange={(v) => setPath("tenthouse.jalligante", v)} />
                <QtyField label="Jugs" value={form.tenthouse.jugs} onChange={(v) => setPath("tenthouse.jugs", v)} />
              </div>
              <p className="text-xs uppercase tracking-wide text-secondary mb-1 mt-4" style={{ fontFamily: "var(--font-mono)" }}>
                Other utensils
              </p>
              <QtyGrid
                options={[]}
                values={form.tenthouse.utensilsExtra}
                onChange={(k, v) => setQty("tenthouse.utensilsExtra", k, v)}
                addLabel="Item name"
              />
            </>
          )}

          {step === "tent-extras" && (
            <>
              <div>
                <p className="text-xs uppercase tracking-wide text-foreground/50 mb-2" style={{ fontFamily: "var(--font-mono)" }}>
                  Stoves
                </p>
                <ChoiceChips
                  options={STOVE_TYPES}
                  value={form.tenthouse.stoveType}
                  onChange={(v) => setPath("tenthouse.stoveType", v)}
                  allowClear
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <QtyField label="Stands (poles)" value={form.tenthouse.stands} onChange={(v) => setPath("tenthouse.stands", v)} />
                <QtyField label="Drums" value={form.tenthouse.drums} onChange={(v) => setPath("tenthouse.drums", v)} />
                <QtyField label="LED lights" value={form.tenthouse.ledLights} onChange={(v) => setPath("tenthouse.ledLights", v)} />
                <QtyField label="DJ boxes" value={form.tenthouse.djBoxes} onChange={(v) => setPath("tenthouse.djBoxes", v)} />
                <QtyField label="Wooden tables" value={form.tenthouse.woodenTables} onChange={(v) => setPath("tenthouse.woodenTables", v)} />
                <QtyField label="Wireboxes" value={form.tenthouse.wireboxes} onChange={(v) => setPath("tenthouse.wireboxes", v)} />
              </div>
              <p className="text-xs uppercase tracking-wide text-secondary mb-1 mt-4" style={{ fontFamily: "var(--font-mono)" }}>
                Other items
              </p>
              <QtyGrid
                options={[]}
                values={form.tenthouse.extrasExtra}
                onChange={(k, v) => setQty("tenthouse.extrasExtra", k, v)}
                addLabel="Item name"
              />
            </>
          )}

          {step === "frames-cloth" && (
            <>
              <p className="text-xs uppercase tracking-wide text-secondary mb-1" style={{ fontFamily: "var(--font-mono)" }}>
                Frames
              </p>
              <QtyGrid options={FRAME_SIZES} values={form.decoration.frames} onChange={(k, v) => setQty("decoration.frames", k, v)} />
              <div className="grid sm:grid-cols-2 gap-3">
                <QtyField label="Wooden tables" value={form.decoration.woodenTables} onChange={(v) => setPath("decoration.woodenTables", v)} />
                <QtyField label="Mats" value={form.decoration.mats} onChange={(v) => setPath("decoration.mats", v)} />
                <QtyField label="DJ boxes" value={form.decoration.djBoxes} onChange={(v) => setPath("decoration.djBoxes", v)} />
                <QtyField label="LED lights" value={form.decoration.ledLights} onChange={(v) => setPath("decoration.ledLights", v)} />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-secondary mb-2" style={{ fontFamily: "var(--font-mono)" }}>
                  Stage cloth
                </p>
                <div className="grid sm:grid-cols-3 gap-3">
                  <Input label="Type" variant="bordered" size="sm" value={form.decoration.stageClothType} onValueChange={(v) => setPath("decoration.stageClothType", v)} />
                  <Input label="Color" variant="bordered" size="sm" value={form.decoration.stageClothColor} onValueChange={(v) => setPath("decoration.stageClothColor", v)} />
                  <Input type="number" label="Qty" variant="bordered" size="sm" value={form.decoration.stageClothQty} onValueChange={(v) => setPath("decoration.stageClothQty", v)} />
                </div>
              </div>
              <p className="text-xs uppercase tracking-wide text-secondary mb-1 mt-2" style={{ fontFamily: "var(--font-mono)" }}>
                Other items
              </p>
              <QtyGrid
                options={[]}
                values={form.decoration.framesExtra}
                onChange={(k, v) => setQty("decoration.framesExtra", k, v)}
                addLabel="Item name"
              />
            </>
          )}

          {step === "fiber-items" && (
            <>
              <p className="text-xs uppercase tracking-wide text-secondary mb-1" style={{ fontFamily: "var(--font-mono)" }}>
                Fiber items
              </p>
              <QtyGrid options={FIBER_ITEMS} values={form.decoration.fiberItems} onChange={(k, v) => setQty("decoration.fiberItems", k, v)} />
            </>
          )}

          {step === "ceiling-poles" && (
            <>
              <p className="text-xs uppercase tracking-wide text-secondary mb-1" style={{ fontFamily: "var(--font-mono)" }}>
                Ceiling sizes
              </p>
              <QtyGrid options={CEILING_SIZES} values={form.decoration.ceiling} onChange={(k, v) => setQty("decoration.ceiling", k, v)} />
              <QtyField label="Sidewalls" value={form.decoration.sidewalls} onChange={(v) => setPath("decoration.sidewalls", v)} />
              <p className="text-xs uppercase tracking-wide text-secondary mb-1 mt-2" style={{ fontFamily: "var(--font-mono)" }}>
                Ceiling poles (includes + type)
              </p>
              <QtyGrid options={CEILING_POLE_SIZES} values={form.decoration.ceilingPoles} onChange={(k, v) => setQty("decoration.ceilingPoles", k, v)} />
            </>
          )}

          {step === "flowers" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <Button size="sm" variant="bordered" color="warning" onPress={next}>
                  Skip / later
                </Button>
              </div>

              <FlowerBillScanner
                initialItems={form.decoration.flowerItems}
                initialReceiptImage={form.decoration.flowerReceiptImage}
                initialTotalAmount={form.decoration.flowerTotalAmount}
                onApply={(scannedItems, totalAmount, receiptImg, updateInvestment) => {
                  const nextFlowers = { ...form.decoration.flowers };
                  scannedItems.forEach((it) => {
                    if (it.name.trim()) {
                      const desc = it.amount
                        ? (it.qty ? `${it.qty} (₹${it.amount})` : `₹${it.amount}`)
                        : it.qty || "1";
                      nextFlowers[it.name.trim()] = desc;
                    }
                  });
                  setForm((prev) => ({
                    ...prev,
                    decoration: {
                      ...prev.decoration,
                      flowers: nextFlowers,
                      flowerItems: scannedItems,
                      flowerTotalAmount: totalAmount,
                      flowerReceiptImage: receiptImg,
                    },
                    invoice:
                      updateInvestment && totalAmount
                        ? { ...prev.invoice, investment: totalAmount }
                        : prev.invoice,
                  }));
                }}
              />

              <div>
                <p className="text-xs uppercase tracking-wide text-secondary mb-2" style={{ fontFamily: "var(--font-mono)" }}>
                  Flower Types &amp; Quantities
                </p>
                <QtyGrid
                  options={FLOWER_TYPES}
                  values={form.decoration.flowers}
                  onChange={(k, v) => setQty("decoration.flowers", k, v)}
                  inputType="text"
                  addLabel="Flower type"
                  addButtonLabel="+ Add flower type"
                />
              </div>
            </div>
          )}

          {step === "staff" && (
            <>
              <StaffStep
                staffList={staffList}
                assigned={form.staffAssigned}
                onChange={(a) => setPath("staffAssigned", a)}
                showAmount={isOwner}
                readOnly={isEdit && !isOwner}
              />
              {/* Staff accounts skip the (owner-only) invoice step, so notes live here instead. */}
              {!isOwner && (
                <Textarea
                  label="Notes"
                  placeholder="Anything the office should know about this order…"
                  variant="bordered"
                  value={form.notes}
                  onValueChange={(v) => setPath("notes", v)}
                  minRows={3}
                  className="mt-4"
                />
              )}
            </>
          )}

          {step === "invoice" && (
            <>
              <div className="flex justify-end">
                <Button size="sm" variant="bordered" color="warning" onPress={next}>
                  Skip / later
                </Button>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <Input
                  type="number"
                  label="Total amount (₹)"
                  variant="bordered"
                  value={form.invoice.totalAmount}
                  onValueChange={(v) => setPath("invoice.totalAmount", v)}
                />
                <Input
                  type="number"
                  label="Investment (₹) — flowers/drinks/food"
                  variant="bordered"
                  value={form.invoice.investment}
                  onValueChange={(v) => setPath("invoice.investment", v)}
                />
              </div>

              {/* Payments Section: Add amount with date */}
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

                {/* Form to add a payment with date */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-content1 p-3 rounded-lg border border-primary/10">
                  <div className="sm:col-span-4">
                    <Input
                      type="date"
                      label="Payment date"
                      size="sm"
                      variant="bordered"
                      value={newPaymentDate}
                      onValueChange={setNewPaymentDate}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="number"
                      label="Amount (₹)"
                      size="sm"
                      variant="bordered"
                      value={newPaymentAmount}
                      onValueChange={setNewPaymentAmount}
                      placeholder="e.g. 500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      label="Method"
                      size="sm"
                      variant="bordered"
                      selectedKeys={[newPaymentMethod]}
                      onSelectionChange={(keys) => {
                        const val = Array.from(keys)[0] as string;
                        if (val) setNewPaymentMethod(val);
                      }}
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
                      onPress={handleAddPayment}
                    >
                      + Add
                    </Button>
                  </div>
                </div>

                {/* List of recorded payments */}
                {paymentsList.length > 0 ? (
                  <div className="space-y-2">
                    {paymentsList.map((p, idx) => (
                      <div
                        key={p.id || idx}
                        className="flex items-center justify-between p-2.5 bg-content1 rounded-lg border border-divider text-xs"
                      >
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
                        <Button
                          isIconOnly
                          size="sm"
                          variant="light"
                          color="danger"
                          onPress={() => handleRemovePayment(idx)}
                          aria-label="Remove payment"
                          className="h-7 w-7 min-w-7"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-foreground/40 italic">
                    No payments added yet. Enter date &amp; amount above and tap + Add.
                  </p>
                )}
              </div>

              {/* Due Amount Live Display */}
              <div className="bg-primary/10 border border-primary/40 rounded-xl px-4 py-3 flex items-center justify-between flex-wrap gap-2">
                <div>
                  <span className="text-xs uppercase tracking-wide text-foreground/50 font-mono block">
                    Remaining Due Amount
                  </span>
                  <span className="text-xs text-foreground/60 font-mono">
                    Total: ₹{totalAmount.toLocaleString("en-IN")} − Paid: ₹{totalPaid.toLocaleString("en-IN")}
                  </span>
                </div>
                <span className="text-2xl font-bold text-warning" style={{ fontFamily: "var(--font-display)" }}>
                  ₹{dueAmount.toLocaleString("en-IN")}
                </span>
              </div>

              <div>
                <p className="text-xs uppercase tracking-wide text-foreground/50 mb-2" style={{ fontFamily: "var(--font-mono)" }}>
                  Primary payment method
                </p>
                <ChoiceChips options={PAYMENT_TYPES} value={form.invoice.paymentType} onChange={(v) => setPath("invoice.paymentType", v)} />
              </div>
              <Textarea
                label="Notes"
                placeholder="Anything staff or the office should know about this order…"
                variant="bordered"
                value={form.notes}
                onValueChange={(v) => setPath("notes", v)}
                minRows={3}
              />
            </>
          )}

          {step === "review" && (
            <>
              <ReviewSummary form={form} dueAmount={dueAmount} onEdit={goToStep} isOwner={isOwner} />
              {error && <p className="text-sm text-danger">{error}</p>}
            </>
          )}
        </div>

        <Divider className="my-8" />

        <div className="flex items-center justify-between no-print gap-2 flex-wrap">
          <Button variant="bordered" onPress={back} isDisabled={stepIdx === 0} radius="sm">
            Back
          </Button>

          {isEdit && step !== "review" && (
            <Button
              color="primary"
              variant="flat"
              radius="sm"
              className="font-semibold"
              onPress={() => setStepIdx(steps.length - 1)}
            >
              Done Editing (Back to Review) &rarr;
            </Button>
          )}

          {step !== "review" ? (
            <Button
              color="primary"
              onPress={next}
              radius="sm"
              className="font-semibold"
              isDisabled={(step === "customer" && !form.customer.name.trim()) || (step === "serviceType" && !form.serviceType)}
            >
              Continue
            </Button>
          ) : (
            <Button color="primary" onPress={onSave} isLoading={saving} radius="sm" className="font-semibold">
              {isEdit ? "Save changes" : "Save order"}
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

function StaffStep({
  staffList,
  assigned,
  onChange,
  showAmount = true,
  readOnly = false,
}: {
  staffList: StaffMember[];
  assigned: StaffAssignment[];
  onChange: (assigned: StaffAssignment[]) => void;
  /** Staff-role users can assign staff to an order but not see/set payout amounts. */
  showAmount?: boolean;
  /**
   * When true (staff editing an already-created order), the staff list is
   * shown for reference only — no checkboxes, nothing to toggle. Only the
   * owner can change who's assigned once an order exists.
   */
  readOnly?: boolean;
}) {
  function toggle(staffId: string, name: string): void {
    const exists = assigned.find((a) => a.staffId === staffId);
    if (exists) {
      const given = (exists.payments ?? []).length;
      if (
        given > 0 &&
        !confirm(
          `${name} already has ${given} advance payment${given === 1 ? "" : "s"} recorded on this order. ` +
            `Removing them from the order will delete those payment records. Remove anyway?`
        )
      ) {
        return;
      }
      onChange(assigned.filter((a) => a.staffId !== staffId));
    }
    else onChange([...assigned, { staffId, name, amount: "" }]);
  }
  function setAmount(staffId: string, amount: string): void {
    onChange(assigned.map((a) => (a.staffId === staffId ? { ...a, amount } : a)));
  }

  if (readOnly) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-foreground/50" style={{ fontFamily: "var(--font-mono)" }}>
          Staff assignments can only be changed by the owner.
        </p>
        {assigned.length === 0 && <p className="text-sm text-foreground/60">No staff assigned yet.</p>}
        {assigned.map((a) => (
          <div key={a.staffId} className="flex items-center gap-2 rounded-md px-3 py-2.5 bg-content2">
            <span className="text-sm">{a.name}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {staffList.map((s) => {
        const picked = assigned.find((a) => a.staffId === s.id);
        return (
          <div
            key={s.id}
            className={`flex items-center justify-between gap-3 rounded-md px-3 py-2.5 ${
              picked ? "bg-primary/10 border border-primary/40" : "bg-content2"
            }`}
          >
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={!!picked} onChange={() => toggle(s.id, s.name)} />
              {s.name}
            </label>
            {picked && showAmount && (
              <Input
                type="number"
                size="sm"
                placeholder="Amount ₹"
                className="w-32"
                value={picked.amount}
                onValueChange={(v) => setAmount(s.id, v)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Which wizard step to jump back to when editing a given review-summary group. */
const GROUP_STEP: Record<string, StepKey> = {
  "Tent sizes": "tent-size",
  "Other utensils": "tent-utensils",
  "Other tenthouse items": "tent-extras",
  Frames: "frames-cloth",
  "Other decoration items": "frames-cloth",
  "Fiber items": "fiber-items",
  Ceiling: "ceiling-poles",
  "Ceiling poles": "ceiling-poles",
  Flowers: "flowers",
};

function EditButton({ onPress }: { onPress: () => void }) {
  return (
    <Button size="sm" variant="bordered" color="secondary" radius="sm" onPress={onPress} className="no-print">
      Edit
    </Button>
  );
}

function ReviewSummary({
  form,
  dueAmount,
  onEdit,
  isOwner,
}: {
  form: WizardForm;
  dueAmount: number;
  onEdit: (step: StepKey) => void;
  isOwner: boolean;
}) {
  const rows: Array<{ label: string; entries: Array<[string, string]>; step: StepKey }> = [];
  const pushGroup = (label: string, obj: QtyMap) => {
    const entries = Object.entries(obj || {}).filter(([, v]) => v);
    const step = GROUP_STEP[label] || (label.startsWith("Bowls") ? "bowls" : "review");
    if (entries.length) rows.push({ label, entries, step });
  };

  if (form.serviceType === "tenthouse" || form.serviceType === "both") {
    pushGroup("Tent sizes", form.tenthouse.tents);
    Object.entries(form.tenthouse.bowls).forEach(([t, obj]) => pushGroup(`Bowls — ${t}`, obj));
    pushGroup("Other utensils", form.tenthouse.utensilsExtra);
    pushGroup("Other tenthouse items", form.tenthouse.extrasExtra);
  }
  if (form.serviceType === "decoration" || form.serviceType === "both") {
    pushGroup("Frames", form.decoration.frames);
    pushGroup("Other decoration items", form.decoration.framesExtra);
    pushGroup("Fiber items", form.decoration.fiberItems);
    pushGroup("Ceiling", form.decoration.ceiling);
    pushGroup("Ceiling poles", form.decoration.ceilingPoles);
    pushGroup("Flowers", form.decoration.flowers);
  }

  // "Others" shows the typed program name instead of the literal word "Others".
  const isOthersProgram = form.program.type === "Others";
  const typedProgramName = form.program.name.trim();

  return (
    <div className="space-y-4 text-sm">
      <div className="bg-content2 rounded-md p-4">
        <div className="flex items-center justify-between mb-2">
          <p className="uppercase tracking-wide text-secondary text-xs" style={{ fontFamily: "var(--font-mono)" }}>
            Customer &amp; program
          </p>
          <EditButton onPress={() => onEdit("customer")} />
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          <p><span className="text-foreground/50">Customer:</span> {form.customer.name || "—"}</p>
          <p><span className="text-foreground/50">Phone:</span> {form.customer.phone || "—"}</p>
          {form.customer.locationName && (
            <p><span className="text-foreground/50">Location:</span> {form.customer.locationName}</p>
          )}
          <p><span className="text-foreground/50">Address:</span> {form.customer.address || "—"}</p>
          <p>
            <span className="text-foreground/50">Referred by:</span>{" "}
            {form.customer.referredBy?.trim() || "—"}
            {form.customer.referredPhone ? ` (${form.customer.referredPhone})` : ""}
          </p>
          <p><span className="text-foreground/50">Service:</span> {form.serviceType || "—"}</p>
          <p>
            <span className="text-foreground/50">Program:</span>{" "}
            {isOthersProgram ? (
              typedProgramName ? (
                <span className="underline underline-offset-4 decoration-dotted">{typedProgramName}</span>
              ) : (
                <span className="text-foreground/40">________</span>
              )
            ) : (
              form.program.type || "—"
            )}
          </p>
          <p>
            <span className="text-foreground/50">Event date:</span>{" "}
            {form.eventDate || "—"}
            {form.eventTime ? ` at ${form.eventTime}` : ""}
          </p>
        </div>
        {form.program.images.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {form.program.images.map((src, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={idx} src={src} alt={`Decoration ${idx + 1}`} className="w-16 h-16 rounded-md object-cover border border-content3" />
            ))}
          </div>
        )}
      </div>
      {rows.map((r) => (
        <div key={r.label}>
          <div className="flex items-center justify-between mb-1">
            <p className="uppercase tracking-wide text-secondary text-xs" style={{ fontFamily: "var(--font-mono)" }}>
              {r.label}
            </p>
            <EditButton onPress={() => onEdit(r.step)} />
          </div>
          <p className="text-foreground/80">{r.entries.map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
        </div>
      ))}
      <div>
        <div className="flex items-center justify-between mb-1">
          <p className="uppercase tracking-wide text-secondary text-xs" style={{ fontFamily: "var(--font-mono)" }}>
            Staff assigned
          </p>
          <EditButton onPress={() => onEdit("staff")} />
        </div>
        <p className="text-foreground/80">
          {form.staffAssigned.length > 0
            ? form.staffAssigned.map((a) => (isOwner ? `${a.name} (₹${a.amount || 0})` : a.name)).join(" · ")
            : "None assigned yet."}
        </p>
      </div>
      {isOwner && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <p className="uppercase tracking-wide text-secondary text-xs" style={{ fontFamily: "var(--font-mono)" }}>
              Invoice
            </p>
            <EditButton onPress={() => onEdit("invoice")} />
          </div>
          <div className="bg-primary/10 border border-primary/40 rounded-md px-4 py-3 space-y-2">
            <div className="flex justify-between items-center">
              <span>
                Total ₹{form.invoice.totalAmount || 0} · Paid ₹{form.invoice.advancePaid || 0} · Payment{" "}
                {form.invoice.paymentType || "—"}
                {form.invoice.investment ? ` · Investment ₹${form.invoice.investment}` : ""}
              </span>
              <span className="text-warning font-bold text-base" style={{ fontFamily: "var(--font-display)" }}>
                Due ₹{dueAmount.toLocaleString("en-IN")}
              </span>
            </div>
            {form.invoice.payments && form.invoice.payments.length > 0 && (
              <div className="pt-2 border-t border-primary/20 space-y-1 text-xs">
                <span className="font-semibold text-foreground/80 block">Payment installments with dates:</span>
                {form.invoice.payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between items-center font-mono text-foreground/75">
                    <span>
                      📅 {p.date} {p.method ? `(${p.method})` : ""} {p.note ? `— ${p.note}` : ""}
                    </span>
                    <span className="text-success font-bold">+₹{parseFloat(p.amount || "0").toLocaleString("en-IN")}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <div>
        <div className="flex items-center justify-between mb-1">
          <p className="uppercase tracking-wide text-secondary text-xs" style={{ fontFamily: "var(--font-mono)" }}>
            Notes
          </p>
          <EditButton onPress={() => onEdit(isOwner ? "invoice" : "staff")} />
        </div>
        <p className="text-foreground/80 whitespace-pre-wrap">{form.notes.trim() || "No notes added."}</p>
      </div>
    </div>
  );
}