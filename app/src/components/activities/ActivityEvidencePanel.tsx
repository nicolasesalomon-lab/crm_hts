import { useCallback, useEffect, useId, useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';
import { Download, Paperclip, Trash2, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getApiUrl } from '@/lib/api-base';
import { useAuth } from '@/lib/auth';

export interface ActivityAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: 'LOCAL' | 'GOOGLE_DRIVE';
  driveFileId: string | null;
  createdAt: string;
  uploadedByUser?: { id: string; fullName: string; email: string } | null;
}

interface ActivityEvidencePanelProps {
  activityId: string;
  initialAttachments?: ActivityAttachment[];
  compact?: boolean;
  onChanged?: () => void | Promise<void>;
}

interface ActivityDetailResponse {
  activity: {
    attachments: ActivityAttachment[];
  };
}

interface AttachmentResponse {
  attachment: ActivityAttachment;
}

async function readJsonError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { message?: string } | null;
  return payload?.message ?? 'No se pudo procesar la evidencia';
}

function formatSize(sizeBytes: number) {
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }

  return `${(sizeBytes / (1024 * 1024)).toLocaleString('es-AR', {
    maximumFractionDigits: 1,
  })} MB`;
}

export function ActivityEvidencePanel({
  activityId,
  initialAttachments,
  compact = false,
  onChanged,
}: ActivityEvidencePanelProps) {
  const { token, canMutate } = useAuth();
  const inputId = useId();
  const [attachments, setAttachments] = useState<ActivityAttachment[]>(initialAttachments ?? []);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const hasInitialAttachments = initialAttachments !== undefined;

  useEffect(() => {
    if (hasInitialAttachments) {
      setAttachments(initialAttachments ?? []);
    }
  }, [hasInitialAttachments, initialAttachments]);

  const loadAttachments = useCallback(async () => {
    if (!token || hasInitialAttachments) {
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(getApiUrl(`/api/activities/${activityId}`), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      const payload = (await response.json()) as ActivityDetailResponse;
      setAttachments(payload.activity.attachments);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar la evidencia');
    } finally {
      setIsLoading(false);
    }
  }, [activityId, hasInitialAttachments, token]);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  const uploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];

    if (!file || !token || !canMutate) {
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    setIsUploading(true);

    try {
      const response = await fetch(getApiUrl(`/api/activities/${activityId}/attachments`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      const payload = (await response.json()) as AttachmentResponse;
      setAttachments((current) => [payload.attachment, ...current]);
      toast.success('Evidencia adjuntada');
      await onChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo adjuntar la evidencia');
    } finally {
      setIsUploading(false);
      input.value = '';
    }
  };

  const downloadAttachment = async (attachment: ActivityAttachment) => {
    if (!token) {
      return;
    }

    try {
      const response = await fetch(
        getApiUrl(`/api/activities/${activityId}/attachments/${attachment.id}/download`),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      const blob = await response.blob();
      const href = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = attachment.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(href);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo descargar la evidencia');
    }
  };

  const deleteAttachment = async (attachment: ActivityAttachment) => {
    if (!token || !canMutate) {
      return;
    }

    const confirmed = window.confirm(`Eliminar evidencia "${attachment.fileName}"?`);

    if (!confirmed) {
      return;
    }

    try {
      const response = await fetch(
        getApiUrl(`/api/activities/${activityId}/attachments/${attachment.id}`),
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      setAttachments((current) => current.filter((item) => item.id !== attachment.id));
      toast.success('Evidencia eliminada');
      await onChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la evidencia');
    }
  };

  const content = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className="gap-1">
          <Paperclip className="h-3.5 w-3.5" />
          {attachments.length} adjuntos
        </Badge>
        {canMutate ? (
          <div>
            <input id={inputId} type="file" className="hidden" onChange={uploadFile} />
            <Button size="sm" variant="outline" className="gap-2" asChild disabled={isUploading}>
              <label htmlFor={inputId}>
                <Upload className="h-4 w-4" />
                {isUploading ? 'Subiendo...' : 'Adjuntar'}
              </label>
            </Button>
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando evidencia...</p>
      ) : attachments.length > 0 ? (
        <div className="flex flex-col gap-2">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="flex flex-col gap-2 rounded-xl border border-dashed p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{attachment.fileName}</p>
                <p className="text-xs text-muted-foreground">
                  {formatSize(attachment.sizeBytes)} ·{' '}
                  {attachment.uploadedByUser?.fullName ?? 'Sin usuario'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => void downloadAttachment(attachment)}
                >
                  <Download className="h-4 w-4" />
                  Descargar
                </Button>
                {canMutate ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-2"
                    onClick={() => void deleteAttachment(attachment)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Sin evidencia adjunta.</p>
      )}
    </div>
  );

  if (compact) {
    return content;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Evidencia</CardTitle>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
