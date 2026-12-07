import React from 'react';
import { BatteryCharging, Wifi } from 'lucide-react';

export function AndroidDeviceFrame({
  children,
  compact = false,
}: {
  children: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`relative mx-auto overflow-hidden border-[8px] border-graphite bg-paper-white text-graphite ${
        compact ? 'w-[260px] rounded-[36px]' : 'w-full max-w-[380px] rounded-[42px]'
      }`}
    >
      {/* Android Status Bar + Punch-hole Camera */}
      <div className="flex items-center justify-between bg-paper-white px-5 pb-1.5 pt-2.5 text-xs font-semibold text-graphite">
        <span className="tabular-nums">08:30</span>
        <span
          className="h-3.5 w-3.5 rounded-full bg-charcoal"
          aria-hidden="true"
          title="Android Punch-Hole Camera"
        />
        <span className="flex items-center gap-1.5 text-graphite">
          <Wifi className="h-3.5 w-3.5" />
          <BatteryCharging className="h-3.5 w-3.5 text-verdant-green" />
        </span>
      </div>

      {/* App Viewport */}
      <div
        className={compact ? 'h-[470px] overflow-hidden' : 'h-[650px] overflow-y-auto no-scrollbar'}
      >
        {children}
      </div>

      {/* Android Navigation Gesture Bar */}
      <div className="flex justify-center bg-paper-white pb-2 pt-1.5">
        <span className="h-1 w-24 rounded-full bg-graphite/30" aria-hidden="true" />
      </div>
    </div>
  );
}
