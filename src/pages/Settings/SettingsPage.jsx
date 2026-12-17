import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Monitor,
  Fingerprint,
  Sun,
  Moon,
  HelpCircle,
  Headphones,
  BookOpen,
  FileText,
  Code,
  ListOrdered,
  Smartphone,
  Info,
  Send,
  Languages,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { Button, Badge, Modal, Select } from '../../components/ui';

export default function SettingsPage() {
  const navigate = useNavigate();
  const { isSuperAdmin, roleLabel } = useAuth();
  const { addToast } = useToast();
  const { isDark, toggleTheme, language, setLanguage } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  // System settings states
  const [quickLoginEnabled, setQuickLoginEnabled] = useState(true);
  const deviceType = tr('Konsol Web Desktop (Chrome)', 'Web Desktop Console (Chrome)');
  const [activeModal, setActiveModal] = useState(null);

  // Report issue form state
  const [reportForm, setReportForm] = useState({
    kategori: 'Bug / Masalah Tampilan',
    pesan: '',
  });

  const toggleQuickLogin = () => {
    const nextState = !quickLoginEnabled;
    setQuickLoginEnabled(nextState);
    addToast(
      nextState
        ? tr('Quick Login biometrik / FaceID berhasil diaktifkan', 'Biometric / FaceID Quick Login enabled')
        : tr('Quick Login biometrik dinonaktifkan', 'Biometric Quick Login disabled'),
      'info'
    );
  };

  const handleSendReport = (e) => {
    e.preventDefault();
    if (!reportForm.pesan) return;
    addToast(
      tr(
        'Laporan kendala berhasil dikirim ke Tim IT PT BAS Gresik!',
        'Issue report successfully sent to PT BAS Gresik IT Team!'
      ),
      'success'
    );
    setReportForm({ kategori: 'Bug / Masalah Tampilan', pesan: '' });
    setActiveModal(null);
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 pb-20 select-none">
      {/* Top Header */}
      <div
        className={`flex items-center gap-3 pb-3 border-b transition-colors ${isDark ? 'border-[#24282C]' : 'border-slate-200'
          }`}
      >
        <Button
          size="sm"
          variant="ghost"
          icon={ArrowLeft}
          onClick={() => navigate(-1)}
          title={tr('Kembali', 'Back')}
        />
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <h1
              className={`text-base sm:text-lg font-bold tracking-tight flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'
                }`}
            >
              <span>{tr('Pengaturan Sistem', 'System Settings')}</span>
            </h1>
            <Badge size="xs" variant={isSuperAdmin ? 'danger' : 'success'}>
              {roleLabel || (isSuperAdmin ? 'Super Admin' : 'Admin')}
            </Badge>
          </div>
          <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
            {tr(
              'Preferensi perangkat, autentikasi biometrik, bantuan lapangan, dan ketentuan legalitas',
              'Device preferences, biometric authentication, field support, and legal terms'
            )}
          </p>
        </div>
      </div>

      {/* SECTION 1: UMUM */}
      <div className="space-y-1.5">
        <div className="text-xs font-bold text-[#F4511E] uppercase tracking-wider px-2 font-mono">
          {tr('Umum', 'General')}
        </div>

        <div
          className={`border rounded-lg overflow-hidden divide-y transition-colors ${isDark
            ? 'bg-[#131517] border-[#24282C] divide-[#202326]'
            : 'bg-white border-slate-200 divide-slate-100 shadow-sm'
            }`}
        >
          {/* Jenis Perangkat */}
          <div
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Jenis Perangkat', 'Device Type')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {deviceType}
                </div>
              </div>
            </div>
            <Badge size="xs" variant="success" dot>
              {tr('Terverifikasi', 'Verified')}
            </Badge>
          </div>

          {/* Quick Login with Biometric Toggle */}
          <div
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <Fingerprint className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Login Cepat', 'Quick Login')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Masuk menggunakan biometrik', 'Sign in using biometrics')}
                </div>
              </div>
            </div>

            {/* Toggle Switch */}
            <button
              type="button"
              onClick={toggleQuickLogin}
              className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${quickLoginEnabled ? 'bg-[#F4511E]' : isDark ? 'bg-[#2A2E33]' : 'bg-slate-300'
                }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${quickLoginEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>

          {/* Mode Tampilan (Dark & Light Mode Toggle) */}
          <div
            onClick={() => {
              toggleTheme();
              addToast(
                isDark
                  ? tr('Tema diubah ke Mode Terang', 'Theme changed to Light Mode')
                  : tr('Tema diubah ke Mode Gelap', 'Theme changed to Dark Mode'),
                'info'
              );
            }}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer select-none ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className={!isDark ? 'text-amber-500' : 'text-slate-300'}>
                {!isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Mode Tampilan (Tema)', 'Display Mode (Theme)')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {!isDark
                    ? tr('Mode Terang Aktif', 'Light Mode Active')
                    : tr('Mode Gelap Aktif', 'Dark Mode Active')}
                </div>
              </div>
            </div>

            {/* Switch Button */}
            <div className="flex items-center gap-2.5">
              <span
                className={`text-[10px] font-mono font-bold uppercase tracking-wider hidden sm:inline-block ${isDark ? 'text-neutral-400' : 'text-slate-500'
                  }`}
              >
                {!isDark ? tr('Terang', 'Light') : tr('Gelap', 'Dark')}
              </span>

              <button
                type="button"
                role="switch"
                aria-checked={!isDark}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleTheme();
                  addToast(
                    isDark
                      ? tr('Tema diubah ke Mode Terang', 'Theme changed to Light Mode')
                      : tr('Tema diubah ke Mode Gelap', 'Theme changed to Dark Mode'),
                    'info'
                  );
                }}
                className={`relative inline-flex items-center h-7 w-14 shrink-0 cursor-pointer rounded-full p-0.5 border transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4511E] select-none ${!isDark
                  ? 'bg-gradient-to-r from-amber-400 to-orange-400 border-amber-300 shadow-md shadow-amber-500/20'
                  : 'bg-[#14171A] border-[#2B3037] shadow-inner'
                  }`}
                title={isDark ? tr('Beralih ke Mode Terang', 'Switch to Light Mode') : tr('Beralih ke Mode Gelap', 'Switch to Dark Mode')}
              >
                <span className="sr-only">{tr('Ubah Mode Terang / Gelap', 'Toggle Light / Dark Mode')}</span>

                {/* Track background icons (visible only on the opposite/uncovered side) */}
                <div className="absolute inset-0 flex items-center justify-between px-1.5 pointer-events-none">
                  <div className="w-6 flex items-center justify-center">
                    <Moon
                      className={`w-3.5 h-3.5 transition-opacity duration-200 ${!isDark ? 'text-white/80 opacity-100' : 'opacity-0'
                        }`}
                    />
                  </div>
                  <div className="w-6 flex items-center justify-center">
                    <Sun
                      className={`w-3.5 h-3.5 transition-opacity duration-200 ${isDark ? 'text-neutral-500 opacity-100' : 'opacity-0'
                        }`}
                    />
                  </div>
                </div>

                {/* Moving Thumb with neatly centered icon */}
                <span
                  className={`relative z-10 flex items-center justify-center h-6 w-6 rounded-full bg-white shadow-md transform transition-transform duration-300 ease-in-out ${!isDark ? 'translate-x-7' : 'translate-x-0'
                    }`}
                >
                  {!isDark ? (
                    <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-slate-800 shrink-0" />
                  )}
                </span>
              </button>
            </div>
          </div>

          {/* Bahasa Aplikasi (Language Switcher) */}
          <div
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'}`}
          >
            <div className="flex items-center gap-3.5">
              <div className={isDark ? 'text-blue-400' : 'text-blue-500'}>
                <Languages className="w-5 h-5" />
              </div>
              <div>
                <div className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {language === 'id' ? 'Bahasa Aplikasi' : 'App Language'}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {language === 'id' ? 'Bahasa Indonesia (Aktif)' : 'English Language (Active)'}
                </div>
              </div>
            </div>

            {/* Language Toggle Pills */}
            <div className={`flex items-center gap-1 p-0.5 rounded-lg border ${isDark ? 'bg-[#0E1013] border-[#2B3037]' : 'bg-slate-100 border-slate-200'}`}>
              <button
                type="button"
                onClick={() => {
                  setLanguage('id');
                  addToast('Bahasa aplikasi diubah ke Bahasa Indonesia.', 'info');
                }}
                className={`px-3 py-1 rounded-md text-xs font-bold font-mono uppercase tracking-wide transition-all cursor-pointer select-none ${
                  language === 'id'
                    ? 'bg-[#F4511E] text-white shadow-sm shadow-[#F4511E]/30'
                    : isDark
                    ? 'text-neutral-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white'
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => {
                  setLanguage('en');
                  addToast('App language changed to English.', 'info');
                }}
                className={`px-3 py-1 rounded-md text-xs font-bold font-mono uppercase tracking-wide transition-all cursor-pointer select-none ${
                  language === 'en'
                    ? 'bg-[#F4511E] text-white shadow-sm shadow-[#F4511E]/30'
                    : isDark
                    ? 'text-neutral-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: BANTUAN */}
      <div className="space-y-1.5">
        <div className="text-xs font-bold text-[#F4511E] uppercase tracking-wider px-2 font-mono">
          {tr('Bantuan', 'Help')}
        </div>

        <div
          className={`border rounded-lg overflow-hidden divide-y transition-colors ${isDark
            ? 'bg-[#131517] border-[#24282C] divide-[#202326]'
            : 'bg-white border-slate-200 divide-slate-100 shadow-sm'
            }`}
        >
          {/* FAQ */}
          <div
            onClick={() => setActiveModal('faq')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Tanya Jawab (FAQ)', 'FAQ')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Pertanyaan yang Sering Diajukan', 'Frequently Asked Questions')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>

          {/* Laporkan Masalah */}
          <div
            onClick={() => setActiveModal('report')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <Headphones className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Laporkan Masalah', 'Report an Issue')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Bantuan teknis & kendala lapangan', 'Technical support & field incidents')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>
        </div>
      </div>

      {/* SECTION 3: LEGAL */}
      <div className="space-y-1.5">
        <div className="text-xs font-bold text-[#F4511E] uppercase tracking-wider px-2 font-mono">
          {tr('Legalitas', 'Legal')}
        </div>

        <div
          className={`border rounded-lg overflow-hidden divide-y transition-colors ${isDark
            ? 'bg-[#131517] border-[#24282C] divide-[#202326]'
            : 'bg-white border-slate-200 divide-slate-100 shadow-sm'
            }`}
        >
          {/* Ketentuan-Ketentuan Penggunaan */}
          <div
            onClick={() => setActiveModal('legal')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Ketentuan-Ketentuan Penggunaan', 'Terms of Use')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('SOP Operasional Truk & Tagihan', 'Truck & Invoice Operational SOP')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>

          {/* Kebijakan Privasi */}
          <div
            onClick={() => setActiveModal('privacy')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Kebijakan Privasi', 'Privacy Policy')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Keamanan data transaksi & perbankan', 'Transaction & banking data security')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>
        </div>
      </div>

      {/* SECTION 4: TENTANG */}
      <div className="space-y-1.5">
        <div className="text-xs font-bold text-[#F4511E] uppercase tracking-wider px-2 font-mono">
          {tr('Tentang', 'About')}
        </div>

        <div
          className={`border rounded-lg overflow-hidden divide-y transition-colors ${isDark
            ? 'bg-[#131517] border-[#24282C] divide-[#202326]'
            : 'bg-white border-slate-200 divide-slate-100 shadow-sm'
            }`}
        >
          {/* Pengembang */}
          <div
            onClick={() => setActiveModal('developer')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <Code className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Pengembang', 'Developer')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Tim IT PT Bintang Andalan Semesta', 'IT Team of PT Bintang Andalan Semesta')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>

          {/* Catatan Rilis */}
          <div
            onClick={() => setActiveModal('release')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <ListOrdered className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Catatan Rilis', 'Release Notes')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Pembaruan sistem & fitur terbaru', 'System updates & latest features')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>

          {/* Versi Aplikasi */}
          <div
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Versi Aplikasi', 'App Version')}
                </div>
                <div className="text-xs font-mono text-amber-500 font-bold">1.1.12.rc220</div>
              </div>
            </div>
          </div>

          {/* Atribusi Data */}
          <div
            onClick={() => setActiveModal('attribution')}
            className={`flex items-center justify-between p-4 sm:p-4.5 transition-colors cursor-pointer ${isDark ? 'hover:bg-[#181B1E]' : 'hover:bg-slate-50'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="text-emerald-400">
                <Info className="w-5 h-5" />
              </div>
              <div>
                <div
                  className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}
                >
                  {tr('Atribusi Data', 'Data Attribution')}
                </div>
                <div className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Hak cipta sistem & izin operasional', 'System copyright & operating licenses')}
                </div>
              </div>
            </div>
            <span className="text-xs text-neutral-400 font-mono">&rsaquo;</span>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* INTERACTIVE MODALS */}
      {/* ======================================================== */}

      {/* MODAL: FAQ */}
      <Modal
        isOpen={activeModal === 'faq'}
        onClose={() => setActiveModal(null)}
        title={tr('Pertanyaan Umum (FAQ)', 'Frequently Asked Questions (FAQ)')}
        subtitle={tr('Panduan operasional harian dispatch material PT BAS Gresik', 'Daily material dispatch operational guide for PT BAS Gresik')}
      >
        <div
          className={`p-4 space-y-3 text-xs ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}
        >
          <div
            className={`p-3 rounded-md border space-y-1 ${isDark ? 'bg-[#181B1E] border-[#262A2F]' : 'bg-slate-50 border-slate-200'
              }`}
          >
            <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {tr('Bagaimana rumus perhitungan kubikasi truk?', 'How is truck cubication calculated?')}
            </div>
            <div className="text-neutral-400 font-mono">
              {tr(
                'Kubikasi = (Panjang × Lebar × (Tinggi + Koreksi)) / 1.000.000 m³',
                'Cubication = (Length × Width × (Height + Correction)) / 1,000,000 m³'
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-md border space-y-1 ${isDark ? 'bg-[#181B1E] border-[#262A2F]' : 'bg-slate-50 border-slate-200'
              }`}
          >
            <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {tr('Kapan Nomor PO dibuat?', 'When is the PO Number generated?')}
            </div>
            <div className={isDark ? 'text-neutral-400' : 'text-slate-600'}>
              {tr(
                'Peraturan PT BAS: Pesanan awal (RO) tidak wajib memiliki nomor PO. Nomor PO customer dapat diisi saat pembuatan atau pembaruan operasional.',
                'PT BAS policy: Initial Received Order (RO) does not require a PO number upfront and can be updated operationally.'
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-md border space-y-1 ${isDark ? 'bg-[#181B1E] border-[#262A2F]' : 'bg-slate-50 border-slate-200'
              }`}
          >
            <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {tr('Siapa yang berwenang menyetujui Received Order?', 'Who is authorized to approve Received Orders?')}
            </div>
            <div className={isDark ? 'text-neutral-400' : 'text-slate-600'}>
              {tr(
                'Hanya akun dengan peran Super Admin (Direktur) yang memiliki akses untuk menyetujui atau menolak Received Order.',
                'Only Super Admin (Director) accounts have authority to approve or reject Received Orders.'
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-md border space-y-1 ${isDark ? 'bg-[#181B1E] border-[#262A2F]' : 'bg-slate-50 border-slate-200'
              }`}
          >
            <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {tr('Berapa tarif pajak PPN dan PPh?', 'What are the VAT (PPN) and Income Tax (PPh) rates?')}
            </div>
            <div className={isDark ? 'text-neutral-400' : 'text-slate-600'}>
              {tr(
                'PPN adalah 11%. Sedangkan tarif PPh adalah 2.0% untuk material Curah (Limestone Curah, Sirtu Curah, Pasir) dan 2.65% untuk material Padat (Base Course, Batu Boulder, Limestone Padat).',
                'VAT (PPN) is 11%. Income Tax (PPh) is 2.0% for Bulk materials and 2.65% for Solid materials.'
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* MODAL: LAPORKAN MASALAH */}
      <Modal
        isOpen={activeModal === 'report'}
        onClose={() => setActiveModal(null)}
        title={tr('Laporkan Masalah Sistem', 'Report System Issue')}
        subtitle={tr('Sampaikan kendala teknis atau lapangan ke tim IT PT BAS', 'Submit technical or field issues to the PT BAS IT team')}
      >
        <form onSubmit={handleSendReport} className="p-4 space-y-3">
          <Select
            label={tr('Kategori Kendala', 'Issue Category')}
            value={reportForm.kategori}
            onChange={(e) => setReportForm({ ...reportForm, kategori: e.target.value })}
            searchPlaceholder={tr('Cari kategori...', 'Search category...')}
          >
            <option value="Bug / Masalah Tampilan">{tr('Bug / Masalah Tampilan', 'Bug / Display Issue')}</option>
            <option value="Perhitungan Kubikasi Tidak Sesuai">{tr('Perhitungan Kubikasi Tidak Sesuai', 'Cubication Calculation Mismatch')}</option>
            <option value="Kendala Upload Foto Surat Jalan">{tr('Kendala Unggah Foto Surat Jalan', 'Delivery Order Photo Upload Issue')}</option>
            <option value="Masalah Sinkronisasi BKK / Kas Keluar">
              {tr('Masalah Sinkronisasi BKK / Kas Keluar', 'BKK / Cash Out Sync Issue')}
            </option>
          </Select>

          <div>
            <label
              className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-neutral-300' : 'text-slate-700'
                }`}
            >
              {tr('Detail Kendala', 'Issue Details')}
            </label>
            <textarea
              required
              rows={4}
              value={reportForm.pesan}
              onChange={(e) => setReportForm({ ...reportForm, pesan: e.target.value })}
              placeholder={tr('Jelaskan langkah kejadian dan nomor transaksi jika relevan...', 'Describe the steps and transaction number if relevant...')}
              className={`w-full rounded-md px-3 py-2 text-xs border outline-none focus:ring-1 focus:ring-[#F4511E] ${isDark
                ? 'bg-[#181B1E] border-[#2D3339] text-white placeholder-neutral-500 focus:border-[#F4511E]'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-[#F4511E]'
                }`}
            />
          </div>

          <div
            className={`pt-2 flex justify-end gap-2 border-t ${isDark ? 'border-[#24282C]' : 'border-slate-200'
              }`}
          >
            <Button variant="ghost" onClick={() => setActiveModal(null)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Send}>
              {tr('Kirim Laporan', 'Send Report')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: LEGAL & PRIVASI */}
      <Modal
        isOpen={activeModal === 'legal' || activeModal === 'privacy'}
        onClose={() => setActiveModal(null)}
        title={
          activeModal === 'legal'
            ? tr('Ketentuan Penggunaan Sistem PT BAS', 'PT BAS System Terms of Use')
            : tr('Kebijakan Privasi & Keamanan', 'Privacy & Security Policy')
        }
        subtitle={tr('Dokumentasi tata kelola operasional & data internal', 'Operational governance & internal data documentation')}
      >
        <div
          className={`p-4 space-y-3 text-xs leading-relaxed max-h-[60vh] overflow-y-auto ${isDark ? 'text-neutral-300' : 'text-slate-700'
            }`}
        >
          <p>
            {tr(
              'Sistem PT BAS Control Center digunakan secara internal oleh seluruh staf, kadiv, admin lapangan Gresik, dan direksi PT Bintang Andalan Semesta.',
              'The PT BAS Control Center system is used internally by staff, division heads, Gresik field admins, and directors of PT Bintang Andalan Semesta.'
            )}
          </p>
          <p>
            {tr(
              '1. Setiap pengemudi dan armada wajib diverifikasi dimensi baknya sebelum surat jalan dicetak.',
              '1. Every driver and fleet vehicle must have its dump bed dimensions verified before printing a delivery order.'
            )}
          </p>
          <p>
            {tr(
              '2. Pencatatan pengeluaran kas (BKK) harus disertai dengan verifikasi rekening bank vendor yang terdaftar resmi di master data supplier.',
              '2. Cash-out disbursements (BKK) must include verification of the vendor bank account officially registered in supplier master data.'
            )}
          </p>
          <p>
            {tr(
              '3. Pembayaran invoice customer tunduk pada ketentuan perpajakan PPN 11% dan tarif pemotongan PPh 2.0% atau 2.65% sesuai jenis material tambang.',
              '3. Customer invoice payments are subject to 11% VAT (PPN) and 2.0% or 2.65% Income Tax (PPh) withholding rates by mining material category.'
            )}
          </p>
        </div>
      </Modal>

      {/* MODAL: PENGEMBANG & TENTANG */}
      <Modal
        isOpen={
          activeModal === 'developer' || activeModal === 'release' || activeModal === 'attribution'
        }
        onClose={() => setActiveModal(null)}
        title={
          activeModal === 'developer'
            ? tr('Tim Pengembang Sistem', 'System Development Team')
            : activeModal === 'release'
              ? tr('Catatan Rilis Aplikasi', 'Application Release Notes')
              : tr('Atribusi & Hak Cipta', 'Attribution & Copyright')
        }
      >
        <div
          className={`p-4 space-y-3 text-xs ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}
        >
          <div
            className={`p-3 rounded-md border ${isDark ? 'bg-[#181B1E] border-[#2D3339]' : 'bg-slate-50 border-slate-200'
              }`}
          >
            <div className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              PT BAS Control Center
            </div>
            <div className="text-amber-500 font-mono">{tr('Versi 1.1.12.rc220', 'Version 1.1.12.rc220')}</div>
            <div className={`mt-1 ${isDark ? 'text-neutral-400' : 'text-slate-600'}`}>
              {tr('Arsitektur Web Dispatch & ERP Logistik Tambang Gresik Hub', 'Web Dispatch & Mining Logistics ERP Architecture – Gresik Hub')}
            </div>
          </div>
          <p className="text-neutral-400 text-[11px] pt-1 font-mono">
            &copy; {new Date().getFullYear()} PT Bintang Andalan Semesta.{' '}
            {tr('Hak cipta dilindungi undang-undang.', 'All rights reserved.')}
          </p>
        </div>
      </Modal>
    </div>
  );
}
