import { getAuthHeaders } from '../context/DataContext';

/**
 * Determine preview kind ('pdf' | 'image' | 'other') from document metadata.
 */
export function getDocumentKind(doc) {
  if (!doc) return 'other';
  const fileType = String(doc.fileType || '').toLowerCase();
  const fileName = String(doc.originalName || doc.fileName || '').toLowerCase();
  if (fileType.includes('pdf') || fileName.endsWith('.pdf')) return 'pdf';
  if (fileType.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(fileName)) return 'image';
  return 'other';
}

/**
 * Resolve the authenticated API endpoint for downloading/previewing a BKK or Invoice document.
 */
export function resolveDocumentFileUrl(doc, moduleType = 'bkk') {
  if (!doc) return '';
  if (doc.fileUrl) return doc.fileUrl;
  if (doc.id) {
    return moduleType === 'invoice'
      ? `/api/invoices/documents/file/${doc.id}`
      : `/api/bkk/documents/file/${doc.id}`;
  }
  return doc.filePath || '';
}

function resolveFallbackMimeType(doc) {
  const kind = getDocumentKind(doc);
  if (kind === 'pdf') return 'application/pdf';
  const name = String(doc?.originalName || doc?.fileName || '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  return doc?.fileType || 'application/octet-stream';
}

/**
 * Fetch an uploaded document with auth headers and return a temporary Blob object URL.
 */
export async function fetchDocumentBlobUrl(doc, moduleType = 'bkk') {
  const url = resolveDocumentFileUrl(doc, moduleType);
  if (!url) {
    throw new Error('URL berkas dokumen tidak tersedia.');
  }
  const res = await fetch(url, { headers: getAuthHeaders() });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `Gagal memuat pratinjau dokumen (${res.status}).`);
  }
  const rawBlob = await res.blob();
  const expectedMime = resolveFallbackMimeType(doc);
  const blob =
    !rawBlob.type || rawBlob.type === 'application/octet-stream'
      ? new Blob([rawBlob], { type: expectedMime })
      : rawBlob;
  return URL.createObjectURL(blob);
}

/**
 * Open an uploaded document in a new browser tab using authenticated fetch.
 */
export async function openAuthenticatedDocument(doc, moduleType = 'bkk') {
  const blobUrl = await fetchDocumentBlobUrl(doc, moduleType);
  const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer');
  if (!opened) {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = doc?.originalName || doc?.fileName || 'dokumen';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 60000);
}
