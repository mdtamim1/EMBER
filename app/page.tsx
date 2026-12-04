import { redirect } from 'next/navigation';
import { getAuthenticatedSession } from '@/server/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getAuthenticatedSession().catch(() => null);
  if (!session) {
    redirect('/login');
  }

  redirect(session.role === 'admin' ? '/admin' : '/staff');
}
