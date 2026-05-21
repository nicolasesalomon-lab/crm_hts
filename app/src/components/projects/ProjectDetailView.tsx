import { useCallback, useEffect, useId, useState, type ChangeEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ActivityEvidencePanel,
  type ActivityAttachment,
} from '@/components/activities/ActivityEvidencePanel';
import { InternalTaskFormDialog } from '@/components/internal-tasks/InternalTaskFormDialog';
import { ProjectActivityFormDialog } from '@/components/projects/ProjectActivityFormDialog';
import { ProjectCommitmentDialog } from '@/components/projects/ProjectCommitmentDialog';
import { ProjectEditDialog } from '@/components/projects/ProjectEditDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getApiUrl } from '@/lib/api-base';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateInputValue, formatDateOnly } from '@/lib/date-utils';
import {
  ArrowLeft,
  BriefcaseBusiness,
  Calendar,
  DollarSign,
  Download,
  Paperclip,
  Pause,
  Pencil,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';

type ProjectStatus = 'ACTIVO' | 'EN_PAUSA' | 'CANCELADO' | 'FINALIZADO' | 'CERRADO_COBRADO';
type Currency = 'USD' | 'ARS';

interface ProjectDocument {
  id: string;
  documentType: 'PURCHASE_ORDER' | 'INVOICE' | 'DELIVERY_NOTE' | 'OTHER';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: 'LOCAL' | 'GOOGLE_DRIVE';
  driveFileId: string | null;
  createdAt: string;
  uploadedByUser?: { id: string; fullName: string; email: string } | null;
}

interface ApiProjectDetail {
  id: string;
  title: string;
  status: ProjectStatus;
  currency: Currency;
  amountNet: string | number;
  taxPercent: string | number;
  discountPercent: string | number;
  amountGross: string | number;
  purchaseOrderNumber: string | null;
  purchaseOrderDate: string | null;
  purchaseOrderPaymentTerm: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  invoiceDueDate: string | null;
  billingNotes: string | null;
  expectedDeliveryDate: string | null;
  committedDeliveryDate: string | null;
  startedAt: string;
  deliveredAt: string | null;
  finalizedAt: string | null;
  collectedAt: string | null;
  collectedAmount: string | number | null;
  collectionExchangeRate: string | number | null;
  closedAt: string | null;
  notes: string | null;
  company: { id: string; name: string };
  opportunity: { id: string; title: string; stage: string; contactId: string | null };
  branchId?: string | null;
  branch?: { id: string; key: string; name: string } | null;
  ownerUser?: { id: string; fullName: string; email: string } | null;
  collaborators?: Array<{ userId: string; user: { id: string; fullName: string; email: string } }>;
  activities?: Array<{
    id: string;
    subject: string;
    happenedAt: string;
    type: string;
    medium: string | null;
    reason: string | null;
    notes: string | null;
    attachments?: ActivityAttachment[];
  }>;
  documents?: ProjectDocument[];
  internalTasks?: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    neededBy: string | null;
    response: string | null;
  }>;
  commitments?: Array<{
    id: string;
    type: string;
    title: string;
    value: string;
    dueDate: string | null;
    status: string;
  }>;
  changeProposals?: Array<{
    id: string;
    status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'CANCELADA';
    title: string;
    afterPayload?: { requestType?: string } | null;
    diffPayload?: { changes?: Array<{ field: string; before: unknown; after: unknown }> } | null;
    response: string | null;
    createdAt: string;
    requesterUser?: { id: string; fullName: string; email: string } | null;
  }>;
}

const statusLabels: Record<ProjectStatus, string> = {
  ACTIVO: 'Activo',
  EN_PAUSA: 'En pausa',
  CANCELADO: 'Cancelado',
  FINALIZADO: 'Finalizado',
  CERRADO_COBRADO: 'Cerrado/cobrado',
};

const statusColors: Record<ProjectStatus, string> = {
  ACTIVO: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  EN_PAUSA: 'border-amber-300 bg-amber-50 text-amber-700',
  CANCELADO: 'border-rose-300 bg-rose-50 text-rose-700',
  FINALIZADO: 'border-sky-300 bg-sky-50 text-sky-700',
  CERRADO_COBRADO: 'border-slate-300 bg-slate-100 text-slate-700',
};

