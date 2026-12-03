import { cn } from '@/lib/utils';
import type { AvatarRingStatus } from '@/types';

interface AvatarFireRingProps {
  initials: string;
  name: string;
  photoUrl?: string | null;
  status?: AvatarRingStatus;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showStatusDot?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'h-9 w-9 text-xs', pad: 'p-[2px]', dot: 'h-2.5 w-2.5' },
  md: { box: 'h-11 w-11 text-sm', pad: 'p-[2.5px]', dot: 'h-3 w-3' },
  lg: { box: 'h-14 w-14 text-base', pad: 'p-[3px]', dot: 'h-3.5 w-3.5' },
  xl: { box: 'h-20 w-20 text-xl', pad: 'p-[3.5px]', dot: 'h-4 w-4' },
} as const;

const RING_STYLE: Record<AvatarRingStatus, string> = {
  on_duty:
    'bg-[conic-gradient(from_0deg,#FFB347,#FF6A1A,#E5231B,#FFB347)] shadow-[0_0_22px_rgba(255,106,26,0.55)]',
  waiting:
    'bg-[conic-gradient(from_0deg,#F59E0B,#FF6A1A,#78350F,#F59E0B)] shadow-[0_0_18px_rgba(245,158,11,0.45)]',
  idle: 'bg-white/15',
  admin:
    'bg-[conic-gradient(from_0deg,#FFE29A,#FFB347,#FF6A1A,#FFE29A)] shadow-[0_0_24px_rgba(255,179,71,0.5)]',
};

const DOT_COLOR: Record<AvatarRingStatus, string> = {
  on_duty: 'bg-emerald-400',
  waiting: 'bg-amber-400',
  idle: 'bg-zinc-500',
  admin: 'bg-[#FFB347]',
};

export function AvatarFireRing({
  initials,
  name,
  photoUrl,
  status = 'idle',
  size = 'md',
  showStatusDot = true,
  className,
}: AvatarFireRingProps) {
  const dims = SIZE_MAP[size];

  return (
    <div
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full',
        className,
      )}
      title={name}
    >
      <div
        className={cn('rounded-full transition-shadow duration-300', dims.pad, RING_STYLE[status])}
      >
        <div
          className={cn(
            'relative flex items-center justify-center overflow-hidden rounded-full bg-[#1C1411] font-display font-semibold text-[#FFF7F2]',
            dims.box,
          )}
        >
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt={name} className="h-full w-full object-cover" />
          ) : (
            <span className="bg-[radial-gradient(circle_at_top,#FFB347_0%,#FF6A1A_55%,#E5231B_100%)] bg-clip-text text-transparent">
              {initials}
            </span>
          )}
        </div>
      </div>

      {showStatusDot && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute right-0 bottom-0 rounded-full border-2 border-[#0A0706]',
            dims.dot,
            DOT_COLOR[status],
          )}
        />
      )}
    </div>
  );
}
