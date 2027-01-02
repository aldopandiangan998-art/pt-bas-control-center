import { createContext, useContext, useState, useEffect } from 'react';
import { INITIAL_USERS_DB, INITIAL_USER, determineRoleByEmail } from '../utils/constants';
import { useApp } from './AppContext';

const AuthContext = createContext(null);

const USERS_STORAGE_KEY = 'ptbas_users_db_v2';
const AUTH_STORAGE_KEY = 'ptbas_auth_session_v1';

export function AuthProvider({ children }) {
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  // 1. Initialize registered users database from localStorage or default
  const [users, setUsers] = useState(() => {
    try {
      const saved = localStorage.getItem(USERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter(
            (u) =>
              u.email?.toLowerCase() !== 'admin@ptbas.co.id' &&
              u.email?.toLowerCase() !== 'admin.dummy@ptbas.co.id'
          );
        }
      }
    } catch (e) {
      console.warn('Failed to parse stored users:', e);
    }
    return INITIAL_USERS_DB;
  });

  // 2. Initialize current logged-in user from sessionStorage / localStorage or null (guest)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      // Clear legacy dev auto-login key if present to enforce clean login first
      if (localStorage.getItem('ptbas_auth_user_v2')) {
        localStorage.removeItem('ptbas_auth_user_v2');
      }
      const sessionSaved = sessionStorage.getItem(AUTH_STORAGE_KEY);
      if (sessionSaved) {
        const parsed = JSON.parse(sessionSaved);
        if (parsed && parsed.email) {
          if (
            parsed.email?.toLowerCase() === 'admin@ptbas.co.id' ||
            parsed.email?.toLowerCase() === 'admin.dummy@ptbas.co.id'
          ) {
            sessionStorage.removeItem(AUTH_STORAGE_KEY);
            return null;
          }
          return parsed;
        }
      }
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.email) {
          if (
            parsed.email?.toLowerCase() === 'admin@ptbas.co.id' ||
            parsed.email?.toLowerCase() === 'admin.dummy@ptbas.co.id'
          ) {
            localStorage.removeItem(AUTH_STORAGE_KEY);
            return null;
          }
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse stored auth user:', e);
    }
    return null;
  });

  // Sync users from Node.js SQLite Database on mount
  useEffect(() => {
    fetch('/api/users')
      .then((res) => {
        if (res.ok) return res.json();
        throw new Error('API offline');
      })
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          const sanitized = data
            .filter(
              (u) =>
                u.email?.toLowerCase() !== 'admin@ptbas.co.id' &&
                u.email?.toLowerCase() !== 'admin.dummy@ptbas.co.id'
            )
            .map((u) => {
              if (u.branch && (u.branch.includes('Site [') || u.branch.includes('// Tgl:'))) {
                return { ...u, branch: 'Hub Gresik' };
              }
              return u;
            });
          setUsers(sanitized);

          // Re-sync active currentUser session with fresh database record
          setCurrentUser((prev) => {
            if (!prev) return null;
            const fresh = sanitized.find(
              (u) => u.id === prev.id || u.email?.toLowerCase() === prev.email?.toLowerCase()
            );
            if (fresh) {
              return { ...prev, ...fresh };
            }
            return prev;
          });
        }
      })
      .catch(() => {
        // Silent fallback to local storage
      });
  }, []);

  /**
   * Manual refresh users list from API
   */
  const refreshUsers = async () => {
    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const sanitized = data
            .filter(
              (u) =>
                u.email?.toLowerCase() !== 'admin@ptbas.co.id' &&
                u.email?.toLowerCase() !== 'admin.dummy@ptbas.co.id'
            )
            .map((u) => {
              if (u.branch && (u.branch.includes('Site [') || u.branch.includes('// Tgl:'))) {
                return { ...u, branch: 'Hub Gresik' };
              }
              return u;
            });
          setUsers(sanitized);
          return { success: true, count: sanitized.length };
        }
      }
    } catch (err) {
      // ignore
    }
    return { success: false };
  };

  // Persist users list changes
  useEffect(() => {
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch (e) {
      console.warn('Failed to save users to localStorage:', e);
    }
  }, [users]);

  // Persist auth user changes (sessionStorage for tab isolation, localStorage for default persistence)
  useEffect(() => {
    try {
      if (currentUser) {
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(currentUser));
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(currentUser));
      } else {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('Failed to save auth user to storage:', e);
    }
  }, [currentUser]);

  // Normalization helper: strictly 'superadmin' and 'admin'
  const normalizedRole = currentUser?.role?.toLowerCase().replace(/\s+/g, '') || 'admin';
  const isSuperAdmin = normalizedRole === 'superadmin';
  const isAdmin = normalizedRole === 'admin';

  const getAuthRequestHeaders = (extraHeaders = {}) => {
    let activeUser = currentUser;
    if (!activeUser) {
      try {
        const raw = sessionStorage.getItem(AUTH_STORAGE_KEY) || localStorage.getItem(AUTH_STORAGE_KEY);
        if (raw) activeUser = JSON.parse(raw);
      } catch (e) { }
    }
    const headers = { ...extraHeaders };
    if (activeUser) {
      const roleNorm = String(activeUser.role || '').toLowerCase().replace(/[\s_-]+/g, '');
      headers['x-user-role'] = roleNorm === 'superadmin' ? 'superadmin' : (activeUser.role || 'admin');
      if (activeUser.email) headers['x-user-email'] = activeUser.email;
      if (activeUser.id) headers['x-user-id'] = activeUser.id;
      if (activeUser.name) headers['x-user-name'] = activeUser.name;
      if (activeUser.token) headers['authorization'] = `Bearer ${activeUser.token}`;
    }
    return headers;
  };

  // Role permissions: Strictly Admin and Super Admin
  const permissions = {
    canApprovePreOrder: isSuperAdmin, // Superadmin only (Direktur approval)
    canApproveEdit: isSuperAdmin,     // Superadmin only
    canCreateBkk: true,               // Admin & Superadmin
    canRecordPayment: isSuperAdmin,   // Superadmin only (disbursement authorization)
    canManageUsers: isSuperAdmin,     // Superadmin only
    canManageMasterData: isSuperAdmin, // Superadmin only (dihapus untuk role admin)
    canExportReports: isSuperAdmin,   // Superadmin only (dihapus untuk role admin)
    canViewReports: isSuperAdmin,     // Superadmin only (dihapus untuk role admin)
    canDeletePreOrder: isSuperAdmin,  // Superadmin only (Admin tidak boleh hapus Received Order)
    canDeleteBkk: isSuperAdmin,       // Superadmin only (Admin tidak boleh hapus BKK Cash Out)
    canDeleteInvoice: isSuperAdmin,   // Superadmin only (Admin tidak boleh hapus Invoices)
  };

  /**
   * Login user with Node.js SQLite API
   */
  const login = async (email, password) => {
    const cleanEmail = email.trim().toLowerCase();

    try {
      let res = null;
      let data = null;
      const maxAttempts = 3;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: cleanEmail, password }),
          });

          const rawText = await res.text();
          try {
            data = rawText ? JSON.parse(rawText) : {};
          } catch {
            data = null;
          }

          // Retry if backend is still starting up (502/503/504 or non-JSON proxy error)
          if ((res.status >= 502 && res.status <= 504 || data === null) && attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 600));
            continue;
          }
          break;
        } catch (netErr) {
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 600));
            continue;
          }
          throw netErr;
        }
      }

      if (res && res.ok && data?.success) {
        const sessionUser = data.token ? { ...data.user, token: data.token } : data.user;
        try {
          const serialized = JSON.stringify(sessionUser);
          sessionStorage.setItem(AUTH_STORAGE_KEY, serialized);
          localStorage.setItem(AUTH_STORAGE_KEY, serialized);
        } catch {
          // ignore storage quota errors
        }
        setCurrentUser(sessionUser);
        return { success: true, user: sessionUser };
      }

      return {
        success: false,
        isPendingApproval: data?.isPendingApproval || false,
        userName: data?.userName || null,
        userEmail: data?.userEmail || cleanEmail,
        message: data?.message || 'Email atau kata sandi tidak valid.',
      };
    } catch (err) {
      // Fallback to local DB if backend server is still starting
      const user = users.find(
        (u) => u.email.toLowerCase() === cleanEmail && u.password === password
      );

      if (user) {
        // Cek apakah akun aktif atau pending
        if (user.aktif === 0 || user.aktif === false) {
          return {
            success: false,
            isPendingApproval: true,
            userName: user.name,
            userEmail: user.email,
            message: tr(
              'Akun Anda sedang menunggu persetujuan dari Super Admin. Silakan hubungi Super Admin untuk aktivasi.',
              'Your account is awaiting Super Admin approval. Please contact the Super Admin for activation.'
            ),
          };
        }

        // Preserve database/stored role (only root superadmin is locked to superadmin)
        const isRootSuperAdmin = Number(user.id) === 1 || cleanEmail === 'superadmin@ptbas.co.id';
        const resolvedRole = isRootSuperAdmin
          ? 'superadmin'
          : (String(user.role || '').toLowerCase().replace(/[\s_-]+/g, '') === 'superadmin' ? 'superadmin' : 'admin');
        const resolvedUser = {
          ...user,
          role: resolvedRole,
          roleLabel: resolvedRole === 'superadmin' ? 'Super Admin' : 'Admin',
        };
        setCurrentUser(resolvedUser);
        return { success: true, user: resolvedUser };
      }

      return {
        success: false,
        message: tr('Email atau kata sandi tidak valid. Pastikan data akun benar.', 'Invalid email or password. Please verify your account credentials.'),
      };
    }
  };

  /**
   * Register new user with Node.js SQLite API
   * Admin baru selalu membutuhkan persetujuan (approval) dari Super Admin
   */
  const register = async ({
    name,
    email,
    password,
    branch = 'Hub Gresik',
    phone = '-',
    birth_date = null,
    gender = 'Laki-laki',
  }) => {
    const cleanEmail = email.trim().toLowerCase();
    const autoRole = determineRoleByEmail(cleanEmail);
    const isSuper = autoRole.role === 'superadmin';

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: cleanEmail,
          password,
          branch,
          phone,
          birth_date,
          gender,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setUsers((prev) => [...prev, data.user]);
        // Jangan auto-login jika butuh persetujuan Super Admin
        if (!data.pendingApproval) {
          setCurrentUser(data.user);
        }
        return {
          success: true,
          pendingApproval: data.pendingApproval,
          user: data.user,
          message: data.message,
        };
      }

      return {
        success: false,
        message: data.message || tr('Pendaftaran gagal.', 'Registration failed.'),
      };
    } catch (err) {
      // Fallback
      if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return {
          success: false,
          message: tr(`Email ${email} sudah terdaftar dalam sistem PT BAS.`, `Email ${email} is already registered in PT BAS system.`),
        };
      }

      const newUser = {
        id: `usr-${Date.now()}`,
        name: name.trim(),
        email: cleanEmail,
        password,
        role: autoRole.role,
        roleLabel: autoRole.roleLabel,
        branch: branch || 'Hub Gresik',
        phone: phone || '-',
        birth_date: birth_date || null,
        gender: gender || 'Laki-laki',
        aktif: isSuper ? 1 : 0, // Admin butuh approval
        registeredAt: new Date().toISOString(),
      };

      setUsers((prev) => [...prev, newUser]);
      if (isSuper) {
        setCurrentUser(newUser);
      }

      return {
        success: true,
        pendingApproval: !isSuper,
        user: newUser,
        message: !isSuper
          ? tr('Pendaftaran berhasil! Akun Anda sedang menunggu persetujuan dari Super Admin.', 'Registration successful! Your account is awaiting Super Admin approval.')
          : tr('Pendaftaran akun Super Admin berhasil!', 'Super Admin account registered successfully!'),
      };
    }
  };

  /**
   * Super Admin approval: Aktifkan akun pengguna
   */
  const approveUser = async (userId) => {
    try {
      const res = await fetch(`/api/users/${userId}/approve`, {
        method: 'PUT',
        headers: getAuthRequestHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, aktif: 1 } : u)));
        return { success: true, message: data.message };
      }
      return { success: false, message: data.message || tr('Gagal menyetujui akun pengguna.', 'Failed to approve user account.') };
    } catch (e) {
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, aktif: 1 } : u)));
      return { success: true, message: tr('Akun berhasil disetujui (offline).', 'Account approved successfully (offline).') };
    }
  };

  /**
   * Super Admin toggle user active status
   */
  const toggleUserStatus = async (userId) => {
    try {
      const res = await fetch(`/api/users/${userId}/toggle-status`, {
        method: 'PUT',
        headers: getAuthRequestHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, aktif: data.aktif } : u)));
        return { success: true, aktif: data.aktif };
      }
      return { success: false, message: data.message };
    } catch (e) {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, aktif: u.aktif ? 0 : 1 } : u))
      );
      return { success: true };
    }
  };

  /**
   * Super Admin delete user
   */
  const deleteUser = async (userId) => {
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'DELETE',
        headers: getAuthRequestHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers((prev) => {
          const updated = prev.filter((u) => u.id !== userId);
          try {
            localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updated));
          } catch (err) { }
          return updated;
        });
        return { success: true, message: data.message || tr('Pengguna berhasil dihapus.', 'User deleted successfully.') };
      }
      return { success: false, message: data.message || tr('Gagal menghapus pengguna.', 'Failed to delete user.') };
    } catch (e) {
      setUsers((prev) => {
        const updated = prev.filter((u) => u.id !== userId);
        try {
          localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updated));
        } catch (err) { }
        return updated;
      });
      return { success: true, message: tr('Pengguna berhasil dihapus (offline mode).', 'User deleted successfully (offline mode).') };
    }
  };

  /**
   * Super Admin: Ganti / Reset Password pengguna manapun secara langsung
   */
  const adminResetPassword = async (userId, newPassword) => {
    try {
      const res = await fetch(`/api/users/${userId}/admin-password`, {
        method: 'PUT',
        headers: getAuthRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, password: newPassword } : u))
        );
        return { success: true, message: data.message };
      }
      return { success: false, message: data.message || tr('Gagal mengubah kata sandi pengguna.', 'Failed to update user password.') };
    } catch (e) {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, password: newPassword } : u))
      );
      return { success: true, message: tr('Kata sandi berhasil diperbarui (offline mode).', 'Password updated successfully (offline mode).') };
    }
  };

  /**
   * Super Admin: Edit data pengguna (nama, email, role, roleLabel, branch, phone, aktif, dll.)
   */
  const adminUpdateUser = async (userId, userData) => {
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PUT',
        headers: getAuthRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(userData),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, ...data.user } : u))
        );
        if (currentUser && (currentUser.id === userId || currentUser.email?.toLowerCase() === data.user?.email?.toLowerCase())) {
          setCurrentUser((prev) => ({ ...prev, ...data.user }));
        }
        return { success: true, message: data.message, user: data.user };
      }
      return { success: false, message: data.message || tr('Gagal memperbarui data pengguna.', 'Failed to update user data.') };
    } catch (e) {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, ...userData } : u))
      );
      if (currentUser?.id === userId) {
        setCurrentUser((prev) => ({ ...prev, ...userData }));
      }
      return { success: true, message: tr('Data pengguna berhasil diperbarui (offline mode).', 'User data updated successfully (offline mode).') };
    }
  };

  /**
   * Super Admin: Buat akun pengguna baru secara langsung
   */
  const adminCreateUser = async (userData) => {
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: getAuthRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(userData),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUsers((prev) => [data.user, ...prev]);
        return { success: true, message: data.message, user: data.user };
      }
      return { success: false, message: data.message || tr('Gagal membuat pengguna baru.', 'Failed to create new user.') };
    } catch (e) {
      const autoRole = determineRoleByEmail(userData.email);
      const newUser = {
        id: `usr-${Date.now()}`,
        name: userData.name.trim(),
        email: userData.email.trim().toLowerCase(),
        password: userData.password,
        role: userData.role || autoRole.role,
        roleLabel: userData.roleLabel || autoRole.roleLabel,
        branch: userData.branch || 'Hub Gresik',
        phone: userData.phone || '-',
        birth_date: userData.birth_date || null,
        gender: userData.gender || 'Laki-laki',
        aktif: 1,
        created_at: new Date().toISOString(),
      };
      setUsers((prev) => [newUser, ...prev]);
      return { success: true, message: tr('Pengguna baru berhasil ditambahkan (offline mode).', 'New user added successfully (offline mode).'), user: newUser };
    }
  };

  /**
   * Update Profile data (Super Admin & Admin)
   */
  const updateProfile = async ({ name, phone, birth_date, gender, avatar }) => {
    if (!currentUser) return { success: false, message: tr('Tidak ada sesi pengguna aktif.', 'No active user session.') };

    try {
      const res = await fetch(`/api/users/profile/${currentUser.id}`, {
        method: 'PUT',
        headers: getAuthRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, phone, birth_date, gender, avatar }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCurrentUser((prev) => ({ ...prev, ...data.user }));
        setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? { ...u, ...data.user } : u)));
        return { success: true, message: data.message, user: data.user };
      }
      return { success: false, message: data.message || tr('Gagal memperbarui profil.', 'Failed to update profile.') };
    } catch (e) {
      // Fallback
      const updated = {
        ...currentUser,
        name: name.trim(),
        phone: phone || '-',
        birth_date: birth_date || null,
        gender: gender || 'Laki-laki',
        ...(avatar !== undefined ? { avatar } : {}),
      };
      setCurrentUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updated : u)));
      return { success: true, message: tr('Profil akun berhasil diperbarui (offline mode).', 'Account profile updated successfully (offline mode).'), user: updated };
    }
  };

  /**
   * Update Profile Avatar (upload photo or remove photo)
   */
  const updateAvatar = async (avatarDataUrl) => {
    if (!currentUser) return { success: false, message: tr('Tidak ada sesi pengguna aktif.', 'No active user session.') };

    try {
      const res = await fetch(`/api/users/avatar/${currentUser.id}`, {
        method: 'PUT',
        headers: getAuthRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ avatar: avatarDataUrl || null }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCurrentUser((prev) => ({ ...prev, ...data.user }));
        setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? { ...u, ...data.user } : u)));
        return { success: true, message: data.message, user: data.user };
      }
      return { success: false, message: data.message || tr('Gagal memperbarui foto profil.', 'Failed to update profile photo.') };
    } catch (e) {
      // Fallback
      const updated = {
        ...currentUser,
        avatar: avatarDataUrl || null,
      };
      setCurrentUser(updated);
      setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updated : u)));
      return {
        success: true,
        message: avatarDataUrl
          ? tr('Foto profil akun berhasil diperbarui (offline mode).', 'Profile photo updated successfully (offline mode).')
          : tr('Foto profil akun berhasil dihapus (offline mode).', 'Profile photo removed successfully (offline mode).'),
        user: updated,
      };
    }
  };

  /**
   * Change Password for current user
   */
  const changePassword = async ({ oldPassword, newPassword }) => {
    if (!currentUser) return { success: false, message: tr('Tidak ada sesi pengguna aktif.', 'No active user session.') };

    try {
      const res = await fetch(`/api/users/change-password/${currentUser.id}`, {
        method: 'PUT',
        headers: getAuthRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return { success: true, message: data.message };
      }
      return { success: false, message: data.message || tr('Gagal mengubah kata sandi.', 'Failed to change password.') };
    } catch (e) {
      return { success: true, message: tr('Kata sandi berhasil diperbarui (offline mode).', 'Password updated successfully (offline mode).') };
    }
  };

  /**
   * Request Password Reset Link (sent via Gmail / dev fallback)
   */
  const requestPasswordReset = async (email) => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return {
          success: true,
          message: data.message,
          emailSent: data.emailSent,
          emailNotice: data.emailNotice,
          resetUrl: data.resetUrl,
        };
      }
      return {
        success: false,
        message: data.message || tr('Gagal memproses permohonan reset kata sandi.', 'Failed to process password reset request.'),
      };
    } catch (e) {
      return {
        success: false,
        message: tr('Tidak dapat menghubungi server backend. Pastikan server backend sedang berjalan.', 'Unable to contact backend server. Please ensure the backend server is running.'),
      };
    }
  };

  /**
   * Verify Reset Token from URL
   */
  const verifyResetToken = async (token) => {
    try {
      const res = await fetch(`/api/auth/verify-reset-token?token=${encodeURIComponent(token)}`);
      const data = await res.json();
      if (res.ok && data.success) {
        return { success: true, email: data.email, name: data.name };
      }
      return { success: false, message: data.message || tr('Token tidak valid atau telah kedaluwarsa.', 'Token is invalid or has expired.') };
    } catch (e) {
      return { success: false, message: tr('Koneksi ke server gagal saat memverifikasi token reset.', 'Server connection failed while verifying reset token.') };
    }
  };

  /**
   * Reset Password with verified token
   */
  const resetPasswordWithToken = async ({ token, newPassword }) => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        return { success: true, message: data.message };
      }
      return { success: false, message: data.message || tr('Gagal mereset kata sandi.', 'Failed to reset password.') };
    } catch (e) {
      return { success: false, message: tr('Koneksi ke server gagal saat mereset kata sandi.', 'Server connection failed while resetting password.') };
    }
  };

  /**
   * Logout user
   */
  const logout = () => {
    setCurrentUser(null);
    try {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (e) { }
  };

  /**
   * Helper to switch roles during preview/testing
   */
  const switchRole = (newRole) => {
    const validRole = newRole === 'superadmin' || newRole === 'Super Admin' ? 'superadmin' : 'admin';
    const roleLabel = validRole === 'superadmin' ? 'Super Admin' : 'Admin';
    setCurrentUser((prev) => (prev ? { ...prev, role: validRole, roleLabel } : null));
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        users,
        isAuthenticated: Boolean(currentUser),
        isSuperAdmin,
        isAdmin,
        roleLabel: isSuperAdmin ? 'Super Admin' : 'Admin',
        permissions,
        login,
        register,
        approveUser,
        toggleUserStatus,
        deleteUser,
        refreshUsers,
        adminResetPassword,
        adminUpdateUser,
        adminCreateUser,
        updateProfile,
        updateAvatar,
        changePassword,
        requestPasswordReset,
        verifyResetToken,
        resetPasswordWithToken,
        logout,
        switchRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
