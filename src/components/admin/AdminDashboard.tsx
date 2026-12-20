import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useToast } from '@/src/context/ToastContext';
import { db } from '@/src/lib/firebase';
import { handleFirestoreError, OperationType } from '@/src/lib/firestoreError';
import { formatTimestamp } from '@/src/lib/utils';
import type { UsageLog, UserProfile } from '@/src/types';

export function AdminDashboard() {
  const { user, isAdmin, isBootstrappedAdmin } = useAuth();
  const { toast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLog[]>([]);
  const [adminUids, setAdminUids] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [usersSnap, usageSnap, adminsSnap] = await Promise.all([
        getDocs(querySafe('users')),
        getDocs(querySafe('usage')),
        getDocs(querySafe('admins')),
      ]);

      setUsers(usersSnap.docs.map((d) => d.data() as UserProfile));
      const logs = usageSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<UsageLog, 'id'>),
      }));
      logs.sort((a, b) => {
        const ta = a.timestamp?.toMillis?.() ?? 0;
        const tb = b.timestamp?.toMillis?.() ?? 0;
        return tb - ta;
      });
      setUsageLogs(logs);
      setAdminUids(new Set(adminsSnap.docs.map((d) => d.id)));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const metrics = useMemo(() => {
    const totalUsers = users.length;
    const totalRequests = usageLogs.length;
    const errorCount = usageLogs.filter((l) => l.status === 'error').length;
    const totalTokens = usageLogs.reduce((acc, l) => acc + (Number(l.tokenCount) || 0), 0);
    const errorRate = totalRequests > 0 ? (errorCount / totalRequests) * 100 : 0;

    // 7-day request buckets
    const days: Array<{ key: string; label: string; count: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      days.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString([], { weekday: 'short' }),
        count: 0,
      });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const log of usageLogs) {
      const dt = log.timestamp?.toDate?.();
      if (!dt) continue;
      const bucket = dayMap.get(dt.toISOString().slice(0, 10));
      if (bucket) bucket.count += 1;
    }

    // Per-model breakdown
    const modelMap = new Map<string, { requests: number; tokens: number; errors: number }>();
    for (const log of usageLogs) {
      const current = modelMap.get(log.model) ?? { requests: 0, tokens: 0, errors: 0 };
      current.requests += 1;
      current.tokens += Number(log.tokenCount) || 0;
      if (log.status === 'error') current.errors += 1;
      modelMap.set(log.model, current);
    }

    const recentErrors = usageLogs.filter((l) => l.status === 'error').slice(0, 10);

    return {
      totalUsers,
      totalRequests,
      totalTokens,
      errorCount,
      errorRate,
      days,
      models: Array.from(modelMap.entries()).map(([model, data]) => ({ model, ...data })),
      recentErrors,
    };
  }, [users, usageLogs]);

  const handleToggleAdminRole = async (target: UserProfile) => {
    if (!isBootstrappedAdmin || !user || target.uid === user.uid) return;
    setBusyUid(target.uid);
    const currentlyAdmin = adminUids.has(target.uid) || target.role === 'admin';
    try {
      if (currentlyAdmin) {
        await deleteDoc(doc(db, 'admins', target.uid));
        await updateDoc(doc(db, 'users', target.uid), {
          role: 'user',
          updatedAt: serverTimestamp(),
        });
        toast({ title: `Removed admin role from ${target.displayName}`, variant: 'info' });
      } else {
        await setDoc(doc(db, 'admins', target.uid), {
          uid: target.uid,
          email: target.email,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'users', target.uid), {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
        toast({ title: `Granted admin role to ${target.displayName}`, variant: 'success' });
      }
      await loadData();
    } catch (err) {
      toast({
        title: 'Role update failed',
        description: err instanceof Error ? err.message : 'Insufficient permissions.',
        variant: 'error',
      });
    } finally {
      setBusyUid(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="flex flex-1 items-center justify-center bg-slate-50 dark:bg-[#0B0F17] p-6">
        <div className="max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Restricted access
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            The admin dashboard is restricted to verified administrators.
          </p>
        </div>
      </div>
    );
  }

  const maxBar = Math.max(1, ...metrics.days.map((d) => d.count));

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#0B0F17] px-4 sm:px-8 py-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Admin Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Platform-level user counts, Gemini API usage, and error monitoring. Private user conversations are never exposed.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh data
          </button>
        </header>

        {/* KPI Overview Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Registered users" value={metrics.totalUsers.toLocaleString()} />
          <MetricCard label="API requests (recent)" value={metrics.totalRequests.toLocaleString()} />
          <MetricCard label="Tokens processed" value={metrics.totalTokens.toLocaleString()} />
          <MetricCard
            label="Error rate"
            value={`${metrics.errorRate.toFixed(1)}%`}
            sublabel={`${metrics.errorCount} failed`}
            accent={metrics.errorRate > 5 ? 'danger' : 'default'}
          />
        </section>

        {/* 7-Day Activity & Model Breakdown */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              7-day request activity
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Total logged requests per calendar day
            </p>
            <div className="mt-6 flex h-44 items-end gap-3">
              {metrics.days.map((day) => {
                const heightPct = Math.round((day.count / maxBar) * 100);
                return (
                  <div key={day.key} className="flex flex-1 flex-col items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {day.count}
                    </span>
                    <div className="flex h-32 w-full items-end rounded-md bg-slate-100 dark:bg-slate-800/70 p-1">
                      <div
                        className="w-full rounded bg-blue-600 transition-all duration-300"
                        style={{ height: day.count > 0 ? `${Math.max(8, heightPct)}%` : '0%' }}
                      />
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Model usage breakdown
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Aggregated across logged API completions
            </p>
            {metrics.models.length === 0 ? (
              <p className="mt-8 text-xs text-slate-500 dark:text-slate-400">
                No model usage logs recorded yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 font-medium">Model</th>
                      <th className="py-2 text-right font-medium">Calls</th>
                      <th className="py-2 text-right font-medium">Tokens</th>
                      <th className="py-2 text-right font-medium">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                    {metrics.models.map((row) => (
                      <tr key={row.model}>
                        <td className="py-2.5 text-slate-800 dark:text-slate-200">{row.model}</td>
                        <td className="py-2.5 text-right">{row.requests.toLocaleString()}</td>
                        <td className="py-2.5 text-right">{row.tokens.toLocaleString()}</td>
                        <td className="py-2.5 text-right">{row.errors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* User Management Table */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                User management
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Role changes are enforced by Firestore Security Rules and restricted to the primary administrator.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="mt-4 space-y-2 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 rounded bg-slate-100 dark:bg-slate-800/60" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">No users registered yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Name</th>
                    <th className="py-2.5 pr-4 font-medium">Email</th>
                    <th className="py-2.5 pr-4 font-medium">Role</th>
                    <th className="py-2.5 pr-4 font-medium">Joined</th>
                    {isBootstrappedAdmin && <th className="py-2.5 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {users.map((u) => {
                    const rowIsAdmin = adminUids.has(u.uid) || u.role === 'admin';
                    const isSelf = u.uid === user?.uid;
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          {u.displayName}
                        </td>
                        <td className="py-3 pr-4 text-slate-600 dark:text-slate-400">{u.email}</td>
                        <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                          {rowIsAdmin ? 'Administrator' : 'Member'}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatTimestamp(u.createdAt)}
                        </td>
                        {isBootstrappedAdmin && (
                          <td className="py-3 text-right">
                            {isSelf ? (
                              <span className="text-[11px] text-slate-400">Current account</span>
                            ) : (
                              <button
                                type="button"
                                disabled={busyUid === u.uid}
                                onClick={() => void handleToggleAdminRole(u)}
                                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                {busyUid === u.uid
                                  ? 'Updating…'
                                  : rowIsAdmin
                                    ? 'Revoke admin'
                                    : 'Make admin'}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Error Logs */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Recent error log
          </h2>
          {metrics.recentErrors.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              No API errors recorded in recent logs.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-4 font-medium">Time</th>
                    <th className="py-2 pr-4 font-medium">Model</th>
                    <th className="py-2 pr-4 font-medium">Error code</th>
                    <th className="py-2 font-medium">User ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {metrics.recentErrors.map((errLog) => (
                    <tr key={errLog.id}>
                      <td className="py-2.5 pr-4 text-slate-500 dark:text-slate-400">
                        {formatTimestamp(errLog.timestamp)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-800 dark:text-slate-200">
                        {errLog.model}
                      </td>
                      <td className="py-2.5 pr-4 text-red-600 dark:text-red-400">
                        {errLog.errorCode || 'ERROR'}
                      </td>
                      <td className="py-2.5 text-slate-500 dark:text-slate-400">
                        {errLog.uid.slice(0, 10)}…
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function querySafe(name: 'users' | 'usage' | 'admins') {
  return query(collection(db, name), limit(200));
}

function MetricCard({
  label,
  value,
  sublabel,
  accent = 'default',
}: {
  label: string;
  value: string;
  sublabel?: string;
  accent?: 'default' | 'danger';
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={`mt-2 font-display text-2xl font-semibold tracking-tight tabular-nums ${
          accent === 'danger'
            ? 'text-red-600 dark:text-red-400'
            : 'text-slate-900 dark:text-white'
        }`}
      >
        {value}
      </p>
      {sublabel && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sublabel}</p>
      )}
    </div>
  );
}
