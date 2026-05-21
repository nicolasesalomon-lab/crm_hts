import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { useBranches } from '@/hooks/useBranches';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

type Currency = 'USD' | 'ARS';
type ProjectStatus = 'ACTIVO' | 'EN_PAUSA' | 'CANCELADO' | 'FINALIZADO' | 'CERRADO_COBRADO';

export interface EditableProject {
  id: string;
  title: string;
  status: ProjectStatus;
  currency: Currency;
  amountNet: string | number;
  taxPercent: string | number;
  discountPercent: string | number;
  purchaseOrderNumber: string | null;
  purchaseOrderDate: string | null;
  purchaseOrderPaymentTerm: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  invoiceDueDate: string | null;
  billingNotes: string | null;
  expectedDeliveryDate: string | null;
  committedDeliveryDate: string | null;
  deliveredAt: string | null;
  finalizedAt: string | null;
  collectedAt: string | null;
  collectedAmount: string | number | null;
  collectionExchangeRate: string | number | null;
  closedAt: string | null;
  notes: string | null;
  branchId?: string | null;
  branch?: { id: string; key: string; name: string } | null;
  ownerUser?: { id: string; fullName: string; email: string } | null;
  collaborators?: Array<{ userId: string; user: { id: string; fullName: string; email: string } }>;
}

interface ProjectEditDialogProps {
  open: boolean;
  project: EditableProject | null;
  mode?: 'edit' | 'proposal';
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : '';
}

function parseAmount(value: string | number) {
  return typeof value === 'number' ? value : Number.parseFloat(value);
}

function toNullableNumber(value: string) {
  return value.trim() ? Number(value) : null;
}

