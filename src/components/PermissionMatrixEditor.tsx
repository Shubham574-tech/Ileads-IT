import { Shield } from 'lucide-react';
import {
  getDefaultPermissionsForRole,
  getPresetPermissions,
  PERMISSION_LEVEL_OPTIONS,
  PERMISSION_LEVEL_RANK,
  PERMISSION_MODULES,
} from '../permissions.ts';
import type { PermissionLevel, PermissionModule, TeamRole, UserPermissions } from '../types.ts';

interface PermissionMatrixEditorProps {
  role: TeamRole;
  value: UserPermissions;
  onChange: (next: UserPermissions) => void;
  actorPermissions?: UserPermissions;
  actorIsSeniorManager?: boolean;
  disabled?: boolean;
  compact?: boolean;
}

const LEVEL_COLORS: Record<PermissionLevel, string> = {
  none: 'bg-slate-700 text-white border-slate-700 dark:bg-slate-600 dark:border-slate-600',
  read: 'bg-sky-700 text-white border-sky-700 dark:bg-sky-600 dark:border-sky-600',
  write: 'bg-blue-600 text-white border-blue-600 dark:bg-blue-600 dark:border-blue-600',
  manage: 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-600',
};

export function summarizePermissions(perms: UserPermissions): {
  manage: number;
  write: number;
  read: number;
  none: number;
  highlights: string;
} {
  let manage = 0;
  let write = 0;
  let read = 0;
  let none = 0;
  for (const mod of PERMISSION_MODULES) {
    const lvl = perms[mod.key];
    if (lvl === 'manage') manage += 1;
    else if (lvl === 'write') write += 1;
    else if (lvl === 'read') read += 1;
    else none += 1;
  }
  const parts: string[] = [];
  if (manage > 0) parts.push(`${manage} Manage`);
  if (write > 0) parts.push(`${write} Write`);
  if (read > 0) parts.push(`${read} Read`);
  if (none > 0) parts.push(`${none} Off`);
  return { manage, write, read, none, highlights: parts.join(' · ') };
}

export function PermissionMatrixEditor({
  role,
  value,
  onChange,
  actorPermissions,
  actorIsSeniorManager = true,
  disabled = false,
  compact = false,
}: PermissionMatrixEditorProps) {
  const isLockedRole = role === 'Senior Manager IT';

  const clampToActor = (candidate: UserPermissions): UserPermissions => {
    if (actorIsSeniorManager || !actorPermissions) return candidate;
    const out: UserPermissions = { ...candidate };
    for (const mod of PERMISSION_MODULES) {
      if (PERMISSION_LEVEL_RANK[out[mod.key]] > PERMISSION_LEVEL_RANK[actorPermissions[mod.key]]) {
        out[mod.key] = actorPermissions[mod.key];
      }
    }
    return out;
  };

  const handleSetLevel = (mod: PermissionModule, lvl: PermissionLevel) => {
    if (disabled || isLockedRole) return;
    if (
      !actorIsSeniorManager &&
      actorPermissions &&
      PERMISSION_LEVEL_RANK[lvl] > PERMISSION_LEVEL_RANK[actorPermissions[mod]]
    ) {
      return;
    }
    onChange({ ...value, [mod]: lvl });
  };

  const applyPreset = (preset: 'role' | 'read_only' | 'ops_write' | 'site_manager' | 'full_admin') => {
    if (disabled || isLockedRole) return;
    const next =
      preset === 'role' ? getDefaultPermissionsForRole(role) : getPresetPermissions(preset);
    onChange(clampToActor(next));
  };

  return (
    <div className="space-y-2.5 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/70 dark:bg-slate-950/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
          <Shield className="w-3.5 h-3.5 text-blue-600" />
          <span>Action Permissions (None / Read / Write / Manage)</span>
        </div>

        {!isLockedRole && !disabled && (
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'role', label: 'Role Default' },
                { id: 'read_only', label: 'View Only' },
                { id: 'ops_write', label: 'Ops Write' },
                { id: 'site_manager', label: 'Site Lead' },
                ...(actorIsSeniorManager ? [{ id: 'full_admin', label: 'Full Manage' } as const] : []),
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-2 py-0.5 text-[11px] font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLockedRole ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Senior Manager IT accounts automatically hold full Add / Edit / Remove permissions across
          every module and site.
        </p>
      ) : (
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900">
          {PERMISSION_MODULES.map((mod) => {
            const currentLevel = value[mod.key] || 'none';
            const desc =
              currentLevel === 'manage'
                ? mod.manageDesc
                : currentLevel === 'write'
                ? mod.writeDesc
                : currentLevel === 'read'
                ? mod.readDesc
                : 'Hidden — no access';

            return (
              <div
                key={mod.key}
                className={`px-3 ${
                  compact ? 'py-1.5' : 'py-2'
                } flex flex-wrap items-center justify-between gap-2`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {mod.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</div>
                </div>

                <div className="inline-flex items-center gap-1 shrink-0" role="group" aria-label={`${mod.label} permission`}>
                  {PERMISSION_LEVEL_OPTIONS.map((opt) => {
                    const isSelected = currentLevel === opt.value;
                    const exceedsActor =
                      !actorIsSeniorManager &&
                      actorPermissions &&
                      PERMISSION_LEVEL_RANK[opt.value] >
                        PERMISSION_LEVEL_RANK[actorPermissions[mod.key]];
                    const btnDisabled = disabled || Boolean(exceedsActor);

                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={btnDisabled}
                        onClick={() => handleSetLevel(mod.key, opt.value)}
                        title={opt.label}
                        className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                          isSelected
                            ? LEVEL_COLORS[opt.value]
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                        } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
