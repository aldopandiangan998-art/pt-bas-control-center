import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  User,
  Calendar,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  Printer,
  FileText,
  DollarSign,
  TrendingUp,
  CheckCircle2,
  ExternalLink,
  Layers,
  Truck,
  Plus,
  Clock,
  ArrowUpRight,
  PackageCheck,
  Search,
  Eye,
  X,
  Filter,
  Lock,
  Unlock,
  AlertCircle,
  Pencil,
  Check,
} from 'lucide-react';
import { formatCurrency, formatVolume } from '../../utils/formatters';
import { Button, Badge, Card, Input, Select, Modal, SearchBar, Checkbox } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { useData } from '../../context/DataContext';
import { useApp } from '../../context/AppContext';

function getJournalPendingSjs(rek, suratJalanList = []) {
  if (!rek || rek.statusLock === 'LOCKED') return [];
  return (suratJalanList || []).filter(
    (sj) =>
      sj.jurnalId === rek.id ||
      (((rek.preOrderId && String(sj.preOrderId) === String(rek.preOrderId)) ||
        (rek.nomorRO && sj.nomorRO === rek.nomorRO)) &&
        (sj.tanggalDibuat || sj.tanggal) === rek.tanggal)
  );
}

export default function RekapanPage() {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const getDeliveryStatusLabel = (status) => {
    if (status === 'Selesai Kirim') return tr('Selesai Kirim', 'Completed');
    if (status === 'Dalam Pengiriman') return tr('Dalam Pengiriman', 'In Transit');
    if (status === 'Siap Kirim') return tr('Siap Kirim', 'Ready to Ship');
    return status || tr('Siap Kirim', 'Ready to Ship');
  };
  const { rekapanList, preOrders, suratJalanList, customers, generateNomorRO, materials, lockJurnal, unlockJurnal, fetchJurnalAuditLogs, updateSuratJalanNota } = useData();

  // Active view tab: 'ledger' (Buku Besar Jurnal GI) | 'orders' (Detail Received Order & Realisasi SJ)
  const [activeTab, setActiveTab] = useState('ledger');

  // Unified Filter & Search States across both tabs
  const [searchQuery, setSearchQuery] = useState('');
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [materialFilter, setMaterialFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [taxFilter, setTaxFilter] = useState('all'); // 'all' | 'non-ppn' | 'ppn'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  // Selected Order for Waybills Modal Dialog (Popup Window)
  const [selectedOrderForModal, setSelectedOrderForModal] = useState(null);
  const [expandedCardIds, setExpandedCardIds] = useState(new Set());
  const [collapsedRoKeys, setCollapsedRoKeys] = useState(new Set());
  const [editingNotaSjId, setEditingNotaSjId] = useState(null);
  const [editingNotaValue, setEditingNotaValue] = useState('');
  const [savingNotaSjId, setSavingNotaSjId] = useState(null);

  const handleStartEditNota = (sj) => {
    setEditingNotaSjId(sj.id);
    setEditingNotaValue(sj.nomorNota || '');
  };

  const handleCancelEditNota = () => {
    setEditingNotaSjId(null);
    setEditingNotaValue('');
  };

  const handleSaveNota = async (sj) => {
    if (!updateSuratJalanNota || savingNotaSjId) return;
    setSavingNotaSjId(sj.id);
    try {
      const res = await updateSuratJalanNota(sj.id, editingNotaValue);
      if (res?.success) {
        const updatedNota = res.data?.nomorNota ?? (editingNotaValue.trim() || null);
        setSelectedOrderForModal((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            suratJalanDetails: (prev.suratJalanDetails || []).map((item) =>
              item.id === sj.id ? { ...item, nomorNota: updatedNota } : item
            ),
          };
        });
        setEditingNotaSjId(null);
        setEditingNotaValue('');
      }
    } finally {
      setSavingNotaSjId(null);
    }
  };

  // Jurnal Lock & Audit Trail States
  const [lockingId, setLockingId] = useState(null);
  const [lockModalJurnal, setLockModalJurnal] = useState(null);
  const [unlockModalJurnal, setUnlockModalJurnal] = useState(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [unlockingId, setUnlockingId] = useState(null);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [selectedJurnalForAudit, setSelectedJurnalForAudit] = useState(null);

  const handleOpenLockModal = (rek) => {
    setLockModalJurnal(rek);
  };

  const handleConfirmLockJurnal = async () => {
    if (!lockModalJurnal || lockingId) return;
    setLockingId(lockModalJurnal.id);
    try {
      await lockJurnal(lockModalJurnal.id);
      setLockModalJurnal(null);
    } catch (err) {
      // Error toast is already handled by DataContext.lockJurnal
    } finally {
      setLockingId(null);
    }
  };

  const handleOpenUnlockModal = (rek) => {
    setUnlockModalJurnal(rek);
    setUnlockReason('');
  };

  const handleConfirmUnlock = async (e) => {
    e?.preventDefault?.();
    if (!unlockModalJurnal || unlockingId) return;
    const cleanReason = unlockReason.trim();
    if (!cleanReason) {
      addToast(tr('Alasan buka kunci Jurnal wajib diisi.', 'Reason for unlocking the Journal is required.'), 'error');
      return;
    }
    setUnlockingId(unlockModalJurnal.id);
    try {
      await unlockJurnal(unlockModalJurnal.id, cleanReason);
      setUnlockModalJurnal(null);
      setUnlockReason('');
    } catch (err) {
      // Error toast is already handled by DataContext.unlockJurnal
    } finally {
      setUnlockingId(null);
    }
  };

  const handleOpenAuditTrail = async (jurnalId, jurnalLabel) => {
    setSelectedJurnalForAudit({ id: jurnalId, label: jurnalLabel });
    setAuditModalOpen(true);
    setLoadingAudit(true);
    try {
      const logs = await fetchJurnalAuditLogs(jurnalId);
      setAuditLogs(logs || []);
    } catch (err) {
      console.error('Failed to fetch audit logs:', err);
      setAuditLogs([]);
    } finally {
      setLoadingAudit(false);
    }
  };

  const toggleExpand = (id) => {
    setExpandedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 1. FILTERED DATA UNTUK BUKU BESAR JURNAL GI
  const filteredData = useMemo(() => {
    return (rekapanList || []).filter((item) => {
      // Customer Filter
      if (customerFilter !== 'ALL' && item.customer !== customerFilter) {
        return false;
      }

      // Material Filter
      if (materialFilter !== 'ALL' && item.material !== materialFilter) {
        return false;
      }

      // Tax Filter
      if (taxFilter === 'ppn' && !item.isPpn) return false;
      if (taxFilter === 'non-ppn' && item.isPpn) return false;

      // Status Filter
      if (statusFilter === 'SIAP_KIRIM' && item.status !== 'Siap Kirim') return false;
      if (statusFilter === 'DALAM_PENGIRIMAN' && item.status !== 'Dalam Pengiriman') return false;
      if (statusFilter === 'SELESAI' && item.status !== 'Selesai Kirim') return false;
      if (statusFilter === 'OVER' && Number(item.totalVolume) <= Number(item.targetVolume)) return false;

      // Date Range Filter
      if (startDate && item.tanggal && item.tanggal < startDate) return false;
      if (endDate && item.tanggal && item.tanggal > endDate) return false;

      // Free-text Search (multi-term, deep waybill details)
      const q = (searchQuery || '').toLowerCase().trim();
      if (q) {
        const terms = q.split(/\s+/).filter(Boolean);

        const sjDetails = Array.isArray(item.suratJalanDetails) && item.suratJalanDetails.length > 0
          ? item.suratJalanDetails
          : getJournalPendingSjs(item, suratJalanList);
        const sjText = sjDetails
          .map((d) => [
            String(d.nomorSuratJalan || d.noSJ || d.id || ''),
            String(d.material || ''),
            String(d.nomorPolisi || d.nopol || ''),
            String(d.driver || d.sopir || ''),
            String(d.supplier || d.quarry || ''),
          ].join(' '))
          .join(' ');

        let dateAliases = String(item.tanggal || '');
        if (item.tanggal && item.tanggal.includes('-')) {
          const parts = item.tanggal.split('-');
          if (parts.length === 3) {
            const [y, m, d] = parts;
            dateAliases += ` ${d}-${m}-${y} ${d}/${m}/${y}`;
            const months = [
              'januari', 'februari', 'maret', 'april', 'mei', 'juni',
              'juli', 'agustus', 'september', 'oktober', 'november', 'desember'
            ];
            const mIdx = parseInt(m, 10) - 1;
            if (months[mIdx]) dateAliases += ` ${months[mIdx]} ${months[mIdx].slice(0, 3)}`;
          }
        }

        const isOver = Number(item.targetVolume) > 0 && Number(item.totalVolume) > Number(item.targetVolume);
        const statusAliases = [
          item.status || '',
          item.status === 'Selesai Kirim' ? 'selesai completed finish tuntas lunas' : '',
          item.status === 'Dalam Pengiriman' ? 'dalam pengiriman berjalan aktif proses shipping delivery' : '',
          item.status === 'Siap Kirim' ? 'siap kirim ready antrian belum kirim' : '',
          isOver ? 'over over-delivery kelebihan kuota' : '',
        ].join(' ');

        const searchableText = [
          String(item.id || ''),
          String(item.nomorRO || ''),
          String(item.poNumber || ''),
          String(item.customer || ''),
          String(item.customerAddress || ''),
          String(item.material || ''),
          String(item.satuan || ''),
          dateAliases,
          statusAliases,
          sjText,
        ]
          .join(' ')
          .toLowerCase();

        const matchAllTerms = terms.every((term) => searchableText.includes(term));
        if (!matchAllTerms) return false;
      }

      return true;
    });
  }, [rekapanList, suratJalanList, customerFilter, materialFilter, taxFilter, statusFilter, startDate, endDate, searchQuery]);

  // Group filtered journals by RO (visualization only) and sort oldest -> newest by Journal date
  const groupedLedgerData = useMemo(() => {
    const groupsMap = new Map();
    for (const item of filteredData) {
      const roKey = item.nomorRO || (item.preOrderId ? `ro-${item.preOrderId}` : `jurnal-${item.id}`);
      if (!groupsMap.has(roKey)) {
        groupsMap.set(roKey, {
          roKey,
          nomorRO: item.nomorRO || '-',
          preOrderId: item.preOrderId || null,
          customer: item.customer || '-',
          material: item.material || '-',
          satuan: item.satuan || 'm3',
          journals: [],
        });
      }
      groupsMap.get(roKey).journals.push(item);
    }

    const groups = Array.from(groupsMap.values()).map((grp) => {
      const sortedJournals = [...grp.journals].sort((a, b) => {
        const dateCmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
        if (dateCmp !== 0) return dateCmp;
        return Number(b.id || 0) - Number(a.id || 0);
      });
      const latestDate = sortedJournals[0]?.tanggal || '';
      const totalVolume = Number(
        sortedJournals.reduce((sum, j) => sum + (Number(j.totalVolume) || 0), 0).toFixed(2)
      );
      return {
        ...grp,
        journals: sortedJournals,
        latestDate,
        totalVolume,
      };
    });

    groups.sort((a, b) => {
      const dateCmp = String(b.latestDate || '').localeCompare(String(a.latestDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(a.nomorRO || '').localeCompare(String(b.nomorRO || ''));
    });

    return groups;
  }, [filteredData]);

  const toggleRoGroupCollapse = (roKey) => {
    setCollapsedRoKeys((prev) => {
      const next = new Set(prev);
      if (next.has(roKey)) next.delete(roKey);
      else next.add(roKey);
      return next;
    });
  };

  // Aggregated calculations for Jurnal GI
  const stats = useMemo(() => {
    const totalSj = filteredData.reduce((acc, curr) => acc + (Number(curr.totalSj) || 0), 0);
    const totalVol = filteredData.reduce((acc, curr) => acc + (Number(curr.totalVolume) || 0), 0);
    const totalBeli = filteredData.reduce((acc, curr) => acc + (Number(curr.nominalBeli) || 0), 0);
    const totalJual = filteredData.reduce((acc, curr) => acc + (Number(curr.nominalJual) || 0), 0);
    const totalMargin = totalJual - totalBeli;
    return { totalSj, totalVol, totalBeli, totalJual, totalMargin };
  }, [filteredData]);

  // 2. RECEIVED ORDERS SUMMARY & REALISASI SURAT JALAN
  const receivedOrders = useMemo(() => {
    const list = [];
    const seenRos = new Set();

    // Prioritize approved / closed preOrders and aggregate across all daily journals & SJs
    const activePos = (preOrders || []).filter((p) => ['APPROVED', 'SELESAI_KIRIM', 'SELESAI', 'COMPLETED'].includes(String(p.status || '').toUpperCase()));
    for (const po of activePos) {
      const finalRo = po.nomorRO || (generateNomorRO ? generateNomorRO(po.customer, preOrders, po.tanggal, customers) : '');
      seenRos.add(finalRo);

      let parsedItems = [];
      try {
        parsedItems = typeof po.items === 'string' ? JSON.parse(po.items) : (po.items || []);
      } catch (e) {
        parsedItems = [];
      }
      const firstItem = parsedItems[0] || {};
      const matName = po.materialName || firstItem.nama || 'SIRTU';
      const targetVol = Number(po.totalOrder || firstItem.kuantitas || 0);

      const matchedJournals = (rekapanList || []).filter((r) => r.nomorRO === finalRo || r.preOrderId === po.id);
      const firstJurnal = matchedJournals[0] || null;
      const hasLockedJurnal = matchedJournals.some((r) => r.statusLock === 'LOCKED');

      const roSjs = (suratJalanList || []).filter(
        (sj) => (po.id && String(sj.preOrderId) === String(po.id)) || (finalRo && sj.nomorRO === finalRo)
      );
      const lockedDetails = matchedJournals.flatMap((j) =>
        Array.isArray(j.suratJalanDetails) ? j.suratJalanDetails : []
      );
      const details = roSjs.length > 0 ? roSjs : lockedDetails;
      const currentVol = details.length > 0
        ? Number(details.reduce((sum, d) => sum + (Number(d.volumeAkhir) || 0), 0).toFixed(2))
        : Number(po.terkirim || matchedJournals.reduce((s, j) => s + (Number(j.totalVolume) || 0), 0) || 0);
      const currentSj = details.length > 0 ? details.length : matchedJournals.reduce((s, j) => s + (Number(j.totalSj) || 0), 0);
      const sisaVolume = Math.max(0, Number((targetVol - currentVol).toFixed(2)));
      const isCompleted = po.status === 'SELESAI_KIRIM' || (targetVol > 0 && currentVol >= targetVol);

      const cleanCustomerPo =
        (po.nomorPoCustomer && !String(po.nomorPoCustomer).startsWith('RO-') ? po.nomorPoCustomer : '') ||
        (firstJurnal?.nomorPoCustomer && !String(firstJurnal.nomorPoCustomer).startsWith('RO-') ? firstJurnal.nomorPoCustomer : '') ||
        (po.nomorPo && !String(po.nomorPo).startsWith('RO-') ? po.nomorPo : '');

      list.push({
        id: firstJurnal?.id || `RO-SYNC-${po.id}`,
        nomorRO: finalRo,
        preOrderId: po.id,
        poNumber: cleanCustomerPo || 'MENUNGGU SURAT JALAN PERTAMA',
        customer: po.customer,
        customerAddress: po.customerAddress || firstJurnal?.customerAddress || '',
        material: matName,
        satuan: po.satuan || 'm3',
        tanggal: po.tanggal || firstJurnal?.tanggal,
        isPpn: po.jenisWajibPajak === 'PKP',
        targetVolume: targetVol,
        totalSj: currentSj,
        totalVolume: currentVol,
        sisaVolume,
        hasLockedJurnal,
        status: isCompleted ? 'Selesai Kirim' : (currentVol > 0 || currentSj > 0 ? 'Dalam Pengiriman' : 'Siap Kirim'),
        suratJalanDetails: details,
        hargaBeli: Number(po.hargaBeli || firstItem.hargaBeli || 0),
        hargaJual: Number(po.hargaJual || firstItem.hargaJual || 0),
        nominalBeli: Math.round(currentVol * Number(po.hargaBeli || firstItem.hargaBeli || 0)),
        nominalJual: Math.round(currentVol * Number(po.hargaJual || firstItem.hargaJual || 0)),
      });
    }

    // Also include any journals that have an existing preOrderId in preOrders
    (rekapanList || []).forEach((rek) => {
      const roKey = rek.nomorRO || rek.id;
      if (seenRos.has(roKey)) return;
      // Only include if linked to a preOrder that exists or not orphan
      const poExists = (preOrders || []).some((p) => p.id === rek.preOrderId || p.nomorRO === rek.nomorRO);
      if (!poExists) return;

      seenRos.add(roKey);
      const targetVol = Number(rek.targetVolume) || 0;
      const details = Array.isArray(rek.suratJalanDetails) ? rek.suratJalanDetails : [];
      const currentVol = details.length > 0
        ? Number(details.reduce((sum, d) => sum + (Number(d.volumeAkhir) || 0), 0).toFixed(2))
        : Number(rek.totalVolume || 0);
      const currentSj = details.length > 0 ? details.length : Number(rek.totalSj || 0);
      const sisaVolume = Math.max(0, Number((targetVol - currentVol).toFixed(2)));
      const isCompleted = targetVol > 0 && currentVol >= targetVol;

      list.push({
        id: rek.id,
        nomorRO: rek.nomorRO || roKey,
        preOrderId: rek.preOrderId,
        poNumber: rek.poNumber,
        customer: rek.customer,
        customerAddress: rek.customerAddress,
        material: rek.material,
        satuan: rek.satuan || 'm3',
        tanggal: rek.tanggal,
        isPpn: rek.isPpn,
        targetVolume: targetVol,
        totalSj: currentSj,
        totalVolume: currentVol,
        sisaVolume,
        status: isCompleted ? 'Selesai Kirim' : (currentVol > 0 || currentSj > 0 ? 'Dalam Pengiriman' : 'Siap Kirim'),
        suratJalanDetails: details,
        hargaBeli: rek.hargaBeli,
        hargaJual: rek.hargaJual,
        nominalBeli: rek.nominalBeli,
        nominalJual: rek.nominalJual,
      });
    });

    return list;
  }, [rekapanList, preOrders]);

  // Complete materials list from data
  const availableMaterialOptions = useMemo(() => {
    const set = new Set();
    (receivedOrders || []).forEach((r) => { if (r.material) set.add(r.material); });
    (rekapanList || []).forEach((r) => { if (r.material) set.add(r.material); });
    if (materials && Array.isArray(materials)) {
      materials.forEach((m) => { if (m.name) set.add(m.name); });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [receivedOrders, rekapanList, materials]);

  // Filtered RO list based on unified filters & search query
  const filteredReceivedOrders = useMemo(() => {
    return (receivedOrders || []).filter((ro) => {
      // 1. Customer Filter
      if (customerFilter !== 'ALL' && ro.customer !== customerFilter) {
        return false;
      }

      // 2. Material Filter
      if (materialFilter !== 'ALL' && ro.material !== materialFilter) {
        return false;
      }

      // 3. Tax Filter
      if (taxFilter === 'ppn' && !ro.isPpn) return false;
      if (taxFilter === 'non-ppn' && ro.isPpn) return false;

      // 4. Status Filter
      if (statusFilter === 'SIAP_KIRIM' && ro.status !== 'Siap Kirim') return false;
      if (statusFilter === 'DALAM_PENGIRIMAN' && ro.status !== 'Dalam Pengiriman') return false;
      if (statusFilter === 'SELESAI' && ro.status !== 'Selesai Kirim') return false;
      if (statusFilter === 'OVER' && ro.totalVolume <= ro.targetVolume) return false;

      // 5. Date Filter
      if (startDate && ro.tanggal && ro.tanggal < startDate) return false;
      if (endDate && ro.tanggal && ro.tanggal > endDate) return false;

      // 6. Free text Search (Multi-term, deep SJ details)
      const q = (searchQuery || '').toLowerCase().trim();
      if (q) {
        const terms = q.split(/\s+/).filter(Boolean);

        const sjDetails = Array.isArray(ro.suratJalanDetails) ? ro.suratJalanDetails : [];
        const sjText = sjDetails
          .map((d) => [
            String(d.nomorSuratJalan || d.noSJ || d.id || ''),
            String(d.nomorPolisi || d.nopol || ''),
            String(d.driver || d.sopir || ''),
            String(d.supplier || d.quarry || ''),
          ].join(' '))
          .join(' ');

        let dateAliases = String(ro.tanggal || '');
        if (ro.tanggal && ro.tanggal.includes('-')) {
          const parts = ro.tanggal.split('-');
          if (parts.length === 3) {
            const [y, m, d] = parts;
            dateAliases += ` ${d}-${m}-${y} ${d}/${m}/${y}`;
            const months = [
              'januari', 'februari', 'maret', 'april', 'mei', 'juni',
              'juli', 'agustus', 'september', 'oktober', 'november', 'desember'
            ];
            const mIdx = parseInt(m, 10) - 1;
            if (months[mIdx]) dateAliases += ` ${months[mIdx]} ${months[mIdx].slice(0, 3)}`;
          }
        }

        const isOver = ro.targetVolume > 0 && ro.totalVolume > ro.targetVolume;
        const statusAliases = [
          ro.status || '',
          ro.status === 'Selesai Kirim' ? 'selesai completed finish tuntas lunas' : '',
          ro.status === 'Dalam Pengiriman' ? 'dalam pengiriman berjalan aktif proses shipping delivery' : '',
          ro.status === 'Siap Kirim' ? 'siap kirim ready antrian belum kirim' : '',
          isOver ? 'over over-delivery kelebihan kuota' : '',
          !ro.poNumber || ro.poNumber === 'MENUNGGU SURAT JALAN PERTAMA' ? 'menunggu surat jalan pertama draft po' : '',
        ].join(' ');

        const searchableText = [
          String(ro.id || ''),
          String(ro.nomorRO || ''),
          String(ro.poNumber || ''),
          String(ro.nomorPoCustomer || ''),
          String(ro.customer || ''),
          String(ro.customerAddress || ''),
          String(ro.material || ''),
          String(ro.satuan || ''),
          dateAliases,
          statusAliases,
          sjText,
        ]
          .join(' ')
          .toLowerCase();

        const matchAllTerms = terms.every((term) => searchableText.includes(term));
        if (!matchAllTerms) return false;
      }

      return true;
    });
  }, [receivedOrders, customerFilter, materialFilter, taxFilter, statusFilter, startDate, endDate, searchQuery]);

  // Overall RO Statistics based on filtered data
  const roStats = useMemo(() => {
    const totalRo = filteredReceivedOrders.length;
    const totalTargetVol = Number(filteredReceivedOrders.reduce((sum, r) => sum + (Number(r.targetVolume) || 0), 0).toFixed(2));
    const totalDeliveredVol = Number(filteredReceivedOrders.reduce((sum, r) => sum + (Number(r.totalVolume) || 0), 0).toFixed(2));
    const totalIssuedSj = filteredReceivedOrders.reduce((sum, r) => sum + (Number(r.totalSj) || 0), 0);
    const totalSelesai = filteredReceivedOrders.filter((r) => r.status === 'Selesai Kirim').length;
    const totalBerjalan = filteredReceivedOrders.filter((r) => r.status === 'Dalam Pengiriman').length;
    const progressPct = totalTargetVol > 0
      ? Math.min(100, Math.round((totalDeliveredVol / totalTargetVol) * 100))
      : 0;
    return {
      totalRo,
      totalTargetVol,
      totalDeliveredVol,
      totalIssuedSj,
      totalSelesai,
      totalBerjalan,
      progressPct,
    };
  }, [filteredReceivedOrders]);

  const handleMulaiChange = (val) => {
    setStartDate(val);
    if (endDate && val && val > endDate) {
      setEndDate(val);
    }
  };

  const handleAkhirChange = (val) => {
    if (startDate && val && val < startDate) {
      addToast(tr('Tanggal akhir tidak boleh sebelum tanggal mulai', 'End date cannot be earlier than start date'), 'warning');
      return;
    }
    setEndDate(val);
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    customerFilter !== 'ALL' ||
    materialFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    taxFilter !== 'all' ||
    startDate ||
    endDate
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setCustomerFilter('ALL');
    setMaterialFilter('ALL');
    setStatusFilter('ALL');
    setTaxFilter('all');
    setStartDate('');
    setEndDate('');
    addToast(tr('Semua filter rekapan berhasil di-reset', 'All recap filters have been reset'), 'info');
  };

  const currentCount = activeTab === 'orders' ? filteredReceivedOrders.length : filteredData.length;
  const totalCount = activeTab === 'orders' ? receivedOrders.length : (rekapanList || []).length;

  return (
    <div className="w-full space-y-6 pb-20 select-none">
      {/* Top Header Bar strictly matching PT BAS Jurnal GI */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#24282C]">
        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate('/')}
            title={tr('Kembali ke Dasbor', 'Back to Dashboard')}
          />
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <span>{tr('Rekapan Jurnal & Realisasi Pengiriman', 'Good Issue Journal & Delivery Realization')}</span>
              <Badge size="xs" variant="primary">{tr('Buku Pengiriman', 'Dispatch Ledger')}</Badge>
            </h1>
            <p className="text-xs text-neutral-400">
              {tr(
                'Pemantauan Pesanan Masuk, realisasi volume pengiriman Surat Jalan, dan buku besar rekapan tagihan',
                'Monitoring Receiver Orders, Good Issue delivery volume realization, and billing recap ledger'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          {/* View Tab Switcher */}
          <div className="flex items-center gap-1 bg-[#16181B] p-1 rounded-lg border border-[#24282C]">
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${activeTab === 'ledger'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
                }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{tr('Buku Besar Rekapan Jurnal', 'Good Issue Journal Ledger')} ({filteredData.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${activeTab === 'orders'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
                }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{tr('Detail Pesanan Masuk', 'Receiver Order Details')} ({receivedOrders.length})</span>
            </button>
          </div>

          <Button
            size="xs"
            variant="outline"
            icon={Printer}
            onClick={() => window.print()}
            title={tr('Cetak Laporan', 'Print Report')}
          >
            {tr('Cetak', 'Print')}
          </Button>
        </div>
      </div>

      {/* ── UNIFIED FILTER & SEARCH TOOLBAR ── */}
      <div className="bg-[#14171A] border border-[#22262A] rounded-2xl p-3 sm:p-4 space-y-3 font-mono">
        {/* Row 1: Search Bar (prominent) + Quick Dropdown Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Free Text Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchQuery('');
              }}
              placeholder={tr(
                'Cari nomor pesanan, PO, pelanggan, material, no. surat jalan, nopol armada, status...',
                'Search order number, PO, customer, material, good issue no., fleet plate no., status...'
              )}
              className="w-full bg-[#1C1F24] border border-[#2B3037] focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 rounded-xl pl-10 pr-28 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none transition-all shadow-inner font-mono"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {searchQuery.trim() && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-[#F4511E]/10 text-[#F4511E] border border-[#F4511E]/30 hidden sm:inline">
                  {currentCount} {tr('ditemukan', 'found')}
                </span>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-neutral-400 hover:text-white p-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
                  title={tr('Hapus pencarian (Esc)', 'Clear search (Esc)')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Quick Dropdowns & Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Customer Filter */}
            <Select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              size="sm"
              containerClassName="min-w-[175px]"
              searchPlaceholder={tr('Cari pelanggan...', 'Search customer...')}
              className="rounded-xl font-mono"
            >
              <option value="ALL">{tr('Semua Pelanggan', 'All Customers')}</option>
              {(customers || []).map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} {c.alias ? `(${c.alias})` : ''}
                </option>
              ))}
            </Select>

            {/* Material Filter */}
            <Select
              value={materialFilter}
              onChange={(e) => setMaterialFilter(e.target.value)}
              size="sm"
              containerClassName="min-w-[165px]"
              searchPlaceholder={tr('Cari material...', 'Search material...')}
              className="rounded-xl font-mono"
            >
              <option value="ALL">{tr('Semua Material', 'All Materials')}</option>
              {availableMaterialOptions.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </Select>

            {/* Filter Lanjutan Toggle (Status, PPN, Tanggal) */}
            <button
              type="button"
              onClick={() => setFilterPanelOpen(!filterPanelOpen)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-mono transition-colors cursor-pointer ${filterPanelOpen || (hasActiveFilters && (statusFilter !== 'ALL' || taxFilter !== 'all' || startDate || endDate))
                ? 'border-[#F4511E] text-[#F4511E] bg-[#F4511E]/10'
                : 'border-[#2B3037] text-neutral-300 hover:border-neutral-500 bg-[#1C1F24]'
                }`}
              title={tr('Filter Status, PPN & Tanggal', 'Filter Status, VAT & Date')}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{tr('Filter Detail', 'Detail Filters')}</span>
              {filterPanelOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => {
                addToast(tr('Data rekapan diperbarui', 'Recap data refreshed'), 'info');
              }}
              className="p-2 rounded-xl border border-[#2B3037] text-neutral-400 hover:text-white hover:border-neutral-500 bg-[#1C1F24] transition-colors cursor-pointer"
              title={tr('Perbarui Data', 'Refresh Data')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Panel for Status, PPN, and Date Range */}
        {filterPanelOpen && (
          <div className="bg-[#101214] border border-[#202429] rounded-xl p-3.5 space-y-3 font-mono text-xs">
            {/* Status Pills */}
            <div>
              <div className="text-[11px] text-neutral-400 mb-1.5 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#F4511E]" />
                <span>{tr('Status Pengiriman:', 'Delivery Status:')}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'ALL', label: tr('Semua Status', 'All Statuses') },
                  { id: 'SIAP_KIRIM', label: tr('Siap Kirim (0%)', 'Ready to Ship (0%)') },
                  { id: 'DALAM_PENGIRIMAN', label: tr('Dalam Pengiriman (1-99%)', 'In Transit (1-99%)') },
                  { id: 'SELESAI', label: tr('Selesai Kirim (100%)', 'Completed (100%)') },
                  { id: 'OVER', label: tr('Over-Delivery', 'Over-Delivery') },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStatusFilter(s.id)}
                    className={`px-3 py-1 rounded-lg text-xs transition-colors cursor-pointer ${statusFilter === s.id
                      ? 'bg-[#F4511E] text-white font-bold'
                      : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262B33]'
                      }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* PPN & Date Range Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#1C2025]">
              {/* PPN Segment */}
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  {tr('Kategori Perpajakan', 'Tax Category')}
                </label>
                <div className="grid grid-cols-3 gap-1 bg-[#181B1E] p-1 rounded-lg border border-[#262B33]">
                  {[
                    { id: 'all', label: tr('Semua', 'All') },
                    { id: 'non-ppn', label: tr('Non-PPN', 'Non-VAT') },
                    { id: 'ppn', label: tr('PPN 11%', 'VAT 11%') },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTaxFilter(t.id)}
                      className={`py-1 text-[11px] rounded transition-all cursor-pointer ${taxFilter === t.id
                        ? 'bg-[#F4511E] text-white font-semibold'
                        : 'text-neutral-400 hover:text-white'
                        }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tanggal Mulai */}
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  {tr('Tanggal Mulai Kirim', 'Delivery Start Date')}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => handleMulaiChange(e.target.value)}
                  className="w-full bg-[#181B1E] border border-[#262B33] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#F4511E]"
                />
              </div>

              {/* Tanggal Akhir */}
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  {tr('Tanggal Akhir Kirim', 'Delivery End Date')}
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => handleAkhirChange(e.target.value)}
                  className="w-full bg-[#181B1E] border border-[#262B33] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#F4511E]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Active Filter Chips */}
        {hasActiveFilters && (
          <div className="flex items-center gap-2 flex-wrap text-xs pt-1 border-t border-[#1F2329]">
            <span className="text-[11px] text-neutral-500 font-mono">{tr('Filter aktif:', 'Active filters:')}</span>
            {searchQuery.trim() && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#F4511E]/10 border border-[#F4511E]/30 text-[#F4511E] text-[11px] font-mono">
                <span>{tr('Pencarian:', 'Search:')} &ldquo;{searchQuery}&rdquo;</span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="hover:text-white transition-colors cursor-pointer"
                  title={tr('Hapus filter pencarian', 'Clear search filter')}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {customerFilter !== 'ALL' && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-lg border border-[#F4511E]/30 bg-[#F4511E]/10 text-[#F4511E] cursor-pointer"
                onClick={() => setCustomerFilter('ALL')}
                title={tr('Hapus filter pelanggan', 'Clear customer filter')}
              >
                <span>{tr('Pelanggan:', 'Customer:')} {customerFilter}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {materialFilter !== 'ALL' && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-lg border border-neutral-700 bg-neutral-800 text-neutral-300 cursor-pointer"
                onClick={() => setMaterialFilter('ALL')}
                title={tr('Hapus filter material', 'Clear material filter')}
              >
                <span>{tr('Material:', 'Material:')} {materialFilter}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {statusFilter !== 'ALL' && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-lg border border-neutral-700 bg-neutral-800 text-neutral-300 cursor-pointer"
                onClick={() => setStatusFilter('ALL')}
                title={tr('Hapus filter status', 'Clear status filter')}
              >
                <span>{tr('Status:', 'Status:')} {statusFilter.replace('_', ' ')}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {taxFilter !== 'all' && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-lg border border-neutral-700 bg-neutral-800 text-neutral-300 cursor-pointer"
                onClick={() => setTaxFilter('all')}
                title={tr('Hapus filter pajak', 'Clear tax filter')}
              >
                <span>{tr('Pajak:', 'Tax:')} {taxFilter === 'ppn' ? tr('PPN 11%', 'VAT 11%') : tr('Non-PPN', 'Non-VAT')}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {(startDate || endDate) && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-lg border border-neutral-700 bg-neutral-800 text-neutral-300 cursor-pointer"
                onClick={() => { setStartDate(''); setEndDate(''); }}
                title={tr('Hapus filter tanggal', 'Clear date filter')}
              >
                <span>{tr('Tanggal:', 'Date:')} {startDate || '...'} {tr('s/d', 'to')} {endDate || '...'}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-[10px] text-neutral-500 hover:text-neutral-300 underline font-mono ml-auto cursor-pointer"
            >
              {tr('Reset semua', 'Reset all')}
            </button>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* TAB 1: DETAIL RECEIVED ORDER & REALISASI DOKUMEN PENGIRIMAN */}
      {/* ============================================================== */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {/* Executive KPI Summary for Received Orders */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                <span>{tr('Pesanan Masuk Aktif', 'Active Receiver Orders')}</span>
                <PackageCheck className="w-3.5 h-3.5 text-[#F4511E]" />
              </div>
              <div className="text-base sm:text-lg font-bold text-white font-mono mt-0.5">
                {roStats.totalRo} <span className="text-xs font-normal text-neutral-400">{tr('Pesanan', 'Orders')}</span>
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">
                {roStats.totalBerjalan} {tr('Pengiriman', 'In Transit')} &bull; {roStats.totalSelesai} {tr('Selesai', 'Completed')}
              </div>
            </div>

            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                <span>{tr('Surat Jalan Diterbitkan', 'Good Issues Issued')}</span>
                <FileText className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <div className="text-base sm:text-lg font-bold text-white font-mono mt-0.5">
                {roStats.totalIssuedSj} <span className="text-xs font-normal text-neutral-400">{tr('Dokumen', 'Documents')}</span>
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">
                {tr('Total Surat Jalan terbit', 'Total Good Issues issued')}
              </div>
            </div>

            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                <span>{tr('Total Kubikasi Terkirim', 'Total Volume Delivered')}</span>
                <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-base sm:text-lg font-bold text-amber-400 font-mono mt-0.5">
                {formatVolume(roStats.totalDeliveredVol)}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">
                {tr('Target:', 'Target:')} {formatVolume(roStats.totalTargetVol)} ({roStats.progressPct}%)
              </div>
            </div>

            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider flex items-center justify-between">
                <span>{tr('Sisa Kuota Volume', 'Remaining Volume Quota')}</span>
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="text-base sm:text-lg font-bold text-emerald-400 font-mono mt-0.5">
                {formatVolume(Math.max(0, Number((roStats.totalTargetVol - roStats.totalDeliveredVol).toFixed(2))))}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">
                {tr('Belum terealisasi dari target', 'Unrealized from target')}
              </div>
            </div>
          </div>

          {/* Section Sub-Header */}
          <div className="flex items-center justify-between text-xs font-mono text-neutral-400 px-1">
            <span className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>{tr('Daftar Pesanan Masuk & Realisasi Pengiriman:', 'Receiver Orders & Delivery Realization List:')}</span>
            </span>
            <span>{tr('Menampilkan', 'Showing')} <strong className="text-white">{filteredReceivedOrders.length}</strong> {tr('dari', 'of')} {receivedOrders.length} {tr('pesanan', 'orders')}</span>
          </div>

          {/* List of Received Orders (Compact, using Modal Dialog for Waybill list) */}
          {filteredReceivedOrders.length === 0 ? (
            <Card className="p-8 text-center text-neutral-400 space-y-3 border-[#24282C] bg-[#14171A]">
              <PackageCheck className="w-10 h-10 text-neutral-600 mx-auto" />
              <p className="text-sm font-semibold text-neutral-300">
                {hasActiveFilters
                  ? tr('Tidak ada data Pesanan Masuk yang cocok dengan filter pencarian.', 'No Receiver Order data matches your search filters.')
                  : tr('Tidak ada data Pesanan Masuk aktif.', 'No active Receiver Order data.')}
              </p>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                {hasActiveFilters
                  ? tr('Silakan coba ubah kata kunci atau hapus filter yang sedang aktif.', 'Please try changing your keywords or clearing active filters.')
                  : tr('Belum ada Pesanan Masuk yang disetujui untuk dipantau.', 'No approved Receiver Orders available to monitor yet.')}
              </p>
              {hasActiveFilters && (
                <Button size="sm" variant="ghost" icon={RotateCcw} onClick={handleResetFilters} className="mx-auto">
                  {tr('Reset Filter', 'Reset Filters')}
                </Button>
              )}
            </Card>
          ) : (
            <div className="space-y-3.5">
              {filteredReceivedOrders.map((ro) => {
                const fulfillmentVolPct = ro.targetVolume > 0
                  ? Math.min(100, Math.round((ro.totalVolume / ro.targetVolume) * 100))
                  : (ro.totalVolume > 0 ? 100 : 0);

                return (
                  <Card
                    key={ro.id}
                    className="p-4 sm:p-5 border-[#24282C] bg-[#14171A] space-y-3.5"
                  >
                    {/* Header Row */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#202428]">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                          <span className="font-bold text-[#F4511E] bg-[#F4511E]/10 px-2.5 py-1 rounded border border-[#F4511E]/30 text-xs">
                            {ro.nomorRO}
                          </span>
                          <span className="text-neutral-400 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-neutral-500" />
                            {ro.tanggal}
                          </span>
                          <Badge
                            size="xs"
                            variant={
                              ro.status === 'Selesai Kirim'
                                ? 'success'
                                : ro.status === 'Dalam Pengiriman'
                                  ? 'primary'
                                  : 'neutral'
                            }
                            dot
                          >
                            {getDeliveryStatusLabel(ro.status)}
                          </Badge>
                          <Badge size="xs" variant={ro.isPpn ? 'primary' : 'neutral'}>
                            {ro.isPpn ? tr('PKP (PPN 11%)', 'PKP (VAT 11%)') : tr('Non-PPN', 'Non-VAT')}
                          </Badge>
                        </div>

                        <div className="text-base font-bold text-white flex items-center gap-2 pt-0.5">
                          <span>{ro.customer}</span>
                          <span className="text-neutral-600">&bull;</span>
                          <span className="text-amber-400 font-semibold">{ro.material}</span>
                        </div>

                        {ro.customerAddress && (
                          <p className="text-xs text-neutral-400 font-sans line-clamp-1">
                            {ro.customerAddress}
                          </p>
                        )}
                      </div>

                      {/* Right Action: Create New Waybill Button & PO Info */}
                      <div className="flex flex-col sm:flex-row md:flex-col items-start md:items-end justify-between gap-2">
                        <div className="font-mono text-xs text-neutral-400">
                          <span>{tr('No. PO:', 'PO No.:')} </span>
                          <strong className="text-white font-semibold">
                            {ro.poNumber === 'MENUNGGU SURAT JALAN PERTAMA'
                              ? tr('MENUNGGU SURAT JALAN PERTAMA', 'AWAITING FIRST GOOD ISSUE')
                              : (ro.poNumber || tr('DRAF (Menunggu Surat Jalan 1)', 'DRAFT (Awaiting Good Issue 1)'))}
                          </strong>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Button
                            size="xs"
                            variant="primary"
                            icon={Plus}
                            onClick={() => {
                              navigate('/surat-jalan', {
                                state: {
                                  fromPreOrder: true,
                                  preOrderId: ro.preOrderId,
                                  nomorRO: ro.nomorRO,
                                  nomorRo: ro.nomorRO,
                                  nomorPo: ro.poNumber,
                                  customer: ro.customer,
                                  materialName: ro.material,
                                },
                              });
                              addToast(tr(`Membuka form Surat Jalan untuk ${ro.nomorRO}`, `Opening Good Issue form for ${ro.nomorRO}`), 'info');
                            }}
                            className="bg-[#F4511E] hover:bg-[#ff6b3d] text-white font-semibold shadow-sm cursor-pointer"
                          >
                            {tr('Buat Surat Jalan', 'Create Good Issue')}
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setActiveTab('ledger');
                              toggleExpand(ro.id);
                            }}
                            className="cursor-pointer"
                          >
                            {tr('Buku Jurnal', 'Journal Ledger')}
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Primary Delivery Volume Progress (m³) & Secondary Good Issue (GI) Info */}
                    <div className="bg-[#111315] p-3.5 rounded-lg border border-[#1F2327] space-y-2.5 font-mono">
                      {/* Row 1: Volume Progress Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                        <div className="flex items-center gap-2 text-neutral-300 font-medium">
                          <TrendingUp className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="text-white font-semibold">{tr('Progress Kubikasi Terkirim:', 'Delivered Volume Progress:')}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-amber-400 text-sm sm:text-base">
                            {formatVolume(ro.totalVolume, ro.satuan)}
                          </span>
                          <span className="text-neutral-500 font-normal">/</span>
                          <span className="text-neutral-300 font-medium">
                            {formatVolume(ro.targetVolume, ro.satuan)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[11px] font-bold">
                            {fulfillmentVolPct}%
                          </span>
                        </div>
                      </div>

                      {/* Row 2: Prominent Volume Progress Bar */}
                      <div className="w-full h-2 rounded-full bg-[#1C1F23] overflow-hidden">
                        <div
                          className="h-full bg-linear-to-r from-amber-500 to-[#F4511E] transition-all duration-300"
                          style={{ width: `${fulfillmentVolPct}%` }}
                        />
                      </div>

                      {/* Row 3: Subline Volume Detail */}
                      <div className="flex items-center justify-between text-[11px] text-neutral-400">
                        <span>
                          {tr('Sisa volume:', 'Remaining volume:')} <strong className="text-neutral-200">{formatVolume(ro.sisaVolume, ro.satuan)}</strong>
                        </span>
                        <span className={ro.status === 'Selesai Kirim' ? 'text-emerald-400 font-semibold' : 'text-neutral-400'}>
                          {ro.status === 'Selesai Kirim'
                            ? tr('✓ Kuota Volume Terpenuhi', '✓ Volume Quota Fulfilled')
                            : tr(`${fulfillmentVolPct}% terealisasi`, `${fulfillmentVolPct}% realized`)}
                        </span>
                      </div>

                      {/* Row 4: Secondary Informational Element — Total Good Issues (GI) */}
                      <div className="flex items-center justify-between text-[11px] text-neutral-400 pt-2 border-t border-[#1C2024]">
                        <div className="flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                          <span className="text-neutral-400">{tr('Total Surat Jalan:', 'Total Good Issues:')}</span>
                          <strong className="text-neutral-200 font-semibold">{ro.totalSj} {tr('dokumen terbit', 'documents issued')}</strong>
                        </div>
                        <span className="text-[10px] text-neutral-500">
                          {ro.totalSj > 0 ? tr('Berdasarkan catatan riil pengiriman', 'Based on actual delivery records') : tr('Belum ada pengiriman', 'No deliveries yet')}
                        </span>
                      </div>
                    </div>

                    {/* Compact Waybill Modal Trigger Bar (Clean, replaces tall inline table) */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2.5 border-t border-[#202428]">
                      <div className="flex items-center gap-2 text-xs font-mono text-neutral-400">
                        <FileText className="w-3.5 h-3.5 text-[#F4511E]" />
                        <span>{tr('Dokumen Pengiriman:', 'Delivery Documents:')} </span>
                        <strong className="text-white font-bold">{ro.suratJalanDetails.length} {tr('Surat Jalan Terbit', 'Good Issues Issued')}</strong>
                        <span className="text-neutral-500">&bull; {tr('Realisasi:', 'Realization:')} {formatVolume(ro.totalVolume, ro.satuan)}</span>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <Button
                          size="xs"
                          variant="outline"
                          icon={Eye}
                          onClick={() => setSelectedOrderForModal(ro)}
                          className="border-[#2D3339] hover:border-[#F4511E] text-white font-medium cursor-pointer"
                        >
                          {tr('Lihat Daftar Surat Jalan', 'View Good Issues')} ({ro.suratJalanDetails.length})
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: BUKU BESAR JURNAL GI (REKAPAN INVOICE & BKK VENDOR) */}
      {/* ============================================================== */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          {/* Aggregate KPI Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">
                {tr('Total Surat Jalan', 'Total Good Issues')}
              </div>
              <div className="text-base sm:text-lg font-bold text-white font-mono mt-0.5">
                {stats.totalSj} <span className="text-xs font-normal text-neutral-400">{tr('Dokumen', 'Documents')}</span>
              </div>
            </div>

            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">
                {tr('Total Kubikasi', 'Total Volume')}
              </div>
              <div className="text-base sm:text-lg font-bold text-amber-400 font-mono mt-0.5">
                {formatVolume(stats.totalVol)}
              </div>
            </div>

            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">
                {tr('Dasar Faktur (Piutang)', 'Invoice Base (AR)')}
              </div>
              <div className="text-base sm:text-lg font-bold text-white font-mono mt-0.5">
                {formatCurrency(stats.totalJual)}
              </div>
            </div>

            <div className="bg-[#131517] border border-[#24282C] rounded-lg p-3">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">
                {tr('Estimasi Laba Kotor', 'Estimated Gross Profit')}
              </div>
              <div className="text-base sm:text-lg font-bold text-emerald-400 font-mono mt-0.5">
                {formatCurrency(stats.totalMargin)}
              </div>
            </div>
          </div>

          {/* Section Sub-Header */}
          <div className="flex items-center justify-between text-xs font-mono text-neutral-400 px-1">
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>{tr('Daftar Rekapan Siap Tagih & Bukti Kas Keluar:', 'Billable & Cash Out Ready Journal List:')}</span>
            </span>
            <span>{tr('Menampilkan', 'Showing')} <strong className="text-white">{filteredData.length}</strong> {tr('dari', 'of')} {(rekapanList || []).length} {tr('berkas', 'records')}</span>
          </div>

          {/* Rekapan Result List */}
          {filteredData.length === 0 ? (
            <Card className="p-8 text-center text-neutral-400 space-y-3 border-[#24282C] bg-[#14171A]">
              <Layers className="w-10 h-10 text-neutral-600 mx-auto" />
              <p className="text-sm font-semibold text-neutral-300">
                {hasActiveFilters
                  ? tr('Tidak ada berkas rekapan yang cocok dengan filter pencarian.', 'No journal records match your search filters.')
                  : tr('Belum ada data Buku Besar Rekapan Jurnal.', 'No Good Issue Journal Ledger data yet.')}
              </p>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                {hasActiveFilters
                  ? tr('Silakan coba ubah kata kunci pencarian atau sesuaikan filter pelanggan/tanggal.', 'Please try changing your search keywords or adjusting customer/date filters.')
                  : tr('Rekapan Jurnal harian otomatis dibuat saat Surat Jalan pertama pada tanggal tersebut diterbitkan (bukan saat Pesanan Masuk disetujui).', 'Daily Good Issue journals are automatically created when the first Good Issue on that date is issued (not when the Receiver Order is approved).')}
              </p>
              {hasActiveFilters && (
                <Button size="sm" variant="ghost" icon={RotateCcw} onClick={handleResetFilters} className="mx-auto">
                  {tr('Reset Filter', 'Reset Filters')}
                </Button>
              )}
            </Card>
          ) : (
            <div className="space-y-4">
              {groupedLedgerData.map((group) => {
                const isGroupCollapsed = collapsedRoKeys.has(group.roKey);
                return (
                  <div
                    key={group.roKey}
                    className="rounded-xl border border-[#24282C] bg-[#111315]/80 p-3 sm:p-3.5 space-y-2.5"
                  >
                    {/* RO Group Header */}
                    <button
                      type="button"
                      onClick={() => toggleRoGroupCollapse(group.roKey)}
                      className={`w-full flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-xs text-left cursor-pointer hover:opacity-90 transition-opacity ${isGroupCollapsed ? '' : 'pb-2 border-b border-[#1E2226]'
                        }`}
                      title={isGroupCollapsed ? tr('Tampilkan daftar jurnal pesanan ini', 'Show this order journal list') : tr('Sembunyikan daftar jurnal pesanan ini', 'Hide this order journal list')}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#F4511E] bg-[#F4511E]/10 px-2 py-0.5 rounded border border-[#F4511E]/30">
                          {tr('Pesanan:', 'Order:')} {group.nomorRO}
                        </span>
                        <span className="text-white font-semibold">{group.customer}</span>
                        {group.material && group.material !== '-' && (
                          <>
                            <span className="text-neutral-600">&bull;</span>
                            <span className="text-amber-400 font-semibold">{group.material}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                        <span className="px-2 py-0.5 rounded bg-[#181B1E] border border-[#262A2F] text-neutral-300">
                          {group.journals.length} {tr('Jurnal', 'Journals')}
                        </span>
                        <span>
                          {tr('Total:', 'Total:')} <strong className="text-amber-400">{formatVolume(group.totalVolume, group.satuan)}</strong>
                        </span>
                        <span className="p-1 rounded bg-[#181B1E] border border-[#262A2F] text-neutral-300">
                          {isGroupCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </button>

                    {/* Journals in this RO (Newest -> Oldest) */}
                    {!isGroupCollapsed && (
                      <div className="space-y-2.5">
                        {group.journals.map((rek) => {
                          const isExpanded = expandedCardIds.has(rek.id);
                          const details = Array.isArray(rek.suratJalanDetails) ? rek.suratJalanDetails : [];
                          const pendingSjs = getJournalPendingSjs(rek, suratJalanList);
                          const journalSjs = rek.statusLock === 'LOCKED' ? details : pendingSjs;
                          const pendingMatSummary = rek.statusLock !== 'LOCKED' && pendingSjs.length > 0
                            ? Object.values(
                              pendingSjs.reduce((acc, sj) => {
                                const mat = sj.material || rek.material || 'MATERIAL';
                                if (!acc[mat]) acc[mat] = { material: mat, ritase: 0, volume: 0 };
                                acc[mat].ritase += 1;
                                acc[mat].volume = Number((acc[mat].volume + (Number(sj.volumeAkhir) || 0)).toFixed(2));
                                return acc;
                              }, {})
                            )
                            : [];
                          const targetVol = Number(rek.targetVolume) || 0;
                          const currentVol = Number(rek.totalVolume) || 0;
                          const fulfillmentPct = targetVol > 0
                            ? Math.min(100, Math.round((currentVol / targetVol) * 100))
                            : (currentVol > 0 ? 100 : 0);
                          const isCompleted = targetVol > 0 && currentVol >= targetVol;
                          const hasLockedJurnal =
                            rek.statusLock === 'LOCKED' ||
                            (rekapanList || []).some(
                              (r) =>
                                r.statusLock === 'LOCKED' &&
                                ((rek.preOrderId && r.preOrderId === rek.preOrderId) ||
                                  (rek.nomorRO && r.nomorRO === rek.nomorRO))
                            );

                          return (
                            <motion.div
                              key={rek.id}
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.15 }}
                            >
                              <Card
                                className="p-3.5 sm:p-4 space-y-3 border-[#24282C] bg-[#14171A]"
                              >
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                                  <div className="space-y-1.5 flex-1">
                                    <div className="flex items-center gap-2 font-mono text-xs flex-wrap">
                                      {rek.nomorRO && (
                                        <span className="font-bold text-[#F4511E] bg-[#F4511E]/10 px-2 py-0.5 rounded border border-[#F4511E]/30">
                                          {tr('Pesanan:', 'Order:')} {rek.nomorRO}
                                        </span>
                                      )}
                                      <span className="text-neutral-400 flex items-center gap-1">
                                        <Calendar className="w-3 h-3 text-neutral-500" />
                                        {rek.tanggal}
                                      </span>
                                      <Badge size="xs" variant={rek.isPpn ? 'primary' : 'neutral'}>
                                        {rek.isPpn ? tr('PPN 11%', 'VAT 11%') : tr('Non-PPN', 'Non-VAT')}
                                      </Badge>
                                      <Badge
                                        size="xs"
                                        variant={
                                          rek.status === 'Selesai Kirim'
                                            ? 'success'
                                            : rek.status === 'Dalam Pengiriman'
                                              ? 'primary'
                                              : 'neutral'
                                        }
                                        dot
                                      >
                                        {getDeliveryStatusLabel(rek.status)}
                                      </Badge>
                                      {rek.statusLock === 'LOCKED' ? (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                                          <Lock className="w-3 h-3" />
                                          <span>LOCKED</span>
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 font-mono">
                                          <AlertCircle className="w-3 h-3" />
                                          <span>OPEN</span>
                                        </span>
                                      )}
                                    </div>

                                    <div className="text-sm font-bold text-white flex items-center gap-2">
                                      <span>{rek.customer}</span>
                                      <span className="text-neutral-600">&bull;</span>
                                      <span className="text-amber-400 font-semibold">{rek.material}</span>
                                    </div>

                                    {(() => {
                                      let summaryItems = [];
                                      if (typeof rek.itemsSummary === 'string') {
                                        try { summaryItems = JSON.parse(rek.itemsSummary); } catch (e) { summaryItems = []; }
                                      } else if (Array.isArray(rek.itemsSummary)) {
                                        summaryItems = rek.itemsSummary;
                                      }
                                      const rootSummaryItems = summaryItems.filter(
                                        (sm) => sm && (sm.parentRoMaterialId === null || sm.parentRoMaterialId === undefined)
                                      );
                                      const displaySummary = rootSummaryItems.length > 0 ? rootSummaryItems : pendingMatSummary;
                                      if (displaySummary.length > 0) {
                                        return (
                                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                            <span className="text-[10px] text-neutral-400 font-mono">
                                              {rek.statusLock === 'LOCKED' ? tr('Katalog Material:', 'Material Catalog:') : tr('Material (Menunggu Kunci):', 'Material (Awaiting Lock):')}
                                            </span>
                                            {displaySummary.map((sm, sIdx) => (
                                              <span key={sIdx} className="text-[10px] bg-neutral-900 border border-neutral-700 text-amber-300 px-2 py-0.5 rounded font-mono">
                                                {sm.material || sm.materialNama || rek.material || 'MATERIAL'}: {formatVolume(sm.volume, sm.satuan || 'm3')} ({sm.ritase ?? sm.jumlahSj ?? sm.count ?? 0} {tr('SJ', 'GI')})
                                              </span>
                                            ))}
                                          </div>
                                        );
                                      }
                                      return null;
                                    })()}

                                    <div className="text-xs text-neutral-400 font-mono flex items-center gap-2 flex-wrap">
                                      <span className="bg-[#1C1F22] px-1.5 py-0.5 rounded text-neutral-300">
                                        PO: {rek.poNumber === 'MENUNGGU SURAT JALAN PERTAMA'
                                          ? tr('MENUNGGU SURAT JALAN PERTAMA', 'AWAITING FIRST GOOD ISSUE')
                                          : (rek.poNumber || tr('DRAF (Menunggu Surat Jalan 1)', 'DRAFT (Awaiting Good Issue 1)'))}
                                      </span>
                                      <span>&bull;</span>
                                      <span className="text-white font-medium">
                                        {rek.statusLock === 'LOCKED'
                                          ? tr(`${details.length || rek.totalSj} Surat Jalan (Terkunci)`, `${details.length || rek.totalSj} Good Issues (Locked)`)
                                          : tr(`${pendingSjs.length} Surat Jalan (Menunggu Kunci)`, `${pendingSjs.length} Good Issues (Awaiting Lock)`)}
                                      </span>
                                      <span>&bull;</span>
                                      <span>
                                        {tr('Realisasi:', 'Realization:')} <strong className="text-amber-400 font-bold">{formatVolume(currentVol, rek.satuan || 'm3')}</strong>
                                        {targetVol > 0 && (
                                          <span className="text-neutral-400 font-normal"> / {formatVolume(targetVol, rek.satuan || 'm3')} ({fulfillmentPct}%)</span>
                                        )}
                                      </span>
                                    </div>

                                    {/* Delivery Progress Bar */}
                                    {targetVol > 0 && (
                                      <div className="w-full max-w-md h-1.5 rounded-full bg-[#1C1F23] overflow-hidden mt-1">
                                        <div
                                          className="h-full bg-[#F4511E] transition-all duration-300"
                                          style={{ width: `${fulfillmentPct}%` }}
                                        />
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex flex-col sm:flex-row md:flex-col items-start md:items-end justify-between sm:justify-end gap-2 font-mono text-xs border-t md:border-t-0 pt-2.5 md:pt-0 border-[#202326]">
                                    <div className="space-y-0.5 text-right w-full sm:w-auto">
                                      <div className="flex justify-between sm:justify-end gap-3">
                                        <span className="text-neutral-400">{tr('Dasar Faktur (Piutang):', 'Invoice Base (AR):')}</span>
                                        <strong className="text-white font-bold">
                                          {formatCurrency(rek.nominalJual)}
                                        </strong>
                                      </div>
                                      <div className="flex justify-between sm:justify-end gap-3">
                                        <span className="text-neutral-500">{tr('Dasar Bukti Kas Keluar:', 'Supplier Cash Out Base:')}</span>
                                        <strong className="text-neutral-300">
                                          {formatCurrency(rek.nominalBeli)}
                                        </strong>
                                      </div>
                                    </div>

                                    {/* Operational Shortcuts & Modal Button */}
                                    <div className="flex items-center gap-1.5 mt-1 pt-1.5 border-t border-[#22262A] w-full sm:w-auto justify-end flex-wrap">
                                      {rek.statusLock !== 'LOCKED' ? (
                                        <Button
                                          size="xs"
                                          variant="warning"
                                          icon={Lock}
                                          isLoading={lockingId === rek.id}
                                          onClick={() => handleOpenLockModal(rek)}
                                          className="bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                          title={tr('Kunci Jurnal dan segel seluruh Surat Jalan hari ini', 'Lock Journal and seal all Good Issues for today')}
                                        >
                                          {tr('Kunci Jurnal', 'Lock Journal')}
                                        </Button>
                                      ) : (
                                        <Button
                                          size="xs"
                                          variant="outline"
                                          icon={Unlock}
                                          isLoading={unlockingId === rek.id}
                                          disabled={Boolean(rek.hasActiveBkk || rek.hasActiveInvoice)}
                                          onClick={() => handleOpenUnlockModal(rek)}
                                          className={
                                            rek.hasActiveBkk || rek.hasActiveInvoice
                                              ? 'opacity-40 cursor-not-allowed border-neutral-800 text-neutral-500'
                                              : 'border-amber-500/40 hover:border-amber-400 text-amber-400 hover:bg-amber-500/10 cursor-pointer'
                                          }
                                          title={
                                            rek.hasActiveBkk || rek.hasActiveInvoice
                                              ? tr('Jurnal tidak dapat dibuka kuncinya karena sudah terikat Bukti Kas Keluar atau Faktur aktif.', 'Journal cannot be unlocked because it is already linked to an active Cash Out or Invoice.')
                                              : tr('Buka kunci Jurnal untuk menambah Surat Jalan yang terlewat', 'Unlock Journal to add missed Good Issues')
                                          }
                                        >
                                          {tr('Buka Kunci Jurnal', 'Unlock Journal')}
                                        </Button>
                                      )}
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        icon={Clock}
                                        onClick={() => handleOpenAuditTrail(rek.id, rek.nomorRO || rek.id)}
                                        className="border-[#2D3339] hover:border-amber-500 text-neutral-300 hover:text-white cursor-pointer"
                                        title={tr('Lihat riwayat audit kunci dan buka kunci jurnal ini', 'View Lock/Unlock audit history for this journal')}
                                      >
                                        {tr('Riwayat Audit', 'Audit Log')}
                                      </Button>
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        icon={FileText}
                                        onClick={() => {
                                          const journalTotalVol = rek.statusLock === 'LOCKED'
                                            ? currentVol
                                            : Number(journalSjs.reduce((sum, d) => sum + (Number(d.volumeAkhir) || 0), 0).toFixed(2));
                                          setSelectedOrderForModal({
                                            ...rek,
                                            isJournalScoped: true,
                                            hasLockedJurnal,
                                            suratJalanDetails: journalSjs,
                                            totalSj: journalSjs.length,
                                            totalVolume: journalTotalVol,
                                          });
                                        }}
                                        className="border-[#2D3339] hover:border-[#F4511E] text-white cursor-pointer"
                                      >
                                        {tr('Daftar Surat Jalan', 'Good Issue List')} ({journalSjs.length})
                                      </Button>
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        disabled={!hasLockedJurnal}
                                        onClick={() => {
                                          if (!hasLockedJurnal) {
                                            addToast(
                                              tr(
                                                `Pesanan ${rek.nomorRO || rek.id} belum memiliki Jurnal yang terkunci. Kunci minimal 1 Jurnal harian sebelum membuat Bukti Kas Keluar.`,
                                                `Order ${rek.nomorRO || rek.id} has no locked Journal yet. Lock at least 1 daily Journal before creating a Cash Out.`
                                              ),
                                              'error'
                                            );
                                            return;
                                          }
                                          navigate('/bkk', { state: { order: rek, fromRekapan: true, activeTab: 'create' } });
                                          addToast(tr(`Beralih ke Bukti Kas Keluar untuk ${rek.nomorRO || rek.id}`, `Switching to Cash Out for ${rek.nomorRO || rek.id}`), 'info');
                                        }}
                                        className={
                                          !hasLockedJurnal
                                            ? 'opacity-40 cursor-not-allowed border-neutral-800 text-neutral-500 hover:border-neutral-800 hover:text-neutral-500'
                                            : 'cursor-pointer'
                                        }
                                        title={
                                          !hasLockedJurnal
                                            ? tr('Minimal 1 Jurnal harus dikunci sebelum Bukti Kas Keluar dapat dibuat.', 'At least 1 Journal must be locked before creating a Cash Out.')
                                            : tr('Proses ke Bukti Kas Keluar', 'Proceed to Cash Out')
                                        }
                                      >
                                        {tr('Buat Bukti Kas Keluar', 'To Cash Out')} {!hasLockedJurnal && tr('(Terkunci)', '(Locked)')}
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              </Card>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL DIALOG: DAFTAR SURAT JALAN PER ORDER (POP-UP WINDOW)     */}
      {/* ============================================================== */}
      <Modal
        isOpen={Boolean(selectedOrderForModal)}
        onClose={() => setSelectedOrderForModal(null)}
        title={
          selectedOrderForModal?.isJournalScoped
            ? tr(`Daftar Surat Jalan Jurnal — ${selectedOrderForModal?.id || ''}`, `Journal Good Issues — ${selectedOrderForModal?.id || ''}`)
            : tr(`Daftar Surat Jalan — ${selectedOrderForModal?.nomorRO || ''}`, `Good Issues — ${selectedOrderForModal?.nomorRO || ''}`)
        }
        subtitle={
          selectedOrderForModal?.isJournalScoped
            ? tr(
              `Pesanan: ${selectedOrderForModal?.nomorRO || ''} • Tanggal Surat Jalan: ${selectedOrderForModal?.tanggal || '-'} • Status: ${selectedOrderForModal?.statusLock || 'TERBUKA'} • ${selectedOrderForModal?.customer || ''}`,
              `Order: ${selectedOrderForModal?.nomorRO || ''} • Good Issue Date: ${selectedOrderForModal?.tanggal || '-'} • Status: ${selectedOrderForModal?.statusLock || 'OPEN'} • ${selectedOrderForModal?.customer || ''}`
            )
            : `${selectedOrderForModal?.customer || ''} • Material: ${selectedOrderForModal?.material || ''} • ${tr('No. PO:', 'PO No.:')} ${selectedOrderForModal?.poNumber === 'MENUNGGU SURAT JALAN PERTAMA' ? tr('MENUNGGU SURAT JALAN PERTAMA', 'AWAITING FIRST GOOD ISSUE') : (selectedOrderForModal?.poNumber || tr('DRAF', 'DRAFT'))}`
        }
        maxWidth="max-w-5xl"
      >
        {selectedOrderForModal && (
          <div className="space-y-4 p-4 text-xs font-sans">
            {/* Quick Metrics Bar inside Modal */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#181B1E] p-3 rounded-lg border border-[#262A2E] font-mono">
              <div>
                <div className="text-[10px] text-neutral-400 uppercase tracking-wider">{tr('Target Pesanan', 'Order Target')}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {formatVolume(selectedOrderForModal.targetVolume, selectedOrderForModal.satuan)}
                </div>
                <div className="text-[10px] text-neutral-500 mt-0.5">
                  {tr('Total kuota volume pesanan', 'Total order volume quota')}
                </div>
              </div>

              <div>
                <div className="text-[10px] text-neutral-400 uppercase tracking-wider">{tr('Realisasi Terkirim', 'Delivered Realization')}</div>
                <div className="text-sm font-bold text-amber-400 mt-0.5">
                  {formatVolume(selectedOrderForModal.totalVolume, selectedOrderForModal.satuan)}
                </div>
                <div className="text-[10px] text-neutral-500 mt-0.5">
                  {selectedOrderForModal.targetVolume > 0
                    ? `${Math.min(100, Math.round((selectedOrderForModal.totalVolume / selectedOrderForModal.targetVolume) * 100))}% ${tr('target terpenuhi', 'target fulfilled')}`
                    : '-'}
                </div>
              </div>

              <div>
                <div className="text-[10px] text-neutral-400 uppercase tracking-wider">{tr('Surat Jalan Terbit', 'Good Issues Issued')}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {selectedOrderForModal.suratJalanDetails.length} <span className="text-xs font-normal text-neutral-400">{tr('Surat Jalan', 'Good Issues')}</span>
                </div>
                <div className="text-[10px] text-neutral-500 mt-0.5">
                  {selectedOrderForModal.suratJalanDetails.length > 0
                    ? `${selectedOrderForModal.suratJalanDetails.length} ${tr('dokumen riil tercatat', 'actual documents recorded')}`
                    : tr('Belum ada Surat Jalan terbit', 'No Good Issue issued yet')}
                </div>
              </div>

              <div>
                <div className="text-[10px] text-neutral-400 uppercase tracking-wider">{tr('Status Pengiriman', 'Delivery Status')}</div>
                <div className="mt-1">
                  <Badge
                    size="xs"
                    variant={
                      selectedOrderForModal.status === 'Selesai Kirim'
                        ? 'success'
                        : selectedOrderForModal.status === 'Dalam Pengiriman'
                          ? 'primary'
                          : 'neutral'
                    }
                    dot
                  >
                    {getDeliveryStatusLabel(selectedOrderForModal.status)}
                  </Badge>
                </div>
                <div className="text-[10px] text-neutral-500 mt-1">
                  {selectedOrderForModal.isPpn ? tr('PKP (PPN 11%)', 'PKP (VAT 11%)') : tr('Non-PPN', 'Non-VAT')}
                </div>
              </div>
            </div>

            {/* Table of Waybills */}
            {selectedOrderForModal.suratJalanDetails.length === 0 ? (
              <div className="p-8 rounded-lg bg-[#111315] border border-dashed border-[#2B3037] text-center text-xs text-neutral-400 font-mono space-y-2">
                <Truck className="w-8 h-8 text-neutral-600 mx-auto" />
                <p className="font-semibold text-neutral-300">{tr('Belum ada Surat Jalan yang diterbitkan untuk pesanan ini.', 'No Good Issues have been issued for this order yet.')}</p>
                <p className="text-neutral-500">
                  {tr(
                    'Klik tombol "+ Buat Surat Jalan Baru" di bawah untuk menerbitkan dokumen pengiriman armada pertama.',
                    'Click the "+ Create New Good Issue" button below to issue the first fleet delivery document.'
                  )}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#22262A] bg-[#111315]">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead>
                    <tr className="bg-[#181B1E] text-[11px] text-neutral-400 uppercase tracking-wider border-b border-[#22262A]">
                      <th className="py-2.5 px-3">{tr('No. PO Pelanggan', 'Customer PO No.')}</th>
                      <th className="py-2.5 px-3">{tr('Material', 'Material')}</th>
                      <th className="py-2.5 px-3">{tr('Nopol Armada', 'Fleet Plate No.')}</th>
                      <th className="py-2.5 px-3">{tr('Tgl Surat Jalan & Waktu', 'Good Issue Date & Time')}</th>
                      <th className="py-2.5 px-3">{tr('Jadwal Kirim', 'Delivery Schedule')}</th>
                      <th className="py-2.5 px-3">{tr('No. Nota Timbangan', 'Weighbridge Ticket No.')}</th>
                      <th className="py-2.5 px-3">{tr('Dimensi Bak (P×L×T)', 'Bed Dimensions (L×W×H)')}</th>
                      <th className="py-2.5 px-3 text-right">{tr('Volume Riil', 'Actual Volume')}</th>
                      <th className="py-2.5 px-3 text-center">{tr('Status Kirim', 'Delivery Status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#22262A]">
                    {selectedOrderForModal.suratJalanDetails.map((sj, idx) => (
                      <tr key={sj.id || idx} className="hover:bg-[#16181B] transition-colors">
                        <td className="py-2.5 px-3 text-neutral-200 font-medium">
                          {(() => {
                            const rawPo =
                              sj.nomorPoCustomer ||
                              sj.poNumber ||
                              selectedOrderForModal.nomorPoCustomer ||
                              selectedOrderForModal.poNumber ||
                              '';
                            const cleanPo = String(rawPo).trim();
                            if (
                              !cleanPo ||
                              cleanPo.startsWith('RO-') ||
                              cleanPo === selectedOrderForModal.nomorRO ||
                              cleanPo === 'MENUNGGU SURAT JALAN PERTAMA'
                            ) {
                              return '-';
                            }
                            return cleanPo;
                          })()}
                        </td>
                        <td className="py-2.5 px-3 text-amber-300 font-semibold">
                          {sj.material || sj.materialNama || selectedOrderForModal.material || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-neutral-300 font-medium">
                          {sj.nopol}
                        </td>
                        <td className="py-2.5 px-3 text-neutral-300">
                          {sj.tanggalDibuat || sj.tanggal} <span className="text-neutral-500">{sj.waktu || ''}</span>
                        </td>
                        <td className="py-2.5 px-3 text-sky-300">
                          {sj.tanggalJadwal || sj.tanggalDibuat || sj.tanggal || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-neutral-300 min-w-[170px]">
                          {editingNotaSjId === sj.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editingNotaValue}
                                onChange={(e) => setEditingNotaValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveNota(sj);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancelEditNota();
                                  }
                                }}
                                placeholder={tr('Input No. Nota...', 'Enter Ticket No...')}
                                autoFocus
                                disabled={savingNotaSjId === sj.id}
                                className="w-28 bg-[#0E1012] border border-[#F4511E]/60 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#F4511E]"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveNota(sj)}
                                disabled={savingNotaSjId === sj.id}
                                className="p-1 rounded bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/40 transition-colors cursor-pointer disabled:opacity-50"
                                title={tr('Simpan No. Nota', 'Save Ticket No.')}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelEditNota}
                                disabled={savingNotaSjId === sj.id}
                                className="p-1 rounded bg-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                                title={tr('Batal', 'Cancel')}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 group">
                              <span className={sj.nomorNota ? 'text-white font-medium' : 'text-neutral-500 italic'}>
                                {sj.nomorNota || tr('Belum diisi', 'Not filled')}
                              </span>
                              {sj.status !== 'DIBATALKAN' && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNota(sj)}
                                  className="p-1 rounded text-neutral-500 hover:text-[#F4511E] hover:bg-[#F4511E]/10 transition-colors cursor-pointer"
                                  title={tr('Isi / Edit No. Nota Timbangan', 'Enter / Edit Weighbridge Ticket No.')}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-neutral-400">
                          {sj.panjangCm || '-'} &times; {sj.lebarCm || '-'} &times; {sj.tinggiCm || '-'}
                          {sj.koreksiTinggiCm ? (
                            <span className="text-amber-400 text-[10px]"> (K: {sj.koreksiTinggiCm}cm)</span>
                          ) : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-400">
                          {formatVolume(sj.volumeAkhir)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950/40 text-emerald-400 border border-emerald-500/20 font-semibold">
                            {(!sj.status || sj.status === 'Selesai') ? tr('Selesai', 'Completed') : sj.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Footer Actions inside Modal — Clean, Symmetrical & Aligned */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3.5 border-t border-[#22262A]">
              {/* Left Side: Close button & summary count */}
              <div className="flex items-center gap-3 order-2 sm:order-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedOrderForModal(null)}
                  className="h-9 px-4 text-xs font-medium border-[#2A2E33] hover:border-neutral-500 text-neutral-300 hover:text-white cursor-pointer"
                >
                  {tr('Tutup', 'Close')}
                </Button>
                <div className="text-xs text-neutral-400 font-mono hidden md:block">
                  {tr('Total:', 'Total:')} <strong className="text-white">{selectedOrderForModal.suratJalanDetails.length} {tr('Surat Jalan', 'Good Issues')}</strong> &bull; {tr('Terkirim:', 'Delivered:')} <strong className="text-amber-400">{formatVolume(selectedOrderForModal.totalVolume, selectedOrderForModal.satuan)}</strong>
                </div>
              </div>

              {/* Right Side: Action Buttons (Invoice, Buat Surat Jalan Baru) */}
              <div className="flex items-center gap-2 order-1 sm:order-2 flex-wrap sm:flex-nowrap justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  icon={ExternalLink}
                  onClick={() => {
                    const ro = selectedOrderForModal;
                    setSelectedOrderForModal(null);
                    navigate('/invoices', {
                      state: {
                        order: ro,
                        fromRekapan: true,
                        activeTab: 'list',
                      },
                    });
                    addToast(tr(`Membuka daftar Faktur untuk ${ro.nomorRO}`, `Opening Invoice list for ${ro.nomorRO}`), 'info');
                  }}
                  className="h-9 px-3.5 text-xs border-[#2D3339] hover:border-[#F4511E] text-neutral-200 hover:text-white font-medium cursor-pointer flex-1 sm:flex-none justify-center whitespace-nowrap"
                  title={tr('Lihat modul Faktur terkait pesanan ini', 'View Invoice module for this order')}
                >
                  {tr('Faktur', 'Invoice')}
                </Button>

                <Button
                  size="sm"
                  variant="primary"
                  icon={Plus}
                  onClick={() => {
                    const ro = selectedOrderForModal;
                    setSelectedOrderForModal(null);
                    navigate('/surat-jalan', {
                      state: {
                        preOrderId: ro.preOrderId,
                        nomorRO: ro.nomorRO,
                        nomorPo: ro.poNumber,
                        customer: ro.customer,
                        materialName: ro.material,
                      },
                    });
                    addToast(tr(`Membuka form Surat Jalan untuk ${ro.nomorRO}`, `Opening Good Issue form for ${ro.nomorRO}`), 'info');
                  }}
                  className="h-9 px-4 text-xs bg-[#F4511E] hover:bg-[#D84315] text-white font-semibold cursor-pointer shadow-sm flex-1 sm:flex-none justify-center whitespace-nowrap"
                  title={tr('Terbitkan Surat Jalan baru', 'Issue a new Good Issue')}
                >
                  {tr('Buat Surat Jalan Baru', 'Create New Good Issue')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: AUDIT TRAIL JURNAL */}
      {/* ======================================================== */}
      <Modal
        isOpen={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        title={tr(
          `Jejak Audit Jurnal - ${selectedJurnalForAudit?.label || selectedJurnalForAudit?.id}`,
          `Journal Audit Trail - ${selectedJurnalForAudit?.label || selectedJurnalForAudit?.id}`
        )}
        subtitle={tr('Riwayat aktivitas kunci dan buka kunci Jurnal', 'History of Journal Lock and Unlock activities')}
      >
        <div className="p-4 space-y-4">
          {loadingAudit ? (
            <div className="py-8 text-center text-neutral-400 font-mono text-xs">
              {tr('Memuat log audit Jurnal...', 'Loading Journal audit logs...')}
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="py-8 text-center text-neutral-500 font-mono text-xs">
              {tr('Belum ada catatan aktivitas audit pada Jurnal ini.', 'No audit activity logs recorded for this Journal yet.')}
            </div>
          ) : (
            <div className="max-h-[60vh] overflow-y-auto space-y-2.5 font-mono text-xs">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-lg border border-[#24282C] bg-[#14171A] space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${log.action === 'LOCK' || log.action === 'AUTO_RELOCK'
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      }`}>
                      {log.action}
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      {log.timestamp}
                    </span>
                  </div>

                  <div className="text-neutral-300">
                    {tr('Oleh:', 'By:')} <strong className="text-white">{log.actorName || log.actor || 'System'}</strong>
                    {log.actorRole && (
                      <span className="ml-1.5 text-[10px] text-neutral-400">({log.actorRole})</span>
                    )}
                  </div>

                  {log.reason && (
                    <div className="text-neutral-400 text-[11px]">
                      {tr('Alasan:', 'Reason:')} <span className="italic text-neutral-300">{log.reason}</span>
                    </div>
                  )}

                  {(log.details || log.changesSummary) && (
                    <div className="text-[10px] text-neutral-400 bg-neutral-900/50 p-1.5 rounded break-all">
                      {tr('Detail:', 'Details:')} {typeof (log.details || log.changesSummary) === 'string'
                        ? (log.details || log.changesSummary)
                        : JSON.stringify(log.details || log.changesSummary)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-[#24282C] flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAuditModalOpen(false)}
            >
              {tr('Tutup', 'Close')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: LOCK JURNAL */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(lockModalJurnal)}
        onClose={() => {
          if (lockingId) return;
          setLockModalJurnal(null);
        }}
        title={tr('Konfirmasi Kunci Jurnal Harian', 'Confirm Daily Journal Lock')}
        subtitle={
          lockModalJurnal
            ? tr(
              `Pesanan: ${lockModalJurnal.nomorRO || '-'} • Tanggal: ${lockModalJurnal.tanggal || '-'}`,
              `Order: ${lockModalJurnal.nomorRO || '-'} • Date: ${lockModalJurnal.tanggal || '-'}`
            )
            : ''
        }
        maxWidth="max-w-md"
      >
        {lockModalJurnal && (
          <div className="p-4 space-y-4 font-mono text-xs">
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 leading-relaxed flex items-start gap-2.5">
              <Lock className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-emerald-300">
                  {tr('Kunci & Segel Jurnal Harian Ini?', 'Lock & Seal This Daily Journal?')}
                </p>
                <p className="text-neutral-300">
                  {tr(
                    `Semua Surat Jalan pada tanggal ${lockModalJurnal.tanggal || '-'} akan disegel dan terkunci. Setelah dikunci, Surat Jalan baru pada tanggal yang sama ditolak kecuali Surat Jalan terjadwal masa depan.`,
                    `All Good Issues on ${lockModalJurnal.tanggal || '-'} will be sealed and locked. Once locked, new Good Issues on the same date will be rejected except scheduled future Good Issues.`
                  )}
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(lockingId)}
                onClick={() => setLockModalJurnal(null)}
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                icon={Lock}
                isLoading={Boolean(lockingId)}
                onClick={handleConfirmLockJurnal}
                className="bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                {tr('Ya, Kunci Jurnal', 'Yes, Lock Journal')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL: UNLOCK JURNAL */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(unlockModalJurnal)}
        onClose={() => {
          if (unlockingId) return;
          setUnlockModalJurnal(null);
          setUnlockReason('');
        }}
        title={tr('Buka Kunci Jurnal Harian', 'Unlock Daily Journal')}
        subtitle={
          unlockModalJurnal
            ? tr(
              `Pesanan: ${unlockModalJurnal.nomorRO || '-'} • Tanggal: ${unlockModalJurnal.tanggal || '-'}`,
              `Order: ${unlockModalJurnal.nomorRO || '-'} • Date: ${unlockModalJurnal.tanggal || '-'}`
            )
            : ''
        }
        maxWidth="max-w-md"
      >
        {unlockModalJurnal && (
          <form onSubmit={handleConfirmUnlock} className="p-4 space-y-4 font-mono text-xs">
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 leading-relaxed">
              {language === 'en' ? (
                <>
                  Unlocking the Journal will change its status to <strong>OPEN</strong> so you can add missed Good Issues on <strong>{unlockModalJurnal.tanggal}</strong>.
                  New Good Issues will not be officially recorded into the Journal table until you lock this Journal again.
                </>
              ) : (
                <>
                  Membuka kunci Jurnal akan mengubah status Jurnal menjadi <strong>TERBUKA</strong> sehingga Anda dapat menambahkan Surat Jalan yang terlewat pada tanggal <strong>{unlockModalJurnal.tanggal}</strong>.
                  Surat Jalan baru tidak akan tercatat resmi ke tabel Jurnal sebelum Anda mengunci Jurnal ini kembali.
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-neutral-300">
                {tr('Alasan Buka Kunci Jurnal', 'Reason for Unlocking Journal')} <span className="text-rose-400">*</span>
              </label>
              <textarea
                rows={3}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder={tr('Contoh: Menambahkan Surat Jalan yang terlewat pada tanggal tersebut...', 'Example: Adding missed Good Issues on that date...')}
                required
                disabled={Boolean(unlockingId)}
                className="w-full rounded-lg bg-[#0E1012] border border-[#2D3339] px-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(unlockingId)}
                onClick={() => {
                  setUnlockModalJurnal(null);
                  setUnlockReason('');
                }}
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="warning"
                icon={Unlock}
                isLoading={Boolean(unlockingId)}
                className="bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
              >
                {tr('Ya, Buka Kunci Jurnal', 'Yes, Unlock Journal')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
