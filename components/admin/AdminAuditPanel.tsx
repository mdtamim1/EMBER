'use client';

import { useMemo, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { History, Search } from 'lucide-react';
import { Badge, EmptyState, GlassCard } from '@/components/ui';
import { SHOP_TIMEZONE } from '@/lib/constants';
import type { Database } from '@/types/database';

type AuditRow = Database['public']['Tables']['audit_log']['Row'];

interface AdminAuditPanelProps {
  auditLogs: AuditRow[];
  userNamesById: Map<string, string>;
}

export function AdminAuditPanel({ auditLogs, userNamesById }: AdminAuditPanelProps) {
  const [searchText, setSearchText] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const uniqueActions = useMemo(
    () => Array.from(new Set(auditLogs.map((a) => a.action))).sort(),
    [auditLogs],
  );

  const filtered = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return auditLogs.filter((row) => {
      if (actionFilter !== 'all' && row.action !== actionFilter) return false;
      if (!query) return true;
      const actorName = row.actor_id ? (userNamesById.get(row.actor_id) ?? '') : 'System';
      const payloadStr = JSON.stringify(row.details ?? {}).toLowerCase();
      return (
        row.action.toLowerCase().includes(query) ||
        row.entity_type.toLowerCase().includes(query) ||
        actorName.toLowerCase().includes(query) ||
        payloadStr.includes(query)
      );
    });
  }, [auditLogs, actionFilter, searchText, userNamesById]);

  return (
    <GlassCard variant="default" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#FFB347]" />
          <div>
            <h2 className="font-display text-base font-bold text-[#FFF7F2]">
              Admin &amp; Security Audit Log ({filtered.length})
            </h2>
            <p className="text-xs text-[#9B8A82]">
              Immutable record of schedule edits, overrides, swaps, staff changes, settlements &amp;
              settings
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#9B8A82]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter actor, action, details..."
              className="h-9 rounded-xl border border-white/15 bg-[#0A0706]/80 pr-3 pl-8 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64]"
            />
          </div>

          <select
            aria-label="Filter audit action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2]"
          >
            <option value="all">All Actions</option>
            {uniqueActions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No matching audit events"
          description="Admin schedule edits, overrides, staff updates, and balance settlements appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((row) => {
            const actorName = row.actor_id
              ? (userNamesById.get(row.actor_id) ?? 'Admin')
              : 'System';
            return (
              <div
                key={row.id}
                className="rounded-xl border border-white/[0.07] bg-[#0A0706]/60 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="gold">{row.action}</Badge>
                    <span className="font-semibold text-[#FFF7F2]">{actorName}</span>
                    <span className="text-[#9B8A82]">
                      → {row.entity_type}
                      {row.entity_id ? ` (${row.entity_id.slice(0, 12)})` : ''}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#FFB347]">
                    {formatInTimeZone(
                      new Date(row.created_at),
                      SHOP_TIMEZONE,
                      'yyyy-MM-dd HH:mm:ss',
                    )}{' '}
                    BDT
                  </span>
                </div>
                <pre className="mt-2 overflow-x-auto rounded-lg border border-white/[0.05] bg-black/40 p-2 font-mono text-[10px] text-[#D7C7BF]">
                  {JSON.stringify(row.details)}
                </pre>
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}
