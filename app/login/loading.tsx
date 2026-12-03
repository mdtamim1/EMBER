import { Skeleton, SkeletonCard } from '@/components/ui';

export default function LoginLoading() {
  return (
    <div
      role="status"
      aria-label="Loading EMBER sign-in"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-12"
    >
      <span className="sr-only">Loading EMBER login screen...</span>
      <SkeletonCard className="space-y-5 p-6" />
      <div className="mt-4 flex justify-center">
        <Skeleton className="h-4 w-44 rounded-full" />
      </div>
    </div>
  );
}
