import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock, LogOut, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useOnlineStatus } from '../../components/OfflineStatusBar';
import { clearShellCachesOnly } from '../../lib/offlineCache';
import {
  appendSecurityAuditLog, clearSecurityAuditLogs, loadSecurityAuditLogs, toSafeQrImageSrc,
  type SecurityAuditEvent,
} from '../../lib/securityVault';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';

interface EnrolledFactor { id: string; friendlyName: string }
interface PendingEnroll { factorId: string; qrSrc: string | null; secret: string }

const SECURITY_BADGES = [
  'HTTPS + HSTS', 'CSP Chống XSS', 'PIN PBKDF2-150k',
  'AES-256-GCM', 'Android FLAG_SECURE', 'Ngân hàng: 0% quyền chuyển tiền',
];

function formatMfaEnrollError(err: { code?: string; status?: number } | null): string {
  const code = err?.code ?? '';
  if (code === 'mfa_totp_enroll_not_enabled') {
    return 'Supabase Auth đang tắt MFA TOTP. Hãy vào Supabase Dashboard -> Authentication -> Multi-Factor (MFA) và bật App Authenticator (TOTP).';
  }
  if (code === 'mfa_factor_name_conflict' || code === 'too_many_enrolled_mfa_factors') {
    return 'Có khóa 2FA chưa hoàn tất bị tồn đọng trên tài khoản. Vui lòng thử bấm bật lại.';
  }
  if (code === 'insufficient_aal' || code === 'mfa_verified_factor_exists') {
    return 'Tài khoản đã có khóa 2FA hoạt động. Hãy tải lại trang hoặc đăng nhập lại bằng mã 2FA.';
  }
  if (code === 'session_not_found' || code === 'session_expired' || code === 'bad_jwt' || code === 'no_authorization' || err?.status === 401) {
    return 'Phiên đăng nhập đã hết hạn hoặc chưa đồng bộ. Hãy đăng xuất và đăng nhập lại rồi bật 2FA.';
  }
  if (code === 'reauthentication_needed') {
    return 'Phiên đăng nhập đã lâu. Hãy đăng xuất và đăng nhập lại để bật 2FA.';
  }
  const tag = code || (err?.status ? String(err.status) : 'unknown');
  return `Không khởi tạo được khóa 2FA (Mã lỗi: ${tag}). Hãy kiểm tra Supabase Auth đã bật MFA TOTP hoặc đăng nhập lại.`;
}

