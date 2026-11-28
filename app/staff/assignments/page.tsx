"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Spinner, Button } from "@heroui/react";
import { apiFetch } from "@/lib/api";
import StaffAssignmentsClient from "@/components/StaffAssignmentsClient";
import BackButton from "@/components/BackButton";
import type { Order, StaffMember } from "@/lib/types";
import { reconcileStaffWithOrders } from "@/lib/staffPay";

function StaffAssignmentsInner() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const [staffMember, setStaffMember] = useState<StaffMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // `silent` refreshes keep the page mounted (no spinner), so an open advances modal and the
  // date-range filter survive a save. Only the first load shows the spinner.
  const load = useCallback(
    async (silent: boolean = false) => {
    if (!id) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    if (!silent) setLoading(true);
    setNotFound(false);
    try {
      const [staffRes, ordersRes] = await Promise.all([
        apiFetch(`/api/staff/${encodeURIComponent(id)}`),
        apiFetch("/api/orders"),
      ]);
      if (staffRes.status === 404) {
        setNotFound(true);
        return;
      }
      if (!staffRes.ok) throw new Error("failed");
      const staffData = (await staffRes.json()) as StaffMember;
      const ordersData = ordersRes.ok ? ((await ordersRes.json()) as Order[]) : [];
      const reconciled = reconcileStaffWithOrders([staffData], ordersData)[0] || staffData;
      setStaffMember(reconciled);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
    },
    [id]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner label="Loading assignments…" color="primary" />
      </div>
    );
  }

  if (notFound || !staffMember) {
    return (
      <div className="text-center py-24 space-y-4">
        <p className="text-[#F8F4E6]/70">Staff member not found.</p>
        <BackButton href="/staff" label="Back to Staff" />
      </div>
    );
  }

  return <StaffAssignmentsClient staff={staffMember} onChanged={() => load(true)} />;
}

export default function StaffAssignmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Spinner label="Loading assignments…" color="primary" />
        </div>
      }
    >
      <StaffAssignmentsInner />
    </Suspense>
  );
}