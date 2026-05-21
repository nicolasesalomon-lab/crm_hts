import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import {
  SettingsCatalogDialog,
  type SettingsCatalogInput,
  type SettingsCatalogKind,
} from '@/components/admin/SettingsCatalogDialog';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  defaultActivityCatalog,
  normalizeActivityCatalog,
  type ActivityCatalog,
} from '@/hooks/useActivityCatalog';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { Database, Settings, ShieldCheck } from 'lucide-react';

interface Department {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isActive: boolean;
  position: number;
  _count?: { users: number; assignedTasks: number };
}

interface ContactRole {
  id: string;
  key: string;
  label: string;
  description: string | null;
  isActive: boolean;
  position: number;
  _count?: { opportunityContacts: number };
}

interface AlertThresholds {
  taskDueSoonDays: number;
  commitmentDueSoonDays: number;
  opportunityStaleDays: number;
  projectNoActivityDays: number;
  finalizedCollectionDays: number;
}

interface OperationModel {
  roles: Array<{
    role: string;
    label: string;
    description: string;
    capabilities: string[];
  }>;
  departments: Array<{
    key: string;
    label: string;
    responsibilities: string[];
    typicalCommitments: string[];
  }>;
  internalTaskPolicy: {
    assignmentRule: string;
    handoffRule: string;
    commitmentRule: string;
  };
  projectionPolicy: {
    base: string;
    adjustment: string;
  };
}

interface AttachmentStorageStatus {
  provider: string;
  configured: boolean;
  implemented: boolean;
  localUploadDir: string | null;
  googleDriveFolderIdConfigured: boolean;
  googleDriveServiceAccountConfigured: boolean;
}

const defaultAlertThresholds: AlertThresholds = {
  taskDueSoonDays: 7,
  commitmentDueSoonDays: 7,
  opportunityStaleDays: 30,
  projectNoActivityDays: 14,
  finalizedCollectionDays: 0,
};

function normalizeKey(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, '_');
}

