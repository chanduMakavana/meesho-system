import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  HardDrive,
  KeyRound,
  RefreshCw,
  Save,
  Trash2,
  User,
  X,
} from 'lucide-react';
import multiStoreSql from '../../supabase/migration_multi_store_manifest.sql?raw';
import { dataService } from '../lib/dataService.js';
import { getSupabaseClient, normalizeIndianPhone } from '../lib/supabaseClient.js';

export function AccountModal({
  mode,
  uid,
  authUser,
  products = [],
  batches = [],
  onClose,
  onProfileUpdated,
  onBatchesUpdated,
  onSyncNow,
  onToast,
}) {
  const [tab, setTab] = useState('profile');
  const [storeName, setStoreName] = useState(authUser?.user_metadata?.store_name || '');
  const [phone, setPhone] = useState(authUser?.user_metadata?.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPass, setSavingPass] = useState(false);
  const [busyStorage, setBusyStorage] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!confirmPurge) return undefined;
    const t = setTimeout(() => setConfirmPurge(false), 3500);
    return () => clearTimeout(t);
  }, [confirmPurge]);

  const usage = dataService.estimateStorageUsage({ products, batches });

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (mode !== 'supabase') return;
    const cleanPhone = normalizeIndianPhone(phone);
    if (phone.trim() && !/^[6-9]\d{9}$/.test(cleanPhone)) {
      onToast?.('error', 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setSavingProfile(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client not initialized.');
      const { data, error } = await supabase.auth.updateUser({
        data: {
          store_name: storeName.trim(),
          ...(cleanPhone ? { phone: cleanPhone } : {}),
        },
      });
      if (error) throw error;

      await dataService.upsertSellerProfile(uid, {
        email: authUser?.email || data?.user?.email || '',
        phone: cleanPhone,
        storeName: storeName.trim(),
      });

      if (data?.user) {
        onProfileUpdated?.(data.user);
      }
      onToast?.('success', 'Profile updated!');
    } catch (err) {
      onToast?.('error', err.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (mode !== 'supabase') return;
    if (newPassword.length < 6) {
      onToast?.('error', 'Password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast?.('error', 'Dono passwords match nahi kar rahe hain.');
      return;
    }

    setSavingPass(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase client not initialized.');
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      onToast?.('success', 'Password changed successfully!');
    } catch (err) {
      onToast?.('error', err.message || 'Could not update password.');
    } finally {
      setSavingPass(false);
    }
  };

  const handleCleanupOld = async () => {
    setBusyStorage(true);
    try {
      const res = await dataService.cleanupOldBatches({
        mode,
        uid,
        batches,
        olderThanDays: 7,
      });
      if (res.deletedCount > 0) {
        onBatchesUpdated?.(res.batches);
        onToast?.('success', `Removed ${res.deletedCount} batch(es) older than 7 days.`);
      } else {
        onToast?.('success', 'No batches older than 7 days to clean.');
      }
    } catch (err) {
      onToast?.('error', err.message || 'Cleanup failed.');
    } finally {
      setBusyStorage(false);
    }
  };

  const handlePurgeCloudPdfs = async () => {
    if (!confirmPurge) {
      setConfirmPurge(true);
      return;
    }
    setConfirmPurge(false);
    setBusyStorage(true);
    try {
      const res = await dataService.purgeCloudPdfs({ mode, uid, batches });
      if (res.batches) onBatchesUpdated?.(res.batches);
      onToast?.('success', `Freed ${res.removedCount || 0} cloud PDF file(s).`);
    } catch (err) {
      onToast?.('error', err.message || 'Could not purge cloud PDFs.');
    } finally {
      setBusyStorage(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(multiStoreSql);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      onToast?.('error', 'Copy supabase/migration_multi_store_manifest.sql manually.');
    }
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="bg-surface rounded-2xl shadow-xl border border-line w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-sage" />
            <h2 id="account-modal-title" className="text-base font-bold text-ink">
              Account &amp; Storage
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface-alt cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 bg-surface-alt p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'profile' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Profile &amp; Password
            </button>
            <button
              type="button"
              onClick={() => setTab('storage')}
              className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'storage' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Storage &amp; Cloud Sync
            </button>
          </div>

          {tab === 'profile' ? (
            mode !== 'supabase' ? (
              <div className="bg-ochre-soft border border-ochre-border rounded-xl p-4 text-xs text-ochre-ink space-y-2">
                <p className="font-semibold">Abhi aap Offline Mode mein hain.</p>
                <p>
                  Profile edit, Password change aur Multi-device sync ke liye header ke Logout/Login
                  button se apne Supabase seller account mein sign in karein.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <form onSubmit={handleSaveProfile} className="space-y-3">
                  <div className="text-xs text-ink-subtle">
                    Signed in as <strong className="text-ink">{authUser?.email}</strong>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="acc-store" className="block text-xs font-medium text-ink-muted mb-1">
                        Store Name
                      </label>
                      <input
                        id="acc-store"
                        type="text"
                        required
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                      />
                    </div>
                    <div>
                      <label htmlFor="acc-phone" className="block text-xs font-medium text-ink-muted mb-1">
                        Mobile Number
                      </label>
                      <input
                        id="acc-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingProfile ? 'Saving...' : 'Save Profile'}
                  </button>
                </form>

                <form onSubmit={handleChangePassword} className="pt-4 border-t border-line space-y-3">
                  <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-sage" />
                    Change Password
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="password"
                      minLength={6}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 6 chars)"
                      className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                    />
                    <input
                      type="password"
                      minLength={6}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingPass}
                    className="px-3.5 py-2 rounded-lg border border-line-strong bg-surface text-ink text-xs font-semibold hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                  >
                    {savingPass ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-surface-alt/55 border border-line">
                  <div className="text-ink-subtle">Products &amp; Photos</div>
                  <div className="text-base font-bold text-ink mt-0.5 tabular-nums">
                    {usage.photoCount} / {usage.productCount}
                  </div>
                  <div className="text-[11px] text-ink-subtle tabular-nums">~{usage.productsKb} KB</div>
                </div>
                <div className="p-3 rounded-xl bg-surface-alt/55 border border-line">
                  <div className="text-ink-subtle">Orders Database</div>
                  <div className="text-base font-bold text-ink mt-0.5 tabular-nums">
                    {usage.orderCount} orders ({usage.batchCount} PDFs)
                  </div>
                  <div className="text-[11px] text-ink-subtle tabular-nums">
                    ~{usage.ordersKb} KB · {usage.cloudPdfCount} cloud PDF(s)
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {mode === 'supabase' && onSyncNow && (
                  <button
                    type="button"
                    disabled={busyStorage}
                    onClick={onSyncNow}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Sync Cloud Now
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyStorage}
                  onClick={handleCleanupOld}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line-strong bg-surface text-ink text-xs font-semibold hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                >
                  <HardDrive className="w-3.5 h-3.5 text-sage" />
                  Clean &gt;7 Days Batches
                </button>

                {mode === 'supabase' && (
                  <button
                    type="button"
                    disabled={busyStorage}
                    onClick={handlePurgeCloudPdfs}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      confirmPurge
                        ? 'bg-rosewood text-surface border-rosewood'
                        : 'border-rosewood-border bg-rosewood-soft text-rosewood-ink hover:opacity-90'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {confirmPurge ? 'Confirm Purge Cloud PDFs?' : 'Purge Cloud PDFs'}
                  </button>
                )}
              </div>

              {mode === 'supabase' && (
                <div className="pt-3 border-t border-line space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-sage" />
                      Multi-Store &amp; SLA Sync SQL
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center gap-1 font-semibold text-sage-ink hover:underline cursor-pointer"
                    >
                      {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedSql ? 'Copied SQL' : 'Copy Migration SQL'}
                    </button>
                  </div>
                  <p className="text-[11px] text-ink-subtle">
                    Cross-device SLA dates aur Store columns ke liye is migration SQL ko ek baar
                    Supabase SQL Editor mein run karein (product photos 7-day auto-cleanup se hamesha
                    safe rehti hain).
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
