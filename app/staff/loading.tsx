import { Skeleton, SkeletonCard, SkeletonRow } from '@/components/ui';

export default function StaffLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Oida Oiday staff workspace"
      className="mx-auto min-h-dvh max-w-5xl space-y-6 px-4 py-6 sm:px-6"
    >
      <span className="sr-only">Loading your shift schedule and attendance workspace...</span>

      {/* Top brand nav skeleton */}
      <div className="ember-glass flex items-center justify-between rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
        <Skeleton className="h-9 w-24 rounded-xl" />
      </div>

      {/* Hero check-in / shift timer skeleton */}
      <SkeletonCard className="h-52" />

      {/* Tab pills */}
      <div className="flex gap-2">
        <Skeleton className="h-10 w-24 rounded-xl" />
        <Skeleton className="h-10 w-24 rounded-xl" />
        <Skeleton className="h-10 w-24 rounded-xl" />
        <Skeleton className="h-10 w-24 rounded-xl" />
      </div>

      {/* Schedule & log rows */}
      <div className="space-y-3">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    </div>
  );
}
