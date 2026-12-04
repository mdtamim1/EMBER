import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAndroidAppUserAgent } from '@/lib/app-context';
import { getAuthenticatedSession } from '@/server/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getAuthenticatedSession().catch(() => null);
  if (!session) {
    redirect('/login');
  }

  const isAndroidApp = isAndroidAppUserAgent((await headers()).get('user-agent'));
  if (isAndroidApp) {
    redirect('/staff');
  }

  redirect(session.role === 'admin' ? '/admin' : '/staff');
}
