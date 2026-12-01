import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api.ts';
import { hasPermission } from '../permissions.ts';
import type {
  EmailLogEntry,
  EmailSettingsPublic,
  SmtpProviderPreset,
  UserAccount,
} from '../types.ts';

interface EmailSetupViewProps {
  settings: EmailSettingsPublic;
  logs: EmailLogEntry[];
  users: UserAccount[];
  currentUser: UserAccount;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

export function EmailSetupView({
  settings,
  logs,
  users,
  currentUser,
  onRefresh,
  onNotify,
}: EmailSetupViewProps) {
  const canWriteEmail = hasPermission(currentUser, 'email', 'write');
  const canManageEmail = hasPermission(currentUser, 'email', 'manage');

  const [enabled, setEnabled] = useState(settings.enabled);
  const [providerPreset, setProviderPreset] = useState<SmtpProviderPreset>(
    settings.providerPreset
  );
  const [smtpHost, setSmtpHost] = useState(settings.smtpHost);
  const [smtpPort, setSmtpPort] = useState(String(settings.smtpPort || 587));
  const [smtpSecure, setSmtpSecure] = useState(settings.smtpSecure);
  const [smtpUser, setSmtpUser] = useState(settings.smtpUser);
  const [smtpPass, setSmtpPass] = useState('');
  const [fromName, setFromName] = useState(settings.fromName);
  const [fromEmail, setFromEmail] = useState(settings.fromEmail);

  const [toInput, setToInput] = useState(settings.toRecipients.join(', '));
  const [ccInput, setCcInput] = useState(settings.ccRecipients.join(', '));
  const [newToEmail, setNewToEmail] = useState('');
  const [newCcEmail, setNewCcEmail] = useState('');

  const [autoDigestEnabled, setAutoDigestEnabled] = useState(settings.autoDigestEnabled);
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(
    settings.scheduleTimes.length > 0 ? settings.scheduleTimes : ['09:30', '18:30']
  );
  const [newTimeSlot, setNewTimeSlot] = useState('22:30');
  const [includeDays, setIncludeDays] = useState<number[]>(settings.includeDays);
  const [sendBlockerAlerts, setSendBlockerAlerts] = useState(settings.sendBlockerAlerts);
  const [includeMissingStandupList, setIncludeMissingStandupList] = useState(
    settings.includeMissingStandupList
  );
  const [includeProjectsSummary, setIncludeProjectsSummary] = useState(
    settings.includeProjectsSummary
  );
  const [subjectPrefix, setSubjectPrefix] = useState(settings.subjectPrefix);

  const [testEmailAddress, setTestEmailAddress] = useState(currentUser.email || '');
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [previewData, setPreviewData] = useState<{
    subject: string;
    text: string;
    html: string;
  } | null>(null);

  const applyPreset = (preset: SmtpProviderPreset) => {
    setProviderPreset(preset);
    if (preset === 'Microsoft 365') {
      setSmtpHost('smtp.office365.com');
      setSmtpPort('587');
      setSmtpSecure(false);
    } else if (preset === 'Gmail App Password') {
      setSmtpHost('smtp.gmail.com');
      setSmtpPort('465');
      setSmtpSecure(true);
    } else if (preset === 'Local Relay') {
      setSmtpHost('127.0.0.1');
      setSmtpPort('25');
      setSmtpSecure(false);
    }
  };

  const parseEmails = (raw: string) =>
    raw
      .split(/[,;\n]/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveEmailSettings({
        enabled,
        providerPreset,
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort) || 587,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        ...(smtpPass.trim() ? { smtpPass: smtpPass.trim() } : {}),
        fromName: fromName.trim(),
        fromEmail: fromEmail.trim(),
        toRecipients: parseEmails(toInput),
        ccRecipients: parseEmails(ccInput),
        autoDigestEnabled,
        scheduleTimes,
        includeDays,
        sendBlockerAlerts,
        includeMissingStandupList,
        includeProjectsSummary,
        subjectPrefix: subjectPrefix.trim(),
      });
      setSmtpPass('');
      await onRefresh();
      onNotify('SMTP and auto-email schedule saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save email settings.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifySmtp = async () => {
    setVerifying(true);
    try {
      const res = await api.verifySmtp();
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SMTP verification failed.', 'err');
    } finally {
      setVerifying(false);
    }
  };

  const handleSendTest = async () => {
    if (!testEmailAddress.trim()) return;
    setSendingTest(true);
    try {
      await api.sendTestEmail(testEmailAddress.trim());
      await onRefresh();
      onNotify(`Test email sent to ${testEmailAddress.trim()}.`);
    } catch (err) {
      await onRefresh();
      onNotify(err instanceof Error ? err.message : 'Test email failed.', 'err');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendDigestNow = async () => {
    setSendingDigest(true);
    try {
      await api.sendDigestNow();
      await onRefresh();
      onNotify('Daily operations digest email dispatched.');
    } catch (err) {
      await onRefresh();
      onNotify(err instanceof Error ? err.message : 'Digest email failed.', 'err');
    } finally {
      setSendingDigest(false);
    }
  };

  const handleOpenPreview = async () => {
    try {
      const preview = await api.previewDigestEmail();
      setPreviewData(preview);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to preview email.', 'err');
    }
  };

  const toggleDay = (day: number) => {
    setIncludeDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const addTimeSlot = () => {
    if (!/^\d{2}:\d{2}$/.test(newTimeSlot)) return;
    if (!scheduleTimes.includes(newTimeSlot)) {
      setScheduleTimes((prev) => [...prev, newTimeSlot].sort());
    }
  };

  const appendLeadershipEmails = () => {
    const existing = new Set(parseEmails(toInput));
    for (const u of users) {
      if (u.active && u.role !== 'Engineer') {
        existing.add(u.email.toLowerCase());
      }
    }
    setToInput(Array.from(existing).join(', '));
  };

  const addSingleRecipient = (type: 'to' | 'cc') => {
    const rawItems = parseEmails(type === 'to' ? newToEmail : newCcEmail).filter((x) =>
      x.includes('@')
    );
    if (rawItems.length === 0) return;
    const list = parseEmails(type === 'to' ? toInput : ccInput);
    const merged = Array.from(new Set([...list, ...rawItems]));
    if (type === 'to') {
      setToInput(merged.join(', '));
      setNewToEmail('');
    } else {
      setCcInput(merged.join(', '));
      setNewCcEmail('');
    }
  };

  const removeSingleRecipient = (type: 'to' | 'cc', email: string) => {
    const list = parseEmails(type === 'to' ? toInput : ccInput).filter((e) => e !== email);
    if (type === 'to') setToInput(list.join(', '));
    else setCcInput(list.join(', '));
  };

  const handleClearSavedPassword = async () => {
    setSaving(true);
    try {
      await api.saveEmailSettings({
        enabled,
        providerPreset,
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort) || 587,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        clearSmtpPass: true,
        fromName: fromName.trim(),
        fromEmail: fromEmail.trim(),
        toRecipients: parseEmails(toInput),
        ccRecipients: parseEmails(ccInput),
        autoDigestEnabled,
        scheduleTimes,
        includeDays,
        sendBlockerAlerts,
        includeMissingStandupList,
        includeProjectsSummary,
        subjectPrefix: subjectPrefix.trim(),
      });
      setSmtpPass('');
      await onRefresh();
      onNotify('Saved SMTP password cleared.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to clear SMTP password.', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-600" />
            <span>Automated Email & SMTP Setup Console</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure local/cloud SMTP relay for scheduled BPO shift standup digests and instant P1 blocker escalations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenPreview}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Digest</span>
          </button>
          {canWriteEmail && (
            <button
              type="button"
              disabled={sendingDigest}
              onClick={handleSendDigestNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingDigest ? 'Sending...' : 'Send Digest Now'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Form Grid */}
      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: SMTP Relay Server Configuration */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              01. Outgoing SMTP Server
            </h3>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageEmail}
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Enable Email Dispatch</span>
            </label>
          </div>

          {settings.envSmtpActive && (
            <div className="p-3 text-xs text-blue-800 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg">
              Environment variables (SMTP_HOST / SMTP_PASS) are active and take precedence over stored UI values.
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Provider Preset
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                ['Microsoft 365', 'Gmail App Password', 'Local Relay', 'Custom SMTP'] as const
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={!canManageEmail}
                  onClick={() => applyPreset(preset)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    providerPreset === preset
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                SMTP Host
              </label>
              <input
                type="text"
                disabled={!canManageEmail}
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.office365.com or 10.10.1.25"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Port
              </label>
              <input
                type="number"
                disabled={!canManageEmail}
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                SMTP Username
              </label>
              <input
                type="text"
                disabled={!canManageEmail}
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="it-alerts@company.com"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  SMTP Password / App Password
                </label>
                {canManageEmail && settings.hasSmtpPass && !settings.envSmtpActive && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleClearSavedPassword}
                    className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline"
                  >
                    Remove Saved Password
                  </button>
                )}
              </div>
              <input
                type="password"
                disabled={!canManageEmail}
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder={
                  settings.hasSmtpPass ? 'Saved (leave blank to keep)' : 'Enter SMTP password'
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Sender Display Name
              </label>
              <input
                type="text"
                disabled={!canManageEmail}
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                From Email Address
              </label>
              <input
                type="email"
                disabled={!canManageEmail}
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="opsledger-it@company.com"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canManageEmail}
              checked={smtpSecure}
              onChange={(e) => setSmtpSecure(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Use Implicit SSL/TLS (typically Port 465; leave unchecked for STARTTLS Port 587)</span>
          </label>

          {canWriteEmail && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={verifying}
                onClick={handleVerifySmtp}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{verifying ? 'Verifying...' : 'Verify SMTP Connection'}</span>
              </button>

              <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
                <input
                  type="email"
                  value={testEmailAddress}
                  onChange={(e) => setTestEmailAddress(e.target.value)}
                  placeholder="test-recipient@company.com"
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={sendingTest || !testEmailAddress.trim()}
                  onClick={handleSendTest}
                  className="px-3 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {sendingTest ? 'Sending...' : 'Send Test'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Recipients & Auto-Email Schedule */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              02. Recipients & Auto-Digest Schedule
            </h3>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageEmail}
                checked={autoDigestEnabled}
                onChange={(e) => setAutoDigestEnabled(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Enable Auto-Schedule</span>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                To Recipients ({parseEmails(toInput).length})
              </label>
              {canManageEmail && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={appendLeadershipEmails}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    + Add Leadership Emails
                  </button>
                  {parseEmails(toInput).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setToInput('')}
                      className="text-xs font-medium text-slate-500 hover:text-red-600"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              )}
            </div>
            {parseEmails(toInput).length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                No To recipients added yet. Add an email below or click + Add Leadership Emails.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {parseEmails(toInput).map((email) => (
                  <div
                    key={email}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                  >
                    <span>{email}</span>
                    {canManageEmail && (
                      <button
                        type="button"
                        onClick={() => removeSingleRecipient('to', email)}
                        className="text-slate-400 hover:text-red-600"
                        aria-label={`Remove ${email}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canManageEmail && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newToEmail}
                  onChange={(e) => setNewToEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSingleRecipient('to');
                    }
                  }}
                  placeholder="Enter email (e.g. dm@company.com) and click Add To..."
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => addSingleRecipient('to')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add To</span>
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                CC Recipients ({parseEmails(ccInput).length})
              </label>
              {canManageEmail && parseEmails(ccInput).length > 0 && (
                <button
                  type="button"
                  onClick={() => setCcInput('')}
                  className="text-xs font-medium text-slate-500 hover:text-red-600"
                >
                  Clear All
                </button>
              )}
            </div>
            {parseEmails(ccInput).length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                No CC recipients configured.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {parseEmails(ccInput).map((email) => (
                  <div
                    key={email}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                  >
                    <span>{email}</span>
                    {canManageEmail && (
                      <button
                        type="button"
                        onClick={() => removeSingleRecipient('cc', email)}
                        className="text-slate-400 hover:text-red-600"
                        aria-label={`Remove CC ${email}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canManageEmail && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newCcEmail}
                  onChange={(e) => setNewCcEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSingleRecipient('cc');
                    }
                  }}
                  placeholder="Enter CC email (e.g. tl@company.com) and click Add CC..."
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => addSingleRecipient('cc')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add CC</span>
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Scheduled Daily Send Times (Server Local Time)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {scheduleTimes.map((t) => (
                <div
                  key={t}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                >
                  <Clock className="w-3 h-3 text-slate-500" />
                  <span>{t}</span>
                  {canManageEmail && (
                    <button
                      type="button"
                      onClick={() =>
                        setScheduleTimes((prev) => prev.filter((x) => x !== t))
                      }
                      className="text-slate-400 hover:text-red-600"
                      aria-label={`Remove ${t}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              {canManageEmail && (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="time"
                    value={newTimeSlot}
                    onChange={(e) => setNewTimeSlot(e.target.value)}
                    className="px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={addTimeSlot}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Slot</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Active Days
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((w) => {
                const active = includeDays.includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    disabled={!canManageEmail}
                    onClick={() => toggleDay(w.day)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Subject Prefix
              </label>
              <input
                type="text"
                disabled={!canManageEmail}
                value={subjectPrefix}
                onChange={(e) => setSubjectPrefix(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageEmail}
                checked={sendBlockerAlerts}
                onChange={(e) => setSendBlockerAlerts(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Send instant alert email whenever a task is marked Blocked or P1 Critical</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageEmail}
                checked={includeMissingStandupList}
                onChange={(e) => setIncludeMissingStandupList(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Include list of team members who have not submitted daily updates</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageEmail}
                checked={includeProjectsSummary}
                onChange={(e) => setIncludeProjectsSummary(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Include active IT projects & milestone completion summary</span>
            </label>
          </div>

          {canManageEmail && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
              >
                {saving ? 'Saving Configuration...' : 'Save Email & Schedule'}
              </button>
            </div>
          )}
        </section>
      </form>

      {/* Email Delivery Audit Log */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Email Delivery Log ({logs.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            History of automated scheduled digests, instant blocker alerts, and manual dispatches
          </p>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No emails dispatched yet. Save your SMTP settings and send a test or manual digest above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-2.5 px-5">Timestamp</th>
                  <th className="py-2.5 px-4">Trigger</th>
                  <th className="py-2.5 px-4">Subject & Delivery Note</th>
                  <th className="py-2.5 px-4">Recipients</th>
                  <th className="py-2.5 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      <div>{log.trigger}</div>
                      <div className="text-slate-400 font-normal">{log.triggeredBy}</div>
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {log.subject}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {log.message}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300">
                      {log.recipients.length > 0 ? log.recipients.join(', ') : '—'}
                    </td>
                    <td className="py-3 px-5 whitespace-nowrap">
                      {log.status === 'Sent' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Sent</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Email Preview Modal */}
      {previewData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setPreviewData(null)} />
          <div className="relative z-10 w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">Email Subject Preview</div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {previewData.subject}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4 text-slate-800 dark:text-slate-200">
                {previewData.text}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
