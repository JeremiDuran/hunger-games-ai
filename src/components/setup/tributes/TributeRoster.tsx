"use client";

import React, { useState, useMemo, useCallback } from "react";
import { useTranslations } from "next-intl";
import { useSetup } from "@/lib/setup/setup-context";
import { cn } from "@/lib/utils";
import type { TributesPerDistrict } from "@/types/setup";
import { TributeCard } from "./TributeCard";
import { TributeEditorModal } from "./TributeEditorModal";
import { TributeControlsBar } from "./TributePresetSelector";

/** Wide screens show four cards in a row, so districts of two stand side by side. */
const LAYOUT_CLASSES = {
  2: { districts: "xl:grid-cols-2", cards: "md:grid-cols-2" },
  3: { districts: "", cards: "md:grid-cols-2 xl:grid-cols-3" },
  4: { districts: "", cards: "md:grid-cols-2 xl:grid-cols-4" },
} as const satisfies Record<TributesPerDistrict, { districts: string; cards: string }>;

export function TributeRoster() {
  const tGame = useTranslations("game");
  const {
    tributes,
    tributesPerDistrict,
    districtCount,
  } = useSetup();

  const layout = LAYOUT_CLASSES[tributesPerDistrict];

  const [editingTributeId, setEditingTributeId] = useState<string | null>(null);

  // Group tributes directly by district
  const districtGroups = useMemo(() => {
    const map = new Map<number, typeof tributes>();
    for (let d = 1; d <= districtCount; d++) {
      map.set(d, []);
    }
    for (const tribute of tributes) {
      const group = map.get(tribute.district);
      if (group) {
        group.push(tribute);
      }
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [tributes, districtCount]);

  // Active editing tribute details
  const activeEditingIndex = useMemo(() => {
    if (!editingTributeId) return -1;
    return tributes.findIndex((t) => t.id === editingTributeId);
  }, [editingTributeId, tributes]);

  const activeTribute = useMemo(() => {
    if (activeEditingIndex === -1) return null;
    return tributes[activeEditingIndex] || null;
  }, [activeEditingIndex, tributes]);

  const slotIndexInDistrict = useMemo(() => {
    if (!activeTribute) return 1;
    const districtTributes = tributes.filter((t) => t.district === activeTribute.district);
    const idx = districtTributes.findIndex((t) => t.id === activeTribute.id);
    return idx >= 0 ? idx + 1 : 1;
  }, [activeTribute, tributes]);

  const handleOpenEditor = useCallback((id: string) => {
    setEditingTributeId(id);
  }, []);

  const handleCloseEditor = useCallback(() => {
    setEditingTributeId(null);
  }, []);

  const handleNavigatePrev = useCallback(() => {
    if (activeEditingIndex > 0) {
      setEditingTributeId(tributes[activeEditingIndex - 1].id);
    }
  }, [activeEditingIndex, tributes]);

  const handleNavigateNext = useCallback(() => {
    if (activeEditingIndex >= 0 && activeEditingIndex < tributes.length - 1) {
      setEditingTributeId(tributes[activeEditingIndex + 1].id);
    }
  }, [activeEditingIndex, tributes]);

  return (
    <div className="space-y-6">
      {/* 1. Top Agnostic Controls Bar */}
      <TributeControlsBar />

      {/* 2. District Groups & Tribute Cards Grid */}
      <div className={cn("grid grid-cols-1 gap-x-6 gap-y-8", layout.districts)}>
        {districtGroups.map(([districtNum, groupTributes]) => (
          <section
            key={districtNum}
            aria-labelledby={`district-heading-${districtNum}`}
            className="space-y-3"
          >
            {/* District Group Header */}
            <div className="flex items-center justify-between px-3.5 py-2.5 clip-chamfer-xs bg-card/60 border border-border/60 backdrop-blur-xs">
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
                <h2
                  id={`district-heading-${districtNum}`}
                  className="text-xs sm:text-sm font-mono font-black uppercase tracking-wider text-foreground"
                >
                  {tGame("district", { district: districtNum })}
                </h2>
              </div>
            </div>

            <div className={cn("grid grid-cols-1 gap-3.5", layout.cards)}>
              {groupTributes.map((tribute, idx) => (
                <TributeCard
                  key={tribute.id}
                  tribute={tribute}
                  indexInDistrict={idx + 1}
                  onEdit={handleOpenEditor}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* 3. Holographic Tribute Dossier Editor Modal */}
      <TributeEditorModal
        tribute={activeTribute}
        isOpen={Boolean(editingTributeId && activeTribute)}
        onClose={handleCloseEditor}
        onNavigatePrev={handleNavigatePrev}
        onNavigateNext={handleNavigateNext}
        hasPrev={activeEditingIndex > 0}
        hasNext={activeEditingIndex >= 0 && activeEditingIndex < tributes.length - 1}
        currentIndex={activeEditingIndex >= 0 ? activeEditingIndex : 0}
        totalCount={tributes.length}
        slotIndexInDistrict={slotIndexInDistrict}
      />
    </div>
  );
}
