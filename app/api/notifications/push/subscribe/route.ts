import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getVapidPublicKey } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/server/auth';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(6),
  }),
});

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const supabase = await createClient();
  const { count } = await supabase
    .from('push_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.session.userId);

  const publicKey = getVapidPublicKey();
  return NextResponse.json({
    configured: Boolean(publicKey),
    publicKey,
    deviceCount: count ?? 0,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid Web Push subscription payload.' }, { status: 400 });
  }

  const supabase = await createClient();
  const userAgent = request.headers.get('user-agent')?.slice(0, 220) ?? null;

  const { data, error } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        user_id: auth.session.userId,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth_key: parsed.data.keys.auth,
        user_agent: userAgent,
      },
      { onConflict: 'endpoint' },
    )
    .select('id')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, subscriptionId: data.id });
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let endpoint: string | undefined;
  try {
    const body = (await request.json()) as { endpoint?: string };
    endpoint = body.endpoint;
  } catch {
    endpoint = undefined;
  }

  const supabase = await createClient();
  const query = supabase.from('push_subscriptions').delete().eq('user_id', auth.session.userId);
  const { error } = endpoint ? await query.eq('endpoint', endpoint) : await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
