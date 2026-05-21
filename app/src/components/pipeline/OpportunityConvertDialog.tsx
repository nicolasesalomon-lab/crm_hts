import { useEffect, useId, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Upload } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getApiUrl } from '@/lib/api-base';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/crm-api';
import { formatDateInputValue } from '@/lib/date-utils';
import { useBranches } from '@/hooks/useBranches';
import type { Oportunidad } from '@/types/crm';

type Currency = 'USD' | 'ARS';

interface OpportunityCommitment {
  id: string;
  type: string;
  status: string;
}

interface OpportunityConvertDetail {
  project?: { id: string; title: string; status: string } | null;
  commitments: OpportunityCommitment[];
}

interface OpportunityConvertDialogProps {
  open: boolean;
  opportunity: Oportunidad | null;
  detail: OpportunityConvertDetail | null;
  onOpenChange: (open: boolean) => void;
  onConverted?: (projectId: string) => void | Promise<void>;
  onSubmitted?: () => void | Promise<void>;
}

interface ConvertProjectResponse {
  project: {
    id: string;
  };
}

interface ConversionRequestResponse {
  proposal: {
    id: string;
  };
}

function todayInputValue() {
  return formatDateInputValue();
}

function hasConfirmedCommitment(
  commitments: OpportunityCommitment[] | undefined,
  type: string
) {
  return Boolean(
    commitments?.some((commitment) => commitment.type === type && commitment.status === 'CONFIRMADO')
  );
}

function parsePercent(value: string) {
  return value.trim() ? Number(value) : 0;
}

function appendProjectField(formData: FormData, fieldName: string, value: string | number | null | undefined) {
  if (value !== null && value !== undefined && String(value).trim() !== '') {
    formData.append(fieldName, String(value));
  }
}

async function readJsonError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { message?: string } | null;
  return payload?.message ?? 'No se pudo procesar la orden de compra';
}

async function uploadPurchaseOrder(projectId: string, token: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(getApiUrl(`/api/projects/${projectId}/purchase-order`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await readJsonError(response));
  }
}