export function SecurityCenterPanel() {
  const { user, signOut, signOutAllDevices, updatePassword } = useAuth();
  const isOnline = useOnlineStatus();
  const [factors, setFactors] = useState<EnrolledFactor[]>([]);
  const [pending, setPending] = useState<PendingEnroll | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditEvent[]>(() => (user ? loadSecurityAuditLogs(user.id) : []));

  const refreshFactors = useCallback(async () => {
    if (!supabase || !user || !isOnline) return;
    try {
      const { data, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr || !data) return;
      setFactors(
        data.totp.filter((f) => f.status === 'verified').map((f) => ({ id: f.id, friendlyName: f.friendly_name || 'Authenticator' })),
      );
    } catch { /* ignore transient offline error */ }
  }, [isOnline, user]);

  useEffect(() => {
    setAuditLogs(user ? loadSecurityAuditLogs(user.id) : []);
    void refreshFactors();
  }, [refreshFactors, user]);

  const handleStartEnroll = async () => {
    if (!supabase || !user || !isOnline) return;
    setBusy(true); setError(null); setStatus(null);
    try {
      const { data: sessData } = await supabase.auth.getSession();
      if (!sessData.session) {
        setError('Phiên đăng nhập chưa đồng bộ máy chủ. Hãy tải lại trang hoặc đăng nhập lại trước khi bật 2FA.');
        return;
      }
      const { data: listData } = await supabase.auth.mfa.listFactors();
      const stale = (listData?.all ?? []).filter((f) => f.factor_type === 'totp' && f.status === 'unverified');
      for (const f of stale) {
        await supabase.auth.mfa.unenroll({ factorId: f.id }).catch(() => undefined);
      }
      let res = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'NovaLife', friendlyName: 'NovaLife Authenticator' });
      if (res.error?.code === 'mfa_factor_name_conflict') {
        res = await supabase.auth.mfa.enroll({
          factorType: 'totp',
          issuer: 'NovaLife',
          friendlyName: `NovaLife ${String(Date.now()).slice(-4)}`,
        });
      }
      if (res.error || !res.data?.totp) {
        setError(formatMfaEnrollError(res.error));
        return;
      }
      setPending({ factorId: res.data.id, qrSrc: toSafeQrImageSrc(res.data.totp.qr_code), secret: res.data.totp.secret });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ để khởi tạo 2FA.');
    } finally { setBusy(false); }
  };

  const handleCancelEnroll = () => {
    const fid = pending?.factorId;
    setPending(null);
    setVerifyCode('');
    if (fid && supabase) {
      void supabase.auth.mfa.unenroll({ factorId: fid }).catch(() => undefined);
    }
  };

  const handleConfirmEnroll = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!supabase || !user || !pending) return;
    const clean = verifyCode.replace(/\D/g, '').trim();
    if (clean.length !== 6) { setError('Nhập đủ 6 chữ số từ ứng dụng Authenticator.'); return; }
    setBusy(true); setError(null);
    try {
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: pending.factorId });
      if (chErr || !ch) { setError('Không tạo được thử thách xác minh 2FA.'); return; }
      const { error: verErr } = await supabase.auth.mfa.verify({ factorId: pending.factorId, challengeId: ch.id, code: clean });
      if (verErr) { setError('Mã 6 số không đúng hoặc đã hết hạn. Vui lòng thử mã mới.'); return; }
      setPending(null);
      setVerifyCode('');
      setAuditLogs(appendSecurityAuditLog(user.id, 'mfa_enabled', 'Đã kích hoạt xác thực 2 lớp (2FA TOTP).'));
      setStatus('Đã bật xác thực 2 lớp (2FA TOTP) thành công.');
      await refreshFactors();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi xác minh mã 2FA. Vui lòng thử lại.');
    } finally { setBusy(false); }
  };

  const handleDisableFactor = async (factorId: string) => {
    if (!supabase || !user || !isOnline) return;
    if (!window.confirm('Bạn có chắc muốn tắt xác thực 2 lớp (2FA)? Tài khoản sẽ giảm mức độ bảo vệ.')) return;
    setBusy(true); setError(null); setStatus(null);
    try {
      const { error: unErr } = await supabase.auth.mfa.unenroll({ factorId });
      if (unErr) { setError('Không tắt được 2FA. Hãy đăng nhập lại bằng mã 2FA rồi thử lại.'); return; }
      setAuditLogs(appendSecurityAuditLog(user.id, 'mfa_disabled', 'Đã tắt khóa xác thực 2 lớp (2FA TOTP).'));
      setStatus('Đã gỡ khóa xác thực 2 lớp.');
      await refreshFactors();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi gỡ khóa 2FA.');
    } finally { setBusy(false); }
  };

  const handleEmergencySignOut = async () => {
    if (!window.confirm('Đăng xuất khẩn cấp trên MỌI thiết bị và xóa toàn bộ dữ liệu đệm cục bộ trên máy này?')) return;
    setBusy(true);
    setError(null);
    try {
      await clearShellCachesOnly();
      if (signOutAllDevices) await signOutAllDevices();
      else await signOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hoàn tất đăng xuất khẩn cấp.');
    } finally { setBusy(false); }
  };

  const handleCopySecret = async (secret: string) => {
    setError(null);
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(secret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setError('Trình duyệt không hỗ trợ chép tự động. Hãy chạm giữ mã khóa ở trên để sao chép thủ công.');
    }
  };

  const handleChangePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setStatus(null);
    if (!isOnline) {
      setError('Cần kết nối Internet để đổi mật khẩu tài khoản.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mật khẩu mới cần có tối thiểu 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }
    setBusy(true);
    try {
      const errMsg = await updatePassword(newPassword);
      if (errMsg) {
        setError(errMsg);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setAuditLogs(appendSecurityAuditLog(user.id, 'password_changed', 'Đã đổi mật khẩu đăng nhập tài khoản.'));
      setStatus('Đã cập nhật mật khẩu tài khoản thành công.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi mật khẩu lúc này.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-panel animate-fade-up max-w-2xl space-y-4 rounded-2xl p-6">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>Trung tâm Bảo mật Mật độ cao (Zero-Trust)</span>
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          6 lớp phòng thủ: 2FA TOTP, PIN PBKDF2-150k, AES-256-GCM, CSP/HSTS, Android FLAG_SECURE và liên kết ngân hàng 100% chỉ đọc.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {SECURITY_BADGES.map((badge) => (
          <span key={badge} className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
            {badge}
          </span>
        ))}
      </div>

      <div className="rounded-xl border border-stone-200/80 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <KeyRound className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>Xác thực 2 lớp (2FA — Google Authenticator / Authy)</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {!isOnline
                ? 'Đang ngoại tuyến — cần kết nối mạng để kiểm tra hoặc thay đổi trạng thái 2FA.'
                : factors.length > 0
                  ? 'Đang bật — yêu cầu mã 6 số đổi mỗi 30 giây khi đăng nhập.'
                  : 'Chưa bật — khuyến nghị kích hoạt ngay để chống đánh cắp tài khoản.'}
            </p>
          </div>
          {factors.length === 0 && !pending && (
            <button type="button" disabled={busy || !isOnline} onClick={() => void handleStartEnroll()} className="theme-accent-btn rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
              Bật 2FA ngay
            </button>
          )}
        </div>

        {factors.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {factors.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/8 px-3 py-2 text-xs">
                <span className="font-medium text-emerald-800 dark:text-emerald-200">{f.friendlyName} (Đang bảo vệ)</span>
                <button type="button" disabled={busy || !isOnline} onClick={() => void handleDisableFactor(f.id)} className="text-[11px] font-medium text-rose-600 hover:underline disabled:opacity-50 dark:text-rose-400">
                  Tắt 2FA
                </button>
              </li>
            ))}
          </ul>
        )}

        {pending && (
          <form onSubmit={handleConfirmEnroll} className="mt-3 flex flex-col items-center gap-3 border-t border-stone-200/70 pt-3 sm:flex-row dark:border-slate-800">
            {pending.qrSrc && <img src={pending.qrSrc} alt="Mã QR kích hoạt 2FA NovaLife" className="h-36 w-36 rounded-xl border border-stone-200 bg-white p-2" />}
            <div className="min-w-0 flex-1 space-y-2 text-xs">
              <p className="font-medium text-slate-800 dark:text-slate-200">Bước 1: Quét QR bằng Google Authenticator / Authy hoặc chép khóa:</p>
              <div className="flex items-center gap-1.5">
                <code className="min-w-0 flex-1 select-all break-all rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900">{pending.secret}</code>
                <button type="button" onClick={() => void handleCopySecret(pending.secret)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-[11px] dark:border-slate-700">
                  {copiedSecret ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}<span>{copiedSecret ? 'Đã chép' : 'Chép'}</span>
                </button>
              </div>
              <div className="flex gap-2">
                <input aria-label="Mã 6 chữ số kích hoạt 2FA" type="text" inputMode="numeric" maxLength={6} required value={verifyCode} onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" className="num-tabular w-32 rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs tracking-widest dark:border-slate-700 dark:bg-slate-950" />
                <button type="submit" disabled={busy || verifyCode.length !== 6} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-amber-400 dark:text-slate-950">Xác nhận bật</button>
                <button type="button" onClick={handleCancelEnroll} className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs text-slate-500 dark:border-slate-700">Hủy</button>
              </div>
            </div>
          </form>
        )}
      </div>

      <form
        onSubmit={handleChangePassword}
        className="space-y-2.5 rounded-xl border border-stone-200/80 bg-white/60 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/50"
      >
        <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
          <Lock className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
          <span>Đổi mật khẩu tài khoản tại chỗ</span>
        </p>
        <p className="text-[11px] text-slate-500">
          Cập nhật mật khẩu đăng nhập mới (tối thiểu 6 ký tự) mà không cần đăng xuất.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <input
              aria-label="Mật khẩu mới"
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={6}
              disabled={busy || !isOnline}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mật khẩu mới (ít nhất 6 ký tự)"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 pr-8 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              aria-label={showNewPassword ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
              onClick={() => setShowNewPassword((prev) => !prev)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {showNewPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
          <input
            aria-label="Xác nhận mật khẩu mới"
            type={showNewPassword ? 'text' : 'password'}
            autoComplete="new-password"
            minLength={6}
            disabled={busy || !isOnline}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu mới"
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy || !isOnline || newPassword.length < 6}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 sm:col-span-3 dark:bg-amber-400 dark:text-slate-950"
          >
            Đổi mật khẩu
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300/60 bg-rose-500/8 p-3.5 text-xs dark:border-rose-900/60">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Đăng xuất khẩn cấp mọi thiết bị &amp; Xóa bộ nhớ đệm</span>
          </p>
          <p className="mt-0.5 text-[11px] text-rose-700/85 dark:text-rose-300/80">
            Thu hồi toàn bộ phiên đăng nhập từ xa và xóa cache tài chính cục bộ ngay lập tức.
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => void handleEmergencySignOut()} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50">
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" /><span>Khóa &amp; Đăng xuất tất cả</span>
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{error}</p>}
      {status && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{status}</p>}

      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Nhật ký bảo mật cục bộ ({auditLogs.length})</p>
          {auditLogs.length > 0 && user && (
            <button
              type="button"
              onClick={() => {
                if (!window.confirm('Xóa toàn bộ nhật ký bảo mật cục bộ trên thiết bị này?')) return;
                clearSecurityAuditLogs(user.id);
                setAuditLogs([]);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-500"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" /><span>Xóa nhật ký</span>
            </button>
          )}
        </div>
        {auditLogs.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-slate-500">Chưa có sự kiện bảo mật nào được ghi nhận.</p>
        ) : (
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[11px]">
            {auditLogs.slice(0, 10).map((ev) => (
              <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200/70 bg-white/50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950/40">
                <span className="text-slate-700 dark:text-slate-200">{ev.detail}</span>
                <span className="num-tabular text-[10px] text-slate-400">{ev.at.slice(0, 19).replace('T', ' ')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
