import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  User,
  Ticket,
  Monitor,
  Calendar,
  Clock,
  FileText,
  Truck,
  Plus,
  Minus,
  Save,
  Camera,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { calculateKubikasi, formatVolume, getWibDateString, getWibTimeString } from '../../utils/formatters';
import TruckVisualizer from '../../components/common/TruckVisualizer';
import { Button, Badge, Card, Input, Select, Modal } from '../../components/ui';

export default function SuratJalanPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const { preOrders, rekapanList, suratJalanList, fetchRekapan, createSuratJalan, materials, armadaList, customers, generateNomorRO, generatePoNumber } = useData();
  const { addToast } = useToast();

  const preOrderState = location.state || {};

  // Check if navigation came specifically from an order action ("Create GI Waybill" / "Buat Surat Jalan GI")
  const isFromCreateGi = Boolean(
    preOrderState.fromCreateGi ||
    preOrderState.fromPreOrder ||
    preOrderState.preOrderId ||
    (preOrderState.customer && preOrderState.nomorRo)
  );

  // List of only APPROVED / SELESAI ROs
  const approvedPos = useMemo(() => {
    return (preOrders || []).filter((po) =>
      ['APPROVED', 'SELESAI', 'SELESAI_KIRIM', 'COMPLETED'].includes(String(po.status || '').toUpperCase())
    );
  }, [preOrders]);

  // Helper for resolving delivery type (Jenis Pengiriman: BORONG / CURAH) from RO
  const normalizeServiceType = (val, po = null) => {
    const candidates = [po?.bentukMuatan, po?.jenisPengiriman, val, po?.jenis];
    for (const cand of candidates) {
      if (!cand) continue;
      const s = String(cand).toUpperCase().trim();
      if (s.includes('BORONG')) return 'BORONG';
      if (s.includes('CURAH')) return 'CURAH';
    }
    if (po) return 'CURAH';
    return '';
  };

  // Helper for resolving material ID from selected RO (supports materialId, materialName, or items)
  const resolveMaterialIdFromPo = (po) => {
    if (!po) return '';
    if (po.materialId) {
      const byId = (materials || []).find((m) => String(m.id) === String(po.materialId));
      if (byId) return byId.id;
    }
    const candidateNames = [];
    if (po.materialName) candidateNames.push(po.materialName);
    const poItems = Array.isArray(po.items) ? po.items : [];
    const isJasaOnly = String(po.jenisRO || '').toUpperCase().includes('JASA ANGKUT SAJA');
    const relevantItems = isJasaOnly
      ? poItems
      : poItems.filter((it) => String(it.itemType || '').toUpperCase() !== 'JASA_ANGKUT');
    for (const it of relevantItems) {
      if (it.materialId) {
        const byItemId = (materials || []).find((m) => String(m.id) === String(it.materialId));
        if (byItemId) return byItemId.id;
      }
      if (it.nama || it.materialNama || it.name) {
        candidateNames.push(it.nama || it.materialNama || it.name);
      }
    }
    for (const rawName of candidateNames) {
      const cleanName = String(rawName || '').trim().toLowerCase();
      if (!cleanName) continue;
      const byName = (materials || []).find((m) => String(m.name || '').trim().toLowerCase() === cleanName);
      if (byName) return byName.id;
    }
    return materials.length > 0 ? materials[0].id : '';
  };

  // Helper for matching customer name robustly across variations (e.g. PT LION WINGS vs LION WINGS, PT)
  const normalizeCustomer = (val) => {
    if (!val) return '';
    return String(val)
      .toUpperCase()
      .replace(/\b(PT\.?|CV\.?|UD\.?|TBK\.?|PERSERO)\b/gi, '')
      .replace(/[^A-Z0-9]/g, '')
      .trim();
  };

  const isCustomerMatch = (custA, custB) => {
    if (!custA || !custB) return false;
    if (custA === custB) return true;
    if (custA.trim().toLowerCase() === custB.trim().toLowerCase()) return true;

    const normA = normalizeCustomer(custA);
    const normB = normalizeCustomer(custB);
    if (normA && normB && normA === normB) return true;

    const masterA = customers.find(
      (c) =>
        c.name === custA ||
        normalizeCustomer(c.name) === normA ||
        (c.alias && normalizeCustomer(c.alias) === normA)
    );
    const masterB = customers.find(
      (c) =>
        c.name === custB ||
        normalizeCustomer(c.name) === normB ||
        (c.alias && normalizeCustomer(c.alias) === normB)
    );

    if (masterA && masterB && masterA.id === masterB.id) return true;
    if (masterA && (masterA.name === custB || normalizeCustomer(masterA.name) === normB || (masterA.alias && normalizeCustomer(masterA.alias) === normB))) return true;
    if (masterB && (masterB.name === custA || normalizeCustomer(masterB.name) === normA || (masterB.alias && normalizeCustomer(masterB.alias) === normA))) return true;

    if (normA.length >= 4 && normB.length >= 4) {
      if (normA.includes(normB) || normB.includes(normA)) return true;
    }

    return false;
  };

  // Customer dropdown list containing master customers plus any customer having an approved RO
  const customerOptions = useMemo(() => {
    const list = [...customers];
    (approvedPos || []).forEach((po) => {
      if (!po.customer) return;
      const exists = list.some((c) => isCustomerMatch(c.name, po.customer));
      if (!exists) {
        list.push({
          id: `cust-po-${po.id}`,
          name: po.customer,
          kodePrefix: po.customer.slice(0, 2).toUpperCase(),
          alias: po.customer,
        });
      }
    });
    return list;
  }, [customers, approvedPos]);

  // Check if navigation came from an unapproved PO
  const navPo = useMemo(() => {
    if (!preOrderState.preOrderId && !preOrderState.nomorPo) return null;
    return (preOrders || []).find(
      (po) => po.id === preOrderState.preOrderId || (po.nomorPo && po.nomorPo === preOrderState.nomorPo)
    );
  }, [preOrders, preOrderState]);

  const isNavPoUnapproved = Boolean(
    navPo && !['APPROVED', 'SELESAI', 'SELESAI_KIRIM', 'COMPLETED'].includes(String(navPo.status || '').toUpperCase())
  );

  // Resolved values when coming from "Create GI Waybill"
  const matchedPo = useMemo(() => {
    if (!isFromCreateGi) return null;
    return (
      approvedPos.find(
        (po) =>
          po.id === preOrderState.preOrderId ||
          po.nomorRO === preOrderState.nomorRO ||
          po.nomorPo === preOrderState.nomorPo
      ) || null
    );
  }, [approvedPos, preOrderState, isFromCreateGi]);

  const getCleanCustomerPo = (po) => {
    const val = po?.nomorPoCustomer || '';
    return val && !String(val).startsWith('RO-') ? val : '';
  };

  const targetCustomer = isFromCreateGi ? (preOrderState.customer || matchedPo?.customer || '') : '';
  const targetPoNumber = isFromCreateGi
    ? (preOrderState.nomorPoCustomer || (preOrderState.nomorPo && !String(preOrderState.nomorPo).startsWith('RO-') ? preOrderState.nomorPo : '') || getCleanCustomerPo(matchedPo))
    : '';
  const targetRoNumber = isFromCreateGi
    ? (preOrderState.nomorRO || preOrderState.nomorRo || matchedPo?.nomorRO || (matchedPo ? (generateNomorRO ? generateNomorRO(matchedPo.customer, preOrders, matchedPo.tanggal, customers) : '') : ''))
    : '';
  const targetPreOrderId = isFromCreateGi ? (preOrderState.preOrderId || matchedPo?.id || '') : '';

  let targetMaterialId = '';
  if (isFromCreateGi) {
    targetMaterialId = preOrderState.materialId || '';
    if (targetMaterialId) {
      const exact = (materials || []).find((m) => String(m.id) === String(targetMaterialId));
      if (exact) targetMaterialId = exact.id;
    }
    if (!targetMaterialId && preOrderState.materialName) {
      const matName = preOrderState.materialName;
      const match = (materials || []).find((m) => String(m.name || '').toLowerCase() === matName.toLowerCase());
      if (match) targetMaterialId = match.id;
    }
    if (!targetMaterialId && matchedPo) {
      targetMaterialId = resolveMaterialIdFromPo(matchedPo);
    }
  }

  // Modal state for locked journal with scheduled GI & clear form confirmation
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [conflictPayload, setConflictPayload] = useState(null);
  const [conflictData, setConflictData] = useState(null);
  const [submittingUnlock, setSubmittingUnlock] = useState(false);
  const [dimensionsUnlocked, setDimensionsUnlocked] = useState(false);
  const [clearFormModalOpen, setClearFormModalOpen] = useState(false);

  // Form state: ALL FIELDS ARE BLANK BY DEFAULT unless user navigated via "Create GI Waybill"
  const [formData, setFormData] = useState(() => {
    const todayStr = getWibDateString();
    if (isFromCreateGi) {
      const timeStr = getWibTimeString();

      return {
        customer: targetCustomer,
        poNumber: targetPoNumber,
        nomorRo: targetRoNumber,
        preOrderId: targetPreOrderId,
        materialId: targetMaterialId,
        jenis: normalizeServiceType(preOrderState.bentukMuatan || preOrderState.jenis, matchedPo),
        tanggalDibuat: todayStr,
        tanggalJadwal: todayStr,
        tanggal: todayStr,
        waktu: timeStr,
        nomorNota: preOrderState.nomorNota || '',
        nomorPolisi: '',
        isPpn: preOrderState.isPpn ?? (matchedPo?.jenisWajibPajak === 'PKP'),
        fotoSuratJalan: null,
        fotoPreview: null,
        defaultPanjangCm: '',
        defaultLebarCm: '',
        defaultTinggiCm: '',
        panjangCm: '',
        lebarCm: '',
        tinggiCm: '',
        koreksiTinggiCm: 0,
      };
    }

    // DIRECT NAVIGATION: ALL FIELDS ARE SET TO BLANK BY DEFAULT
    return {
      customer: '',
      poNumber: '',
      nomorRo: '',
      preOrderId: '',
      materialId: '',
      jenis: '',
      tanggalDibuat: todayStr,
      tanggalJadwal: todayStr,
      tanggal: todayStr,
      waktu: '',
      nomorNota: '',
      nomorPolisi: '',
      isPpn: false,
      fotoSuratJalan: null,
      fotoPreview: null,
      defaultPanjangCm: '',
      defaultLebarCm: '',
      defaultTinggiCm: '',
      panjangCm: '',
      lebarCm: '',
      tinggiCm: '',
      koreksiTinggiCm: 0,
    };
  });

  // Approved POs for the currently selected customer, sorted with newest first
  const customerApprovedPos = useMemo(() => {
    if (!formData.customer) return [];
    return approvedPos
      .filter((po) => isCustomerMatch(po.customer, formData.customer))
      .sort((a, b) => {
        const dateA = a.tanggal || a.approvedAt || '';
        const dateB = b.tanggal || b.approvedAt || '';
        return dateB.localeCompare(dateA) || String(b.id).localeCompare(String(a.id));
      });
  }, [approvedPos, formData.customer, customers]);

  const currentPo = useMemo(() => {
    return approvedPos.find(
      (po) =>
        (formData.preOrderId && String(po.id) === String(formData.preOrderId)) ||
        (formData.nomorRo && (po.nomorRO === formData.nomorRo || po.nomorRo === formData.nomorRo)) ||
        (formData.poNumber && (po.nomorPo === formData.poNumber || po.nomorPoCustomer === formData.poNumber))
    );
  }, [approvedPos, formData.preOrderId, formData.nomorRo, formData.poNumber]);

  useEffect(() => {
    fetchRekapan?.();
  }, [fetchRekapan, formData.preOrderId]);

  const lockedJournalDatesSet = useMemo(() => {
    const targetRoId = currentPo?.id || formData.preOrderId;
    const targetNomorRo = currentPo?.nomorRO || formData.nomorRo;
    if (!targetRoId && !targetNomorRo) return new Set();
    const dates = new Set();
    const lockedJurnalIds = new Set();

    (rekapanList || []).forEach((j) => {
      const sameRo =
        (targetRoId && (String(j.roId) === String(targetRoId) || String(j.preOrderId) === String(targetRoId))) ||
        (targetNomorRo && j.nomorRO === targetNomorRo);
      const isLocked = Boolean(j.isLocked) || String(j.statusLock || '').toUpperCase() === 'LOCKED';
      if (!sameRo || !isLocked) return;

      if (j.id) lockedJurnalIds.add(String(j.id));
      if (j.tanggal) dates.add(String(j.tanggal).slice(0, 10));

      const nestedSjs = j.suratJalanDetails || j.suratJalan || [];
      nestedSjs.forEach((sj) => {
        const d = sj.tanggalGi || sj.tanggalJadwal || sj.tanggal;
        if (d) dates.add(String(d).slice(0, 10));
      });
    });

    (suratJalanList || []).forEach((sj) => {
      if (String(sj.status || '').toUpperCase() === 'DIBATALKAN') return;
      const sameRo =
        (targetRoId && (String(sj.roId) === String(targetRoId) || String(sj.preOrderId) === String(targetRoId))) ||
        (targetNomorRo && (sj.nomorRO === targetNomorRo || sj.nomorRo === targetNomorRo));
      if (!sameRo) return;
      const isSjJurnalLocked =
        String(sj.jurnalStatusLock || '').toUpperCase() === 'LOCKED' ||
        (sj.jurnalId && lockedJurnalIds.has(String(sj.jurnalId)));
      if (!isSjJurnalLocked) return;
      const d = sj.tanggalGi || sj.tanggalJadwal || sj.tanggal;
      if (d) dates.add(String(d).slice(0, 10));
    });

    return dates;
  }, [rekapanList, suratJalanList, currentPo, formData.preOrderId, formData.nomorRo]);

  const [deliveryCalOpen, setDeliveryCalOpen] = useState(false);
  const [deliveryCalMonth, setDeliveryCalMonth] = useState(() => {
    const base = getWibDateString();
    const [y, m] = base.split('-').map(Number);
    return { year: y, month: m - 1 };
  });
  const deliveryCalRef = useRef(null);

  useEffect(() => {
    if (!deliveryCalOpen) return;
    const handleOutside = (e) => {
      if (deliveryCalRef.current && !deliveryCalRef.current.contains(e.target)) {
        setDeliveryCalOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [deliveryCalOpen]);

  useEffect(() => {
    if (formData.tanggalJadwal && /^\d{4}-\d{2}-\d{2}$/.test(formData.tanggalJadwal)) {
      const [y, m] = formData.tanggalJadwal.split('-').map(Number);
      setDeliveryCalMonth({ year: y, month: m - 1 });
    }
  }, [formData.tanggalJadwal]);

  useEffect(() => {
    if (formData.tanggalJadwal && lockedJournalDatesSet.has(formData.tanggalJadwal)) {
      setFormData((prev) => ({ ...prev, tanggalJadwal: '' }));
    }
  }, [formData.tanggalJadwal, lockedJournalDatesSet]);

  const selectableMaterials = useMemo(() => {
    if (!currentPo) return materials;
    const isJasaOnly = String(currentPo.jenisRO || '').toUpperCase().includes('JASA ANGKUT SAJA');
    const poItems = currentPo.items || [];
    if (poItems.length > 0) {
      const relevantItems = isJasaOnly
        ? poItems
        : poItems.filter((it) => (it.itemType || '').toUpperCase() !== 'JASA_ANGKUT');
      const allowedNames = new Set(
        relevantItems.map((it) => (it.nama || it.name || '').toUpperCase().trim()).filter(Boolean)
      );
      if (currentPo.materialName) allowedNames.add(currentPo.materialName.toUpperCase().trim());
      const filtered = materials.filter(
        (m) =>
          allowedNames.has((m.name || '').toUpperCase().trim()) ||
          (currentPo.materialId && String(m.id) === String(currentPo.materialId))
      );
      return filtered.length > 0 ? filtered : materials;
    }
    if (currentPo.materialId || currentPo.materialName) {
      const filtered = materials.filter(
        (m) =>
          String(m.id) === String(currentPo.materialId) ||
          (m.name || '').toUpperCase().trim() === (currentPo.materialName || '').toUpperCase().trim()
      );
      return filtered.length > 0 ? filtered : materials;
    }
    return materials;
  }, [currentPo, materials]);

  // Sync state if location.state changes
  useEffect(() => {
    if (location.state?.fromCreateGi || location.state?.fromPreOrder || location.state?.customer) {
      const selectedCust = location.state.customer || '';
      const rawStatePo = location.state.nomorPoCustomer || location.state.nomorPo || '';
      const targetPo = rawStatePo && !String(rawStatePo).startsWith('RO-') ? rawStatePo : '';
      let targetMat = location.state.materialId;
      if (!targetMat && location.state.materialName) {
        const match = (materials || []).find(
          (m) => String(m.name || '').toLowerCase() === location.state.materialName.toLowerCase()
        );
        if (match) targetMat = match.id;
      }

      const todayStr = getWibDateString();
      const timeStr = getWibTimeString();

      const matchedStatePo = approvedPos.find(
        (po) =>
          (location.state.preOrderId && String(po.id) === String(location.state.preOrderId)) ||
          (location.state.nomorRo && po.nomorRO === location.state.nomorRo) ||
          (location.state.nomorRO && po.nomorRO === location.state.nomorRO) ||
          (location.state.nomorPo && (po.nomorPo === location.state.nomorPo || po.nomorPoCustomer === location.state.nomorPo))
      );

      if (!targetMat && matchedStatePo) {
        targetMat = resolveMaterialIdFromPo(matchedStatePo);
      }

      setFormData((prev) => ({
        ...prev,
        customer: selectedCust,
        poNumber: targetPo || prev.poNumber,
        nomorRo: location.state.nomorRo || location.state.nomorRO || prev.nomorRo,
        preOrderId: location.state.preOrderId || prev.preOrderId,
        materialId: targetMat || prev.materialId,
        jenis: normalizeServiceType(location.state.bentukMuatan || location.state.jenis, matchedStatePo) || prev.jenis,
        tanggalDibuat: todayStr,
        tanggalJadwal: prev.tanggalJadwal || todayStr,
        tanggal: todayStr,
        waktu: prev.waktu || timeStr,
        nomorNota: prev.nomorNota || location.state.nomorNota || '',
        nomorPolisi: prev.nomorPolisi || '',
        isPpn: location.state.isPpn ?? prev.isPpn,
      }));
    }
  }, [location.state, materials, armadaList]);

  // Keep Jenis Pengiriman and Material synchronized with selected RO
  useEffect(() => {
    if (!currentPo) return;
    const resolvedJenis = normalizeServiceType(null, currentPo);
    const resolvedMatId = resolveMaterialIdFromPo(currentPo);
    setFormData((prev) => {
      const nextJenis = resolvedJenis || prev.jenis;
      const nextMat = resolvedMatId || prev.materialId;
      if (nextJenis === prev.jenis && String(nextMat) === String(prev.materialId)) {
        return prev;
      }
      return { ...prev, jenis: nextJenis, materialId: nextMat };
    });
  }, [currentPo, materials]);

  // Customer dropdown change handler: resets Receiver Order so user selects it manually
  const handleCustomerChange = (newCustomer) => {
    if (!newCustomer) {
      setFormData((prev) => ({
        ...prev,
        customer: '',
        poNumber: '',
        nomorRo: '',
        preOrderId: '',
        materialId: '',
        jenis: '',
        isPpn: false,
      }));
      return;
    }

    const matchingPos = approvedPos.filter((po) => isCustomerMatch(po.customer, newCustomer));
    const timeStr = getWibTimeString();
    const todayStr = getWibDateString();

    setFormData((prev) => ({
      ...prev,
      customer: newCustomer,
      poNumber: '',
      nomorRo: '',
      preOrderId: '',
      materialId: '',
      jenis: '',
      isPpn: false,
      tanggalDibuat: todayStr,
      tanggalJadwal: prev.tanggalJadwal || todayStr,
      tanggal: todayStr,
      waktu: prev.waktu || timeStr,
      nomorNota: prev.nomorNota || '',
      nomorPolisi: prev.nomorPolisi || '',
      koreksiTinggiCm: prev.koreksiTinggiCm || 0,
    }));

    if (matchingPos.length === 0) {
      addToast(
        tr(
          `Pelanggan "${newCustomer}" belum memiliki Pesanan Masuk yang disetujui oleh Super Admin.`,
          `Customer "${newCustomer}" does not have an approved Receiver Order from Super Admin yet.`
        ),
        'warning'
      );
    }
  };

  // Pre Order / RO selection handler
  const handlePreOrderChange = (selId) => {
    if (!selId) {
      setFormData((prev) => ({
        ...prev,
        preOrderId: '',
        poNumber: '',
        nomorRo: '',
        materialId: '',
        jenis: '',
      }));
      return;
    }

    const selectedPo = approvedPos.find(
      (po) =>
        String(po.id) === String(selId) ||
        po.nomorRO === selId ||
        po.nomorPo === selId
    );

    if (!selectedPo) return;

    const newMatId = resolveMaterialIdFromPo(selectedPo);
    const resolvedRo = selectedPo.nomorRO || selectedPo.nomorRo || (generateNomorRO ? generateNomorRO(formData.customer || selectedPo.customer, preOrders, selectedPo.tanggal, customers) : '');

    setFormData((prev) => ({
      ...prev,
      preOrderId: selectedPo.id || '',
      poNumber: getCleanCustomerPo(selectedPo),
      nomorRo: resolvedRo,
      materialId: newMatId,
      isPpn: selectedPo.jenisWajibPajak === 'PKP',
      jenis: normalizeServiceType(selectedPo.bentukMuatan || selectedPo.jenis, selectedPo),
    }));
  };

  // Armada dropdown change handler
  const handleArmadaChange = (val) => {
    setDimensionsUnlocked(false);
    if (!val) {
      setFormData((prev) => ({
        ...prev,
        nomorPolisi: '',
        defaultPanjangCm: '',
        defaultLebarCm: '',
        defaultTinggiCm: '',
        panjangCm: '',
        lebarCm: '',
        tinggiCm: '',
        koreksiTinggiCm: 0,
      }));
      return;
    }

    const arm = armadaList.find((a) => a.nopol === val);
    if (arm) {
      setFormData((prev) => ({
        ...prev,
        nomorPolisi: val,
        defaultPanjangCm: arm.panjangCm,
        defaultLebarCm: arm.lebarCm,
        defaultTinggiCm: arm.tinggiCm,
        panjangCm: arm.panjangCm,
        lebarCm: arm.lebarCm,
        tinggiCm: arm.tinggiCm,
        koreksiTinggiCm: 0,
      }));
    } else {
      setFormData((prev) => ({ ...prev, nomorPolisi: val }));
    }
  };

  const kubikasi = useMemo(() => {
    const finalCalc = calculateKubikasi(
      formData.panjangCm,
      formData.lebarCm,
      formData.tinggiCm,
      formData.koreksiTinggiCm
    );
    const defaultCalc = calculateKubikasi(
      formData.defaultPanjangCm !== '' && formData.defaultPanjangCm !== undefined ? formData.defaultPanjangCm : formData.panjangCm,
      formData.defaultLebarCm !== '' && formData.defaultLebarCm !== undefined ? formData.defaultLebarCm : formData.lebarCm,
      formData.defaultTinggiCm !== '' && formData.defaultTinggiCm !== undefined ? formData.defaultTinggiCm : formData.tinggiCm,
      0
    );
    return {
      tinggiHasilKoreksi: finalCalc.tinggiHasilKoreksi,
      volumeDefault: defaultCalc.volumeDefault,
      volumeAkhir: finalCalc.volumeAkhir,
    };
  }, [
    formData.panjangCm,
    formData.lebarCm,
    formData.tinggiCm,
    formData.koreksiTinggiCm,
    formData.defaultPanjangCm,
    formData.defaultLebarCm,
    formData.defaultTinggiCm,
  ]);

  const handleKoreksiChange = (delta) => {
    if (!dimensionsUnlocked || !formData.nomorPolisi) return;
    setFormData((prev) => ({
      ...prev,
      koreksiTinggiCm: (Number(prev.koreksiTinggiCm) || 0) + delta,
    }));
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setFormData((prev) => ({
        ...prev,
        fotoSuratJalan: file.name,
        fotoPreview: URL.createObjectURL(file),
      }));
    }
  };

  const handleConfirmResetFormToBlank = () => {
    const todayStr = getWibDateString();
    setDimensionsUnlocked(false);
    setFormData({
      customer: '',
      poNumber: '',
      nomorRo: '',
      preOrderId: '',
      materialId: '',
      jenis: '',
      tanggalDibuat: todayStr,
      tanggalJadwal: todayStr,
      tanggal: todayStr,
      waktu: '',
      nomorNota: '',
      nomorPolisi: '',
      isPpn: false,
      fotoSuratJalan: null,
      fotoPreview: null,
      defaultPanjangCm: '',
      defaultLebarCm: '',
      defaultTinggiCm: '',
      panjangCm: '',
      lebarCm: '',
      tinggiCm: '',
      koreksiTinggiCm: 0,
    });
    setClearFormModalOpen(false);
    addToast(tr('Formulir dikosongkan.', 'Form cleared.'), 'info');
  };

  const handleResetFormToBlank = () => {
    const hasAnyInput = Boolean(
      formData.customer ||
      formData.preOrderId ||
      formData.poNumber ||
      formData.nomorNota ||
      formData.nomorPolisi ||
      formData.fotoSuratJalan
    );
    if (!hasAnyInput) {
      handleConfirmResetFormToBlank();
      return;
    }
    setClearFormModalOpen(true);
  };

  const handleConfirmScheduledUnlock = async () => {
    if (!conflictPayload) return;
    setSubmittingUnlock(true);
    try {
      const res = await createSuratJalan({
        ...conflictPayload,
        unlockScheduled: true,
      });
      if (res?.success !== false) {
        setUnlockModalOpen(false);
        navigate('/rekapan');
      } else {
        addToast(res?.message || tr('Gagal menerbitkan Surat Jalan', 'Failed to issue Good Issue'), 'error');
      }
    } catch (err) {
      addToast(err?.message || tr('Gagal membuka kunci Jurnal', 'Failed to unlock Journal'), 'error');
    } finally {
      setSubmittingUnlock(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.customer) {
      addToast(tr('Harap pilih Pelanggan terlebih dahulu.', 'Please select a Customer first.'), 'warning');
      return;
    }

    if (!formData.preOrderId && !formData.nomorRo) {
      addToast(tr('Harap pilih Referensi Pesanan Masuk yang valid dan telah disetujui.', 'Please select a valid approved Receiver Order reference.'), 'warning');
      return;
    }

    if (!currentPo || currentPo.status !== 'APPROVED') {
      addToast(tr('Surat Jalan tidak dapat dibuat! Pesanan Masuk belum disetujui oleh Super Admin.', 'Good Issue cannot be created! Receiver Order is not yet approved by Super Admin.'), 'error');
      return;
    }

    if (!formData.materialId) {
      addToast(tr('Harap pilih Jenis Material.', 'Please select a Material type.'), 'warning');
      return;
    }

    const todayStr = getWibDateString();
    const minDeliveryDate = currentPo?.tanggalMulaiKontrak || currentPo?.tanggal || '';

    if (!formData.tanggalJadwal) {
      addToast(tr('Harap isi Tanggal Pengiriman.', 'Please enter the Delivery Date.'), 'warning');
      return;
    }

    if (minDeliveryDate && formData.tanggalJadwal < minDeliveryDate) {
      addToast(
        tr(
          `Tanggal Pengiriman tidak boleh sebelum Tanggal Mulai Kontrak (${minDeliveryDate}).`,
          `Delivery Date cannot be earlier than Contract Start Date (${minDeliveryDate}).`
        ),
        'warning'
      );
      return;
    }

    if (formData.tanggalJadwal > todayStr) {
      addToast(
        tr(
          `Tanggal Pengiriman tidak boleh melebihi tanggal hari ini (${todayStr}).`,
          `Delivery Date cannot exceed today's date (${todayStr}).`
        ),
        'warning'
      );
      return;
    }

    if (lockedJournalDatesSet.has(formData.tanggalJadwal)) {
      addToast(
        tr(
          `Tanggal Pengiriman (${formData.tanggalJadwal}) sudah memiliki Jurnal Terkunci. Pilih tanggal lain.`,
          `Delivery Date (${formData.tanggalJadwal}) already has a Locked Journal. Please choose another date.`
        ),
        'warning'
      );
      return;
    }

    if (!formData.nomorPolisi) {
      addToast(tr('Harap pilih Nomor Polisi Armada.', 'Please select the Fleet Plate Number.'), 'warning');
      return;
    }

    const p = Number(formData.panjangCm) || 0;
    const l = Number(formData.lebarCm) || 0;
    const t = Number(formData.tinggiCm) || 0;
    if (p <= 0 || l <= 0 || t <= 0) {
      addToast(tr('Dimensi bak truk (Panjang, Lebar, Tinggi) wajib diisi dengan benar.', 'Truck bed dimensions (Length, Width, Height) must be entered properly.'), 'warning');
      return;
    }

    const selectedMat = (materials || []).find((m) => String(m.id) === String(formData.materialId));
    const finalRoNumber = currentPo?.nomorRO || currentPo?.nomorRo || formData.nomorRo || (generateNomorRO ? generateNomorRO(formData.customer, preOrders, formData.tanggal, customers) : '');
    const resolvedPo = formData.poNumber || getCleanCustomerPo(currentPo) || null;
    const finalPoNumber = resolvedPo && resolvedPo !== 'MENUNGGU SURAT JALAN PERTAMA' && String(resolvedPo).trim() !== ''
      ? String(resolvedPo).trim().slice(0, 50)
      : null;
    const finalJenis = normalizeServiceType(currentPo?.bentukMuatan || currentPo?.jenis || formData.jenis, currentPo);

    const tglDibuat = formData.tanggalDibuat || todayStr;
    const tglJadwal = formData.tanggalJadwal || tglDibuat;

    const payload = {
      ...formData,
      jenis: finalJenis,
      poNumber: finalPoNumber,
      nomorPoCustomer: finalPoNumber,
      nopol: formData.nomorPolisi,
      nomorRo: finalRoNumber,
      nomorRO: finalRoNumber,
      preOrderId: currentPo?.id,
      material: selectedMat?.name || currentPo?.materialName || 'SIRTU',
      volumeAkhir: kubikasi.volumeAkhir,
      driver: 'Supir Armada Terjadwal',
      tanggalDibuat: tglDibuat,
      tanggalJadwal: tglJadwal,
      tanggalGi: tglJadwal,
      tanggal: tglDibuat,
    };

    try {
      const res = await createSuratJalan(payload);
      if (res?.requiresUnlock) {
        setConflictPayload(payload);
        setConflictData(res.conflictData);
        setUnlockModalOpen(true);
        return;
      }

      if (res?.success !== false) {
        navigate('/rekapan');
      }
    } catch (err) {
      addToast(err?.message || tr('Gagal menerbitkan Surat Jalan.', 'Failed to issue Good Issue.'), 'error');
    }
  };

  return (
    <div className="w-full space-y-5 sm:space-y-6 pb-6 select-none">
      {/* Top Header */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b transition-colors ${isDark ? 'border-[#24282C]' : 'border-slate-200'
        }`}>
        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate('/')}
            title={tr('Kembali ke Dasbor', 'Back to Dashboard')}
          />
          <div>
            <h1 className={`text-base sm:text-lg font-bold tracking-tight flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'
              }`}>
              <span>{tr('Buat Surat Jalan', 'Create Good Issue')}</span>
              <Badge size="xs" variant="primary">{tr('Pencatatan Ritase', 'Trip Recording')}</Badge>
            </h1>
            <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {language === 'en' ? (
                <>Automatic dump truck bed volume calculator L &times; W &times; (H + C) / 1,000,000</>
              ) : (
                <>Kalkulator kubikasi bak dump truck otomatis P &times; L &times; (T + K) / 1.000.000</>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {/* Reset to Blank Form Button */}
          <Button
            size="xs"
            variant="outline"
            icon={RotateCcw}
            onClick={handleResetFormToBlank}
            title={tr('Kosongkan Semua Isian', 'Clear All Fields')}
          >
            {tr('Kosongkan Formulir', 'Clear Form')}
          </Button>

          {/* PPN Toggle Switch matching screenshot */}
          <div className={`flex items-center gap-2 border px-3 py-1.5 rounded-md transition-colors ${isDark ? 'bg-[#131517] border-[#24282C]' : 'bg-white border-slate-300 shadow-2xs'
            }`}>
            <span className={`text-[11px] font-mono font-medium ${isDark ? 'text-neutral-300' : 'text-slate-700'
              }`}>{tr('Format PPN:', 'VAT Format:')}</span>
            <button
              type="button"
              onClick={() => setFormData({ ...formData, isPpn: !formData.isPpn })}
              className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${formData.isPpn ? 'bg-[#F4511E]' : isDark ? 'bg-[#2A2E33]' : 'bg-slate-300'
                }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${formData.isPpn ? 'translate-x-4' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Banner Informasi Asal Pre Order / Auto-Populated vs Blank Notification */}
      {isNavPoUnapproved && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono shadow-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              {language === 'en' ? (
                <>Receiver Order <strong>{navPo?.customer || formData.customer}</strong> ({navPo?.nomorRO || navPo?.id || 'DRAFT'}) is still in <strong>PENDING APPROVAL</strong> status from Super Admin. Good Issue cannot be issued!</>
              ) : (
                <>Pesanan Masuk <strong>{navPo?.customer || formData.customer}</strong> ({navPo?.nomorRO || navPo?.id || 'DRAF'}) masih berstatus <strong>MENUNGGU PERSETUJUAN</strong> Super Admin. Surat Jalan tidak dapat diterbitkan!</>
              )}
            </span>
          </div>
        </div>
      )}

      {isFromCreateGi && !isNavPoUnapproved && (
        <div className="p-3 rounded-xl bg-orange-500/10 border border-[#F4511E]/40 text-[#F4511E] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#F4511E] shrink-0" />
            <span>
              {language === 'en' ? (
                <>Auto-populated from Receiver Order: <strong>{formData.customer}</strong> &bull; [{formData.nomorRo || 'RO'}] &bull; PO No.: <strong>{formData.poNumber || 'No PO (Optional)'}</strong></>
              ) : (
                <>Data terisi otomatis dari Pesanan Masuk: <strong>{formData.customer}</strong> &bull; [{formData.nomorRo || 'Pesanan'}] &bull; No. PO: <strong>{formData.poNumber || 'Tanpa PO (Opsional)'}</strong></>
              )}
            </span>
          </div>
          <span className="text-[11px] text-neutral-400 font-sans hidden sm:inline">
            {tr('Semua kolom terisi otomatis', 'All fields auto-populated')} &bull; {tr('Siap diterbitkan', 'Ready to issue')}
          </span>
        </div>
      )}

      {!isFromCreateGi && (
        <div className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono shadow-sm transition-colors ${isDark ? 'bg-[#14171A] border-[#262A2E] text-neutral-400' : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}>
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#F4511E] shrink-0" />
            <span>
              {language === 'en' ? (
                <>Blank Default Good Issue Form. Please select an approved Customer &amp; PO, or create directly via the <strong>&ldquo;Create Good Issue&rdquo;</strong> button on the Receiver Order page.</>
              ) : (
                <>Formulir Surat Jalan Bawaan Kosong. Silakan pilih Pelanggan &amp; PO yang telah disetujui, atau buat langsung melalui tombol <strong>&ldquo;Buat Surat Jalan&rdquo;</strong> di halaman Pesanan Masuk.</>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Main 2-Column Responsive Layout (Bounded Grid for Clean Sticky Behavior) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Form Column (7 cols) - Replicating Screenshot 1 */}
        <div className="lg:col-span-7">
          <Card className="p-4 sm:p-5">
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Field 1: Pilih Customer */}
              <Select
                label={tr('Pilih Pelanggan', 'Select Customer')}
                icon={User}
                required
                searchPlaceholder={tr('Cari nama atau kode pelanggan...', 'Search customer name or code...')}
                value={formData.customer}
                onChange={(e) => handleCustomerChange(e.target.value)}
              >
                <option value="">{tr('-- Pilih Pelanggan --', '-- Select Customer --')}</option>
                {customerOptions.map((c) => (
                  <option key={c.id || c.name} value={c.name}>
                    {c.kodePrefix ? `${c.kodePrefix} - ` : ''}{c.name}
                  </option>
                ))}
                {!customerOptions.some((c) => c.name === formData.customer) && formData.customer && (
                  <option value={formData.customer}>{formData.customer}</option>
                )}
              </Select>

              {/* Field 2: Referensi Pre Order / RO (Wajib Berstatus APPROVED) */}
              <div className="space-y-1">
                <Select
                  label={tr('Referensi Pesanan Masuk (Wajib Disetujui)', 'Receiver Order Reference (Must Be Approved)')}
                  icon={Ticket}
                  required
                  searchPlaceholder={tr('Cari nomor pesanan, PO, atau material...', 'Search order number, PO, or material...')}
                  value={formData.preOrderId}
                  onChange={(e) => handlePreOrderChange(e.target.value)}
                >
                  {!formData.customer ? (
                    <option value="">{tr('-- Pilih Pelanggan Terlebih Dahulu --', '-- Select Customer First --')}</option>
                  ) : customerApprovedPos.length === 0 ? (
                    <option value="" disabled>
                      {tr('-- Belum ada Pesanan Masuk disetujui untuk pelanggan ini --', '-- No approved Receiver Order for this customer yet --')}
                    </option>
                  ) : (
                    <>
                      <option value="">{tr('-- Pilih Referensi Pesanan Masuk --', '-- Select Receiver Order Reference --')}</option>
                      {customerApprovedPos.map((po) => {
                        const roLabel = po.nomorRO || po.nomorRo || (generateNomorRO ? generateNomorRO(po.customer, preOrders, po.tanggal, customers) : `RO-${po.id}`);
                        const poDisplay = po.nomorPo || po.nomorPoCustomer;
                        return (
                          <option key={po.id} value={po.id}>
                            [{roLabel}] {poDisplay ? `• PO: ${poDisplay}` : tr('• Tanpa PO (Opsional)', '• No PO (Optional)')} - {po.customer} ({po.materialName || 'Material'})
                          </option>
                        );
                      })}
                    </>
                  )}
                </Select>
                {formData.customer && customerApprovedPos.length > 0 && formData.preOrderId && (
                  <p className="text-[11px] text-emerald-400 font-mono flex items-center gap-1.5 pt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                    <span>{tr('Pesanan Masuk terverifikasi', 'Receiver Order verified')} &bull; {tr('Disetujui oleh Super Admin.', 'Approved by Super Admin.')}</span>
                  </p>
                )}
                {formData.customer && customerApprovedPos.length === 0 && (
                  <p className="text-[11px] text-amber-400 font-mono flex items-center gap-1.5 pt-0.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{tr('Pelanggan ini belum memiliki Pesanan Masuk yang disetujui Super Admin.', 'This customer does not have a Receiver Order approved by Super Admin yet.')}</span>
                  </p>
                )}
              </div>

              {/* Field 3: Nomor PO Customer (Manual Input by Admin) */}
              <div>
                <Input
                  label={tr('Nomor PO Pelanggan', 'Customer PO Number')}
                  icon={Ticket}
                  placeholder={
                    formData.customer
                      ? tr('Masukkan Nomor PO dari Pelanggan (contoh: PO-CUST-001)', 'Enter Customer PO Number (e.g. PO-CUST-001)')
                      : tr('Pilih Pelanggan & Pesanan Masuk terlebih dahulu', 'Select Customer & Receiver Order first')
                  }
                  value={formData.poNumber || ''}
                  onChange={(e) => setFormData({ ...formData, poNumber: e.target.value.slice(0, 50) })}
                  helperText={tr('Nomor pesanan pembelian unik dari pelanggan (diisi manual oleh Admin)', 'Unique Purchase Order number from customer (manually entered by Admin)')}
                  className="font-mono font-bold"
                />
              </div>

              {/* Field 4: Nomor RO (Disabled, Terkunci Sesuai Pre Order Terpilih) */}
              <div>
                <Input
                  label={tr('Nomor Pesanan (Terkunci Sesuai Kontrak Terpilih)', 'Order Number (Locked to Selected Contract)')}
                  icon={Ticket}
                  disabled
                  readOnly
                  placeholder={
                    formData.customer
                      ? tr('Pilih Pesanan Masuk di atas untuk menampilkan Nomor Pesanan', 'Select Receiver Order above to display Order Number')
                      : tr('Pilih Pelanggan & Pesanan Masuk terlebih dahulu', 'Select Customer & Receiver Order first')
                  }
                  value={formData.nomorRo}
                  helperText={
                    formData.nomorRo
                      ? tr('Nomor Pesanan terkunci dari Pesanan Masuk yang disetujui.', 'Order number is locked from the selected approved Receiver Order.')
                      : formData.customer
                        ? tr('Pilih Pesanan Masuk di atas untuk memuat Nomor Pesanan', 'Select Receiver Order above to load Order Number')
                        : tr('Pilih Pelanggan & Pesanan Masuk terlebih dahulu untuk memuat Nomor Pesanan', 'Select Customer & Receiver Order first to load Order Number')
                  }
                  className="font-mono font-bold text-[#F4511E] cursor-not-allowed select-all"
                />
              </div>

              {/* Row 4: Material & Jenis */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Select
                    label={tr('Material', 'Material')}
                    icon={Lock}
                    required
                    disabled={true}
                    hideArrow={true}
                    value={formData.materialId}
                    onChange={(e) => setFormData({ ...formData, materialId: e.target.value })}
                    title={tr('Material dikunci otomatis sesuai kontrak Pesanan Masuk terpilih', 'Material is automatically locked according to the selected Receiver Order contract')}
                    className="cursor-not-allowed opacity-80"
                  >
                    {!currentPo || !formData.materialId ? (
                      <option value="">{tr('-- Terkunci Sesuai Kontrak Terpilih --', '-- Locked to Selected Contract --')}</option>
                    ) : (
                      selectableMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.satuan}) - PPH {m.pphRate}%
                        </option>
                      ))
                    )}
                  </Select>
                  <p className="text-[11px] text-neutral-400 font-mono flex items-center gap-1.5 pt-0.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      {currentPo && formData.materialId
                        ? tr(
                          `Terkunci: ${(materials || []).find((m) => String(m.id) === String(formData.materialId))?.name || currentPo.materialName || '-'} (sesuai kontrak)`,
                          `Locked: ${(materials || []).find((m) => String(m.id) === String(formData.materialId))?.name || currentPo.materialName || '-'} (per contract)`
                        )
                        : tr('Otomatis terkunci sesuai material Pesanan Masuk', 'Automatically locked per Receiver Order material')}
                    </span>
                  </p>
                </div>

                <div className="space-y-1">
                  <Select
                    label={tr('Jenis Pengiriman', 'Delivery Type')}
                    icon={Lock}
                    required
                    disabled={true}
                    hideArrow={true}
                    value={formData.jenis}
                    onChange={(e) => setFormData({ ...formData, jenis: e.target.value })}
                    title={tr('Jenis Pengiriman dikunci otomatis sesuai kontrak Pesanan Masuk', 'Delivery Type is automatically locked according to the Receiver Order contract')}
                    className="cursor-not-allowed opacity-80"
                  >
                    {!formData.jenis ? (
                      <option value="">{tr('-- Terkunci Sesuai Kontrak Terpilih --', '-- Locked to Selected Contract --')}</option>
                    ) : (
                      <>
                        <option value="BORONG">{tr('BORONG', 'Lump Sum')}</option>
                        <option value="CURAH">{tr('CURAH', 'Bulk')}</option>
                        {!['BORONG', 'CURAH'].includes(formData.jenis) && (
                          <option value={formData.jenis}>{formData.jenis}</option>
                        )}
                      </>
                    )}
                  </Select>
                  <p className="text-[11px] text-neutral-400 font-mono flex items-center gap-1.5 pt-0.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      {formData.jenis
                        ? tr(
                          `Terkunci: ${formData.jenis} (sesuai kontrak)`,
                          `Locked: ${formData.jenis === 'BORONG' ? 'Lump Sum' : formData.jenis === 'CURAH' ? 'Bulk' : formData.jenis} (per contract)`
                        )
                        : tr('Otomatis terkunci sesuai kontrak Pesanan Masuk', 'Automatically locked per Receiver Order contract')}
                    </span>
                  </p>
                </div>
              </div>

              {/* Row 5: Tanggal Pengiriman & Waktu Muat (Input Sistem terintegrasi) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(() => {
                  const minDate = currentPo?.tanggalMulaiKontrak || currentPo?.tanggal || '';
                  const maxDate = getWibDateString();
                  const isSelectedDateLocked = Boolean(
                    formData.tanggalJadwal && lockedJournalDatesSet.has(formData.tanggalJadwal)
                  );
                  const monthNames = language === 'en'
                    ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
                    : ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
                  const dayLabels = language === 'en'
                    ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
                    : ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
                  const firstDayOfWeek = new Date(deliveryCalMonth.year, deliveryCalMonth.month, 1).getDay();
                  const daysInMonth = new Date(deliveryCalMonth.year, deliveryCalMonth.month + 1, 0).getDate();
                  const prevMonthDays = new Date(deliveryCalMonth.year, deliveryCalMonth.month, 0).getDate();
                  const pad2 = (n) => String(n).padStart(2, '0');
                  const calendarCells = [];
                  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
                    const prevM = deliveryCalMonth.month === 0 ? 11 : deliveryCalMonth.month - 1;
                    const prevY = deliveryCalMonth.month === 0 ? deliveryCalMonth.year - 1 : deliveryCalMonth.year;
                    const d = prevMonthDays - i;
                    calendarCells.push({
                      day: d,
                      inCurrentMonth: false,
                      dateStr: `${prevY}-${pad2(prevM + 1)}-${pad2(d)}`,
                    });
                  }
                  for (let d = 1; d <= daysInMonth; d++) {
                    calendarCells.push({
                      day: d,
                      inCurrentMonth: true,
                      dateStr: `${deliveryCalMonth.year}-${pad2(deliveryCalMonth.month + 1)}-${pad2(d)}`,
                    });
                  }
                  const remainingCells = 42 - calendarCells.length;
                  for (let d = 1; d <= remainingCells; d++) {
                    const nextM = deliveryCalMonth.month === 11 ? 0 : deliveryCalMonth.month + 1;
                    const nextY = deliveryCalMonth.month === 11 ? deliveryCalMonth.year + 1 : deliveryCalMonth.year;
                    calendarCells.push({
                      day: d,
                      inCurrentMonth: false,
                      dateStr: `${nextY}-${pad2(nextM + 1)}-${pad2(d)}`,
                    });
                  }
                  const isTodayDisabled = (minDate && maxDate < minDate) || lockedJournalDatesSet.has(maxDate);

                  return (
                    <div className="relative" ref={deliveryCalRef}>
                      <Input
                        label={tr('Tanggal Pengiriman', 'Delivery Date')}
                        icon={Calendar}
                        type="text"
                        readOnly
                        required
                        placeholder={tr('Pilih tanggal pengiriman...', 'Select delivery date...')}
                        value={formData.tanggalJadwal}
                        onClick={() => setDeliveryCalOpen((prev) => !prev)}
                        className="cursor-pointer font-mono"
                        rightElement={
                          <button
                            type="button"
                            onClick={() => setDeliveryCalOpen((prev) => !prev)}
                            className="p-1 rounded hover:bg-white/10 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                            title={tr('Buka Kalender', 'Open Calendar')}
                          >
                            <Calendar className="w-4 h-4" />
                          </button>
                        }
                        error={
                          isSelectedDateLocked
                            ? tr(
                                `Jurnal untuk tanggal ${formData.tanggalJadwal} sudah terkunci. Pilih tanggal lain.`,
                                `Journal for ${formData.tanggalJadwal} is already locked. Please choose another date.`
                              )
                            : undefined
                        }
                        helperText={
                          !isSelectedDateLocked
                            ? minDate
                              ? tr(
                                  `Rentang tanggal valid: ${minDate} s/d ${maxDate}`,
                                  `Valid date range: ${minDate} to ${maxDate}`
                                )
                              : tr(
                                  `Maksimal tanggal hari ini (${maxDate})`,
                                  `Maximum date is today (${maxDate})`
                                )
                            : undefined
                        }
                      />

                      {deliveryCalOpen && (
                        <div className="absolute left-0 top-full mt-1.5 z-50 w-[264px] p-3 rounded-md bg-[#2B2B2B] border border-[#454545] shadow-2xl select-none">
                          <div className="flex items-center justify-between mb-3 px-1">
                            <span className="text-xs font-semibold text-white inline-flex items-center gap-1">
                              {monthNames[deliveryCalMonth.month]} {deliveryCalMonth.year}
                              <span className="text-[10px] text-neutral-300">&#9662;</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setDeliveryCalMonth((prev) =>
                                    prev.month === 0
                                      ? { year: prev.year - 1, month: 11 }
                                      : { year: prev.year, month: prev.month - 1 }
                                  )
                                }
                                className="p-1 rounded hover:bg-white/10 text-neutral-300 hover:text-white cursor-pointer"
                                title={tr('Bulan Sebelumnya', 'Previous Month')}
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeliveryCalMonth((prev) =>
                                    prev.month === 11
                                      ? { year: prev.year + 1, month: 0 }
                                      : { year: prev.year, month: prev.month + 1 }
                                  )
                                }
                                className="p-1 rounded hover:bg-white/10 text-neutral-300 hover:text-white cursor-pointer"
                                title={tr('Bulan Berikutnya', 'Next Month')}
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-7 gap-0.5 text-center mb-1.5">
                            {dayLabels.map((d) => (
                              <div key={d} className="text-[11px] font-medium text-neutral-200 py-0.5">
                                {d}
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-7 gap-0.5">
                            {calendarCells.map(({ day, inCurrentMonth, dateStr }) => {
                              const isOutOfRange = (minDate && dateStr < minDate) || dateStr > maxDate;
                              const isLockedDate = lockedJournalDatesSet.has(dateStr);
                              const isDisabled = isOutOfRange || isLockedDate;
                              const isSelected = formData.tanggalJadwal === dateStr;
                              const isToday = dateStr === maxDate;

                              return (
                                <button
                                  key={dateStr}
                                  type="button"
                                  disabled={isDisabled}
                                  title={
                                    isLockedDate
                                      ? tr(
                                          'Tanggal ini memiliki Jurnal Terkunci. Buka kunci Jurnal untuk mengaktifkan.',
                                          'This date has a Locked Journal. Unlock the Journal to enable it.'
                                        )
                                      : isOutOfRange
                                      ? tr('Di luar rentang tanggal kontrak/hari ini', 'Outside contract/today date range')
                                      : dateStr
                                  }
                                  onClick={() => {
                                    if (isDisabled) return;
                                    setFormData({ ...formData, tanggalJadwal: dateStr });
                                    setDeliveryCalOpen(false);
                                  }}
                                  className={`h-8 w-8 mx-auto rounded-xs text-xs flex items-center justify-center transition-colors ${
                                    isSelected
                                      ? 'bg-[#90CAF9] text-[#111111] font-semibold cursor-pointer'
                                      : isDisabled
                                      ? 'text-neutral-500/55 cursor-not-allowed'
                                      : isToday
                                      ? 'border border-neutral-400 text-white font-medium hover:bg-white/10 cursor-pointer'
                                      : inCurrentMonth
                                      ? 'text-white hover:bg-white/10 cursor-pointer'
                                      : 'text-neutral-400 hover:bg-white/10 cursor-pointer'
                                  }`}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-2.5 pt-2 flex items-center justify-between px-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setFormData({ ...formData, tanggalJadwal: '' });
                                setDeliveryCalOpen(false);
                              }}
                              className="text-[#60A5FA] hover:text-[#93C5FD] font-medium cursor-pointer"
                            >
                              {tr('Hapus', 'Clear')}
                            </button>
                            <button
                              type="button"
                              disabled={isTodayDisabled}
                              onClick={() => {
                                if (isTodayDisabled) return;
                                setFormData({ ...formData, tanggalJadwal: maxDate });
                                setDeliveryCalOpen(false);
                              }}
                              className={`font-medium ${
                                isTodayDisabled
                                  ? 'text-neutral-500 cursor-not-allowed'
                                  : 'text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer'
                              }`}
                            >
                              {tr('Hari Ini', 'Today')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <Input
                  label={tr('Waktu Muat', 'Loading Time')}
                  icon={Clock}
                  type="time"
                  value={formData.waktu}
                  onChange={(e) => setFormData({ ...formData, waktu: e.target.value })}
                  helperText={tr(
                    `Tanggal input sistem: ${formData.tanggalDibuat || getWibDateString()}`,
                    `System entry date: ${formData.tanggalDibuat || getWibDateString()}`
                  )}
                />
              </div>

              {/* Row 6: Nomor Nota & Nomor Polisi */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label={tr('Nomor Nota Pengambilan (Opsional)', 'Pickup Note Number (Optional)')}
                  icon={FileText}
                  placeholder={tr('Opsional (contoh: NT-88921)', 'Optional (e.g. NT-88921)')}
                  helperText={tr('Kosongkan jika tidak ada nota pengambilan dari lokasi muat', 'Leave blank if there is no pickup note from the loading site')}
                  value={formData.nomorNota}
                  onChange={(e) => setFormData({ ...formData, nomorNota: e.target.value })}
                  className="font-mono"
                />

                <Select
                  label={tr('Nomor Polisi Armada', 'Fleet Plate Number')}
                  icon={Truck}
                  required
                  searchPlaceholder={tr('Cari nopol atau tipe armada...', 'Search plate number or fleet type...')}
                  value={formData.nomorPolisi}
                  onChange={(e) => handleArmadaChange(e.target.value)}
                  className="font-mono font-bold"
                >
                  <option value="">{tr('-- Pilih Armada / Nopol --', '-- Select Fleet / Plate No. --')}</option>
                  {armadaList.map((a) => (
                    <option key={a.id} value={a.nopol}>
                      {a.nopol} ({a.merk} - {a.kapasitas} m³)
                    </option>
                  ))}
                </Select>
              </div>

              {/* TRUCK DIMENSIONS SECTION */}
              <div className="pt-3 border-t border-[#24282C] space-y-3">
                {/* Dimension Lock / Unlock Toggle */}
                <div className="flex items-center justify-between p-2.5 rounded-md bg-[#181B1E] border border-[#2B3036]">
                  <div className="flex items-center gap-2 text-xs">
                    {dimensionsUnlocked && formData.nomorPolisi ? (
                      <Unlock className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    )}
                    <div>
                      <span className="font-semibold text-neutral-200 block">
                        {tr('Koreksi Dimensi Armada', 'Fleet Dimension Correction')}
                      </span>
                      <span className="text-[10px] text-neutral-400">
                        {!formData.nomorPolisi
                          ? tr('Pilih armada terlebih dahulu untuk mengaktifkan koreksi', 'Select fleet first to enable correction')
                          : dimensionsUnlocked
                            ? tr('Terbuka — ubah P, L, T atau Koreksi Tinggi untuk menghitung ulang Kubikasi Akhir', 'Unlocked — adjust L, W, H or Height Correction to recalculate Final Volume')
                            : tr('Terkunci — aktifkan sakelar untuk mengoreksi dimensi armada', 'Locked — enable toggle to correct fleet dimensions')}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dimensionsUnlocked && Boolean(formData.nomorPolisi)}
                    disabled={!formData.nomorPolisi}
                    onClick={() => setDimensionsUnlocked((prev) => !prev)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none ${!formData.nomorPolisi
                      ? 'bg-[#262A30] opacity-40 cursor-not-allowed'
                      : dimensionsUnlocked
                        ? 'bg-[#F4511E] cursor-pointer'
                        : 'bg-[#323840] cursor-pointer'
                      }`}
                    title={dimensionsUnlocked ? tr('Kunci koreksi dimensi', 'Lock dimension correction') : tr('Buka kunci koreksi dimensi', 'Unlock dimension correction')}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${dimensionsUnlocked && formData.nomorPolisi ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                    />
                  </button>
                </div>

                {/* Koreksi Tinggi Stepper */}
                <div className={`flex items-center justify-between p-2.5 rounded-md bg-[#181B1E] border border-[#2B3036] ${!dimensionsUnlocked || !formData.nomorPolisi ? 'opacity-60' : ''}`}>
                  <div className="text-xs text-neutral-300 font-medium flex items-center">
                    <span>{tr('Koreksi Tinggi (K):', 'Height Correction (C):')}</span>
                    <input
                      type="number"
                      placeholder="0"
                      disabled={!dimensionsUnlocked || !formData.nomorPolisi}
                      value={formData.koreksiTinggiCm === 0 ? '' : formData.koreksiTinggiCm}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          koreksiTinggiCm: e.target.value === '' ? 0 : Number(e.target.value),
                        }))
                      }
                      style={{
                        width: `${Math.max(1, String(formData.koreksiTinggiCm === 0 ? 0 : formData.koreksiTinggiCm).length)}ch`,
                      }}
                      className="ml-1.5 p-0 bg-transparent border-none text-white placeholder:text-white font-mono font-bold text-xs text-center focus:outline-none disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="text-white font-mono font-bold ml-1">cm</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="xs"
                      variant="secondary"
                      icon={Minus}
                      disabled={!dimensionsUnlocked || !formData.nomorPolisi}
                      onClick={() => handleKoreksiChange(-5)}
                      title={tr('Kurangi 5 cm', 'Decrease by 5 cm')}
                    />
                    <Button
                      size="xs"
                      variant="secondary"
                      icon={Plus}
                      disabled={!dimensionsUnlocked || !formData.nomorPolisi}
                      onClick={() => handleKoreksiChange(5)}
                      title={tr('Tambah 5 cm', 'Increase by 5 cm')}
                    />
                  </div>
                </div>

                {/* Tinggi Hasil Koreksi (TK) Header */}
                <div className="text-xs font-semibold text-neutral-300 flex items-center justify-between">
                  <span>{tr('Tinggi Hasil Koreksi (TK):', 'Corrected Height (CH):')}</span>
                  <span className="text-[#F4511E] font-mono font-bold text-sm">
                    {kubikasi.tinggiHasilKoreksi} cm
                  </span>
                </div>

                {/* 3 Dimension Inputs: P, L, T */}
                <div className="grid grid-cols-3 gap-2">
                  <div className={`bg-[#181B1E] border border-[#2B3036] rounded-md p-2 text-center ${!dimensionsUnlocked || !formData.nomorPolisi ? 'opacity-65' : ''}`}>
                    <span className="block text-[10px] text-neutral-400 mb-0.5">{tr('Panjang (P) *', 'Length (L) *')}</span>
                    <div className="flex items-center justify-center gap-1 font-mono font-bold text-neutral-100 text-sm">
                      <input
                        type="number"
                        placeholder="0"
                        disabled={!dimensionsUnlocked || !formData.nomorPolisi}
                        value={formData.panjangCm === '' ? '' : formData.panjangCm}
                        onFocus={(e) => {
                          if (e.target.value === '0') e.target.select();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                          setFormData({ ...formData, panjangCm: clean });
                        }}
                        className="w-16 bg-transparent text-center focus:outline-none border-b border-[#3E454D] focus:border-[#F4511E] disabled:cursor-not-allowed"
                      />
                      <span className="text-[10px] text-neutral-500 font-normal">cm</span>
                    </div>
                  </div>

                  <div className={`bg-[#181B1E] border border-[#2B3036] rounded-md p-2 text-center ${!dimensionsUnlocked || !formData.nomorPolisi ? 'opacity-65' : ''}`}>
                    <span className="block text-[10px] text-neutral-400 mb-0.5">{tr('Lebar (L) *', 'Width (W) *')}</span>
                    <div className="flex items-center justify-center gap-1 font-mono font-bold text-neutral-100 text-sm">
                      <input
                        type="number"
                        placeholder="0"
                        disabled={!dimensionsUnlocked || !formData.nomorPolisi}
                        value={formData.lebarCm === '' ? '' : formData.lebarCm}
                        onFocus={(e) => {
                          if (e.target.value === '0') e.target.select();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                          setFormData({ ...formData, lebarCm: clean });
                        }}
                        className="w-16 bg-transparent text-center focus:outline-none border-b border-[#3E454D] focus:border-[#F4511E] disabled:cursor-not-allowed"
                      />
                      <span className="text-[10px] text-neutral-500 font-normal">cm</span>
                    </div>
                  </div>

                  <div className={`bg-[#181B1E] border border-[#2B3036] rounded-md p-2 text-center ${!dimensionsUnlocked || !formData.nomorPolisi ? 'opacity-65' : ''}`}>
                    <span className="block text-[10px] text-neutral-400 mb-0.5">{tr('Tinggi (T) *', 'Height (H) *')}</span>
                    <div className="flex items-center justify-center gap-1 font-mono font-bold text-neutral-100 text-sm">
                      <input
                        type="number"
                        placeholder="0"
                        disabled={!dimensionsUnlocked || !formData.nomorPolisi}
                        value={formData.tinggiCm === '' ? '' : formData.tinggiCm}
                        onFocus={(e) => {
                          if (e.target.value === '0') e.target.select();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const clean = raw === '' ? '' : raw.replace(/^0+(?=\d)/, '');
                          setFormData({ ...formData, tinggiCm: clean });
                        }}
                        className="w-16 bg-transparent text-center focus:outline-none border-b border-[#3E454D] focus:border-[#F4511E] disabled:cursor-not-allowed"
                      />
                      <span className="text-[10px] text-neutral-500 font-normal">cm</span>
                    </div>
                  </div>
                </div>

                {/* Results: Kubikasi Default & Akhir */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className={`border rounded-md p-2.5 transition-colors ${isDark ? 'bg-[#181B1E] border-[#2B3036]' : 'bg-slate-50 border-slate-200'
                    }`}>
                    <span className={`block text-[10px] mb-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>{tr('Kubikasi Bawaan', 'Default Volume')}</span>
                    <div className={`text-base font-bold font-mono ${isDark ? 'text-neutral-300' : 'text-slate-800'}`}>
                      {kubikasi.volumeDefault} <span className={`text-[10px] font-normal ${isDark ? 'text-neutral-500' : 'text-slate-500'}`}>m³</span>
                    </div>
                  </div>

                  <div className={`border rounded-md p-2.5 transition-colors ${isDark ? 'bg-[#1C1511] border-[#F4511E]/40' : 'bg-orange-50/70 border-orange-200'
                    }`}>
                    <span className={`block text-[10px] mb-0.5 font-medium ${isDark ? 'text-orange-400' : 'text-orange-600'}`}>{tr('Kubikasi Akhir', 'Final Volume')}</span>
                    <div className="text-base font-bold font-mono text-[#F4511E]">
                      {kubikasi.volumeAkhir} <span className={`text-[10px] font-normal ${isDark ? 'text-orange-400' : 'text-orange-600'}`}>m³</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Upload Foto Surat Jalan */}
              <div className="pt-2">
                <label className={`block text-[11px] font-medium mb-1 flex items-center gap-1 ${isDark ? 'text-neutral-400' : 'text-slate-600'
                  }`}>
                  <Camera className={`w-3.5 h-3.5 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`} />
                  {tr('Foto Bukti Fisik Surat Jalan', 'Physical Good Issue Photo Proof')}
                </label>
                <div className={`border border-dashed hover:border-[#F4511E] rounded-md p-3 text-center cursor-pointer transition-colors ${isDark ? 'border-[#333940] bg-[#101214]' : 'border-slate-300 bg-slate-50'
                  }`}>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    id="foto-sj-input"
                    onChange={handlePhotoUpload}
                  />
                  <label htmlFor="foto-sj-input" className="cursor-pointer block text-xs">
                    {formData.fotoPreview ? (
                      <div className="flex items-center justify-center gap-3">
                        <img
                          src={formData.fotoPreview}
                          alt={tr('Bukti Surat Jalan', 'Good Issue Proof')}
                          className={`w-12 h-12 object-cover rounded border ${isDark ? 'border-[#333]' : 'border-slate-300'}`}
                        />
                        <div className="text-left font-mono text-xs">
                          <span className="text-emerald-500 font-bold block">✓ {formData.fotoSuratJalan}</span>
                          <span className={`text-[10px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>{tr('Klik untuk mengganti berkas', 'Click to replace file')}</span>
                        </div>
                      </div>
                    ) : (
                      <span className={isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-500 hover:text-slate-800'}>
                        {tr('Ambil Foto / Unggah Bukti Fisik Surat Jalan', 'Take Photo / Upload Physical Good Issue Proof')}
                      </span>
                    )}
                  </label>
                </div>
              </div>
            </form>
          </Card>
        </div>

        {/* Right Column (5 cols) - Technical Blueprint & Dispatch Summary (Follows page scroll, adjusts alongside left form) */}
        <div className="lg:col-span-5 relative">
          <div className="lg:sticky lg:top-4 space-y-3">
            <TruckVisualizer
              panjangCm={Number(formData.panjangCm) || 0}
              lebarCm={Number(formData.lebarCm) || 0}
              tinggiCm={Number(formData.tinggiCm) || 0}
              koreksiCm={formData.koreksiTinggiCm}
            />

            <Card className={`p-4 space-y-3 shadow-md border transition-colors ${isDark ? 'bg-[#14171A] border-[#22262A]' : 'bg-white border-slate-200'
              }`}>
              <div className={`flex items-center justify-between pb-2 border-b ${isDark ? 'border-[#202326]' : 'border-slate-200'
                }`}>
                <div className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider font-mono ${isDark ? 'text-neutral-200' : 'text-slate-800'
                  }`}>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{tr('Verifikasi Kiriman Harian', 'Daily Delivery Verification')}</span>
                </div>
                <Badge size="xs" variant={formData.isPpn ? 'primary' : 'outline'}>
                  {formData.isPpn ? tr('Format PPN', 'VAT Format') : tr('Non-PPN', 'Non-VAT')}
                </Badge>
              </div>

              <div className="space-y-1.5 text-xs font-mono">
                <div className={`flex justify-between py-1 border-b ${isDark ? 'border-[#202326]' : 'border-slate-200'
                  }`}>
                  <span className={isDark ? 'text-neutral-500' : 'text-slate-500'}>{tr('Nopol Armada:', 'Fleet Plate No.:')}</span>
                  <span className={`font-bold ${isDark ? 'text-neutral-200' : 'text-slate-900'}`}>{formData.nomorPolisi || '-'}</span>
                </div>
                <div className={`flex justify-between py-1 border-b ${isDark ? 'border-[#202326]' : 'border-slate-200'
                  }`}>
                  <span className={isDark ? 'text-neutral-500' : 'text-slate-500'}>{tr('Pelanggan:', 'Customer:')}</span>
                  <span className={`truncate max-w-[180px] font-medium ${isDark ? 'text-neutral-200' : 'text-slate-900'}`} title={formData.customer}>{formData.customer || '-'}</span>
                </div>
                <div className={`flex justify-between py-1 border-b ${isDark ? 'border-[#202326]' : 'border-slate-200'
                  }`}>
                  <span className={isDark ? 'text-neutral-500' : 'text-slate-500'}>{tr('No. PO:', 'PO No.:')}</span>
                  <span className={isDark ? 'text-neutral-300' : 'text-slate-700'}>{formData.poNumber || '-'}</span>
                </div>
                <div className={`flex justify-between py-1 border-b ${isDark ? 'border-[#202326]' : 'border-slate-200'
                  }`}>
                  <span className={isDark ? 'text-neutral-500' : 'text-slate-500'}>{tr('Material:', 'Material:')}</span>
                  <span className={`font-semibold truncate max-w-[180px] ${isDark ? 'text-amber-400' : 'text-amber-600'}`}>
                    {(materials || []).find((m) => String(m.id) === String(formData.materialId))?.name || currentPo?.materialName || '-'}
                  </span>
                </div>
                <div className={`flex justify-between py-2.5 px-3 border rounded-lg items-baseline font-mono mt-1 shadow-2xs ${isDark ? 'border-[#F4511E]/30 bg-[#1C1511]' : 'border-orange-200 bg-orange-50/70'
                  }`}>
                  <span className={`font-semibold text-xs ${isDark ? 'text-neutral-200' : 'text-slate-800'}`}>{tr('Volume Riil Diterima:', 'Actual Received Volume:')}</span>
                  <span className="text-lg sm:text-xl font-black text-[#F4511E] tracking-tight">
                    {formatVolume(kubikasi.volumeAkhir)}
                  </span>
                </div>
              </div>

              {(() => {
                const missingOrder =
                  !formData.customer ||
                  !formData.preOrderId ||
                  !currentPo ||
                  customerApprovedPos.length === 0 ||
                  isNavPoUnapproved;
                const hasValidDimensions =
                  (Number(formData.panjangCm) || 0) > 0 &&
                  (Number(formData.lebarCm) || 0) > 0 &&
                  (Number(formData.tinggiCm) || 0) > 0;
                const missingRequiredFields =
                  !formData.materialId ||
                  !formData.jenis ||
                  !formData.tanggalJadwal ||
                  lockedJournalDatesSet.has(formData.tanggalJadwal) ||
                  !formData.nomorPolisi ||
                  !hasValidDimensions;
                const isSaveDisabled = missingOrder || missingRequiredFields;

                return (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    icon={Save}
                    onClick={handleSubmit}
                    disabled={isSaveDisabled}
                    className={`w-full py-2.5 font-bold shadow-md shadow-[#F4511E]/20 transition-all ${isSaveDisabled
                      ? 'opacity-50 cursor-not-allowed border border-[#2B3037]'
                      : 'cursor-pointer hover:brightness-110 active:scale-[0.99]'
                      }`}
                    title={
                      missingOrder
                        ? tr('Pesanan Masuk harus dipilih dan disetujui Super Admin sebelum Surat Jalan dapat disimpan', 'Receiver Order must be selected and approved by Super Admin before Good Issue can be saved')
                        : missingRequiredFields
                          ? tr('Harap lengkapi semua kolom wajib (*) termasuk Nomor Polisi Armada sebelum menyimpan Surat Jalan', 'Please complete all required (*) fields including Fleet Plate Number before saving Good Issue')
                          : tr('Simpan Surat Jalan', 'Save Good Issue')
                    }
                  >
                    {tr('Simpan Surat Jalan', 'Save Good Issue')}
                  </Button>
                );
              })()}
            </Card>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL: UNLOCK JURNAL UNTUK GI TERJADWAL */}
      {/* ======================================================== */}
      <Modal
        isOpen={unlockModalOpen}
        onClose={() => setUnlockModalOpen(false)}
        title={tr('Konfirmasi Buka Kunci Jurnal Terjadwal', 'Confirm Scheduled Journal Unlock')}
        subtitle={tr('Jurnal untuk tanggal input sistem ini telah dikunci', 'The journal for this system entry date is locked')}
      >
        <div className="p-4 space-y-4">
          <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg flex items-start gap-3 text-amber-300 text-xs">
            <Lock className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">{tr('Jurnal Tanggal Input Sistem Sudah Terkunci', 'System Entry Date Journal is Locked')}</div>
              <p className="text-neutral-300">
                {language === 'en' ? (
                  <>The journal for Good Issue creation date (<strong>{conflictData?.tanggalDibuat}</strong>) is <strong>LOCKED</strong>. Regular Good Issue additions are rejected; however, this Good Issue has a future delivery schedule (<strong>{conflictData?.tanggalJadwal}</strong>).</>
                ) : (
                  <>Jurnal untuk tanggal pembuatan Surat Jalan (<strong>{conflictData?.tanggalDibuat}</strong>) berstatus <strong>TERKUNCI</strong>. Penambahan Surat Jalan reguler ditolak, namun Surat Jalan ini memiliki jadwal pengiriman di masa depan (<strong>{conflictData?.tanggalJadwal}</strong>).</>
                )}
              </p>
              <p className="text-neutral-400">
                {tr(
                  'Sesuai aturan pengecualian Surat Jalan terjadwal, sistem dapat membuka kunci sementara secara atomik untuk mendaftarkan Surat Jalan terjadwal ini, lalu langsung mengunci kembali Jurnal secara otomatis beserta jejak audit.',
                  'Per the scheduled Good Issue exception rule, the system can atomically unlock temporarily to register this scheduled Good Issue, then automatically re-lock the Journal with an audit log trail.'
                )}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-[#24282C] flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => setUnlockModalOpen(false)}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              variant="primary"
              isLoading={submittingUnlock}
              onClick={handleConfirmScheduledUnlock}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {tr('Buka Kunci Sementara & Simpan', 'Temporarily Unlock & Save')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: KONFIRMASI KOSONGKAN FORMULIR */}
      {/* ======================================================== */}
      <Modal
        isOpen={clearFormModalOpen}
        onClose={() => setClearFormModalOpen(false)}
        title={tr('Konfirmasi Kosongkan Formulir', 'Confirm Clear Form')}
        maxWidth="max-w-md"
      >
        <div className="p-4 space-y-4 font-sans text-xs">
          <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg flex items-start gap-2.5 text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
            <p className="text-neutral-200 leading-relaxed">
              {tr(
                'Apakah Anda yakin ingin mengosongkan seluruh isian formulir Surat Jalan ini? Data yang telah Anda pilih/isi akan direset.',
                'Are you sure you want to clear all fields on this Good Issue form? Selected and entered values will be reset.'
              )}
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#24282C]">
            <Button variant="ghost" size="sm" onClick={() => setClearFormModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button variant="danger" size="sm" icon={RotateCcw} onClick={handleConfirmResetFormToBlank}>
              {tr('Ya, Kosongkan Formulir', 'Yes, Clear Form')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
