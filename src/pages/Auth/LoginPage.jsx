import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  LogIn,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  RefreshCw,
  X,
  HelpCircle,
  AlertCircle,
  CheckCircle2,
  Sun,
  Moon,
  User,
  Calendar,
  Phone,
  ChevronLeft,
  KeyRound,
  Copy,
  ExternalLink,
  Clock,
  ShieldCheck,
  XCircle,
  LogOut,
  Info,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import logo from '../../assets/logo.png';

export default function LoginPage({ defaultMode = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, register, requestPasswordReset, checkVerificationStatus } = useAuth();
  const { addToast } = useToast();
  const { isDark, setTheme, toggleTheme, language, setLanguage } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  // Mode: 'login' or 'register'
  const [mode, setMode] = useState(() => {
    if (defaultMode) return defaultMode;
    return location.pathname === '/register' ? 'register' : 'login';
  });

  useEffect(() => {
    if (location.pathname === '/register') {
      setMode('register');
    } else if (location.pathname === '/login') {
      setMode('login');
    }
  }, [location.pathname]);

  const switchToMode = (newMode) => {
    setMode(newMode);
    setErrorMessage('');
    if (newMode === 'register' && location.pathname !== '/register') {
      navigate('/register');
    } else if (newMode === 'login' && location.pathname !== '/login') {
      navigate('/login');
    }
  };

  // Form states
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Verification progress state (shown after login when PENDING or REJECTED)
  const [verificationInfo, setVerificationInfo] = useState(null);
  const [pendingCredentials, setPendingCredentials] = useState(null);
  const [checkingStatus, setCheckingStatus] = useState(false);

  // Modals
  const [showForgotPasswordModal, setShowForgotPasswordModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetSentInfo, setResetSentInfo] = useState(null);
  const [resetError, setResetError] = useState('');

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setResetError('');
    if (!resetEmail.trim()) {
      setResetError(tr('Harap masukkan alamat email akun Anda.', 'Please enter your account email address.'));
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await requestPasswordReset(resetEmail.trim());
      setResetSubmitting(false);

      if (res && res.success) {
        setResetSentInfo({
          message: res.message,
          resetUrl: res.resetUrl,
          emailSent: res.emailSent,
          emailNotice: res.emailNotice,
        });
      } else {
        setResetError(res?.message || tr('Gagal memproses permohonan reset sandi.', 'Failed to process password reset request.'));
      }
    } catch (err) {
      setResetSubmitting(false);
      setResetError(tr('Kendala koneksi ke server dispatch.', 'Connection issue to dispatch server.'));
    }
  };

  // Registration Form State matching reference UI
  const [regData, setRegData] = useState({
    fullName: '',
    email: '',
    birthDate: '',
    gender: 'Laki-Laki',
    phone: '',
    password: '',
    confirmPassword: '',
    agreeTerms: false,
  });
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [birthDateFocused, setBirthDateFocused] = useState(false);

  // Password validation
  const pwdToCheck = mode === 'login' ? loginPassword : regData.password;
  const pwdValidation = useMemo(() => {
    return {
      minLen: pwdToCheck.length >= 8,
      hasUpper: /[A-Z]/.test(pwdToCheck),
      hasNumber: /[0-9]/.test(pwdToCheck),
    };
  }, [pwdToCheck]);

  // Handle Login Submit
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!loginEmail || !loginPassword) {
      setErrorMessage(tr('Harap isi alamat email operasional dan kata sandi site.', 'Please enter operational email address and site password.'));
      return;
    }

    setLoading(true);

    try {
      const res = await login(loginEmail, loginPassword);
      setLoading(false);

      if (res && res.success) {
        addToast(
          tr(
            `Otorisasi berhasil. Selamat datang, ${res.user.name} (${res.user.roleLabel || res.user.role})!`,
            `Authorization successful. Welcome, ${res.user.name} (${res.user.roleLabel || res.user.role})!`
          ),
          'success'
        );
        navigate('/');
      } else if (res?.isPendingApproval || res?.isRejectedApproval) {
        // Account registered and awaiting Super Admin approval or rejected with reason
        setPendingCredentials({ email: loginEmail, password: loginPassword });
        setVerificationInfo({
          status: res.verificationStatus || (res.isRejectedApproval ? 'REJECTED' : 'PENDING'),
          name: res.userName || loginEmail.split('@')[0],
          email: res.userEmail || loginEmail,
          createdAt: res.createdAt || null,
          approvedBy: res.approvedBy || null,
          approvedAt: res.approvedAt || null,
          rejectionReason: res.rejectionReason || null,
        });
        setMode('pending');
      } else {
        setErrorMessage(res?.message || tr('Email operasional atau kata sandi tidak valid.', 'Invalid operational email or password.'));
      }
    } catch (err) {
      setLoading(false);
      setErrorMessage(tr('Kendala koneksi ke server dispatch site. Silakan coba kembali.', 'Connection issue to site dispatch server. Please try again.'));
    }
  };

  const handleCheckVerificationStatus = async () => {
    if (!verificationInfo?.email || checkingStatus) return;
    setCheckingStatus(true);
    try {
      const res = await checkVerificationStatus(verificationInfo.email);
      if (res?.success) {
        const nextStatus = res.verificationStatus || 'PENDING';
        setVerificationInfo((prev) => ({
          ...prev,
          status: nextStatus,
          name: res.userName || prev?.name,
          createdAt: res.createdAt || prev?.createdAt,
          approvedBy: res.approvedBy || null,
          approvedAt: res.approvedAt || null,
          rejectionReason: res.rejectionReason || null,
        }));
        if (nextStatus === 'APPROVED') {
          addToast(
            tr('Akun Anda telah disetujui Super Admin! Silakan masuk ke Dashboard.', 'Your account has been approved by Super Admin! You can now enter the Dashboard.'),
            'success'
          );
        } else if (nextStatus === 'REJECTED') {
          addToast(
            tr('Pendaftaran akun Anda ditolak oleh Super Admin.', 'Your account registration was rejected by Super Admin.'),
            'error'
          );
        } else {
          addToast(
            tr('Status masih menunggu persetujuan Super Admin.', 'Status is still awaiting Super Admin approval.'),
            'info'
          );
        }
      } else {
        addToast(res?.message || tr('Gagal memeriksa status verifikasi.', 'Failed to check verification status.'), 'error');
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleEnterApprovedDashboard = async () => {
    if (pendingCredentials?.email && pendingCredentials?.password) {
      setLoading(true);
      try {
        const res = await login(pendingCredentials.email, pendingCredentials.password);
        if (res?.success) {
          addToast(
            tr(
              `Otorisasi berhasil. Selamat datang, ${res.user.name}!`,
              `Authorization successful. Welcome, ${res.user.name}!`
            ),
            'success'
          );
          navigate('/');
          return;
        }
      } finally {
        setLoading(false);
      }
    }
    setVerificationInfo(null);
    setPendingCredentials(null);
    switchToMode('login');
  };

  const handleReRegisterFromRejected = () => {
    if (!verificationInfo) return;
    setRegData((prev) => ({
      ...prev,
      fullName: verificationInfo.name || prev.fullName,
      email: verificationInfo.email || prev.email,
      password: '',
      confirmPassword: '',
      agreeTerms: false,
    }));
    setVerificationInfo(null);
    setPendingCredentials(null);
    switchToMode('register');
  };

  // Handle Register Submit
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!regData.fullName || !regData.email || !regData.password) {
      setErrorMessage(tr('Harap lengkapi nama lengkap, email, dan kata sandi.', 'Please complete full name, email, and password.'));
      return;
    }

    if (regData.password.length < 6) {
      setErrorMessage(tr('Kata sandi minimal 6 karakter.', 'Password must be at least 6 characters.'));
      return;
    }

    if (regData.password !== regData.confirmPassword) {
      setErrorMessage(tr('Kata sandi dan masukkan ulang kata sandi tidak cocok.', 'Password and confirmation password do not match.'));
      return;
    }

    if (!regData.agreeTerms) {
      setErrorMessage(tr('Anda harus menyetujui Ketentuan Layanan dan Kebijakan Privasi.', 'You must agree to the Terms of Service and Privacy Policy.'));
      return;
    }

    setLoading(true);

    try {
      const res = await register({
        name: regData.fullName,
        email: regData.email,
        phone: regData.phone ? `+62${regData.phone.replace(/^0+/, '')}` : '-',
        branch: 'Hub Gresik',
        birth_date: regData.birthDate || null,
        gender: regData.gender || 'Laki-laki',
        password: regData.password,
      });

      setLoading(false);

      if (res && res.success) {
        addToast(
          res.pendingApproval
            ? tr(
                'Pendaftaran berhasil! Silakan masuk kembali untuk memantau progres verifikasi Super Admin.',
                'Registration successful! Please sign in again to track Super Admin verification progress.'
              )
            : tr('Pendaftaran berhasil! Akun Anda telah aktif.', 'Registration successful! Your account is now active.'),
          'success'
        );
        setLoginEmail(regData.email);
        setLoginPassword('');
        switchToMode('login');
      } else {
        setErrorMessage(res?.message || tr('Pengajuan registrasi gagal.', 'Registration submission failed.'));
      }
    } catch (err) {
      setLoading(false);
      setErrorMessage(tr('Gagal menghubungi node dispatch. Silakan coba kembali.', 'Failed to reach dispatch node. Please try again.'));
    }
  };

  // Top-Right Corner Theme & Language Toggle Controller (Pojok Kanan Atas)
  const topThemeToggle = (
    <div className="flex items-center gap-2 select-none">
      <div
        className={`inline-flex items-center p-1 rounded-full border shadow-2xl backdrop-blur-xl transition-all duration-300 ${isDark
          ? 'bg-[#0B1019]/90 border-[#1E2D44] shadow-black/50'
          : 'bg-white/95 border-slate-300 shadow-slate-200/80'
          }`}
        role="group"
        aria-label={tr('Pilih Bahasa', 'Select Language')}
      >
        <button
          type="button"
          onClick={() => setLanguage('id')}
          className={`px-2.5 py-1.5 rounded-full text-[11px] font-mono font-bold transition-all cursor-pointer ${language === 'id'
            ? 'bg-[#F4511E] text-white shadow-sm'
            : isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          title="Bahasa Indonesia"
        >
          ID
        </button>
        <button
          type="button"
          onClick={() => setLanguage('en')}
          className={`px-2.5 py-1.5 rounded-full text-[11px] font-mono font-bold transition-all cursor-pointer ${language === 'en'
            ? 'bg-[#F4511E] text-white shadow-sm'
            : isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          title="English"
        >
          EN
        </button>
      </div>

      <div
        className={`inline-flex items-center p-1 rounded-full border shadow-2xl backdrop-blur-xl transition-all duration-300 ${isDark
          ? 'bg-[#0B1019]/90 border-[#1E2D44] shadow-black/50'
          : 'bg-white/95 border-slate-300 shadow-slate-200/80'
          }`}
        role="group"
        aria-label={tr('Pilih Mode Tema Tampilan', 'Select Display Theme Mode')}
      >
        {/* Tombol Terang (Light Mode) */}
        <button
          type="button"
          onClick={() => {
            if (isDark) {
              setTheme('light');
              addToast(tr('Beralih ke Mode Terang (Light Mode)', 'Switched to Light Mode'), 'info');
            }
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono font-bold transition-all cursor-pointer ${!isDark
            ? 'bg-amber-500 text-white shadow-sm'
            : 'text-neutral-400 hover:text-white'
            }`}
          title={tr('Aktifkan Mode Terang', 'Enable Light Mode')}
        >
          <Sun className="w-3.5 h-3.5" />
          <span>{tr('Terang', 'Light')}</span>
        </button>

        {/* Tombol Gelap (Dark Mode) */}
        <button
          type="button"
          onClick={() => {
            if (!isDark) {
              setTheme('dark');
              addToast(tr('Beralih ke Mode Gelap (Dark Mode)', 'Switched to Dark Mode'), 'info');
            }
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono font-bold transition-all cursor-pointer ${isDark
            ? 'bg-[#F4511E] text-white shadow-sm shadow-[#F4511E]/40'
            : 'text-slate-600 hover:text-slate-900'
            }`}
          title={tr('Aktifkan Mode Gelap', 'Enable Dark Mode')}
        >
          <Moon className="w-3.5 h-3.5" />
          <span>{tr('Gelap', 'Dark')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={`h-screen w-full overflow-y-auto overflow-x-hidden custom-scrollbar transition-colors selection:bg-[#F4511E] selection:text-white font-sans ${
        isDark ? 'bg-[#0E1012] text-white' : 'bg-slate-100 text-slate-900'
      }`}
    >
      <div className="min-h-full w-full flex flex-col relative">
        {topThemeToggle && (
          <div className="w-full flex justify-end px-4 pt-3 sm:p-0 sm:w-auto sm:absolute sm:top-4 sm:right-4 z-20 shrink-0">
            {topThemeToggle}
          </div>
        )}
        <div
          className={`w-full flex-1 flex flex-col justify-center px-4 sm:px-6 relative ${
            mode === 'register' ? 'py-4 sm:py-5' : 'py-6 sm:py-8'
          }`}
        >
        {/* ======================================================== */}
        {/* VERIFICATION PROGRESS / REJECTION: Full standalone page   */}
        {/* ======================================================== */}
        {mode === 'pending' && verificationInfo ? (() => {
          const vStatus = String(verificationInfo.status || 'PENDING').toUpperCase();
          const isApproved = vStatus === 'APPROVED';
          const isRejected = vStatus === 'REJECTED';
          const isPending = !isApproved && !isRejected;
          const progressPct = isApproved ? 100 : 33;
          const formattedDate = verificationInfo.createdAt
            ? new Date(verificationInfo.createdAt).toLocaleDateString(language === 'en' ? 'en-GB' : 'id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : new Date().toLocaleDateString(language === 'en' ? 'en-GB' : 'id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              });

          return (
            <main className="w-full max-w-[540px] mx-auto flex flex-col items-center">
              <motion.div
                key="pending-page"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: 'easeOut' }}
                className={`w-full rounded-2xl sm:rounded-3xl border p-6 sm:p-7 shadow-2xl backdrop-blur-xl relative overflow-hidden ${isDark
                  ? 'border-[#1E2D44]/90 bg-gradient-to-b from-[#0D1522]/94 via-[#090E17]/95 to-[#060911]/97 text-neutral-200'
                  : 'border-slate-200/90 bg-white/95 text-slate-800'
                  }`}
              >
                {/* Top Accent Bar */}
                <div
                  className={`absolute top-0 left-0 right-0 h-1 ${
                    isApproved
                      ? 'bg-emerald-500'
                      : isRejected
                        ? 'bg-rose-500'
                        : 'bg-[#F4511E]'
                  }`}
                />

                {/* Top Header: Status Icon + Lock Badge + Email Pill */}
                <div className="flex flex-wrap items-start justify-between gap-3 mb-5 pt-1">
                  <div className="flex items-center gap-3">
                    <div
                      className={`relative w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                        isApproved
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                          : isRejected
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                            : 'bg-[#F4511E]/15 border-[#F4511E]/40 text-[#F4511E]'
                      }`}
                    >
                      {isApproved ? (
                        <CheckCircle2 className="w-6 h-6" />
                      ) : isRejected ? (
                        <XCircle className="w-6 h-6" />
                      ) : (
                        <Lock className="w-6 h-6" />
                      )}
                      <span
                        className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ${
                          isApproved ? 'bg-emerald-400' : isRejected ? 'bg-rose-400' : 'bg-[#F4511E] animate-pulse'
                        }`}
                      />
                    </div>

                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border mb-1 ${
                          isApproved
                            ? isDark
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : isRejected
                              ? isDark
                                ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                : 'bg-rose-50 border-rose-200 text-rose-700'
                              : isDark
                                ? 'bg-[#F4511E]/15 border-[#F4511E]/35 text-[#FF8A65]'
                                : 'bg-orange-50 border-orange-200 text-[#D84315]'
                        }`}
                      >
                        <Lock className="w-2.5 h-2.5" />
                        {isApproved
                          ? tr('AKSES DISETUJUI', 'ACCESS APPROVED')
                          : isRejected
                            ? tr('PENDAFTARAN DITOLAK', 'REGISTRATION REJECTED')
                            : tr('AKSES TERKUNCI SEMENTARA', 'ACCESS TEMPORARILY LOCKED')}
                      </span>
                      <h2 className={`text-lg sm:text-xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {isApproved
                          ? tr('Verifikasi Selesai', 'Verification Complete')
                          : isRejected
                            ? tr('Verifikasi Ditolak Super Admin', 'Rejected by Super Admin')
                            : tr('Menunggu Verifikasi Super Admin', 'Pending Super Admin Verification')}
                      </h2>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono truncate max-w-full ${
                      isDark ? 'bg-[#121923] border-[#253245] text-neutral-300' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                    title={verificationInfo.email}
                  >
                    {verificationInfo.email}
                  </span>
                </div>

                {/* System Notice Banner */}
                <div
                  className={`w-full rounded-xl border p-3.5 flex items-start gap-3 text-xs mb-4 ${
                    isApproved
                      ? isDark
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : isRejected
                        ? isDark
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                        : isDark
                          ? 'bg-[#111D2D] border-[#253B59] text-sky-200/90'
                          : 'bg-sky-50 border-sky-200 text-sky-900'
                  }`}
                >
                  {isRejected ? (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  ) : isApproved ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                  ) : (
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
                  )}
                  <div className="space-y-1">
                    <div className="font-bold">
                      {isRejected
                        ? tr('Pemberitahuan Penolakan:', 'Rejection Notice:')
                        : isApproved
                          ? tr('Akun Anda Sudah Aktif:', 'Your Account is Now Active:')
                          : tr('Pemberitahuan Sistem:', 'System Notice:')}
                    </div>
                    <p className="leading-relaxed opacity-90">
                      {isApproved
                        ? tr(
                            'Akun Admin Anda telah diverifikasi dan disetujui oleh Super Admin. Seluruh fitur Control Center kini dapat diakses.',
                            'Your Admin account has been verified and approved by the Super Admin. All Control Center features are now unlocked.'
                          )
                        : isRejected
                          ? tr(
                              'Permohonan pendaftaran akun Admin Anda ditolak oleh Super Admin. Silakan tinjau alasan di bawah atau ajukan pendaftaran ulang.',
                              'Your Admin account registration request was rejected by the Super Admin. Please review the reason below or submit a new registration.'
                            )
                          : tr(
                              'Akun Anda sedang menunggu verifikasi oleh Super Admin PT BAS. Akses aplikasi dikunci sementara hingga pendaftaran disetujui.',
                              'Your account is awaiting verification by the PT BAS Super Admin. Application access is temporarily locked until your registration is approved.'
                            )}
                    </p>
                  </div>
                </div>

                {/* Progress Bar Card */}
                <div
                  className={`rounded-xl border p-3.5 mb-4 ${
                    isDark ? 'bg-[#0C121C] border-[#1E2B3E]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className={isDark ? 'text-neutral-300' : 'text-slate-700'}>
                      {tr('Progres Verifikasi:', 'Verification Progress:')}{' '}
                      <span className="font-semibold opacity-80">({verificationInfo.name})</span>
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        isApproved ? 'text-emerald-400' : isRejected ? 'text-rose-400' : 'text-[#F4511E]'
                      }`}
                    >
                      {progressPct}%
                    </span>
                  </div>
                  <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-[#192333]' : 'bg-slate-200'}`}>
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isApproved ? 'bg-emerald-500' : isRejected ? 'bg-rose-500' : 'bg-[#F4511E]'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* 3-Step Checklist */}
                <div className="space-y-2.5 mb-4">
                  <div className={`text-[10px] font-mono font-bold uppercase tracking-wider ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                    {tr('TAHAPAN VERIFIKASI AKUN', 'REQUIRED VERIFICATION STEPS')}
                  </div>

                  {/* Step 1: Registration (Always Done) */}
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                      isDark ? 'bg-[#0D141E] border-[#1E2B3E]' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {tr('Pendaftaran Akun Admin', 'Self Account Registration')}
                        </div>
                        <div className={`text-[11px] font-mono truncate ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                          {verificationInfo.email} • {formattedDate}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                      {tr('Selesai', 'Done')}
                    </span>
                  </div>

                  {/* Step 2: Super Admin Verification & Approval */}
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                      isApproved
                        ? isDark
                          ? 'bg-emerald-950/20 border-emerald-500/40'
                          : 'bg-emerald-50/70 border-emerald-300'
                        : isRejected
                          ? isDark
                            ? 'bg-rose-950/25 border-rose-500/45'
                            : 'bg-rose-50 border-rose-300'
                          : isDark
                            ? 'bg-[#121D2D] border-[#F4511E]/50'
                            : 'bg-orange-50/70 border-orange-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                            isApproved
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                              : isRejected
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                                : 'bg-[#F4511E]/15 border-[#F4511E]/40 text-[#F4511E]'
                          }`}
                        >
                          {isApproved ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : isRejected ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 animate-pulse" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {tr('Verifikasi & Persetujuan Super Admin', 'Super Admin Verification & Approval')}
                          </div>
                          <div className={`text-[11px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {isApproved
                              ? tr(
                                  `Disetujui oleh ${verificationInfo.approvedBy || 'Super Admin'}${verificationInfo.approvedAt ? ` (${verificationInfo.approvedAt})` : ''}`,
                                  `Approved by ${verificationInfo.approvedBy || 'Super Admin'}${verificationInfo.approvedAt ? ` (${verificationInfo.approvedAt})` : ''}`
                                )
                              : isRejected
                                ? tr(
                                    `Ditolak oleh ${verificationInfo.approvedBy || 'Super Admin'}${verificationInfo.approvedAt ? ` (${verificationInfo.approvedAt})` : ''}`,
                                    `Rejected by ${verificationInfo.approvedBy || 'Super Admin'}${verificationInfo.approvedAt ? ` (${verificationInfo.approvedAt})` : ''}`
                                  )
                                : tr('Menunggu peninjauan dan persetujuan oleh Super Admin.', 'Awaiting review and approval by Super Admin.')}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border shrink-0 whitespace-nowrap ${
                          isApproved
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : isRejected
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/35'
                              : 'bg-[#F4511E]/15 text-[#FF8A65] border-[#F4511E]/35'
                        }`}
                      >
                        {isApproved
                          ? tr('Disetujui', 'Approved')
                          : isRejected
                            ? tr('Ditolak', 'Rejected')
                            : tr('Menunggu Super Admin', 'Pending Super Admin')}
                      </span>
                    </div>

                    {/* Rejection Reason Box */}
                    {isRejected && (
                      <div
                        className={`mt-2.5 pt-2.5 border-t ${
                          isDark ? 'border-rose-500/25' : 'border-rose-200'
                        }`}
                      >
                        <div className={`text-[10px] font-mono font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>
                          {tr('Alasan Penolakan dari Super Admin:', 'Rejection Reason from Super Admin:')}
                        </div>
                        <p
                          className={`text-xs rounded-lg p-2.5 border whitespace-pre-wrap break-words ${
                            isDark
                              ? 'bg-rose-950/40 border-rose-500/25 text-rose-100'
                              : 'bg-white border-rose-200 text-rose-900'
                          }`}
                        >
                          {verificationInfo.rejectionReason || tr('Tidak ada catatan alasan spesifik.', 'No specific reason provided.')}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Step 3: Control Center Access */}
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                      isApproved
                        ? isDark
                          ? 'bg-emerald-950/15 border-emerald-500/35'
                          : 'bg-emerald-50/60 border-emerald-200'
                        : isDark
                          ? 'bg-[#0D141E]/60 border-[#1E2B3E]/70 opacity-75'
                          : 'bg-slate-50 border-slate-200 opacity-80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                          isApproved
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                            : isDark
                              ? 'bg-neutral-800 border-neutral-700 text-neutral-400'
                              : 'bg-slate-200 border-slate-300 text-slate-500'
                        }`}
                      >
                        {isApproved ? <ShieldCheck className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {tr('Akses Sistem Control Center', 'Control Center Feature Access')}
                        </div>
                        <div className={`text-[11px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                          {isApproved
                            ? tr('Akses fitur operasional PT BAS telah dibuka.', 'Access to PT BAS operational features is now unlocked.')
                            : tr('Otomatis terbuka setelah persetujuan Super Admin selesai.', 'Automatically unlocked after Super Admin approval is complete.')}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border shrink-0 ${
                        isApproved
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : isDark
                            ? 'bg-neutral-800 text-neutral-400 border-neutral-700'
                            : 'bg-slate-200 text-slate-600 border-slate-300'
                      }`}
                    >
                      {isApproved ? tr('Terbuka', 'Unlocked') : tr('Terkunci', 'Locked')}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                  {isPending && (
                    <button
                      type="button"
                      onClick={handleCheckVerificationStatus}
                      disabled={checkingStatus}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-[#F4511E] hover:bg-[#E64A19] disabled:opacity-60 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-[#F4511E]/25"
                    >
                      <RefreshCw className={`w-4 h-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                      <span>{checkingStatus ? tr('Memeriksa...', 'Checking...') : tr('Periksa Status', 'Check Status')}</span>
                    </button>
                  )}

                  {isApproved && (
                    <button
                      type="button"
                      onClick={handleEnterApprovedDashboard}
                      disabled={loading}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>{tr('Masuk ke Dashboard', 'Enter Dashboard')}</span>
                    </button>
                  )}

                  {isRejected && (
                    <button
                      type="button"
                      onClick={handleReRegisterFromRejected}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-[#F4511E] hover:bg-[#E64A19] text-white font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-[#F4511E]/25"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>{tr('Daftar Ulang', 'Re-Register')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setVerificationInfo(null);
                      setPendingCredentials(null);
                      switchToMode('login');
                    }}
                    className={`py-2.5 px-4 rounded-xl border font-semibold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      isDark
                        ? 'border-[#2B3749] text-neutral-300 hover:text-white hover:bg-[#161F2D]'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{tr('Kembali ke Login', 'Back to Login')}</span>
                  </button>
                </div>

                <p className={`text-center text-[11px] mt-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                  {tr(
                    'Hubungi Super Admin atau tim IT PT BAS untuk mempercepat proses verifikasi.',
                    'Contact the Super Admin or PT BAS IT team to expedite verification.'
                  )}
                </p>
              </motion.div>

              {/* Footer */}
              <div className={`text-center text-[11px] font-sans tracking-wide mt-4 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                © {new Date().getFullYear()} PT Bintang Andalan Semesta • Dispatch &amp; Logistics
              </div>
            </main>
          );
        })() : (
          <main className="w-full max-w-[430px] mx-auto flex flex-col items-center">
            {/* Brand Logo & System Header */}
            <div className={`flex flex-col items-center text-center ${mode === 'register' ? 'mb-3' : 'mb-5'}`}>
              <div className={`rounded-2xl backdrop-blur-md border shadow-xl flex items-center justify-center transition-colors ${
                mode === 'register' ? 'w-12 h-12 p-2 mb-2' : 'w-16 h-16 p-2.5 mb-3'
              } ${isDark ? 'bg-black/30 border-white/10 shadow-black/50' : 'bg-white/80 border-slate-200 shadow-slate-200/50'
                }`}>
                <img src={logo} alt="PT BAS Logo" className="w-full h-full object-contain drop-shadow" />
              </div>
              <h2 className={`font-black tracking-wider font-mono uppercase ${mode === 'register' ? 'text-base' : 'text-lg'} ${isDark ? 'text-white' : 'text-slate-900'}`}>
                PT Bintang Andalan Semesta
              </h2>
              <p className={`text-[11px] sm:text-xs font-mono tracking-widest uppercase ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                Control Center Dispatch
              </p>
            </div>

            {/* ======================================================== */}
            {/* MAIN AUTH CARD: AUTENTIKASI PENGGUNA / REGISTRASI        */}
            {/* ======================================================== */}
            <div
              className={`w-full rounded-2xl sm:rounded-3xl border shadow-2xl backdrop-blur-xl relative mb-3 transition-colors ${
                mode === 'register' ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
              } ${isDark
                ? 'border-[#1E2D44]/90 bg-gradient-to-b from-[#0D1522]/92 via-[#090E17]/92 to-[#060911]/95 text-neutral-200'
                : 'border-slate-200/90 bg-white/95 text-slate-800 shadow-slate-200/60'
                }`}
            >
              {/* Card Top Glow Accent */}
              <div className="absolute top-0 left-1/4 right-1/4 h-[2px] bg-gradient-to-r from-transparent via-[#F4511E] to-transparent shadow-[0_0_12px_#F4511E]" />

              {/* Mode Switcher Tabs: Login / Register */}
              <div
                className={`grid grid-cols-2 p-1 rounded-xl border ${mode === 'register' ? 'mb-3.5' : 'mb-4.5'} ${isDark ? 'bg-[#060A12] border-[#182336]' : 'bg-slate-100 border-slate-200'
                  }`}
              >
                <button
                  type="button"
                  onClick={() => switchToMode('login')}
                  className={`py-2 text-xs font-mono font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${mode === 'login'
                    ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/30'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchToMode('register')}
                  className={`py-2 text-xs font-mono font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${mode === 'register'
                    ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/30'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Register</span>
                </button>
              </div>

              {/* Header Row: Title & Subtitle */}
              {mode === 'login' ? (
                <div className="mb-5">
                  <h1 className={`text-xl sm:text-2xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Login
                  </h1>
                  <p className={`text-xs mt-1 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                    {tr('Masuk ke sistem operasional dispatch', 'Sign in to the dispatch operations system')}
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-3 mb-3.5">
                  <button
                    type="button"
                    onClick={() => switchToMode('login')}
                    className="w-9 h-9 rounded-full bg-[#F4511E] hover:bg-[#D84315] flex items-center justify-center text-white shadow-md shadow-[#F4511E]/30 transition-transform active:scale-95 cursor-pointer shrink-0"
                    title={tr('Kembali ke Login', 'Back to Login')}
                    aria-label={tr('Kembali ke Login', 'Back to Login')}
                  >
                    <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
                  </button>
                  <div>
                    <h1 className={`text-xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      Register
                    </h1>
                    <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                      {tr('Mohon masukkan profil akun Anda', 'Please enter your account profile')}
                    </p>
                  </div>
                </div>
              )}

              {/* Error Message Banner */}
              {errorMessage && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{errorMessage}</span>
                </motion.div>
              )}

              {/* ---------------------------------------------------- */}
              {/* MODE 1: LOGIN FORM                                   */}
              {/* ---------------------------------------------------- */}
              {mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  {/* Field 1: EMAIL OPERASIONAL */}
                  <div className="space-y-1.5">
                    <label className={`block text-[11px] font-mono font-bold uppercase tracking-wider ${isDark ? 'text-neutral-200' : 'text-slate-700'}`}>
                      {tr('EMAIL OPERASIONAL', 'OPERATIONAL EMAIL')}
                    </label>

                    <div className="portal-input-box rounded-xl px-3.5 py-3 flex items-center gap-3">
                      <Mail className="w-4 h-4 text-[#F4511E] shrink-0" />
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="user@ptbas.co.id"
                        autoComplete="username"
                        className={`w-full bg-transparent text-xs sm:text-sm outline-none font-mono ${isDark
                          ? 'text-white placeholder:text-neutral-600'
                          : 'text-slate-900 placeholder:text-slate-400'
                          }`}
                      />
                    </div>
                  </div>

                  {/* Field 2: KATA SANDI */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <label className={`font-bold uppercase tracking-wider ${isDark ? 'text-neutral-200' : 'text-slate-700'}`}>
                        {tr('KATA SANDI', 'PASSWORD')}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(loginEmail || '');
                          setResetSentInfo(null);
                          setResetError('');
                          setShowForgotPasswordModal(true);
                        }}
                        className="text-[#F4511E] hover:text-[#FB8C00] font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        {tr('Lupa Sandi?', 'Forgot Password?')}
                      </button>
                    </div>

                    <div className="portal-input-box rounded-xl px-3.5 py-3 flex items-center gap-3">
                      <Lock className="w-4 h-4 text-[#F4511E] shrink-0" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder={tr('Masukkan kata sandi site', 'Enter site password')}
                        autoComplete="current-password"
                        className={`w-full bg-transparent text-xs sm:text-sm outline-none font-mono ${isDark
                          ? 'text-white placeholder:text-neutral-500'
                          : 'text-slate-900 placeholder:text-slate-400'
                          }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className={`transition-colors cursor-pointer ${isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                          }`}
                        title={showPassword ? tr('Sembunyikan sandi', 'Hide password') : tr('Tampilkan sandi', 'Show password')}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Checkbox: Ingat sesi perangkat ini */}
                  <div className="flex items-center justify-between text-xs pt-2 pb-1">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberSession}
                        onChange={(e) => setRememberSession(e.target.checked)}
                        className="cursor-pointer"
                      />
                      <span className={`text-xs font-medium ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                        {tr('Ingat sesi perangkat ini', 'Remember this device session')}
                      </span>
                    </label>
                  </div>

                  {/* Primary Action Button: Masuk ke Sistem */}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 px-4 rounded-xl portal-btn-primary flex items-center justify-center gap-2.5 text-xs sm:text-sm font-black tracking-wide uppercase cursor-pointer disabled:opacity-50 transition-all shadow-[0_4px_22px_rgba(244,81,30,0.45)]"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-white" />
                        <span>{tr('MEMVERIFIKASI KREDENSIAL...', 'VERIFYING CREDENTIALS...')}</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4 text-white" />
                        <span className="font-bold tracking-wider">{tr('Masuk ke Sistem', 'Sign In to System')}</span>
                        <ArrowRight className="w-4 h-4 text-white" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                /* ---------------------------------------------------- */
                /* MODE 2: REGISTRATION FORM                            */
                /* ---------------------------------------------------- */
                <form onSubmit={handleRegisterSubmit} className="space-y-2.5">
                  {/* 1. Nama Lengkap */}
                  <div className="portal-input-box rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                    <User className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type="text"
                      required
                      value={regData.fullName}
                      onChange={(e) => setRegData({ ...regData, fullName: e.target.value })}
                      placeholder={tr('Nama Lengkap', 'Full Name')}
                      className={`w-full bg-transparent text-sm outline-none ${isDark ? 'text-white placeholder:text-neutral-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                  </div>

                  {/* 2. Alamat Email */}
                  <div className="portal-input-box rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                    <Mail className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type="email"
                      required
                      value={regData.email}
                      onChange={(e) => setRegData({ ...regData, email: e.target.value })}
                      placeholder={tr('Alamat Email', 'Email Address')}
                      className={`w-full bg-transparent text-sm outline-none ${isDark ? 'text-white placeholder:text-neutral-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                  </div>

                  {/* 3. Tanggal Lahir */}
                  <div className="portal-input-box rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                    <Calendar className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type={birthDateFocused || regData.birthDate ? 'date' : 'text'}
                      onFocus={() => setBirthDateFocused(true)}
                      onBlur={() => setBirthDateFocused(false)}
                      value={regData.birthDate}
                      onChange={(e) => setRegData({ ...regData, birthDate: e.target.value })}
                      placeholder={tr('Tanggal Lahir', 'Date of Birth')}
                      className={`w-full bg-transparent text-sm outline-none ${isDark ? 'text-white placeholder:text-neutral-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                  </div>

                  {/* 4. Jenis Kelamin */}
                  <div className="pt-1.5">
                    <div
                      className={`relative rounded-xl border px-3.5 py-2.5 transition-colors ${isDark
                        ? 'border-[#222E42] bg-[#060A12]'
                        : 'border-slate-300 bg-white'
                        }`}
                    >
                      <span
                        className={`absolute -top-2.5 left-3 px-1.5 text-[11px] font-semibold text-[#F4511E] rounded ${isDark ? 'bg-[#0B1019]' : 'bg-white'
                          }`}
                      >
                        {tr('Jenis Kelamin', 'Gender')}
                      </span>

                      <div className="flex items-center gap-8">
                        {/* Option: Laki-Laki */}
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="radio"
                            name="gender"
                            value="Laki-Laki"
                            checked={regData.gender === 'Laki-Laki'}
                            onChange={() => setRegData({ ...regData, gender: 'Laki-Laki' })}
                            className="sr-only"
                          />
                          <div
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all ${regData.gender === 'Laki-Laki'
                              ? 'border-[#F4511E]'
                              : isDark
                                ? 'border-neutral-600'
                                : 'border-slate-400'
                              }`}
                          >
                            {regData.gender === 'Laki-Laki' && (
                              <div className="w-2 h-2 rounded-full bg-[#F4511E]" />
                            )}
                          </div>
                          <span className={`text-sm font-medium ${isDark ? 'text-white' : 'text-slate-800'}`}>
                            {tr('Laki-Laki', 'Male')}
                          </span>
                        </label>

                        {/* Option: Perempuan */}
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="radio"
                            name="gender"
                            value="Perempuan"
                            checked={regData.gender === 'Perempuan'}
                            onChange={() => setRegData({ ...regData, gender: 'Perempuan' })}
                            className="sr-only"
                          />
                          <div
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all ${regData.gender === 'Perempuan'
                              ? 'border-[#F4511E]'
                              : isDark
                                ? 'border-neutral-600'
                                : 'border-slate-400'
                              }`}
                          >
                            {regData.gender === 'Perempuan' && (
                              <div className="w-2 h-2 rounded-full bg-[#F4511E]" />
                            )}
                          </div>
                          <span className={`text-sm font-medium ${isDark ? 'text-white' : 'text-slate-800'}`}>
                            {tr('Perempuan', 'Female')}
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* 5. Nomor Telepon (tanpa +62 atau 0) */}
                  <div className="portal-input-box rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                    <Phone className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type="tel"
                      value={regData.phone}
                      onChange={(e) => setRegData({ ...regData, phone: e.target.value.replace(/[^0-9]/g, '') })}
                      placeholder={tr('Nomor Telepon (tanpa +62 atau 0)', 'Phone Number (without +62 or 0)')}
                      className={`w-full bg-transparent text-sm outline-none font-mono ${isDark ? 'text-white placeholder:text-neutral-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                  </div>

                  {/* 6. Kata Sandi */}
                  <div className="portal-input-box rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                    <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      value={regData.password}
                      onChange={(e) => setRegData({ ...regData, password: e.target.value })}
                      placeholder={tr('Kata Sandi', 'Password')}
                      className={`w-full bg-transparent text-sm outline-none ${isDark ? 'text-white placeholder:text-neutral-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="cursor-pointer text-[#F4511E] hover:text-[#FF7043] transition-colors shrink-0"
                      title={showRegPassword ? tr('Sembunyikan kata sandi', 'Hide password') : tr('Tampilkan kata sandi', 'Show password')}
                    >
                      {showRegPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* 7. Masukkan Ulang Kata Sandi */}
                  <div className="portal-input-box rounded-xl px-3.5 py-2.5 flex items-center gap-3">
                    <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
                    <input
                      type={showRegConfirmPassword ? 'text' : 'password'}
                      required
                      value={regData.confirmPassword}
                      onChange={(e) => setRegData({ ...regData, confirmPassword: e.target.value })}
                      placeholder={tr('Masukkan Ulang Kata Sandi', 'Repeat Password')}
                      className={`w-full bg-transparent text-sm outline-none ${isDark ? 'text-white placeholder:text-neutral-500' : 'text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                      className="cursor-pointer text-[#F4511E] hover:text-[#FF7043] transition-colors shrink-0"
                      title={showRegConfirmPassword ? tr('Sembunyikan kata sandi', 'Hide password') : tr('Tampilkan kata sandi', 'Show password')}
                    >
                      {showRegConfirmPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Checkbox Ketentuan Layanan */}
                  <label className="flex items-start gap-2.5 cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      required
                      checked={regData.agreeTerms}
                      onChange={(e) => setRegData({ ...regData, agreeTerms: e.target.checked })}
                      className="cursor-pointer shrink-0 mt-0.5"
                    />
                    <span className={`text-xs leading-relaxed ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                      {tr('Saya setuju dengan Ketentuan Layanan dan Kebijakan Privasi', 'I agree to the Terms of Service and Privacy Policy')}
                    </span>
                  </label>

                  {/* 10. Submit Button: DAFTAR */}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full mt-1 py-3 px-4 rounded-xl bg-[#F4511E] hover:bg-[#D84315] active:scale-[0.99] text-white font-bold tracking-wider text-sm uppercase shadow-lg shadow-[#F4511E]/30 cursor-pointer disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-white" />
                        <span>{tr('MEMPROSES PENDAFTARAN...', 'PROCESSING REGISTRATION...')}</span>
                      </>
                    ) : (
                      <span>{tr('DAFTAR', 'REGISTER')}</span>
                    )}
                  </button>
                </form>
              )}
            </div>

            {/* ======================================================== */}
            {/* REGISTER / LOGIN SWITCH LINK                             */}
            {/* ======================================================== */}
            <div className={`text-center text-xs font-sans ${mode === 'register' ? 'mb-2' : 'mb-4'} ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
              {mode === 'login' ? (
                <>
                  <span>{tr('Belum memiliki akun? ', "Don't have an account? ")}</span>
                  <button
                    type="button"
                    onClick={() => switchToMode('register')}
                    className="text-[#F4511E] font-bold hover:underline cursor-pointer transition-colors"
                  >
                    {tr('Register Akun Baru', 'Register New Account')}
                  </button>
                </>
              ) : (
                <>
                  <span>{tr('Sudah memiliki akun? ', 'Already have an account? ')}</span>
                  <button
                    type="button"
                    onClick={() => switchToMode('login')}
                    className="text-[#F4511E] font-bold hover:underline cursor-pointer transition-colors"
                  >
                    {tr('Login ke Akun Anda', 'Log In to Your Account')}
                  </button>
                </>
              )}
            </div>

            {/* ======================================================== */}
            {/* SYSTEM FOOTER                                            */}
            {/* ======================================================== */}
            <div className={`text-center text-[11px] font-sans tracking-wide ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
              © {new Date().getFullYear()} PT Bintang Andalan Semesta • Dispatch & Logistics
            </div>
          </main>
        )}

        {/* ======================================================== */}
        {/* MODAL: RESET KATA SANDI VIA GMAIL (OPSI B)               */}
        {/* ======================================================== */}
        <AnimatePresence>
          {showForgotPasswordModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden font-sans transition-colors ${isDark
                  ? 'bg-[#0B0F19] border-[#22314A] text-neutral-200'
                  : 'bg-white border-slate-200 text-slate-800'
                  }`}
              >
                {/* Header */}
                <div
                  className={`p-4 border-b flex items-center justify-between ${isDark ? 'bg-[#080C14] border-[#182336]' : 'bg-slate-50 border-slate-200'
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-[#F4511E]" />
                    <span
                      className={`text-xs font-bold uppercase tracking-wider font-mono ${isDark ? 'text-white' : 'text-slate-900'
                        }`}
                    >
                      {tr('Reset Kata Sandi via Gmail (Opsi B)', 'Password Reset via Gmail (Option B)')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowForgotPasswordModal(false)}
                    className={`p-1 rounded transition-colors cursor-pointer ${isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-slate-400 hover:text-slate-700'
                      }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Content */}
                <div className="p-5 space-y-4 text-xs">
                  {!resetSentInfo ? (
                    <form onSubmit={handleForgotSubmit} className="space-y-4">
                      <p
                        className={`leading-relaxed ${isDark ? 'text-neutral-300' : 'text-slate-600'
                          }`}
                      >
                        {language === 'en' ? (
                          <>
                            Enter the Gmail address registered to your account. A dedicated verification token link
                            (valid for <strong>15 minutes</strong>) will be sent to your Gmail inbox
                            to set a new password.
                          </>
                        ) : (
                          <>
                            Masukkan alamat Gmail yang terdaftar pada akun Anda. Tautan token verifikasi
                            khusus (berlaku <strong>15 menit</strong>) akan dikirimkan ke kotak masuk Gmail Anda
                            untuk mengatur ulang kata sandi baru.
                          </>
                        )}
                      </p>

                      {resetError && (
                        <div
                          className={`p-3 rounded-xl border flex items-center gap-2 text-xs ${isDark
                            ? 'bg-red-950/40 border-red-800/50 text-red-300'
                            : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                        >
                          <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                          <span>{resetError}</span>
                        </div>
                      )}

                      <div>
                        <label
                          className={`block text-[11px] font-bold uppercase tracking-wider mb-1 font-mono ${isDark ? 'text-neutral-300' : 'text-slate-700'
                            }`}
                        >
                          {tr('Email Gmail Terdaftar', 'Registered Gmail Address')}
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 absolute left-3 top-3 text-neutral-400 pointer-events-none" />
                          <input
                            type="email"
                            required
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder={tr('Contoh: superadmin@ptbas.co.id', 'e.g.: superadmin@ptbas.co.id')}
                            className={`w-full text-xs pl-9 pr-3 py-2.5 rounded-xl border transition-colors outline-none focus:ring-1 focus:ring-[#F4511E] ${isDark
                              ? 'bg-[#121824] border-[#22314A] text-white placeholder-neutral-500 focus:border-[#F4511E]'
                              : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-[#F4511E]'
                              }`}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={resetSubmitting}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#F4511E] hover:bg-[#d84315] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
                      >
                        {resetSubmitting ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>{tr('Mengirim Tautan ke Gmail...', 'Sending Link to Gmail...')}</span>
                          </>
                        ) : (
                          <>
                            <Mail className="w-4 h-4" />
                            <span>{tr('Kirim Tautan Reset Password', 'Send Password Reset Link')}</span>
                          </>
                        )}
                      </button>

                      {/* Subtle Help note */}
                      <div
                        className={`pt-3 border-t text-[11px] leading-relaxed ${isDark ? 'border-[#192436] text-neutral-400' : 'border-slate-200 text-slate-500'
                          }`}
                      >
                        <div className="font-semibold text-[#F4511E] mb-0.5">{tr('Bantuan Lapangan Tambang:', 'Mining Field Support:')}</div>
                        {tr('Radio Dispatch:', 'Radio Dispatch:')} <strong>CH 09 / 148.550 MHz</strong> | {tr('Hotline Supervisor:', 'Supervisor Hotline:')}{' '}
                        <strong>+62 811-5409-8821</strong>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-4 py-2">
                      <div className="text-center space-y-2">
                        <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center">
                          <CheckCircle2 className="w-7 h-7" />
                        </div>
                        <h4
                          className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'
                            }`}
                        >
                          {tr('Tautan Reset Telah Diproses!', 'Reset Link Processed!')}
                        </h4>
                        <p
                          className={`text-xs leading-relaxed ${isDark ? 'text-neutral-300' : 'text-slate-600'
                            }`}
                        >
                          {resetSentInfo.message}
                        </p>
                      </div>

                      {resetSentInfo.resetUrl && (
                        <div
                          className={`p-3.5 rounded-xl border space-y-2 text-xs font-mono ${isDark
                            ? 'bg-[#0E1522] border-[#22334D] text-neutral-300'
                            : 'bg-orange-50 border-orange-200 text-slate-800'
                            }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-[#F4511E] uppercase">
                              {tr('Tautan Reset URL (Akses Langsung)', 'Reset URL Link (Direct Access)')}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(resetSentInfo.resetUrl);
                                addToast(tr('Tautan reset password berhasil disalin!', 'Password reset link copied!'), 'success');
                              }}
                              className="p-1 rounded hover:bg-black/20 text-neutral-400 hover:text-white cursor-pointer"
                              title={tr('Salin Tautan', 'Copy Link')}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="text-[11px] truncate select-all opacity-90">
                            {resetSentInfo.resetUrl}
                          </div>

                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowForgotPasswordModal(false);
                                const tokenQuery = resetSentInfo.resetUrl.split('?')[1];
                                navigate(`/reset-password?${tokenQuery}`);
                              }}
                              className="w-full py-2 px-3 rounded-lg bg-[#F4511E] hover:bg-[#d84315] text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer font-sans shadow-sm"
                            >
                              <span>{tr('Buka Halaman Reset Sekarang', 'Open Reset Page Now')}</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div
                  className={`p-3.5 border-t flex justify-end ${isDark ? 'bg-[#080C14] border-[#182336]' : 'bg-slate-50 border-slate-200'
                    }`}
                >
                  <button
                    type="button"
                    onClick={() => setShowForgotPasswordModal(false)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${isDark
                      ? 'bg-[#162030] hover:bg-[#1E2B40] text-white'
                      : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                      }`}
                  >
                    {tr('Tutup', 'Close')}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
