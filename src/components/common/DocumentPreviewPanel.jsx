import { useState, useEffect } from 'react';
import { FileText, RotateCw, AlertTriangle, ExternalLink } from 'lucide-react';
import {
  fetchDocumentBlobUrl,
  getDocumentKind,
  openAuthenticatedDocument,
} from '../../utils/documentPreview';

/**
 * Renders an authenticated inline preview for uploaded PDF or image documents.
 */
export default function DocumentPreviewPanel({
  doc,
  moduleType = 'bkk',
  heightClass = 'h-[440px]',
  maxImageHeightClass = 'max-h-[420px]',
}) {
  const [blobUrl, setBlobUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const docKind = getDocumentKind(doc);
  const docId = doc?.id;
  const docFileUrl = doc?.fileUrl || doc?.filePath || '';

  useEffect(() => {
    if (!doc) {
      setBlobUrl('');
      setError('');
      return undefined;
    }

    let cancelled = false;
    let createdUrl = '';

    setLoading(true);
    setError('');

    fetchDocumentBlobUrl(doc, moduleType)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
      })
      .catch((err) => {
        if (!cancelled) {
          setBlobUrl('');
          setError(err?.message || 'Gagal memuat pratinjau berkas.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [docId, docFileUrl, moduleType, reloadNonce]);

  if (!doc) return null;

  return (
    <div className="border border-[#2A2E35] rounded-xl overflow-hidden bg-[#111315] min-h-[240px] flex flex-col justify-center">
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs font-mono text-neutral-400">
          <RotateCw className="w-5 h-5 animate-spin text-[#F4511E]" />
          <span>Memuat pratinjau dokumen...</span>
        </div>
      ) : error ? (
        <div className="py-12 px-4 flex flex-col items-center justify-center text-center gap-2.5 text-xs">
          <AlertTriangle className="w-6 h-6 text-amber-400" />
          <p className="text-neutral-300 font-mono">{error}</p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="px-3 py-1.5 rounded-lg bg-[#1F242B] hover:bg-[#2A3038] text-neutral-200 border border-[#323842] text-xs font-mono cursor-pointer transition-colors"
          >
            Muat Ulang Pratinjau
          </button>
        </div>
      ) : !blobUrl ? null : docKind === 'pdf' ? (
        <div className="w-full flex flex-col">
          <iframe
            src={`${blobUrl}#toolbar=0`}
            title={`Pratinjau ${doc.originalName || doc.fileName || 'Dokumen PDF'}`}
            className={`w-full ${heightClass} border-0 bg-white`}
          />
          <div className="px-3 py-2 bg-[#16191D] border-t border-[#24282E] flex items-center justify-between text-[11px] font-mono text-neutral-400">
            <span className="truncate">
              {doc.originalName || doc.fileName} ({((doc.fileSize || 0) / 1024).toFixed(1)} KB)
            </span>
            <button
              type="button"
              onClick={() => openAuthenticatedDocument(doc, moduleType)}
              className="inline-flex items-center gap-1 text-[#F4511E] hover:underline font-bold cursor-pointer shrink-0 ml-2"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka PDF di Tab Baru</span>
            </button>
          </div>
        </div>
      ) : docKind === 'image' ? (
        <div className="p-3 flex flex-col items-center justify-center gap-2">
          <img
            src={blobUrl}
            alt={`Pratinjau ${doc.originalName || doc.fileName || 'Dokumen Bertanda Tangan'}`}
            className={`${maxImageHeightClass} max-w-full mx-auto object-contain rounded-lg`}
          />
        </div>
      ) : (
        <div className="p-6 flex flex-col items-center justify-center gap-3 text-xs font-mono text-neutral-300">
          <FileText className="w-8 h-8 text-neutral-400" />
          <div className="text-center">
            <div className="font-bold text-white">{doc.originalName || doc.fileName}</div>
            <div className="text-neutral-400 text-[11px] mt-0.5">
              Pratinjau langsung tidak tersedia untuk tipe berkas ini ({doc.fileType || 'Unknown'}).
            </div>
          </div>
          <button
            type="button"
            onClick={() => openAuthenticatedDocument(doc, moduleType)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4511E]/20 hover:bg-[#F4511E]/30 text-orange-200 border border-[#F4511E]/40 font-bold cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka / Unduh Berkas</span>
          </button>
        </div>
      )}
    </div>
  );
}
