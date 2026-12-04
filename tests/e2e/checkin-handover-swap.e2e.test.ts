import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDING_DIMENSION, FACE_ANGLES } from '@/features/attendance/biometrics';
import { serializeEnrollmentForStorage } from '@/server/biometrics';
import { resetRateLimitStore } from '@/server/security';

const IDS = {
  admin: '11111111-1111-4111-8111-111111111101',
  staffA: '11111111-1111-4111-8111-111111111102',
  staffB: '11111111-1111-4111-8111-111111111103',
  staffC: '11111111-1111-4111-8111-111111111104',
  schedA: '22222222-2222-4222-8222-222222222201',
  schedB: '22222222-2222-4222-8222-222222222202',
  schedFutureA: '22222222-2222-4222-8222-222222222203',
};

type DbRow = Record<string, unknown>;

function createStatefulMockSupabase() {
  const buildDistinctSamples = () =>
    FACE_ANGLES.map((angle, idx) => ({
      angle,
      embedding: Array.from({ length: EMBEDDING_DIMENSION }, (_, i) =>
        i === 0 ? 1 : i === idx + 1 ? 0.08 : 0,
      ),
    }));
  const encryptedA = serializeEnrollmentForStorage(buildDistinctSamples());
  const encryptedB = serializeEnrollmentForStorage(buildDistinctSamples());

  const tables: Record<string, DbRow[]> = {
    users: [
      {
        id: IDS.admin,
        name: 'Owner Admin',
        phone: '+8801700000001',
        role: 'admin',
        active: true,
        voice_alerts_enabled: true,
        biometric_consent_at: '2026-11-01T00:00:00.000Z',
        biometric_consent_version: 'v1.0',
        face_embedding: null,
        face_enrolled_at: null,
        face_enrolled_by: null,
        face_sample_count: 0,
        photo_url: null,
        pin_hash: null,
        pin_updated_at: null,
      },
      {
        id: IDS.staffA,
        name: 'Ayesha Rahman',
        phone: '+8801700000002',
        role: 'staff',
        active: true,
        voice_alerts_enabled: true,
        biometric_consent_at: null, // Must consent before check-in!
        biometric_consent_version: null,
        face_embedding: encryptedA,
        face_enrolled_at: '2026-11-01T01:00:00.000Z',
        face_enrolled_by: IDS.admin,
        face_sample_count: 5,
        photo_url: `${IDS.staffA}/enrolled-1.jpg`,
        pin_hash: null,
        pin_updated_at: null,
      },
      {
        id: IDS.staffB,
        name: 'Karim Mia',
        phone: '+8801700000003',
        role: 'staff',
        active: true,
        voice_alerts_enabled: true,
        biometric_consent_at: '2026-11-01T01:00:00.000Z',
        biometric_consent_version: 'v1.0',
        face_embedding: encryptedB,
        face_enrolled_at: '2026-11-01T01:00:00.000Z',
        face_enrolled_by: IDS.admin,
        face_sample_count: 5,
        photo_url: `${IDS.staffB}/enrolled-1.jpg`,
        pin_hash: null,
        pin_updated_at: null,
      },
      {
        id: IDS.staffC,
        name: 'Nadia Islam',
        phone: '+8801700000004',
        role: 'staff',
        active: true,
        voice_alerts_enabled: true,
        biometric_consent_at: '2026-11-01T01:00:00.000Z',
        biometric_consent_version: 'v1.0',
        face_embedding: null,
        face_enrolled_at: null,
        face_enrolled_by: null,
        face_sample_count: 0,
        photo_url: null,
        pin_hash: null,
        pin_updated_at: null,
      },
    ],
    shop_settings: [
      {
        id: 1,
        face_match_threshold: 0.82,
        max_face_attempts_per_window: 5,
        face_rate_limit_window_minutes: 10,
        failed_attempts_before_manual_review: 3,
        shift_reminder_minutes: 15,
        handover_timeout_minutes: 15,
        swap_expiry_minutes_before_shift: 0,
        voice_reminder_text: 'Shift starting soon',
        shop_open_time: '07:00',
        shop_close_time: '22:00',
        geofence_enabled: true,
        shop_latitude: 23.7465,
        shop_longitude: 90.376,
        shop_radius_meters: 50,
        shop_location_label: 'EMBER Shop',
      },
    ],
    schedule: [
      {
        id: IDS.schedA,
        shift_date: '2026-12-07', // Monday in Asia/Dhaka
        shift_code: 'A',
        assigned_staff_id: IDS.staffA,
        original_staff_id: IDS.staffA,
        status: 'scheduled',
        is_friday_closed: false,
        actual_start_at: null,
        actual_end_at: null,
        handover_id: null,
      },
      {
        id: IDS.schedB,
        shift_date: '2026-12-07',
        shift_code: 'B',
        assigned_staff_id: IDS.staffB,
        original_staff_id: IDS.staffB,
        status: 'scheduled',
        is_friday_closed: false,
        actual_start_at: null,
        actual_end_at: null,
        handover_id: null,
      },
      {
        id: IDS.schedFutureA,
        shift_date: '2026-12-09', // Wednesday
        shift_code: 'A',
        assigned_staff_id: IDS.staffA,
        original_staff_id: IDS.staffA,
        status: 'scheduled',
        is_friday_closed: false,
        actual_start_at: null,
        actual_end_at: null,
        handover_id: null,
      },
    ],
    attendance: [],
    handovers: [],
    swap_requests: [],
    ledger_entries: [],
    face_scan_attempts: [],
    notifications: [],
    notification_deliveries: [],
    push_subscriptions: [],
    monthly_reports: [],
    audit_log: [],
  };

  const storageBuckets: Record<string, Map<string, Buffer>> = {
    'face-captures': new Map([
      [`${IDS.staffA}/enrolled-1.jpg`, Buffer.from('enrolled-a')],
      [`${IDS.staffB}/enrolled-1.jpg`, Buffer.from('enrolled-b')],
    ]),
  };

  function makeBuilder(tableName: string) {
    let mode: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payloadData: DbRow | DbRow[] | null = null;
    let isCountHead = false;
    const predicates: Array<(row: DbRow) => boolean> = [];
    const orders: Array<{ col: string; ascending: boolean }> = [];
    let limitCount: number | null = null;

    const matches = (row: DbRow) => predicates.every((fn) => fn(row));

    const execute = (): { data: unknown; error: null | { message: string }; count?: number } => {
      const list = tables[tableName] ?? [];

      if (mode === 'insert') {
        const items = Array.isArray(payloadData) ? payloadData : [payloadData ?? {}];
        const inserted = items.map((item) => {
          const record: DbRow = {
            id: (item.id as string | undefined) ?? crypto.randomUUID(),
            created_at: (item.created_at as string | undefined) ?? new Date().toISOString(),
            ...item,
          };
          list.push(record);
          return { ...record };
        });
        return { data: inserted, error: null };
      }

      if (mode === 'update') {
        const updated: DbRow[] = [];
        for (const row of list) {
          if (matches(row)) {
            Object.assign(row, payloadData);
            updated.push({ ...row });
          }
        }
        return { data: updated, error: null };
      }

      if (mode === 'delete') {
        const kept: DbRow[] = [];
        const deleted: DbRow[] = [];
        for (const row of list) {
          if (matches(row)) deleted.push(row);
          else kept.push(row);
        }
        tables[tableName] = kept;
        return { data: deleted, error: null };
      }

      let rows = list.filter(matches).map((r) => ({ ...r }));
      for (const ord of [...orders].reverse()) {
        rows.sort((a, b) => {
          const va = String(a[ord.col] ?? '');
          const vb = String(b[ord.col] ?? '');
          return ord.ascending ? va.localeCompare(vb) : vb.localeCompare(va);
        });
      }
      if (limitCount !== null) {
        rows = rows.slice(0, limitCount);
      }
      if (isCountHead) {
        return { data: null, error: null, count: rows.length };
      }
      return { data: rows, error: null, count: rows.length };
    };

    const builder: Record<string, unknown> = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (opts?.head) isCountHead = true;
        return builder;
      },
      insert(data: DbRow | DbRow[]) {
        mode = 'insert';
        payloadData = data;
        return builder;
      },
      update(patch: DbRow) {
        mode = 'update';
        payloadData = patch;
        return builder;
      },
      delete() {
        mode = 'delete';
        return builder;
      },
      upsert(data: DbRow | DbRow[]) {
        mode = 'insert';
        payloadData = data;
        return builder;
      },
      eq(col: string, val: unknown) {
        predicates.push((row) => row[col] === val);
        return builder;
      },
      neq(col: string, val: unknown) {
        predicates.push((row) => row[col] !== val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        predicates.push((row) => vals.includes(row[col]));
        return builder;
      },
      gte(col: string, val: string | number) {
        predicates.push((row) => String(row[col] ?? '') >= String(val));
        return builder;
      },
      lte(col: string, val: string | number) {
        predicates.push((row) => String(row[col] ?? '') <= String(val));
        return builder;
      },
      contains(col: string, obj: Record<string, unknown>) {
        predicates.push((row) => {
          const val = row[col] as Record<string, unknown> | undefined;
          if (!val || typeof val !== 'object') return false;
          return Object.entries(obj).every(([k, v]) => val[k] === v);
        });
        return builder;
      },
      or(expr: string) {
        const clauses = expr.split(',').map((part) => {
          const [col, op, val] = part.split('.');
          return { col, op, val };
        });
        predicates.push((row) =>
          clauses.some(({ col, op, val }) => (op === 'eq' ? row[col] === val : false)),
        );
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, ascending: opts?.ascending ?? true });
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      async single() {
        const res = execute();
        const arr = (res.data as DbRow[] | null) ?? [];
        if (arr.length === 0) return { data: null, error: { message: 'Row not found' } };
        return { data: arr[0], error: null };
      },
      async maybeSingle() {
        const res = execute();
        const arr = (res.data as DbRow[] | null) ?? [];
        return { data: arr[0] ?? null, error: null };
      },
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(execute()).then(resolve);
      },
    };

    return builder;
  }

  return {
    tables,
    storageBuckets,
    client: {
      from: (table: string) => makeBuilder(table),
      storage: {
        from(bucket: string) {
          if (!storageBuckets[bucket]) storageBuckets[bucket] = new Map();
          const map = storageBuckets[bucket];
          return {
            async upload(path: string, buffer: Buffer) {
              map.set(path, buffer);
              return { data: { path }, error: null };
            },
            async createSignedUrl(path: string, expires: number) {
              return {
                data: {
                  signedUrl: `https://signed.ember.local/${bucket}/${path}?exp=${expires}`,
                },
                error: null,
              };
            },
            async list(prefix: string) {
              const cleanPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`;
              const data = Array.from(map.keys())
                .filter((key) => key.startsWith(cleanPrefix))
                .map((key) => ({ name: key.slice(cleanPrefix.length) }));
              return { data, error: null };
            },
            async remove(paths: string[]) {
              for (const p of paths) map.delete(p);
              return { data: paths, error: null };
            },
          };
        },
      },
    },
  };
}

let activeDb = createStatefulMockSupabase();
let activeActorId = IDS.staffA;

vi.mock('@/lib/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/env')>();
  return {
    ...actual,
    hasSupabaseServiceKey: () => true,
    hasWebPushConfigured: () => false,
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => activeDb.client,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => activeDb.client,
}));

vi.mock('@/server/attendance-service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/attendance-service')>();
  return {
    ...actual,
    getAdminOrSessionClient: async () => activeDb.client,
  };
});

vi.mock('@/server/auth', () => ({
  requireApiAuth: async (requiredRole?: 'admin' | 'staff') => {
    const profile = activeDb.tables.users.find((u) => u.id === activeActorId);
    if (!profile || !profile.active) {
      return { ok: false, status: 401, error: 'Authentication required.' };
    }
    const role = profile.role === 'admin' ? 'admin' : 'staff';
    if (requiredRole === 'admin' && role !== 'admin') {
      return { ok: false, status: 403, error: 'Admin access required.' };
    }
    return {
      ok: true,
      session: {
        userId: String(profile.id),
        role,
        profile,
      },
    };
  },
}));

describe('EMBER End-to-End API Workflows (Check-In, Handover, Swap, Privacy)', () => {
  const validPhoto = `data:image/jpeg;base64,${Buffer.alloc(1500, 0xaa).toString('base64')}`;
  const validEmbedding = Array.from({ length: EMBEDDING_DIMENSION }, (_, i) => (i === 0 ? 1 : 0));
  const validLiveness = {
    blinkDetected: true,
    headTurnDetected: true,
    motionVariance: 2.5,
    sampleFrames: 8,
    durationMs: 1200,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    process.env.FACE_EMBEDDING_ENCRYPTION_KEY = 'e2e-test-encryption-key-material';
    activeDb = createStatefulMockSupabase();
    activeActorId = IDS.staffA;
    resetRateLimitStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs check-in with privacy consent, replay protection, Friday close, and Shift A->B handover approval', async () => {
    // Monday 2026-12-07 12:10:00 BDT (inside Shift B window & overlapping Shift A->B handover!)
    vi.setSystemTime(new Date('2026-12-07T12:10:00+06:00'));

    const { POST: consentPost } = await import('@/app/api/staff/biometric-consent/route');
    const { POST: checkInPost } = await import('@/app/api/attendance/check-in/route');
    const { POST: handoverApprovePost } = await import('@/app/api/handovers/approve/route');

    const freshNonce = crypto.randomUUID();
    const insideShopLocation = {
      latitude: 23.7466,
      longitude: 90.37605,
      accuracyMeters: 12,
      capturedAtMs: Date.now(),
    };
    const scanPayload = {
      embedding: validEmbedding,
      photoDataUrl: validPhoto,
      captureNonce: freshNonce,
      capturedAtMs: Date.now(),
      livenessProof: validLiveness,
      location: insideShopLocation,
    };

    // 1. Staff A without consent is blocked cleanly (403)
    const blockedNoConsent = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify(scanPayload),
      }),
    );
    expect(blockedNoConsent.status).toBe(403);
    expect((await blockedNoConsent.json()).consentRequired).toBe(true);

    // 2. Staff A accepts biometric consent screen
    const consentRes = await consentPost(
      new Request('https://ember.local/api/staff/biometric-consent', {
        method: 'POST',
        body: JSON.stringify({ version: 'v1.0' }),
      }),
    );
    expect(consentRes.status).toBe(200);

    // 2b. Outside shop boundary or missing GPS location is strictly blocked (403)
    const missingGpsRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          embedding: validEmbedding,
          photoDataUrl: validPhoto,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: Date.now(),
          livenessProof: validLiveness,
        }),
      }),
    );
    expect(missingGpsRes.status).toBe(403);
    expect((await missingGpsRes.json()).outsideGeofence).toBe(true);

    const outsideShopRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...scanPayload,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: Date.now(),
          location: {
            latitude: 23.7515, // ~555m away from pinned shop
            longitude: 90.376,
            accuracyMeters: 15,
            capturedAtMs: Date.now(),
          },
        }),
      }),
    );
    expect(outsideShopRes.status).toBe(403);
    const outsideBody = await outsideShopRes.json();
    expect(outsideBody.outsideGeofence).toBe(true);
    expect(outsideBody.canRequestManualReview).toBe(false);
    expect(activeDb.tables.face_scan_attempts.some((a) => a.result === 'outside_geofence')).toBe(
      true,
    );

    // 3. Stale timestamp replay spoof rejected (422)
    const staleRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...scanPayload,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: Date.now() - 5 * 60_000,
          location: { ...insideShopLocation, capturedAtMs: Date.now() },
        }),
      }),
    );
    expect(staleRes.status).toBe(422);

    // 4. Staff A Shift A checks in live cleanly from inside shop -> verified & checked_in
    const checkInARes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...scanPayload,
          capturedAtMs: Date.now(),
          location: { ...insideShopLocation, capturedAtMs: Date.now() },
        }),
      }),
    );
    expect(checkInARes.status).toBe(200);
    const bodyA = await checkInARes.json();
    expect(bodyA.matched).toBe(true);
    expect(bodyA.shiftCode).toBe('A');
    expect(bodyA.distanceMeters).toBeLessThan(25);
    expect(bodyA.photoSignedUrl).toContain('https://signed.ember.local/face-captures/');

    // 5. Replaying exact same captureNonce is rejected (409)
    const replayRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...scanPayload,
          capturedAtMs: Date.now(),
          location: { ...insideShopLocation, capturedAtMs: Date.now() },
        }),
      }),
    );
    expect(replayRes.status).toBe(409);

    // 6. Staff B checks in for Shift B -> enters waiting_for_handover and creates pending handover
    activeActorId = IDS.staffB;
    const checkInBRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...scanPayload,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: Date.now(),
          location: { ...insideShopLocation, capturedAtMs: Date.now() },
        }),
      }),
    );
    expect(checkInBRes.status).toBe(200);
    const bodyB = await checkInBRes.json();
    expect(bodyB.waitingForHandover).toBe(true);
    expect(activeDb.tables.handovers).toHaveLength(1);
    const handoverId = String(activeDb.tables.handovers[0]?.id);

    // 7. Staff B (incoming) cannot approve their own handover (403)
    const selfApprove = await handoverApprovePost(
      new Request('https://ember.local/api/handovers/approve', {
        method: 'POST',
        body: JSON.stringify({ handoverId }),
      }),
    );
    expect(selfApprove.status).toBe(403);

    // 8. Outgoing Staff A approves handover 18m after boundary (12:18 BDT) -> overlap ledger recorded
    vi.setSystemTime(new Date('2026-12-07T12:18:00+06:00'));
    activeActorId = IDS.staffA;
    const approveRes = await handoverApprovePost(
      new Request('https://ember.local/api/handovers/approve', {
        method: 'POST',
        body: JSON.stringify({ handoverId }),
      }),
    );
    expect(approveRes.status).toBe(200);
    const approvePayload = await approveRes.json();
    expect(approvePayload.ok).toBe(true);
    expect(approvePayload.ledgerEntry?.minutes).toBe(18);
    expect(activeDb.tables.schedule.find((s) => s.id === IDS.schedA)?.status).toBe('handed_over');
    expect(activeDb.tables.schedule.find((s) => s.id === IDS.schedB)?.status).toBe('on_duty');

    // 9. Friday is strictly blocked in Asia/Dhaka
    vi.setSystemTime(new Date('2026-12-11T10:00:00+06:00')); // Friday
    const fridayRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...scanPayload,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: Date.now(),
          location: { ...insideShopLocation, capturedAtMs: Date.now() },
        }),
      }),
    );
    expect(fridayRes.status).toBe(400);
  }, 15_000);

  it('completes shift swap workflow end-to-end and enforces role + biometric deletion rules', async () => {
    vi.setSystemTime(new Date('2026-12-07T09:00:00+06:00'));

    const { POST: swapRequestPost } = await import('@/app/api/swaps/request/route');
    const { POST: swapRespondPost } = await import('@/app/api/swaps/respond/route');
    const { POST: adminDeleteBioPost } = await import('@/app/api/admin/biometrics/delete/route');

    // 1. Staff A requests cover specifically targeting Staff B for future Shift A (2026-12-09)
    activeActorId = IDS.staffA;
    const reqRes = await swapRequestPost(
      new Request('https://ember.local/api/swaps/request', {
        method: 'POST',
        body: JSON.stringify({
          scheduleId: IDS.schedFutureA,
          targetStaffIds: [IDS.staffB],
          reason: 'Family medical appointment',
        }),
      }),
    );
    expect(reqRes.status).toBe(200);
    const createdSwap = (await reqRes.json()).swap;
    expect(createdSwap.status).toBe('pending');

    // 2. Non-invited Staff C is forbidden from accepting targeted cover
    activeActorId = IDS.staffC;
    const unauthorizedAccept = await swapRespondPost(
      new Request('https://ember.local/api/swaps/respond', {
        method: 'POST',
        body: JSON.stringify({ swapId: createdSwap.id, decision: 'accept' }),
      }),
    );
    expect(unauthorizedAccept.status).toBe(400);

    // 3. Invited Staff B accepts cover -> schedule assignee updates & +5h/-5h ledger entries saved
    activeActorId = IDS.staffB;
    const acceptRes = await swapRespondPost(
      new Request('https://ember.local/api/swaps/respond', {
        method: 'POST',
        body: JSON.stringify({ swapId: createdSwap.id, decision: 'accept' }),
      }),
    );
    expect(acceptRes.status).toBe(200);
    expect(activeDb.tables.schedule.find((s) => s.id === IDS.schedFutureA)?.assigned_staff_id).toBe(
      IDS.staffB,
    );
    const swapLedger = activeDb.tables.ledger_entries.filter(
      (l) => l.swap_request_id === createdSwap.id,
    );
    expect(swapLedger).toHaveLength(1);
    expect(swapLedger[0]?.from_staff_id).toBe(IDS.staffA);
    expect(swapLedger[0]?.to_staff_id).toBe(IDS.staffB);
    expect(swapLedger[0]?.minutes).toBe(300);

    // 4. Non-admin Staff B cannot call admin biometric delete endpoint (403)
    const forbiddenDelete = await adminDeleteBioPost(
      new Request('https://ember.local/api/admin/biometrics/delete', {
        method: 'POST',
        body: JSON.stringify({ staffId: IDS.staffA, deletePhotos: true }),
      }),
    );
    expect(forbiddenDelete.status).toBe(403);

    // 5. Admin purges Staff A's biometric template, storage photos, consent & telemetry cleanly
    activeActorId = IDS.admin;
    const adminPurgeRes = await adminDeleteBioPost(
      new Request('https://ember.local/api/admin/biometrics/delete', {
        method: 'POST',
        body: JSON.stringify({ staffId: IDS.staffA, deletePhotos: true }),
      }),
    );
    expect(adminPurgeRes.status).toBe(200);
    const purgeBody = await adminPurgeRes.json();
    expect(purgeBody.purgedPhotoCount).toBe(1);

    const updatedStaffA = activeDb.tables.users.find((u) => u.id === IDS.staffA);
    expect(updatedStaffA?.face_embedding).toBeNull();
    expect(updatedStaffA?.face_enrolled_at).toBeNull();
    expect(updatedStaffA?.biometric_consent_at).toBeNull();
    expect(updatedStaffA?.photo_url).toBeNull();
    expect(activeDb.storageBuckets['face-captures'].has(`${IDS.staffA}/enrolled-1.jpg`)).toBe(
      false,
    );
    expect(
      activeDb.tables.audit_log.some(
        (a) => a.action === 'biometric_data_deleted' && a.entity_id === IDS.staffA,
      ),
    ).toBe(true);
  }, 15_000);

  it('syncs offline check-ins with exact captured duty time, monotonic clock proof, and zero overlap error', async () => {
    // 1. Online at 06:50 BDT -> Staff A receives signed offline anchor token
    vi.setSystemTime(new Date('2026-12-07T06:50:00+06:00'));
    activeActorId = IDS.staffA;
    const { POST: consentPost } = await import('@/app/api/staff/biometric-consent/route');
    const { GET: bootstrapGet } = await import('@/app/api/staff/offline-bootstrap/route');
    const { POST: checkInPost } = await import('@/app/api/attendance/check-in/route');

    await consentPost(
      new Request('https://ember.local/api/staff/biometric-consent', {
        method: 'POST',
        body: JSON.stringify({ version: 'v1.0' }),
      }),
    );

    const bootRes = await bootstrapGet();
    expect(bootRes.status).toBe(200);
    const bootJson = await bootRes.json();
    expect(typeof bootJson.anchorToken).toBe('string');

    // 2. At 12:05 BDT, Staff B (Shift B) checks in live while Staff A still has 0 MB offline
    vi.setSystemTime(new Date('2026-12-07T12:05:00+06:00'));
    activeActorId = IDS.staffB;
    const checkInB = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          embedding: validEmbedding,
          photoDataUrl: validPhoto,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: Date.now(),
          livenessProof: validLiveness,
          location: {
            latitude: 23.74655,
            longitude: 90.37602,
            accuracyMeters: 10,
            capturedAtMs: Date.now(),
          },
        }),
      }),
    );
    expect(checkInB.status).toBe(200);

    // 3. At 13:05 BDT (6 hours after Shift A captured offline at 07:05 BDT!), Staff A reconnects & auto-syncs!
    // Monotonic elapsed gap = 6 hours exactly. Even though phone syncs at 13:05 BDT, duty starts at 07:05 & ends cleanly when Shift B started (12:05)!
    const syncNow = new Date('2026-12-07T13:05:00+06:00');
    vi.setSystemTime(syncNow);
    activeActorId = IDS.staffA;

    const trueCaptureMs = new Date('2026-12-07T07:05:00+06:00').getTime();
    const captureElapsedMs = 1_000_000;
    const syncElapsedMs = captureElapsedMs + 6 * 60 * 60_000;
    const queueId = crypto.randomUUID();

    const syncRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          embedding: validEmbedding,
          photoDataUrl: validPhoto,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: trueCaptureMs,
          livenessProof: validLiveness,
          location: {
            latitude: 23.74652,
            longitude: 90.37601,
            accuracyMeters: 12,
            capturedAtMs: trueCaptureMs,
          },
          offlineCapture: {
            queueId,
            capturedAtMs: trueCaptureMs,
            captureElapsedMs,
            syncElapsedMs,
            anchorToken: bootJson.anchorToken,
          },
        }),
      }),
    );

    expect(syncRes.status).toBe(200);
    const syncBody = await syncRes.json();
    expect(syncBody.matched).toBe(true);
    expect(syncBody.isOfflineSync).toBe(true);
    expect(syncBody.offlineTimeVerified).toBe(true);
    expect(syncBody.lateMinutes).toBe(5); // 07:05 vs 07:00 Shift A start (NOT 13:05 = +365m!)

    const schedA = activeDb.tables.schedule.find((s) => s.id === IDS.schedA);
    const schedB = activeDb.tables.schedule.find((s) => s.id === IDS.schedB);
    expect(schedA?.status).toBe('handed_over');
    expect(schedA?.actual_start_at).toBe(new Date('2026-12-07T07:05:00+06:00').toISOString());
    // Capped accurately at Shift B's start so zero double-counted hours!
    expect(schedA?.actual_end_at).toBe(schedB?.actual_start_at);

    // 4. Duplicate retry of same queueId returns idempotent match without inserting duplicate attendance
    const dupRes = await checkInPost(
      new Request('https://ember.local/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          embedding: validEmbedding,
          photoDataUrl: validPhoto,
          captureNonce: crypto.randomUUID(),
          capturedAtMs: trueCaptureMs,
          livenessProof: validLiveness,
          offlineCapture: {
            queueId,
            capturedAtMs: trueCaptureMs,
            captureElapsedMs,
            syncElapsedMs,
          },
        }),
      }),
    );
    expect(dupRes.status).toBe(200);
    expect((await dupRes.json()).alreadySynced).toBe(true);
    expect(activeDb.tables.attendance.filter((a) => a.staff_id === IDS.staffA)).toHaveLength(1);
  }, 15_000);
});
