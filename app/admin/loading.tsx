import { Skeleton, SkeletonCard, SkeletonRow } from '@/components/ui';

export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Oida Oiday owner command console"
      className="mx-auto min-h-dvh max-w-6xl space-y-6 px-4 py-6 sm:px-6"
    >
      <span className="sr-only">Loading admin command panel and telemetry...</span>

      <div className="ember-glass flex items-center justify-between rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>

      <div className="space-y-3">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    </div>
  );
}
