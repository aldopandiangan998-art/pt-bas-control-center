import { useState, useMemo, useEffect } from 'react';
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
import { formatCurrency, formatVolume, formatDate, deriveGiDates, summarizeDateRange } from '../../utils/formatters';
import { Button, Badge, Card, Input, Select, Modal, SearchBar, Checkbox, Pagination, FilterTabs } from '../../components/ui';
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
  const { isDark, language } = useApp();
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

  // ── Pagination State (Ledger) ──
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);

  useEffect(() => {
    setLedgerPage(1);
  }, [searchQuery, customerFilter, materialFilter, taxFilter, startDate, endDate, ledgerPageSize]);

  const totalLedgerPages = Math.max(1, Math.ceil(groupedLedgerData.length / ledgerPageSize));
  const paginatedLedgerGroups = useMemo(() => {
    const start = (ledgerPage - 1) * ledgerPageSize;
    return groupedLedgerData.slice(start, start + ledgerPageSize);
  }, [groupedLedgerData, ledgerPage, ledgerPageSize]);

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

  // Shared visual tokens (Single-tone #F4511E + neutral grays/slate, Dark/Light aware)
  const sectionCardClass = isDark
    ? 'bg-[#14171A] border-[#22262A]'
    : 'bg-white border-slate-200 shadow-xs';
  const subSurfaceClass = isDark
    ? 'bg-[#171A1E] border-[#252A32]'
    : 'bg-slate-50 border-slate-200';
  const tileClass = isDark
    ? 'bg-[#121518] border-[#252A32]'
    : 'bg-white border-slate-200';
  const labelMutedClass = isDark ? 'text-neutral-400' : 'text-slate-500';
  const textStrongClass = isDark ? 'text-white' : 'text-slate-900';
  const dividerLineClass = isDark ? 'border-[#22262A]' : 'border-slate-200';
  const accentNoticeClass = isDark
    ? 'bg-[#F4511E]/10 border-[#F4511E]/30 text-[#FF8A65]'
    : 'bg-[#F4511E]/8 border-[#F4511E]/25 text-[#C2410C]';
  const neutralPillClass = isDark
    ? 'bg-neutral-500/15 border-neutral-500/35 text-neutral-300'
    : 'bg-slate-100 border-slate-300 text-slate-700';

  const getStatusPillClass = (status) => {
    const base = 'inline-flex items-center justify-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap shrink-0';
    if (status === 'Dalam Pengiriman') return `${base} ${accentNoticeClass}`;
    if (status === 'Selesai Kirim') return `${base} ${neutralPillClass}`;
    return isDark
      ? `${base} bg-transparent border-[#2D3339] text-neutral-400`
      : `${base} bg-white border-slate-300 text-slate-500`;
  };

  const getLockPillClass = (isLocked) => {
    const base = 'inline-flex items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none uppercase tracking-wider whitespace-nowrap shrink-0';
    if (isLocked) return `${base} ${neutralPillClass}`;
    return `${base} ${accentNoticeClass}`;
  };

  const renderAuditDetails = (raw) => {
    if (!raw) return null;
    let parsed = raw;
    if (typeof raw === 'string') {
      try {
        const maybe = JSON.parse(raw);
        if (maybe && typeof maybe === 'object') parsed = maybe;
      } catch {
        parsed = raw;
      }
    }
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const entries = Object.entries(parsed);
      if (entries.length === 0) return null;
      return (
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border p-2.5 text-[11px] ${tileClass}`}>
          {entries.map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-2 min-w-0">
              <span className={`font-sans shrink-0 capitalize ${labelMutedClass}`}>
                {k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}
              </span>
              <span className={`font-mono tabular-nums text-right truncate ${textStrongClass}`} title={typeof v === 'object' ? JSON.stringify(v) : String(v ?? '-')}>
                {typeof v === 'object' ? JSON.stringify(v) : String(v ?? '-')}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className={`rounded-lg border px-2.5 py-2 text-[11px] font-mono break-words ${tileClass} ${labelMutedClass}`}>
        {String(parsed)}
      </div>
    );
  };

  return (
    <div className="w-full space-y-5 pb-8 font-sans select-none">
      {/* Top Header Bar */}
      <div className={`flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b transition-colors ${dividerLineClass}`}>
        <div className="flex items-center gap-3 min-w-0">
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowLeft}
            onClick={() => navigate('/')}
            className="h-9 w-9 p-0 shrink-0"
            title={tr('Kembali ke Dasbor', 'Back to Dashboard')}
          />
          <div className="min-w-0">
            <h1 className={`text-base sm:text-lg font-bold tracking-tight flex items-center gap-2 flex-wrap ${textStrongClass}`}>
              <span>{tr('Rekapan Jurnal & Realisasi Pengiriman', 'Good Issue Journal & Delivery Realization')}</span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${accentNoticeClass}`}>
                {tr('Buku Pengiriman', 'Dispatch Ledger')}
              </span>
            </h1>
            <p className={`text-xs mt-0.5 ${labelMutedClass}`}>
              {tr(
                'Pemantauan Pesanan Masuk, realisasi volume pengiriman Surat Jalan, dan buku besar rekapan tagihan',
                'Monitoring Receiver Orders, Good Issue delivery volume realization, and billing recap ledger'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap shrink-0">
          {/* View Tab Switcher */}
          <div className={`flex items-center gap-1 p-1 rounded-lg border h-9 ${subSurfaceClass}`}>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`h-full px-3 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${activeTab === 'ledger'
                ? 'bg-[#F4511E] text-white shadow-xs'
                : isDark
                  ? 'text-neutral-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Buku Besar Rekapan Jurnal', 'Good Issue Journal Ledger')}</span>
              <span className="font-mono tabular-nums opacity-90">({filteredData.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`h-full px-3 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${activeTab === 'orders'
                ? 'bg-[#F4511E] text-white shadow-xs'
                : isDark
                  ? 'text-neutral-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Detail Pesanan Masuk', 'Receiver Order Details')}</span>
              <span className="font-mono tabular-nums opacity-90">({receivedOrders.length})</span>
            </button>
          </div>

          <Button
            size="sm"
            variant="outline"
            icon={Printer}
            onClick={() => window.print()}
            className="h-9 px-3.5 text-xs whitespace-nowrap"
            title={tr('Cetak Laporan', 'Print Report')}
          >
            {tr('Cetak', 'Print')}
          </Button>
        </div>
      </div>

      {/* ── UNIFIED FILTER & SEARCH TOOLBAR ── */}
      <div className={`border rounded-2xl p-3.5 sm:p-4 space-y-3 font-sans transition-colors ${sectionCardClass}`}>
        {/* Row 1: Search Bar + Detail Filters Toggle + Refresh (Uniform Height) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${labelMutedClass}`} />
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
              className={`w-full h-10 border focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 rounded-xl pl-10 pr-28 text-xs focus:outline-none transition-all font-sans ${isDark
                ? 'bg-[#1A1D22] border-[#2B3037] text-white placeholder-neutral-500'
                : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                }`}
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {searchQuery.trim() && (
                <span className={`text-[10px] font-medium font-mono tabular-nums px-2 py-0.5 rounded-md border hidden sm:inline ${accentNoticeClass}`}>
                  {currentCount} {tr('ditemukan', 'found')}
                </span>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={`p-1 rounded-md transition-colors cursor-pointer ${isDark ? 'text-neutral-400 hover:text-white hover:bg-white/10' : 'text-slate-400 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                  title={tr('Hapus pencarian (Esc)', 'Clear search (Esc)')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setFilterPanelOpen(!filterPanelOpen)}
              className={`h-10 flex items-center justify-center gap-2 px-3.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${filterPanelOpen || (hasActiveFilters && (statusFilter !== 'ALL' || startDate || endDate))
                ? accentNoticeClass
                : isDark
                  ? 'border-[#2B3037] text-neutral-300 hover:border-[#F4511E] hover:text-white bg-[#1A1D22]'
                  : 'border-slate-200 text-slate-700 hover:border-[#F4511E] hover:text-slate-900 bg-white'
                }`}
              title={tr('Filter Status & Tanggal', 'Filter Status & Date')}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Filter Detail', 'Detail Filters')}</span>
              {filterPanelOpen ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
            </button>

            <button
              type="button"
              onClick={() => {
                addToast(tr('Data rekapan diperbarui', 'Recap data refreshed'), 'info');
              }}
              className={`h-10 flex items-center justify-center gap-1.5 px-3.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${isDark
                ? 'border-[#2B3037] text-neutral-300 hover:text-white hover:border-[#F4511E] bg-[#1A1D22]'
                : 'border-slate-200 text-slate-700 hover:text-slate-900 hover:border-[#F4511E] bg-white'
                }`}
              title={tr('Perbarui Data', 'Refresh Data')}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{tr('Segarkan', 'Refresh')}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Symmetrical 3-Column Filter Grid (Customer, Material, Tax Category) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 items-center">
          <Select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            searchPlaceholder={tr('Cari pelanggan...', 'Search customer...')}
            className="h-9.5 rounded-xl font-sans"
          >
            <option value="ALL">{tr('Semua Pelanggan', 'All Customers')}</option>
            {[...(customers || [])]
              .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'id'))
              .map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} {c.alias ? `(${c.alias})` : ''}
                </option>
              ))}
          </Select>

          <Select
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
            searchPlaceholder={tr('Cari material...', 'Search material...')}
            className="h-9.5 rounded-xl font-sans"
          >
            <option value="ALL">{tr('Semua Material', 'All Materials')}</option>
            {availableMaterialOptions.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>

          <div className="sm:col-span-2 lg:col-span-1">
            <FilterTabs
              activeKey={taxFilter}
              onChange={setTaxFilter}
              isDark={isDark}
              className="w-full justify-between"
              tabs={[
                { key: 'all', label: tr('Semua Pajak', 'All Tax') },
                { key: 'non-ppn', label: tr('Non-PPN', 'Non-VAT') },
                { key: 'ppn', label: tr('PPN 11%', 'VAT 11%') },
              ]}
            />
          </div>
        </div>

        {/* Collapsible Panel for Status & Date Range */}
        {filterPanelOpen && (
          <div className={`border rounded-xl p-3.5 space-y-3 text-xs font-sans ${tileClass}`}>
            <div>
              <div className={`text-[11px] font-medium mb-2 flex items-center gap-1.5 ${labelMutedClass}`}>
                <Truck className="w-3.5 h-3.5 text-[#F4511E]" />
                <span>{tr('Status Pengiriman', 'Delivery Status')}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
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
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] text-center transition-colors cursor-pointer border ${statusFilter === s.id
                      ? 'bg-[#F4511E] border-[#F4511E] text-white font-semibold'
                      : isDark
                        ? 'bg-[#171A1E] border-[#262B33] text-neutral-400 hover:text-white hover:border-[#F4511E]/50'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#F4511E]/50'
                      }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t ${dividerLineClass}`}>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${labelMutedClass}`}>
                  {tr('Tanggal Mulai Kirim', 'Delivery Start Date')}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => handleMulaiChange(e.target.value)}
                  className={`w-full h-9 border rounded-lg px-3 text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] ${isDark ? 'bg-[#171A1E] border-[#262B33] text-white' : 'bg-white border-slate-200 text-slate-900'
                    }`}
                />
              </div>

              <div>
                <label className={`block text-[11px] font-medium mb-1 ${labelMutedClass}`}>
                  {tr('Tanggal Akhir Kirim', 'Delivery End Date')}
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => handleAkhirChange(e.target.value)}
                  className={`w-full h-9 border rounded-lg px-3 text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] ${isDark ? 'bg-[#171A1E] border-[#262B33] text-white' : 'bg-white border-slate-200 text-slate-900'
                    }`}
                />
              </div>
            </div>
          </div>
        )}

        {/* Active Filter Chips */}
        {hasActiveFilters && (
          <div className={`flex items-center gap-2 flex-wrap text-xs pt-2 border-t ${dividerLineClass}`}>
            <span className={`text-[11px] font-medium ${labelMutedClass}`}>{tr('Filter aktif:', 'Active filters:')}</span>
            {searchQuery.trim() && (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${accentNoticeClass}`}>
                <span>{tr('Pencarian:', 'Search:')} &ldquo;{searchQuery}&rdquo;</span>
                <button type="button" onClick={() => setSearchQuery('')} className="hover:opacity-75 cursor-pointer" title={tr('Hapus filter pencarian', 'Clear search filter')}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {customerFilter !== 'ALL' && (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium cursor-pointer ${accentNoticeClass}`} onClick={() => setCustomerFilter('ALL')}>
                <span>{tr('Pelanggan:', 'Customer:')} {customerFilter}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {materialFilter !== 'ALL' && (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium cursor-pointer ${neutralPillClass}`} onClick={() => setMaterialFilter('ALL')}>
                <span>{tr('Material:', 'Material:')} {materialFilter}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {statusFilter !== 'ALL' && (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium cursor-pointer ${neutralPillClass}`} onClick={() => setStatusFilter('ALL')}>
                <span>{tr('Status:', 'Status:')} {statusFilter.replace('_', ' ')}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {taxFilter !== 'all' && (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium cursor-pointer ${neutralPillClass}`} onClick={() => setTaxFilter('all')}>
                <span>{tr('Pajak:', 'Tax:')} {taxFilter === 'ppn' ? tr('PPN 11%', 'VAT 11%') : tr('Non-PPN', 'Non-VAT')}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            {(startDate || endDate) && (
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium cursor-pointer font-mono tabular-nums ${neutralPillClass}`} onClick={() => { setStartDate(''); setEndDate(''); }}>
                <span>{startDate || '...'} {tr('s/d', 'to')} {endDate || '...'}</span>
                <X className="w-3 h-3" />
              </span>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className={`text-[11px] font-medium underline ml-auto cursor-pointer ${labelMutedClass} hover:text-[#F4511E]`}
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider flex items-center justify-between gap-2 ${labelMutedClass}`}>
                <span>{tr('Pesanan Masuk Aktif', 'Active Receiver Orders')}</span>
                <PackageCheck className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
              </div>
              <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${textStrongClass}`}>
                {roStats.totalRo} <span className={`text-xs font-sans font-normal ${labelMutedClass}`}>{tr('Pesanan', 'Orders')}</span>
              </div>
              <div className={`text-[11px] mt-1 ${labelMutedClass}`}>
                <span className="font-mono tabular-nums">{roStats.totalBerjalan}</span> {tr('Pengiriman', 'In Transit')} &bull; <span className="font-mono tabular-nums">{roStats.totalSelesai}</span> {tr('Selesai', 'Completed')}
              </div>
            </div>

            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider flex items-center justify-between gap-2 ${labelMutedClass}`}>
                <span>{tr('Surat Jalan Diterbitkan', 'Good Issues Issued')}</span>
                <FileText className={`w-3.5 h-3.5 shrink-0 ${labelMutedClass}`} />
              </div>
              <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${textStrongClass}`}>
                {roStats.totalIssuedSj} <span className={`text-xs font-sans font-normal ${labelMutedClass}`}>{tr('Dokumen', 'Documents')}</span>
              </div>
              <div className={`text-[11px] mt-1 ${labelMutedClass}`}>
                {tr('Total Surat Jalan terbit', 'Total Good Issues issued')}
              </div>
            </div>

            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider flex items-center justify-between gap-2 ${labelMutedClass}`}>
                <span>{tr('Total Kubikasi Terkirim', 'Total Volume Delivered')}</span>
                <TrendingUp className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#F4511E] mt-1">
                {formatVolume(roStats.totalDeliveredVol)}
              </div>
              <div className={`text-[11px] mt-1 ${labelMutedClass}`}>
                {tr('Target:', 'Target:')} <span className="font-mono tabular-nums">{formatVolume(roStats.totalTargetVol)} ({roStats.progressPct}%)</span>
              </div>
            </div>

            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider flex items-center justify-between gap-2 ${labelMutedClass}`}>
                <span>{tr('Sisa Kuota Volume', 'Remaining Volume Quota')}</span>
                <Clock className={`w-3.5 h-3.5 shrink-0 ${labelMutedClass}`} />
              </div>
              <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${textStrongClass}`}>
                {formatVolume(Math.max(0, Number((roStats.totalTargetVol - roStats.totalDeliveredVol).toFixed(2))))}
              </div>
              <div className={`text-[11px] mt-1 ${labelMutedClass}`}>
                {tr('Belum terealisasi dari target', 'Unrealized from target')}
              </div>
            </div>
          </div>

          {/* Section Sub-Header */}
          <div className={`flex items-center justify-between text-xs px-1 ${labelMutedClass}`}>
            <span className="flex items-center gap-1.5 font-medium">
              <Truck className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>{tr('Daftar Pesanan Masuk & Realisasi Pengiriman', 'Receiver Orders & Delivery Realization List')}</span>
            </span>
            <span>
              {tr('Menampilkan', 'Showing')} <strong className={`font-mono tabular-nums ${textStrongClass}`}>{filteredReceivedOrders.length}</strong> {tr('dari', 'of')} <span className="font-mono tabular-nums">{receivedOrders.length}</span> {tr('pesanan', 'orders')}
            </span>
          </div>

          {/* List of Received Orders */}
          {filteredReceivedOrders.length === 0 ? (
            <div className={`p-8 text-center rounded-xl border space-y-3 ${sectionCardClass} ${labelMutedClass}`}>
              <PackageCheck className="w-10 h-10 opacity-40 mx-auto" />
              <p className={`text-sm font-semibold ${textStrongClass}`}>
                {hasActiveFilters
                  ? tr('Tidak ada data Pesanan Masuk yang cocok dengan filter pencarian.', 'No Receiver Order data matches your search filters.')
                  : tr('Tidak ada data Pesanan Masuk aktif.', 'No active Receiver Order data.')}
              </p>
              <p className="text-xs max-w-md mx-auto">
                {hasActiveFilters
                  ? tr('Silakan coba ubah kata kunci atau hapus filter yang sedang aktif.', 'Please try changing your keywords or clearing active filters.')
                  : tr('Belum ada Pesanan Masuk yang disetujui untuk dipantau.', 'No approved Receiver Orders available to monitor yet.')}
              </p>
              {hasActiveFilters && (
                <Button size="sm" variant="outline" icon={RotateCcw} onClick={handleResetFilters} className="mx-auto">
                  {tr('Reset Filter', 'Reset Filters')}
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredReceivedOrders.map((ro) => {
                const fulfillmentVolPct = ro.targetVolume > 0
                  ? Math.min(100, Math.round((ro.totalVolume / ro.targetVolume) * 100))
                  : (ro.totalVolume > 0 ? 100 : 0);

                return (
                  <div
                    key={ro.id}
                    className={`rounded-xl border p-4 sm:p-5 space-y-3.5 transition-colors ${sectionCardClass}`}
                  >
                    {/* Header Row */}
                    <div className={`flex flex-col md:flex-row md:items-start justify-between gap-3 pb-3 border-b ${dividerLineClass}`}>
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span className={`font-mono tabular-nums font-bold px-2.5 py-0.5 rounded-md border text-[11px] ${accentNoticeClass}`}>
                            {ro.nomorRO}
                          </span>
                          <span className={`font-mono tabular-nums flex items-center gap-1 ${labelMutedClass}`}>
                            <Calendar className="w-3 h-3 shrink-0" />
                            {ro.tanggal}
                          </span>
                          <span className={getStatusPillClass(ro.status)}>
                            {getDeliveryStatusLabel(ro.status)}
                          </span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${ro.isPpn ? 'bg-[#F4511E] border-[#F4511E] text-white' : neutralPillClass}`}>
                            {ro.isPpn ? tr('PKP (PPN 11%)', 'PKP (VAT 11%)') : tr('Non-PPN', 'Non-VAT')}
                          </span>
                        </div>

                        <div className={`text-base font-bold flex items-center gap-2 flex-wrap pt-0.5 ${textStrongClass}`}>
                          <span>{ro.customer}</span>
                          <span className={labelMutedClass}>&bull;</span>
                          <span className="font-semibold text-[#F4511E]">{ro.material}</span>
                        </div>

                        {ro.customerAddress && (
                          <p className={`text-xs line-clamp-1 ${labelMutedClass}`}>
                            {ro.customerAddress}
                          </p>
                        )}
                      </div>

                      {/* Right Action: Create New Waybill Button & PO Info */}
                      <div className="flex flex-col sm:flex-row md:flex-col items-start md:items-end justify-between gap-2 shrink-0">
                        <div className={`text-xs ${labelMutedClass}`}>
                          <span>{tr('No. PO:', 'PO No.:')} </span>
                          <strong className={`font-mono tabular-nums font-semibold ${textStrongClass}`}>
                            {ro.poNumber === 'MENUNGGU SURAT JALAN PERTAMA'
                              ? tr('MENUNGGU SURAT JALAN PERTAMA', 'AWAITING FIRST GOOD ISSUE')
                              : (ro.poNumber || tr('DRAF (Menunggu Surat Jalan 1)', 'DRAFT (Awaiting Good Issue 1)'))}
                          </strong>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setActiveTab('ledger');
                              toggleExpand(ro.id);
                            }}
                            className="h-8 px-3 text-xs whitespace-nowrap"
                          >
                            {tr('Buku Jurnal', 'Journal Ledger')}
                          </Button>
                          <Button
                            size="sm"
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
                            className="h-8 px-3 text-xs whitespace-nowrap bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
                          >
                            {tr('Buat Surat Jalan', 'Create Good Issue')}
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Primary Delivery Volume Progress */}
                    <div className={`p-3.5 rounded-xl border space-y-2.5 ${subSurfaceClass}`}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                        <div className={`flex items-center gap-2 font-semibold ${textStrongClass}`}>
                          <TrendingUp className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('Progress Kubikasi Terkirim', 'Delivered Volume Progress')}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums font-bold text-[#F4511E] text-sm">
                            {formatVolume(ro.totalVolume, ro.satuan)}
                          </span>
                          <span className={labelMutedClass}>/</span>
                          <span className={`font-mono tabular-nums font-medium ${textStrongClass}`}>
                            {formatVolume(ro.targetVolume, ro.satuan)}
                          </span>
                          <span className={`font-mono tabular-nums px-2 py-0.5 rounded-full border text-[11px] font-semibold ${accentNoticeClass}`}>
                            {fulfillmentVolPct}%
                          </span>
                        </div>
                      </div>

                      <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-[#22262A]' : 'bg-slate-200'}`}>
                        <div
                          className="h-full bg-[#F4511E] transition-all duration-300"
                          style={{ width: `${fulfillmentVolPct}%` }}
                        />
                      </div>

                      <div className={`flex items-center justify-between text-[11px] ${labelMutedClass}`}>
                        <span>
                          {tr('Sisa volume:', 'Remaining volume:')} <strong className={`font-mono tabular-nums ${textStrongClass}`}>{formatVolume(ro.sisaVolume, ro.satuan)}</strong>
                        </span>
                        <span className={ro.status === 'Selesai Kirim' ? `font-semibold ${textStrongClass}` : ''}>
                          {ro.status === 'Selesai Kirim'
                            ? tr('✓ Kuota Volume Terpenuhi', '✓ Volume Quota Fulfilled')
                            : tr(`${fulfillmentVolPct}% terealisasi`, `${fulfillmentVolPct}% realized`)}
                        </span>
                      </div>

                      <div className={`flex items-center justify-between text-[11px] pt-2 border-t ${dividerLineClass} ${labelMutedClass}`}>
                        <div className="flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span>{tr('Total Surat Jalan:', 'Total Good Issues:')}</span>
                          <strong className={`font-mono tabular-nums font-semibold ${textStrongClass}`}>{ro.totalSj} {tr('dokumen terbit', 'documents issued')}</strong>
                        </div>
                        <span className="text-[10px]">
                          {ro.totalSj > 0 ? tr('Berdasarkan catatan riil pengiriman', 'Based on actual delivery records') : tr('Belum ada pengiriman', 'No deliveries yet')}
                        </span>
                      </div>
                    </div>

                    {/* Compact Waybill Modal Trigger Bar */}
                    <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2.5 border-t ${dividerLineClass}`}>
                      <div className={`flex items-center gap-2 text-xs ${labelMutedClass}`}>
                        <FileText className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                        <span>{tr('Dokumen Pengiriman:', 'Delivery Documents:')}</span>
                        <strong className={`font-mono tabular-nums font-semibold ${textStrongClass}`}>{ro.suratJalanDetails.length} {tr('Surat Jalan Terbit', 'Good Issues Issued')}</strong>
                        <span>&bull; {tr('Realisasi:', 'Realization:')} <span className="font-mono tabular-nums">{formatVolume(ro.totalVolume, ro.satuan)}</span></span>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        icon={Eye}
                        onClick={() => setSelectedOrderForModal(ro)}
                        className="h-8 px-3 text-xs whitespace-nowrap w-full sm:w-auto justify-center"
                      >
                        {tr('Lihat Daftar Surat Jalan', 'View Good Issues')} ({ro.suratJalanDetails.length})
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {groupedLedgerData.length > 0 && (
            <Pagination
              currentPage={ledgerPage}
              totalPages={totalLedgerPages}
              totalItems={groupedLedgerData.length}
              pageSize={ledgerPageSize}
              onPageChange={setLedgerPage}
              onPageSizeChange={setLedgerPageSize}
              className="rounded-xl border border-neutral-800/80"
            />
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: BUKU BESAR JURNAL GI (REKAPAN INVOICE & BKK VENDOR) */}
      {/* ============================================================== */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          {/* Aggregate KPI Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                {tr('Total Surat Jalan', 'Total Good Issues')}
              </div>
              <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${textStrongClass}`}>
                {stats.totalSj} <span className={`text-xs font-sans font-normal ${labelMutedClass}`}>{tr('Dokumen', 'Documents')}</span>
              </div>
            </div>

            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                {tr('Total Kubikasi', 'Total Volume')}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#F4511E] mt-1">
                {formatVolume(stats.totalVol)}
              </div>
            </div>

            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                {tr('Dasar Faktur (Piutang)', 'Invoice Base (AR)')}
              </div>
              <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${textStrongClass}`}>
                {formatCurrency(stats.totalJual)}
              </div>
            </div>

            <div className={`border rounded-xl p-3.5 transition-colors ${sectionCardClass}`}>
              <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                {tr('Estimasi Laba Kotor', 'Estimated Gross Profit')}
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#F4511E] mt-1">
                {formatCurrency(stats.totalMargin)}
              </div>
            </div>
          </div>

          {/* Section Sub-Header */}
          <div className={`flex items-center justify-between text-xs px-1 ${labelMutedClass}`}>
            <span className="flex items-center gap-1.5 font-medium">
              <Layers className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>{tr('Daftar Rekapan Siap Tagih & Bukti Kas Keluar', 'Billable & Cash Out Ready Journal List')}</span>
            </span>
            <span>
              {tr('Menampilkan', 'Showing')} <strong className={`font-mono tabular-nums ${textStrongClass}`}>{filteredData.length}</strong> {tr('dari', 'of')} <span className="font-mono tabular-nums">{(rekapanList || []).length}</span> {tr('berkas', 'records')}
            </span>
          </div>

          {/* Rekapan Result List */}
          {filteredData.length === 0 ? (
            <div className={`p-8 text-center rounded-xl border space-y-3 ${sectionCardClass} ${labelMutedClass}`}>
              <Layers className="w-10 h-10 opacity-40 mx-auto" />
              <p className={`text-sm font-semibold ${textStrongClass}`}>
                {hasActiveFilters
                  ? tr('Tidak ada berkas rekapan yang cocok dengan filter pencarian.', 'No journal records match your search filters.')
                  : tr('Belum ada data Buku Besar Rekapan Jurnal.', 'No Good Issue Journal Ledger data yet.')}
              </p>
              <p className="text-xs max-w-md mx-auto">
                {hasActiveFilters
                  ? tr('Silakan coba ubah kata kunci pencarian atau sesuaikan filter pelanggan/tanggal.', 'Please try changing your search keywords or adjusting customer/date filters.')
                  : tr('Rekapan Jurnal harian otomatis dibuat saat Surat Jalan pertama pada tanggal tersebut diterbitkan (bukan saat Pesanan Masuk disetujui).', 'Daily Good Issue journals are automatically created when the first Good Issue on that date is issued (not when the Receiver Order is approved).')}
              </p>
              {hasActiveFilters && (
                <Button size="sm" variant="outline" icon={RotateCcw} onClick={handleResetFilters} className="mx-auto">
                  {tr('Reset Filter', 'Reset Filters')}
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {paginatedLedgerGroups.map((group) => {
                const isGroupCollapsed = collapsedRoKeys.has(group.roKey);
                return (
                  <div
                    key={group.roKey}
                    className={`rounded-xl border p-3.5 sm:p-4 space-y-3 transition-colors ${subSurfaceClass}`}
                  >
                    {/* RO Group Header */}
                    <button
                      type="button"
                      onClick={() => toggleRoGroupCollapse(group.roKey)}
                      className={`w-full flex flex-wrap items-center justify-between gap-2 text-xs text-left cursor-pointer hover:opacity-90 transition-opacity ${isGroupCollapsed ? '' : `pb-2.5 border-b ${dividerLineClass}`
                        }`}
                      title={isGroupCollapsed ? tr('Tampilkan daftar jurnal pesanan ini', 'Show this order journal list') : tr('Sembunyikan daftar jurnal pesanan ini', 'Hide this order journal list')}
                    >
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className={`font-mono tabular-nums font-bold px-2.5 py-0.5 rounded-md border text-[11px] ${accentNoticeClass}`}>
                          {tr('Pesanan:', 'Order:')} {group.nomorRO}
                        </span>
                        <span className={`font-bold ${textStrongClass}`}>{group.customer}</span>
                        {group.material && group.material !== '-' && (
                          <>
                            <span className={labelMutedClass}>&bull;</span>
                            <span className={`font-medium ${labelMutedClass}`}>{group.material}</span>
                          </>
                        )}
                      </div>
                      <div className={`flex items-center gap-2 text-[11px] shrink-0 ${labelMutedClass}`}>
                        <span className={`px-2 py-0.5 rounded-full border font-medium ${neutralPillClass}`}>
                          <span className="font-mono tabular-nums">{group.journals.length}</span> {tr('Jurnal', 'Journals')}
                        </span>
                        <span>
                          {tr('Total:', 'Total:')}{' '}
                          <strong className="font-mono tabular-nums text-[#F4511E]">
                            {formatVolume(group.totalVolume, group.satuan)}
                          </strong>
                        </span>
                        <span className={`w-6 h-6 inline-flex items-center justify-center rounded-md border ${tileClass}`}>
                          {isGroupCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </button>

                    {/* Journals in this RO */}
                    {!isGroupCollapsed && (
                      <div className="space-y-2.5">
                        {group.journals.map((rek) => {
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
                              <div className={`rounded-xl border overflow-hidden transition-colors ${sectionCardClass}`}>
                                {/* Zone 1: Card Header — Journal Identity & Financial Summary */}
                                <div className={`p-3.5 sm:p-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${dividerLineClass}`}>
                                  <div className="space-y-1.5 min-w-0">
                                    <div className="flex items-center gap-2 text-xs flex-wrap">
                                      <span className={`inline-flex items-center gap-1.5 text-sm font-mono tabular-nums font-bold ${textStrongClass}`}>
                                        <Calendar className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                                        <span>{rek.tanggal}</span>
                                      </span>
                                      <span className={getLockPillClass(rek.statusLock === 'LOCKED')}>
                                        {rek.statusLock === 'LOCKED' ? <Lock className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                                        <span>{rek.statusLock === 'LOCKED' ? 'LOCKED' : 'OPEN'}</span>
                                      </span>
                                      <span className={getStatusPillClass(rek.status)}>
                                        {getDeliveryStatusLabel(rek.status)}
                                      </span>
                                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${rek.isPpn ? 'bg-[#F4511E] border-[#F4511E] text-white' : neutralPillClass}`}>
                                        {rek.isPpn ? tr('PPN 11%', 'VAT 11%') : tr('Non-PPN', 'Non-VAT')}
                                      </span>
                                    </div>

                                    <div className={`flex items-center gap-1.5 flex-wrap text-xs ${labelMutedClass}`}>
                                      {rek.nomorRO && (
                                        <span className="font-mono tabular-nums font-semibold text-[#F4511E]">
                                          {rek.nomorRO}
                                        </span>
                                      )}
                                      {rek.nomorRO && <span>&bull;</span>}
                                      <span className={`font-semibold truncate ${textStrongClass}`}>{rek.customer}</span>
                                      {rek.material && (
                                        <>
                                          <span>&bull;</span>
                                          <span className={`font-medium ${labelMutedClass}`}>{rek.material}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  {/* Symmetrical Financial Summary */}
                                  <div className="grid grid-cols-2 lg:flex lg:items-center gap-2.5 lg:gap-5 shrink-0">
                                    <div className={`lg:bg-transparent border lg:border-0 rounded-lg px-2.5 py-1.5 lg:p-0 lg:text-right ${tileClass}`}>
                                      <span className={`block text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                                        {tr('Dasar Faktur (Piutang)', 'Invoice Base (AR)')}
                                      </span>
                                      <strong className={`text-xs sm:text-sm font-mono tabular-nums font-bold ${textStrongClass}`}>
                                        {formatCurrency(rek.nominalJual)}
                                      </strong>
                                    </div>
                                    <div className={`hidden lg:block w-px h-7 ${isDark ? 'bg-[#24282C]' : 'bg-slate-200'}`} />
                                    <div className={`lg:bg-transparent border lg:border-0 rounded-lg px-2.5 py-1.5 lg:p-0 lg:text-right ${tileClass}`}>
                                      <span className={`block text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                                        {tr('Dasar Bukti Kas Keluar', 'Cash Out Base')}
                                      </span>
                                      <strong className={`text-xs sm:text-sm font-mono tabular-nums font-semibold ${labelMutedClass}`}>
                                        {formatCurrency(rek.nominalBeli)}
                                      </strong>
                                    </div>
                                  </div>
                                </div>

                                {/* Zone 2: Card Body — Progress, PO & Actions */}
                                <div className={`px-3.5 sm:px-4 py-3 space-y-2.5 ${isDark ? 'bg-[#111315]/50' : 'bg-slate-50/60'}`}>
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                    <div className={`flex items-center gap-2 flex-wrap ${labelMutedClass}`}>
                                      <span className={`border px-2 py-0.5 rounded-md font-mono tabular-nums text-[11px] ${tileClass} ${textStrongClass}`}>
                                        PO: {rek.poNumber === 'MENUNGGU SURAT JALAN PERTAMA'
                                          ? tr('MENUNGGU SURAT JALAN PERTAMA', 'AWAITING FIRST GOOD ISSUE')
                                          : (rek.poNumber || tr('DRAF (Menunggu Surat Jalan 1)', 'DRAFT (Awaiting Good Issue 1)'))}
                                      </span>
                                      <span>&bull;</span>
                                      <span className={`font-medium ${textStrongClass}`}>
                                        {rek.statusLock === 'LOCKED'
                                          ? tr(`${details.length || rek.totalSj} Surat Jalan (Terkunci)`, `${details.length || rek.totalSj} Good Issues (Locked)`)
                                          : tr(`${pendingSjs.length} Surat Jalan (Menunggu Kunci)`, `${pendingSjs.length} Good Issues (Awaiting Lock)`)}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 text-xs shrink-0">
                                      <span className={labelMutedClass}>{tr('Realisasi:', 'Realization:')}</span>
                                      <strong className="font-mono tabular-nums font-bold text-[#F4511E]">
                                        {formatVolume(currentVol, rek.satuan || 'm3')}
                                      </strong>
                                      {targetVol > 0 && (
                                        <span className={`font-mono tabular-nums ${labelMutedClass}`}>
                                          / {formatVolume(targetVol, rek.satuan || 'm3')} ({fulfillmentPct}%)
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {targetVol > 0 && (
                                    <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-[#22262A]' : 'bg-slate-200'}`}>
                                      <div
                                        className="h-full bg-[#F4511E] transition-all duration-300"
                                        style={{ width: `${fulfillmentPct}%` }}
                                      />
                                    </div>
                                  )}

                                  {/* Material Catalog & Horizontal Action Buttons */}
                                  <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2.5 border-t ${dividerLineClass}`}>
                                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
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
                                            <>
                                              <span className={`text-[11px] font-medium ${labelMutedClass}`}>
                                                {rek.statusLock === 'LOCKED' ? tr('Katalog Material:', 'Material Catalog:') : tr('Menunggu Kunci:', 'Awaiting Lock:')}
                                              </span>
                                              {displaySummary.map((sm, sIdx) => (
                                                <span
                                                  key={sIdx}
                                                  className={`text-[11px] font-medium border px-2 py-0.5 rounded-md ${tileClass} ${textStrongClass}`}
                                                >
                                                  {sm.material || sm.materialNama || rek.material || 'MATERIAL'}:{' '}
                                                  <span className="font-mono tabular-nums font-semibold">
                                                    {formatVolume(sm.volume, sm.satuan || 'm3')}
                                                  </span>{' '}
                                                  <span className={labelMutedClass}>
                                                    (<span className="font-mono tabular-nums">{sm.ritase ?? sm.jumlahSj ?? sm.count ?? 0}</span> {tr('SJ', 'GI')})
                                                  </span>
                                                </span>
                                              ))}
                                            </>
                                          );
                                        }
                                        return null;
                                      })()}
                                    </div>

                                    <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap lg:flex-nowrap justify-end gap-1.5 shrink-0">
                                      {rek.statusLock !== 'LOCKED' ? (
                                        <Button
                                          size="xs"
                                          variant="primary"
                                          icon={Lock}
                                          isLoading={lockingId === rek.id}
                                          onClick={() => handleOpenLockModal(rek)}
                                          className="h-8 px-3 justify-center bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white cursor-pointer whitespace-nowrap"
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
                                          className={`h-8 px-3 justify-center whitespace-nowrap ${rek.hasActiveBkk || rek.hasActiveInvoice
                                            ? 'opacity-40 cursor-not-allowed'
                                            : 'hover:border-[#F4511E] hover:text-[#F4511E] cursor-pointer'
                                            }`}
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
                                        className="h-8 px-3 justify-center hover:border-[#F4511E] hover:text-[#F4511E] cursor-pointer whitespace-nowrap"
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
                                        className="h-8 px-3 justify-center hover:border-[#F4511E] hover:text-[#F4511E] cursor-pointer whitespace-nowrap"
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
                                        className={`h-8 px-3 justify-center whitespace-nowrap ${!hasLockedJurnal
                                          ? 'opacity-40 cursor-not-allowed'
                                          : 'hover:border-[#F4511E] hover:text-[#F4511E] cursor-pointer'
                                          }`}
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
                              </div>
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

          {groupedLedgerData.length > 0 && (
            <Pagination
              currentPage={ledgerPage}
              totalPages={totalLedgerPages}
              totalItems={groupedLedgerData.length}
              pageSize={ledgerPageSize}
              onPageChange={setLedgerPage}
              onPageSizeChange={setLedgerPageSize}
              className="rounded-xl border border-neutral-800/80"
            />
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
          <div className="space-y-4 p-5 text-xs font-sans">
            {/* Equal 4-Column KPI Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className={`border rounded-xl p-3 ${subSurfaceClass}`}>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>{tr('Target Pesanan', 'Order Target')}</div>
                <div className={`text-sm font-mono tabular-nums font-bold mt-1 ${textStrongClass}`}>
                  {formatVolume(selectedOrderForModal.targetVolume, selectedOrderForModal.satuan)}
                </div>
                <div className={`text-[10px] mt-0.5 ${labelMutedClass}`}>
                  {tr('Total kuota volume pesanan', 'Total order volume quota')}
                </div>
              </div>

              <div className={`border rounded-xl p-3 ${subSurfaceClass}`}>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>{tr('Realisasi Terkirim', 'Delivered Realization')}</div>
                <div className="text-sm font-mono tabular-nums font-bold text-[#F4511E] mt-1">
                  {formatVolume(selectedOrderForModal.totalVolume, selectedOrderForModal.satuan)}
                </div>
                <div className={`text-[10px] mt-0.5 ${labelMutedClass}`}>
                  {selectedOrderForModal.targetVolume > 0
                    ? `${Math.min(100, Math.round((selectedOrderForModal.totalVolume / selectedOrderForModal.targetVolume) * 100))}% ${tr('target terpenuhi', 'target fulfilled')}`
                    : '-'}
                </div>
              </div>

              <div className={`border rounded-xl p-3 ${subSurfaceClass}`}>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>{tr('Surat Jalan Terbit', 'Good Issues Issued')}</div>
                <div className={`text-sm font-mono tabular-nums font-bold mt-1 ${textStrongClass}`}>
                  {selectedOrderForModal.suratJalanDetails.length}{' '}
                  <span className={`text-[11px] font-sans font-normal ${labelMutedClass}`}>{tr('Surat Jalan', 'Good Issues')}</span>
                </div>
                <div className={`text-[10px] mt-0.5 ${labelMutedClass}`}>
                  {selectedOrderForModal.suratJalanDetails.length > 0
                    ? `${selectedOrderForModal.suratJalanDetails.length} ${tr('dokumen riil tercatat', 'actual documents recorded')}`
                    : tr('Belum ada Surat Jalan terbit', 'No Good Issue issued yet')}
                </div>
              </div>

              <div className={`border rounded-xl p-3 ${subSurfaceClass}`}>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>{tr('Status Pengiriman', 'Delivery Status')}</div>
                <div className="mt-1.5">
                  <span className={getStatusPillClass(selectedOrderForModal.status)}>
                    {getDeliveryStatusLabel(selectedOrderForModal.status)}
                  </span>
                </div>
                <div className={`text-[10px] mt-1 ${labelMutedClass}`}>
                  {selectedOrderForModal.isPpn ? tr('PKP (PPN 11%)', 'PKP (VAT 11%)') : tr('Non-PPN', 'Non-VAT')}
                </div>
              </div>
            </div>

            {/* Nota Date & Expense Date Summary Strip */}
            {selectedOrderForModal.suratJalanDetails.length > 0 && (() => {
              const notaSummary = summarizeDateRange(selectedOrderForModal.suratJalanDetails.map((sj) => deriveGiDates(sj).notaDate));
              const expenseSummary = summarizeDateRange(selectedOrderForModal.suratJalanDetails.map((sj) => deriveGiDates(sj).expenseDate));
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className={`border rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${subSurfaceClass}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                      {tr('Tanggal Nota (Nota Date)', 'Nota Date')}
                    </span>
                    <span className={`font-mono tabular-nums font-semibold ${textStrongClass}`}>
                      {notaSummary.count > 1 ? `${notaSummary.label} (${notaSummary.count})` : notaSummary.label}
                    </span>
                  </div>
                  <div className={`border rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${subSurfaceClass}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider ${labelMutedClass}`}>
                      {tr('Tanggal Biaya (Expense Date)', 'Expense Date')}
                    </span>
                    <span className={`font-mono tabular-nums font-semibold ${textStrongClass}`}>
                      {expenseSummary.count > 1 ? `${expenseSummary.label} (${expenseSummary.count})` : expenseSummary.label}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Table of Waybills */}
            {selectedOrderForModal.suratJalanDetails.length === 0 ? (
              <div className={`p-8 rounded-xl border border-dashed text-center text-xs space-y-2 ${subSurfaceClass} ${labelMutedClass}`}>
                <Truck className="w-8 h-8 opacity-40 mx-auto" />
                <p className={`font-semibold ${textStrongClass}`}>{tr('Belum ada Surat Jalan yang diterbitkan untuk pesanan ini.', 'No Good Issues have been issued for this order yet.')}</p>
                <p>
                  {tr(
                    'Klik tombol "Buat Surat Jalan Baru" di bawah untuk menerbitkan dokumen pengiriman armada pertama.',
                    'Click the "Create New Good Issue" button below to issue the first fleet delivery document.'
                  )}
                </p>
              </div>
            ) : (
              <div className={`overflow-x-auto rounded-xl border ${isDark ? 'border-[#22262A] bg-[#111315]' : 'border-slate-200 bg-white'}`}>
                <table className="w-full text-left border-collapse text-xs font-sans">
                  <thead>
                    <tr className={`text-[10px] font-semibold uppercase tracking-wider border-b ${isDark ? 'bg-[#171A1E] text-neutral-400 border-[#22262A]' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('No. PO Pelanggan', 'Customer PO No.')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Material', 'Material')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Nopol Armada', 'Fleet Plate No.')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Tgl Surat Jalan & Waktu', 'Good Issue Date & Time')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Jadwal Kirim', 'Delivery Schedule')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Tgl Nota', 'Nota Date')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Tgl Biaya', 'Expense Date')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('No. Nota Timbangan', 'Weighbridge Ticket No.')}</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">{tr('Dimensi Bak (P×L×T)', 'Bed Dimensions (L×W×H)')}</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">{tr('Volume Riil', 'Actual Volume')}</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">{tr('Status Kirim', 'Delivery Status')}</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-[#1F2329]' : 'divide-slate-100'}`}>
                    {selectedOrderForModal.suratJalanDetails.map((sj, idx) => (
                      <tr key={sj.id || idx} className={isDark ? 'hover:bg-white/[0.025] transition-colors' : 'hover:bg-slate-50 transition-colors'}>
                        <td className={`py-2.5 px-3 font-mono tabular-nums font-medium ${textStrongClass}`}>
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
                        <td className={`py-2.5 px-3 font-semibold ${textStrongClass}`}>
                          {sj.material || sj.materialNama || selectedOrderForModal.material || '-'}
                        </td>
                        <td className={`py-2.5 px-3 font-mono tabular-nums font-medium whitespace-nowrap ${textStrongClass}`}>
                          {sj.nopol}
                        </td>
                        <td className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${labelMutedClass}`}>
                          {sj.tanggalDibuat || sj.tanggal} <span className="opacity-70">{sj.waktu || ''}</span>
                        </td>
                        <td className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${labelMutedClass}`}>
                          {sj.tanggalJadwal || sj.tanggalDibuat || sj.tanggal || '-'}
                        </td>
                        <td className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${textStrongClass}`}>
                          {deriveGiDates(sj).notaDate ? formatDate(deriveGiDates(sj).notaDate) : '-'}
                        </td>
                        <td className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${textStrongClass}`}>
                          {deriveGiDates(sj).expenseDate ? formatDate(deriveGiDates(sj).expenseDate) : '-'}
                        </td>
                        <td className="py-2.5 px-3 min-w-[170px]">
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
                                className={`w-28 border border-[#F4511E]/60 rounded px-2 py-1 text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] ${isDark ? 'bg-[#0E1012] text-white' : 'bg-white text-slate-900'
                                  }`}
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveNota(sj)}
                                disabled={savingNotaSjId === sj.id}
                                className="p-1 rounded bg-[#F4511E] text-white hover:bg-[#D84315] transition-colors cursor-pointer disabled:opacity-50"
                                title={tr('Simpan No. Nota', 'Save Ticket No.')}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelEditNota}
                                disabled={savingNotaSjId === sj.id}
                                className={`p-1 rounded transition-colors cursor-pointer disabled:opacity-50 ${isDark ? 'bg-neutral-800 text-neutral-400 hover:text-white' : 'bg-slate-200 text-slate-600 hover:text-slate-900'
                                  }`}
                                title={tr('Batal', 'Cancel')}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className={sj.nomorNota ? `font-mono tabular-nums font-medium ${textStrongClass}` : `italic ${labelMutedClass}`}>
                                {sj.nomorNota || tr('Belum diisi', 'Not filled')}
                              </span>
                              {sj.status !== 'DIBATALKAN' && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNota(sj)}
                                  className={`p-1 rounded transition-colors cursor-pointer ${isDark ? 'text-neutral-500 hover:text-[#F4511E] hover:bg-[#F4511E]/10' : 'text-slate-400 hover:text-[#F4511E] hover:bg-[#F4511E]/10'
                                    }`}
                                  title={tr('Isi / Edit No. Nota Timbangan', 'Enter / Edit Weighbridge Ticket No.')}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${labelMutedClass}`}>
                          {sj.panjangCm || '-'} &times; {sj.lebarCm || '-'} &times; {sj.tinggiCm || '-'}
                          {sj.koreksiTinggiCm ? (
                            <span className="text-[#F4511E] text-[10px]"> (K: {sj.koreksiTinggiCm}cm)</span>
                          ) : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                          {formatVolume(sj.volumeAkhir)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${neutralPillClass}`}>
                              {(!sj.status || sj.status === 'Selesai') ? tr('Selesai', 'Completed') : sj.status}
                            </span>
                            {sj.activeNomorBkk && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 whitespace-nowrap">
                                {sj.activeNomorBkk}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Footer Actions: Close on the left, actions on the right */}
            <div className={`flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-3.5 border-t ${dividerLineClass}`}>
              <div className="flex items-center gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedOrderForModal(null)}
                  className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
                >
                  {tr('Tutup', 'Close')}
                </Button>
                <div className={`text-xs hidden md:block ${labelMutedClass}`}>
                  {tr('Total:', 'Total:')}{' '}
                  <strong className={`font-mono tabular-nums ${textStrongClass}`}>{selectedOrderForModal.suratJalanDetails.length}</strong>{' '}
                  {tr('Surat Jalan', 'Good Issues')} &bull; {tr('Terkirim:', 'Delivered:')}{' '}
                  <strong className="font-mono tabular-nums text-[#F4511E]">
                    {formatVolume(selectedOrderForModal.totalVolume, selectedOrderForModal.satuan)}
                  </strong>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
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
                  className="h-9 px-3.5 text-xs whitespace-nowrap justify-center"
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
                  className="h-9 px-3.5 text-xs whitespace-nowrap justify-center bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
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
          `Jejak Audit Jurnal — ${selectedJurnalForAudit?.label || selectedJurnalForAudit?.id}`,
          `Journal Audit Trail — ${selectedJurnalForAudit?.label || selectedJurnalForAudit?.id}`
        )}
        subtitle={tr('Riwayat aktivitas kunci dan buka kunci Jurnal', 'History of Journal Lock and Unlock activities')}
        maxWidth="max-w-2xl"
      >
        <div className="p-5 space-y-4 font-sans text-xs">
          {loadingAudit ? (
            <div className={`py-10 text-center rounded-xl border ${subSurfaceClass} ${labelMutedClass}`}>
              {tr('Memuat log audit Jurnal...', 'Loading Journal audit logs...')}
            </div>
          ) : auditLogs.length === 0 ? (
            <div className={`py-10 text-center rounded-xl border border-dashed space-y-1.5 ${subSurfaceClass} ${labelMutedClass}`}>
              <Clock className="w-7 h-7 opacity-40 mx-auto" />
              <p className={`font-semibold ${textStrongClass}`}>
                {tr('Belum ada catatan aktivitas audit pada Jurnal ini.', 'No audit activity logs recorded for this Journal yet.')}
              </p>
            </div>
          ) : (
            <div className="max-h-[60vh] overflow-y-auto custom-scrollbar space-y-3 pr-0.5">
              {auditLogs.map((log) => {
                const isLockAction = log.action === 'LOCK' || log.action === 'AUTO_RELOCK';
                return (
                  <div
                    key={log.id}
                    className={`p-3.5 rounded-xl border space-y-2.5 ${subSurfaceClass}`}
                  >
                    <div className={`flex items-center justify-between gap-2 pb-2 border-b ${dividerLineClass}`}>
                      <span className={getLockPillClass(isLockAction)}>
                        {isLockAction ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        <span>{log.action}</span>
                      </span>
                      <span className={`text-[11px] font-mono tabular-nums ${labelMutedClass}`}>
                        {log.timestamp}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className={labelMutedClass}>
                        {tr('Oleh:', 'By:')}{' '}
                        <strong className={`font-semibold ${textStrongClass}`}>
                          {log.actorName || log.actor || 'System'}
                        </strong>
                      </div>
                      {log.actorRole && (
                        <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${neutralPillClass}`}>
                          {log.actorRole}
                        </span>
                      )}
                    </div>

                    {log.reason && (
                      <div className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${accentNoticeClass}`}>
                        <span className="font-semibold not-italic">{tr('Alasan:', 'Reason:')} </span>
                        <span className="italic">{log.reason}</span>
                      </div>
                    )}

                    {(log.details || log.changesSummary) && renderAuditDetails(log.details || log.changesSummary)}
                  </div>
                );
              })}
            </div>
          )}

          <div className={`pt-2 flex justify-start border-t ${dividerLineClass}`}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAuditModalOpen(false)}
              className="h-9 px-3.5 text-xs whitespace-nowrap"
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
          <div className="p-5 space-y-4 font-sans text-xs">
            <div className={`p-3.5 rounded-xl border leading-relaxed flex items-start gap-2.5 ${accentNoticeClass}`}>
              <Lock className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
              <div className="space-y-1">
                <p className={`font-bold ${textStrongClass}`}>
                  {tr('Kunci & Segel Jurnal Harian Ini?', 'Lock & Seal This Daily Journal?')}
                </p>
                <p className={isDark ? 'text-neutral-300' : 'text-slate-700'}>
                  {tr(
                    `Semua Surat Jalan pada tanggal ${lockModalJurnal.tanggal || '-'} akan disegel dan terkunci. Setelah dikunci, Surat Jalan baru pada tanggal yang sama ditolak kecuali Surat Jalan terjadwal masa depan.`,
                    `All Good Issues on ${lockModalJurnal.tanggal || '-'} will be sealed and locked. Once locked, new Good Issues on the same date will be rejected except scheduled future Good Issues.`
                  )}
                </p>
              </div>
            </div>

            <div className={`pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 border-t ${dividerLineClass}`}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(lockingId)}
                onClick={() => setLockModalJurnal(null)}
                className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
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
                className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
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
          <form onSubmit={handleConfirmUnlock} className="p-5 space-y-4 font-sans text-xs">
            <div className={`p-3.5 rounded-xl border leading-relaxed flex items-start gap-2.5 ${accentNoticeClass}`}>
              <Unlock className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
              <div className={isDark ? 'text-neutral-300' : 'text-slate-700'}>
                {language === 'en' ? (
                  <>
                    Unlocking the Journal will change its status to <strong>OPEN</strong> so you can add missed Good Issues on{' '}
                    <strong className="font-mono tabular-nums">{unlockModalJurnal.tanggal}</strong>.
                    New Good Issues will not be officially recorded into the Journal table until you lock this Journal again.
                  </>
                ) : (
                  <>
                    Membuka kunci Jurnal akan mengubah status Jurnal menjadi <strong>TERBUKA</strong> sehingga Anda dapat menambahkan Surat Jalan yang terlewat pada tanggal{' '}
                    <strong className="font-mono tabular-nums">{unlockModalJurnal.tanggal}</strong>.
                    Surat Jalan baru tidak akan tercatat resmi ke tabel Jurnal sebelum Anda mengunci Jurnal ini kembali.
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`block text-[11px] font-semibold ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                {tr('Alasan Buka Kunci Jurnal', 'Reason for Unlocking Journal')} <span className="text-[#F4511E]">*</span>
              </label>
              <textarea
                rows={3}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder={tr('Contoh: Menambahkan Surat Jalan yang terlewat pada tanggal tersebut...', 'Example: Adding missed Good Issues on that date...')}
                required
                disabled={Boolean(unlockingId)}
                className={`w-full rounded-lg border px-3 py-2 text-xs font-sans focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 transition-colors ${isDark
                  ? 'bg-[#121518] border-[#252A32] text-white placeholder-neutral-500'
                  : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
              />
            </div>

            <div className={`pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 border-t ${dividerLineClass}`}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(unlockingId)}
                onClick={() => {
                  setUnlockModalJurnal(null);
                  setUnlockReason('');
                }}
                className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                icon={Unlock}
                isLoading={Boolean(unlockingId)}
                className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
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