export function ProjectEditDialog({
  open,
  project,
  mode = 'edit',
  onOpenChange,
  onSaved,
}: ProjectEditDialogProps) {
  const { token, user } = useAuth();
  const { users } = useAssignableUsers();
  const { branches, defaultBranchId } = useBranches();
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('ACTIVO');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [amountNet, setAmountNet] = useState('0');
  const [taxPercent, setTaxPercent] = useState('0');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [collaboratorIds, setCollaboratorIds] = useState<string[]>([]);
  const [purchaseOrderNumber, setPurchaseOrderNumber] = useState('');
  const [purchaseOrderDate, setPurchaseOrderDate] = useState('');
  const [purchaseOrderPaymentTerm, setPurchaseOrderPaymentTerm] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [invoiceDueDate, setInvoiceDueDate] = useState('');
  const [billingNotes, setBillingNotes] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [committedDeliveryDate, setCommittedDeliveryDate] = useState('');
  const [deliveredAt, setDeliveredAt] = useState('');
  const [finalizedAt, setFinalizedAt] = useState('');
  const [collectedAt, setCollectedAt] = useState('');
  const [collectedAmount, setCollectedAmount] = useState('');
  const [collectionExchangeRate, setCollectionExchangeRate] = useState('');
  const [closedAt, setClosedAt] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !project) {
      return;
    }

    setTitle(project.title);
    setStatus(project.status);
    setCurrency(project.currency);
    setAmountNet(String(parseAmount(project.amountNet)));
    setTaxPercent(String(parseAmount(project.taxPercent)));
    setDiscountPercent(String(parseAmount(project.discountPercent)));
    setOwnerUserId(project.ownerUser?.id ?? '');
    setBranchId(project.branchId ?? project.branch?.id ?? user?.branchId ?? defaultBranchId);
    setCollaboratorIds(project.collaborators?.map((collaborator) => collaborator.userId) ?? []);
    setPurchaseOrderNumber(project.purchaseOrderNumber ?? '');
    setPurchaseOrderDate(toDateInput(project.purchaseOrderDate));
    setPurchaseOrderPaymentTerm(project.purchaseOrderPaymentTerm ?? '');
    setInvoiceNumber(project.invoiceNumber ?? '');
    setInvoiceDate(toDateInput(project.invoiceDate));
    setInvoiceDueDate(toDateInput(project.invoiceDueDate));
    setBillingNotes(project.billingNotes ?? '');
    setExpectedDeliveryDate(toDateInput(project.expectedDeliveryDate));
    setCommittedDeliveryDate(toDateInput(project.committedDeliveryDate));
    setDeliveredAt(toDateInput(project.deliveredAt));
    setFinalizedAt(toDateInput(project.finalizedAt));
    setCollectedAt(toDateInput(project.collectedAt));
    setCollectedAmount(project.collectedAmount === null ? '' : String(project.collectedAmount));
    setCollectionExchangeRate(
      project.collectionExchangeRate === null ? '' : String(project.collectionExchangeRate)
    );
    setClosedAt(toDateInput(project.closedAt));
    setNotes(project.notes ?? '');
    setSubmitError(null);
  }, [defaultBranchId, open, project, user?.branchId]);

  const toggleCollaborator = (userId: string) => {
    setCollaboratorIds((current) =>
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token || !project) {
      return;
    }

    if (!title.trim()) {
      setSubmitError('Ingresá un título para el proyecto.');
      return;
    }

    const parsedAmountNet = Number(amountNet);
    const parsedTaxPercent = Number(taxPercent);
    const parsedDiscountPercent = Number(discountPercent);
    const parsedCollectedAmount = toNullableNumber(collectedAmount);
    const parsedCollectionExchangeRate = toNullableNumber(collectionExchangeRate);

    if (Number.isNaN(parsedAmountNet) || parsedAmountNet < 0) {
      setSubmitError('El monto neto tiene que ser mayor o igual a 0.');
      return;
    }

    if (Number.isNaN(parsedTaxPercent) || parsedTaxPercent < 0 || parsedTaxPercent > 100) {
      setSubmitError('El impuesto tiene que estar entre 0 y 100%.');
      return;
    }

    if (
      Number.isNaN(parsedDiscountPercent) ||
      parsedDiscountPercent < 0 ||
      parsedDiscountPercent > 100
    ) {
      setSubmitError('El descuento tiene que estar entre 0 y 100%.');
      return;
    }

    if (
      parsedCollectedAmount !== null &&
      (Number.isNaN(parsedCollectedAmount) || parsedCollectedAmount <= 0)
    ) {
      setSubmitError('El monto cobrado tiene que ser mayor a 0.');
      return;
    }

    if (
      parsedCollectionExchangeRate !== null &&
      (Number.isNaN(parsedCollectionExchangeRate) || parsedCollectionExchangeRate <= 0)
    ) {
      setSubmitError('El tipo de cambio al cobro tiene que ser mayor a 0.');
      return;
    }

    if (!branchId) {
      setSubmitError('Seleccioná la sucursal responsable.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const statusPayload = status === 'CERRADO_COBRADO' ? {} : { status };
      await apiRequest(
        mode === 'proposal'
          ? `/api/projects/${project.id}/change-proposals`
          : `/api/projects/${project.id}`,
        token,
        {
          method: mode === 'proposal' ? 'POST' : 'PATCH',
          body: JSON.stringify({
            title: title.trim(),
            ...statusPayload,
            currency,
            amountNet: parsedAmountNet,
            taxPercent: parsedTaxPercent,
            discountPercent: parsedDiscountPercent,
            branchId,
            collaboratorUserIds: collaboratorIds.filter((userId) => userId !== ownerUserId),
            purchaseOrderNumber: purchaseOrderNumber.trim() || null,
            purchaseOrderDate: purchaseOrderDate || null,
            purchaseOrderPaymentTerm: purchaseOrderPaymentTerm.trim() || null,
            invoiceNumber: invoiceNumber.trim() || null,
            invoiceDate: invoiceDate || null,
            invoiceDueDate: invoiceDueDate || null,
            billingNotes: billingNotes.trim() || null,
            expectedDeliveryDate: expectedDeliveryDate || null,
            committedDeliveryDate: committedDeliveryDate || null,
            deliveredAt: deliveredAt || null,
            finalizedAt: finalizedAt || null,
            collectedAt: collectedAt || null,
            collectedAmount: parsedCollectedAmount,
            collectionExchangeRate: parsedCollectionExchangeRate,
            closedAt: closedAt || null,
            notes: notes.trim() || null,
          }),
        }
      );

      toast.success(mode === 'proposal' ? 'Propuesta de cambio enviada' : 'Proyecto actualizado');
      await onSaved?.();
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo actualizar el proyecto');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open && Boolean(project)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{mode === 'proposal' ? 'Proponer cambio de proyecto' : 'Editar proyecto'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid max-h-[72vh] gap-4 overflow-y-auto pr-1 sm:pr-2 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-title">Título</Label>
              <Input id="project-title" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-status">Estado</Label>
              <select
                id="project-status"
                value={status}
                onChange={(event) => setStatus(event.target.value as ProjectStatus)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="ACTIVO">Activo</option>
                <option value="EN_PAUSA">En pausa</option>
                <option value="CANCELADO">Cancelado</option>
                {project?.status === 'FINALIZADO' ? (
                  <option value="FINALIZADO">Finalizado</option>
                ) : null}
                {project?.status === 'CERRADO_COBRADO' ? (
                  <option value="CERRADO_COBRADO">Cerrado/cobrado</option>
                ) : null}
              </select>
              <p className="text-xs text-muted-foreground">
                Finalizado y cerrado/cobrado los define automáticamente el cierre aprobado por
                Gerencia de sucursal.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-owner">Responsable HTS fijo</Label>
              <select
                id="project-owner"
                value={ownerUserId}
                disabled
                onChange={(event) => setOwnerUserId(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="">Sin responsable</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                El responsable principal queda fijo; desde acá solo se modifican colaboradores.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-branch">Sucursal responsable</Label>
              <select
                id="project-branch"
                value={branchId}
                onChange={(event) => setBranchId(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="">Seleccionar sucursal</option>
                {branches
                  .filter((branch) => branch.isActive || branch.id === project?.branchId)
                  .map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Esta sucursal define aprobación de cierre y alertas de cobro.
              </p>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label>Colaboradores HTS</Label>
              <div className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
                {users.length > 0 ? (
                  users.map((user) => (
                    <label key={user.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={collaboratorIds.includes(user.id)}
                        disabled={user.id === ownerUserId}
                        onChange={() => toggleCollaborator(user.id)}
                      />
                      {user.fullName}
                      {user.id === ownerUserId ? (
                        <span className="text-xs text-muted-foreground">(responsable)</span>
                      ) : null}
                    </label>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Sin usuarios disponibles.</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-currency">Moneda</Label>
              <select
                id="project-currency"
                value={currency}
                onChange={(event) => setCurrency(event.target.value as Currency)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="USD">USD</option>
                <option value="ARS">ARS</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-amount-net">Monto neto</Label>
              <Input
                id="project-amount-net"
                type="number"
                min="0"
                step="0.01"
                value={amountNet}
                onChange={(event) => setAmountNet(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-tax-percent">Impuesto %</Label>
              <Input
                id="project-tax-percent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={taxPercent}
                onChange={(event) => setTaxPercent(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-discount-percent">Descuento %</Label>
              <Input
                id="project-discount-percent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={discountPercent}
                onChange={(event) => setDiscountPercent(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Todo descuento mayor a 0 requiere compromiso DESCUENTO_APROBADO.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-po">Orden de compra</Label>
              <Input
                id="project-po"
                value={purchaseOrderNumber}
                onChange={(event) => setPurchaseOrderNumber(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-po-date">Fecha OC</Label>
              <Input
                id="project-po-date"
                type="date"
                value={purchaseOrderDate}
                onChange={(event) => setPurchaseOrderDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-po-term">Plazo de pago OC</Label>
              <Input
                id="project-po-term"
                value={purchaseOrderPaymentTerm}
                onChange={(event) => setPurchaseOrderPaymentTerm(event.target.value)}
                placeholder="Ej: 30 días fecha factura"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-invoice">Factura</Label>
              <Input
                id="project-invoice"
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-invoice-date">Fecha factura</Label>
              <Input
                id="project-invoice-date"
                type="date"
                value={invoiceDate}
                onChange={(event) => setInvoiceDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-invoice-due-date">Vencimiento factura</Label>
              <Input
                id="project-invoice-due-date"
                type="date"
                value={invoiceDueDate}
                onChange={(event) => setInvoiceDueDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-expected-date">Entrega esperada</Label>
              <Input
                id="project-expected-date"
                type="date"
                value={expectedDeliveryDate}
                onChange={(event) => setExpectedDeliveryDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-committed-date">Fecha comprometida</Label>
              <Input
                id="project-committed-date"
                type="date"
                value={committedDeliveryDate}
                onChange={(event) => setCommittedDeliveryDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-delivered-date">Fecha entrega real</Label>
              <Input
                id="project-delivered-date"
                type="date"
                value={deliveredAt}
                onChange={(event) => setDeliveredAt(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-finalized-date">Fecha finalización</Label>
              <Input
                id="project-finalized-date"
                type="date"
                value={finalizedAt}
                onChange={(event) => setFinalizedAt(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-collected-date">Fecha cobro</Label>
              <Input
                id="project-collected-date"
                type="date"
                value={collectedAt}
                onChange={(event) => setCollectedAt(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-closed-date">Fecha cierre</Label>
              <Input
                id="project-closed-date"
                type="date"
                value={closedAt}
                onChange={(event) => setClosedAt(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-collected-amount">Monto cobrado</Label>
              <Input
                id="project-collected-amount"
                type="number"
                min="0"
                step="0.01"
                value={collectedAmount}
                onChange={(event) => setCollectedAmount(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-collection-exchange-rate">Tipo de cambio al cobro</Label>
              <Input
                id="project-collection-exchange-rate"
                type="number"
                min="0"
                step="0.0001"
                value={collectionExchangeRate}
                onChange={(event) => setCollectionExchangeRate(event.target.value)}
                placeholder={currency === 'ARS' ? 'Obligatorio para ARS' : 'Opcional'}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-billing-notes">Notas de facturación/cobro</Label>
              <Textarea
                id="project-billing-notes"
                rows={3}
                value={billingNotes}
                onChange={(event) => setBillingNotes(event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-notes">Notas</Label>
              <Textarea
                id="project-notes"
                rows={4}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Guardando...'
                : mode === 'proposal'
                  ? 'Enviar propuesta'
                  : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
