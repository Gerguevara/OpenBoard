'use client';

import { useRef, useState, type DragEvent } from 'react';
import {
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AttachmentEntity, AttachmentRecord } from '@openboard/shared';
import {
  completeAttachmentAction,
  deleteAttachmentAction,
  getAttachmentDownloadUrlAction,
  presignAttachmentAction,
} from '@/actions/attachments.actions';

interface AttachmentsPanelProps {
  readonly orgSlug: string;
  readonly projectKey: string;
  readonly entityType: AttachmentEntity;
  readonly entityId: string;
  readonly attachments: readonly AttachmentRecord[];
  readonly canEdit: boolean;
  readonly currentUserId?: string;
  readonly isProjectAdmin?: boolean;
  readonly compact?: boolean;
  readonly onAttachmentsChange?: (next: readonly AttachmentRecord[]) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isPreviewable(mimeType: string): boolean {
  return (
    mimeType.startsWith('image/') ||
    mimeType.toLowerCase() === 'application/pdf'
  );
}

export function AttachmentsPanel({
  orgSlug,
  projectKey,
  entityType,
  entityId,
  attachments,
  canEdit,
  currentUserId,
  isProjectAdmin = false,
  compact = false,
  onAttachmentsChange,
}: AttachmentsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<readonly AttachmentRecord[]>(attachments);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    readonly attachment: AttachmentRecord;
    readonly url: string;
  } | null>(null);

  const updateList = (next: readonly AttachmentRecord[]) => {
    setItems(next);
    onAttachmentsChange?.(next);
  };

  const uploadFiles = async (fileList: FileList | readonly File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || !canEdit) return;
    setError(null);

    let current = [...items];
    for (const file of files) {
      setUploadingName(file.name);
      const mimeType = file.type || 'application/octet-stream';

      const presignRes = await presignAttachmentAction({
        entityType,
        entityId,
        fileName: file.name,
        mimeType,
        size: file.size,
      });

      if (!presignRes.ok) {
        setError(presignRes.error);
        setUploadingName(null);
        return;
      }

      try {
        const putResponse = await fetch(presignRes.data.uploadUrl, {
          method: 'PUT',
          headers: presignRes.data.headers,
          body: file,
        });

        if (!putResponse.ok) {
          setError(
            `Error subiendo "${file.name}" a S3 (HTTP ${putResponse.status}).`,
          );
          setUploadingName(null);
          return;
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? `No se pudo conectar con S3/MinIO: ${err.message}`
            : 'No se pudo subir el archivo al bucket S3/MinIO.',
        );
        setUploadingName(null);
        return;
      }

      const completeRes = await completeAttachmentAction(
        orgSlug,
        projectKey,
        presignRes.data.attachment.id,
      );

      if (!completeRes.ok) {
        setError(completeRes.error);
        setUploadingName(null);
        return;
      }

      current = [...current, completeRes.data];
      updateList(current);
    }

    setUploadingName(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void uploadFiles(e.dataTransfer.files);
    }
  };

  const handlePreview = async (attachment: AttachmentRecord) => {
    setError(null);
    setBusyId(attachment.id);
    const res = await getAttachmentDownloadUrlAction(attachment.id);
    setBusyId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setPreview({
      attachment,
      url: res.data.downloadUrl,
    });
  };

  const handleDownload = async (attachment: AttachmentRecord) => {
    setError(null);
    setBusyId(attachment.id);
    const res = await getAttachmentDownloadUrlAction(attachment.id);
    setBusyId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    window.open(res.data.downloadUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDelete = async (attachment: AttachmentRecord) => {
    if (!window.confirm(`¿Eliminar el adjunto "${attachment.fileName}"?`)) {
      return;
    }
    setError(null);
    setBusyId(attachment.id);
    const res = await deleteAttachmentAction(
      orgSlug,
      projectKey,
      attachment.id,
    );
    setBusyId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    updateList(items.filter((item) => item.id !== attachment.id));
  };

  return (
    <div className="space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void uploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {canEdit && !compact && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-4 text-center transition ${
            isDragging
              ? 'border-indigo-400 bg-indigo-500/10 text-indigo-200'
              : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
          }`}
        >
          {uploadingName ? (
            <div className="inline-flex items-center gap-2 text-xs text-indigo-300">
              <Loader2 className="h-4 w-4 animate-spin" />
              Subiendo {uploadingName} directo a S3...
            </div>
          ) : (
            <>
              <UploadCloud className="h-5 w-5 text-indigo-400" />
              <span className="text-xs font-medium">
                Arrastra archivos aquí o haz clic para adjuntar (máx. 25 MB)
              </span>
              <span className="text-[11px] text-slate-500">
                Subida directa a S3 / MinIO con URL prefirmada PUT
              </span>
            </>
          )}
        </div>
      )}

      {canEdit && compact && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={uploadingName !== null}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            {uploadingName ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Subiendo {uploadingName}...
              </>
            ) : (
              <>
                <Paperclip className="h-3 w-3" />
                Adjuntar archivo
              </>
            )}
          </button>
        </div>
      )}

      {items.length > 0 ? (
        <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950/50">
          {items.map((att) => {
            const isImage = att.mimeType.startsWith('image/');
            const canDeleteThis =
              canEdit &&
              (isProjectAdmin ||
                !currentUserId ||
                att.uploadedBy.id === currentUserId);

            return (
              <div
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {isImage ? (
                    <ImageIcon className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-indigo-400" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-200">
                      {att.fileName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatBytes(att.size)} · {att.uploadedBy.name}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {isPreviewable(att.mimeType) && (
                    <button
                      type="button"
                      disabled={busyId === att.id}
                      onClick={() => void handlePreview(att)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
                    >
                      <Eye className="h-3 w-3" />
                      Ver
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === att.id}
                    onClick={() => void handleDownload(att)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" />
                    Descargar
                  </button>

                  {canDeleteThis && (
                    <button
                      type="button"
                      disabled={busyId === att.id}
                      onClick={() => void handleDelete(att)}
                      className="rounded p-1 text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                      title="Eliminar adjunto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        !compact && (
          <p className="text-xs text-slate-500">Sin archivos adjuntos.</p>
        )
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-white">
                  {preview.attachment.fileName}
                </div>
                <div className="text-[11px] text-slate-400">
                  {formatBytes(preview.attachment.size)} · URL prefirmada válida
                  por 5 min
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Abrir original
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-950 p-4">
              {preview.attachment.mimeType.startsWith('image/') ? (
                <img
                  src={preview.url}
                  alt={preview.attachment.fileName}
                  className="mx-auto max-h-[75vh] rounded-lg object-contain"
                />
              ) : (
                <iframe
                  src={preview.url}
                  title={preview.attachment.fileName}
                  className="h-[75vh] w-full rounded-lg border border-slate-800 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
