'use client';

import { useEffect, useState } from 'react';
import { Clock, Flame } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn, getDhakaClockSnapshot, type DhakaClockSnapshot } from '@/lib/utils';

interface DhakaClockPillProps {
  compact?: boolean;
  className?: string;
}

export function DhakaClockPill({ compact = false, className }: DhakaClockPillProps) {
  const [snapshot, setSnapshot] = useState<DhakaClockSnapshot | null>(null);

  useEffect(() => {
    const sync = () => setSnapshot(getDhakaClockSnapshot(new Date()));
    sync();
    const timer = setInterval(sync, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!snapshot) {
    return (
      <div
        className={cn(
          'inline-flex h-8 items-center gap-2 rounded-full border border-white/10 bg-[#140F0D]/80 px-3 text-xs text-[#A8948B]',
          className,
        )}
      >
        <Clock className="h-3.5 w-3.5 text-[#FF6A1A]" />
        <span className="font-mono">--:--</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2.5 rounded-full border border-[#FF6A1A]/22 bg-[#140F0D]/85 px-3 py-1.5 backdrop-blur-md',
        className,
      )}
    >
      <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#FFF7F2] tabular-nums">
        <Clock className="h-3.5 w-3.5 text-[#FF6A1A]" />
        <span>
          {snapshot.timeString}
          <span className="text-[#A8948B]">:{snapshot.secondsString}</span>
        </span>
      </div>

      {!compact && (
        <>
          <span className="h-3 w-px bg-white/12" aria-hidden="true" />
          <Badge
            variant={
              snapshot.isFridayClosed ? 'closed' : snapshot.activeShift ? 'ember' : 'neutral'
            }
            pulse={Boolean(snapshot.activeShift) && !snapshot.isFridayClosed}
            icon={
              !snapshot.isFridayClosed && snapshot.activeShift ? (
                <Flame className="h-3 w-3" />
              ) : undefined
            }
            className="border-0 bg-transparent px-0 py-0 text-[11px]"
          >
            {snapshot.isFridayClosed
              ? 'Friday Closed'
              : snapshot.activeShift
                ? `Shift ${snapshot.activeShift}`
                : snapshot.statusText}
          </Badge>
        </>
      )}
    </div>
  );
}
