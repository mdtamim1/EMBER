'use client';

import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LivenessProofPayload } from '@/features/attendance/liveness';
import type { DeviceCheckInLocation, ShopGeofenceConfig } from '@/lib/geofence';

export interface OfflineBootstrapContext {
  staffId: string;
  staffName: string;
  active: boolean;
  serverNowMs: number;
  todayDhaka: string;
  shopOpen: boolean;
  anchorToken: string;
  shopGeofence: ShopGeofenceConfig;
  todayShift: {
    id: string;
    shiftCode: string;
    shiftDate: string;
    status: string;
    isFridayClosed: boolean;
  } | null;
}

export interface QueuedOfflineCheckIn {
  queueId: string;
  staffId: string;
  captureNonce: string;
  capturedAtMs: number;
  photoDataUrl: string;
  embedding?: number[] | null;
  livenessProof?: LivenessProofPayload | null;
  location?: DeviceCheckInLocation | null;
  mode?: 'live_fallback' | 'capacitor_offline';
  captureElapsedMs?: number;
  captureWallClockMs?: number;
  gpsFixTimeMs?: number;
  anchorToken?: string;
  anchorServerMs?: number;
  anchorElapsedMs?: number;
}

interface EmberOfflinePluginInterface {
  saveOfflineContext(options: {
    contextJson: string;
    serverNowMs: number;
  }): Promise<{ ok: boolean; anchorElapsedMs?: number }>;
  getOfflineContext(): Promise<{
    exists: boolean;
    contextJson?: string;
    anchorServerMs?: number;
    anchorElapsedMs?: number;
    currentElapsedMs?: number;
  }>;
  clearOfflineContext(): Promise<{ ok: boolean }>;
  enqueueCheckIn(options: { payloadJson: string }): Promise<{
    ok: boolean;
    queueId: string;
    queueCount: number;
    captureElapsedMs?: number;
    gpsFixTimeMs?: number;
  }>;
  getPendingQueue(): Promise<{ itemsJson: string; syncElapsedMs?: number }>;
  removeQueueItem(options: { queueId: string }): Promise<{ ok: boolean; remaining: number }>;
}

const EmberOffline = registerPlugin<EmberOfflinePluginInterface>('EmberOffline');

const LOCAL_CTX_KEY = 'ember_offline_context_v1';
const LOCAL_QUEUE_KEY = 'ember_offline_queue_v1';

function hasNativeOfflineBridge(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('EmberOffline');
}

export async function refreshOfflineBootstrapContext(): Promise<OfflineBootstrapContext | null> {
  if (typeof window === 'undefined' || !navigator.onLine) return null;

  try {
    const res = await fetch('/api/staff/offline-bootstrap', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as OfflineBootstrapContext;
    if (!data?.staffId) return null;

    const json = JSON.stringify(data);
    try {
      window.localStorage.setItem(LOCAL_CTX_KEY, json);
    } catch {
      // Ignore storage quota errors in restricted web contexts
    }

    if (hasNativeOfflineBridge()) {
      await EmberOffline.saveOfflineContext({
        contextJson: json,
        serverNowMs: data.serverNowMs,
      });
    }
    return data;
  } catch {
    return null;
  }
}

export function getLocalOfflineContext(): OfflineBootstrapContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_CTX_KEY);
    return raw ? (JSON.parse(raw) as OfflineBootstrapContext) : null;
  } catch {
    return null;
  }
}

export async function clearOfflineBootstrapContext(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_CTX_KEY);
  } catch {
    // Ignore
  }
  if (hasNativeOfflineBridge()) {
    try {
      await EmberOffline.clearOfflineContext();
    } catch {
      // Ignore
    }
  }
}

export async function enqueueOfflineCheckIn(
  item: Omit<QueuedOfflineCheckIn, 'anchorToken'>,
): Promise<{ queueCount: number }> {
  if (typeof window === 'undefined') {
    return { queueCount: 0 };
  }

  const localCtx = getLocalOfflineContext();
  const fullItem: QueuedOfflineCheckIn = {
    ...item,
    ...(localCtx?.anchorToken ? { anchorToken: localCtx.anchorToken } : {}),
  };

  if (hasNativeOfflineBridge()) {
    const res = await EmberOffline.enqueueCheckIn({
      payloadJson: JSON.stringify(fullItem),
    });
    return { queueCount: res.queueCount };
  }

  const existing = readLocalQueue();
  const next = existing.filter((x) => x.queueId !== fullItem.queueId);
  next.push(fullItem);
  writeLocalQueue(next.slice(-25));
  return { queueCount: next.length };
}

export async function getPendingOfflineQueue(staffId?: string): Promise<{
  items: QueuedOfflineCheckIn[];
  syncElapsedMs?: number;
}> {
  if (typeof window === 'undefined') {
    return { items: [] };
  }

  let items: QueuedOfflineCheckIn[] = [];
  let syncElapsedMs: number | undefined;

  if (hasNativeOfflineBridge()) {
    try {
      const nativeRes = await EmberOffline.getPendingQueue();
      syncElapsedMs = nativeRes.syncElapsedMs;
      const parsed = JSON.parse(nativeRes.itemsJson || '[]') as QueuedOfflineCheckIn[];
      if (Array.isArray(parsed)) {
        items = parsed;
      }
    } catch {
      items = [];
    }
  }

  const localItems = readLocalQueue();
  const merged = new Map<string, QueuedOfflineCheckIn>();
  for (const item of [...items, ...localItems]) {
    if (item && item.queueId) {
      merged.set(item.queueId, item);
    }
  }

  const list = Array.from(merged.values()).filter((item) => !staffId || item.staffId === staffId);
  list.sort((a, b) => a.capturedAtMs - b.capturedAtMs);
  return { items: list, syncElapsedMs };
}

export async function removeQueuedOfflineItem(queueId: string): Promise<number> {
  if (typeof window === 'undefined') return 0;

  const nextLocal = readLocalQueue().filter((x) => x.queueId !== queueId);
  writeLocalQueue(nextLocal);

  if (hasNativeOfflineBridge()) {
    try {
      const res = await EmberOffline.removeQueueItem({ queueId });
      return res.remaining;
    } catch {
      return nextLocal.length;
    }
  }
  return nextLocal.length;
}

function readLocalQueue(): QueuedOfflineCheckIn[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOfflineCheckIn[]) : [];
  } catch {
    return [];
  }
}

function writeLocalQueue(items: QueuedOfflineCheckIn[]): void {
  try {
    window.localStorage.setItem(LOCAL_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota failure
  }
}
