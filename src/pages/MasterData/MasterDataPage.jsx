import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import Breadcrumbs from '../../components/layout/Breadcrumbs';
import {
  Mountain,
  Users,
  HardHat,
  Building2,
  Truck,
  CreditCard,
  Coins,
  Plus,
  Trash2,
  ChevronRight,
  Search,
  User,
  UserPlus,
  UserCheck,
  Key,
  Lock,
  Eye,
  EyeOff,
  Hash,
  Phone,
  Landmark,
  Save,
  Calendar,
  Info,
  ShieldCheck,
  CheckCircle2,
  LayoutGrid,
  List,
  Edit2,
  Activity,
  TrendingUp,
  Layers,
  Box,
  Package,
  Shield,
  MapPin,
  Sparkles,
  Download,
  Copy,
  Check,
  Filter,
  ArrowUpDown,
  ChevronUp,
  ChevronDown,
  CheckSquare,
  Square,
  X,
  Calculator,
  Receipt,
  DollarSign,
  Globe,
  AlertTriangle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatVolume } from '../../utils/formatters';
import { Button, Badge, Card, Input, Select, Modal, ViewToggle, SearchBar, Checkbox, IndeterminateCheckbox } from '../../components/ui';

const staggerContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.02,
    },
  },
};

const cardItemVariants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.22, ease: 'easeOut' },
  },
};

function SortHeader({ field, label, currentField, currentOrder, onSort, className = '', align = 'left', tr }) {
  const isSorted = currentField === field;
  return (
    <th
      className={`p-3 cursor-pointer select-none hover:text-white transition-colors group ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'} ${className}`}
      onClick={() => onSort(field)}
      title={tr ? tr(`Urutkan berdasarkan ${label}`, `Sort by ${label}`) : `Urutkan berdasarkan ${label}`}
    >
      <div className={`inline-flex items-center gap-1.5 ${align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start'}`}>
        <span>{label}</span>
        {isSorted ? (
          currentOrder === 'asc' ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#FF7043] shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#FF7043] shrink-0" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-neutral-500 opacity-30 group-hover:opacity-100 transition-opacity shrink-0" />
        )}
      </div>
    </th>
  );
}

function MasterEmptyState({ icon: Icon, title, description, searchQuery, statusFilter, onReset, onAdd, entityLabel, tr }) {
  const t = tr || ((id) => id);
  const isFiltered = Boolean(searchQuery || (statusFilter && statusFilter !== 'all'));

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="p-10 sm:p-12 text-center rounded-2xl border border-dashed border-[#1E2938] bg-[#121822]/60 flex flex-col items-center justify-center master-empty-state my-2"
    >
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#F4511E]/20 to-[#FF8A65]/10 border border-[#F4511E]/30 text-[#F4511E] flex items-center justify-center mb-3.5 shadow-sm">
        <Icon className="w-7 h-7 stroke-[1.75]" />
      </div>
      <h3 className="text-base font-bold text-white tracking-wide">
        {isFiltered ? t('Tidak Ada Data yang Sesuai', 'No Matching Data') : t(`Belum Ada Data ${title}`, `No ${title} Data Yet`)}
      </h3>
      <p className="text-xs text-neutral-400 mt-1 max-w-md leading-relaxed">
        {isFiltered
          ? t(
            'Tidak ditemukan hasil yang cocok dengan kata kunci pencarian atau filter status yang dipilih. Silakan periksa kembali kata kunci atau setel ulang filter.',
            'No results found matching your search keywords or selected status filter. Please check your keywords or reset the filter.'
          )
          : description || t(`Data ${title.toLowerCase()} belum ditambahkan ke dalam sistem.`, `${title} data has not been added to the system yet.`)}
      </p>
      <div className="flex items-center gap-2 mt-4.5">
        {isFiltered ? (
          <button
            type="button"
            onClick={onReset}
            className="px-3.5 py-1.5 rounded-lg text-xs bg-white/10 hover:bg-white/15 text-white transition-all cursor-pointer font-medium flex items-center gap-1.5 shadow-xs"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t('Reset Pencarian & Filter', 'Reset Search & Filter')}</span>
          </button>
        ) : onAdd ? (
          <Button
            size="sm"
            variant="primary"
            icon={Plus}
            onClick={onAdd}
            className="text-xs bg-[#F4511E] hover:bg-[#D84315] font-medium shadow-xs"
          >
            {t(`Tambah ${entityLabel || title} Baru`, `Add New ${entityLabel || title}`)}
          </Button>
        ) : null}
      </div>
    </motion.div>
  );
}