function parseAmount(value: string | number) {
  return typeof value === 'number' ? value : Number.parseFloat(value);
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function formatTime(value: string | null) {
  return value
    ? new Date(value).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
    : 'Sin hora';
}

function formatMoney(value: string | number, currency: Currency) {
  return `${currency} ${parseAmount(value).toLocaleString('es-AR', {
    maximumFractionDigits: 0,
  })}`;
}

function formatOptionalMoney(value: string | number | null, currency: Currency) {
  return value === null ? 'Sin dato' : formatMoney(value, currency);
}

function formatSize(sizeBytes: number) {
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }

  return `${(sizeBytes / (1024 * 1024)).toLocaleString('es-AR', {
    maximumFractionDigits: 1,
  })} MB`;
}

async function readJsonError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { message?: string } | null;
  return payload?.message ?? 'No se pudo procesar el documento';
}

function ProjectPurchaseOrderPanel({
  projectId,
  documents,
  canManageProject,
  onChanged,
}: {
  projectId: string;
  documents: ProjectDocument[];
  canManageProject: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { token } = useAuth();
  const inputId = useId();
  const [isUploading, setIsUploading] = useState(false);
  const purchaseOrders = documents.filter((document) => document.documentType === 'PURCHASE_ORDER');

  const uploadPurchaseOrder = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];

    if (!file || !token || !canManageProject) {
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    setIsUploading(true);

    try {
      const response = await fetch(getApiUrl(`/api/projects/${projectId}/purchase-order`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      toast.success('Orden de compra adjuntada');
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo adjuntar la OC');
    } finally {
      setIsUploading(false);
      input.value = '';
    }
  };

  const downloadDocument = async (document: ProjectDocument) => {
    if (!token) {
      return;
    }

    try {
      const response = await fetch(
        getApiUrl(`/api/projects/${projectId}/documents/${document.id}/download`),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      const blob = await response.blob();
      const href = window.URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = href;
      link.download = document.fileName;
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(href);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo descargar la OC');
    }
  };

  const deleteDocument = async (document: ProjectDocument) => {
    if (!token || !canManageProject) {
      return;
    }

    const confirmed = window.confirm(`Eliminar orden de compra "${document.fileName}"?`);

    if (!confirmed) {
      return;
    }

    try {
      const response = await fetch(
        getApiUrl(`/api/projects/${projectId}/documents/${document.id}`),
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) {
        throw new Error(await readJsonError(response));
      }

      toast.success('Orden de compra eliminada');
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la OC');
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className="gap-1">
          <Paperclip className="h-3.5 w-3.5" />
          {purchaseOrders.length} OC adjunta
        </Badge>
        {canManageProject ? (
          <div>
            <input id={inputId} type="file" className="hidden" onChange={uploadPurchaseOrder} />
            <Button size="sm" variant="outline" className="gap-2" asChild disabled={isUploading}>
              <label htmlFor={inputId}>
                <Upload className="h-4 w-4" />
                {isUploading ? 'Subiendo...' : 'Adjuntar OC'}
              </label>
            </Button>
          </div>
        ) : null}
      </div>

      {purchaseOrders.length > 0 ? (
        <div className="flex flex-col gap-2">
          {purchaseOrders.map((document) => (
            <div
              key={document.id}
              className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{document.fileName}</p>
                <p className="text-xs text-muted-foreground">
                  {formatSize(document.sizeBytes)} ·{' '}
                  {document.uploadedByUser?.fullName ?? 'Sin usuario'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => void downloadDocument(document)}
                >
                  <Download className="h-4 w-4" />
                  Descargar
                </Button>
                {canManageProject ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-2"
                    onClick={() => void deleteDocument(document)}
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
        <p className="text-sm text-muted-foreground">
          Adjuntá la OC antes de pasar el proyecto a cerrado/cobrado.
        </p>
      )}
    </div>
  );
}

function ProjectInvoicePanel({
  project,
  documents,
  canManageProject,
  onChanged,
}: {
  project: ApiProjectDetail;
  documents: ProjectDocument[];
  canManageProject: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { token } = useAuth();
  const inputId = useId();
  const [invoiceNumber, setInvoiceNumber] = useState(project.invoiceNumber ?? '');
  const [invoiceDate, setInvoiceDate] = useState(project.invoiceDate?.slice(0, 10) ?? '');
  const [invoiceDueDate, setInvoiceDueDate] = useState(project.invoiceDueDate?.slice(0, 10) ?? '');
  const [billingNotes, setBillingNotes] = useState(project.billingNotes ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const invoices = documents.filter((document) => document.documentType === 'INVOICE');

  useEffect(() => {
    setInvoiceNumber(project.invoiceNumber ?? '');
    setInvoiceDate(project.invoiceDate?.slice(0, 10) ?? '');
    setInvoiceDueDate(project.invoiceDueDate?.slice(0, 10) ?? '');
    setBillingNotes(project.billingNotes ?? '');
    setFile(null);
  }, [project.billingNotes, project.invoiceDate, project.invoiceDueDate, project.invoiceNumber]);

  const uploadInvoice = async () => {
    if (!token || !canManageProject || !file) return;
    if (!invoiceNumber.trim() || !invoiceDate || !invoiceDueDate) {
      toast.error('Completá número, fecha y vencimiento de factura');
      return;
    }

    const formData = new FormData();
    formData.append('invoiceNumber', invoiceNumber.trim());
    formData.append('invoiceDate', invoiceDate);
    formData.append('invoiceDueDate', invoiceDueDate);
    formData.append('billingNotes', billingNotes.trim());
    formData.append('invoiceFile', file);
    setIsUploading(true);

    try {
      const response = await fetch(getApiUrl(`/api/projects/${project.id}/invoice`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!response.ok) throw new Error(await readJsonError(response));
      toast.success('Factura cargada');
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar la factura');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className="gap-1">
          <Paperclip className="h-3.5 w-3.5" />
          {invoices.length} factura adjunta
        </Badge>
        <span className="text-xs text-muted-foreground">
          Vence: {formatDate(project.invoiceDueDate)}
        </span>
      </div>
      {canManageProject ? (
        <div className="grid gap-2 md:grid-cols-3">
          <Input value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} placeholder="Número factura" />
          <Input type="date" value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} />
          <Input type="date" value={invoiceDueDate} onChange={(event) => setInvoiceDueDate(event.target.value)} />
          <Input className="md:col-span-2" value={billingNotes} onChange={(event) => setBillingNotes(event.target.value)} placeholder="Notas de facturación opcionales" />
          <div>
            <input id={inputId} type="file" className="hidden" onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} />
            <Button type="button" variant="outline" className="w-full justify-start gap-2" asChild>
              <label htmlFor={inputId}>
                <Upload className="h-4 w-4" />
                {file ? file.name : 'Adjuntar factura'}
              </label>
            </Button>
          </div>
          <Button type="button" disabled={isUploading || !file} onClick={() => void uploadInvoice()}>
            {isUploading ? 'Cargando...' : 'Guardar factura'}
          </Button>
        </div>
      ) : null}
      {invoices.length > 0 ? (
        <div className="space-y-1 text-sm text-muted-foreground">
          {invoices.map((document) => (
            <p key={document.id}>{document.fileName} · {formatSize(document.sizeBytes)}</p>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">La factura adjunta es obligatoria para solicitar cierre.</p>
      )}
    </div>
  );
}

function ProjectDeliveryPanel({
  project,
  documents,
  canManageProject,
  onChanged,
}: {
  project: ApiProjectDetail;
  documents: ProjectDocument[];
  canManageProject: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { token } = useAuth();
  const inputId = useId();
  const [deliveredAt, setDeliveredAt] = useState(project.deliveredAt?.slice(0, 10) ?? formatDateInputValue());
  const [files, setFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const deliveryNotes = documents.filter((document) => document.documentType === 'DELIVERY_NOTE');

  useEffect(() => {
    setDeliveredAt(project.deliveredAt?.slice(0, 10) ?? formatDateInputValue());
    setFiles([]);
  }, [project.deliveredAt]);

  const markDelivered = async () => {
    if (!token || !canManageProject) return;
    const formData = new FormData();
    formData.append('deliveredAt', deliveredAt);
    files.forEach((file) => formData.append('deliveryNoteFiles', file));
    setIsUploading(true);

    try {
      const response = await fetch(getApiUrl(`/api/projects/${project.id}/delivery-notes`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!response.ok) throw new Error(await readJsonError(response));
      toast.success('Entrega registrada');
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo registrar la entrega');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant={project.deliveredAt ? 'secondary' : 'outline'}>
          {project.deliveredAt ? 'Entregado' : 'Entrega pendiente'}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {deliveryNotes.length} remito(s) adjuntos
        </span>
      </div>
      {canManageProject ? (
        <div className="grid gap-2 md:grid-cols-[180px_1fr_auto]">
          <Input type="date" value={deliveredAt} onChange={(event) => setDeliveredAt(event.target.value)} />
          <div>
            <input
              id={inputId}
              type="file"
              multiple
              className="hidden"
              onChange={(event) => setFiles(Array.from(event.currentTarget.files ?? []))}
            />
            <Button type="button" variant="outline" className="w-full justify-start gap-2" asChild>
              <label htmlFor={inputId}>
                <Upload className="h-4 w-4" />
                {files.length ? `${files.length} archivo(s)` : 'Adjuntar remitos opcional'}
              </label>
            </Button>
          </div>
          <Button type="button" disabled={isUploading} onClick={() => void markDelivered()}>
            {isUploading ? 'Guardando...' : 'Marcar entregado'}
          </Button>
        </div>
      ) : null}
      {deliveryNotes.length > 0 ? (
        <div className="space-y-1 text-sm text-muted-foreground">
          {deliveryNotes.map((document) => (
            <p key={document.id}>{document.fileName} · {formatSize(document.sizeBytes)}</p>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Los remitos son opcionales si todavía no están disponibles.</p>
      )}
    </div>
  );
}

export function ProjectDetailView() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { token, canMutate, isAdmin, user } = useAuth();
  const [project, setProject] = useState<ApiProjectDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [commitmentDialogOpen, setCommitmentDialogOpen] = useState(false);
  const [changeProposalDialogOpen, setChangeProposalDialogOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProject = useCallback(async () => {
    if (!token || !projectId) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const payload = await apiRequest<{ project: ApiProjectDetail }>(
        `/api/projects/${projectId}`,
        token
      );
      setProject({
        ...payload.project,
        activities: payload.project.activities ?? [],
        documents: payload.project.documents ?? [],
        internalTasks: payload.project.internalTasks ?? [],
        commitments: payload.project.commitments ?? [],
        changeProposals: payload.project.changeProposals ?? [],
      });
      setNotFound(false);
    } catch (loadError) {
      if (loadError instanceof Error && loadError.message.includes('no encontrado')) {
        setNotFound(true);
      } else {
        setError(loadError instanceof Error ? loadError.message : 'No se pudo cargar el proyecto');
      }
    } finally {
      setIsLoading(false);
    }
  }, [projectId, token]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const deleteProject = async () => {
    if (!token || !project || !isAdmin) {
      return;
    }

    const confirmed = window.confirm(
      `Eliminar definitivamente el proyecto "${project.title}"? Las actividades, solicitudes y compromisos quedan como historial desvinculado.`
    );

    if (!confirmed) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${project.id}`, token, { method: 'DELETE' });
      toast.success('Proyecto eliminado');
      navigate('/proyectos', { replace: true });
    } catch (mutationError) {
      const message =
        mutationError instanceof Error ? mutationError.message : 'No se pudo eliminar el proyecto';
      setError(message);
      toast.error(message);
    } finally {
      setIsMutating(false);
    }
  };

  const updateProjectStatus = async (status: ProjectStatus) => {
    const canManageCurrentProject =
      canMutate && Boolean(project && (isAdmin || project.ownerUser?.id === user?.id));

    if (!token || !project || !canManageCurrentProject) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${project.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(status === 'FINALIZADO' ? { finalizedAt: new Date().toISOString() } : {}),
        }),
      });
      await loadProject();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar el proyecto'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const reviewChangeProposal = async (
    proposalId: string,
    decision: 'APPROVE' | 'REJECT'
  ) => {
    if (!token || !project) {
      return;
    }

    const response =
      decision === 'REJECT'
        ? window.prompt('Motivo del rechazo')?.trim() || null
        : window.prompt('Comentario opcional de aprobación')?.trim() || null;

    await apiRequest(`/api/projects/${project.id}/change-proposals/${proposalId}/review`, token, {
      method: 'PATCH',
      body: JSON.stringify({ decision, response }),
    });
    await loadProject();
  };

  const requestProjectClosure = async () => {
    if (!token || !project || !canMutate || !(isAdmin || project.ownerUser?.id === user?.id)) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/projects/${project.id}/closure-requests`, token, { method: 'POST' });
      toast.success('Solicitud de cierre enviada al Gerente de sucursal');
      await loadProject();
    } catch (mutationError) {
      const message =
        mutationError instanceof Error ? mutationError.message : 'No se pudo solicitar el cierre';
      setError(message);
      toast.error(message);
    } finally {
      setIsMutating(false);
    }
  };

  const reviewClosureProposal = async (
    proposalId: string,
    decision: 'APPROVE' | 'REJECT'
  ) => {
    if (!token || !project) {
      return;
    }

    const response =
      decision === 'REJECT'
        ? window.prompt('Motivo del rechazo')?.trim() || null
        : window.prompt('Comentario opcional de aprobación')?.trim() || null;
    const amountInput =
      decision === 'APPROVE'
        ? window.prompt('Monto cobrado validado', String(project.amountGross))?.trim()
        : '';
    const exchangeInput =
      decision === 'APPROVE' && project.currency === 'ARS'
        ? window.prompt('Tipo de cambio al cobro')?.trim()
        : '';

    await apiRequest(`/api/projects/${project.id}/closure-requests/${proposalId}/review`, token, {
      method: 'PATCH',
      body: JSON.stringify({
        decision,
        response,
        ...(amountInput ? { collectedAmount: Number(amountInput) } : {}),
        ...(exchangeInput ? { collectionExchangeRate: Number(exchangeInput) } : {}),
      }),
    });
    toast.success(decision === 'APPROVE' ? 'Cierre aprobado' : 'Cierre rechazado');
    await loadProject();
  };

  if (notFound) {
    return <Navigate to="/proyectos" replace />;
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <RemoteStateAlert isLoading={isLoading} error={error} onRetry={loadProject} />
      </div>
    );
  }

  const activities = project.activities ?? [];
  const documents = project.documents ?? [];
  const internalTasks = project.internalTasks ?? [];
  const commitments = project.commitments ?? [];
  const changeProposals = project.changeProposals ?? [];
  const openTasks = internalTasks.filter(
    (task) => !['RESUELTA', 'CANCELADA'].includes(task.status)
  );
  const canManageProject = canMutate && (isAdmin || project.ownerUser?.id === user?.id);
  const canRequestProjectChange = canMutate && !canManageProject && Boolean(project.ownerUser?.id);
  const canReviewClosure = canMutate && (isAdmin || user?.role === 'BRANCH_MANAGER');
  const pendingClosureRequest = changeProposals.some(
    (proposal) =>
      proposal.status === 'PENDIENTE' &&
      (proposal.afterPayload?.requestType === 'PROJECT_CLOSURE' ||
        proposal.title.startsWith('Solicitud de cierre:'))
  );
  const hasInvoiceDocument = documents.some((document) => document.documentType === 'INVOICE');
  const closureChecklist = {
    invoice:
      Boolean(project.invoiceNumber) &&
      Boolean(project.invoiceDate) &&
      Boolean(project.invoiceDueDate) &&
      hasInvoiceDocument,
    delivered: Boolean(project.deliveredAt),
  };
  const closureMissingItems = [
    !closureChecklist.invoice
      ? 'Cargá factura con número, fecha, vencimiento y archivo adjunto.'
      : null,
    !closureChecklist.delivered ? 'Marcá el proyecto como entregado.' : null,
  ].filter((item): item is string => Boolean(item));
  const closureDisabledReason =
    project.status === 'CERRADO_COBRADO'
      ? 'El proyecto ya está cerrado/cobrado.'
      : pendingClosureRequest
        ? 'Ya existe una solicitud de cierre pendiente.'
        : closureMissingItems[0] ?? null;
  const canSubmitClosureRequest =
    canManageProject &&
    project.status !== 'CERRADO_COBRADO' &&
    !pendingClosureRequest &&
    closureMissingItems.length === 0;

  return (
    <div className="space-y-6">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={loadProject}
      />
      <ViewToolbar
        icon={<BriefcaseBusiness className="h-5 w-5" />}
        title={project.title}
        description={`${project.company.name} · ${project.ownerUser?.fullName ?? 'Sin responsable'} · ${project.branch?.name ?? 'Sin sucursal'}`}
        summary={`${openTasks.length} solicitudes abiertas · ${commitments.length} compromisos`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/proyectos" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver
              </Link>
            </Button>
            {canManageProject ? (
              <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
                <Pencil className="h-4 w-4" />
                Editar proyecto
              </Button>
            ) : null}
            {canManageProject ? (
              <Button variant="outline" onClick={() => setTaskDialogOpen(true)}>
                Delegar solicitud
              </Button>
            ) : null}
            {canManageProject ? (
              <Button variant="outline" onClick={() => setCommitmentDialogOpen(true)}>
                Nuevo compromiso
              </Button>
            ) : null}
            {canManageProject ? (
              <Button onClick={() => setActivityDialogOpen(true)}>Registrar actividad</Button>
            ) : null}
            {canRequestProjectChange ? (
              <Button variant="outline" onClick={() => setChangeProposalDialogOpen(true)}>
                Proponer cambio
              </Button>
            ) : null}
            {isAdmin ? (
              <Button variant="destructive" onClick={() => void deleteProject()}>
                <Trash2 className="h-4 w-4" />
                Eliminar proyecto
              </Button>
            ) : null}
          </>
        }
      />

      <div className="rounded-3xl border bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <Badge variant="outline" className={`${statusColors[project.status]} border-white/20`}>
              {statusLabels[project.status]}
            </Badge>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{project.title}</h1>
              <p className="mt-1 text-sm text-slate-300">
                Oportunidad origen:{' '}
                <Link to={`/oportunidades/${project.opportunity.id}`} className="underline">
                  {project.opportunity.title}
                </Link>
              </p>
              {project.collaborators && project.collaborators.length > 0 ? (
                <p className="mt-2 text-sm text-slate-300">
                  Participan: {project.collaborators.map((item) => item.user.fullName).join(', ')}
                </p>
              ) : null}
            </div>
          </div>

          {canManageProject ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
              <Button
                variant="secondary"
                disabled={!canSubmitClosureRequest}
                title={closureDisabledReason ?? 'Enviar solicitud de cierre'}
                onClick={() => void requestProjectClosure()}
              >
                <Wallet className="h-4 w-4" />
                Solicitar cierre
              </Button>
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => void updateProjectStatus('EN_PAUSA')}
              >
                <Pause className="h-4 w-4" />
                Pausar
              </Button>
            </div>
          ) : null}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Neto</p>
            <p className="mt-2 text-2xl font-semibold">
              {formatMoney(project.amountNet, project.currency)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Bruto</p>
            <p className="mt-2 text-2xl font-semibold">
              {formatMoney(project.amountGross, project.currency)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Imp. / desc.</p>
            <p className="mt-2 text-2xl font-semibold">
              {parseAmount(project.taxPercent)}% / {parseAmount(project.discountPercent)}%
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">OC</p>
            <p className="mt-2 text-xl font-semibold">{project.purchaseOrderNumber ?? 'Sin OC'}</p>
            <p className="mt-1 text-xs text-slate-300">
              {project.purchaseOrderPaymentTerm ?? 'Sin plazo'}
            </p>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Checklist de cierre</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            <Badge variant={closureChecklist.invoice ? 'secondary' : 'outline'}>
              {closureChecklist.invoice ? 'Factura completa' : 'Factura pendiente'}
            </Badge>
            <Badge variant={closureChecklist.delivered ? 'secondary' : 'outline'}>
              {closureChecklist.delivered ? 'Entrega marcada' : 'Entrega pendiente'}
            </Badge>
            {pendingClosureRequest ? <Badge variant="secondary">Solicitud pendiente</Badge> : null}
          </div>
          {closureMissingItems.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <p className="font-medium">Todavía no se puede solicitar el cierre.</p>
              <div className="mt-1 space-y-1">
                {closureMissingItems.map((item) => (
                  <p key={item}>- {item}</p>
                ))}
              </div>
              <p className="mt-2 text-xs">
                Los remitos son opcionales; lo obligatorio es marcar la entrega.
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">
              El checklist está completo. Al solicitar cierre se envía una alerta al Gerente de
              sucursal o a Administración para validar el cobro.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Fechas y compromiso</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="flex items-center gap-2 text-muted-foreground">
                <Calendar className="h-4 w-4" />
                Inicio
              </p>
              <p className="mt-1 font-medium">{formatDate(project.startedAt)}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-muted-foreground">Entrega esperada</p>
              <p className="mt-1 font-medium">{formatDate(project.expectedDeliveryDate)}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-muted-foreground">Fecha comprometida</p>
              <p className="mt-1 font-medium">{formatDate(project.committedDeliveryDate)}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-muted-foreground">Cobro</p>
              <p className="mt-1 font-medium">{formatDate(project.collectedAt)}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-muted-foreground">Factura</p>
              <p className="mt-1 font-medium">{formatDate(project.invoiceDate)}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resumen financiero</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-muted-foreground">
                <DollarSign className="h-4 w-4" />
                Moneda
              </span>
              <span className="font-medium">{project.currency}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Orden de compra</span>
              <span className="font-medium">{project.purchaseOrderNumber ?? 'Sin dato'}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Plazo de pago OC</span>
              <span className="text-right font-medium">
                {project.purchaseOrderPaymentTerm ?? 'Sin dato'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Colaboradores</span>
              <span className="text-right font-medium">
                {project.collaborators && project.collaborators.length > 0
                  ? project.collaborators.map((item) => item.user.fullName).join(', ')
                  : 'Sin colaboradores'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Fecha OC</span>
              <span className="font-medium">{formatDate(project.purchaseOrderDate)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Factura</span>
              <span className="font-medium">{project.invoiceNumber ?? 'Sin dato'}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Fecha factura</span>
              <span className="font-medium">{formatDate(project.invoiceDate)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Vencimiento factura</span>
              <span className="font-medium">{formatDate(project.invoiceDueDate)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Monto cobrado</span>
              <span className="font-medium">
                {formatOptionalMoney(project.collectedAmount, project.currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Tipo de cambio cobro</span>
              <span className="font-medium">
                {project.collectionExchangeRate ?? (project.currency === 'ARS' ? 'Sin dato' : 'No aplica')}
              </span>
            </div>
            {project.billingNotes ? (
              <div className="rounded-xl bg-muted/40 p-3 text-muted-foreground">
                {project.billingNotes}
              </div>
            ) : null}
            <ProjectPurchaseOrderPanel
              projectId={project.id}
              documents={documents}
              canManageProject={canManageProject}
              onChanged={loadProject}
            />
            <ProjectInvoicePanel
              project={project}
              documents={documents}
              canManageProject={canManageProject}
              onChanged={loadProject}
            />
            <ProjectDeliveryPanel
              project={project}
              documents={documents}
              canManageProject={canManageProject}
              onChanged={loadProject}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Solicitudes internas</CardTitle>
          </CardHeader>
          <CardContent>
            {internalTasks.length > 0 ? (
              <div className="space-y-3">
                {internalTasks.map((task) => (
                  <div key={task.id} className="rounded-xl border border-dashed p-3 text-sm">
                    <p className="font-medium">{task.title}</p>
                    <p className="text-muted-foreground">
                      {task.status} · {task.priority} · necesidad {formatDate(task.neededBy)}
                    </p>
                    {task.response ? (
                      <p className="mt-2 text-muted-foreground">{task.response}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin solicitudes internas.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compromisos</CardTitle>
          </CardHeader>
          <CardContent>
            {commitments.length > 0 ? (
              <div className="space-y-3">
                {commitments.map((commitment) => (
                  <div key={commitment.id} className="rounded-xl border border-dashed p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{commitment.type}</Badge>
                      <Badge variant="secondary">{commitment.status}</Badge>
                    </div>
                    <p className="mt-2 font-medium">{commitment.title}</p>
                    <p className="text-muted-foreground">{commitment.value}</p>
                    <p className="text-xs text-muted-foreground">
                      Fecha asociada: {formatDate(commitment.dueDate)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin compromisos registrados.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Actividad reciente</CardTitle>
          </CardHeader>
          <CardContent>
            {activities.length > 0 ? (
              <div className="space-y-3">
                {activities.map((activity) => (
                  <div key={activity.id} className="rounded-xl border border-dashed p-3 text-sm">
                    <p className="font-medium">{activity.subject}</p>
                    <p className="text-muted-foreground">
                      {activity.type} · {formatDate(activity.happenedAt)} · {formatTime(activity.happenedAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {activity.medium ? <Badge variant="secondary">{activity.medium}</Badge> : null}
                      {activity.reason ? <Badge variant="outline">{activity.reason}</Badge> : null}
                    </div>
                    {activity.notes ? <p className="mt-2 text-muted-foreground">{activity.notes}</p> : null}
                    <div className="mt-3">
                      <ActivityEvidencePanel
                        activityId={activity.id}
                        initialAttachments={activity.attachments ?? []}
                        compact
                        onChanged={loadProject}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin actividad registrada.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {changeProposals.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Propuestas de cambio</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {changeProposals.map((proposal) => {
                const isClosureProposal =
                  proposal.afterPayload?.requestType === 'PROJECT_CLOSURE' ||
                  proposal.title.startsWith('Solicitud de cierre:');
                const canReviewThisProposal =
                  proposal.status === 'PENDIENTE' &&
                  (isClosureProposal ? canReviewClosure : canManageProject);

                return (
                  <div key={proposal.id} className="rounded-xl border border-dashed p-4 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{proposal.status}</Badge>
                      {isClosureProposal ? (
                        <Badge variant="secondary">Cierre de proyecto</Badge>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        {proposal.requesterUser?.fullName ?? 'Sin solicitante'} ·{' '}
                        {formatDate(proposal.createdAt)}
                      </span>
                    </div>
                    <p className="mt-2 font-medium">{proposal.title}</p>
                    <div className="mt-3 space-y-2">
                      {(proposal.diffPayload?.changes ?? []).map((change) => (
                        <div key={change.field} className="rounded-lg bg-muted/40 p-2">
                          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                            {change.field}
                          </p>
                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            Antes: {JSON.stringify(change.before)}
                          </p>
                          <p className="break-words text-xs">
                            Después: {JSON.stringify(change.after)}
                          </p>
                        </div>
                      ))}
                    </div>
                    {proposal.response ? (
                      <p className="mt-3 text-muted-foreground">Respuesta: {proposal.response}</p>
                    ) : null}
                    {canReviewThisProposal ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            isClosureProposal
                              ? void reviewClosureProposal(proposal.id, 'APPROVE')
                              : void reviewChangeProposal(proposal.id, 'APPROVE')
                          }
                        >
                          {isClosureProposal ? 'Aprobar cierre' : 'Aprobar y aplicar'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            isClosureProposal
                              ? void reviewClosureProposal(proposal.id, 'REJECT')
                              : void reviewChangeProposal(proposal.id, 'REJECT')
                          }
                        >
                          Rechazar
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
          </CardContent>
        </Card>
      ) : null}

      <InternalTaskFormDialog
        open={canManageProject && taskDialogOpen}
        companyName={project.company.name}
        companyId={project.company.id}
        opportunityId={project.opportunity.id}
        projectId={project.id}
        defaultTitle={`Gestionar proyecto: ${project.title}`}
        onOpenChange={setTaskDialogOpen}
        onSaved={loadProject}
      />
      <ProjectEditDialog
        open={canRequestProjectChange && changeProposalDialogOpen}
        project={project}
        mode="proposal"
        onOpenChange={setChangeProposalDialogOpen}
        onSaved={loadProject}
      />
      <ProjectActivityFormDialog
        open={canManageProject && activityDialogOpen}
        companyId={project.company.id}
        opportunityId={project.opportunity.id}
        projectId={project.id}
        onOpenChange={setActivityDialogOpen}
        onSaved={loadProject}
      />
      <ProjectEditDialog
        open={canManageProject && editDialogOpen}
        project={project}
        onOpenChange={setEditDialogOpen}
        onSaved={loadProject}
      />
      <ProjectCommitmentDialog
        open={canManageProject && commitmentDialogOpen}
        project={project}
        onOpenChange={setCommitmentDialogOpen}
        onSaved={loadProject}
      />
    </div>
  );
}
