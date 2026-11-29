import React, { useEffect, useState } from 'react';
import { OutletSlug, SpaceUnitStatus } from '../../types';
import { SPACE_MANAGED_OUTLETS, store } from '../../db/store';
import { formatTimerEndManila } from '../../utils/timeFormat';
import { DoorOpen } from 'lucide-react';

interface SpaceAvailabilityBoardProps {
  outletSlug?: OutletSlug;
  title?: string;
  compact?: boolean;
}

export const SpaceAvailabilityBoard: React.FC<SpaceAvailabilityBoardProps> = ({
  outletSlug,
  title = 'Real-time space, court, table & room availability',
  compact = false,
}) => {
  const [units, setUnits] = useState<SpaceUnitStatus[]>(() => store.getSpaceOccupancy(outletSlug));

  useEffect(() => {
    const refresh = () => setUnits(store.getSpaceOccupancy(outletSlug));
    refresh();
    const unsub = store.subscribe(refresh);
    const interval = window.setInterval(refresh, 5000);
    return () => {
      unsub();
      window.clearInterval(interval);
    };
  }, [outletSlug]);

  if (outletSlug && !SPACE_MANAGED_OUTLETS.includes(outletSlug)) {
    return null;
  }

  // Group units by outletSlug
  const grouped = units.reduce<Record<string, { outletName: string; items: SpaceUnitStatus[] }>>(
    (acc, item) => {
      if (!acc[item.outletSlug]) {
        acc[item.outletSlug] = { outletName: item.outletName, items: [] };
      }
      acc[item.outletSlug].items.push(item);
      return acc;
    },
    {}
  );

  const availableCount = units.filter((u) => u.status === 'available').length;
  const occupiedCount = units.filter((u) => u.status === 'occupied').length;

  return (
    <section className="bg-white rounded-2xl border border-gray-200/90 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FFE27A] text-[#1A1A1A] flex items-center justify-center shrink-0">
            <DoorOpen className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#1A1A1A]">{title}</h2>
            <p className="text-xs text-gray-500">
              {availableCount} available · {occupiedCount} occupied across{' '}
              {Object.keys(grouped).length} outlet{Object.keys(grouped).length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
      </div>

      <div
        className={`grid gap-3 ${
          outletSlug
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : compact
            ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-5'
        }`}
      >
        {Object.entries(grouped).map(([slug, group]) => {
          const freeInOutlet = group.items.filter((i) => i.status === 'available').length;
          return (
            <div
              key={slug}
              className="rounded-xl border border-gray-200 bg-[#F7F7F7] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-200/80">
                <span className="text-xs font-extrabold text-[#1A1A1A] truncate">
                  {group.outletName}
                </span>
                <span className="text-[11px] font-bold text-gray-600 tabular-nums whitespace-nowrap shrink-0">
                  {freeInOutlet}/{group.items.length} free
                </span>
              </div>

              <div className="space-y-1.5">
                {group.items.map((unit) => {
                  const isOccupied = unit.status === 'occupied';
                  return (
                    <div
                      key={`${slug}-${unit.unitName}`}
                      className={`px-2.5 py-2 rounded-lg border text-xs flex flex-col gap-0.5 ${
                        isOccupied
                          ? 'bg-red-50/80 border-red-200 text-red-950'
                          : 'bg-white border-gray-200 text-[#1A1A1A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{unit.unitName}</span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wide whitespace-nowrap shrink-0 ${
                            isOccupied ? 'text-[#DC2626]' : 'text-emerald-700'
                          }`}
                        >
                          {isOccupied ? 'Occupied' : 'Available'}
                        </span>
                      </div>
                      {isOccupied && (
                        <div className="text-[10px] text-red-800/85 truncate tabular-nums">
                          {unit.occupiedBy || 'Guest'}
                          {unit.endsAt ? ` · ${formatTimerEndManila(unit.endsAt)}` : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
