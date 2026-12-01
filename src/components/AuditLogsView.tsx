import { useMemo, useState } from 'react';
import { Download, History, Search, ShieldCheck } from 'lucide-react';
import { downloadAuthenticatedFile } from '../api.ts';
import type { AuditEntityType, AuditLogEntry, Site } from '../types.ts';

interface AuditLogsViewProps {
  auditLogs: AuditLogEntry[];
  sites: Site[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
  canExportReports?: boolean;
}

const ENTITY_TYPES: ('ALL' | AuditEntityType)[] = [
  'ALL',
  'Task',
  'TeamRoster',
  'Site',
  'Process',
  'Project',
  'UserAccess',
  'Email',
];

function formatAuditTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${sec}`;
}

export function AuditLogsView({
  auditLogs,
  sites,
  selectedSiteId,
  onSelectSiteId,
  canExportReports = true,
}: AuditLogsViewProps) {
  const [entityFilter, setEntityFilter] = useState<'ALL' | AuditEntityType>('ALL');
  const [search, setSearch] = useState('');

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (selectedSiteId !== 'ALL' && entry.siteId && entry.siteId !== selectedSiteId) {
        return false;
      }
      if (selectedSiteId !== 'ALL' && !entry.siteId) {
        return false;
      }
      if (entityFilter !== 'ALL' && entry.entityType !== entityFilter) {
        return false;
      }
      if (q) {
        const siteCode = entry.siteId ? siteMap.get(entry.siteId)?.code || '' : '';
        const hay =
          `${entry.actorName} ${entry.actorRole} ${entry.action} ${entry.entityType} ${entry.entityRef} ${entry.summary} ${siteCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, selectedSiteId, entityFilter, search, siteMap]);

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Immutable Accountability & Change Ledger
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every task update, status change, leave marking, reassignment, and site/process edit
                is server-stamped with the authenticated user&apos;s identity and time.
              </p>
            </div>
          </div>

          {canExportReports && (
            <button
              type="button"
              onClick={() =>
                downloadAuthenticatedFile('/api/export/audit.csv', 'bpo-it-audit-trail.csv')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Audit CSV</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, ticket ref, leave, or action..."
              className="pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 w-64 sm:w-72 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={selectedSiteId}
            onChange={(e) => onSelectSiteId(e.target.value)}
            aria-label="Filter audit logs by site"
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Sites & Global</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.city}
              </option>
            ))}
          </select>

          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value as 'ALL' | AuditEntityType)}
            aria-label="Filter audit logs by area"
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'ALL' ? 'All Areas' : t}
              </option>
            ))}
          </select>

          <div className="ml-auto font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredLogs.length} audit entries
          </div>
        </div>
      </div>

      {/* Audit Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center">
            <History className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
              No audit events match the active filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Actor (Verified)</th>
                  <th className="py-2.5 px-4">Area · Action</th>
                  <th className="py-2.5 px-4">Ref / Site</th>
                  <th className="py-2.5 px-4">Recorded Change Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filteredLogs.map((entry) => {
                  const site = entry.siteId ? siteMap.get(entry.siteId) : null;
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatAuditTimestamp(entry.timestamp)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {entry.actorName}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">{entry.actorRole}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {entry.entityType}
                        </div>
                        <div className="font-mono text-slate-500 dark:text-slate-400">
                          {entry.action}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {entry.entityRef}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {site ? `${site.code} · ${site.city}` : 'Global'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-xl">
                        {entry.summary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