export function SettingsAdminView() {
  const { token, isAdmin } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [contactRoles, setContactRoles] = useState<ContactRole[]>([]);
  const [alertThresholds, setAlertThresholds] = useState<AlertThresholds>(defaultAlertThresholds);
  const [activityCatalog, setActivityCatalog] = useState<ActivityCatalog>(defaultActivityCatalog);
  const [operationModel, setOperationModel] = useState<OperationModel | null>(null);
  const [attachmentStorage, setAttachmentStorage] = useState<AttachmentStorageStatus | null>(null);
  const [catalogDialogKind, setCatalogDialogKind] = useState<SettingsCatalogKind | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!token) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const [
        departmentPayload,
        contactRolePayload,
        thresholdPayload,
        activityCatalogPayload,
        operationModelPayload,
      ] =
        await Promise.all([
        apiRequest<{ departments: Department[] }>('/api/settings/departments', token),
        apiRequest<{ contactRoles: ContactRole[] }>('/api/settings/contact-roles', token),
        apiRequest<{ thresholds: AlertThresholds }>('/api/settings/alert-thresholds', token),
        apiRequest<{ catalog: ActivityCatalog }>('/api/settings/activity-catalog', token),
        apiRequest<{
          operationModel: OperationModel;
          attachmentStorage: AttachmentStorageStatus;
        }>('/api/settings/operation-model', token),
      ]);
      setDepartments(departmentPayload.departments);
      setContactRoles(contactRolePayload.contactRoles);
      setAlertThresholds(thresholdPayload.thresholds);
      setActivityCatalog(normalizeActivityCatalog(activityCatalogPayload.catalog));
      setOperationModel(operationModelPayload.operationModel);
      setAttachmentStorage(operationModelPayload.attachmentStorage);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar ajustes');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const createDepartment = async (input: SettingsCatalogInput) => {
    if (!token) return;

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest('/api/settings/departments', token, {
        method: 'POST',
        body: JSON.stringify({
          key: normalizeKey(input.key),
          name: input.label,
          description: input.description,
          position: departments.length * 10 + 10,
        }),
      });
      toast.success('Área creada');
      await loadSettings();
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : 'No se pudo crear el área');
    } finally {
      setIsMutating(false);
    }
  };

  const createContactRole = async (input: SettingsCatalogInput) => {
    if (!token) return;

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest('/api/settings/contact-roles', token, {
        method: 'POST',
        body: JSON.stringify({
          key: normalizeKey(input.key),
          label: input.label,
          description: input.description,
          position: contactRoles.length * 10 + 10,
        }),
      });
      toast.success('Rol de contacto creado');
      await loadSettings();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo crear el rol'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const createCatalogItem = async (input: SettingsCatalogInput) => {
    if (catalogDialogKind === 'department') {
      await createDepartment(input);
      return;
    }

    if (catalogDialogKind === 'contactRole') {
      await createContactRole(input);
    }
  };

  const toggleDepartment = async (department: Department) => {
    if (!token) return;

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/settings/departments/${department.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !department.isActive }),
      });
      await loadSettings();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar el área'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const toggleContactRole = async (role: ContactRole) => {
    if (!token) return;

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/settings/contact-roles/${role.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !role.isActive }),
      });
      await loadSettings();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar el rol'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const updateThreshold = (key: keyof AlertThresholds, value: string) => {
    const parsedValue = Number(value);
    setAlertThresholds((current) => ({
      ...current,
      [key]: Number.isNaN(parsedValue) ? 0 : parsedValue,
    }));
  };

  const saveAlertThresholds = async () => {
    if (!token || !isAdmin) return;

    setIsMutating(true);
    setError(null);

    try {
      const payload = await apiRequest<{ thresholds: AlertThresholds }>(
        '/api/settings/alert-thresholds',
        token,
        {
          method: 'PATCH',
          body: JSON.stringify(alertThresholds),
        }
      );
      setAlertThresholds(payload.thresholds);
      toast.success('Umbrales de alerta actualizados');
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudieron guardar alertas'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const updateActivityCatalog = (key: keyof ActivityCatalog, value: string) => {
    setActivityCatalog((current) =>
      normalizeActivityCatalog({
        ...current,
        [key]: value
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
      })
    );
  };

  const saveActivityCatalog = async () => {
    if (!token || !isAdmin) return;

    setIsMutating(true);
    setError(null);

    try {
      const payload = await apiRequest<{ catalog: ActivityCatalog }>(
        '/api/settings/activity-catalog',
        token,
        {
          method: 'PATCH',
          body: JSON.stringify(activityCatalog),
        }
      );
      setActivityCatalog(normalizeActivityCatalog(payload.catalog));
      toast.success('Catálogo de actividades actualizado');
    } catch (mutationError) {
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : 'No se pudo guardar el catálogo de actividades'
      );
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-4">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={loadSettings}
      />
      <ViewToolbar
        icon={<Settings className="h-5 w-5" />}
        title="Ajustes del CRM"
        description="Catálogos configurables para operación comercial e interna."
        summary={`${departments.length} áreas · ${contactRoles.length} roles de contacto · ${activityCatalog.media.length} medios · ${activityCatalog.reasons.length} motivos`}
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_0.75fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Modelo operativo vigente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {operationModel?.roles.map((role) => (
                <div key={role.role} className="rounded-2xl border border-dashed p-4">
                  <Badge variant={role.role === 'ADMIN' ? 'default' : 'secondary'}>
                    {role.label}
                  </Badge>
                  <p className="mt-2 text-sm text-muted-foreground">{role.description}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {role.capabilities.length} capacidades operativas
                  </p>
                </div>
              ))}
            </div>
            {operationModel ? (
              <div className="rounded-2xl bg-muted/40 p-4 text-sm">
                <p className="font-medium">Regla de solicitudes internas</p>
                <p className="mt-1 text-muted-foreground">
                  {operationModel.internalTaskPolicy.assignmentRule}
                </p>
                <p className="mt-2 text-muted-foreground">
                  {operationModel.internalTaskPolicy.commitmentRule}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              Storage de evidencia
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={attachmentStorage?.configured ? 'default' : 'secondary'}>
                {attachmentStorage?.provider ?? 'Sin dato'}
              </Badge>
              <Badge variant={attachmentStorage?.implemented ? 'default' : 'outline'}>
                {attachmentStorage?.implemented ? 'Operativo' : 'Pendiente'}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {attachmentStorage?.localUploadDir
                ? `Directorio local: ${attachmentStorage.localUploadDir}`
                : 'Google Drive está previsto, pero falta implementar el adaptador productivo.'}
            </p>
            <div className="grid gap-2">
              <div className="rounded-xl bg-muted/40 p-3">
                <p className="text-muted-foreground">Carpeta Google Drive</p>
                <p className="font-medium">
                  {attachmentStorage?.googleDriveFolderIdConfigured ? 'Configurada' : 'No configurada'}
                </p>
              </div>
              <div className="rounded-xl bg-muted/40 p-3">
                <p className="text-muted-foreground">Service account</p>
                <p className="font-medium">
                  {attachmentStorage?.googleDriveServiceAccountConfigured
                    ? 'Configurada'
                    : 'No configurada'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Umbrales de alertas</CardTitle>
          <Button size="sm" disabled={!isAdmin || isMutating} onClick={() => void saveAlertThresholds()}>
            Guardar umbrales
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-5">
          <div className="space-y-2">
            <Label htmlFor="threshold-task">Solicitudes próximas</Label>
            <Input
              id="threshold-task"
              type="number"
              min="0"
              max="60"
              value={alertThresholds.taskDueSoonDays}
              onChange={(event) => updateThreshold('taskDueSoonDays', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">Días antes de necesidad.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="threshold-commitment">Compromisos próximos</Label>
            <Input
              id="threshold-commitment"
              type="number"
              min="0"
              max="60"
              value={alertThresholds.commitmentDueSoonDays}
              onChange={(event) => updateThreshold('commitmentDueSoonDays', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">Días antes de vencer.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="threshold-opportunity">Oportunidad quieta</Label>
            <Input
              id="threshold-opportunity"
              type="number"
              min="1"
              max="365"
              value={alertThresholds.opportunityStaleDays}
              onChange={(event) => updateThreshold('opportunityStaleDays', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">Días sin actividad.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="threshold-project">Proyecto quieto</Label>
            <Input
              id="threshold-project"
              type="number"
              min="1"
              max="365"
              value={alertThresholds.projectNoActivityDays}
              onChange={(event) => updateThreshold('projectNoActivityDays', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">Días sin actividad.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="threshold-collection">Cobro pendiente</Label>
            <Input
              id="threshold-collection"
              type="number"
              min="0"
              max="365"
              value={alertThresholds.finalizedCollectionDays}
              onChange={(event) => updateThreshold('finalizedCollectionDays', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">Días tras finalizar.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Catálogo de actividades</CardTitle>
          <Button size="sm" disabled={!isAdmin || isMutating} onClick={() => void saveActivityCatalog()}>
            Guardar catálogo
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="activity-media">Medios/canales de contacto</Label>
            <Textarea
              id="activity-media"
              rows={8}
              value={activityCatalog.media.join('\n')}
              onChange={(event) => updateActivityCatalog('media', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">
              Un valor por línea. Canal o herramienta: WhatsApp, email, teléfono, reunión, LinkedIn.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="activity-reasons">Motivos/objetivos de actividad</Label>
            <Textarea
              id="activity-reasons"
              rows={8}
              value={activityCatalog.reasons.join('\n')}
              onChange={(event) => updateActivityCatalog('reasons', event.target.value)}
              disabled={!isAdmin}
            />
            <p className="text-xs text-muted-foreground">
              Un valor por línea. Objetivo de la gestión: seguimiento, validación, entrega, cobro.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Áreas internas</CardTitle>
            <Button size="sm" disabled={!isAdmin} onClick={() => setCatalogDialogKind('department')}>
              Nueva área
            </Button>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {departments.map((department) => (
                <div key={department.id} className="rounded-2xl border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium">{department.name}</h3>
                        <Badge variant={department.isActive ? 'default' : 'secondary'}>
                          {department.isActive ? 'Activa' : 'Inactiva'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{department.key}</p>
                      {department.description ? (
                        <p className="mt-2 text-sm text-muted-foreground">
                          {department.description}
                        </p>
                      ) : null}
                      <p className="mt-2 text-xs text-muted-foreground">
                        {department._count?.users ?? 0} usuarios ·{' '}
                        {department._count?.assignedTasks ?? 0} solicitudes
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleDepartment(department)}
                    >
                      {department.isActive ? 'Desactivar' : 'Activar'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Roles de contacto cliente</CardTitle>
            <Button size="sm" disabled={!isAdmin} onClick={() => setCatalogDialogKind('contactRole')}>
              Nuevo rol
            </Button>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {contactRoles.map((role) => (
                <div key={role.id} className="rounded-2xl border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium">{role.label}</h3>
                        <Badge variant={role.isActive ? 'default' : 'secondary'}>
                          {role.isActive ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{role.key}</p>
                      {role.description ? (
                        <p className="mt-2 text-sm text-muted-foreground">{role.description}</p>
                      ) : null}
                      <p className="mt-2 text-xs text-muted-foreground">
                        {role._count?.opportunityContacts ?? 0} vínculos con oportunidades
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleContactRole(role)}
                    >
                      {role.isActive ? 'Desactivar' : 'Activar'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
      <SettingsCatalogDialog
        open={Boolean(catalogDialogKind)}
        kind={catalogDialogKind}
        onOpenChange={(open) => {
          if (!open) {
            setCatalogDialogKind(null);
          }
        }}
        onSubmit={createCatalogItem}
      />
    </div>
  );
}