export function OpportunityConvertDialog({
  open,
  opportunity,
  detail,
  onOpenChange,
  onConverted,
  onSubmitted,
}: OpportunityConvertDialogProps) {
  const { token, isAdmin } = useAuth();
  const { branches, defaultBranchId } = useBranches();
  const fileInputId = useId();
  const [title, setTitle] = useState('');
  const [amountNet, setAmountNet] = useState('');
  const [taxPercent, setTaxPercent] = useState('0');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [purchaseOrderNumber, setPurchaseOrderNumber] = useState('');
  const [purchaseOrderDate, setPurchaseOrderDate] = useState(todayInputValue);
  const [purchaseOrderPaymentTerm, setPurchaseOrderPaymentTerm] = useState('30 días fecha factura');
  const [purchaseOrderFile, setPurchaseOrderFile] = useState<File | null>(null);
  const [branchId, setBranchId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !opportunity) {
      return;
    }

    setTitle(opportunity.titulo);
    setAmountNet(String(opportunity.valorPotencial));
    setTaxPercent('0');
    setDiscountPercent('0');
    setPurchaseOrderNumber('');
    setPurchaseOrderDate(todayInputValue());
    setPurchaseOrderPaymentTerm('30 días fecha factura');
    setPurchaseOrderFile(null);
    setBranchId(opportunity.branchId ?? defaultBranchId);
    setNotes(opportunity.notas);
    setSubmitError(null);
  }, [defaultBranchId, open, opportunity]);

  const currency: Currency = opportunity?.currency === 'ARS' ? 'ARS' : 'USD';
  const parsedDiscountPercent = parsePercent(discountPercent);
  const conversionApprovalReady = hasConfirmedCommitment(
    detail?.commitments,
    'APROBACION_GERENCIA_CONVERSION'
  );
  const discountApprovalReady =
    parsedDiscountPercent <= 0 || hasConfirmedCommitment(detail?.commitments, 'DESCUENTO_APROBADO');

  const blockingReasons = useMemo(() => {
    const reasons: string[] = [];

    if (!detail) {
      reasons.push('Todavía no cargó el detalle de la oportunidad.');
    }

    if (detail?.project) {
      reasons.push('La oportunidad ya tiene un proyecto asociado.');
    }

    if (!purchaseOrderNumber.trim()) {
      reasons.push('Falta número de OC.');
    }

    if (!purchaseOrderDate) {
      reasons.push('Falta fecha de OC.');
    }

    if (!purchaseOrderPaymentTerm.trim()) {
      reasons.push('Falta plazo de pago de la OC.');
    }

    if (!purchaseOrderFile) {
      reasons.push('Falta adjuntar el archivo de OC.');
    }

    if (!branchId) {
      reasons.push('Falta seleccionar la sucursal responsable.');
    }

    return reasons;
  }, [
    branchId,
    detail,
    purchaseOrderDate,
    purchaseOrderFile,
    purchaseOrderNumber,
    purchaseOrderPaymentTerm,
  ]);

  const selectPurchaseOrderFile = (event: ChangeEvent<HTMLInputElement>) => {
    setPurchaseOrderFile(event.currentTarget.files?.[0] ?? null);
  };

  const submitConversion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token || !opportunity || !purchaseOrderFile) {
      return;
    }

    const parsedAmountNet = Number(amountNet);
    const parsedTaxPercent = parsePercent(taxPercent);

    if (!title.trim()) {
      setSubmitError('Ingresá un título para el proyecto.');
      return;
    }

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

    if (blockingReasons.length > 0) {
      setSubmitError(blockingReasons[0]);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (isAdmin) {
        const payload = await apiRequest<ConvertProjectResponse>(
          `/api/opportunities/${opportunity.id}/convert-to-project`,
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              title: title.trim(),
              amountNet: parsedAmountNet,
              currency,
              taxPercent: parsedTaxPercent,
              discountPercent: parsedDiscountPercent,
              purchaseOrderNumber: purchaseOrderNumber.trim(),
              purchaseOrderDate,
              purchaseOrderPaymentTerm: purchaseOrderPaymentTerm.trim(),
              branchId,
              notes: notes.trim() || null,
            }),
          }
        );

        try {
          await uploadPurchaseOrder(payload.project.id, token, purchaseOrderFile);
          toast.success('Oportunidad convertida y OC adjuntada');
        } catch (uploadError) {
          toast.error(
            uploadError instanceof Error
              ? `Proyecto creado, pero falló la OC: ${uploadError.message}`
              : 'Proyecto creado, pero no se pudo adjuntar la OC'
          );
        }

        await onConverted?.(payload.project.id);
      } else {
        const formData = new FormData();
        appendProjectField(formData, 'title', title.trim());
        appendProjectField(formData, 'amountNet', parsedAmountNet);
        appendProjectField(formData, 'currency', currency);
        appendProjectField(formData, 'taxPercent', parsedTaxPercent);
        appendProjectField(formData, 'discountPercent', parsedDiscountPercent);
        appendProjectField(formData, 'purchaseOrderNumber', purchaseOrderNumber.trim());
        appendProjectField(formData, 'purchaseOrderDate', purchaseOrderDate);
        appendProjectField(formData, 'purchaseOrderPaymentTerm', purchaseOrderPaymentTerm.trim());
        appendProjectField(formData, 'branchId', branchId);
        appendProjectField(formData, 'notes', notes.trim() || null);
        formData.append('purchaseOrderFile', purchaseOrderFile);

        await apiRequest<ConversionRequestResponse>(
          `/api/opportunities/${opportunity.id}/project-conversion-requests`,
          token,
          {
            method: 'POST',
            body: formData,
          }
        );
        toast.success('Solicitud enviada a Gerencia y Administración');
        await onSubmitted?.();
      }

      onOpenChange(false);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : isAdmin
            ? 'No se pudo convertir a proyecto'
            : 'No se pudo enviar la solicitud'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open && Boolean(opportunity)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isAdmin ? 'Cargar OC y crear proyecto' : 'Cargar OC para aprobación'}
          </DialogTitle>
          <DialogDescription>
            {isAdmin
              ? 'Registra la OC y crea el proyecto operativo sin validación adicional.'
              : 'Guardá los datos del proyecto y la OC. Gerencia de sucursal y Administración recibirán una alerta para aprobar o rechazar la conversión.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submitConversion} className="flex flex-col gap-5">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border bg-muted/20 p-3">
              <div className="flex items-center gap-2">
                {isAdmin || conversionApprovalReady ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
                <p className="text-sm font-medium">Validación de conversión</p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {isAdmin
                  ? 'Como administrador, esta acción crea el proyecto directamente.'
                  : 'Al guardar se envía a Gerencia y Administración. La oportunidad no se mueve hasta la aprobación.'}
              </p>
            </div>

            <div className="rounded-xl border bg-muted/20 p-3">
              <div className="flex items-center gap-2">
                {discountApprovalReady ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
                <p className="text-sm font-medium">Aprobación de descuento</p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {parsedDiscountPercent > 0
                  ? 'El descuento queda incluido en la solicitud para que Gerencia o Administración lo valide.'
                  : 'No aplica si el descuento es 0%.'}
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2 md:col-span-2">
              <Label htmlFor="convert-title">Título del proyecto</Label>
              <Input id="convert-title" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-currency">Moneda</Label>
              <Input id="convert-currency" value={currency} disabled />
              <p className="text-xs text-muted-foreground">
                El proyecto hereda la moneda de la oportunidad.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-branch">Sucursal responsable</Label>
              <select
                id="convert-branch"
                value={branchId}
                onChange={(event) => setBranchId(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="">Seleccionar sucursal</option>
                {branches
                  .filter((branch) => branch.isActive || branch.id === opportunity?.branchId)
                  .map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Define quién aprobará el cierre y recibirá alertas de cobro.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-amount">Monto neto</Label>
              <Input
                id="convert-amount"
                type="number"
                min="0"
                step="0.01"
                value={amountNet}
                onChange={(event) => setAmountNet(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-tax">Impuesto %</Label>
              <Input
                id="convert-tax"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={taxPercent}
                onChange={(event) => setTaxPercent(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-discount">Descuento %</Label>
              <Input
                id="convert-discount"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={discountPercent}
                onChange={(event) => setDiscountPercent(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-po-number">Número de OC</Label>
              <Input
                id="convert-po-number"
                value={purchaseOrderNumber}
                onChange={(event) => setPurchaseOrderNumber(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-po-date">Fecha OC</Label>
              <Input
                id="convert-po-date"
                type="date"
                value={purchaseOrderDate}
                onChange={(event) => setPurchaseOrderDate(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="convert-po-term">Plazo de pago OC</Label>
              <Input
                id="convert-po-term"
                value={purchaseOrderPaymentTerm}
                onChange={(event) => setPurchaseOrderPaymentTerm(event.target.value)}
                placeholder="Ej: 30 días fecha factura"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label>Documento OC</Label>
              <input id={fileInputId} type="file" className="hidden" onChange={selectPurchaseOrderFile} />
              <Button type="button" variant="outline" className="justify-start gap-2" asChild>
                <label htmlFor={fileInputId}>
                  <Upload className="h-4 w-4" />
                  {purchaseOrderFile ? purchaseOrderFile.name : 'Adjuntar orden de compra'}
                </label>
              </Button>
            </div>

            <div className="flex flex-col gap-2 md:col-span-2">
              <Label htmlFor="convert-notes">Notas del proyecto</Label>
              <Textarea
                id="convert-notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
          </div>

          {blockingReasons.length > 0 ? (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Faltan condiciones para convertir</AlertTitle>
              <AlertDescription>
                <div className="mt-2 flex flex-col gap-1">
                  {blockingReasons.map((reason) => (
                    <span key={reason}>- {reason}</span>
                  ))}
                </div>
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{isAdmin ? 'Aprobación no requerida' : 'Datos listos para enviar'}</Badge>
              <Badge variant="secondary">OC completa</Badge>
              <Badge variant="secondary">Documento adjunto</Badge>
            </div>
          )}

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || blockingReasons.length > 0}>
              {isSubmitting
                ? isAdmin
                  ? 'Cargando OC...'
                  : 'Enviando...'
                : isAdmin
                  ? 'Cargar OC y crear proyecto'
                  : 'Guardar y pedir aprobación'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
