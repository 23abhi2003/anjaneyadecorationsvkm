"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/Auth";
import BorrowsClient, { readLocalBorrows, writeLocalBorrows } from "@/components/BorrowsClient";
import BackButton from "@/components/BackButton";
import { InvestmentsSkeleton } from "@/components/Skeletons";
import type { BusinessBorrow } from "@/lib/types";

export default function BorrowsPage() {
  const { user } = useAuth();
  const isOwner = user?.role === "owner";

  const [borrows, setBorrows] = useState<BusinessBorrow[]>([]);
  const [usingLocalFallback, setUsingLocalFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/borrows");
      if (res.status === 404) {
        setUsingLocalFallback(true);
        setBorrows(readLocalBorrows());
        return;
      }
      if (!res.ok) throw new Error("failed");
      setUsingLocalFallback(false);

      // Sync any cached local borrows created while the backend route was unavailable
      const unsynced = readLocalBorrows();
      if (unsynced.length > 0) {
        for (const item of unsynced) {
          await apiFetch("/api/borrows", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              itemName: item.itemName,
              personName: item.personName,
              personPhone: item.personPhone || "",
              category: item.category,
              amount: item.amount,
              date: item.date,
              status: item.status || "due",
            }),
          }).catch(() => null);
        }
        writeLocalBorrows([]);
        const refreshed = await apiFetch("/api/borrows");
        if (refreshed.ok) {
          setBorrows((await refreshed.json()) as BusinessBorrow[]);
          return;
        }
      }

      const data = (await res.json()) as BusinessBorrow[];
      setBorrows(data);
    } catch {
      setError("Could not load borrows. Is the API reachable?");
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    load();
  }, [load]);

  if (isOwner && loading) {
    return <InvestmentsSkeleton />;
  }

  return (
    <div>
      <div className="mb-4">
        <BackButton href="/" label="Back to Dashboard" />
      </div>

      <h1 className="text-3xl font-semibold text-[#F8F4E6] mb-6" style={{ fontFamily: "var(--font-display)" }}>
        Borrows
      </h1>

      {!isOwner && <p className="text-center text-[#F8F4E6]/60 py-16">Borrows are only visible to owner logins.</p>}

      {isOwner && !loading && error && <p className="text-center text-danger py-10">{error}</p>}

      {isOwner && !loading && !error && (
        <BorrowsClient borrows={borrows} usingLocalFallback={usingLocalFallback} onChanged={load} />
      )}

      <div className="mt-8 pt-4 border-t border-[#D9A427]/20 flex items-center justify-between">
        <BackButton href="/" label="Back to Dashboard" />
      </div>
    </div>
  );
}
