import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { InternalTaskFormDialog } from '@/components/internal-tasks/InternalTaskFormDialog';
import { OpportunityCommitmentDialog } from '@/components/pipeline/OpportunityCommitmentDialog';
import { OpportunityConvertDialog } from '@/components/pipeline/OpportunityConvertDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { OpportunityFormDialog } from '@/components/pipeline/OpportunityFormDialog';
import { estadoColors, prioridadColors } from '@/data/crmData';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { getApiUrl } from '@/lib/api-base';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/crm-api';
import { useCrm } from '@/lib/crm-store';
import { dateOnlyTimestamp, formatDateOnly } from '@/lib/date-utils';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Clock,
  Pencil,
  Target,
  User,
  Users,
} from 'lucide-react';

const activityColors = {
  'Contacto comercial': 'border-blue-200 bg-blue-50 text-blue-700',
  Seguimiento: 'border-slate-200 bg-slate-50 text-slate-700',
  Reunión: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  'Validación técnica': 'border-sky-200 bg-sky-50 text-sky-700',
  'Coordinación logística': 'border-cyan-200 bg-cyan-50 text-cyan-700',
  'Envío de documentación': 'border-blue-200 bg-blue-50 text-blue-800',
  Otro: 'border-zinc-200 bg-zinc-50 text-zinc-700',
} as const;

type TaskStatus = 'PENDIENTE' | 'EN_PROCESO' | 'DEVUELTA' | 'REASIGNADA' | 'RESUELTA' | 'CANCELADA';

const CONVERSION_APPROVAL_TYPE = 'APROBACION_GERENCIA_CONVERSION';

interface OpportunityDetail {
  id: string;
  title: string;
  nextActionDate: string | null;
  company: { id: string; name: string };
  ownerUser?: { id: string; fullName: string; email: string } | null;
  project?: { id: string; title: string; status: string } | null;
  contacts?: Array<{
    contactId: string;
    isPrimary: boolean;
    role?: { id: string; label: string } | null;
  }>;
  internalTasks: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    priority: string;
    neededBy: string | null;
    response: string | null;
    assigneeUser?: { id: string; fullName: string; email: string } | null;
    assigneeDepartment?: { id: string; key: string; name: string } | null;
  }>;
  commitments: Array<{
    id: string;
    type: string;
    title: string;
    value: string;
    dueDate: string | null;
    status: string;
    ownerUser?: { id: string; fullName: string; email: string } | null;
  }>;
  changeProposals: Array<{
    id: string;
    entityType: 'OPPORTUNITY' | 'PROJECT';
    status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'CANCELADA';
    title: string;
    afterPayload?: {
      requestType?: string;
      project?: Record<string, unknown>;
      purchaseOrderDocument?: {
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
      };
    } | null;
    diffPayload?: { changes?: Array<{ field: string; before: unknown; after: unknown }> } | null;
    response: string | null;
    createdAt: string;
    requesterUser?: { id: string; fullName: string; email: string } | null;
  }>;
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function hasConfirmedCommitment(
  commitments: OpportunityDetail['commitments'] | undefined,
  type: string
) {
  return Boolean(
    commitments?.some((commitment) => commitment.type === type && commitment.status === 'CONFIRMADO')
  );
}

function isProjectConversionProposal(proposal: OpportunityDetail['changeProposals'][number]) {
  return proposal.entityType === 'PROJECT' && proposal.afterPayload?.requestType === 'PROJECT_CONVERSION';
}

function formatPayloadDate(value: unknown) {
  return typeof value === 'string' ? formatDateOnly(value) : 'Sin fecha';
}

function formatPayloadMoney(project: Record<string, unknown> | undefined) {
  const currency = typeof project?.currency === 'string' ? project.currency : 'USD';
  const amount = Number(project?.amountNet ?? 0);
  return `${currency} ${amount.toLocaleString('es-AR')}`;
}

