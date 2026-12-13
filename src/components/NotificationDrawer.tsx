import React, { useState } from 'react';
import { Bell, Check, Megaphone, RefreshCw, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AppUser, NotificationRecord } from '../types.ts';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationRecord[];
  currentUser: AppUser | null;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  onClose,
  notifications,
  currentUser,
  onRefresh,
  onNotify,
}) => {
  const [broadcastTarget, setBroadcastTarget] = useState<'ALL' | 'PATIENTS' | 'DOCTORS'>(
    'ALL',
  );
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [reroutingApptId, setReroutingApptId] = useState<number | null>(null);

  if (!open) return null;

  const canBroadcast =
    currentUser?.role === 'ADMIN' || currentUser?.role === 'DOCTOR';

  async function handleMarkRead(id: number) {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    onRefresh();
  }

  async function handleMarkAllRead() {
    await authFetch('/api/notifications/read-all', { method: 'POST' });
    onRefresh();
  }

  async function handleBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) return;
    setSending(true);
    try {
      const res = await authFetch('/api/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          target: broadcastTarget,
          title: broadcastTitle.trim(),
          message: broadcastMessage.trim(),
        }),
      });
      if (!res.ok) throw new Error('Broadcast failed.');
      onNotify(`Announcement pushed to ${broadcastTarget}.`, 'success');
      setBroadcastTitle('');
      setBroadcastMessage('');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Broadcast error.', 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleAutoRerouteFromNotification(
    appointmentId: number,
    targetSlotId?: number | null,
  ) {
    setReroutingApptId(appointmentId);
    try {
      const res = await authFetch(`/api/appointments/${appointmentId}/failover-reroute`, {
        method: 'POST',
        body: JSON.stringify(targetSlotId ? { targetSlotId } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-reroute failed.');
      onNotify(
        `Consultation confirmed seamlessly with ${data.newDoctor.fullName}.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reroute failed.', 'error');
    } finally {
      setReroutingApptId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm">
      <div className="glass-panel flex h-full w-full max-w-md flex-col border-l border-cyan-200/80 dark:border-cyan-500/25">
        <div className="flex items-center justify-between border-b border-cyan-200/70 px-5 py-4 dark:border-cyan-500/20">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-cyan-50">
              Notification Center
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-medium text-cyan-700 hover:underline dark:text-cyan-300"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              aria-label="Close notifications"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-cyan-100/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-cyan-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Broadcast Panel for Doctors & Admins */}
        {canBroadcast && (
          <form
            onSubmit={handleBroadcast}
            className="space-y-3 border-b border-cyan-200/70 bg-cyan-50/60 p-4 dark:border-cyan-500/20 dark:bg-slate-900/60"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-cyan-100">
                <Megaphone className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                Broadcast or direct push
              </span>
              <select
                value={broadcastTarget}
                onChange={(e) =>
                  setBroadcastTarget(e.target.value as 'ALL' | 'PATIENTS' | 'DOCTORS')
                }
                className="rounded-lg border border-cyan-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-cyan-500/30 dark:bg-slate-800 dark:text-cyan-100"
              >
                <option value="ALL">All users</option>
                <option value="PATIENTS">Patients only</option>
                <option value="DOCTORS">Doctors only</option>
              </select>
            </div>
            <input
              type="text"
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              placeholder="Announcement title (e.g., Health Camp Update)"
              className="w-full rounded-xl border border-cyan-200 bg-white/95 px-3 py-1.5 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
            />
            <textarea
              rows={2}
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              placeholder="Message to push in real time..."
              className="w-full rounded-xl border border-cyan-200 bg-white/95 px-3 py-1.5 text-xs text-slate-900 dark:border-cyan-500/30 dark:bg-slate-900/80 dark:text-cyan-50"
            />
            <button
              type="submit"
              disabled={sending}
              className="luminous-cta-btn w-full rounded-xl px-3 py-2 text-xs font-semibold"
            >
              {sending ? 'Sending...' : 'Send announcement'}
            </button>
          </form>
        )}

        {/* Notification Feed */}
        <div className="flex-1 divide-y divide-cyan-100 overflow-y-auto px-5 dark:divide-cyan-500/20">
          {notifications.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No notifications yet. Waitlist promotions, failovers, and clinical broadcasts appear here live.
            </p>
          ) : (
            notifications.map((n) => {
              let meta: { appointmentId?: number; suggestedSlotId?: number } = {};
              try {
                meta = JSON.parse(n.metadataJson || '{}');
              } catch {
                meta = {};
              }

              return (
                <div
                  key={n.id}
                  className={`py-4 ${n.isRead ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-cyan-50">
                      {n.title}
                    </span>
                    {!n.isRead && (
                      <button
                        type="button"
                        aria-label="Mark notification read"
                        onClick={() => handleMarkRead(n.id)}
                        className="text-cyan-700 hover:text-cyan-900 dark:text-cyan-300 dark:hover:text-cyan-100"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {n.message}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {n.senderName} · {n.type.replace(/_/g, ' ').toLowerCase()}
                    </span>
                    <span className="font-mono tabular-nums">
                      {new Date(n.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {(n.type === 'FAILOVER_ALERT' || n.type === 'ROSTER_LOCKED_CANCELLED') &&
                    meta.appointmentId && (
                      <button
                        type="button"
                        disabled={reroutingApptId === meta.appointmentId}
                        onClick={() =>
                          handleAutoRerouteFromNotification(
                            meta.appointmentId!,
                            meta.suggestedSlotId,
                          )
                        }
                        className="luminous-cta-btn mt-2.5 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {reroutingApptId === meta.appointmentId
                          ? 'Rebooking...'
                          : n.type === 'ROSTER_LOCKED_CANCELLED'
                            ? 'One-click rebook next slot'
                            : 'One-click auto-reroute'}
                      </button>
                    )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
