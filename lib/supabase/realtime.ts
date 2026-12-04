'use client';

import { useEffect } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { createClient } from './client';
import type { Database } from '@/types/database';

export type EmberRealtimeTable =
  | 'attendance'
  | 'schedule'
  | 'notifications'
  | 'team_activity_feed'
  | 'handovers'
  | 'swap_requests'
  | 'ledger_entries'
  | 'face_scan_attempts'
  | 'daily_money_settlements'
  | 'money_staff_payouts'
  | 'shop_employees';

type TableRow<T extends EmberRealtimeTable> = Database['public']['Tables'][T]['Row'];

interface UseEmberRealtimeOptions {
  channelName: string;
  tables: EmberRealtimeTable[];
  onChange: (
    table: EmberRealtimeTable,
    payload: RealtimePostgresChangesPayload<Record<string, unknown>>,
  ) => void;
  enabled?: boolean;
}

/**
 * Subscribes to RLS-filtered Supabase Postgres Changes across EMBER operational tables.
 */
export function useEmberRealtime({
  channelName,
  tables,
  onChange,
  enabled = true,
}: UseEmberRealtimeOptions) {
  useEffect(() => {
    if (!enabled || tables.length === 0) return;

    const supabase = createClient();
    const channel = supabase.channel(channelName);

    tables.forEach((table) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        onChange(table, payload as RealtimePostgresChangesPayload<Record<string, unknown>>);
      });
    });

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, enabled, tables.join(',')]);
}

export type RealtimeAttendanceRow = TableRow<'attendance'>;
export type RealtimeScheduleRow = TableRow<'schedule'>;
export type RealtimeNotificationRow = TableRow<'notifications'>;