export function OpportunityDetailView() {
  const { canMutate, isAdmin, token, user } = useAuth();
  const { users: assignableUsers } = useAssignableUsers();
  const navigate = useNavigate();
  const { opportunityId } = useParams();
  const {
    contacts,
    companies,
    opportunities,
    lostOpportunities,
    activities,
    upsertOpportunity,
    proposeOpportunityChange,
    markOpportunityLost,
    reopenOpportunity,
    upsertActivity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [changeProposalDialogOpen, setChangeProposalDialogOpen] = useState(false);
  const [commitmentDialogOpen, setCommitmentDialogOpen] = useState(false);
  const [convertDialogOpen, setConvertDialogOpen] = useState(false);
  const [commitmentDraft, setCommitmentDraft] = useState<{
    initialType: string;
    initialTitle: string;
    initialValue: string;
  } | null>(null);
  const [opportunityDetail, setOpportunityDetail] = useState<OpportunityDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const opportunity =
    opportunities.find((item) => item.id === opportunityId) ??
    lostOpportunities.find((item) => item.id === opportunityId);
  const isLostOpportunity = Boolean(opportunity?.lostAt);

  const loadOpportunityDetail = useCallback(async () => {
    if (!token || !opportunityId) {
      setOpportunityDetail(null);
      return;
    }

    setDetailError(null);

    try {
      const payload = await apiRequest<{ opportunity: OpportunityDetail }>(
        `/api/opportunities/${opportunityId}`,
        token
      );
      setOpportunityDetail({
        ...payload.opportunity,
        internalTasks: payload.opportunity.internalTasks ?? [],
        commitments: payload.opportunity.commitments ?? [],
        changeProposals: payload.opportunity.changeProposals ?? [],
      });
    } catch (error) {
      setDetailError(
        error instanceof Error ? error.message : 'No se pudo cargar el detalle de oportunidad'
      );
    }
  }, [opportunityId, token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOpportunityDetail();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadOpportunityDetail]);

  const linkedContact = useMemo(
    () =>
      contacts.find((contact) => contact.id === opportunity?.contactId) ??
      contacts.find(
        (contact) =>
          contact.empresa === opportunity?.empresa && contact.contacto === opportunity?.contacto
      ) ??
      null,
    [contacts, opportunity]
  );
  const linkedContacts = useMemo(() => {
    const contactIds = opportunity?.contactIds?.length
      ? opportunity.contactIds
      : opportunity?.contactId
        ? [opportunity.contactId]
        : [];

    return contactIds
      .map((contactId) => contacts.find((contact) => contact.id === contactId) ?? null)
      .filter((contact): contact is NonNullable<typeof contact> => Boolean(contact));
  }, [contacts, opportunity]);
  const contactRoleByContactId = useMemo(
    () =>
      new Map(
        (opportunityDetail?.contacts ?? []).map((contactLink) => [
          contactLink.contactId,
          contactLink.role?.label ?? null,
        ])
      ),
    [opportunityDetail?.contacts]
  );
  const collaboratorUsers = useMemo(
    () =>
      (opportunity?.collaboratorUserIds ?? [])
        .map((userId) => assignableUsers.find((user) => user.id === userId) ?? null)
        .filter((user): user is NonNullable<typeof user> => Boolean(user)),
    [assignableUsers, opportunity?.collaboratorUserIds]
  );

  const relatedActivities = useMemo(() => {
    if (!opportunity) {
      return [];
    }

    const linkedContactIds = new Set(
      opportunity.contactIds?.length
        ? opportunity.contactIds
        : [opportunity.contactId].filter(Boolean)
    );

    return activities
      .filter(
        (activity) =>
          activity.opportunityId === opportunity.id ||
          (!activity.opportunityId &&
            ((activity.contactIds?.some((contactId) => linkedContactIds.has(contactId)) ||
              (activity.contactId && linkedContactIds.has(activity.contactId))) ||
              (activity.empresa === opportunity.empresa &&
                activity.contacto === opportunity.contacto)))
      )
      .sort((left, right) => dateOnlyTimestamp(right.fecha) - dateOnlyTimestamp(left.fecha));
  }, [activities, opportunity]);

  const conversionApprovalReady = hasConfirmedCommitment(
    opportunityDetail?.commitments,
    CONVERSION_APPROVAL_TYPE
  );

  if (!opportunity) {
    return <Navigate to="/pipeline" replace />;
  }

  const canManageOpportunity =
    canMutate && (isAdmin || Boolean(user && opportunity.ownerUserId === user.id));
  const canRequestOpportunityChange =
    canMutate && !isLostOpportunity && !canManageOpportunity && Boolean(opportunity.ownerUserId);
  const internalTasks = opportunityDetail?.internalTasks ?? [];
  const commitments = opportunityDetail?.commitments ?? [];
  const changeProposals = opportunityDetail?.changeProposals ?? [];

  const openGenericCommitmentDialog = () => {
    setCommitmentDraft(null);
    setCommitmentDialogOpen(true);
  };

  const reviewChangeProposal = async (
    proposal: OpportunityDetail['changeProposals'][number],
    decision: 'APPROVE' | 'REJECT'
  ) => {
    if (!token || !opportunityId) {
      return;
    }

    const response =
      decision === 'REJECT'
        ? window.prompt('Motivo del rechazo')?.trim() || null
        : window.prompt('Comentario opcional de aprobación')?.trim() || null;

    const conversionProposal = isProjectConversionProposal(proposal);
    const payload = await apiRequest<{ project?: { id: string } }>(
      conversionProposal
        ? `/api/opportunities/${opportunityId}/project-conversion-requests/${proposal.id}/review`
        : `/api/opportunities/${opportunityId}/change-proposals/${proposal.id}/review`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify({ decision, response }),
      }
    );
    await reload();
    await loadOpportunityDetail();
    if (decision === 'APPROVE' && payload.project?.id) {
      navigate(`/proyectos/${payload.project.id}`);
    }
  };

  const downloadConversionPurchaseOrder = async (
    proposal: OpportunityDetail['changeProposals'][number]
  ) => {
    if (!token || !opportunityId) {
      return;
    }

    try {
      const response = await fetch(
        getApiUrl(
          `/api/opportunities/${opportunityId}/project-conversion-requests/${proposal.id}/purchase-order`
        ),
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message ?? 'No se pudo descargar la orden de compra');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = proposal.afterPayload?.purchaseOrderDocument?.fileName ?? 'orden-compra';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setDetailError(
        downloadError instanceof Error
          ? downloadError.message
          : 'No se pudo descargar la orden de compra'
      );
    }
  };

  return (
    <div className="space-y-6">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error ?? detailError}
        onRetry={async () => {
          await reload();
          await loadOpportunityDetail();
        }}
      />
      <div className="rounded-3xl border bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-slate-200">
              <Target className="h-3.5 w-3.5" />
              Oportunidad
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{opportunity.titulo}</h1>
              <p className="mt-1 text-sm text-slate-300">
                {opportunity.empresa} · {opportunity.contacto}
              </p>
              <p className="mt-2 text-sm text-slate-300">
                Conversión a proyecto:{' '}
                {conversionApprovalReady ? 'aprobación de Gerencia registrada' : 'requiere aprobación de Gerencia'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
            <Button variant="secondary" asChild>
              <Link to={isLostOpportunity ? '/pipeline?vista=perdidas' : '/pipeline'} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver a pipeline
              </Link>
            </Button>
            {canManageOpportunity && !isLostOpportunity ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => setDialogOpen(true)}
              >
                <Pencil className="h-4 w-4" />
                Editar oportunidad
              </Button>
            ) : null}
            {canManageOpportunity && !isLostOpportunity ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => setActivityDialogOpen(true)}
              >
                <Calendar className="h-4 w-4" />
                Registrar actividad
              </Button>
            ) : null}
            {canManageOpportunity && !isLostOpportunity ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => setTaskDialogOpen(true)}
              >
                Delegar solicitud
              </Button>
            ) : null}
            {canManageOpportunity && !isLostOpportunity ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={openGenericCommitmentDialog}
              >
                Nuevo compromiso
              </Button>
            ) : null}
            {canManageOpportunity && !isLostOpportunity ? (
              <Button variant="secondary" onClick={() => setConvertDialogOpen(true)}>
                Cargar OC
              </Button>
            ) : null}
            {canManageOpportunity && !isLostOpportunity ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => {
                  const reason = window.prompt('Motivo obligatorio de pérdida')?.trim();
                  if (!reason) return;
                  const notes = window.prompt('Notas opcionales')?.trim() || null;
                  void markOpportunityLost(opportunity.id, { reason, notes });
                }}
              >
                Dar por perdida
              </Button>
            ) : null}
            {canManageOpportunity && isLostOpportunity ? (
              <Button
                variant="secondary"
                onClick={() => {
                  if (!window.confirm('Reabrir esta oportunidad y devolverla al pipeline?')) return;
                  void reopenOpportunity(opportunity.id);
                }}
              >
                Reabrir oportunidad
              </Button>
            ) : null}
            {canRequestOpportunityChange ? (
              <Button variant="secondary" onClick={() => setChangeProposalDialogOpen(true)}>
                Proponer cambio
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-slate-300">Valor</p>
            <p className="mt-2 text-2xl font-semibold">
              {opportunity.currency ?? 'USD'} {opportunity.valorPotencial.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Ponderado</p>
            <p className="mt-2 text-2xl font-semibold">
              {opportunity.currency ?? 'USD'} {opportunity.montoPonderado.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Probabilidad</p>
            <p className="mt-2 text-2xl font-semibold">{opportunity.probabilidad}%</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Score</p>
            <p className="mt-2 text-2xl font-semibold">{opportunity.score}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader>
            <CardTitle>Resumen de oportunidad</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 rounded-xl bg-muted/30 p-3">
                {isLostOpportunity ? (
                  <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                    Perdida
                  </Badge>
                ) : (
                  <Badge variant="outline" className={estadoColors[opportunity.estado]}>
                    {opportunity.estado}
                  </Badge>
                )}
                <Badge variant="outline" className={prioridadColors[opportunity.prioridad]}>
                  {opportunity.prioridad}
                </Badge>
              </div>
              {isLostOpportunity ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <p className="font-medium">Motivo de pérdida: {opportunity.lostReason ?? 'Sin motivo'}</p>
                  <p className="mt-1">
                    {opportunity.lostAt
                      ? formatDateOnly(opportunity.lostAt)
                      : 'Sin fecha'}
                  </p>
                  {opportunity.lostNotes ? <p className="mt-2">{opportunity.lostNotes}</p> : null}
                </div>
              ) : null}
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Próxima acción
                </p>
                <p className="mt-1 text-sm font-medium">{opportunity.proximaAccion}</p>
                <p className="text-sm text-muted-foreground">
                  {opportunity.fechaProximaAccion
                    ? formatDateOnly(opportunity.fechaProximaAccion)
                    : 'Sin fecha'}
                </p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Notas</p>
                <p className="mt-1 text-sm text-muted-foreground">{opportunity.notas}</p>
              </div>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Empresa</p>
                <Link
                  to={`/empresas/${encodeURIComponent(opportunity.empresa)}`}
                  className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                >
                  <Building2 className="h-4 w-4" />
                  {opportunity.empresa}
                </Link>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Contacto</p>
                {linkedContacts.length > 0 ? (
                  <div className="mt-2 flex flex-col gap-2">
                    {linkedContacts.map((contact, index) => (
                      <Link
                        key={contact.id}
                        to={`/contactos/${contact.id}`}
                        className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                      >
                        <User className="h-4 w-4" />
                        {contact.contacto}
                        {index === 0 ? (
                          <Badge variant="secondary" className="ml-1">
                            principal
                          </Badge>
                        ) : null}
                        {contactRoleByContactId.get(contact.id) ? (
                          <Badge variant="outline" className="ml-1">
                            {contactRoleByContactId.get(contact.id)}
                          </Badge>
                        ) : null}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-sm">{opportunity.contacto}</p>
                )}
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Responsable</p>
                <p className="mt-1 text-sm">{opportunity.responsable}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  <Users className="h-4 w-4" />
                  Colaboradores
                </p>
                {collaboratorUsers.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {collaboratorUsers.map((user) => (
                      <Badge key={user.id} variant="outline">
                        {user.fullName}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Sin colaboradores</p>
                )}
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Última actividad
                </p>
                <p className="mt-1 text-sm">
                  {opportunity.ultimaActividad
                    ? formatDateOnly(opportunity.ultimaActividad)
                    : 'Sin actividad'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Atajos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link to={`/pipeline?estado=${encodeURIComponent(opportunity.estado)}`}>
                Ver etapa actual
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link to={`/actividades?q=${encodeURIComponent(opportunity.empresa)}`}>
                Ver actividades relacionadas
              </Link>
            </Button>
            {linkedContact ? (
              <Button variant="outline" className="w-full justify-start" asChild>
                <Link to={`/contactos/${linkedContact.id}`}>Abrir ficha del contacto</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Solicitudes internas</CardTitle>
          </CardHeader>
          <CardContent>
            {internalTasks.length ? (
              <div className="space-y-3">
                {internalTasks.map((task) => (
                  <div key={task.id} className="rounded-xl border border-dashed p-4 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{task.status}</Badge>
                      <Badge variant="secondary">{task.priority}</Badge>
                    </div>
                    <p className="mt-2 font-medium">{task.title}</p>
                    <p className="mt-1 text-muted-foreground">
                      Asignado a{' '}
                      {task.assigneeUser?.fullName ??
                        task.assigneeDepartment?.name ??
                        'Sin asignar'}{' '}
                      · necesidad {formatDate(task.neededBy)}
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
            {commitments.length ? (
              <div className="space-y-3">
                {commitments.map((commitment) => (
                  <div key={commitment.id} className="rounded-xl border border-dashed p-4 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{commitment.type}</Badge>
                      <Badge variant="outline">{commitment.status}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(commitment.dueDate)}
                      </span>
                    </div>
                    <p className="mt-2 font-medium">{commitment.title}</p>
                    <p className="mt-1 text-muted-foreground">{commitment.value}</p>
                    {commitment.ownerUser ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Responsable: {commitment.ownerUser.fullName}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin compromisos registrados.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {changeProposals.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Propuestas de cambio</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {changeProposals.map((proposal) => {
              const conversionProposal = isProjectConversionProposal(proposal);
              const projectPayload = proposal.afterPayload?.project;
              const canReviewProposal =
                proposal.status === 'PENDIENTE' &&
                (conversionProposal ? isAdmin : canManageOpportunity);

              return (
                <div key={proposal.id} className="rounded-xl border border-dashed p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{proposal.status}</Badge>
                    {conversionProposal ? <Badge variant="secondary">Conversión a proyecto</Badge> : null}
                    <span className="text-xs text-muted-foreground">
                      {proposal.requesterUser?.fullName ?? 'Sin solicitante'} · {formatDate(proposal.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 font-medium">{proposal.title}</p>

                  {conversionProposal ? (
                    <div className="mt-3 grid gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <p className="text-xs text-muted-foreground">Proyecto</p>
                        <p className="font-medium">{String(projectPayload?.title ?? 'Sin título')}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Monto neto</p>
                        <p className="font-medium">{formatPayloadMoney(projectPayload)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Impuesto / descuento</p>
                        <p className="font-medium">
                          {String(projectPayload?.taxPercent ?? 0)}% / {String(projectPayload?.discountPercent ?? 0)}%
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">OC</p>
                        <p className="font-medium">{String(projectPayload?.purchaseOrderNumber ?? 'Sin número')}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Fecha OC</p>
                        <p className="font-medium">{formatPayloadDate(projectPayload?.purchaseOrderDate)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Plazo de pago</p>
                        <p className="font-medium">{String(projectPayload?.purchaseOrderPaymentTerm ?? 'Sin plazo')}</p>
                      </div>
                      {proposal.afterPayload?.purchaseOrderDocument?.fileName ? (
                        <div className="sm:col-span-2 lg:col-span-3">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void downloadConversionPurchaseOrder(proposal)}
                          >
                            Descargar OC: {proposal.afterPayload.purchaseOrderDocument.fileName}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : (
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
                  )}

                  {proposal.response ? (
                    <p className="mt-3 text-muted-foreground">Respuesta: {proposal.response}</p>
                  ) : null}
                  {canReviewProposal ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => void reviewChangeProposal(proposal, 'APPROVE')}>
                        {conversionProposal ? 'Aprobar y crear proyecto' : 'Aprobar y aplicar'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void reviewChangeProposal(proposal, 'REJECT')}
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

      <Card>
        <CardHeader>
          <CardTitle>Timeline relacionado</CardTitle>
        </CardHeader>
        <CardContent>
          {relatedActivities.length > 0 ? (
            <div className="space-y-4">
              {relatedActivities.map((activity) => (
                <div key={activity.id} className="rounded-xl border border-dashed p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline" className={activityColors[activity.tipo]}>
                          {activity.tipo}
                        </Badge>
                        {activity.medio ? (
                          <Badge variant="secondary">{activity.medio}</Badge>
                        ) : null}
                        {activity.motivo ? (
                          <Badge variant="outline">{activity.motivo}</Badge>
                        ) : null}
                        {activity.opportunityId === opportunity.id ? (
                          <Badge variant="secondary">Vinculada</Badge>
                        ) : null}
                      </div>
                      <Link
                        to={`/actividades/${activity.id}`}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        {activity.resultado}
                      </Link>
                      <p className="text-sm text-muted-foreground">{activity.notas}</p>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        {formatDateOnly(activity.fecha)}
                      </div>
                      {activity.hora ? (
                        <div className="mt-1 flex items-center gap-2">
                          <Clock className="h-4 w-4" />
                          {activity.hora}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-2">
                    <ArrowRight className="h-4 w-4 text-primary" />
                    <span className="font-medium">{activity.proximaAccion}</span>
                    <span className="text-muted-foreground">
                      {activity.fechaProxima
                        ? `· ${formatDateOnly(activity.fechaProxima)}`
                        : '· sin fecha'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Esta oportunidad todavía no tiene actividad relacionada visible.
            </p>
          )}
        </CardContent>
      </Card>

      <OpportunityFormDialog
        open={canManageOpportunity && dialogOpen}
        opportunity={opportunity}
        contacts={contacts}
        initialContactId={linkedContact?.id ?? null}
        onOpenChange={setDialogOpen}
        onSave={upsertOpportunity}
      />
      <ActivityFormDialog
        open={canManageOpportunity && activityDialogOpen}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        initialCompanyName={opportunity.empresa}
        initialContactId={linkedContact?.id ?? opportunity.contactId}
        initialOpportunityId={opportunity.id}
        onOpenChange={setActivityDialogOpen}
        onSave={upsertActivity}
      />
      <InternalTaskFormDialog
        open={canManageOpportunity && taskDialogOpen}
        companyName={opportunity.empresa}
        companyId={opportunityDetail?.company.id ?? null}
        opportunityId={opportunity.id}
        defaultTitle={`Validar ${opportunity.titulo}`}
        onOpenChange={setTaskDialogOpen}
        onSaved={async () => {
          await reload();
          await loadOpportunityDetail();
        }}
      />
      <OpportunityFormDialog
        open={canRequestOpportunityChange && changeProposalDialogOpen}
        opportunity={opportunity}
        contacts={contacts}
        initialContactId={linkedContact?.id ?? null}
        dialogTitle="Proponer cambio de oportunidad"
        submitLabel="Enviar propuesta"
        onOpenChange={setChangeProposalDialogOpen}
        onSave={async (proposedOpportunity) => {
          await proposeOpportunityChange(proposedOpportunity);
          await loadOpportunityDetail();
        }}
      />
      <OpportunityConvertDialog
        open={canManageOpportunity && convertDialogOpen}
        opportunity={opportunity}
        detail={opportunityDetail}
        onOpenChange={setConvertDialogOpen}
        onSubmitted={async () => {
          await reload();
          await loadOpportunityDetail();
        }}
        onConverted={async (projectId) => {
          await reload();
          await loadOpportunityDetail();
          navigate(`/proyectos/${projectId}`);
        }}
      />
      <OpportunityCommitmentDialog
        open={canManageOpportunity && commitmentDialogOpen}
        opportunity={
          opportunityDetail
            ? {
                id: opportunityDetail.id,
                title: opportunityDetail.title,
                company: opportunityDetail.company,
                ownerUser: opportunityDetail.ownerUser,
                nextActionDate: opportunityDetail.nextActionDate,
              }
            : null
        }
        initialType={commitmentDraft?.initialType}
        initialTitle={commitmentDraft?.initialTitle}
        initialValue={commitmentDraft?.initialValue}
        initialStatus="CONFIRMADO"
        onOpenChange={(open) => {
          setCommitmentDialogOpen(open);
          if (!open) {
            setCommitmentDraft(null);
          }
        }}
        onSaved={loadOpportunityDetail}
      />
    </div>
  );
}
