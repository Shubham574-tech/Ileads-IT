import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, X } from 'lucide-react';
import type { DailyTask, Site, TeamMember } from '../types.ts';
import { formatEtaDisplay, getEtaRisk } from './StatusText.tsx';

interface ReassignTaskModalProps {
  task: DailyTask;
  sites: Site[];
  team: TeamMember[];
  onClose: () => void;
  onReassign: (
    taskId: string,
    payload: { newAssigneeId: string; reason: string; etaAt?: string }
  ) => Promise<void>;
}

export function ReassignTaskModal({
  task,
  sites,
  team,
  onClose,
  onReassign,
}: ReassignTaskModalProps) {
  const currentAssignee = team.find((m) => m.id === task.assigneeId);
  const site = sites.find((s) => s.id === task.siteId);
  const etaRisk = getEtaRisk(task.etaAt, task.status);

  const availableMembers = useMemo(
    () =>
      team.filter(
        (m) => m.active && m.availabilityStatus === 'Available' && m.id !== task.assigneeId
      ),
    [team, task.assigneeId]
  );

  const onLeaveMembers = useMemo(
    () => team.filter((m) => m.active && m.availabilityStatus === 'On Leave'),
    [team]
  );

  // Prefer backup member if available, otherwise same-site available member, otherwise first available
  const defaultNextId = useMemo(() => {
    if (
      currentAssignee?.backupMemberId &&
      availableMembers.some((m) => m.id === currentAssignee.backupMemberId)
    ) {
      return currentAssignee.backupMemberId;
    }
    const sameSite = availableMembers.find((m) => m.siteId === task.siteId);
    return sameSite?.id || availableMembers[0]?.id || '';
  }, [availableMembers, currentAssignee, task.siteId]);

  const defaultReason = useMemo(() => {
    if (currentAssignee?.availabilityStatus === 'On Leave') {
      return `${currentAssignee.name} is on leave — handover to avoid escalation`;
    }
    if (etaRisk === 'overdue' || etaRisk === 'soon') {
      return `Approaching / breached ETA (${formatEtaDisplay(task.etaAt)}) — reallocated by lead`;
    }
    return 'Shift workload / SLA handover reassignment';
  }, [currentAssignee, etaRisk, task.etaAt]);

  const [newAssigneeId, setNewAssigneeId] = useState(defaultNextId);
  const [etaAt, setEtaAt] = useState(task.etaAt || '');
  const [reason, setReason] = useState(defaultReason);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssigneeId) {
      setError('No available engineer or lead selected.');
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a brief handover reason for the audit trail.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onReassign(task.id, {
        newAssigneeId,
        reason: reason.trim(),
        etaAt: etaAt.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reassign task.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                Reassign Task · {task.ticketRef}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {site?.code || task.siteId}
                {task.building ? ` · ${task.building}` : ''}
                {task.processName ? ` · ${task.processName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            aria-label="Close reassignment modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          <div className="text-xs text-slate-600 dark:text-slate-300 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-1">
            <div className="font-medium text-sm text-slate-900 dark:text-slate-100">
              {task.title}
            </div>
            <div>
              Current Owner:{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {currentAssignee ? `${currentAssignee.name} (${currentAssignee.role})` : 'Unassigned'}
              </span>
              {currentAssignee?.availabilityStatus === 'On Leave' && (
                <span className="text-red-700 dark:text-red-400 font-medium">
                  {' '}
                  · On Leave ({currentAssignee.leaveFrom || 'today'} to{' '}
                  {currentAssignee.leaveTo || 'TBD'})
                </span>
              )}
            </div>
            {currentAssignee?.backupMemberId && (
              <div>
                Designated Backup:{' '}
                <span className="font-medium text-blue-700 dark:text-blue-400">
                  {team.find((m) => m.id === currentAssignee.backupMemberId)?.name || 'Backup'}
                </span>
              </div>
            )}
          </div>

          {availableMembers.length === 0 ? (
            <div className="p-3 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                No other active engineers or leads are currently marked Available. Update someone&apos;s
                leave status in Team Roster first.
              </span>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Assign to Available Team Member *
              </label>
              <select
                value={newAssigneeId}
                onChange={(e) => setNewAssigneeId(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {availableMembers.map((m) => {
                  const mSite = sites.find((s) => s.id === m.siteId);
                  const isBackup = m.id === currentAssignee?.backupMemberId;
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.role} ({mSite?.code || m.siteId}, {m.shift})
                      {isBackup ? ' [Designated Backup]' : ''}
                    </option>
                  );
                })}
                {onLeaveMembers.map((m) => (
                  <option key={m.id} value={m.id} disabled>
                    {m.name} — {m.role} (On Leave — Unavailable)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target ETA (Optional update)
            </label>
            <input
              type="datetime-local"
              value={etaAt}
              onChange={(e) => setEtaAt(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Reassignment & Accountability Note *
            </label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason logged permanently to task history and audit trail..."
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || availableMembers.length === 0}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Reassigning...' : 'Confirm Reassignment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
