"use client";

import { useState } from "react";
import { Input, Button } from "@heroui/react";
import type { GeoLocation } from "@/lib/types";

interface LocationFieldProps {
  locationName?: string;
  address: string;
  location: GeoLocation | null;
  onLocationNameChange?: (value: string) => void;
  onAddressChange: (value: string) => void;
  onLocationChange: (value: GeoLocation | null) => void;
}

export default function LocationField({
  locationName,
  address,
  location,
  onLocationNameChange,
  onAddressChange,
  onLocationChange,
}: LocationFieldProps) {
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");

  function useCurrentLocation(): void {
    if (!("geolocation" in navigator)) {
      setLocError("Location isn't available in this browser.");
      return;
    }
    setLocating(true);
    setLocError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLocationChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLocError("Couldn't get your location. You can type the location instead.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const queryTarget = (locationName || address || "").trim();
  const mapsPreviewLink = location
    ? `https://www.google.com/maps?q=${location.lat},${location.lng}`
    : queryTarget
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryTarget)}`
      : null;

  return (
    <div className="space-y-3">
      {/* Location field with 'Use current location' button */}
      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
        <Input
          label="Location"
          variant="bordered"
          value={locationName !== undefined ? locationName : address}
          onValueChange={(val) => {
            if (onLocationNameChange) {
              onLocationNameChange(val);
            } else {
              onAddressChange(val);
            }
          }}
          placeholder="Location"
          className="flex-1"
        />
        <Button
          type="button"
          variant="bordered"
          radius="sm"
          onPress={useCurrentLocation}
          isLoading={locating}
          className="shrink-0 h-14 sm:h-14 font-medium"
        >
          Use current location
        </Button>
      </div>

      {/* Address field (optional) */}
      <Input
        label="Address (optional)"
        variant="bordered"
        value={address}
        onValueChange={onAddressChange}
        placeholder="Door no, street, landmark, address (optional)"
        className="w-full"
      />

      {locError && <p className="text-xs text-danger">{locError}</p>}
      {location && (
        <p className="text-xs text-foreground/50" style={{ fontFamily: "var(--font-mono)" }}>
          Pinned: {location.lat.toFixed(5)}, {location.lng.toFixed(5)}{" "}
          <button
            type="button"
            className="text-danger underline ml-1 cursor-pointer"
            onClick={() => onLocationChange(null)}
          >
            clear
          </button>
        </p>
      )}
      {mapsPreviewLink && (
        <a
          href={mapsPreviewLink}
          target="_blank"
          rel="noreferrer"
          className="inline-block text-xs text-secondary hover:underline"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          Preview on Google Maps &rarr;
        </a>
      )}
    </div>
  );
}