export default function MasterDataPage() {
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const currentTab = searchParams.get('tab') || 'supplier';

  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('ptbas_master_view_mode') || 'grid';
    } catch {
      return 'grid';
    }
  });

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('ptbas_master_view_mode', mode);
    } catch (e) {
      // ignore
    }
  };

  const {
    currentUser,
    users,
    approveUser,
    toggleUserStatus,
    deleteUser,
    isSuperAdmin,
    adminResetPassword,
    adminUpdateUser,
    adminCreateUser,
  } = useAuth();
  const { addToast } = useToast();

  const {
    materials,
    suppliers,
    customers,
    armadaList,
    banks,
    bankAccounts,
    currencies,
    usersList,
    toggleMaterialStatus,
    addMaterial,
    updateMaterial,
    deleteMaterial,
    toggleSupplierStatus,
    addSupplier,
    updateSupplier,
    deleteSupplier,
    fetchSupplierMaterials,
    saveSupplierMaterials,
    toggleCustomerStatus,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    toggleArmadaStatus,
    addArmada,
    updateArmada,
    deleteArmada,
    toggleBankStatus,
    addBank,
    updateBank,
    deleteBank,
    toggleBankAccountStatus,
    addBankAccount,
    updateBankAccount,
    deleteBankAccount,
    toggleCurrencyStatus,
    addCurrency,
    updateCurrency,
    deleteCurrency,
  } = useData();

  const currenciesList = currencies || [];

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const setTab = (tabKey) => {
    setSearchParams({ tab: tabKey });
    setSearchQuery('');
    setSelectedIds([]);
  };

  // Form States
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    idProgram: '',
    penerima: '',
    telepon: '',
    pkp: true,
    bank: 'BCA - BANK CENTRAL ASIA',
    noRekening: '',
    rekeningAtasNama: '',
    materialIds: [],
  });

  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [editSupplierModal, setEditSupplierModal] = useState(false);
  const [editSupplierForm, setEditSupplierForm] = useState({
    id: '',
    name: '',
    idProgram: '',
    penerima: '',
    telepon: '',
    pkp: false,
    bank: 'BCA - BANK CENTRAL ASIA',
    noRekening: '',
    rekeningAtasNama: '',
  });

  const [supplierMaterialModalOpen, setSupplierMaterialModalOpen] = useState(false);
  const [selectedSupplierForMaterials, setSelectedSupplierForMaterials] = useState(null);
  const [supplierMaterialsMap, setSupplierMaterialsMap] = useState({});
  const [loadingSupplierMaterials, setLoadingSupplierMaterials] = useState(false);
  const [savingSupplierMaterials, setSavingSupplierMaterials] = useState(false);

  const catalogEligibleMaterials = useMemo(() => {
    return (materials || []).filter((m) => {
      const isAktif = m.aktif === true || m.aktif === 1;
      const isJasa =
        String(m.category || '').toLowerCase() === 'jasa' ||
        String(m.itemType || '').toUpperCase() === 'JASA_ANGKUT' ||
        String(m.name || '').toUpperCase().includes('JASA ANGKUT');
      return isAktif && !isJasa;
    });
  }, [materials]);

  useEffect(() => {
    if (selectedSupplier?.id) {
      const fresh = (suppliers || []).find((s) => s.id === selectedSupplier.id);
      if (fresh && fresh !== selectedSupplier) {
        setSelectedSupplier(fresh);
      }
    }
  }, [suppliers, selectedSupplier]);

  const [materialForm, setMaterialForm] = useState({
    name: '',
    beli: '',
    jual: '',
    coa: '110-90',
    coaPiutang: '112-10',
    coaPendapatan: '410-10',
    category: 'Curah',
    satuan: 'm3',
  });

  const [selectedMaterial, setSelectedMaterial] = useState(null);
  const [editMaterialModal, setEditMaterialModal] = useState(false);
  const [editMaterialForm, setEditMaterialForm] = useState({
    id: '',
    name: '',
    beli: '',
    jual: '',
    coa: '',
    coaPiutang: '',
    coaPendapatan: '',
    aktif: true,
  });

  const [armadaForm, setArmadaForm] = useState({
    nopol: '',
    panjangCm: '',
    lebarCm: '',
    tinggiCm: '',
    aktif: true,
    merk: 'Hino',
    vin: '',
    mesin: '',
    tahun: '',
  });

  const [selectedArmada, setSelectedArmada] = useState(null);
  const [editArmadaModal, setEditArmadaModal] = useState(false);
  const [editArmadaForm, setEditArmadaForm] = useState({
    id: '',
    nopol: '',
    panjangCm: '',
    lebarCm: '',
    tinggiCm: '',
    aktif: true,
    merk: 'Hino',
    vin: '',
    mesin: '',
    tahun: '',
  });

  const [customerForm, setCustomerForm] = useState({
    jenisBadanUsaha: 'PT-Perusahaan Terbatas',
    name: '',
    alias: '',
    alamat: '',
    npwp: '',
    telepon: '',
    kodePrefix: '',
  });

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [editCustomerModal, setEditCustomerModal] = useState(false);
  const [editCustomerForm, setEditCustomerForm] = useState({
    id: '',
    jenisBadanUsaha: 'PT-Perusahaan Terbatas',
    name: '',
    alias: '',
    alamat: '',
    npwp: '',
    telepon: '',
    kodePrefix: '',
    aktif: true,
  });

  const [bankForm, setBankForm] = useState({
    namaBank: '',
    namaAlias: '',
    kodeSwift: '',
    kodeBank: '',
  });

  const [selectedBank, setSelectedBank] = useState(null);
  const [editBankModal, setEditBankModal] = useState(false);
  const [editBankForm, setEditBankForm] = useState({
    id: '',
    namaBank: '',
    namaAlias: '',
    kodeSwift: '',
    kodeBank: '',
  });

  const [rekeningForm, setRekeningForm] = useState({
    bank: '',
    jenisRekening: '',
    nomorRekening: '',
    rekeningAtasNama: '',
    namaAlias: '',
    supplierId: '',
  });

  const [selectedRekening, setSelectedRekening] = useState(null);
  const [editRekeningModal, setEditRekeningModal] = useState(false);
  const [editRekeningForm, setEditRekeningForm] = useState({
    id: '',
    bank: '',
    jenisRekening: '',
    nomorRekening: '',
    rekeningAtasNama: '',
    namaAlias: '',
    supplierId: '',
    aktif: true,
  });

  const [currencyForm, setCurrencyForm] = useState({
    code: '',
    isoCode: '',
    name: '',
    englishName: '',
    symbol: '',
    country: '',
    pemisahRibuan: 'Titik (.)',
    pemisahDesimal: 'Koma (,)',
    formatSample: '',
    presisi: '2 Digit Desimal',
    formatPresisi: '24.50 m³',
    pajak: 'Non-PPN / Transaksi Valas',
    deskripsi: '',
    lingkupModul: ['Pre Order Customer', 'Kontrak Vendor Valas'],
  });

  // ==========================================
  // SUPER ADMIN USER MANAGEMENT MODALS STATE
  // ==========================================
  const [userPasswordModal, setUserPasswordModal] = useState({
    open: false,
    user: null,
    newPassword: '',
    confirmPassword: '',
    showPassword: false,
    submitting: false,
  });

  const [editUserModal, setEditUserModal] = useState(false);
  const [selectedUserToEdit, setSelectedUserToEdit] = useState(null);
  const [userEditForm, setUserEditForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'admin',
    branch: 'Hub Gresik',
    phone: '',
    birth_date: '',
    gender: 'Laki-laki',
    aktif: 1,
  });

  const [addUserModal, setAddUserModal] = useState(false);
  const [userAddForm, setUserAddForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'admin',
    branch: 'Hub Gresik',
    phone: '',
    birth_date: '',
    gender: 'Laki-laki',
  });

  // Open Password Modal
  const handleOpenPasswordModal = (targetUser) => {
    setUserPasswordModal({
      open: true,
      user: targetUser,
      newPassword: '',
      confirmPassword: '',
      showPassword: false,
      submitting: false,
    });
  };

  const handleSaveUserPassword = async (e) => {
    e.preventDefault();
    if (!userPasswordModal.user) return;

    if (!userPasswordModal.newPassword || userPasswordModal.newPassword.length < 6) {
      addToast(tr('Kata sandi baru minimal 6 karakter.', 'New password must be at least 6 characters.'), 'warning');
      return;
    }

    if (userPasswordModal.newPassword !== userPasswordModal.confirmPassword) {
      addToast(tr('Konfirmasi kata sandi tidak cocok. Pastikan kedua input sama.', 'Password confirmation does not match. Ensure both inputs are identical.'), 'warning');
      return;
    }

    setUserPasswordModal((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await adminResetPassword(userPasswordModal.user.id, userPasswordModal.newPassword);
      if (res.success) {
        addToast(
          tr(
            `Kata sandi akun ${userPasswordModal.user.name} berhasil diperbarui!`,
            `Password for account ${userPasswordModal.user.name} has been updated!`
          ),
          'success'
        );
        setUserPasswordModal({
          open: false,
          user: null,
          newPassword: '',
          confirmPassword: '',
          showPassword: false,
          submitting: false,
        });
      } else {
        addToast(res.message || tr('Gagal mengubah kata sandi.', 'Failed to change password.'), 'error');
        setUserPasswordModal((prev) => ({ ...prev, submitting: false }));
      }
    } catch (err) {
      addToast(tr('Terjadi kesalahan saat mengubah kata sandi.', 'An error occurred while changing password.'), 'error');
      setUserPasswordModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  // Open Edit User Modal
  const handleOpenEditUserModal = (targetUser) => {
    setSelectedUserToEdit(targetUser);
    const cleanBranch = targetUser.branch && !targetUser.branch.includes('Site [') ? targetUser.branch : 'Hub Gresik';
    setUserEditForm({
      name: targetUser.name || '',
      email: targetUser.email || '',
      password: '',
      role: targetUser.role === 'superadmin' ? 'superadmin' : 'admin',
      branch: cleanBranch,
      phone: targetUser.phone && targetUser.phone !== '-' ? targetUser.phone : '',
      birth_date: targetUser.birth_date || '',
      gender: targetUser.gender || 'Laki-laki',
      aktif: targetUser.aktif === 1 || targetUser.aktif === true ? 1 : 0,
    });
    setEditUserModal(true);
  };

  const handleSaveEditUser = async (e) => {
    e.preventDefault();
    if (!selectedUserToEdit) return;

    if (!userEditForm.name.trim()) {
      addToast(tr('Nama lengkap wajib diisi.', 'Full name is required.'), 'warning');
      return;
    }
    if (!userEditForm.email.trim()) {
      addToast(tr('Email wajib diisi.', 'Email is required.'), 'warning');
      return;
    }
    if (userEditForm.password && userEditForm.password.length < 6) {
      addToast(tr('Kata sandi baru minimal 6 karakter.', 'New password must be at least 6 characters.'), 'warning');
      return;
    }

    try {
      const roleLabel = userEditForm.role === 'superadmin' ? 'Super Admin' : 'Admin';
      const res = await adminUpdateUser(selectedUserToEdit.id, {
        name: userEditForm.name.trim(),
        email: userEditForm.email.trim().toLowerCase(),
        role: userEditForm.role,
        roleLabel,
        branch: userEditForm.branch || 'Hub Gresik',
        phone: userEditForm.phone || '-',
        birth_date: userEditForm.birth_date || null,
        gender: userEditForm.gender || 'Laki-laki',
        aktif: userEditForm.aktif,
        ...(userEditForm.password ? { password: userEditForm.password } : {}),
      });

      if (res?.success) {
        addToast(
          tr(
            `Data pengguna ${userEditForm.name} berhasil diperbarui!`,
            `User data for ${userEditForm.name} has been updated!`
          ),
          'success'
        );
        setEditUserModal(false);
        setSelectedUserToEdit(null);
      } else {
        addToast(res?.message || tr('Gagal memperbarui data pengguna.', 'Failed to update user data.'), 'error');
      }
    } catch (err) {
      addToast(tr('Terjadi kesalahan saat memperbarui pengguna.', 'An error occurred while updating user.'), 'error');
    }
  };

  // Add User handler
  const handleSaveAddUser = async (e) => {
    e.preventDefault();
    if (!userAddForm.name.trim()) {
      addToast(tr('Nama lengkap wajib diisi.', 'Full name is required.'), 'warning');
      return;
    }
    if (!userAddForm.email.trim()) {
      addToast(tr('Email wajib diisi.', 'Email is required.'), 'warning');
      return;
    }
    if (!userAddForm.password || userAddForm.password.length < 6) {
      addToast(tr('Kata sandi awal minimal 6 karakter.', 'Initial password must be at least 6 characters.'), 'warning');
      return;
    }

    try {
      const roleLabel = userAddForm.role === 'superadmin' ? 'Super Admin' : 'Admin';
      const res = await adminCreateUser({
        name: userAddForm.name.trim(),
        email: userAddForm.email.trim().toLowerCase(),
        password: userAddForm.password,
        role: userAddForm.role,
        roleLabel,
        branch: userAddForm.branch || 'Hub Gresik',
        phone: userAddForm.phone || '-',
        birth_date: userAddForm.birth_date || null,
        gender: userAddForm.gender || 'Laki-laki',
      });

      if (res?.success) {
        addToast(
          tr(
            `Pengguna baru ${userAddForm.name} berhasil ditambahkan!`,
            `New user ${userAddForm.name} has been added!`
          ),
          'success'
        );
        setAddUserModal(false);
        setUserAddForm({
          name: '',
          email: '',
          password: '',
          role: 'admin',
          branch: 'Hub Gresik',
          phone: '',
          birth_date: '',
          gender: 'Laki-laki',
        });
      } else {
        addToast(res?.message || tr('Gagal menambahkan pengguna.', 'Failed to add user.'), 'error');
      }
    } catch (err) {
      addToast(tr('Terjadi kesalahan saat menambahkan pengguna.', 'An error occurred while adding user.'), 'error');
    }
  };

  // Dedicated Delete User Modal state (Super Admin)
  const [deleteUserModal, setDeleteUserModal] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  const handleOpenDeleteUser = (user) => {
    if (user.id === 'usr-1' || user.email?.toLowerCase() === 'superadmin@ptbas.co.id') {
      addToast(
        tr(
          'Akun Super Admin utama (root) diproteksi dan tidak dapat dihapus.',
          'Primary Super Admin (root) account is protected and cannot be deleted.'
        ),
        'warning'
      );
      return;
    }
    if (currentUser && (user.id === currentUser.id || user.email?.toLowerCase() === currentUser.email?.toLowerCase())) {
      addToast(
        tr(
          'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.',
          'You cannot delete your own currently active account.'
        ),
        'warning'
      );
      return;
    }
    setUserToDelete(user);
    setDeleteUserModal(true);
  };

  const handleCloseDeleteUser = () => {
    if (isDeletingUser) return;
    setDeleteUserModal(false);
    setUserToDelete(null);
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete || isDeletingUser) return;
    setIsDeletingUser(true);
    try {
      const res = await deleteUser(userToDelete.id);
      if (res?.success) {
        addToast(
          tr(
            `Pengguna ${userToDelete.name} (${userToDelete.roleLabel || userToDelete.role}) berhasil dihapus.`,
            `User ${userToDelete.name} (${userToDelete.roleLabel || userToDelete.role}) has been deleted.`
          ),
          'success'
        );
        setSelectedIds((prev) => prev.filter((id) => id !== userToDelete.id));
        setDeleteUserModal(false);
        setUserToDelete(null);
      } else {
        addToast(res?.message || tr('Gagal menghapus pengguna.', 'Failed to delete user.'), 'error');
      }
    } catch (err) {
      console.error('Error deleting user:', err);
      addToast(tr('Terjadi kesalahan saat menghapus pengguna.', 'An error occurred while deleting user.'), 'error');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Delete confirmation modal state
  const [deleteConfirm, setDeleteConfirm] = useState({
    open: false,
    type: '',       // 'supplier' | 'material' | 'armada' | 'customer' | 'bank' | 'rekening' | 'mata-uang' | 'pengguna'
    id: null,
    label: '',      // nama item untuk ditampilkan di modal
    isBulk: false,
    ids: [],
  });

  const handleAskDelete = (type, id, label) => {
    if (type === 'mata-uang') {
      const targetCurr = (currencies || []).find((c) => c.id === id);
      if (targetCurr?.isBase || targetCurr?.code === 'IDR') {
        addToast(
          tr(
            'Mata uang basis (IDR) tidak dapat dihapus karena merupakan acuan buku besar.',
            'Base currency (IDR) cannot be deleted because it is the general ledger reference.'
          ),
          'warning'
        );
        return;
      }
    }
    if (type === 'pengguna') {
      const targetUser = (activeUsers || []).find((u) => u.id === id);
      if (targetUser) {
        handleOpenDeleteUser(targetUser);
        return;
      }
    }
    setDeleteConfirm({ open: true, type, id, label, isBulk: false, ids: [] });
  };

  const handleAskBulkDelete = () => {
    if (selectedIds.length === 0) return;

    if (currentTab === 'mata-uang') {
      const selectedCurrs = (currencies || []).filter((c) => selectedIds.includes(c.id));
      const onlyBase = selectedCurrs.length === 1 && (selectedCurrs[0]?.isBase || selectedCurrs[0]?.code === 'IDR');
      if (onlyBase) {
        addToast(
          tr(
            'Mata uang basis (IDR) tidak dapat dihapus karena merupakan acuan buku besar.',
            'Base currency (IDR) cannot be deleted because it is the general ledger reference.'
          ),
          'warning'
        );
        return;
      }
    }

    if (currentTab === 'pengguna') {
      const hasMainAdmin = (activeUsers || []).some(
        (u) => selectedIds.includes(u.id) && (u.id === 'usr-1' || u.email?.toLowerCase() === 'superadmin@ptbas.co.id')
      );
      if (hasMainAdmin) {
        addToast(
          tr(
            'Akun Super Admin utama diproteksi dan tidak dapat dihapus.',
            'Primary Super Admin account is protected and cannot be deleted.'
          ),
          'warning'
        );
        return;
      }
      const hasSelf = currentUser && selectedIds.includes(currentUser.id);
      if (hasSelf) {
        addToast(
          tr(
            'Akun Anda sendiri terpilih dan diproteksi dari penghapusan massal.',
            'Your own account is selected and protected from bulk deletion.'
          ),
          'warning'
        );
        return;
      }
    }

    setDeleteConfirm({
      open: true,
      type: currentTab,
      id: null,
      isBulk: true,
      ids: [...selectedIds],
      label: tr(`${selectedIds.length} data terpilih`, `${selectedIds.length} selected items`),
    });
  };

  const handleConfirmDelete = () => {
    const { type, id, isBulk, ids } = deleteConfirm;
    if (isBulk) {
      const targetIds = ids || selectedIds;
      if (type === 'supplier') {
        targetIds.forEach((tId) => deleteSupplier(tId));
        addToast(tr(`${targetIds.length} supplier berhasil dihapus`, `${targetIds.length} suppliers deleted`), 'info');
      } else if (type === 'material') {
        targetIds.forEach((tId) => deleteMaterial(tId));
        addToast(tr(`${targetIds.length} material berhasil dihapus`, `${targetIds.length} materials deleted`), 'info');
      } else if (type === 'armada') {
        targetIds.forEach((tId) => deleteArmada(tId));
        addToast(tr(`${targetIds.length} armada berhasil dihapus`, `${targetIds.length} fleet units deleted`), 'info');
      } else if (type === 'customer') {
        targetIds.forEach((tId) => deleteCustomer(tId));
        addToast(tr(`${targetIds.length} customer berhasil dihapus`, `${targetIds.length} customers deleted`), 'info');
      } else if (type === 'bank') {
        targetIds.forEach((tId) => deleteBank(tId));
        addToast(tr(`${targetIds.length} bank berhasil dihapus`, `${targetIds.length} banks deleted`), 'info');
      } else if (type === 'rekening') {
        targetIds.forEach((tId) => deleteBankAccount(tId));
        addToast(tr(`${targetIds.length} rekening bank berhasil dihapus`, `${targetIds.length} bank accounts deleted`), 'info');
      } else if (type === 'pengguna') {
        if (typeof deleteUser === 'function') {
          let count = 0;
          for (const tId of targetIds) {
            const u = (activeUsers || []).find((usr) => usr.id === tId);
            if (u?.id !== 'usr-1' && u?.email?.toLowerCase() !== 'superadmin@ptbas.co.id' && u?.id !== currentUser?.id) {
              deleteUser(tId);
              count++;
            }
          }
          if (count > 0) {
            addToast(tr(`${count} akun pengguna berhasil dihapus.`, `${count} user accounts deleted.`), 'info');
          }
        }
      } else if (type === 'mata-uang') {
        let deletedCount = 0;
        let skippedBase = false;
        targetIds.forEach((tId) => {
          const c = (currencies || []).find((it) => it.id === tId);
          if (c?.isBase || c?.code === 'IDR') {
            skippedBase = true;
          } else {
            deleteCurrency(tId);
            deletedCount++;
          }
        });
        if (skippedBase && deletedCount === 0) {
          addToast(
            tr(
              'Mata uang basis (IDR) tidak dapat dihapus karena merupakan acuan buku besar.',
              'Base currency (IDR) cannot be deleted because it is the general ledger reference.'
            ),
            'warning'
          );
        } else if (skippedBase && deletedCount > 0) {
          addToast(
            tr(
              `${deletedCount} mata uang berhasil dihapus (Mata uang basis IDR dikecualikan).`,
              `${deletedCount} currencies deleted (IDR base currency excluded).`
            ),
            'info'
          );
        } else if (deletedCount > 0) {
          addToast(tr(`${deletedCount} mata uang berhasil dihapus.`, `${deletedCount} currencies deleted.`), 'info');
        }
      }
      setSelectedIds([]);
    } else {
      if (type === 'supplier') deleteSupplier(id);
      else if (type === 'material') deleteMaterial(id);
      else if (type === 'armada') deleteArmada(id);
      else if (type === 'customer') deleteCustomer(id);
      else if (type === 'bank') deleteBank(id);
      else if (type === 'rekening') deleteBankAccount(id);
      else if (type === 'mata-uang') deleteCurrency(id);
      else if (type === 'pengguna' && typeof deleteUser === 'function') deleteUser(id);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    }
    setDeleteConfirm({ open: false, type: '', id: null, label: '', isBulk: false, ids: [] });
  };

  const handleCancelDelete = () => {
    setDeleteConfirm({ open: false, type: '', id: null, label: '', isBulk: false, ids: [] });
  };

  const handleOpenEditCustomer = (cust) => {
    setSelectedCustomer(cust);
    setEditCustomerForm({
      id: cust.id,
      jenisBadanUsaha: cust.jenisBadanUsaha || 'PT-Perusahaan Terbatas',
      name: cust.name || '',
      alias: cust.alias || '',
      alamat: cust.alamat || '',
      npwp: cust.npwp || '',
      telepon: cust.telepon || '',
      kodePrefix: cust.kodePrefix || '',
      aktif: cust.aktif ?? true,
    });
    setEditCustomerModal(true);
  };

  const handleUpdateCustomer = (e) => {
    e.preventDefault();
    if (!editCustomerForm.id || !editCustomerForm.name) return;
    updateCustomer(editCustomerForm.id, {
      name: editCustomerForm.name,
      alias: editCustomerForm.alias,
      jenisBadanUsaha: editCustomerForm.jenisBadanUsaha,
      alamat: editCustomerForm.alamat,
      npwp: editCustomerForm.npwp,
      telepon: editCustomerForm.telepon,
      kodePrefix: editCustomerForm.kodePrefix,
      aktif: editCustomerForm.aktif,
    });
    setEditCustomerModal(false);
    setSelectedCustomer(null);
  };

  const handleOpenEditRekening = (acc) => {
    setSelectedRekening(acc);
    setEditRekeningForm({
      id: acc.id,
      bank: acc.bank || '',
      jenisRekening: acc.jenisRekening || 'Giro Bisnis (Operasional Perusahaan)',
      nomorRekening: acc.nomorRekening || '',
      rekeningAtasNama: acc.rekeningAtasNama || '',
      namaAlias: acc.namaAlias || '',
      supplierId: acc.supplierId || '',
      aktif: acc.aktif ?? true,
    });
    setEditRekeningModal(true);
  };

  const handleUpdateRekening = (e) => {
    e.preventDefault();
    if (!editRekeningForm.id || !editRekeningForm.nomorRekening) return;
    updateBankAccount(editRekeningForm.id, {
      bank: editRekeningForm.bank,
      jenisRekening: editRekeningForm.jenisRekening,
      nomorRekening: editRekeningForm.nomorRekening,
      rekeningAtasNama: editRekeningForm.rekeningAtasNama,
      namaAlias: editRekeningForm.namaAlias,
      supplierId: editRekeningForm.supplierId,
      aktif: editRekeningForm.aktif,
    });
    setEditRekeningModal(false);
    setSelectedRekening(null);
  };

  // Handlers
  const handleSubmitSupplier = (e) => {
    e.preventDefault();
    if (!supplierForm.name || !supplierForm.idProgram || !supplierForm.penerima) return;
    addSupplier(supplierForm);
    setSupplierForm({
      name: '',
      idProgram: '',
      penerima: '',
      telepon: '',
      pkp: true,
      bank: 'BCA - BANK CENTRAL ASIA',
      noRekening: '',
      rekeningAtasNama: '',
      materialIds: [],
    });
    setModalOpen(false);
  };

  const handleOpenEditSupplier = (sup) => {
    setSelectedSupplier(sup);
    let matchedBank = sup.bank || 'BCA - BANK CENTRAL ASIA';
    // Match against banks in master table
    const foundBank = banks.find((b) => {
      const alias = (b.namaAlias || '').toUpperCase();
      const nama = (b.namaBank || '').toUpperCase();
      const target = matchedBank.toUpperCase();
      return (alias && target.includes(alias)) || (nama && target.includes(nama));
    });
    if (foundBank) {
      matchedBank = foundBank.namaAlias
        ? `${foundBank.namaAlias.toUpperCase()} - ${foundBank.namaBank.toUpperCase()}`
        : foundBank.namaBank.toUpperCase();
    } else if (matchedBank === 'BCA' || matchedBank.toUpperCase().startsWith('BCA')) {
      matchedBank = 'BCA - BANK CENTRAL ASIA';
    } else if (matchedBank === 'Mandiri' || matchedBank.toUpperCase().startsWith('MANDIRI')) {
      matchedBank = 'MANDIRI - BANK MANDIRI';
    } else if (matchedBank === 'BRI' || matchedBank.toUpperCase().startsWith('BRI')) {
      matchedBank = 'BRI - BANK RAKYAT INDONESIA';
    } else if (matchedBank === 'BNI' || matchedBank.toUpperCase().startsWith('BNI')) {
      matchedBank = 'BNI - BANK NEGARA INDONESIA';
    }

    setEditSupplierForm({
      id: sup.id,
      name: sup.name || '',
      idProgram: sup.idProgram || '',
      penerima: sup.penerima || '',
      telepon: sup.telepon || '',
      pkp: Boolean(sup.pkp),
      bank: matchedBank,
      noRekening: sup.noRekening || '',
      rekeningAtasNama: sup.rekeningAtasNama || '',
    });
    setEditSupplierModal(true);
  };

  const handleUpdateSupplier = (e) => {
    e.preventDefault();
    if (!editSupplierForm.id) return;
    updateSupplier(editSupplierForm.id, {
      name: editSupplierForm.name,
      idProgram: editSupplierForm.idProgram,
      penerima: editSupplierForm.penerima,
      telepon: editSupplierForm.telepon,
      pkp: editSupplierForm.pkp,
      bank: editSupplierForm.bank,
      noRekening: editSupplierForm.noRekening,
      rekeningAtasNama: editSupplierForm.rekeningAtasNama,
    });
    setEditSupplierModal(false);
    setSelectedSupplier(null);
  };

  const handleOpenSupplierMaterials = async (sup) => {
    setSelectedSupplierForMaterials(sup);
    setSupplierMaterialModalOpen(true);
    setLoadingSupplierMaterials(true);
    try {
      const existing = await fetchSupplierMaterials(sup.id);
      const map = {};
      catalogEligibleMaterials.forEach((m) => {
        const found = existing.find((item) => String(item.materialId) === String(m.id));
        if (found) {
          map[m.id] = {
            selected: true,
            hargaBeliDefault: found.hargaBeliDefault !== undefined && found.hargaBeliDefault !== null
              ? found.hargaBeliDefault
              : (m.beli ?? 0),
          };
        } else {
          map[m.id] = { selected: false, hargaBeliDefault: m.beli ?? 0 };
        }
      });
      setSupplierMaterialsMap(map);
    } catch (err) {
      console.error('Error fetching supplier materials:', err);
    } finally {
      setLoadingSupplierMaterials(false);
    }
  };

  const handleToggleSupplierMaterial = (materialId) => {
    setSupplierMaterialsMap((prev) => ({
      ...prev,
      [materialId]: {
        ...prev[materialId],
        selected: !prev[materialId]?.selected,
      },
    }));
  };

  const handleChangeSupplierMaterialPrice = (materialId, price) => {
    setSupplierMaterialsMap((prev) => ({
      ...prev,
      [materialId]: {
        ...prev[materialId],
        hargaBeliDefault: price,
      },
    }));
  };

  const handleSaveSupplierMaterials = async () => {
    if (!selectedSupplierForMaterials) return;
    setSavingSupplierMaterials(true);
    try {
      const itemsToSave = Object.entries(supplierMaterialsMap)
        .filter(([_, val]) => val.selected)
        .map(([matId, val]) => ({
          materialId: matId,
          hargaBeliDefault: Number(val.hargaBeliDefault) || 0,
        }));
      await saveSupplierMaterials(selectedSupplierForMaterials.id, itemsToSave);
      setSupplierMaterialModalOpen(false);
      setSelectedSupplierForMaterials(null);
    } catch (err) {
      console.error('Error saving supplier materials:', err);
    } finally {
      setSavingSupplierMaterials(false);
    }
  };

  const handleSubmitMaterial = (e) => {
    e.preventDefault();
    if (!materialForm.name || !materialForm.beli || !materialForm.jual) return;
    addMaterial({
      name: materialForm.name.toUpperCase(),
      beli: Number(materialForm.beli),
      jual: Number(materialForm.jual),
      coa: materialForm.coa,
      coaPiutang: materialForm.coaPiutang,
      coaPendapatan: materialForm.coaPendapatan,
      category: materialForm.category,
      satuan: materialForm.satuan,
    });
    setMaterialForm({
      name: '',
      beli: '',
      jual: '',
      coa: '110-90',
      coaPiutang: '112-10',
      coaPendapatan: '410-10',
      category: 'Curah',
      satuan: 'm3',
    });
    setModalOpen(false);
  };

  const handleOpenEditMaterial = (mat) => {
    setSelectedMaterial(mat);
    setEditMaterialForm({
      id: mat.id,
      name: mat.name,
      beli: mat.beli !== undefined ? Number(mat.beli).toFixed(1) : '',
      jual: mat.jual !== undefined ? Number(mat.jual).toFixed(1) : '',
      coa: mat.coa || '',
      coaPiutang: mat.coaPiutang || '',
      coaPendapatan: mat.coaPendapatan || '',
      aktif: mat.aktif ?? true,
    });
    setEditMaterialModal(true);
  };

  const handleUpdateMaterial = (e) => {
    e.preventDefault();
    if (!editMaterialForm.id) return;
    updateMaterial(editMaterialForm.id, {
      name: editMaterialForm.name,
      beli: Number(editMaterialForm.beli) || 0,
      jual: Number(editMaterialForm.jual) || 0,
      coa: editMaterialForm.coa,
      coaPiutang: editMaterialForm.coaPiutang,
      coaPendapatan: editMaterialForm.coaPendapatan,
      aktif: editMaterialForm.aktif,
    });
    setEditMaterialModal(false);
    setSelectedMaterial(null);
  };

  const handleSubmitArmada = (e) => {
    e.preventDefault();
    if (!armadaForm.nopol) return;
    addArmada({
      ...armadaForm,
      panjangCm: Number(armadaForm.panjangCm) || 0,
      lebarCm: Number(armadaForm.lebarCm) || 0,
      tinggiCm: Number(armadaForm.tinggiCm) || 0,
      tahun: Number(armadaForm.tahun) || new Date().getFullYear(),
    });
    setArmadaForm({
      nopol: '',
      panjangCm: '',
      lebarCm: '',
      tinggiCm: '',
      aktif: true,
      merk: 'Hino',
      vin: '',
      mesin: '',
      tahun: '',
    });
    setModalOpen(false);
  };

  const handleOpenEditArmada = (arm) => {
    setSelectedArmada(arm);
    setEditArmadaForm({
      id: arm.id,
      nopol: arm.nopol || '',
      panjangCm: arm.panjangCm ? arm.panjangCm : '',
      lebarCm: arm.lebarCm ? arm.lebarCm : '',
      tinggiCm: arm.tinggiCm ? arm.tinggiCm : '',
      aktif: arm.aktif ?? true,
      merk: arm.merk || 'Hino',
      vin: arm.vin || '',
      mesin: arm.mesin || '',
      tahun: arm.tahun || '',
    });
    setEditArmadaModal(true);
  };

  const handleUpdateArmada = (e) => {
    e.preventDefault();
    if (!editArmadaForm.id) return;
    updateArmada(editArmadaForm.id, {
      nopol: editArmadaForm.nopol.toUpperCase(),
      panjangCm: Number(editArmadaForm.panjangCm) || 0,
      lebarCm: Number(editArmadaForm.lebarCm) || 0,
      tinggiCm: Number(editArmadaForm.tinggiCm) || 0,
      aktif: editArmadaForm.aktif,
      merk: editArmadaForm.merk,
      vin: editArmadaForm.vin,
      mesin: editArmadaForm.mesin,
      tahun: Number(editArmadaForm.tahun) || new Date().getFullYear(),
    });
    setEditArmadaModal(false);
    setSelectedArmada(null);
  };

  const handleSubmitCustomer = (e) => {
    e.preventDefault();
    if (!customerForm.name) return;
    const prefix =
      customerForm.kodePrefix ||
      `${customerForm.name.slice(0, 2).toUpperCase()} ${Math.floor(100 + Math.random() * 900)}`;
    const jbuPrefix = customerForm.jenisBadanUsaha.split('-')[0] || customerForm.jenisBadanUsaha;
    addCustomer({
      ...customerForm,
      kodePrefix: prefix,
      alias: customerForm.alias || `${jbuPrefix} ${customerForm.name}`,
    });
    setCustomerForm({
      jenisBadanUsaha: 'PT-Perusahaan Terbatas',
      name: '',
      alias: '',
      alamat: '',
      npwp: '',
      telepon: '',
      kodePrefix: '',
    });
    setModalOpen(false);
  };

  const handleSubmitBank = (e) => {
    e.preventDefault();
    if (!bankForm.namaBank) return;
    addBank(bankForm);
    setBankForm({ namaBank: '', namaAlias: '', kodeSwift: '', kodeBank: '' });
    setModalOpen(false);
  };

  const handleOpenEditBank = (b) => {
    setSelectedBank(b);
    setEditBankForm({
      id: b.id,
      namaBank: b.namaBank || '',
      namaAlias: b.namaBank || '',
      kodeSwift: b.kodeSwift || '',
      kodeBank: b.kodeBank || '',
    });
    setEditBankModal(true);
  };

  const handleUpdateBank = (e) => {
    e.preventDefault();
    if (!editBankForm.id) return;
    updateBank(editBankForm.id, {
      namaBank: editBankForm.namaBank.toUpperCase(),
      namaAlias: editBankForm.namaBank.toUpperCase(),
      kodeSwift: editBankForm.kodeSwift.toUpperCase(),
      kodeBank: editBankForm.kodeBank,
    });
    setEditBankModal(false);
    setSelectedBank(null);
  };

  const handleSubmitRekening = (e) => {
    e.preventDefault();
    if (!rekeningForm.nomorRekening || !rekeningForm.bank) return;
    addBankAccount(rekeningForm);
    setRekeningForm({
      bank: '',
      jenisRekening: '',
      nomorRekening: '',
      rekeningAtasNama: '',
      namaAlias: '',
    });
    setModalOpen(false);
  };

  const handleSubmitCurrency = (e) => {
    e.preventDefault();
    if (!currencyForm.code) {
      addToast(tr('Kode mata uang wajib diisi!', 'Currency code is required!'), 'warning');
      return;
    }
    const cleanCode = currencyForm.code.trim().toUpperCase();
    if (currenciesList.some((c) => c.code.toUpperCase() === cleanCode)) {
      addToast(
        tr(
          `Mata uang "${cleanCode}" sudah terdaftar di sistem!`,
          `Currency "${cleanCode}" is already registered in the system!`
        ),
        'error'
      );
      return;
    }
    addCurrency({
      ...currencyForm,
      code: cleanCode,
      name: currencyForm.name || cleanCode,
      englishName: currencyForm.englishName || cleanCode,
      symbol: currencyForm.symbol || cleanCode,
      formatSample: currencyForm.formatSample || `${currencyForm.symbol || cleanCode} 1,250.00`,
      formatPresisi: currencyForm.formatPresisi || '24.50 m³',
      lingkupModul:
        Array.isArray(currencyForm.lingkupModul) && currencyForm.lingkupModul.length > 0
          ? currencyForm.lingkupModul
          : ['Pre Order Customer', 'Kontrak Vendor Valas'],
      isBase: false,
      aktif: true,
    });
    setCurrencyForm({
      code: '',
      isoCode: '',
      name: '',
      englishName: '',
      symbol: '',
      country: '',
      pemisahRibuan: 'Titik (.)',
      pemisahDesimal: 'Koma (,)',
      formatSample: '',
      presisi: '2 Digit Desimal',
      formatPresisi: '24.50 m³',
      pajak: 'Non-PPN / Transaksi Valas',
      deskripsi: '',
      lingkupModul: ['Pre Order Customer', 'Kontrak Vendor Valas'],
    });
    setModalOpen(false);
  };

  const activeUsers = (users && users.length > 0) ? users : usersList;

  // Search & Filter State
  const searchInputRef = useRef(null);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc'); // 'asc' | 'desc'
  const [selectedIds, setSelectedIds] = useState([]);
  const [copiedId, setCopiedId] = useState(null);

  // Reset selected items when changing tabs
  useEffect(() => {
    setSelectedIds([]);
  }, [currentTab]);

  // Keyboard shortcut listener: Press '/' to focus search input
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Sorting helper
  const handleToggleSort = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  // Copy helper
  const handleCopyText = async (text, label = tr('Nomor', 'Number')) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(text);
      addToast(tr(`${label} ${text} berhasil disalin!`, `${label} ${text} copied!`), 'success');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      addToast(tr(`Gagal menyalin ${label}`, `Failed to copy ${label}`), 'error');
    }
  };

  // Selection helpers
  const handleToggleSelectAll = (items) => {
    const allIds = items.map((it) => it.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !allIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...allIds])));
    }
  };

  const handleToggleSelectItem = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Tab descriptions
  const tabDescriptions = {
    supplier: tr(
      'Kelola data mitra tambang, legalitas PKP, rekening bank settlement, dan kontak operasional.',
      'Manage mining partner data, PKP legality, settlement bank accounts, and operational contacts.'
    ),
    material: tr(
      'Daftar jenis agregat, batu split, pasir cor, base course, standar harga beli & jual per m³.',
      'List of aggregate types, split stone, concrete sand, base course, and standard buy & sell prices per m³.'
    ),
    customer: tr(
      'Manajemen kontraktor mitra, prefix surat jalan, alamat pengiriman, dan status kontrak.',
      'Manage partner contractors, delivery note prefixes, shipping addresses, and contract status.'
    ),
    armada: tr(
      'Monitoring unit dump truck & tronton, nomor polisi, kapasitas m³, sopir utama, dan ritase.',
      'Monitor dump truck & tronton units, license plates, m³ capacity, primary drivers, and trips.'
    ),
    bank: tr(
      'Direktori perbankan nasional mitra transaksi, kode kliring transfer, dan standardisasi SWIFT.',
      'Directory of partner national banks, transfer clearing codes, and SWIFT standardization.'
    ),
    rekening: tr(
      'Daftar rekening bank perusahaan untuk penerimaan pembayaran invoice dan pencairan kas BKK.',
      'Company bank accounts for invoice payment receipts and cash disbursement (BKK).'
    ),
    pengguna: tr(
      'Kontrol hak akses sistem, peran operasional (Admin, Super Admin), dan persetujuan akun.',
      'Control system access rights, operational roles (Admin, Super Admin), and account approvals.'
    ),
    'mata-uang': tr(
      'Konfigurasi mata uang acuan buku besar akuntansi PT BAS (IDR / Rupiah Indonesia).',
      'Configure PT BAS accounting general ledger reference currency (IDR / Indonesian Rupiah).'
    ),
  };

  // Memoized Filtered & Sorted Datasets
  const filteredSuppliers = useMemo(() => {
    return suppliers
      .filter((s) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (s.name && s.name.toLowerCase().includes(query)) ||
          (s.penerima && s.penerima.toLowerCase().includes(query)) ||
          (s.noRekening && s.noRekening.includes(searchQuery)) ||
          (s.bank && s.bank.toLowerCase().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && s.aktif) ||
          (statusFilter === 'inactive' && !s.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'name') return (a.name || '').localeCompare(b.name || '') * mult;
        if (sortField === 'bank') return (a.bank || '').localeCompare(b.bank || '') * mult;
        if (sortField === 'penerima') return (a.penerima || '').localeCompare(b.penerima || '') * mult;
        if (sortField === 'status') return ((a.aktif === b.aktif) ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [suppliers, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredMaterials = useMemo(() => {
    return materials
      .filter((m) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (m.name && m.name.toLowerCase().includes(query)) ||
          (m.category && m.category.toLowerCase().includes(query)) ||
          (m.satuan && m.satuan.toLowerCase().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && m.aktif) ||
          (statusFilter === 'inactive' && !m.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'name') return (a.name || '').localeCompare(b.name || '') * mult;
        if (sortField === 'category') return (a.category || '').localeCompare(b.category || '') * mult;
        if (sortField === 'beli') return ((a.beli || 0) - (b.beli || 0)) * mult;
        if (sortField === 'jual') return ((a.jual || 0) - (b.jual || 0)) * mult;
        if (sortField === 'margin') {
          const marginA = (a.jual || 0) - (a.beli || 0);
          const marginB = (b.jual || 0) - (b.beli || 0);
          return (marginA - marginB) * mult;
        }
        if (sortField === 'status') return ((a.aktif === b.aktif) ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [materials, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredArmada = useMemo(() => {
    return armadaList
      .filter((a) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (a.nopol && a.nopol.toLowerCase().includes(query)) ||
          (a.merk && a.merk.toLowerCase().includes(query)) ||
          (a.tahun && a.tahun.toString().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && a.aktif) ||
          (statusFilter === 'inactive' && !a.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'nopol' || sortField === 'name') return (a.nopol || '').localeCompare(b.nopol || '') * mult;
        if (sortField === 'merk') return (a.merk || '').localeCompare(b.merk || '') * mult;
        if (sortField === 'tahun') return ((parseInt(a.tahun, 10) || 0) - (parseInt(b.tahun, 10) || 0)) * mult;
        if (sortField === 'kapasitas') return ((parseFloat(a.kapasitas) || 0) - (parseFloat(b.kapasitas) || 0)) * mult;
        if (sortField === 'status') return ((a.aktif === b.aktif) ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [armadaList, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredCustomers = useMemo(() => {
    return customers
      .filter((c) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (c.name && c.name.toLowerCase().includes(query)) ||
          (c.kodePrefix && c.kodePrefix.toLowerCase().includes(query)) ||
          (c.alamat && c.alamat.toLowerCase().includes(query)) ||
          (c.telepon && c.telepon.toLowerCase().includes(query)) ||
          (c.npwp && c.npwp.toLowerCase().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && c.aktif) ||
          (statusFilter === 'inactive' && !c.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'name') return (a.name || '').localeCompare(b.name || '') * mult;
        if (sortField === 'kodePrefix') return (a.kodePrefix || '').localeCompare(b.kodePrefix || '') * mult;
        if (sortField === 'alamat') return (a.alamat || '').localeCompare(b.alamat || '') * mult;
        if (sortField === 'status') return ((a.aktif === b.aktif) ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [customers, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredBanks = useMemo(() => {
    return banks
      .filter((b) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (b.namaBank && b.namaBank.toLowerCase().includes(query)) ||
          (b.namaAlias && b.namaAlias.toLowerCase().includes(query)) ||
          (b.kodeBank && b.kodeBank.toLowerCase().includes(query)) ||
          (b.kodeSwift && b.kodeSwift.toLowerCase().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && b.aktif) ||
          (statusFilter === 'inactive' && !b.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'namaBank' || sortField === 'name') return (a.namaBank || '').localeCompare(b.namaBank || '') * mult;
        if (sortField === 'namaAlias') return (a.namaAlias || '').localeCompare(b.namaAlias || '') * mult;
        if (sortField === 'kodeBank') return (a.kodeBank || '').localeCompare(b.kodeBank || '') * mult;
        if (sortField === 'kodeSwift') return (a.kodeSwift || '').localeCompare(b.kodeSwift || '') * mult;
        if (sortField === 'status') return ((a.aktif === b.aktif) ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [banks, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredAccounts = useMemo(() => {
    return bankAccounts
      .filter((r) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (r.nomorRekening && r.nomorRekening.includes(searchQuery)) ||
          (r.rekeningAtasNama && r.rekeningAtasNama.toLowerCase().includes(query)) ||
          (r.bank && r.bank.toLowerCase().includes(query)) ||
          (r.jenisRekening && r.jenisRekening.toLowerCase().includes(query)) ||
          (r.namaAlias && r.namaAlias.toLowerCase().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && r.aktif) ||
          (statusFilter === 'inactive' && !r.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'bank' || sortField === 'name') return (a.bank || '').localeCompare(b.bank || '') * mult;
        if (sortField === 'nomorRekening') return (a.nomorRekening || '').localeCompare(b.nomorRekening || '') * mult;
        if (sortField === 'rekeningAtasNama') return (a.rekeningAtasNama || '').localeCompare(b.rekeningAtasNama || '') * mult;
        if (sortField === 'status') return ((a.aktif === b.aktif) ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [bankAccounts, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredUsers = useMemo(() => {
    return activeUsers
      .filter((u) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          (u.name && u.name.toLowerCase().includes(query)) ||
          (u.email && u.email.toLowerCase().includes(query)) ||
          (u.role && u.role.toLowerCase().includes(query)) ||
          (u.roleLabel && u.roleLabel.toLowerCase().includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && (u.aktif === 1 || u.aktif === true)) ||
          (statusFilter === 'inactive' && (!u.aktif || u.aktif === 0));
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'name') return (a.name || '').localeCompare(b.name || '') * mult;
        if (sortField === 'email') return (a.email || '').localeCompare(b.email || '') * mult;
        if (sortField === 'role') return (a.role || '').localeCompare(b.role || '') * mult;
        if (sortField === 'status') {
          const aActive = a.aktif === 1 || a.aktif === true;
          const bActive = b.aktif === 1 || b.aktif === true;
          return (aActive === bActive ? 0 : aActive ? -1 : 1) * mult;
        }
        return 0;
      });
  }, [activeUsers, searchQuery, statusFilter, sortField, sortOrder]);

  const filteredCurrencies = useMemo(() => {
    return currenciesList
      .filter((c) => {
        const query = searchQuery.toLowerCase();
        const matchQuery =
          !query ||
          (c.code && c.code.toLowerCase().includes(query)) ||
          (c.name && c.name.toLowerCase().includes(query)) ||
          (c.englishName && c.englishName.toLowerCase().includes(query)) ||
          (c.symbol && c.symbol.toLowerCase().includes(query)) ||
          (c.isoCode && c.isoCode.includes(query));
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'active' && c.aktif) ||
          (statusFilter === 'inactive' && !c.aktif);
        return matchQuery && matchStatus;
      })
      .sort((a, b) => {
        const mult = sortOrder === 'asc' ? 1 : -1;
        if (sortField === 'name') return (a.name || '').localeCompare(b.name || '') * mult;
        if (sortField === 'code') return (a.code || '').localeCompare(b.code || '') * mult;
        if (sortField === 'status') return (a.aktif === b.aktif ? 0 : a.aktif ? -1 : 1) * mult;
        return 0;
      });
  }, [currenciesList, searchQuery, statusFilter, sortField, sortOrder]);

  const masterSubgroups = [
    {
      id: 'operasional',
      label: tr('Operasional Lapangan', 'Field Operations'),
      tag: tr('Operasional', 'Operations'),
      items: [
        { key: 'supplier', label: tr('Data Supplier', 'Supplier Data'), shortLabel: tr('Supplier', 'Supplier'), count: suppliers.length, icon: HardHat },
        { key: 'material', label: tr('Data Material', 'Material Data'), shortLabel: tr('Material', 'Material'), count: materials.length, icon: Mountain },
        { key: 'customer', label: tr('Data Customer', 'Customer Data'), shortLabel: tr('Customer', 'Customer'), count: customers.length, icon: Building2 },
        { key: 'armada', label: tr('Data Armada', 'Fleet Data'), shortLabel: tr('Armada Truk', 'Truck Fleet'), count: armadaList.length, icon: Truck },
      ],
    },
    {
      id: 'finansial',
      label: tr('Finansial & Bank', 'Finance & Banking'),
      tag: tr('Finansial', 'Finance'),
      items: [
        { key: 'bank', label: tr('Data Bank', 'Bank Data'), shortLabel: tr('Bank Mitra', 'Partner Bank'), count: banks.length, icon: Landmark },
        { key: 'rekening', label: tr('Data Rekening Bank', 'Bank Account Data'), shortLabel: tr('Rekening Bank', 'Bank Account'), count: bankAccounts.length, icon: CreditCard },
        { key: 'mata-uang', label: tr('Data Mata Uang', 'Currency Data'), shortLabel: tr('Mata Uang', 'Currency'), count: currenciesList.length, icon: Coins },
      ],
    },
    {
      id: 'pengguna',
      label: tr('Akses & Pengguna', 'Access & Users'),
      tag: tr('Akses', 'Access'),
      items: [
        { key: 'pengguna', label: tr('Data Pengguna', 'User Data'), shortLabel: tr('Pengguna Sistem', 'System User'), count: activeUsers.length, icon: Users },
      ],
    },
  ];

  // Flattened for easy lookup
  const categories = masterSubgroups.flatMap((g) => g.items);

  // Active item
  const activeItem = categories.find((it) => it.key === currentTab) || categories[0];
  const ActiveIcon = activeItem?.icon || HardHat;

  // Total and filtered counts for the active tab
  const currentListCount = useMemo(() => {
    switch (currentTab) {
      case 'supplier': return { filtered: filteredSuppliers.length, total: suppliers.length };
      case 'material': return { filtered: filteredMaterials.length, total: materials.length };
      case 'armada': return { filtered: filteredArmada.length, total: armadaList.length };
      case 'customer': return { filtered: filteredCustomers.length, total: customers.length };
      case 'bank': return { filtered: filteredBanks.length, total: banks.length };
      case 'rekening': return { filtered: filteredAccounts.length, total: bankAccounts.length };
      case 'pengguna': return { filtered: filteredUsers.length, total: activeUsers.length };
      case 'mata-uang': return { filtered: filteredCurrencies.length, total: currenciesList.length };
      default: return { filtered: 0, total: 0 };
    }
  }, [currentTab, filteredSuppliers, filteredMaterials, filteredArmada, filteredCustomers, filteredBanks, filteredAccounts, filteredUsers, filteredCurrencies, suppliers, materials, armadaList, customers, banks, bankAccounts, activeUsers, currenciesList]);

  // Export to CSV Generator (Standard UTF-8 BOM)
  const handleExportCSV = (customItems = null) => {
    let filename = `PT_BAS_Master_${currentTab.toUpperCase()}_${new Date().toISOString().slice(0, 10)}.csv`;
    let headers = [];
    let rows = [];

    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    if (currentTab === 'supplier') {
      const list = customItems || filteredSuppliers;
      headers = [
        tr('ID / Kode', 'ID / Code'),
        tr('Nama Supplier', 'Supplier Name'),
        tr('Bank Mitra', 'Partner Bank'),
        tr('Nomor Rekening', 'Account Number'),
        tr('Penerima (a/n)', 'Recipient (a/n)'),
        tr('Status PKP', 'PKP Status'),
        tr('Status Operasional', 'Operational Status'),
      ];
      rows = list.map((s) => [
        s.idProgram || s.id,
        s.name,
        s.bank,
        `'${s.noRekening}`,
        s.penerima,
        s.pkp ? 'PKP' : 'Non-PKP',
        s.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'material') {
      const list = customItems || filteredMaterials;
      headers = [
        'ID',
        tr('Nama Material', 'Material Name'),
        tr('Kategori', 'Category'),
        tr('Satuan', 'Unit'),
        tr('Harga Beli (Rp)', 'Buy Price (Rp)'),
        tr('Harga Jual (Rp)', 'Sell Price (Rp)'),
        tr('Margin (Rp)', 'Margin (Rp)'),
        tr('Tarif PPh (%)', 'PPh Rate (%)'),
        'Status',
      ];
      rows = list.map((m) => [
        m.id,
        m.name,
        m.category || '-',
        m.satuan || 'm3',
        m.beli || 0,
        m.jual || 0,
        (m.jual || 0) - (m.beli || 0),
        m.pphRate || 0,
        m.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'armada') {
      const list = customItems || filteredArmada;
      headers = [
        'ID',
        tr('Nomor Polisi', 'License Plate'),
        tr('Merk', 'Brand'),
        tr('Tahun', 'Year'),
        tr('Dimensi Bak (P x L x T)', 'Bed Dimensions (L x W x H)'),
        tr('Kapasitas (m3)', 'Capacity (m3)'),
        'Status',
      ];
      rows = list.map((a) => [
        a.id,
        a.nopol,
        a.merk,
        a.tahun || '-',
        `${a.panjangCm || '-'} x ${a.lebarCm || '-'} x ${a.tinggiCm || '-'} cm`,
        a.kapasitas || 0,
        a.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'customer') {
      const list = customItems || filteredCustomers;
      headers = [
        'ID',
        tr('Kode Prefix', 'Prefix Code'),
        tr('Nama Customer', 'Customer Name'),
        tr('Alamat Proyek/Kantor', 'Project/Office Address'),
        tr('Telepon', 'Phone'),
        'NPWP',
        'Status',
      ];
      rows = list.map((c) => [
        c.id,
        c.kodePrefix || '-',
        c.name,
        c.alamat || '-',
        `'${c.telepon || '-'}`,
        c.npwp || '-',
        c.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'bank') {
      const list = customItems || filteredBanks;
      headers = [
        'ID',
        tr('Nama Alias', 'Alias Name'),
        tr('Nama Bank Resmi', 'Official Bank Name'),
        tr('Kode Bank', 'Bank Code'),
        tr('Kode SWIFT', 'SWIFT Code'),
        'Status',
      ];
      rows = list.map((b) => [
        b.id,
        b.namaAlias || b.namaBank,
        b.namaBank,
        b.kodeBank || '-',
        b.kodeSwift || '-',
        b.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'rekening') {
      const list = customItems || filteredAccounts;
      headers = [
        'ID',
        'Bank',
        tr('Nomor Rekening', 'Account Number'),
        tr('Atas Nama', 'Account Holder'),
        tr('Jenis Rekening', 'Account Type'),
        'Alias / Label',
        'Status',
      ];
      rows = list.map((r) => [
        r.id,
        r.bank,
        `'${r.nomorRekening}`,
        r.rekeningAtasNama,
        r.jenisRekening || tr('Utama', 'Primary'),
        r.namaAlias || '-',
        r.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'pengguna') {
      const list = customItems || filteredUsers;
      headers = [
        'ID',
        tr('Nama Pengguna', 'User Name'),
        'Email',
        tr('Role / Peran', 'Role'),
        tr('Status Akun', 'Account Status'),
      ];
      rows = list.map((u) => [
        u.id,
        u.name,
        u.email,
        u.roleLabel || u.role,
        (u.aktif === 1 || u.aktif === true) ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive'),
      ]);
    } else if (currentTab === 'mata-uang') {
      const list = customItems || filteredCurrencies;
      headers = [
        tr('Kode ISO', 'ISO Code'),
        tr('Nama Mata Uang', 'Currency Name'),
        tr('Simbol', 'Symbol'),
        tr('Format Desimal', 'Decimal Format'),
        tr('Ketentuan Pajak', 'Tax Provision'),
        'Status',
      ];
      rows = list.map((c) => [
        `${c.code} (${c.isoCode})`,
        c.name,
        c.symbol,
        `${c.presisi} (${c.formatPresisi})`,
        c.pajak,
        c.aktif ? tr('Mata Uang Basis Sistem (Aktif)', 'System Base Currency (Active)') : tr('Non-Aktif', 'Inactive'),
      ]);
    }

    if (rows.length === 0) {
      addToast(tr('Tidak ada data untuk diekspor', 'No data to export'), 'warning');
      return;
    }

    const csvContent =
      '\uFEFF' +
      [
        headers.map(escapeCSV).join(';'),
        ...rows.map((r) => r.map(escapeCSV).join(';')),
      ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast(
      tr(`Berhasil mengekspor ${rows.length} data ke CSV!`, `Successfully exported ${rows.length} records to CSV!`),
      'success'
    );
  };

  // Guard: Data Master hanya dapat diakses oleh Super Admin
  if (!isSuperAdmin) {
    return (
      <div className="p-8 text-center font-mono space-y-4">
        <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 max-w-md mx-auto">
          <Shield className="w-8 h-8 text-rose-400 mx-auto mb-3" />
          <h2 className="text-base font-bold text-white mb-2">{tr('Akses Dibatasi', 'Access Restricted')}</h2>
          <p className="text-xs text-neutral-300">
            {tr(
              'Fitur Data Master hanya dapat diakses dan dikelola oleh Super Admin.',
              'Master Data features can only be accessed and managed by Super Admin.'
            )}
          </p>
          <button
            onClick={() => navigate('/')}
            className="mt-4 px-4 py-2 rounded-lg bg-[#F4511E] text-white text-xs font-bold cursor-pointer hover:bg-[#D84315] transition-colors"
          >
            {tr('Kembali ke Dashboard', 'Back to Dashboard')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-20 relative min-h-screen">
      {/* 1. Unified Master Page Header (Section 4.1) */}
      <div className="master-header-card bg-gradient-to-r from-[#121822]/95 via-[#161F2C]/90 to-[#121822]/95 border border-[#1E2938] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          {/* Title & Description */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F4511E]/25 to-[#FF8A65]/10 border border-[#F4511E]/40 text-[#F4511E] flex items-center justify-center font-bold shadow-md shadow-orange-500/10 shrink-0">
              <ActiveIcon className="w-5.5 h-5.5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  {activeItem.label}
                </h1>
                <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-black/40 border border-white/10 text-neutral-200 font-medium">
                  {currentListCount.total} {tr('entitas', 'entities')}
                </span>
              </div>
              <p className="text-xs text-neutral-400 max-w-2xl mt-1 leading-relaxed">
                {tabDescriptions[currentTab] || tr('Kelola dan atur parameter referensi data master sistem.', 'Manage and configure system master data reference parameters.')}
              </p>
            </div>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            icon={Download}
            onClick={() => handleExportCSV()}
            className="bg-[#151D28] hover:bg-[#1D2838] text-neutral-200 border-[#223044] hover:text-white text-xs font-medium cursor-pointer shadow-xs"
            title={tr('Unduh seluruh data hasil pencarian & filter ke CSV', 'Download all search & filter results to CSV')}
          >
            {tr('Ekspor CSV', 'Export CSV')}
          </Button>

          {currentTab === 'pengguna' ? (
            <Button
              size="sm"
              variant="primary"
              icon={Plus}
              onClick={() => setAddUserModal(true)}
              className="whitespace-nowrap font-medium bg-[#F4511E] hover:bg-[#D84315] text-xs shadow-md shadow-orange-500/20 cursor-pointer"
            >
              {tr('Tambah Pengguna', 'Add User')}
            </Button>
          ) : ['supplier', 'material', 'armada', 'customer', 'bank', 'rekening', 'mata-uang'].includes(currentTab) ? (
            <Button
              size="sm"
              variant="primary"
              icon={Plus}
              onClick={() => setModalOpen(true)}
              className="whitespace-nowrap font-medium bg-[#F4511E] hover:bg-[#D84315] text-xs shadow-md shadow-orange-500/20 cursor-pointer"
            >
              {tr(`Tambah ${activeItem.shortLabel}`, `Add ${activeItem.shortLabel}`)}
            </Button>
          ) : null}
        </div>
      </div>

      <Breadcrumbs className="mb-0" />

      {/* 2. Unified Data Toolbar (Search, Filter, Count & View Mode Toggle) */}
      <div className="master-toolbar bg-[#14171A]/90 backdrop-blur-md border border-[#22262A] rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-sm">
        {/* Left: Search with / shortcut hint & Status Filter */}
        <div className="flex items-center gap-2.5 flex-1 flex-wrap sm:flex-nowrap">
          <SearchBar
            ref={searchInputRef}
            containerClassName="flex-1 max-w-md"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery('')}
            placeholder={tr(
              `Cari ${activeItem.shortLabel.toLowerCase()}... (tekan / untuk cari)`,
              `Search ${activeItem.shortLabel.toLowerCase()}... (press / to search)`
            )}
            shortcut="/"
            size="md"
          />

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Select
              icon={Filter}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              size="sm"
              containerClassName="min-w-[145px]"
              searchPlaceholder={tr('Cari status...', 'Search status...')}
              className="rounded-xl font-medium"
            >
              <option value="all">{tr('Semua Status', 'All Status')}</option>
              <option value="active">{tr('Hanya Aktif', 'Active Only')}</option>
              <option value="inactive">{tr('Hanya Non-Aktif', 'Inactive Only')}</option>
            </Select>

            {/* Quick Select All Toggle in Toolbar */}
            {currentListCount.filtered > 0 && currentTab !== 'customer' && (
              <label
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0E1012] border border-[#22262A] text-neutral-300 text-xs cursor-pointer hover:border-[#F4511E]/40 transition-colors select-none shrink-0"
                title={tr('Pilih Semua / Batal Pilih', 'Select All / Deselect All')}
              >
                <input
                  type="checkbox"
                  className="cursor-pointer"
                  checked={(() => {
                    let list = [];
                    if (currentTab === 'supplier') list = filteredSuppliers;
                    else if (currentTab === 'material') list = filteredMaterials;
                    else if (currentTab === 'armada') list = filteredArmada;
                    else if (currentTab === 'customer') list = filteredCustomers;
                    else if (currentTab === 'bank') list = filteredBanks;
                    else if (currentTab === 'rekening') list = filteredAccounts;
                    else if (currentTab === 'pengguna') list = filteredUsers;
                    else if (currentTab === 'mata-uang') list = filteredCurrencies;
                    return list.length > 0 && list.every((it) => selectedIds.includes(it.id));
                  })()}
                  onChange={() => {
                    let list = [];
                    if (currentTab === 'supplier') list = filteredSuppliers;
                    else if (currentTab === 'material') list = filteredMaterials;
                    else if (currentTab === 'armada') list = filteredArmada;
                    else if (currentTab === 'customer') list = filteredCustomers;
                    else if (currentTab === 'bank') list = filteredBanks;
                    else if (currentTab === 'rekening') list = filteredAccounts;
                    else if (currentTab === 'pengguna') list = filteredUsers;
                    else if (currentTab === 'mata-uang') list = filteredCurrencies;
                    handleToggleSelectAll(list);
                  }}
                />
                <span className="text-[11px] font-mono hidden sm:inline">{tr('Pilih Semua', 'Select All')}</span>
              </label>
            )}
          </div>
        </div>

        {/* Right: Counter Chip & View Mode Toggle */}
        <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
          <div className="text-[11px] font-mono text-neutral-400 px-2 py-1 rounded-lg bg-black/20 border border-white/5">
            {tr('Menampilkan', 'Showing')} <span className="text-[#FF7043] font-bold">{currentListCount.filtered}</span> {tr('dari', 'of')} {currentListCount.total} {tr('data', 'items')}
          </div>

          {/* Opsi Tampilan Grid / List */}
          <ViewToggle viewMode={viewMode} onChange={handleSetViewMode} />
        </div>
      </div>

      {/* Floating Bulk Action Bar (Multi-select) */}
      <AnimatePresence>
        {selectedIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#121822]/95 backdrop-blur-md border border-[#F4511E]/40 shadow-2xl rounded-2xl px-4 py-2.5 flex items-center gap-4 text-xs"
          >
            <div className="flex items-center gap-2 text-white font-medium">
              <CheckSquare className="w-4 h-4 text-[#F4511E]" />
              <span>
                <strong className="text-[#FF7043]">{selectedIds.length}</strong> {tr('data dipilih', 'items selected')}
              </span>
            </div>

            <div className="h-4 w-px bg-white/15" />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAskBulkDelete}
                className="px-3 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white font-medium transition-all flex items-center gap-1.5 shadow-xs cursor-pointer border border-rose-500/30 active:scale-95"
                title={tr('Hapus data yang dipilih', 'Delete selected items')}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {tr('Hapus Terpilih', 'Delete Selected')}
              </button>

              <button
                type="button"
                onClick={() => {
                  let list = [];
                  if (currentTab === 'supplier') list = filteredSuppliers.filter((s) => selectedIds.includes(s.id));
                  else if (currentTab === 'material') list = filteredMaterials.filter((m) => selectedIds.includes(m.id));
                  else if (currentTab === 'armada') list = filteredArmada.filter((a) => selectedIds.includes(a.id));
                  else if (currentTab === 'customer') list = filteredCustomers.filter((c) => selectedIds.includes(c.id));
                  else if (currentTab === 'bank') list = filteredBanks.filter((b) => selectedIds.includes(b.id));
                  else if (currentTab === 'rekening') list = filteredAccounts.filter((r) => selectedIds.includes(r.id));
                  else if (currentTab === 'pengguna') list = filteredUsers.filter((u) => selectedIds.includes(u.id));
                  else if (currentTab === 'mata-uang') list = filteredCurrencies.filter((c) => selectedIds.includes(c.id));
                  handleExportCSV(list);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#F4511E] hover:bg-[#D84315] text-white font-medium transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {tr('Ekspor Terpilih', 'Export Selected')}
              </button>

              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-neutral-300 hover:text-white transition-all cursor-pointer font-medium"
              >
                {tr('Batalkan', 'Cancel')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dynamic Tab Content with View Transitions and Grid/List options */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentTab}-${viewMode}`}
          initial={{ opacity: 0, y: 10, scale: 0.995 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.995 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="w-full"
        >
          {/* ======================================================== */}
          {/* 1. DATA SUPPLIER */}
          {/* ======================================================== */}
          {currentTab === 'supplier' && (() => {
            const filtered = filteredSuppliers;

            return (
              <div className="space-y-3.5">
                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={HardHat}
                    title={tr('Supplier', 'Supplier')}
                    description={tr(
                      'Kelola dan catat mitra tambang batu, pasir, agregat serta data rekening settlement.',
                      'Manage and record stone, sand, aggregate mining partners and settlement bank account data.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    onAdd={() => setModalOpen(true)}
                    entityLabel={tr('Supplier', 'Supplier')}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id))}
                                onChange={() => handleToggleSelectAll(filtered)}
                                title={tr('Pilih semua supplier', 'Select all suppliers')}
                              />
                            </th>
                            <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-24" tr={tr} />
                            <SortHeader field="name" label={tr('Nama Supplier', 'Supplier Name')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3 font-mono text-[11px] text-neutral-400">{tr('Material yang Disuplai', 'Supplied Materials')}</th>
                            <SortHeader field="bank" label={tr('Bank & No. Rekening', 'Bank & Account No.')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="penerima" label={tr('Penerima (a/n)', 'Recipient (a/n)')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3 w-20">PKP</th>
                            <th className="p-3 text-center w-28">{tr('Aksi', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((sup) => (
                            <tr key={sup.id} className="hover:bg-[#181B1E]/60 transition-colors">
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(sup.id)}
                                  onChange={() => handleToggleSelectItem(sup.id)}
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleSupplierStatus(sup.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${sup.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={sup.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${sup.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[11px] font-mono text-neutral-400">
                                    {sup.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-[#F4511E]/10 border border-[#F4511E]/20 text-[#F4511E] flex items-center justify-center font-bold text-xs shrink-0 font-mono">
                                    {sup.name.slice(0, 2).toUpperCase()}
                                  </div>
                                  <span className="font-bold text-white uppercase tracking-wide">
                                    {sup.name}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                {sup.materials && sup.materials.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-1 max-w-[240px]">
                                    {sup.materials.slice(0, 3).map((m) => (
                                      <span
                                        key={m.id || m.materialId}
                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/25 uppercase font-mono"
                                      >
                                        {m.name}
                                      </span>
                                    ))}
                                    {sup.materials.length > 3 && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenSupplierMaterials(sup)}
                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono text-neutral-400 bg-neutral-800 border border-neutral-700 hover:text-white cursor-pointer"
                                        title={sup.materials.slice(3).map((m) => m.name).join(', ')}
                                      >
                                        +{sup.materials.length - 3}
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSupplierMaterials(sup)}
                                    className="text-[11px] text-amber-500/70 hover:text-amber-400 underline decoration-dashed cursor-pointer font-mono"
                                  >
                                    + {tr('Atur Material', 'Set Materials')}
                                  </button>
                                )}
                              </td>
                              <td className="p-3 font-mono text-neutral-300">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-white">{sup.bank}</span>
                                  <span>-</span>
                                  <span>{sup.noRekening}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(sup.noRekening, tr('Nomor Rekening', 'Account Number'))}
                                    className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ml-1"
                                    title={tr('Salin Nomor Rekening', 'Copy Account Number')}
                                  >
                                    {copiedId === sup.noRekening ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="p-3 uppercase text-neutral-300 tracking-tight">
                                {sup.penerima}
                              </td>
                              <td className="p-3">
                                {sup.pkp ? (
                                  <Badge size="xs" variant="success" dot>
                                    PKP
                                  </Badge>
                                ) : (
                                  <span className="text-[11px] text-neutral-500 font-mono">Non-PKP</span>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSupplierMaterials(sup)}
                                    className="p-1.5 rounded-md bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-black transition-all cursor-pointer border border-amber-500/30"
                                    title={tr('Katalog Material Supplier', 'Supplier Material Catalog')}
                                  >
                                    <Layers className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditSupplier(sup)}
                                    className="p-1.5 rounded-md bg-[#F4511E]/10 hover:bg-[#F4511E] text-[#F4511E] hover:text-white transition-all cursor-pointer border border-[#F4511E]/30"
                                    title={tr('Perbarui Data Supplier', 'Update Supplier Data')}
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Trash2}
                                    onClick={() => handleAskDelete('supplier', sup.id, sup.name)}
                                    className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30"
                                    title={tr('Hapus Supplier', 'Delete Supplier')}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    {filtered.map((sup) => (
                      <motion.div
                        key={sup.id}
                        variants={cardItemVariants}
                        whileHover={{ y: -3, transition: { duration: 0.15 } }}
                        className="h-full"
                      >
                        <Card
                          hover
                          className="master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 hover:border-[#F4511E]/40 shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(sup.id)}
                                  onChange={() => handleToggleSelectItem(sup.id)}
                                  title={tr('Pilih supplier', 'Select supplier')}
                                />
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F4511E]/20 to-[#FF8A65]/10 border border-[#F4511E]/30 text-[#F4511E] flex items-center justify-center font-bold text-xs shadow-2xs shrink-0">
                                  <HardHat className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleSupplierStatus(sup.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${sup.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={sup.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${sup.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {sup.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenEditSupplier(sup)}
                                className="w-7 h-7 rounded-full bg-[#F4511E] text-white flex items-center justify-center hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs"
                                title={tr('Perbarui Data Supplier', 'Update Supplier Data')}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="text-sm font-bold text-white tracking-wide uppercase line-clamp-1 group-hover:text-[#FF7043] transition-colors">
                                  {sup.name}
                                </h3>
                                {sup.pkp && (
                                  <Badge size="xs" variant="success" dot className="shrink-0">
                                    PKP
                                  </Badge>
                                )}
                              </div>

                              <div className="mt-2.5 space-y-1.5 text-xs font-mono">
                                <div className="flex items-center justify-between p-1.5 rounded-lg bg-black/25 border border-white/5 text-neutral-300">
                                  <div className="flex items-center gap-2 truncate">
                                    <CreditCard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span className="font-semibold text-white">{sup.bank}</span>
                                    <span className="text-neutral-400">-</span>
                                    <span className="truncate">{sup.noRekening}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(sup.noRekening, tr('Nomor Rekening', 'Account Number'))}
                                    className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 ml-1"
                                    title={tr('Salin Nomor Rekening', 'Copy Account Number')}
                                  >
                                    {copiedId === sup.noRekening ? (
                                      <Check className="w-3 h-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>
                                <div className="flex items-center gap-2 px-1 text-[11px] text-neutral-400">
                                  <User className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                                  <span className="truncate uppercase">a/n {sup.penerima}</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Material disuplai preview */}
                          <div className="mt-3 pt-2.5 border-t border-neutral-800/80">
                            <div className="text-[10px] font-mono text-neutral-400 mb-1.5 flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <Layers className="w-3 h-3 text-amber-400" /> {tr('Material Disuplai:', 'Supplied Materials:')}
                              </span>
                              <span className="text-amber-400 font-bold font-mono">
                                {sup.materials?.length || 0} {tr('jenis', 'types')}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(sup.materials || []).slice(0, 3).map((m) => (
                                <span
                                  key={m.id || m.materialId}
                                  className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/25 uppercase font-bold font-mono"
                                >
                                  {m.name}
                                </span>
                              ))}
                              {(sup.materials || []).length > 3 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSupplierMaterials(sup)}
                                  className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700 cursor-pointer hover:text-white"
                                >
                                  +{(sup.materials || []).length - 3}
                                </button>
                              )}
                              {(!sup.materials || sup.materials.length === 0) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSupplierMaterials(sup)}
                                  className="text-[10px] text-amber-500/70 hover:text-amber-400 underline decoration-dashed cursor-pointer font-mono"
                                >
                                  + {tr('Atur katalog material', 'Set material catalog')}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-[#1F2937] flex items-center justify-between text-xs">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleOpenSupplierMaterials(sup)}
                                className="inline-flex items-center gap-1.5 text-[11px] text-amber-400 hover:text-white transition-colors cursor-pointer font-medium"
                                title={tr('Katalog Material', 'Material Catalog')}
                              >
                                <Layers className="w-3 h-3" />
                                <span>{tr('Katalog', 'Catalog')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditSupplier(sup)}
                                className="inline-flex items-center gap-1.5 text-[11px] text-[#FF7043] hover:text-white transition-colors cursor-pointer font-medium"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>{tr('Ubah Data', 'Edit Data')}</span>
                              </button>
                            </div>
                            <Button
                              size="xs"
                              variant="ghost"
                              icon={Trash2}
                              onClick={() => handleAskDelete('supplier', sup.id, sup.name)}
                              className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/20"
                              title={tr('Hapus Supplier', 'Delete Supplier')}
                            />
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 2. DATA MATERIAL */}
          {/* ======================================================== */}
          {currentTab === 'material' && (() => {
            const filtered = filteredMaterials;

            return (
              <div className="space-y-3.5">
                {/* Metric Summary Header Banner */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="master-stat-card p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Jenis Material', 'Material Types')}</div>
                      <div className="text-xl font-bold font-mono text-white mt-0.5">{materials.length}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Batu, Pasir & Abu Tambang', 'Stone, Sand & Mining Dust')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-[#F4511E]">
                      <Mountain className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-emerald p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Material Aktif', 'Active Materials')}</div>
                      <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                        {materials.filter((m) => m.aktif).length}
                      </div>
                      <div className="text-[10px] text-emerald-400/80 mt-0.5">
                        {Math.round((materials.filter((m) => m.aktif).length / (materials.length || 1)) * 100)}% {tr('Siap Dijual', 'Ready for Sale')}
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <Activity className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-amber p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Rata-rata Margin', 'Average Margin')}</div>
                      <div className="text-xl font-bold font-mono text-amber-400 mt-0.5">
                        +{(
                          materials.reduce((sum, m) => sum + ((m.jual || 0) - (m.beli || 0)), 0) /
                          (materials.length || 1)
                        ).toFixed(1)}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Selisih Jual vs Beli', 'Sell vs Buy Difference')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-sky p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Kategori & PPh', 'Category & PPh')}</div>
                      <div className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                        {new Set(materials.map((m) => m.category)).size} {tr('Golongan', 'Categories')}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('PPh 22 & Satuan Tambang', 'PPh 22 & Mining Units')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <Layers className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={Mountain}
                    title={tr('Material', 'Material')}
                    description={tr(
                      'Daftar agregat, batu pecah, pasir cor, dan standar harga jual/beli tambang.',
                      'List of aggregates, crushed stone, concrete sand, and standard mining buy/sell prices.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    onAdd={() => setModalOpen(true)}
                    entityLabel={tr('Material', 'Material')}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id))}
                                onChange={() => handleToggleSelectAll(filtered)}
                                title={tr('Pilih semua material', 'Select all materials')}
                              />
                            </th>
                            <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-24" tr={tr} />
                            <SortHeader field="name" label={tr('Nama Material', 'Material Name')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="category" label={tr('Kategori & Satuan', 'Category & Unit')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3 font-mono text-[11px] text-neutral-400">{tr('Supplier Penyedia', 'Providing Suppliers')}</th>
                            <SortHeader field="beli" label={tr('Harga Beli', 'Buy Price')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} align="right" tr={tr} />
                            <SortHeader field="jual" label={tr('Harga Jual', 'Sell Price')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} align="right" tr={tr} />
                            <th className="p-3 text-center">{tr('Tarif PPH', 'PPH Rate')}</th>
                            <th className="p-3 text-center w-28">{tr('Aksi', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((mat) => (
                            <tr key={mat.id} className="hover:bg-[#181B1E]/60 transition-colors">
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(mat.id)}
                                  onChange={() => handleToggleSelectItem(mat.id)}
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleMaterialStatus(mat.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${mat.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={mat.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${mat.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[11px] font-mono text-neutral-400">
                                    {mat.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/20 text-[#F4511E] flex items-center justify-center font-bold text-xs shrink-0">
                                    <Mountain className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="font-bold text-white uppercase tracking-wide">
                                    {mat.name}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <Badge size="xs" variant="neutral">
                                    {mat.category}
                                  </Badge>
                                  <Badge size="xs" variant="timber">
                                    {mat.satuan}
                                  </Badge>
                                </div>
                              </td>
                              <td className="p-3">
                                {mat.suppliers && mat.suppliers.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-1 max-w-[220px]">
                                    {mat.suppliers.slice(0, 2).map((s) => (
                                      <span
                                        key={s.id || s.supplierId}
                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/25 uppercase font-mono"
                                      >
                                        {s.name}
                                      </span>
                                    ))}
                                    {mat.suppliers.length > 2 && (
                                      <span
                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono text-neutral-400 bg-neutral-800 border border-neutral-700"
                                        title={mat.suppliers.slice(2).map((s) => s.name).join(', ')}
                                      >
                                        +{mat.suppliers.length - 2} {tr('vendor', 'vendors')}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-neutral-500 italic">{tr('Belum terhubung', 'Not linked')}</span>
                                )}
                              </td>
                              <td className="p-3 text-right font-mono text-neutral-300">
                                {Number(mat.beli || 0).toFixed(1)}
                              </td>
                              <td className="p-3 text-right font-mono font-bold text-amber-400">
                                {Number(mat.jual || 0).toFixed(1)}
                              </td>
                              <td className="p-3 text-center">
                                <span className="font-mono text-xs text-neutral-300">{mat.pphRate}%</span>
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditMaterial(mat)}
                                    className="p-1.5 rounded-md bg-[#F4511E]/10 hover:bg-[#F4511E] text-[#F4511E] hover:text-white transition-all cursor-pointer border border-[#F4511E]/30"
                                    title={tr('Perbarui Data Material', 'Update Material Data')}
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Trash2}
                                    onClick={() => handleAskDelete('material', mat.id, mat.name)}
                                    className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30"
                                    title={tr('Hapus Material', 'Delete Material')}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    {filtered.map((mat) => (
                      <motion.div
                        key={mat.id}
                        variants={cardItemVariants}
                        whileHover={{ y: -3, transition: { duration: 0.15 } }}
                        className="h-full"
                      >
                        <Card
                          hover
                          className="master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 hover:border-[#F4511E]/40 shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(mat.id)}
                                  onChange={() => handleToggleSelectItem(mat.id)}
                                  title={tr('Pilih material', 'Select material')}
                                />
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold text-xs shadow-2xs shrink-0">
                                  <Mountain className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleMaterialStatus(mat.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${mat.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={mat.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${mat.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {mat.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenEditMaterial(mat)}
                                className="w-7 h-7 rounded-full bg-[#F4511E] text-white flex items-center justify-center hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs"
                                title={tr('Perbarui Data Material', 'Update Material Data')}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>

                            <h3 className="text-sm font-bold text-white tracking-wide uppercase line-clamp-1">
                              {mat.name}
                            </h3>

                            {/* Pricing grid */}
                            <div className="mt-2.5 grid grid-cols-2 gap-2 p-2 rounded-lg bg-black/25 border border-white/5 text-xs font-mono">
                              <div>
                                <span className="text-[10px] text-neutral-400 block uppercase">{tr('Harga Beli', 'Buy Price')}</span>
                                <span className="text-white font-medium">{Number(mat.beli || 0).toFixed(1)}</span>
                              </div>
                              <div>
                                <span className="text-[10px] text-neutral-400 block uppercase">{tr('Harga Jual', 'Sell Price')}</span>
                                <span className="text-amber-400 font-bold">{Number(mat.jual || 0).toFixed(1)}</span>
                              </div>
                            </div>

                            <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                              <Badge size="xs" variant="neutral">
                                PPH {mat.pphRate}% ({mat.category})
                              </Badge>
                              <Badge size="xs" variant="timber">
                                {mat.satuan}
                              </Badge>
                            </div>

                            {/* Supplier list */}
                            <div className="mt-2.5 pt-2 border-t border-white/5">
                              <div className="text-[10px] text-neutral-400 mb-1 flex items-center gap-1 font-mono">
                                <Truck className="w-3 h-3 text-sky-400" />
                                <span>{tr('Supplier Penyedia', 'Providing Suppliers')} ({mat.suppliers?.length || 0}):</span>
                              </div>
                              <div className="flex items-center gap-1 flex-wrap">
                                {mat.suppliers && mat.suppliers.length > 0 ? (
                                  <>
                                    {mat.suppliers.slice(0, 3).map((s) => (
                                      <span
                                        key={s.id || s.supplierId}
                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium bg-sky-500/10 text-sky-300 border border-sky-500/20 truncate max-w-[120px]"
                                        title={s.name}
                                      >
                                        {s.name}
                                      </span>
                                    ))}
                                    {mat.suppliers.length > 3 && (
                                      <span className="text-[9px] text-neutral-400 font-mono">
                                        +{mat.suppliers.length - 3}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-[10px] text-neutral-500 italic">{tr('Belum terhubung ke supplier', 'Not linked to any supplier')}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 pt-2.5 border-t border-[#1F2937] flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => handleOpenEditMaterial(mat)}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[#FF7043] hover:text-white transition-colors cursor-pointer font-medium"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{tr('Ubah Tarif', 'Edit Rate')}</span>
                            </button>
                            <Button
                              size="xs"
                              variant="ghost"
                              icon={Trash2}
                              onClick={() => handleAskDelete('material', mat.id, mat.name)}
                              className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/20"
                              title={tr('Hapus Material', 'Delete Material')}
                            />
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 3. DATA ARMADA */}
          {/* ======================================================== */}
          {currentTab === 'armada' && (() => {
            const filtered = filteredArmada;

            return (
              <div className="space-y-3.5">
                {/* Metric Summary Header Banner */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="master-stat-card p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Total Armada', 'Total Fleet')}</div>
                      <div className="text-xl font-bold font-mono text-white mt-0.5">{armadaList.length} {tr('Unit', 'Units')}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Dump Truck Operasional', 'Operational Dump Trucks')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-[#F4511E]">
                      <Truck className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-emerald p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Siap Operasi', 'Ready to Operate')}</div>
                      <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                        {armadaList.filter((a) => a.aktif).length} {tr('Unit', 'Units')}
                      </div>
                      <div className="text-[10px] text-emerald-400/80 mt-0.5">
                        {Math.round((armadaList.filter((a) => a.aktif).length / (armadaList.length || 1)) * 100)}% {tr('Siap Angkut', 'Ready for Hauling')}
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-amber p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Total Ritase Kumulatif', 'Total Cumulative Capacity')}</div>
                      <div className="text-xl font-bold font-mono text-amber-400 mt-0.5">
                        {armadaList.reduce((sum, a) => sum + (parseFloat(a.kapasitas) || 0), 0).toFixed(1)} m³
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Kapasitas 1 Putaran', 'Single-Trip Capacity')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <Box className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-sky p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Rata-rata Bak', 'Average Bed Volume')}</div>
                      <div className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                        {(
                          armadaList.reduce((sum, a) => sum + (parseFloat(a.kapasitas) || 0), 0) /
                          (armadaList.length || 1)
                        ).toFixed(2)} m³
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Ukuran Bak Efektif', 'Effective Bed Size')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <Activity className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={Truck}
                    title={tr('Armada Truk', 'Truck Fleet')}
                    description={tr(
                      'Pencatatan nomor polisi dump truck, kapasitas bak m³, dan sopir utama.',
                      'Recording dump truck license plates, bed capacity m³, and primary drivers.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    onAdd={() => setModalOpen(true)}
                    entityLabel={tr('Armada', 'Fleet')}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id))}
                                onChange={() => handleToggleSelectAll(filtered)}
                                title={tr('Pilih semua armada', 'Select all fleet units')}
                              />
                            </th>
                            <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-28" tr={tr} />
                            <SortHeader field="nopol" label={tr('No. Polisi', 'License Plate')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="merk" label={tr('Merk & Tahun', 'Brand & Year')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3">{tr('Dimensi Bak (P x L x T)', 'Bed Dimensions (L x W x H)')}</th>
                            <SortHeader field="kapasitas" label={tr('Kapasitas Bak', 'Bed Capacity')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} align="right" tr={tr} />
                            <th className="p-3 text-center w-28">{tr('Aksi', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((arm) => (
                            <tr key={arm.id} className="hover:bg-[#181B1E]/60 transition-colors">
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(arm.id)}
                                  onChange={() => handleToggleSelectItem(arm.id)}
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleArmadaStatus(arm.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${arm.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={arm.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${arm.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[11px] font-mono text-neutral-400">
                                    {arm.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center font-bold text-xs shrink-0">
                                    <Truck className="w-3.5 h-3.5" />
                                  </div>
                                  <span className="font-bold text-white font-mono tracking-wider text-sm">
                                    {arm.nopol}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <span className="px-1.5 py-0.5 rounded bg-black/40 border border-[#2E3339] text-neutral-300 text-[11px]">
                                    {arm.merk}
                                  </span>
                                  <span className="text-neutral-400 text-xs">{tr('Thn', 'Yr')} {arm.tahun}</span>
                                </div>
                              </td>
                              <td className="p-3 font-mono text-neutral-300">
                                {arm.panjangCm} × {arm.lebarCm} × {arm.tinggiCm} cm
                              </td>
                              <td className="p-3 text-right font-mono font-bold text-amber-400">
                                {arm.kapasitas} m³
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditArmada(arm)}
                                    className="p-1.5 rounded-md bg-[#F4511E]/10 hover:bg-[#F4511E] text-[#F4511E] hover:text-white transition-all cursor-pointer border border-[#F4511E]/30"
                                    title={tr('Perbarui Data Armada', 'Update Fleet Data')}
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Trash2}
                                    onClick={() => handleAskDelete('armada', arm.id, arm.nopol)}
                                    className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30"
                                    title={tr('Hapus Armada', 'Delete Fleet')}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    {filtered.map((arm) => (
                      <motion.div
                        key={arm.id}
                        variants={cardItemVariants}
                        whileHover={{ y: -3, transition: { duration: 0.15 } }}
                        className="h-full"
                      >
                        <Card
                          hover
                          className="master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 hover:border-[#F4511E]/40 shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(arm.id)}
                                  onChange={() => handleToggleSelectItem(arm.id)}
                                  title={tr('Pilih armada', 'Select fleet unit')}
                                />
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-blue-500/10 border border-sky-500/30 text-sky-400 flex items-center justify-center font-bold text-xs shadow-2xs shrink-0">
                                  <Truck className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleArmadaStatus(arm.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${arm.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={arm.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${arm.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {arm.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenEditArmada(arm)}
                                className="w-7 h-7 rounded-full bg-[#F4511E] text-white flex items-center justify-center hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs"
                                title={tr('Perbarui Data Armada', 'Update Fleet Data')}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Nopol badge */}
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-block px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 font-bold text-white tracking-widest font-mono text-sm">
                                {arm.nopol}
                              </span>
                              <span className="text-xs text-neutral-400 font-mono">
                                {tr('Thn', 'Yr')} {arm.tahun}
                              </span>
                            </div>

                            {/* Dimensions & Capacity box */}
                            <div className="mt-3 p-2.5 rounded-lg bg-black/25 border border-white/5 space-y-1.5 text-xs font-mono">
                              <div className="flex items-center justify-between">
                                <span className="text-neutral-400 text-[11px]">{tr('Dimensi Bak', 'Bed Dimensions')}</span>
                                <span className="text-neutral-200">
                                  {arm.panjangCm} × {arm.lebarCm} × {arm.tinggiCm} cm
                                </span>
                              </div>
                              <div className="flex items-center justify-between pt-1 border-t border-white/5">
                                <span className="text-neutral-400 text-[11px]">{tr('Kapasitas Kubikasi', 'Cubic Capacity')}</span>
                                <span className="text-amber-400 font-bold text-sm">
                                  {arm.kapasitas} m³
                                </span>
                              </div>
                            </div>

                            <div className="mt-2.5 flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-[#18202C] border border-[#253245] text-[11px] text-neutral-300 font-mono">
                                {arm.merk}
                              </span>
                            </div>
                          </div>

                          <div className="mt-4 pt-2.5 border-t border-[#1F2937] flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => handleOpenEditArmada(arm)}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[#FF7043] hover:text-white transition-colors cursor-pointer font-medium"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{tr('Ubah Dimensi', 'Edit Dimensions')}</span>
                            </button>
                            <Button
                              size="xs"
                              variant="ghost"
                              icon={Trash2}
                              onClick={() => handleAskDelete('armada', arm.id, arm.nopol)}
                              className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/20"
                              title={tr('Hapus Armada', 'Delete Fleet')}
                            />
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 4. DATA CUSTOMER */}
          {/* ======================================================== */}
          {currentTab === 'customer' && (() => {
            const filtered = filteredCustomers;

            return (
              <div className="space-y-3.5">
                {/* Metric Summary Header Banner */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="master-stat-card p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Total Customer', 'Total Customers')}</div>
                      <div className="text-xl font-bold font-mono text-white mt-0.5">{customers.length}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Klien Perusahaan & Proyek', 'Corporate & Project Clients')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-[#F4511E]">
                      <Building2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-emerald p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Customer Aktif', 'Active Customers')}</div>
                      <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                        {customers.filter((c) => c.aktif).length}
                      </div>
                      <div className="text-[10px] text-emerald-400/80 mt-0.5">
                        {Math.round((customers.filter((c) => c.aktif).length / (customers.length || 1)) * 100)}% {tr('Kontrak Berjalan', 'Active Contracts')}
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-sky p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('NPWP Terdaftar', 'Registered NPWP')}</div>
                      <div className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                        {customers.filter((c) => c.npwp && c.npwp !== '-').length}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Faktur Pajak Elektronik', 'Electronic Tax Invoice')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-amber p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Prefix Kode', 'Code Prefixes')}</div>
                      <div className="text-xl font-bold font-mono text-amber-400 mt-0.5">
                        {new Set(customers.map((c) => c.kodePrefix)).size} {tr('Prefix', 'Prefixes')}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Identitas Unik Surat Jalan', 'Unique Delivery Note ID')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <Hash className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={Building2}
                    title={tr('Customer', 'Customer')}
                    description={tr(
                      'Data kontraktor dan proyek penerima material tambang.',
                      'Data on contractors and projects receiving mining materials.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    onAdd={() => setModalOpen(true)}
                    entityLabel={tr('Customer', 'Customer')}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center"></th>
                            <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-28" tr={tr} />
                            <SortHeader field="kodePrefix" label={tr('Kode Prefix', 'Prefix Code')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="name" label={tr('Nama Customer', 'Customer Name')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="alamat" label={tr('Alamat', 'Address')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3">{tr('Telepon', 'Phone')}</th>
                            <th className="p-3">NPWP</th>
                            <th className="p-3 text-center w-24">{tr('Aksi', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((cust) => (
                            <tr key={cust.id} className="hover:bg-[#181B1E]/60 transition-colors">
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(cust.id)}
                                  onChange={() => handleToggleSelectItem(cust.id)}
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleCustomerStatus(cust.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${cust.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={cust.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${cust.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[11px] font-mono text-neutral-400">
                                    {cust.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3 font-mono font-bold text-[#F4511E]">
                                <span className="px-2 py-0.5 rounded bg-[#F4511E]/10 border border-[#F4511E]/20">
                                  {cust.kodePrefix}
                                </span>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0 font-mono">
                                    {cust.name.slice(0, 2).toUpperCase()}
                                  </div>
                                  <span className="font-bold text-white uppercase tracking-wide">
                                    {cust.name}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3 text-neutral-300 max-w-xs truncate">
                                {cust.alamat}
                              </td>
                              <td className="p-3 font-mono text-neutral-300">
                                {cust.telepon || '-'}
                              </td>
                              <td className="p-3 font-mono text-neutral-400">
                                {cust.npwp || '-'}
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Edit2}
                                    onClick={() => handleOpenEditCustomer(cust)}
                                    className="text-neutral-300 hover:text-white hover:bg-neutral-800"
                                    title={tr('Edit Customer', 'Edit Customer')}
                                  />
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Trash2}
                                    onClick={() => handleAskDelete('customer', cust.id, cust.name)}
                                    className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30"
                                    title={tr('Hapus Customer', 'Delete Customer')}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    {filtered.map((cust) => (
                      <motion.div
                        key={cust.id}
                        variants={cardItemVariants}
                        whileHover={{ y: -3, transition: { duration: 0.15 } }}
                        className="h-full"
                      >
                        <Card
                          hover
                          className="master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 hover:border-[#F4511E]/40 shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(cust.id)}
                                  onChange={() => handleToggleSelectItem(cust.id)}
                                  title={tr('Pilih customer', 'Select customer')}
                                />
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-bold text-xs shadow-2xs shrink-0">
                                  <Building2 className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleCustomerStatus(cust.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${cust.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={cust.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${cust.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {cust.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </div>

                              <span className="px-2 py-0.5 rounded-md bg-[#F4511E]/15 border border-[#F4511E]/30 text-[#FF7043] font-mono font-bold text-xs">
                                {cust.kodePrefix}
                              </span>
                            </div>

                            <h3 className="text-sm font-bold text-white tracking-wide uppercase line-clamp-1 group-hover:text-[#FF7043] transition-colors">
                              {cust.name}
                            </h3>

                            {/* Address & Contacts */}
                            <div className="mt-2.5 p-2 rounded-lg bg-black/25 border border-white/5 space-y-1.5 text-xs">
                              <div className="flex items-start gap-1.5 text-neutral-300">
                                <MapPin className="w-3.5 h-3.5 text-neutral-500 shrink-0 mt-0.5" />
                                <span className="line-clamp-2 text-[11px] leading-tight">{cust.alamat}</span>
                              </div>
                              <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[11px] font-mono text-neutral-400">
                                <span>NPWP: {cust.npwp || '-'}</span>
                                <span>{tr('Telp:', 'Phone:')} {cust.telepon || '-'}</span>
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 pt-2.5 border-t border-[#1F2937] flex items-center justify-between text-xs">
                            <span className="text-[11px] text-neutral-500 font-mono">
                              ID: {cust.id}
                            </span>
                            <div className="flex items-center gap-1">
                              <Button
                                size="xs"
                                variant="ghost"
                                icon={Edit2}
                                onClick={() => handleOpenEditCustomer(cust)}
                                className="text-neutral-300 hover:text-white hover:bg-neutral-800"
                                title={tr('Edit Customer', 'Edit Customer')}
                              />
                              <Button
                                size="xs"
                                variant="ghost"
                                icon={Trash2}
                                onClick={() => handleAskDelete('customer', cust.id, cust.name)}
                                className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/20"
                                title={tr('Hapus Customer', 'Delete Customer')}
                              />
                            </div>
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 5. DATA BANK */}
          {/* ======================================================== */}
          {currentTab === 'bank' && (() => {
            const filtered = filteredBanks;

            return (
              <div className="space-y-3.5">
                {/* Metric Summary Header Banner */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="master-stat-card p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Mitra Bank', 'Partner Banks')}</div>
                      <div className="text-xl font-bold font-mono text-white mt-0.5">{banks.length}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Jaringan Kliring BI', 'BI Clearing Network')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-[#F4511E]">
                      <Landmark className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-emerald p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Bank Aktif', 'Active Banks')}</div>
                      <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                        {banks.filter((b) => b.aktif).length}
                      </div>
                      <div className="text-[10px] text-emerald-400/80 mt-0.5">{tr('Siap Transfer Dana', 'Ready for Fund Transfer')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-sky p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Kode SWIFT', 'SWIFT Codes')}</div>
                      <div className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                        {banks.filter((b) => b.kodeSwift && b.kodeSwift !== '-').length}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Standar Valuta Asing', 'Foreign Currency Standard')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <Shield className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-amber p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Kode Kliring', 'Clearing Codes')}</div>
                      <div className="text-xl font-bold font-mono text-amber-400 mt-0.5">{tr('100% Valid', '100% Valid')}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Terverifikasi Sistem', 'System Verified')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <Layers className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={Landmark}
                    title={tr('Bank Mitra', 'Partner Bank')}
                    description={tr(
                      'Daftar bank mitra transaksi, kode kliring BI, dan format SWIFT internasional.',
                      'List of transaction partner banks, BI clearing codes, and international SWIFT format.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    onAdd={() => setModalOpen(true)}
                    entityLabel={tr('Bank', 'Bank')}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id))}
                                onChange={() => handleToggleSelectAll(filtered)}
                                title={tr('Pilih semua bank', 'Select all banks')}
                              />
                            </th>
                            <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-28" tr={tr} />
                            <SortHeader field="namaAlias" label={tr('Nama Alias', 'Alias Name')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="namaBank" label={tr('Nama Bank Resmi', 'Official Bank Name')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="kodeBank" label={tr('Kode Bank', 'Bank Code')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="kodeSwift" label={tr('Kode SWIFT', 'SWIFT Code')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3 text-center w-28">{tr('Aksi', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((bank) => (
                            <tr key={bank.id} className="hover:bg-[#181B1E]/60 transition-colors">
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(bank.id)}
                                  onChange={() => handleToggleSelectItem(bank.id)}
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleBankStatus(bank.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${bank.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={bank.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${bank.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[11px] font-mono text-neutral-400">
                                    {bank.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/20 text-[#F4511E] flex items-center justify-center font-bold text-xs shrink-0 font-mono">
                                    {bank.namaAlias.slice(0, 3)}
                                  </div>
                                  <span className="font-bold text-white font-mono tracking-wider">
                                    {bank.namaAlias}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3 text-neutral-300">
                                {bank.namaBank}
                              </td>
                              <td className="p-3 font-mono text-neutral-300">
                                <span className="px-2 py-0.5 rounded bg-black/30 border border-white/10 font-bold">
                                  {bank.kodeBank}
                                </span>
                              </td>
                              <td className="p-3 font-mono text-neutral-400">
                                {bank.kodeSwift || '-'}
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditBank(bank)}
                                    className="p-1.5 rounded-md bg-[#F4511E]/10 hover:bg-[#F4511E] text-[#F4511E] hover:text-white transition-all cursor-pointer border border-[#F4511E]/30"
                                    title={tr('Perbarui Data Bank', 'Update Bank Data')}
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Trash2}
                                    onClick={() => handleAskDelete('bank', bank.id, bank.namaAlias || bank.namaBank)}
                                    className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30"
                                    title={tr('Hapus Bank', 'Delete Bank')}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    {filtered.map((bank) => (
                      <motion.div
                        key={bank.id}
                        variants={cardItemVariants}
                        whileHover={{ y: -3, transition: { duration: 0.15 } }}
                        className="h-full"
                      >
                        <Card
                          hover
                          className="master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 hover:border-[#F4511E]/40 shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(bank.id)}
                                  onChange={() => handleToggleSelectItem(bank.id)}
                                  title={tr('Pilih bank', 'Select bank')}
                                />
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold text-xs shadow-2xs shrink-0">
                                  <Landmark className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleBankStatus(bank.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${bank.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={bank.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${bank.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {bank.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenEditBank(bank)}
                                className="w-7 h-7 rounded-full bg-[#F4511E] text-white flex items-center justify-center hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs"
                                title={tr('Perbarui Data Bank', 'Update Bank Data')}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-base font-bold text-white tracking-wider font-mono">
                                {bank.namaAlias}
                              </h3>
                              <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-xs font-mono text-amber-400 font-bold">
                                {tr('Kode:', 'Code:')} {bank.kodeBank}
                              </span>
                            </div>

                            <p className="text-xs text-neutral-300 mt-1 line-clamp-1">{bank.namaBank}</p>

                            <div className="mt-3 p-2 rounded-lg bg-black/25 border border-white/5 flex items-center justify-between text-xs font-mono text-neutral-400">
                              <span>{tr('Kode SWIFT', 'SWIFT Code')}</span>
                              <span className="text-white font-semibold">{bank.kodeSwift || '-'}</span>
                            </div>
                          </div>

                          <div className="mt-4 pt-2.5 border-t border-[#1F2937] flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => handleOpenEditBank(bank)}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[#FF7043] hover:text-white transition-colors cursor-pointer font-medium"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{tr('Ubah Info Bank', 'Edit Bank Info')}</span>
                            </button>
                            <Button
                              size="xs"
                              variant="ghost"
                              icon={Trash2}
                              onClick={() => handleAskDelete('bank', bank.id, bank.namaAlias || bank.namaBank)}
                              className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/20"
                              title={tr('Hapus Bank', 'Delete Bank')}
                            />
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 6. DATA REKENING BANK */}
          {/* ======================================================== */}
          {currentTab === 'rekening' && (() => {
            const filtered = filteredAccounts;

            return (
              <div className="space-y-3.5">
                {/* Metric Summary Header Banner */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="master-stat-card p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Rekening PT BAS', 'PT BAS Accounts')}</div>
                      <div className="text-xl font-bold font-mono text-white mt-0.5">{bankAccounts.length}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Kas & Bank Utama', 'Primary Cash & Bank')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-[#F4511E]">
                      <CreditCard className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-emerald p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Rekening Aktif', 'Active Accounts')}</div>
                      <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">
                        {bankAccounts.filter((a) => a.aktif).length}
                      </div>
                      <div className="text-[10px] text-emerald-400/80 mt-0.5">{tr('Transaksi Masuk & Keluar', 'Inbound & Outbound Transactions')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-sky p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Giro Operasional', 'Operational Checking')}</div>
                      <div className="text-xl font-bold font-mono text-sky-400 mt-0.5">
                        {bankAccounts.filter((a) => a.jenisRekening?.toLowerCase().includes('giro')).length}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Arus Kas Perusahaan', 'Company Cash Flow')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <Landmark className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="master-stat-card stat-amber p-3 rounded-xl bg-[#121822]/90 border border-[#1E2938] flex items-center justify-between shadow-xs">
                    <div>
                      <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">{tr('Tabungan & Kas', 'Savings & Cash')}</div>
                      <div className="text-xl font-bold font-mono text-amber-400 mt-0.5">
                        {bankAccounts.filter((a) => !a.jenisRekening?.toLowerCase().includes('giro')).length}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{tr('Cadangan Likuiditas', 'Liquidity Reserve')}</div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                      <Coins className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={CreditCard}
                    title={tr('Rekening Bank', 'Bank Account')}
                    description={tr(
                      'Daftar rekening bank perusahaan untuk pencairan BKK dan penagihan invoice.',
                      'Company bank accounts for cash disbursement (BKK) and invoice billing.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    onAdd={() => setModalOpen(true)}
                    entityLabel={tr('Rekening Bank', 'Bank Account')}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id))}
                                onChange={() => handleToggleSelectAll(filtered)}
                                title={tr('Pilih semua rekening', 'Select all accounts')}
                              />
                            </th>
                            <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-28" tr={tr} />
                            <SortHeader field="nomorRekening" label={tr('Nomor Rekening', 'Account Number')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="bank" label={tr('Bank & Jenis Rekening', 'Bank & Account Type')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="rekeningAtasNama" label={tr('Atas Nama', 'Account Holder')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3">Alias / Label</th>
                            <th className="p-3 text-center w-24">{tr('Aksi', 'Actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((acc) => (
                            <tr key={acc.id} className="hover:bg-[#181B1E]/60 transition-colors">
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(acc.id)}
                                  onChange={() => handleToggleSelectItem(acc.id)}
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleBankAccountStatus(acc.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${acc.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={acc.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${acc.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[11px] font-mono text-neutral-400">
                                    {acc.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3 font-mono font-bold text-white text-sm tracking-wider">
                                <div className="flex items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 font-mono">
                                    {acc.nomorRekening}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(acc.nomorRekening, tr('Nomor Rekening', 'Account Number'))}
                                    className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                                    title={tr('Salin Nomor Rekening', 'Copy Account Number')}
                                  >
                                    {copiedId === acc.nomorRekening ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="p-3 font-mono text-neutral-300">
                                <span className="font-semibold text-white">{acc.bank}</span> &bull; {acc.jenisRekening}
                              </td>
                              <td className="p-3 text-neutral-300">
                                {acc.rekeningAtasNama}
                              </td>
                              <td className="p-3 font-mono font-bold text-amber-300">
                                {acc.namaAlias}
                              </td>
                              <td className="p-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Edit2}
                                    onClick={() => handleOpenEditRekening(acc)}
                                    className="text-neutral-300 hover:text-white hover:bg-neutral-800"
                                    title={tr('Edit Rekening', 'Edit Account')}
                                  />
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    icon={Trash2}
                                    onClick={() => handleAskDelete('rekening', acc.id, acc.nomorRekening)}
                                    className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30"
                                    title={tr('Hapus Rekening', 'Delete Account')}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                  >
                    {filtered.map((acc) => (
                      <motion.div
                        key={acc.id}
                        variants={cardItemVariants}
                        whileHover={{ y: -3, transition: { duration: 0.15 } }}
                        className="h-full"
                      >
                        <Card
                          hover
                          className="master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 hover:border-[#F4511E]/40 shadow-xs transition-all"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  className="cursor-pointer"
                                  checked={selectedIds.includes(acc.id)}
                                  onChange={() => handleToggleSelectItem(acc.id)}
                                  title={tr('Pilih rekening', 'Select account')}
                                />
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold text-xs shadow-2xs shrink-0">
                                  <CreditCard className="w-4.5 h-4.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleBankAccountStatus(acc.id)}
                                    className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${acc.aktif ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                                      }`}
                                    title={acc.aktif ? tr('Klik untuk non-aktifkan', 'Click to deactivate') : tr('Klik untuk aktifkan', 'Click to activate')}
                                  >
                                    <div
                                      className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${acc.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                        }`}
                                    />
                                  </button>
                                  <span className="text-[10px] font-mono text-neutral-400">
                                    {acc.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </span>
                                </div>
                              </div>

                              <span className="text-xs font-mono font-bold text-amber-400 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20">
                                {acc.namaAlias}
                              </span>
                            </div>

                            <div className="text-[11px] font-mono text-neutral-400">
                              {acc.bank} &bull; {acc.jenisRekening}
                            </div>

                            <div className="flex items-center justify-between mt-1">
                              <h3 className="text-base font-bold text-white tracking-wider font-mono">
                                {acc.nomorRekening}
                              </h3>
                              <button
                                type="button"
                                onClick={() => handleCopyText(acc.nomorRekening, tr('Nomor Rekening', 'Account Number'))}
                                className="p-1 rounded text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                                title={tr('Salin Nomor Rekening', 'Copy Account Number')}
                              >
                                {copiedId === acc.nomorRekening ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>

                            <div className="mt-2.5 p-2 rounded-lg bg-black/25 border border-white/5 text-xs text-neutral-300">
                              <span className="text-[10px] text-neutral-400 block uppercase font-mono">{tr('Atas Nama Rekening', 'Account Holder Name')}</span>
                              <span className="font-medium text-white">{acc.rekeningAtasNama}</span>
                            </div>
                          </div>

                          <div className="mt-4 pt-2.5 border-t border-[#1F2937] flex items-center justify-between text-xs">
                            <span className="text-[11px] text-neutral-500 font-mono">
                              ID: {acc.id}
                            </span>
                            <div className="flex items-center gap-1">
                              <Button
                                size="xs"
                                variant="ghost"
                                icon={Edit2}
                                onClick={() => handleOpenEditRekening(acc)}
                                className="text-neutral-300 hover:text-white hover:bg-neutral-800"
                                title={tr('Edit Rekening', 'Edit Account')}
                              />
                              <Button
                                size="xs"
                                variant="ghost"
                                icon={Trash2}
                                onClick={() => handleAskDelete('rekening', acc.id, acc.nomorRekening)}
                                className="text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/20"
                                title={tr('Hapus Rekening', 'Delete Account')}
                              />
                            </div>
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 7. DATA PENGGUNA (USERS) */}
          {/* ======================================================== */}
          {currentTab === 'pengguna' && (() => {
            const filtered = filteredUsers;

            return (
              <div className="space-y-3.5">
                {filtered.length === 0 ? (
                  <MasterEmptyState
                    icon={Users}
                    title={tr('Pengguna Sistem', 'System Users')}
                    description={tr(
                      'Manajemen akun karyawan, role operasional, dan persetujuan akses.',
                      'Manage employee accounts, operational roles, and access approvals.'
                    )}
                    searchQuery={searchQuery}
                    statusFilter={statusFilter}
                    onReset={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    tr={tr}
                  />
                ) : viewMode === 'list' ? (
                  <motion.div
                    variants={cardItemVariants}
                    initial="hidden"
                    animate="visible"
                    className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                          <tr>
                            <th className="p-3 w-10 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={filtered.length > 0 && filtered.every((it) => selectedIds.includes(it.id))}
                                onChange={() => handleToggleSelectAll(filtered)}
                                title={tr('Pilih semua pengguna', 'Select all users')}
                              />
                            </th>
                            <SortHeader field="name" label={tr('Pengguna', 'User')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <SortHeader field="role" label={tr('Peran', 'Role')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3">{tr('Kontak & Unit', 'Contact & Unit')}</th>
                            <SortHeader field="status" label={tr('Status Akun', 'Account Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                            <th className="p-3">{tr('Terdaftar', 'Registered')}</th>
                            {isSuperAdmin && <th className="p-3 text-center w-36">{tr('Otoritas Admin', 'Admin Authority')}</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#202326]">
                          {filtered.map((user) => {
                            const isPending = !isSuperAdmin && (user.pendingApproval === true || user.isApproved === false || (!user.aktif && user.id?.startsWith('usr-reg-')));
                            const isSuper = user.role === 'superadmin' || user.roleLabel === 'Super Admin';
                            const isUserActive = user.aktif === 1 || user.aktif === true;

                            return (
                              <tr key={user.id} className="hover:bg-[#181B1E]/60 transition-colors">
                                <td className="p-3 text-center">
                                  <input
                                    type="checkbox"
                                    className="cursor-pointer"
                                    checked={selectedIds.includes(user.id)}
                                    onChange={() => handleToggleSelectItem(user.id)}
                                  />
                                </td>
                                <td className="p-3">
                                  <div className="flex items-center gap-2.5">
                                    <span className="w-8 h-8 rounded-xl bg-[#F4511E]/20 border border-[#F4511E]/30 text-[#F4511E] font-bold text-xs flex items-center justify-center font-mono shrink-0 shadow-2xs">
                                      {user.name.split(' ').map((n) => n[0]).join('')}
                                    </span>
                                    <div>
                                      <div className="font-bold text-white text-xs">{user.name}</div>
                                      <div className="text-[11px] text-neutral-400 font-mono truncate">{user.email}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="p-3">
                                  <Badge size="xs" variant={isSuper ? 'primary' : 'neutral'}>
                                    {user.roleLabel || user.role}
                                  </Badge>
                                </td>
                                <td className="p-3 font-mono text-neutral-300">
                                  <div>{user.phone || '-'}</div>
                                  {(user.gender || user.birth_date) && (
                                    <div className="text-[10px] text-neutral-400">
                                      {[
                                        user.gender === 'Laki-laki' ? tr('Laki-laki', 'Male') : user.gender === 'Perempuan' ? tr('Perempuan', 'Female') : user.gender,
                                        user.birth_date ? tr(`Lahir: ${user.birth_date}`, `DOB: ${user.birth_date}`) : null,
                                      ].filter(Boolean).join(' • ')}
                                    </div>
                                  )}
                                  {user.branch && <div className="text-[10px] text-neutral-500">{user.branch}</div>}
                                </td>
                                <td className="p-3">
                                  {isPending ? (
                                    <Badge size="xs" variant="warning" dot className="animate-pulse">
                                      {tr('Menunggu Persetujuan', 'Pending Approval')}
                                    </Badge>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={isSuper}
                                        onClick={async () => {
                                          if (isSuper) {
                                            addToast(
                                              tr(
                                                'Akun Super Admin utama tidak dapat dinonaktifkan.',
                                                'Primary Super Admin account cannot be deactivated.'
                                              ),
                                              'warning'
                                            );
                                            return;
                                          }
                                          const res = await toggleUserStatus(user.id);
                                          if (res?.success) {
                                            addToast(
                                              tr(
                                                `Status akun ${user.name} diubah menjadi ${res.aktif ? 'Aktif' : 'Nonaktif'}.`,
                                                `Account status for ${user.name} changed to ${res.aktif ? 'Active' : 'Inactive'}.`
                                              ),
                                              'info'
                                            );
                                          }
                                        }}
                                        className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors ${isSuper
                                          ? 'opacity-60 cursor-not-allowed bg-[#F4511E]'
                                          : isUserActive
                                            ? 'bg-[#F4511E] cursor-pointer'
                                            : 'bg-[#2A2E33] cursor-pointer'
                                          }`}
                                        title={
                                          isSuper
                                            ? tr('Akun Super Admin tidak dapat dinonaktifkan', 'Super Admin account cannot be deactivated')
                                            : isUserActive
                                              ? tr('Klik untuk non-aktifkan', 'Click to deactivate')
                                              : tr('Klik untuk aktifkan', 'Click to activate')
                                        }
                                      >
                                        <div
                                          className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${isUserActive ? 'translate-x-3.5' : 'translate-x-0'
                                            }`}
                                        />
                                      </button>
                                      <span className="text-[11px] font-mono text-neutral-400">
                                        {isUserActive ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td className="p-3 font-mono text-[11px] text-neutral-400">
                                  {user.created_at ? new Date(user.created_at).toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID') : 'Gresik Hub'}
                                </td>
                                {isSuperAdmin && (
                                  <td className="p-3 text-center">
                                    <div className="flex items-center justify-center gap-1.5">
                                      {isPending && (
                                        <Button
                                          size="xs"
                                          variant="primary"
                                          icon={CheckCircle2}
                                          onClick={async () => {
                                            const res = await approveUser(user.id);
                                            if (res?.success) {
                                              addToast(
                                                tr(
                                                  `Akun Admin ${user.name} berhasil disetujui!`,
                                                  `Admin account ${user.name} has been approved!`
                                                ),
                                                'success'
                                              );
                                            } else {
                                              addToast(res?.message || tr('Gagal menyetujui akun.', 'Failed to approve account.'), 'error');
                                            }
                                          }}
                                          className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] px-2 py-1"
                                        >
                                          {tr('Setujui', 'Approve')}
                                        </Button>
                                      )}

                                      {/* Ubah Kata Sandi */}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenPasswordModal(user)}
                                        className="p-1.5 rounded-lg bg-[#1E242C] hover:bg-amber-500/20 text-neutral-400 hover:text-amber-400 border border-[#2B3542] hover:border-amber-500/40 transition-all cursor-pointer shadow-2xs"
                                        title={tr('Ubah Kata Sandi Akun', 'Change Account Password')}
                                      >
                                        <Key className="w-3.5 h-3.5" />
                                      </button>

                                      {/* Edit Profil & Peran */}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditUserModal(user)}
                                        className="p-1.5 rounded-lg bg-[#1E242C] hover:bg-[#F4511E]/20 text-neutral-400 hover:text-[#F4511E] border border-[#2B3542] hover:border-[#F4511E]/40 transition-all cursor-pointer shadow-2xs"
                                        title={tr('Edit Profil & Peran', 'Edit Profile & Role')}
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>

                                      {/* Hapus Akun (Kecuali Super Admin Utama) */}
                                      {user.id !== 'usr-1' && user.email !== 'superadmin@ptbas.co.id' && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenDeleteUser(user)}
                                          className="p-1.5 rounded-lg bg-[#1E242C] hover:bg-rose-500/20 text-neutral-400 hover:text-rose-400 border border-[#2B3542] hover:border-rose-500/40 transition-all cursor-pointer shadow-2xs"
                                          title={tr('Hapus Akun', 'Delete Account')}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainerVariants}
                    initial="hidden"
                    animate="visible"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
                  >
                    {filtered.map((user) => {
                      const isPending = !isSuperAdmin && (user.pendingApproval === true || user.isApproved === false || (!user.aktif && user.id?.startsWith('usr-reg-')));
                      const isSuper = user.role === 'superadmin' || user.roleLabel === 'Super Admin';
                      const isUserActive = user.aktif === 1 || user.aktif === true;

                      return (
                        <motion.div
                          key={user.id}
                          variants={cardItemVariants}
                          whileHover={{ y: -3, transition: { duration: 0.15 } }}
                          className="h-full"
                        >
                          <Card
                            hover
                            className={`master-data-card p-4 flex flex-col justify-between h-full border-[#1E2938] bg-[#121822]/90 shadow-xs transition-all ${isPending ? 'border-amber-500/50 bg-amber-950/15 ring-1 ring-amber-500/20' : 'hover:border-[#F4511E]/40'
                              }`}
                          >
                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    className="cursor-pointer"
                                    checked={selectedIds.includes(user.id)}
                                    onChange={() => handleToggleSelectItem(user.id)}
                                    title={tr('Pilih pengguna', 'Select user')}
                                  />
                                  <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F4511E]/20 to-[#FF8A65]/10 border border-[#F4511E]/30 text-[#F4511E] font-bold text-xs flex items-center justify-center font-mono shadow-2xs">
                                    {user.name.split(' ').map((n) => n[0]).join('')}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <Badge size="xs" variant={isSuper ? 'primary' : 'neutral'}>
                                    {user.roleLabel || user.role}
                                  </Badge>
                                  {!isPending && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isSuper}
                                        onClick={async () => {
                                          if (isSuper) {
                                            addToast(
                                              tr(
                                                'Akun Super Admin tidak dapat dinonaktifkan.',
                                                'Super Admin account cannot be deactivated.'
                                              ),
                                              'warning'
                                            );
                                            return;
                                          }
                                          const res = await toggleUserStatus(user.id);
                                          if (res?.success) {
                                            addToast(
                                              tr(
                                                `Status akun ${user.name} diubah menjadi ${res.aktif ? 'Aktif' : 'Nonaktif'}.`,
                                                `Account status for ${user.name} changed to ${res.aktif ? 'Active' : 'Inactive'}.`
                                              ),
                                              'info'
                                            );
                                          }
                                        }}
                                        className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors ${isSuper
                                          ? 'opacity-60 cursor-not-allowed bg-[#F4511E]'
                                          : isUserActive
                                            ? 'bg-[#F4511E] cursor-pointer'
                                            : 'bg-[#2A2E33] cursor-pointer'
                                          }`}
                                        title={
                                          isSuper
                                            ? tr('Akun Super Admin tidak dapat dinonaktifkan', 'Super Admin account cannot be deactivated')
                                            : isUserActive
                                              ? tr('Klik untuk non-aktifkan', 'Click to deactivate')
                                              : tr('Klik untuk aktifkan', 'Click to activate')
                                        }
                                      >
                                        <div
                                          className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${isUserActive ? 'translate-x-3.5' : 'translate-x-0'
                                            }`}
                                        />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <h3 className="text-sm font-bold text-white line-clamp-1">{user.name}</h3>
                              <p className="text-xs text-neutral-400 font-mono mt-0.5 truncate">{user.email}</p>
                              <p className="text-xs text-neutral-400 font-mono mt-0.5">{user.phone || '-'}</p>
                              {(user.gender || user.birth_date) && (
                                <p className="text-[10px] text-neutral-400 font-mono mt-1">
                                  {[
                                    user.gender === 'Laki-laki' ? tr('Laki-laki', 'Male') : user.gender === 'Perempuan' ? tr('Perempuan', 'Female') : user.gender,
                                    user.birth_date ? tr(`Lahir: ${user.birth_date}`, `DOB: ${user.birth_date}`) : null,
                                  ].filter(Boolean).join(' • ')}
                                </p>
                              )}
                              {user.branch && (
                                <p className="text-[11px] text-neutral-400 mt-1.5 flex items-center gap-1.5 font-mono px-2 py-0.5 rounded bg-black/25 border border-white/5">
                                  <MapPin className="w-3 h-3 text-neutral-500" />
                                  <span className="truncate">{user.branch}</span>
                                </p>
                              )}
                            </div>

                            <div className="mt-3 pt-2.5 border-t border-[#1F2937] space-y-2">
                              <div className="flex items-center justify-between text-[11px]">
                                {isPending ? (
                                  <Badge size="xs" variant="warning" dot className="animate-pulse">
                                    {tr('Menunggu Persetujuan', 'Pending Approval')}
                                  </Badge>
                                ) : (
                                  <Badge size="xs" variant={isUserActive ? 'success' : 'neutral'} dot>
                                    {isUserActive ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                  </Badge>
                                )}
                                <span className="font-mono text-[10px] text-neutral-500">
                                  {user.created_at ? new Date(user.created_at).toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID') : 'Gresik Hub'}
                                </span>
                              </div>

                              {/* Super Admin Action Controls */}
                              {isSuperAdmin && (
                                <div className="pt-2 flex items-center justify-between gap-1.5 border-t border-[#1C2024]">
                                  {isPending ? (
                                    <Button
                                      size="xs"
                                      variant="primary"
                                      icon={CheckCircle2}
                                      onClick={async () => {
                                        const res = await approveUser(user.id);
                                        if (res?.success) {
                                          addToast(
                                            tr(
                                              `Akun Admin ${user.name} berhasil disetujui!`,
                                              `Admin account ${user.name} has been approved!`
                                            ),
                                            'success'
                                          );
                                        } else {
                                          addToast(res?.message || tr('Gagal menyetujui akun.', 'Failed to approve account.'), 'error');
                                        }
                                      }}
                                      className="justify-center bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] px-2 py-1"
                                    >
                                      {tr('Setujui', 'Approve')}
                                    </Button>
                                  ) : (
                                    <span className="text-[10px] font-mono text-neutral-500">
                                      ID: {user.id}
                                    </span>
                                  )}

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenPasswordModal(user)}
                                      className="px-2 py-1 rounded-lg bg-[#1E242C] hover:bg-amber-500/20 text-neutral-300 hover:text-amber-400 border border-[#2B3542] hover:border-amber-500/40 transition-all cursor-pointer text-[10px] font-mono flex items-center gap-1 shadow-2xs"
                                      title={tr('Ubah Kata Sandi Akun', 'Change Account Password')}
                                    >
                                      <Key className="w-3 h-3 text-amber-400" />
                                      <span>{tr('Kata Sandi', 'Password')}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditUserModal(user)}
                                      className="p-1.5 rounded-lg bg-[#1E242C] hover:bg-[#F4511E]/20 text-neutral-400 hover:text-[#F4511E] border border-[#2B3542] hover:border-[#F4511E]/40 transition-all cursor-pointer shadow-2xs"
                                      title={tr('Edit Profil & Peran', 'Edit Profile & Role')}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>

                                    {user.id !== 'usr-1' && user.email !== 'superadmin@ptbas.co.id' && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenDeleteUser(user)}
                                        className="p-1.5 rounded-lg bg-[#1E242C] hover:bg-rose-500/20 text-neutral-400 hover:text-rose-400 border border-[#2B3542] hover:border-rose-500/40 transition-all cursor-pointer shadow-2xs"
                                        title={tr('Hapus Akun', 'Delete Account')}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </Card>
                        </motion.div>
                      );
                    })}
                  </motion.div>
                )}
              </div>
            );
          })()}

          {/* ======================================================== */}
          {/* 8. DATA MATA UANG */}
          {/* ======================================================== */}
          {currentTab === 'mata-uang' && (
            <motion.div
              key={`mata-uang-${viewMode}`}
              variants={cardItemVariants}
              initial="hidden"
              animate="visible"
              className="space-y-4"
            >
              {filteredCurrencies.length === 0 ? (
                <MasterEmptyState
                  icon={Coins}
                  title={tr('Mata Uang', 'Currency')}
                  description={tr(
                    'Konfigurasi mata uang acuan buku besar akuntansi PT BAS.',
                    'Configure PT BAS accounting general ledger reference currency.'
                  )}
                  searchQuery={searchQuery}
                  statusFilter={statusFilter}
                  onReset={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                  onAdd={() => setModalOpen(true)}
                  entityLabel={tr('Mata Uang', 'Currency')}
                  tr={tr}
                />
              ) : viewMode === 'list' ? (
                /* ======================================================== */
                /* TAMPILAN LIST: BARIS LIST TABEL LENGKAP */
                /* ======================================================== */
                <motion.div
                  variants={cardItemVariants}
                  initial="hidden"
                  animate="visible"
                  className="master-table-container bg-[#131517] border border-[#24282C] rounded-xl overflow-hidden shadow-xs"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#181B1E] text-neutral-400 font-semibold border-b border-[#24282C] font-mono text-[11px]">
                        <tr>
                          <th className="p-3 w-10 text-center">
                            <input
                              type="checkbox"
                              className="cursor-pointer"
                              checked={filteredCurrencies.length > 0 && filteredCurrencies.every((it) => selectedIds.includes(it.id))}
                              onChange={() => handleToggleSelectAll(filteredCurrencies)}
                              title={tr('Pilih semua mata uang', 'Select all currencies')}
                            />
                          </th>
                          <SortHeader field="status" label={tr('Status', 'Status')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} className="w-28" tr={tr} />
                          <SortHeader field="code" label={tr('Mata Uang & Simbol', 'Currency & Symbol')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                          <SortHeader field="name" label={tr('Nama Mata Uang', 'Currency Name')} currentField={sortField} currentOrder={sortOrder} onSort={handleToggleSort} tr={tr} />
                          <th className="p-3">{tr('Kode ISO 4217', 'ISO 4217 Code')}</th>
                          <th className="p-3">{tr('Pemisah Ribuan', 'Thousands Separator')}</th>
                          <th className="p-3">{tr('Presisi Kubikasi', 'Cubic Precision')}</th>
                          <th className="p-3">{tr('Perhitungan Pajak', 'Tax Calculation')}</th>
                          <th className="p-3">{tr('Lingkup Modul Terintegrasi', 'Integrated Module Scope')}</th>
                          <th className="p-3 text-center w-32">{tr('Basis Akuntansi', 'Accounting Basis')}</th>
                          <th className="p-3 text-center w-20">{tr('Aksi', 'Actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#202326]">
                        {filteredCurrencies.map((curr) => (
                          <tr key={curr.id} className="hover:bg-[#181B1E]/60 transition-colors">
                            <td className="p-3 text-center">
                              <input
                                type="checkbox"
                                className="cursor-pointer"
                                checked={selectedIds.includes(curr.id)}
                                onChange={() => handleToggleSelectItem(curr.id)}
                              />
                            </td>
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={curr.isBase}
                                  onClick={() => {
                                    if (curr.isBase) {
                                      addToast(
                                        tr(
                                          'Mata uang basis (IDR) merupakan acuan pembukuan dan tidak dapat dinonaktifkan.',
                                          'Base currency (IDR) is the accounting reference and cannot be deactivated.'
                                        ),
                                        'warning'
                                      );
                                      return;
                                    }
                                    toggleCurrencyStatus(curr.id);
                                  }}
                                  className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors ${curr.isBase
                                    ? 'opacity-60 cursor-not-allowed bg-[#F4511E]'
                                    : curr.aktif
                                      ? 'bg-[#F4511E] cursor-pointer'
                                      : 'bg-[#2A2E33] cursor-pointer'
                                    }`}
                                  title={
                                    curr.isBase
                                      ? tr('Mata uang basis (IDR) tidak dapat dinonaktifkan', 'Base currency (IDR) cannot be deactivated')
                                      : curr.aktif
                                        ? tr('Klik untuk non-aktifkan', 'Click to deactivate')
                                        : tr('Klik untuk aktifkan', 'Click to activate')
                                  }
                                >
                                  <div
                                    className={`bg-white w-3.5 h-3.5 rounded-full shadow-md transform transition-transform ${curr.aktif ? 'translate-x-3.5' : 'translate-x-0'
                                      }`}
                                  />
                                </button>
                                <span className="text-[11px] font-mono text-neutral-400">
                                  {curr.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                                </span>
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="flex items-center gap-2.5">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono font-bold text-sm ${curr.isBase
                                  ? 'bg-[#F4511E]/15 border border-[#F4511E]/30 text-[#F4511E]'
                                  : curr.code === 'USD'
                                    ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                                    : 'bg-sky-500/15 border border-sky-500/30 text-sky-400'
                                  }`}>
                                  {curr.symbol}
                                </div>
                                <div>
                                  <div className="font-mono font-bold text-white text-sm">{curr.code} ({curr.symbol})</div>
                                  <div className="text-[10px] text-neutral-400 font-mono">{curr.englishName}</div>
                                </div>
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="font-semibold text-white">{curr.name}</div>
                              <div className="text-[11px] text-neutral-400">{curr.country}</div>
                            </td>
                            <td className="p-3 font-mono text-neutral-300">
                              <span className="px-2 py-0.5 rounded bg-black/40 border border-white/5 font-semibold text-white">
                                {curr.code} ({curr.isoCode})
                              </span>
                            </td>
                            <td className="p-3 font-mono">
                              <span className="text-amber-400 font-medium">{curr.pemisahRibuan}</span>
                              <div className="text-[10px] text-neutral-400">{tr('Format:', 'Format:')} {curr.formatSample}</div>
                            </td>
                            <td className="p-3 font-mono">
                              <span className="text-emerald-400 font-medium">{curr.presisi}</span>
                              <div className="text-[10px] text-neutral-400">{tr('Format:', 'Format:')} {curr.formatPresisi}</div>
                            </td>
                            <td className="p-3 font-mono text-xs">
                              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[11px]">
                                {curr.pajak}
                              </span>
                            </td>
                            <td className="p-3">
                              <div className="flex flex-wrap gap-1">
                                {curr.lingkupModul?.slice(0, 3).map((mod, mi) => (
                                  <span key={mi} className="px-1.5 py-0.5 rounded bg-[#1C2430] text-neutral-300 text-[10px] font-mono border border-white/5">
                                    {mod}
                                  </span>
                                ))}
                                {(curr.lingkupModul?.length || 0) > 3 && (
                                  <span className="text-[10px] text-neutral-500 font-mono self-center">
                                    +{(curr.lingkupModul?.length || 0) - 3}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-center">
                              {curr.isBase ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold bg-emerald-950/40 text-emerald-400 border border-emerald-800/40">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                  {tr('Basis Utama', 'Primary Base')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono text-neutral-400 bg-neutral-800/50 border border-neutral-700">
                                  {tr('Valas Pendukung', 'Supporting FX')}
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-center">
                              <Button
                                size="xs"
                                variant="ghost"
                                icon={Trash2}
                                disabled={curr.isBase}
                                onClick={() => {
                                  if (curr.isBase) {
                                    addToast(
                                      tr(
                                        'Mata uang basis (IDR) tidak dapat dihapus karena merupakan acuan buku besar.',
                                        'Base currency (IDR) cannot be deleted because it is the general ledger reference.'
                                      ),
                                      'warning'
                                    );
                                    return;
                                  }
                                  handleAskDelete('mata-uang', curr.id, `${curr.code} - ${curr.name}`);
                                }}
                                className={curr.isBase
                                  ? 'opacity-30 cursor-not-allowed text-neutral-500'
                                  : 'text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30 cursor-pointer'}
                                title={curr.isBase ? tr('Mata uang basis IDR tidak dapat dihapus', 'IDR base currency cannot be deleted') : tr(`Hapus mata uang ${curr.code}`, `Delete currency ${curr.code}`)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              ) : (
                /* ======================================================== */
                /* TAMPILAN GRID: KARTU MULTI-KOLOM & WIDGET FITUR LENGKAP */
                /* ======================================================== */
                <div className="space-y-5">
                  {/* Grid 3 Kartu Mata Uang */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredCurrencies.map((curr) => (
                      <motion.div
                        key={curr.id}
                        variants={cardItemVariants}
                        className={`master-data-card p-5 rounded-2xl border flex flex-col justify-between transition-all duration-200 ${curr.isBase
                          ? 'bg-gradient-to-br from-[#141B26]/95 via-[#121822]/90 to-[#16181F]/90 border-[#F4511E]/40 shadow-lg shadow-[#F4511E]/5 ring-1 ring-[#F4511E]/20'
                          : selectedIds.includes(curr.id)
                            ? 'bg-[#121822]/95 border-[#F4511E] ring-1 ring-[#F4511E]/50 shadow-md shadow-[#F4511E]/10'
                            : 'bg-[#121822]/90 border-[#1E2938] hover:border-[#2C3B4E]'
                          }`}
                      >
                        <div>
                          {/* Top Bar: Checkbox, Icon, Badges, & Switch */}
                          <div className="flex items-start justify-between gap-3 mb-4">
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                className="checkbox checkbox-xs rounded border-neutral-600 checked:border-[#F4511E] checked:bg-[#F4511E] cursor-pointer shrink-0"
                                checked={selectedIds.includes(curr.id)}
                                onChange={() => handleToggleSelectItem(curr.id)}
                                title={tr(`Pilih mata uang ${curr.code}`, `Select currency ${curr.code}`)}
                              />
                              <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-mono font-bold text-lg shadow-inner ${curr.isBase
                                ? 'bg-gradient-to-br from-[#F4511E]/25 to-amber-500/10 border border-[#F4511E]/40 text-[#F4511E]'
                                : curr.code === 'USD'
                                  ? 'bg-gradient-to-br from-emerald-500/25 to-teal-500/10 border border-emerald-500/40 text-emerald-400'
                                  : 'bg-gradient-to-br from-sky-500/25 to-indigo-500/10 border border-sky-500/40 text-sky-400'
                                }`}>
                                {curr.symbol}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-base font-bold text-white tracking-wide">
                                    {curr.code}
                                  </span>
                                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-black/40 text-neutral-400 border border-white/5">
                                    ISO {curr.isoCode}
                                  </span>
                                </div>
                                <div className="text-xs font-semibold text-neutral-200 mt-0.5">
                                  {curr.name}
                                </div>
                              </div>
                            </div>

                            {/* Status Toggle Button */}
                            <div className="flex flex-col items-end gap-1">
                              <button
                                type="button"
                                disabled={curr.isBase}
                                onClick={() => {
                                  if (curr.isBase) {
                                    addToast(
                                      tr(
                                        'Mata uang basis (IDR) merupakan acuan pembukuan dan tidak dapat dinonaktifkan.',
                                        'Base currency (IDR) is the accounting reference and cannot be deactivated.'
                                      ),
                                      'warning'
                                    );
                                    return;
                                  }
                                  toggleCurrencyStatus(curr.id);
                                }}
                                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${curr.isBase
                                  ? 'opacity-60 cursor-not-allowed bg-[#F4511E]'
                                  : curr.aktif
                                    ? 'bg-[#F4511E] cursor-pointer'
                                    : 'bg-[#2A2E33] cursor-pointer'
                                  }`}
                                title={
                                  curr.isBase
                                    ? tr('Mata uang basis (IDR) tidak dapat dinonaktifkan', 'Base currency (IDR) cannot be deactivated')
                                    : curr.aktif
                                      ? tr('Klik untuk non-aktifkan', 'Click to deactivate')
                                      : tr('Klik untuk aktifkan', 'Click to activate')
                                }
                              >
                                <div
                                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${curr.aktif ? 'translate-x-4' : 'translate-x-0'
                                    }`}
                                />
                              </button>
                              <span className={`text-[10px] font-mono ${curr.aktif ? 'text-emerald-400' : 'text-neutral-500'}`}>
                                {curr.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                              </span>
                            </div>
                          </div>

                          {/* Currency Tag */}
                          <div className="mb-3">
                            {curr.isBase ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-bold bg-[#F4511E]/15 text-[#FF7043] border border-[#F4511E]/30">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#F4511E] animate-pulse" />
                                {tr('MATA UANG BASIS BUKU BESAR', 'GENERAL LEDGER BASE CURRENCY')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono text-neutral-400 bg-[#171E28] border border-[#232F3E]">
                                <Globe className="w-3 h-3 text-neutral-400" />
                                {tr('VALUTA ASING PENDUKUNG (VALAS)', 'SUPPORTING FOREIGN CURRENCY (FX)')}
                              </span>
                            )}
                          </div>

                          {/* Deskripsi */}
                          <p className="text-xs text-neutral-400 leading-relaxed mb-4">
                            {curr.deskripsi}
                          </p>

                          {/* Detail Format Box */}
                          <div className="p-3 bg-black/35 rounded-xl border border-white/5 space-y-2 text-xs font-mono mb-4">
                            <div className="flex items-center justify-between text-neutral-400">
                              <span>{tr('Pemisah Ribuan:', 'Thousands Separator:')}</span>
                              <span className="text-amber-400 font-semibold">{curr.pemisahRibuan}</span>
                            </div>
                            <div className="flex items-center justify-between text-neutral-400 pt-1.5 border-t border-white/5">
                              <span>{tr('Pemisah Desimal:', 'Decimal Separator:')}</span>
                              <span className="text-neutral-200 font-semibold">{curr.pemisahDesimal}</span>
                            </div>
                            <div className="flex items-center justify-between text-neutral-400 pt-1.5 border-t border-white/5">
                              <span>{tr('Contoh Tampilan:', 'Display Sample:')}</span>
                              <span className="text-white font-bold">{curr.formatSample}</span>
                            </div>
                            <div className="flex items-center justify-between text-neutral-400 pt-1.5 border-t border-white/5">
                              <span>{tr('Ketentuan Pajak:', 'Tax Provision:')}</span>
                              <span className="text-sky-300 font-medium">{curr.pajak}</span>
                            </div>
                          </div>
                        </div>

                        {/* Integrated Modules Footer & Actions */}
                        <div className="pt-3 border-t border-white/5 flex items-end justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider mb-1.5">
                              {tr('Modul Terintegrasi:', 'Integrated Modules:')}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {curr.lingkupModul?.map((mod, mi) => (
                                <span key={mi} className="px-2 py-0.5 rounded-md bg-[#161D27] text-neutral-300 text-[10px] font-mono border border-white/5">
                                  {mod}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Tombol Hapus per Item */}
                          <div className="shrink-0 flex items-center">
                            <Button
                              size="xs"
                              variant="ghost"
                              icon={Trash2}
                              disabled={curr.isBase}
                              onClick={() => {
                                if (curr.isBase) {
                                  addToast(
                                    tr(
                                      'Mata uang basis (IDR) tidak dapat dihapus karena acuan buku besar!',
                                      'Base currency (IDR) cannot be deleted because it is the general ledger reference!'
                                    ),
                                    'warning'
                                  );
                                  return;
                                }
                                handleAskDelete('mata-uang', curr.id, `${curr.code} - ${curr.name}`);
                              }}
                              className={curr.isBase
                                ? 'opacity-30 cursor-not-allowed text-neutral-500'
                                : 'text-[#F4511E] hover:bg-[#F4511E]/10 border border-[#F4511E]/30 cursor-pointer'}
                              title={curr.isBase ? tr('Mata uang basis IDR tidak dapat dihapus', 'IDR base currency cannot be deleted') : tr(`Hapus mata uang ${curr.code}`, `Delete currency ${curr.code}`)}
                            />
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH SUPPLIER */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'supplier'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Supplier Baru', 'Add New Supplier')}
        subtitle={tr('Daftarkan vendor tambang material & rekening bank penerima', 'Register mining material vendor & beneficiary bank account')}
      >
        <form onSubmit={handleSubmitSupplier} className="p-4 space-y-3.5">
          <div className="space-y-3">
            <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider font-mono">
              {tr('Detail Supplier', 'Supplier Details')}
            </div>

            <Input
              label={tr('Nama Supplier', 'Supplier Name')}
              icon={User}
              required
              value={supplierForm.name}
              onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value.toUpperCase() })}
              placeholder={tr('Contoh: PT SOYO APIK, PAK TEGUH', 'e.g.: PT SOYO APIK, PAK TEGUH')}
              className="uppercase"
            />

            <Input
              label={tr('ID Supplier Program Keuangan', 'Accounting System Supplier ID')}
              icon={Hash}
              required
              value={supplierForm.idProgram}
              onChange={(e) => setSupplierForm({ ...supplierForm, idProgram: e.target.value })}
              placeholder={tr('Contoh: SUP-009', 'e.g.: SUP-009')}
              className="font-mono"
            />

            <Input
              label={tr('Nama Penerima', 'Beneficiary Name')}
              icon={User}
              required
              value={supplierForm.penerima}
              onChange={(e) => setSupplierForm({ ...supplierForm, penerima: e.target.value.toUpperCase() })}
              placeholder={tr('Nama kontak / pemilik rekening', 'Contact name / account holder')}
              className="uppercase"
            />

            <Input
              label={tr('Nomor Telepon Supplier', 'Supplier Phone Number')}
              icon={Phone}
              inputMode="numeric"
              pattern="[0-9]*"
              value={supplierForm.telepon}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) => setSupplierForm({ ...supplierForm, telepon: e.target.value.replace(/\D/g, '') })}
              placeholder="0812-xxxx-xxxx"
              className="font-mono"
            />

            <div className="flex items-center justify-between bg-[#181B1E] border border-[#2D3339] rounded-md px-3 py-2.5">
              <span className="text-xs font-semibold text-white">PKP</span>
              <button
                type="button"
                onClick={() => setSupplierForm({ ...supplierForm, pkp: !supplierForm.pkp })}
                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${supplierForm.pkp ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                  }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${supplierForm.pkp ? 'translate-x-4' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#24282C]">
            <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider font-mono">
              {tr('Detail Rekening Pembayaran', 'Payment Account Details')}
            </div>

            <Select
              label={tr('Pilih Bank', 'Select Bank')}
              icon={Landmark}
              value={supplierForm.bank}
              onChange={(e) => setSupplierForm({ ...supplierForm, bank: e.target.value })}
            >
              {banks && banks.length > 0 ? (
                banks.map((b) => {
                  const val = b.namaAlias
                    ? `${b.namaAlias.toUpperCase()} - ${b.namaBank.toUpperCase()}`
                    : b.namaBank.toUpperCase();
                  return (
                    <option key={b.id} value={val}>
                      {val}
                    </option>
                  );
                })
              ) : (
                <>
                  <option value="BCA - BANK CENTRAL ASIA">BCA - BANK CENTRAL ASIA</option>
                  <option value="MANDIRI - BANK MANDIRI">MANDIRI - BANK MANDIRI</option>
                  <option value="BRI - BANK RAKYAT INDONESIA">BRI - BANK RAKYAT INDONESIA</option>
                  <option value="BNI - BANK NEGARA INDONESIA">BNI - BANK NEGARA INDONESIA</option>
                </>
              )}
            </Select>

            <Input
              label={tr('Nomor Rekening', 'Account Number')}
              icon={Hash}
              required
              inputMode="numeric"
              pattern="[0-9]*"
              value={supplierForm.noRekening}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) => {
                const numericOnly = e.target.value.replace(/\D/g, '');
                setSupplierForm({ ...supplierForm, noRekening: numericOnly });
              }}
              placeholder={tr('Contoh: 8295019281 (Hanya angka)', 'e.g.: 8295019281 (Numbers only)')}
              className="font-mono"
            />

            <Input
              label={tr('Rekening Atas Nama', 'Account Holder Name')}
              icon={User}
              required
              value={supplierForm.rekeningAtasNama}
              onChange={(e) =>
                setSupplierForm({ ...supplierForm, rekeningAtasNama: e.target.value.toUpperCase() })
              }
              className="uppercase"
            />
          </div>

          <div className="space-y-2 pt-3 border-t border-[#24282C]">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider font-mono">
                {tr('Material yang Disuplai (Opsional)', 'Supplied Materials (Optional)')}
              </div>
              <span className="text-[10px] text-neutral-500 font-mono">
                {supplierForm.materialIds?.length || 0} {tr('dipilih', 'selected')}
              </span>
            </div>
            <p className="text-[11px] text-neutral-400">
              {tr('Pilih material tambang yang disuplai oleh vendor ini. Harga beli khusus dapat diatur lebih lanjut via Katalog Material.', 'Select mining materials supplied by this vendor. Custom purchase prices can be configured via Material Catalog.')}
            </p>
            <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-[#12161A] border border-[#24282C] rounded-lg">
              {catalogEligibleMaterials.map((m) => {
                const isChecked = supplierForm.materialIds?.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`flex items-center gap-2 p-1.5 rounded-md border text-xs cursor-pointer transition-colors ${isChecked
                      ? 'bg-[#F4511E]/15 border-[#F4511E]/40 text-white'
                      : 'bg-[#181B1E] border-white/5 text-neutral-300 hover:border-white/20'
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={!!isChecked}
                      onChange={() => {
                        const current = supplierForm.materialIds || [];
                        const next = isChecked
                          ? current.filter((id) => id !== m.id)
                          : [...current, m.id];
                        setSupplierForm({ ...supplierForm, materialIds: next });
                      }}
                      className="rounded border-[#2D3339] text-[#F4511E] focus:ring-0 cursor-pointer"
                    />
                    <span className="truncate font-medium">{m.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Supplier', 'Save Supplier')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: PERBARUI DATA SUPPLIER */}
      {/* ======================================================== */}
      <Modal
        isOpen={editSupplierModal}
        onClose={() => {
          setEditSupplierModal(false);
          setSelectedSupplier(null);
        }}
        title={tr('Perbarui Data Supplier', 'Update Supplier Data')}
        subtitle={tr('Edit parameter data vendor & rekening bank penerima', 'Edit vendor details & beneficiary bank account')}
      >
        <form onSubmit={handleUpdateSupplier} className="p-4 space-y-3.5">
          <div className="space-y-3">
            <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider font-mono">
              {tr('Detail Supplier', 'Supplier Details')}
            </div>

            <Input
              label={tr('Nama Supplier', 'Supplier Name')}
              icon={User}
              required
              value={editSupplierForm.name}
              onChange={(e) =>
                setEditSupplierForm({ ...editSupplierForm, name: e.target.value.toUpperCase() })
              }
              className="font-mono font-bold uppercase"
              placeholder={tr('Contoh: UKHY DIAN', 'e.g.: UKHY DIAN')}
            />

            <Input
              label={tr('ID Supplier Program Keuangan', 'Accounting System Supplier ID')}
              icon={Hash}
              required
              value={editSupplierForm.idProgram}
              onChange={(e) =>
                setEditSupplierForm({ ...editSupplierForm, idProgram: e.target.value })
              }
              placeholder={tr('Contoh: 00', 'e.g.: 00')}
              className="font-mono"
            />

            <Input
              label={tr('Nama Penerima', 'Beneficiary Name')}
              icon={User}
              required
              value={editSupplierForm.penerima}
              onChange={(e) =>
                setEditSupplierForm({ ...editSupplierForm, penerima: e.target.value.toUpperCase() })
              }
              placeholder={tr('Contoh: PAK UKHY', 'e.g.: PAK UKHY')}
              className="uppercase"
            />

            <Input
              label={tr('Nomor Telepon Supplier', 'Supplier Phone Number')}
              icon={Phone}
              inputMode="numeric"
              pattern="[0-9]*"
              value={editSupplierForm.telepon}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) =>
                setEditSupplierForm({
                  ...editSupplierForm,
                  telepon: e.target.value.replace(/\D/g, ''),
                })
              }
              placeholder={tr('Nomor Telepon Supplier', 'Supplier Phone Number')}
              className="font-mono"
            />

            <div className="flex items-center justify-between bg-[#181B1E] border border-[#2D3339] rounded-md px-3 py-2.5">
              <span className="text-xs font-semibold text-white">PKP</span>
              <button
                type="button"
                onClick={() =>
                  setEditSupplierForm({ ...editSupplierForm, pkp: !editSupplierForm.pkp })
                }
                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${editSupplierForm.pkp ? 'bg-[#F4511E]' : 'bg-[#2A2E33]'
                  }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${editSupplierForm.pkp ? 'translate-x-4' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#24282C]">
            <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider font-mono">
              {tr('Detail Rekening Pembayaran', 'Payment Account Details')}
            </div>

            <Select
              label={tr('Pilih Bank', 'Select Bank')}
              icon={Landmark}
              required
              value={editSupplierForm.bank}
              onChange={(e) =>
                setEditSupplierForm({ ...editSupplierForm, bank: e.target.value })
              }
            >
              {banks && banks.length > 0 ? (
                banks.map((b) => {
                  const val = b.namaAlias
                    ? `${b.namaAlias.toUpperCase()} - ${b.namaBank.toUpperCase()}`
                    : b.namaBank.toUpperCase();
                  return (
                    <option key={b.id} value={val}>
                      {val}
                    </option>
                  );
                })
              ) : (
                <>
                  <option value="BCA - BANK CENTRAL ASIA">BCA - BANK CENTRAL ASIA</option>
                  <option value="MANDIRI - BANK MANDIRI">MANDIRI - BANK MANDIRI</option>
                  <option value="BRI - BANK RAKYAT INDONESIA">BRI - BANK RAKYAT INDONESIA</option>
                  <option value="BNI - BANK NEGARA INDONESIA">BNI - BANK NEGARA INDONESIA</option>
                </>
              )}
            </Select>

            <Input
              label={tr('Nomor Rekening', 'Account Number')}
              icon={Hash}
              required
              inputMode="numeric"
              pattern="[0-9]*"
              value={editSupplierForm.noRekening}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) => {
                const numericOnly = e.target.value.replace(/\D/g, '');
                setEditSupplierForm({ ...editSupplierForm, noRekening: numericOnly });
              }}
              placeholder={tr('Contoh: 6150832452', 'e.g.: 6150832452')}
              className="font-mono font-bold"
            />

            <Input
              label={tr('Rekening Atas Nama', 'Account Holder Name')}
              icon={User}
              required
              value={editSupplierForm.rekeningAtasNama}
              onChange={(e) =>
                setEditSupplierForm({
                  ...editSupplierForm,
                  rekeningAtasNama: e.target.value.toUpperCase(),
                })
              }
              placeholder={tr('Contoh: UKHY DIAN', 'e.g.: UKHY DIAN')}
              className="uppercase"
            />
          </div>

          {/* Section: Material yang Disuplai */}
          <div className="space-y-2 pt-3 border-t border-[#24282C]">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider font-mono">
                {tr('Katalog Material Vendor', 'Vendor Material Catalog')}
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                icon={Package}
                onClick={() => {
                  setEditSupplierModal(false);
                  if (selectedSupplier) {
                    handleOpenSupplierMaterials(selectedSupplier);
                  }
                }}
                className="text-amber-400 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer text-xs"
              >
                {tr('Kelola Katalog Material', 'Manage Material Catalog')}
              </Button>
            </div>
            <div className="p-2.5 bg-[#12161A] border border-[#24282C] rounded-lg">
              {selectedSupplier?.materials && selectedSupplier.materials.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedSupplier.materials.map((m) => (
                    <span
                      key={m.id || m.materialId}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    >
                      <Package className="w-3 h-3 text-amber-400" />
                      {m.name} {m.hargaBeliDefault ? `(Rp ${Number(m.hargaBeliDefault).toLocaleString('id-ID')})` : ''}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-neutral-400 italic">
                  {tr('Belum ada material yang dikaitkan ke vendor ini. Klik "Kelola Katalog Material" di atas untuk menghubungkan material.', 'No materials linked to this vendor yet. Click "Manage Material Catalog" above to link materials.')}
                </p>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEditSupplierModal(false);
                setSelectedSupplier(null);
              }}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Perbarui Supplier', 'Update Supplier')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: KATALOG MATERIAL SUPPLIER */}
      {/* ======================================================== */}
      <Modal
        isOpen={supplierMaterialModalOpen}
        onClose={() => {
          setSupplierMaterialModalOpen(false);
          setSelectedSupplierForMaterials(null);
        }}
        title={`${tr('Katalog Material', 'Material Catalog')} - ${selectedSupplierForMaterials?.name || 'Supplier'}`}
        subtitle={tr('Pilih material tambang yang disuplai oleh vendor ini & tetapkan harga beli default', 'Select mining materials supplied by this vendor & set default purchase price')}
      >
        <div className="p-4 space-y-4">
          {loadingSupplierMaterials ? (
            <div className="py-12 text-center text-neutral-400 font-mono text-xs">
              {tr('Memuat data katalog material...', 'Loading material catalog data...')}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-xs text-neutral-400 bg-neutral-900/60 p-2.5 rounded-lg border border-neutral-800">
                {language === 'en' ? (
                  <>
                    Select materials supplied by <strong className="text-white">{selectedSupplierForMaterials?.name}</strong>. When creating a new RO, only checked materials here can be selected for this supplier.
                  </>
                ) : (
                  <>
                    Pilih material yang disuplai oleh <strong className="text-white">{selectedSupplierForMaterials?.name}</strong>. Saat membuat RO baru, hanya material yang dicentang di sini yang dapat dipilih untuk supplier ini.
                  </>
                )}
              </div>

              <div className="max-h-[50vh] overflow-y-auto space-y-2 pr-1">
                {catalogEligibleMaterials.length === 0 ? (
                  <div className="py-8 text-center text-neutral-400 font-mono text-xs border border-dashed border-neutral-800 rounded-lg">
                    {tr('Belum ada material tambang aktif di Data Material.', 'No active mining materials in Material Data yet.')}
                  </div>
                ) : (
                  catalogEligibleMaterials.map((m) => {
                    const state = supplierMaterialsMap[m.id] || { selected: false, hargaBeliDefault: m.beli ?? 0 };
                    return (
                      <div
                        key={m.id}
                        className={`p-3 rounded-lg border transition-all flex items-center justify-between gap-3 ${state.selected
                          ? 'bg-amber-500/5 border-amber-500/30'
                          : 'bg-neutral-900/30 border-neutral-800 opacity-60'
                          }`}
                      >
                        <label className="flex items-center gap-3 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={state.selected}
                            onChange={() => handleToggleSupplierMaterial(m.id)}
                            className="w-4 h-4 rounded border-neutral-700 text-amber-500 focus:ring-amber-500 cursor-pointer"
                          />
                          <div>
                            <div className="text-xs font-bold text-white uppercase">{m.name}</div>
                            <div className="text-[10px] text-neutral-400 font-mono">
                              {tr('Kategori', 'Category')}: {m.category || 'Curah'} | {tr('Satuan', 'Unit')}: {m.satuan || m.defaultUnit || 'm3'}
                            </div>
                          </div>
                        </label>

                        {state.selected && (
                          <div className="w-40 shrink-0">
                            <label className="text-[10px] text-neutral-400 font-mono block mb-1">
                              {tr('Harga Beli Default (Rp)', 'Default Purchase Price (IDR)')}
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={state.hargaBeliDefault}
                              onChange={(e) => handleChangeSupplierMaterialPrice(m.id, e.target.value)}
                              className="w-full bg-[#181B1E] border border-neutral-700 rounded px-2.5 py-1 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                              placeholder={tr('Harga Beli', 'Purchase Price')}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-3 border-t border-[#24282C] flex items-center justify-between">
                <div className="text-[11px] font-mono text-neutral-400">
                  {Object.values(supplierMaterialsMap).filter((v) => v.selected).length} {tr('material terpilih', 'materials selected')}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSupplierMaterialModalOpen(false);
                      setSelectedSupplierForMaterials(null);
                    }}
                  >
                    {tr('Batal', 'Cancel')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={Save}
                    isLoading={savingSupplierMaterials}
                    onClick={handleSaveSupplierMaterials}
                    className="bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    {tr('Simpan Katalog', 'Save Catalog')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH MATERIAL */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'material'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Material Baru', 'Add New Material')}
        subtitle={tr('Konfigurasi material tambang, tarif beli/jual, dan akun COA', 'Configure mining material, purchase/selling rates, and COA accounts')}
      >
        <form onSubmit={handleSubmitMaterial} className="p-4 space-y-3">
          <Input
            label={tr('Nama Material', 'Material Name')}
            required
            value={materialForm.name}
            onChange={(e) => setMaterialForm({ ...materialForm, name: e.target.value.toUpperCase() })}
            placeholder={tr('Contoh: SIRTU AYAK, LIMESTONE', 'e.g.: SIRTU AYAK, LIMESTONE')}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={tr('Harga Beli (Supplier)', 'Purchase Price (Supplier)')}
              type="number"
              required
              value={materialForm.beli}
              onChange={(e) => setMaterialForm({ ...materialForm, beli: e.target.value })}
              className="font-mono"
            />
            <Input
              label={tr('Harga Jual (Customer)', 'Selling Price (Customer)')}
              type="number"
              required
              value={materialForm.jual}
              onChange={(e) => setMaterialForm({ ...materialForm, jual: e.target.value })}
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Select
              label={tr('Kategori Material', 'Material Category')}
              value={materialForm.category}
              onChange={(e) => setMaterialForm({ ...materialForm, category: e.target.value })}
            >
              <option value="Curah">{tr('Curah (Tarif PPH 2.0%)', 'Bulk / Curah (PPh 2.0% Rate)')}</option>
              <option value="Padat">{tr('Padat (Tarif PPH 2.65%)', 'Solid / Padat (PPh 2.65% Rate)')}</option>
              <option value="Jasa">{tr('Jasa Angkut', 'Freight Service')}</option>
            </Select>

            <Select
              label={tr('Satuan', 'Unit')}
              value={materialForm.satuan}
              onChange={(e) => setMaterialForm({ ...materialForm, satuan: e.target.value })}
            >
              <option value="m3">{tr('m³ (Kubik)', 'm³ (Cubic Meter)')}</option>
              <option value="ton">Ton</option>
              <option value="rit">Rit</option>
              <option value="m2">m²</option>
            </Select>
          </div>

          <Input
            label="COA"
            value={materialForm.coa}
            onChange={(e) => setMaterialForm({ ...materialForm, coa: e.target.value })}
            className="font-mono"
          />

          <Input
            label={tr('COA Piutang Dagang', 'COA Accounts Receivable')}
            value={materialForm.coaPiutang}
            onChange={(e) => setMaterialForm({ ...materialForm, coaPiutang: e.target.value })}
            className="font-mono"
          />

          <Input
            label={tr('COA Pendapatan', 'COA Revenue')}
            value={materialForm.coaPendapatan}
            onChange={(e) => setMaterialForm({ ...materialForm, coaPendapatan: e.target.value })}
            className="font-mono"
          />

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Material', 'Save Material')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: PERBARUI DATA MATERIAL */}
      {/* ======================================================== */}
      <Modal
        isOpen={editMaterialModal}
        onClose={() => {
          setEditMaterialModal(false);
          setSelectedMaterial(null);
        }}
        title={tr('Perbarui Data Material', 'Update Material Data')}
        subtitle={tr('Edit parameter harga, COA, dan status material', 'Edit pricing, COA, and material status')}
      >
        <form onSubmit={handleUpdateMaterial} className="p-4 space-y-3.5">
          <Input
            label={tr('Nama Material', 'Material Name')}
            disabled
            value={editMaterialForm.name}
            onChange={(e) =>
              setEditMaterialForm({ ...editMaterialForm, name: e.target.value.toUpperCase() })
            }
            className="font-mono font-bold uppercase cursor-not-allowed opacity-75"
          />

          <Input
            label={tr('Harga Beli', 'Purchase Price')}
            type="number"
            step="0.1"
            required
            rightElement="IDR"
            value={editMaterialForm.beli}
            onChange={(e) =>
              setEditMaterialForm({ ...editMaterialForm, beli: e.target.value })
            }
            className="font-mono font-bold"
          />

          <Input
            label={tr('Harga Jual', 'Selling Price')}
            type="number"
            step="0.1"
            required
            rightElement="IDR"
            value={editMaterialForm.jual}
            onChange={(e) =>
              setEditMaterialForm({ ...editMaterialForm, jual: e.target.value })
            }
            className="font-mono font-bold"
          />

          <Input
            label={tr('COA Material', 'Material COA')}
            value={editMaterialForm.coa}
            onChange={(e) =>
              setEditMaterialForm({ ...editMaterialForm, coa: e.target.value })
            }
            placeholder={tr('COA Material', 'Material COA')}
            className="font-mono"
          />

          <Input
            label={tr('COA Piutang Dagang', 'COA Accounts Receivable')}
            value={editMaterialForm.coaPiutang}
            onChange={(e) =>
              setEditMaterialForm({ ...editMaterialForm, coaPiutang: e.target.value })
            }
            placeholder={tr('COA Piutang Dagang', 'COA Accounts Receivable')}
            className="font-mono"
          />

          <Input
            label={tr('COA Pendapatan', 'COA Revenue')}
            value={editMaterialForm.coaPendapatan}
            onChange={(e) =>
              setEditMaterialForm({ ...editMaterialForm, coaPendapatan: e.target.value })
            }
            placeholder={tr('COA Pendapatan', 'COA Revenue')}
            className="font-mono"
          />

          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              {tr('Status Material', 'Material Status')} <span className="text-[#F4511E] font-bold">*</span>
            </label>
            <div className="border border-[#1E2B3C] bg-[#0E1520] rounded-md px-4 py-2.5 flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="radio"
                  name="statusMaterialEdit"
                  checked={editMaterialForm.aktif === true}
                  onChange={() =>
                    setEditMaterialForm({ ...editMaterialForm, aktif: true })
                  }
                  className="accent-[#F4511E] w-4 h-4 cursor-pointer"
                />
                <span
                  className={
                    editMaterialForm.aktif ? 'text-white font-medium' : 'text-neutral-400'
                  }
                >
                  {tr('Aktif', 'Active')}
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="radio"
                  name="statusMaterialEdit"
                  checked={editMaterialForm.aktif === false}
                  onChange={() =>
                    setEditMaterialForm({ ...editMaterialForm, aktif: false })
                  }
                  className="accent-[#F4511E] w-4 h-4 cursor-pointer"
                />
                <span
                  className={
                    !editMaterialForm.aktif ? 'text-white font-medium' : 'text-neutral-400'
                  }
                >
                  {tr('Tidak Aktif', 'Inactive')}
                </span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEditMaterialModal(false);
                setSelectedMaterial(null);
              }}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Perbarui Material', 'Update Material')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH ARMADA */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'armada'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Armada', 'Add Fleet')}
        subtitle={tr('Pencatatan nomor polisi dan dimensi bak dump truck', 'Record license plate and dump truck bed dimensions')}
      >
        <form onSubmit={handleSubmitArmada} className="p-4 space-y-3">
          <Input
            label={tr('Nomor Polisi (TNKB)', 'License Plate Number')}
            icon={Hash}
            required
            value={armadaForm.nopol}
            onChange={(e) =>
              setArmadaForm({ ...armadaForm, nopol: e.target.value.toUpperCase() })
            }
            placeholder={tr('Contoh: W 9821 UB', 'e.g.: W 9821 UB')}
            className="font-mono font-bold uppercase"
          />

          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              {tr('Dimensi Kendaraan', 'Vehicle Dimensions')} <span className="text-[#F4511E] font-bold">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <Input
                label={tr('Panjang (P)', 'Length (L)')}
                type="number"
                required
                rightElement="cm"
                placeholder="0"
                value={armadaForm.panjangCm}
                onFocus={(e) => {
                  if (e.target.value === '0') e.target.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                  setArmadaForm({ ...armadaForm, panjangCm: clean });
                }}
                className="font-mono font-bold"
              />
              <Input
                label={tr('Lebar (L)', 'Width (W)')}
                type="number"
                required
                rightElement="cm"
                placeholder="0"
                value={armadaForm.lebarCm}
                onFocus={(e) => {
                  if (e.target.value === '0') e.target.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                  setArmadaForm({ ...armadaForm, lebarCm: clean });
                }}
                className="font-mono font-bold"
              />
              <Input
                label={tr('Tinggi (T)', 'Height (H)')}
                type="number"
                required
                rightElement="cm"
                placeholder="0"
                value={armadaForm.tinggiCm}
                onFocus={(e) => {
                  if (e.target.value === '0') e.target.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                  setArmadaForm({ ...armadaForm, tinggiCm: clean });
                }}
                className="font-mono font-bold"
              />
            </div>

            <div className="mt-1.5 text-xs text-amber-400 font-mono">
              {tr('Kapasitas Kubikasi Otomatis:', 'Auto Cubic Capacity:')}{' '}
              {(((Number(armadaForm.panjangCm) || 0) * (Number(armadaForm.lebarCm) || 0) * (Number(armadaForm.tinggiCm) || 0)) / 1000000).toFixed(
                2
              )}{' '}
              m³
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              {tr('Status Kendaraan', 'Vehicle Status')} <span className="text-[#F4511E] font-bold">*</span>
            </label>
            <div className="border border-[#1E2B3C] bg-[#0E1520] rounded-md px-4 py-2.5 flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="radio"
                  name="statusKendaraan"
                  checked={armadaForm.aktif === true}
                  onChange={() => setArmadaForm({ ...armadaForm, aktif: true })}
                  className="accent-[#F4511E] w-4 h-4 cursor-pointer"
                />
                <span className={armadaForm.aktif ? 'text-white font-medium' : 'text-neutral-400'}>
                  {tr('Aktif', 'Active')}
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="radio"
                  name="statusKendaraan"
                  checked={armadaForm.aktif === false}
                  onChange={() => setArmadaForm({ ...armadaForm, aktif: false })}
                  className="accent-[#F4511E] w-4 h-4 cursor-pointer"
                />
                <span className={!armadaForm.aktif ? 'text-white font-medium' : 'text-neutral-400'}>
                  {tr('Tidak Aktif', 'Inactive')}
                </span>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1E2B3C]/50 space-y-3">
            <p className="text-[11px] font-medium text-neutral-400">{tr('Detail Lainnya (opsional)', 'Additional Details (optional)')}</p>
            <Select
              label={tr('Merk Kendaraan', 'Vehicle Brand')}
              icon={Info}
              value={armadaForm.merk}
              onChange={(e) => setArmadaForm({ ...armadaForm, merk: e.target.value })}
            >
              <option value="FAW">FAW</option>
              <option value="Hino">Hino</option>
              <option value="Isuzu">Isuzu</option>
              <option value="Mitsubishi">Mitsubishi</option>
              <option value="Nissan UD">Nissan UD</option>
              <option value="Scania">Scania</option>
              <option value="Tata">Tata</option>
              <option value="Toyota">Toyota</option>
              <option value="Volvo">Volvo</option>
            </Select>

            <div className="grid grid-cols-2 gap-2">
              <Input
                label={tr('Nomor Rangka / VIN', 'Chassis / VIN Number')}
                icon={Hash}
                value={armadaForm.vin}
                onChange={(e) => setArmadaForm({ ...armadaForm, vin: e.target.value })}
                className="font-mono"
              />
              <Input
                label={tr('Nomor Mesin', 'Engine Number')}
                icon={Hash}
                value={armadaForm.mesin}
                onChange={(e) => setArmadaForm({ ...armadaForm, mesin: e.target.value })}
                className="font-mono"
              />
            </div>

            <Input
              label={tr('Tahun Pembuatan', 'Year of Manufacture')}
              icon={Calendar}
              type="number"
              placeholder={tr('Contoh: 2024', 'e.g.: 2024')}
              value={armadaForm.tahun}
              onFocus={(e) => {
                if (e.target.value === '0') e.target.select();
              }}
              onChange={(e) => {
                const raw = e.target.value;
                const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                setArmadaForm({ ...armadaForm, tahun: clean });
              }}
              className="font-mono"
            />
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Armada', 'Save Fleet')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: PERBARUI DATA ARMADA */}
      {/* ======================================================== */}
      <Modal
        isOpen={editArmadaModal}
        onClose={() => {
          setEditArmadaModal(false);
          setSelectedArmada(null);
        }}
        title={tr('Perbarui Data Armada', 'Update Fleet Data')}
        subtitle={tr('Edit parameter dimensi bak, status operasional, dan data kendaraan', 'Edit bed dimensions, operational status, and vehicle data')}
      >
        <form onSubmit={handleUpdateArmada} className="p-4 space-y-3">
          <Input
            label={tr('Nomor Polisi (TNKB)', 'License Plate Number')}
            icon={Hash}
            required
            value={editArmadaForm.nopol}
            onChange={(e) =>
              setEditArmadaForm({ ...editArmadaForm, nopol: e.target.value.toUpperCase() })
            }
            placeholder={tr('Contoh: 21606', 'e.g.: 21606')}
            className="font-mono font-bold uppercase"
          />

          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              {tr('Dimensi Kendaraan', 'Vehicle Dimensions')} <span className="text-[#F4511E] font-bold">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <Input
                label={tr('Panjang (P)', 'Length (L)')}
                type="number"
                required
                rightElement="cm"
                placeholder="0"
                value={editArmadaForm.panjangCm}
                onFocus={(e) => {
                  if (e.target.value === '0') e.target.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                  setEditArmadaForm({ ...editArmadaForm, panjangCm: clean });
                }}
                className="font-mono font-bold"
              />
              <Input
                label={tr('Lebar (L)', 'Width (W)')}
                type="number"
                required
                rightElement="cm"
                placeholder="0"
                value={editArmadaForm.lebarCm}
                onFocus={(e) => {
                  if (e.target.value === '0') e.target.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                  setEditArmadaForm({ ...editArmadaForm, lebarCm: clean });
                }}
                className="font-mono font-bold"
              />
              <Input
                label={tr('Tinggi (T)', 'Height (H)')}
                type="number"
                required
                rightElement="cm"
                placeholder="0"
                value={editArmadaForm.tinggiCm}
                onFocus={(e) => {
                  if (e.target.value === '0') e.target.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                  setEditArmadaForm({ ...editArmadaForm, tinggiCm: clean });
                }}
                className="font-mono font-bold"
              />
            </div>

            <div className="mt-1.5 text-xs text-amber-400 font-mono">
              {tr('Kapasitas Kubikasi Otomatis:', 'Auto Cubic Capacity:')}{' '}
              {(((Number(editArmadaForm.panjangCm) || 0) * (Number(editArmadaForm.lebarCm) || 0) * (Number(editArmadaForm.tinggiCm) || 0)) / 1000000).toFixed(
                2
              )}{' '}
              m³
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-neutral-300 mb-1">
              {tr('Status Kendaraan', 'Vehicle Status')} <span className="text-[#F4511E] font-bold">*</span>
            </label>
            <div className="border border-[#1E2B3C] bg-[#0E1520] rounded-md px-4 py-2.5 flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="radio"
                  name="statusKendaraanEdit"
                  checked={editArmadaForm.aktif === true}
                  onChange={() => setEditArmadaForm({ ...editArmadaForm, aktif: true })}
                  className="accent-[#F4511E] w-4 h-4 cursor-pointer"
                />
                <span className={editArmadaForm.aktif ? 'text-white font-medium' : 'text-neutral-400'}>
                  {tr('Aktif', 'Active')}
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="radio"
                  name="statusKendaraanEdit"
                  checked={editArmadaForm.aktif === false}
                  onChange={() => setEditArmadaForm({ ...editArmadaForm, aktif: false })}
                  className="accent-[#F4511E] w-4 h-4 cursor-pointer"
                />
                <span className={!editArmadaForm.aktif ? 'text-white font-medium' : 'text-neutral-400'}>
                  {tr('Tidak Aktif', 'Inactive')}
                </span>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1E2B3C]/50 space-y-3">
            <p className="text-[11px] font-medium text-neutral-400">{tr('Detail Lainnya (opsional)', 'Additional Details (optional)')}</p>
            <Select
              label={tr('Merk Kendaraan', 'Vehicle Brand')}
              icon={Info}
              value={editArmadaForm.merk}
              onChange={(e) => setEditArmadaForm({ ...editArmadaForm, merk: e.target.value })}
            >
              <option value="FAW">FAW</option>
              <option value="Hino">Hino</option>
              <option value="Isuzu">Isuzu</option>
              <option value="Mitsubishi">Mitsubishi</option>
              <option value="Nissan UD">Nissan UD</option>
              <option value="Scania">Scania</option>
              <option value="Tata">Tata</option>
              <option value="Toyota">Toyota</option>
              <option value="Volvo">Volvo</option>
            </Select>

            <Input
              label={tr('Nomor Rangka/NIK/VIN', 'Chassis / NIK / VIN Number')}
              icon={Hash}
              value={editArmadaForm.vin}
              onChange={(e) => setEditArmadaForm({ ...editArmadaForm, vin: e.target.value })}
              placeholder={tr('Nomor Rangka/NIK/VIN', 'Chassis / NIK / VIN Number')}
              className="font-mono"
            />

            <Input
              label={tr('Nomor Mesin', 'Engine Number')}
              icon={Hash}
              value={editArmadaForm.mesin}
              onChange={(e) => setEditArmadaForm({ ...editArmadaForm, mesin: e.target.value })}
              placeholder={tr('Nomor Mesin', 'Engine Number')}
              className="font-mono"
            />

            <Input
              label={tr('Tahun Pembuatan', 'Year of Manufacture')}
              icon={Calendar}
              type="number"
              value={editArmadaForm.tahun}
              placeholder={tr('Contoh: 2024', 'e.g.: 2024')}
              onFocus={(e) => {
                if (e.target.value === '0') e.target.select();
              }}
              onChange={(e) => {
                const raw = e.target.value;
                const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                setEditArmadaForm({ ...editArmadaForm, tahun: clean });
              }}
              className="font-mono"
            />
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEditArmadaModal(false);
                setSelectedArmada(null);
              }}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Perbarui Armada', 'Update Fleet')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH CUSTOMER */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'customer'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Customer', 'Add Customer')}
        subtitle={tr('Pendaftaran customer proyek penerima material tambang', 'Register project customer receiving mining materials')}
      >
        <form onSubmit={handleSubmitCustomer} className="p-4 space-y-3">
          <Select
            label={tr('Pilih Jenis Badan Usaha', 'Select Business Entity Type')}
            icon={User}
            value={customerForm.jenisBadanUsaha}
            onChange={(e) => {
              const val = e.target.value;
              const pfx = val.split('-')[0] || val;
              setCustomerForm({
                ...customerForm,
                jenisBadanUsaha: val,
                alias: customerForm.name ? `${pfx} ${customerForm.name}` : customerForm.alias,
              });
            }}
          >
            <option value="CV-Persekutuan Komanditer">{tr('CV-Persekutuan Komanditer', 'CV - Limited Partnership')}</option>
            <option value="PE-Personal">{tr('PE-Personal', 'PE - Individual / Personal')}</option>
            <option value="PT-Perusahaan Terbatas">{tr('PT-Perusahaan Terbatas', 'PT - Limited Liability Company')}</option>
            <option value="UD-Usaha Dagang">{tr('UD-Usaha Dagang', 'UD - Trading Enterprise')}</option>
          </Select>

          <Input
            label={tr('Nama Customer', 'Customer Name')}
            required
            value={customerForm.name}
            onChange={(e) => {
              const pfx = customerForm.jenisBadanUsaha.split('-')[0] || customerForm.jenisBadanUsaha;
              setCustomerForm({
                ...customerForm,
                name: e.target.value,
                alias: `${pfx} ${e.target.value}`,
              });
            }}
            placeholder={tr('Contoh: LION WINGS, SEMEN INDONESIA', 'e.g.: LION WINGS, SEMEN INDONESIA')}
          />

          <Input
            label={tr('Nama Alias Customer (auto)', 'Customer Alias Name (auto)')}
            value={customerForm.alias}
            onChange={(e) => setCustomerForm({ ...customerForm, alias: e.target.value })}
            className="font-mono"
          />

          <Input
            label={tr('Alamat Lengkap / Proyek', 'Full / Project Address')}
            value={customerForm.alamat}
            onChange={(e) => setCustomerForm({ ...customerForm, alamat: e.target.value })}
            placeholder={tr('Lokasi bongkar / gudang proyek', 'Unloading site / project warehouse')}
          />

          <div className="grid grid-cols-2 gap-2">
            <Input
              label={tr('Nomor NPWP', 'Tax ID (NPWP)')}
              inputMode="numeric"
              pattern="[0-9]*"
              value={customerForm.npwp}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) =>
                setCustomerForm({
                  ...customerForm,
                  npwp: e.target.value.replace(/\D/g, ''),
                })
              }
              className="font-mono"
              placeholder={tr('Hanya angka', 'Numbers only')}
            />
            <Input
              label={tr('Nomor Telepon Customer', 'Customer Phone Number')}
              icon={Phone}
              inputMode="numeric"
              pattern="[0-9]*"
              value={customerForm.telepon}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) =>
                setCustomerForm({
                  ...customerForm,
                  telepon: e.target.value.replace(/\D/g, ''),
                })
              }
              className="font-mono"
              placeholder={tr('Contoh: 081234567890 (Hanya angka)', 'e.g.: 081234567890 (Numbers only)')}
            />
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Customer', 'Save Customer')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: EDIT CUSTOMER */}
      {/* ======================================================== */}
      <Modal
        isOpen={editCustomerModal}
        onClose={() => {
          setEditCustomerModal(false);
          setSelectedCustomer(null);
        }}
        title={tr('Ubah Data Customer', 'Edit Customer Data')}
        subtitle={`${tr('Perbarui informasi', 'Update information for')} ${editCustomerForm.name || tr('customer', 'customer')}`}
      >
        <form onSubmit={handleUpdateCustomer} className="p-4 space-y-3">
          <Select
            label={tr('Pilih Jenis Badan Usaha', 'Select Business Entity Type')}
            icon={User}
            value={editCustomerForm.jenisBadanUsaha}
            onChange={(e) => {
              const val = e.target.value;
              const pfx = val.split('-')[0] || val;
              setEditCustomerForm({
                ...editCustomerForm,
                jenisBadanUsaha: val,
                alias: editCustomerForm.name ? `${pfx} ${editCustomerForm.name}` : editCustomerForm.alias,
              });
            }}
          >
            <option value="CV-Persekutuan Komanditer">{tr('CV-Persekutuan Komanditer', 'CV - Limited Partnership')}</option>
            <option value="PE-Personal">{tr('PE-Personal', 'PE - Individual / Personal')}</option>
            <option value="PT-Perusahaan Terbatas">{tr('PT-Perusahaan Terbatas', 'PT - Limited Liability Company')}</option>
            <option value="UD-Usaha Dagang">{tr('UD-Usaha Dagang', 'UD - Trading Enterprise')}</option>
          </Select>

          <Input
            label={tr('Nama Customer', 'Customer Name')}
            required
            value={editCustomerForm.name}
            onChange={(e) => {
              const pfx = editCustomerForm.jenisBadanUsaha.split('-')[0] || editCustomerForm.jenisBadanUsaha;
              setEditCustomerForm({
                ...editCustomerForm,
                name: e.target.value,
                alias: `${pfx} ${e.target.value}`,
              });
            }}
            placeholder={tr('Contoh: LION WINGS, SEMEN INDONESIA', 'e.g.: LION WINGS, SEMEN INDONESIA')}
          />

          <Input
            label={tr('Nama Alias Customer (auto)', 'Customer Alias Name (auto)')}
            value={editCustomerForm.alias}
            onChange={(e) => setEditCustomerForm({ ...editCustomerForm, alias: e.target.value })}
            className="font-mono"
          />

          <Input
            label={tr('Alamat Lengkap / Proyek', 'Full / Project Address')}
            value={editCustomerForm.alamat}
            onChange={(e) => setEditCustomerForm({ ...editCustomerForm, alamat: e.target.value })}
            placeholder={tr('Lokasi bongkar / gudang proyek', 'Unloading site / project warehouse')}
          />

          <div className="grid grid-cols-2 gap-2">
            <Input
              label={tr('Nomor NPWP', 'Tax ID (NPWP)')}
              inputMode="numeric"
              pattern="[0-9]*"
              value={editCustomerForm.npwp}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) =>
                setEditCustomerForm({
                  ...editCustomerForm,
                  npwp: e.target.value.replace(/\D/g, ''),
                })
              }
              className="font-mono"
              placeholder={tr('Hanya angka', 'Numbers only')}
            />
            <Input
              label={tr('Nomor Telepon Customer', 'Customer Phone Number')}
              icon={Phone}
              inputMode="numeric"
              pattern="[0-9]*"
              value={editCustomerForm.telepon}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) =>
                setEditCustomerForm({
                  ...editCustomerForm,
                  telepon: e.target.value.replace(/\D/g, ''),
                })
              }
              className="font-mono"
              placeholder={tr('Contoh: 081234567890 (Hanya angka)', 'e.g.: 081234567890 (Numbers only)')}
            />
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEditCustomerModal(false);
                setSelectedCustomer(null);
              }}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Perbarui Customer', 'Update Customer')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH BANK */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'bank'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Bank Mitra', 'Add Partner Bank')}
        subtitle={tr('Pendaftaran kode kliring & SWIFT bank transaksi', 'Register transaction bank clearing & SWIFT codes')}
      >
        <form onSubmit={handleSubmitBank} className="p-4 space-y-3">
          <Input
            label={tr('Nama Bank', 'Bank Name')}
            icon={Landmark}
            required
            value={bankForm.namaBank}
            onChange={(e) => setBankForm({ ...bankForm, namaBank: e.target.value.toUpperCase(), namaAlias: e.target.value.toUpperCase() })}
            placeholder={tr('Contoh: Bank Central Asia', 'e.g.: Bank Central Asia')}
            className="uppercase font-mono font-bold"
          />

          <Input
            label={tr('Nama Alias Bank', 'Bank Alias Name')}
            icon={Landmark}
            disabled
            value={bankForm.namaAlias}
            className="uppercase font-mono font-bold"
          />

          <div className="grid grid-cols-2 gap-2">
            <Input
              label={tr('Kode SWIFT', 'SWIFT Code')}
              icon={Hash}
              value={bankForm.kodeSwift}
              onChange={(e) => setBankForm({ ...bankForm, kodeSwift: e.target.value.toUpperCase() })}
              placeholder={tr('Contoh: CENAIDJA', 'e.g.: CENAIDJA')}
              className="font-mono uppercase"
            />
            <Input
              label={tr('Kode Bank', 'Bank Code')}
              icon={Hash}
              required
              inputMode="numeric"
              pattern="[0-9]*"
              value={bankForm.kodeBank}
              onKeyDown={(e) => {
                if (
                  [
                    'Backspace',
                    'Tab',
                    'Enter',
                    'Delete',
                    'Escape',
                    'ArrowLeft',
                    'ArrowRight',
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(e.key) ||
                  e.ctrlKey ||
                  e.metaKey
                ) {
                  return;
                }
                if (!/^[0-9]$/.test(e.key)) {
                  e.preventDefault();
                }
              }}
              onChange={(e) =>
                setBankForm({
                  ...bankForm,
                  kodeBank: e.target.value.replace(/\D/g, ''),
                })
              }
              placeholder={tr('Contoh: 014 (Hanya angka)', 'e.g.: 014 (Numbers only)')}
              className="font-mono font-bold"
            />
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Bank', 'Save Bank')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: PERBARUI DATA BANK */}
      {/* ======================================================== */}
      <Modal
        isOpen={editBankModal}
        onClose={() => {
          setEditBankModal(false);
          setSelectedBank(null);
        }}
        title={tr('Perbarui Data Bank', 'Update Bank Data')}
        subtitle={tr('Edit nama bank, nama alias, kode SWIFT, dan kode kliring bank', 'Edit bank name, alias, SWIFT code, and clearing code')}
      >
        <form onSubmit={handleUpdateBank} className="p-4 space-y-3">
          <Input
            label={tr('Nama Bank', 'Bank Name')}
            icon={Landmark}
            required
            value={editBankForm.namaBank}
            onChange={(e) => setEditBankForm({ ...editBankForm, namaBank: e.target.value.toUpperCase(), namaAlias: e.target.value.toUpperCase() })}
            placeholder={tr('Contoh: BANK CENTRAL ASIA', 'e.g.: BANK CENTRAL ASIA')}
            className="uppercase font-mono font-bold"
          />

          <Input
            label={tr('Nama Alias Bank', 'Bank Alias Name')}
            icon={Landmark}
            disabled
            value={editBankForm.namaAlias}
            className="uppercase font-mono font-bold"
          />

          <Input
            label={tr('Kode Swift', 'SWIFT Code')}
            icon={Hash}
            value={editBankForm.kodeSwift}
            onChange={(e) => setEditBankForm({ ...editBankForm, kodeSwift: e.target.value.toUpperCase() })}
            placeholder={tr('Contoh: CENAIDJA', 'e.g.: CENAIDJA')}
            className="font-mono uppercase"
          />

          <Input
            label={tr('Kode Bank', 'Bank Code')}
            icon={Hash}
            required
            inputMode="numeric"
            pattern="[0-9]*"
            value={editBankForm.kodeBank}
            onKeyDown={(e) => {
              if (
                [
                  'Backspace',
                  'Tab',
                  'Enter',
                  'Delete',
                  'Escape',
                  'ArrowLeft',
                  'ArrowRight',
                  'ArrowUp',
                  'ArrowDown',
                  'Home',
                  'End',
                ].includes(e.key) ||
                e.ctrlKey ||
                e.metaKey
              ) {
                return;
              }
              if (!/^[0-9]$/.test(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) =>
              setEditBankForm({
                ...editBankForm,
                kodeBank: e.target.value.replace(/\D/g, ''),
              })
            }
            placeholder={tr('Contoh: 014 (Hanya angka)', 'e.g.: 014 (Numbers only)')}
            className="font-mono font-bold"
          />

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEditBankModal(false);
                setSelectedBank(null);
              }}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Perbarui Bank', 'Update Bank')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH REKENING BANK */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'rekening'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Rekening Bank', 'Add Bank Account')}
        subtitle={tr('Pendaftaran rekening kas penampung & operasional proyek', 'Register holding & project operational cash bank accounts')}
      >
        <form onSubmit={handleSubmitRekening} className="p-4 space-y-3">
          <Select
            label={tr('Pilih Bank', 'Select Bank')}
            required
            value={rekeningForm.bank}
            onChange={(e) => setRekeningForm({ ...rekeningForm, bank: e.target.value })}
          >
            <option value="" disabled>{tr('Pilih Bank', 'Select Bank')}</option>
            {banks.map((b) => {
              const label = b.namaAlias ? `${b.namaAlias} - ${b.namaBank}` : b.namaBank;
              return (
                <option key={b.id} value={b.namaAlias || b.namaBank}>
                  {label}
                </option>
              );
            })}
          </Select>

          <Select
            label={tr('Jenis Rekening', 'Account Type')}
            required
            value={rekeningForm.jenisRekening}
            onChange={(e) => {
              const jenis = e.target.value;
              const updates = { ...rekeningForm, jenisRekening: jenis };
              if (jenis.startsWith('Giro') || jenis.startsWith('Tabungan')) {
                if (!rekeningForm.rekeningAtasNama) {
                  updates.rekeningAtasNama = 'PT Berkah Alam Semesta';
                }
              }
              setRekeningForm(updates);
            }}
          >
            <option value="" disabled>{tr('Pilih Jenis Rekening', 'Select Account Type')}</option>
            <option value="Giro Bisnis (Operasional Perusahaan)">{tr('Giro Bisnis (Operasional Perusahaan)', 'Business Checking (Company Operations)')}</option>
            <option value="Giro Utama (Penerimaan Proyek)">{tr('Giro Utama (Penerimaan Proyek)', 'Primary Checking (Project Receipts)')}</option>
            <option value="Tabungan Escrow (Cadangan Kas)">{tr('Tabungan Escrow (Cadangan Kas)', 'Escrow Savings (Cash Reserve)')}</option>
            <option value="Rekening Mitra Supplier">{tr('Rekening Mitra Supplier', 'Supplier Partner Account')}</option>
          </Select>

          {rekeningForm.jenisRekening === 'Rekening Mitra Supplier' && (
            <Select
              label={tr('Tautkan ke Supplier', 'Link to Supplier')}
              value={rekeningForm.supplierId || ''}
              onChange={(e) => {
                const sId = e.target.value;
                const sup = suppliers.find((s) => s.id === sId);
                setRekeningForm({
                  ...rekeningForm,
                  supplierId: sId,
                  rekeningAtasNama: sup?.penerima || sup?.name || rekeningForm.rekeningAtasNama,
                  nomorRekening: sup?.noRekening || rekeningForm.nomorRekening,
                  namaAlias: sup ? `${tr('Rekening Mitra', 'Partner Account')} - ${sup.name}` : rekeningForm.namaAlias,
                });
              }}
            >
              <option value="">{tr('-- Pilih Mitra Supplier (Opsional) --', '-- Select Supplier Partner (Optional) --')}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.idProgram} - {s.name} ({s.penerima})
                </option>
              ))}
            </Select>
          )}

          <Input
            label={tr('Nomor Rekening', 'Account Number')}
            required
            inputMode="numeric"
            pattern="[0-9]*"
            value={rekeningForm.nomorRekening}
            onKeyDown={(e) => {
              if (
                [
                  'Backspace',
                  'Tab',
                  'Enter',
                  'Delete',
                  'Escape',
                  'ArrowLeft',
                  'ArrowRight',
                  'ArrowUp',
                  'ArrowDown',
                  'Home',
                  'End',
                ].includes(e.key) ||
                e.ctrlKey ||
                e.metaKey
              ) {
                return;
              }
              if (!/^[0-9]$/.test(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => {
              const numericOnly = e.target.value.replace(/\D/g, '');
              setRekeningForm({ ...rekeningForm, nomorRekening: numericOnly });
            }}
            placeholder={tr('Contoh: 140001928192 (Hanya angka)', 'e.g.: 140001928192 (Numbers only)')}
            className="font-mono font-bold"
          />

          <Input
            label={tr('Rekening Atas Nama', 'Account Holder Name')}
            required
            value={rekeningForm.rekeningAtasNama}
            onChange={(e) =>
              setRekeningForm({ ...rekeningForm, rekeningAtasNama: e.target.value })
            }
          />

          <Input
            label={tr('Nama Alias Rekening', 'Account Alias Name')}
            value={rekeningForm.namaAlias}
            onChange={(e) => setRekeningForm({ ...rekeningForm, namaAlias: e.target.value })}
            placeholder={tr('Contoh: BCA Operasional Gresik', 'e.g.: BCA Operational Gresik')}
          />

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Rekening', 'Save Account')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: EDIT REKENING BANK */}
      {/* ======================================================== */}
      <Modal
        isOpen={editRekeningModal}
        onClose={() => {
          setEditRekeningModal(false);
          setSelectedRekening(null);
        }}
        title={tr('Ubah Rekening Bank', 'Edit Bank Account')}
        subtitle={`${tr('Perbarui informasi rekening', 'Update account information for')} ${editRekeningForm.nomorRekening || ''}`}
      >
        <form onSubmit={handleUpdateRekening} className="p-4 space-y-3">
          <Select
            label={tr('Pilih Bank', 'Select Bank')}
            required
            value={editRekeningForm.bank}
            onChange={(e) => setEditRekeningForm({ ...editRekeningForm, bank: e.target.value })}
          >
            <option value="" disabled>{tr('Pilih Bank', 'Select Bank')}</option>
            {banks.map((b) => {
              const label = b.namaAlias ? `${b.namaAlias} - ${b.namaBank}` : b.namaBank;
              return (
                <option key={b.id} value={b.namaAlias || b.namaBank}>
                  {label}
                </option>
              );
            })}
          </Select>

          <Select
            label={tr('Jenis Rekening', 'Account Type')}
            required
            value={editRekeningForm.jenisRekening}
            onChange={(e) =>
              setEditRekeningForm({ ...editRekeningForm, jenisRekening: e.target.value })
            }
          >
            <option value="" disabled>{tr('Pilih Jenis Rekening', 'Select Account Type')}</option>
            <option value="Giro Bisnis (Operasional Perusahaan)">{tr('Giro Bisnis (Operasional Perusahaan)', 'Business Checking (Company Operations)')}</option>
            <option value="Giro Utama (Penerimaan Proyek)">{tr('Giro Utama (Penerimaan Proyek)', 'Primary Checking (Project Receipts)')}</option>
            <option value="Tabungan Escrow (Cadangan Kas)">{tr('Tabungan Escrow (Cadangan Kas)', 'Escrow Savings (Cash Reserve)')}</option>
            <option value="Rekening Mitra Supplier">{tr('Rekening Mitra Supplier', 'Supplier Partner Account')}</option>
          </Select>

          {editRekeningForm.jenisRekening === 'Rekening Mitra Supplier' && (
            <Select
              label={tr('Tautkan ke Supplier', 'Link to Supplier')}
              value={editRekeningForm.supplierId || ''}
              onChange={(e) => {
                const sId = e.target.value;
                const sup = suppliers.find((s) => s.id === sId);
                setEditRekeningForm({
                  ...editRekeningForm,
                  supplierId: sId,
                  rekeningAtasNama: sup?.penerima || sup?.name || editRekeningForm.rekeningAtasNama,
                  nomorRekening: sup?.noRekening || editRekeningForm.nomorRekening,
                  namaAlias: sup ? `${tr('Rekening Mitra', 'Partner Account')} - ${sup.name}` : editRekeningForm.namaAlias,
                });
              }}
            >
              <option value="">{tr('-- Pilih Mitra Supplier (Opsional) --', '-- Select Supplier Partner (Optional) --')}</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.idProgram} - {s.name} ({s.penerima})
                </option>
              ))}
            </Select>
          )}

          <Input
            label={tr('Nomor Rekening', 'Account Number')}
            required
            inputMode="numeric"
            pattern="[0-9]*"
            value={editRekeningForm.nomorRekening}
            onKeyDown={(e) => {
              if (
                [
                  'Backspace',
                  'Tab',
                  'Enter',
                  'Delete',
                  'Escape',
                  'ArrowLeft',
                  'ArrowRight',
                  'ArrowUp',
                  'ArrowDown',
                  'Home',
                  'End',
                ].includes(e.key) ||
                e.ctrlKey ||
                e.metaKey
              ) {
                return;
              }
              if (!/^[0-9]$/.test(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => {
              const numericOnly = e.target.value.replace(/\D/g, '');
              setEditRekeningForm({ ...editRekeningForm, nomorRekening: numericOnly });
            }}
            placeholder={tr('Contoh: 140001928192 (Hanya angka)', 'e.g.: 140001928192 (Numbers only)')}
            className="font-mono font-bold"
          />

          <Input
            label={tr('Rekening Atas Nama', 'Account Holder Name')}
            required
            value={editRekeningForm.rekeningAtasNama}
            onChange={(e) =>
              setEditRekeningForm({ ...editRekeningForm, rekeningAtasNama: e.target.value })
            }
          />

          <Input
            label={tr('Nama Alias Rekening', 'Account Alias Name')}
            value={editRekeningForm.namaAlias}
            onChange={(e) => setEditRekeningForm({ ...editRekeningForm, namaAlias: e.target.value })}
            placeholder={tr('Contoh: BCA Operasional Gresik', 'e.g.: BCA Operational Gresik')}
          />

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setEditRekeningModal(false);
                setSelectedRekening(null);
              }}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Perbarui Rekening', 'Update Account')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH MATA UANG BARU */}
      {/* ======================================================== */}
      <Modal
        isOpen={modalOpen && currentTab === 'mata-uang'}
        onClose={() => setModalOpen(false)}
        title={tr('Tambah Mata Uang Baru', 'Add New Currency')}
        subtitle={tr('Konfigurasi valuta asing atau mata uang transaksi pendukung PT BAS', 'Configure foreign exchange or supporting transaction currencies for PT BAS')}
      >
        <form onSubmit={handleSubmitCurrency} className="p-4 space-y-3.5 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={tr('Kode Mata Uang (3 Huruf ISO)', 'Currency Code (3-Letter ISO)')}
              required
              maxLength={4}
              value={currencyForm.code}
              onChange={(e) => {
                const code = e.target.value.toUpperCase().replace(/[^A-Z]/g, '');
                setCurrencyForm({
                  ...currencyForm,
                  code,
                  symbol: currencyForm.symbol || code,
                  formatSample: `${currencyForm.symbol || code} 1,250.00`,
                });
              }}
              placeholder={tr('Contoh: SGD, JPY, CNY', 'e.g.: SGD, JPY, CNY')}
              className="font-mono uppercase font-bold"
            />

            <Input
              label={tr('Kode ISO 4217 (Numerik)', 'ISO 4217 Code (Numeric)')}
              maxLength={4}
              inputMode="numeric"
              value={currencyForm.isoCode}
              onChange={(e) =>
                setCurrencyForm({ ...currencyForm, isoCode: e.target.value.replace(/\D/g, '') })
              }
              placeholder={tr('Contoh: 702 (SGD), 392 (JPY)', 'e.g.: 702 (SGD), 392 (JPY)')}
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={tr('Simbol Mata Uang', 'Currency Symbol')}
              value={currencyForm.symbol}
              onChange={(e) => {
                const sym = e.target.value;
                setCurrencyForm({
                  ...currencyForm,
                  symbol: sym,
                  formatSample: `${sym || currencyForm.code || 'VAL'} 1,250.00`,
                });
              }}
              placeholder={tr('Contoh: S$, ¥, RM, $', 'e.g.: S$, ¥, RM, $')}
              className="font-mono font-bold"
            />

            <Input
              label={tr('Negara / Bank Penerbit', 'Country / Issuing Bank')}
              value={currencyForm.country}
              onChange={(e) => setCurrencyForm({ ...currencyForm, country: e.target.value })}
              placeholder={tr('Contoh: Singapura (MAS)', 'e.g.: Singapore (MAS)')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={tr('Format Pemisah Ribuan', 'Thousands Separator Format')}
              value={currencyForm.pemisahRibuan}
              onChange={(e) => setCurrencyForm({ ...currencyForm, pemisahRibuan: e.target.value })}
            >
              <option value="Titik (.)">{tr('Titik (.) — Standar Indonesia/Eropa', 'Dot (.) — Indonesian/European Standard')}</option>
              <option value="Koma (,)">{tr('Koma (,) — Standar Internasional/AS', 'Comma (,) — International/US Standard')}</option>
              <option value="Spasi ( )">{tr('Spasi ( ) — Format ISO Internasional', 'Space ( ) — International ISO Format')}</option>
            </Select>

            <Select
              label={tr('Format Pemisah Desimal', 'Decimal Separator Format')}
              value={currencyForm.pemisahDesimal}
              onChange={(e) => setCurrencyForm({ ...currencyForm, pemisahDesimal: e.target.value })}
            >
              <option value="Koma (,)">{tr('Koma (,) — Standar Indonesia', 'Comma (,) — Indonesian Standard')}</option>
              <option value="Titik (.)">{tr('Titik (.) — Standar Internasional/AS', 'Dot (.) — International/US Standard')}</option>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={tr('Format Presisi Satuan', 'Unit Precision Format')}
              value={currencyForm.presisi}
              onChange={(e) => setCurrencyForm({ ...currencyForm, presisi: e.target.value })}
            >
              <option value="2 Digit Desimal">{tr('2 Digit Desimal (0.00)', '2 Decimal Digits (0.00)')}</option>
              <option value="2 Digit Koma">{tr('2 Digit Koma (0,00)', '2 Comma Digits (0,00)')}</option>
              <option value="0 Digit (Bulat)">{tr('0 Digit (Bulat Tanpa Desimal)', '0 Digits (Integer Without Decimals)')}</option>
            </Select>

            <Select
              label={tr('Ketentuan Pajak Default', 'Default Tax Provision')}
              value={currencyForm.pajak}
              onChange={(e) => setCurrencyForm({ ...currencyForm, pajak: e.target.value })}
            >
              <option value="Non-PPN / Transaksi Valas">{tr('Non-PPN / Transaksi Valas', 'Non-VAT / FX Transaction')}</option>
              <option value="PPN 11% & PPh 22 (0.25% - 1.5%)">{tr('PPN 11% & PPh 22', 'VAT 11% & Income Tax Art. 22')}</option>
              <option value="Bebas Pajak (Kawasan Berikat)">{tr('Bebas Pajak (Kawasan Berikat)', 'Tax Exempt (Bonded Zone)')}</option>
            </Select>
          </div>

          <Input
            label={tr('Contoh Format Penulisan', 'Formatting Sample')}
            value={currencyForm.formatSample}
            onChange={(e) => setCurrencyForm({ ...currencyForm, formatSample: e.target.value })}
            placeholder={tr('Contoh: S$ 1,250.00', 'e.g.: S$ 1,250.00')}
            className="font-mono text-emerald-400"
          />

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">
              {tr('Deskripsi & Peruntukan', 'Description & Purpose')}
            </label>
            <textarea
              rows={2}
              value={currencyForm.deskripsi}
              onChange={(e) => setCurrencyForm({ ...currencyForm, deskripsi: e.target.value })}
              placeholder={tr('Keterangan kontrak atau keperluan mata uang ini...', 'Contract notes or purpose for this currency...')}
              className="w-full px-3 py-2 bg-[#101214] border border-[#24282C] rounded-lg text-xs text-white focus:outline-none focus:border-[#F4511E] transition-colors"
            />
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={Save}>
              {tr('Simpan Mata Uang', 'Save Currency')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: UBAH KATA SANDI PENGGUNA (SUPER ADMIN) */}
      {/* ======================================================== */}
      <Modal
        isOpen={userPasswordModal.open}
        onClose={() =>
          setUserPasswordModal({
            open: false,
            user: null,
            newPassword: '',
            confirmPassword: '',
            showPassword: false,
            submitting: false,
          })
        }
        title={tr('Ubah Kata Sandi Pengguna', 'Change User Password')}
        subtitle={tr('Otoritas Super Admin: Perbarui kata sandi akun secara langsung tanpa kata sandi lama', 'Super Admin Authority: Directly update account password without old password')}
      >
        {userPasswordModal.user && (
          <form onSubmit={handleSaveUserPassword} className="p-4 space-y-4">
            {/* Target User Info Card */}
            <div className="p-3.5 rounded-xl bg-[#121822] border border-[#1E2938] flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#F4511E]/20 border border-[#F4511E]/30 text-[#F4511E] font-bold text-sm flex items-center justify-center font-mono shrink-0 shadow-2xs">
                  {userPasswordModal.user.name.split(' ').map((n) => n[0]).join('')}
                </span>
                <div>
                  <div className="font-bold text-white text-sm">{userPasswordModal.user.name}</div>
                  <div className="text-xs text-neutral-400 font-mono">{userPasswordModal.user.email}</div>
                </div>
              </div>
              <Badge size="xs" variant={userPasswordModal.user.role === 'superadmin' ? 'primary' : 'neutral'}>
                {userPasswordModal.user.roleLabel || userPasswordModal.user.role}
              </Badge>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-300">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-white">{tr('Otoritas Direksi:', 'Executive Authority:')}</strong>{' '}
                {tr(
                  'Anda dapat langsung menetapkan kata sandi baru untuk akun ini. Pengguna dapat langsung login dengan kata sandi baru ini.',
                  'You can directly set a new password for this account. The user can immediately log in with this new password.'
                )}
              </div>
            </div>

            {/* Input New Password */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-300 flex items-center justify-between">
                <span>{tr('Kata Sandi Baru *', 'New Password *')}</span>
                <span className="text-[11px] font-mono text-neutral-500">{tr('Min. 6 Karakter', 'Min. 6 Characters')}</span>
              </label>
              <div className="relative">
                <input
                  type={userPasswordModal.showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={userPasswordModal.newPassword}
                  onChange={(e) =>
                    setUserPasswordModal((prev) => ({ ...prev, newPassword: e.target.value }))
                  }
                  placeholder={tr('Masukkan kata sandi baru...', 'Enter new password...')}
                  className="w-full text-xs font-mono px-3.5 py-2.5 pr-10 rounded-xl bg-[#14171A] border border-[#2B3542] text-white placeholder-neutral-500 focus:border-[#F4511E] focus:outline-none focus:ring-1 focus:ring-[#F4511E] transition-all"
                />
                <button
                  type="button"
                  onClick={() =>
                    setUserPasswordModal((prev) => ({ ...prev, showPassword: !prev.showPassword }))
                  }
                  className="absolute right-3 top-2.5 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                  title={userPasswordModal.showPassword ? tr('Sembunyikan sandi', 'Hide password') : tr('Tampilkan sandi', 'Show password')}
                >
                  {userPasswordModal.showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Input Confirm Password */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-300">
                {tr('Ulangi Kata Sandi Baru *', 'Confirm New Password *')}
              </label>
              <input
                type={userPasswordModal.showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={userPasswordModal.confirmPassword}
                onChange={(e) =>
                  setUserPasswordModal((prev) => ({ ...prev, confirmPassword: e.target.value }))
                }
                placeholder={tr('Ketik ulang kata sandi baru...', 'Retype new password...')}
                className="w-full text-xs font-mono px-3.5 py-2.5 rounded-xl bg-[#14171A] border border-[#2B3542] text-white placeholder-neutral-500 focus:border-[#F4511E] focus:outline-none focus:ring-1 focus:ring-[#F4511E] transition-all"
              />
              {userPasswordModal.newPassword && userPasswordModal.confirmPassword && (
                <div className="text-[11px] font-mono pt-1">
                  {userPasswordModal.newPassword === userPasswordModal.confirmPassword ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> {tr('Kata sandi cocok', 'Passwords match')}
                    </span>
                  ) : (
                    <span className="text-rose-400">{tr('Kata sandi belum cocok', 'Passwords do not match')}</span>
                  )}
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-[#24282C] flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() =>
                  setUserPasswordModal({
                    open: false,
                    user: null,
                    newPassword: '',
                    confirmPassword: '',
                    showPassword: false,
                    submitting: false,
                  })
                }
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                icon={Key}
                disabled={userPasswordModal.submitting}
                className="bg-[#F4511E] hover:bg-[#D84315] text-white font-bold"
              >
                {userPasswordModal.submitting ? tr('Menyimpan...', 'Saving...') : tr('Simpan Kata Sandi', 'Save Password')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: EDIT DATA PENGGUNA (SUPER ADMIN) */}
      {/* ======================================================== */}
      <Modal
        isOpen={editUserModal}
        onClose={() => {
          setEditUserModal(false);
          setSelectedUserToEdit(null);
        }}
        title={tr('Edit Data Pengguna', 'Edit User Data')}
        subtitle={tr('Perbarui profil karyawan, peran otorisasi, dan status aktif akun', 'Update employee profile, authorization role, and active account status')}
      >
        {selectedUserToEdit && (
          <form onSubmit={handleSaveEditUser} className="p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Nama Lengkap */}
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-neutral-300">{tr('Nama Lengkap *', 'Full Name *')}</label>
                <input
                  type="text"
                  required
                  value={userEditForm.name}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
                />
              </div>

              {/* Email */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('Email Akun *', 'Account Email *')}</label>
                <input
                  type="email"
                  required
                  value={userEditForm.email}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, email: e.target.value }))}
                  className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
                />
              </div>

              {/* Role */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('Peran / Otoritas *', 'Role / Authority *')}</label>
                <select
                  value={userEditForm.role}
                  disabled={selectedUserToEdit.id === 'usr-1' || selectedUserToEdit.email === 'superadmin@ptbas.co.id'}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, role: e.target.value }))}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none disabled:opacity-50 cursor-pointer"
                >
                  <option value="admin">{tr('Admin (Operasional & Surat Jalan)', 'Admin (Operations & Delivery Orders)')}</option>
                  <option value="superadmin">{tr('Super Admin (Direksi / Otoritas Penuh)', 'Super Admin (Directors / Full Authority)')}</option>
                </select>
              </div>

              {/* Cabang / Unit */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('Cabang / Unit', 'Branch / Unit')}</label>
                <input
                  type="text"
                  value={userEditForm.branch}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, branch: e.target.value }))}
                  placeholder="Hub Gresik"
                  className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
                />
              </div>

              {/* Nomor Telepon */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('No. Telepon / WhatsApp', 'Phone / WhatsApp No.')}</label>
                <input
                  type="text"
                  value={userEditForm.phone}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
                />
              </div>

              {/* Jenis Kelamin */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('Jenis Kelamin', 'Gender')}</label>
                <select
                  value={userEditForm.gender}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, gender: e.target.value }))}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none cursor-pointer"
                >
                  <option value="Laki-laki">{tr('Laki-laki', 'Male')}</option>
                  <option value="Perempuan">{tr('Perempuan', 'Female')}</option>
                </select>
              </div>

              {/* Tanggal Lahir */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('Tanggal Lahir', 'Date of Birth')}</label>
                <input
                  type="date"
                  value={userEditForm.birth_date}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, birth_date: e.target.value }))}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none font-mono"
                />
              </div>

              {/* Perbarui Kata Sandi (Opsional) */}
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-neutral-300">
                  {tr('Perbarui Kata Sandi (Opsional)', 'Update Password (Optional)')}
                </label>
                <input
                  type="password"
                  minLength={6}
                  autoComplete="new-password"
                  placeholder={tr('Kosongkan jika tidak ingin mengubah kata sandi (Min. 6 karakter)', 'Leave blank to keep current password (Min. 6 chars)')}
                  value={userEditForm.password}
                  onChange={(e) => setUserEditForm((prev) => ({ ...prev, password: e.target.value }))}
                  className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
                />
              </div>

              {/* Status Akun */}
              <div className="space-y-1 sm:col-span-2 pt-1">
                <label className="text-xs font-semibold text-neutral-300">{tr('Status Akun', 'Account Status')}</label>
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#181B1E] border border-[#24282C]">
                  <button
                    type="button"
                    disabled={selectedUserToEdit.id === 'usr-1' || selectedUserToEdit.email === 'superadmin@ptbas.co.id'}
                    onClick={() => setUserEditForm((prev) => ({ ...prev, aktif: prev.aktif ? 0 : 1 }))}
                    className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${selectedUserToEdit.id === 'usr-1' || selectedUserToEdit.email === 'superadmin@ptbas.co.id'
                      ? 'opacity-60 cursor-not-allowed bg-[#F4511E]'
                      : userEditForm.aktif
                        ? 'bg-[#F4511E] cursor-pointer'
                        : 'bg-[#2A2E33] cursor-pointer'
                      }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${userEditForm.aktif ? 'translate-x-4' : 'translate-x-0'
                        }`}
                    />
                  </button>
                  <span className="text-xs font-mono text-neutral-200">
                    {userEditForm.aktif
                      ? tr('Akun Aktif (Dapat Login & Bertransaksi)', 'Active Account (Can Log In & Transact)')
                      : tr('Akun Nonaktif (Akses Dibekukan)', 'Inactive Account (Access Frozen)')}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-[#24282C] flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setEditUserModal(false);
                  setSelectedUserToEdit(null);
                }}
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button type="submit" variant="primary" icon={Save} className="bg-[#F4511E] hover:bg-[#D84315] text-white font-bold">
                {tr('Simpan Perubahan', 'Save Changes')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: TAMBAH PENGGUNA BARU (SUPER ADMIN) */}
      {/* ======================================================== */}
      <Modal
        isOpen={addUserModal}
        onClose={() => setAddUserModal(false)}
        title={tr('Tambah Pengguna Baru', 'Add New User')}
        subtitle={tr('Daftarkan akun karyawan / admin baru dengan otoritas operasional sistem', 'Register a new employee / admin account with system operational authority')}
      >
        <form onSubmit={handleSaveAddUser} className="p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Nama Lengkap */}
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-neutral-300">{tr('Nama Lengkap *', 'Full Name *')}</label>
              <input
                type="text"
                required
                placeholder={tr('Contoh: Budi Santoso', 'e.g.: Budi Santoso')}
                value={userAddForm.name}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
              />
            </div>

            {/* Email */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-neutral-300">{tr('Email Akun *', 'Account Email *')}</label>
              <input
                type="email"
                required
                placeholder="budi@ptbas.co.id"
                value={userAddForm.email}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, email: e.target.value }))}
                className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
              />
            </div>

            {/* Kata Sandi */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-neutral-300">{tr('Kata Sandi Awal * (Min 6 Karakter)', 'Initial Password * (Min 6 Chars)')}</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder={tr('Minimal 6 karakter...', 'Minimum 6 characters...')}
                value={userAddForm.password}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, password: e.target.value }))}
                className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
              />
            </div>

            {/* Role */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-neutral-300">{tr('Peran / Otoritas *', 'Role / Authority *')}</label>
              <select
                value={userAddForm.role}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, role: e.target.value }))}
                className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none cursor-pointer"
              >
                <option value="admin">{tr('Admin (Operasional & Surat Jalan)', 'Admin (Operations & Delivery Orders)')}</option>
                <option value="superadmin">{tr('Super Admin (Direksi / Otoritas Penuh)', 'Super Admin (Directors / Full Authority)')}</option>
              </select>
            </div>

            {/* Cabang / Unit */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-neutral-300">{tr('Cabang / Unit Operasional', 'Branch / Operational Unit')}</label>
              <input
                type="text"
                value={userAddForm.branch}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, branch: e.target.value }))}
                placeholder="Hub Gresik"
                className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
              />
            </div>

            {/* Nomor Telepon */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-neutral-300">{tr('No. Telepon / WhatsApp', 'Phone / WhatsApp No.')}</label>
              <input
                type="text"
                value={userAddForm.phone}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="0812-xxxx-xxxx"
                className="w-full text-xs font-mono px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none"
              />
            </div>

            {/* Jenis Kelamin */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-neutral-300">{tr('Jenis Kelamin', 'Gender')}</label>
              <select
                value={userAddForm.gender}
                onChange={(e) => setUserAddForm((prev) => ({ ...prev, gender: e.target.value }))}
                className="w-full text-xs px-3 py-2 rounded-xl bg-[#14171A] border border-[#2B3542] text-white focus:border-[#F4511E] focus:outline-none cursor-pointer"
              >
                <option value="Laki-laki">{tr('Laki-laki', 'Male')}</option>
                <option value="Perempuan">{tr('Perempuan', 'Female')}</option>
              </select>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="pt-3 border-t border-[#24282C] flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddUserModal(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button type="submit" variant="primary" icon={UserPlus} className="bg-[#F4511E] hover:bg-[#D84315] text-white font-bold">
              {tr('Buat Pengguna', 'Create User')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: HAPUS PENGGUNA SISTEM (SUPER ADMIN) */}
      {/* ======================================================== */}
      <Modal
        isOpen={deleteUserModal}
        onClose={handleCloseDeleteUser}
        title={tr('Konfirmasi Hapus Pengguna', 'Confirm User Deletion')}
        subtitle={userToDelete ? `ID: ${userToDelete.id} • ${userToDelete.name}` : ''}
        maxWidth="max-w-md"
      >
        {userToDelete && (
          <div className="p-4 space-y-4 font-mono text-xs" data-testid="delete-user-modal">
            {/* Warning banner */}
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-white text-xs">{tr('Peringatan: Penghapusan Akun Pengguna', 'Warning: User Account Deletion')}</p>
                <p className="mt-1 text-[11px] text-neutral-300 leading-relaxed font-sans">
                  {language === 'en' ? (
                    <>
                      Account <strong className="text-white font-mono">{userToDelete.name}</strong> will be permanently deleted from the PT BAS system database. This employee/user will no longer be able to log in.
                    </>
                  ) : (
                    <>
                      Akun <strong className="text-white font-mono">{userToDelete.name}</strong> akan dihapus secara permanen dari basis data sistem PT BAS. Karyawan/pengguna yang bersangkutan tidak akan dapat login kembali.
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* User details card */}
            <div className="bg-[#0E1012] rounded-xl p-3.5 border border-[#22262A] space-y-2.5">
              <div className="flex justify-between items-center pb-2 border-b border-[#1C1F23]">
                <span className="text-neutral-400 font-sans">{tr('Nama Lengkap:', 'Full Name:')}</span>
                <span className="text-white font-bold">{userToDelete.name}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#1C1F23]">
                <span className="text-neutral-400 font-sans">{tr('Email Akun:', 'Account Email:')}</span>
                <span className="text-neutral-200">{userToDelete.email}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#1C1F23]">
                <span className="text-neutral-400 font-sans">{tr('Peran / Otoritas:', 'Role / Authority:')}</span>
                <Badge size="xs" variant={userToDelete.role === 'superadmin' || userToDelete.roleLabel === 'Super Admin' ? 'primary' : 'neutral'}>
                  {userToDelete.roleLabel || userToDelete.role}
                </Badge>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#1C1F23]">
                <span className="text-neutral-400 font-sans">{tr('Unit / Cabang:', 'Unit / Branch:')}</span>
                <span className="text-neutral-300">{userToDelete.branch || 'Hub Gresik'}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#1C1F23]">
                <span className="text-neutral-400 font-sans">{tr('Status Saat Ini:', 'Current Status:')}</span>
                <Badge size="xs" variant={userToDelete.aktif ? 'success' : 'neutral'}>
                  {userToDelete.aktif ? tr('Aktif', 'Active') : tr('Non-aktif', 'Inactive')}
                </Badge>
              </div>
              <div className="flex justify-between items-center pt-0.5">
                <span className="text-neutral-400 font-sans">{tr('Dihapus Oleh:', 'Deleted By:')}</span>
                <span className="text-rose-400 font-bold">
                  {currentUser?.name || 'Super Admin'} (Super Admin)
                </span>
              </div>
            </div>

            <p className="text-[11px] text-neutral-400 font-sans">
              {tr('Tindakan ini tidak dapat dibatalkan. Pastikan akun ini sudah tidak memiliki tugas berjalan di sistem.', 'This action cannot be undone. Make sure this account has no ongoing tasks in the system.')}
            </p>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#22262A]">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCloseDeleteUser}
                disabled={isDeletingUser}
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                onClick={handleConfirmDeleteUser}
                disabled={isDeletingUser}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
              >
                {isDeletingUser ? tr('Menghapus...', 'Deleting...') : tr('Ya, Hapus Pengguna', 'Yes, Delete User')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: KONFIRMASI HAPUS */}
      {/* ======================================================== */}
      <Modal
        isOpen={deleteConfirm.open}
        onClose={handleCancelDelete}
        title={tr('Konfirmasi Hapus', 'Confirm Deletion')}
        subtitle={tr('Tindakan ini tidak dapat dibatalkan', 'This action cannot be undone')}
      >
        <div className="p-4 space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
            <Trash2 className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-neutral-200">
                {language === 'en' ? (
                  <>
                    Are you sure you want to delete{' '}
                    <span className="font-bold text-white font-mono">{deleteConfirm.label}</span>?
                  </>
                ) : (
                  <>
                    Apakah Anda yakin ingin menghapus data{' '}
                    <span className="font-bold text-white font-mono">{deleteConfirm.label}</span>?
                  </>
                )}
              </p>
              {deleteConfirm.isBulk && deleteConfirm.type === 'mata-uang' && (
                <p className="text-[11px] text-amber-400 mt-1">
                  {tr('Catatan: Mata uang basis (IDR) otomatis diproteksi sebagai acuan buku besar dan tidak akan dihapus.', 'Note: Base currency (IDR) is automatically protected as the ledger reference and will not be deleted.')}
                </p>
              )}
              <p className="text-xs text-rose-400 mt-1">
                {tr('Data yang dihapus tidak dapat dikembalikan.', 'Deleted data cannot be restored.')}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={handleCancelDelete}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={handleConfirmDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white border-0"
            >
              {tr('Ya, Hapus', 'Yes, Delete')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
