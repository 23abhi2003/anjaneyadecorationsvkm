"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import StaffClient from "@/components/StaffClient";
import { StaffSkeleton } from "@/components/Skeletons";
import type { Order, StaffMember } from "@/lib/types";
import { reconcileStaffWithOrders } from "@/lib/staffPay";

export default function StaffPage() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // `silent` refreshes keep the page mounted (no spinner), so an open borrows modal survives a save.
  const load = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [staffRes, ordersRes] = await Promise.all([
        apiFetch("/api/staff"),
        apiFetch("/api/orders"),
      ]);
      if (!staffRes.ok) throw new Error("failed");
      const staffData = (await staffRes.json()) as StaffMember[];
      const ordersData = ordersRes.ok ? ((await ordersRes.json()) as Order[]) : [];
      setStaff(reconcileStaffWithOrders(staffData, ordersData));
    } catch {
      setError("Could not load staff. Is the API reachable?");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <StaffSkeleton />;
  }

  if (error) {
    return <p className="text-center text-danger py-24">{error}</p>;
  }

  return <StaffClient staff={staff} onAdded={() => load()} onRefresh={() => load(true)} />;
}
