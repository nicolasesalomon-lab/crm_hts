import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatLocationParts } from '@/lib/location';
import { BarChart3, Pencil, RefreshCw, TrendingUp } from 'lucide-react';

type Currency = 'USD' | 'ARS';
type ProjectionStatus = 'BORRADOR' | 'ACTIVA' | 'CERRADA';

interface ApiProjectionPlanSummary {
  id: string;
  year: number;
  baseYear: number;
  globalIncreasePct: string | number;
  status: ProjectionStatus;
  createdAt: string;
  _count?: { lines: number };
}

interface ApiProjectionLine {
  id: string;
  currency: Currency;
  baseAmountNet: string | number;
  baseAmountGross: string | number;
  globalIncreasePct: string | number;
  overrideIncreasePct: string | number | null;
  projectedAmountNet: string | number;
  projectedAmountGross: string | number;
  notes: string | null;
  company: { id: string; name: string; segment: string | null; province: string | null; city: string | null };
}

interface ApiProjectionPlan extends Omit<ApiProjectionPlanSummary, '_count'> {
  lines: ApiProjectionLine[];
}

function parseAmount(value: string | number | null) {
  if (value === null) {
    return 0;
  }

  return typeof value === 'number' ? value : Number.parseFloat(value);
}

function formatMoney(value: string | number, currency: Currency) {
  return `${currency} ${parseAmount(value).toLocaleString('es-AR', {
    maximumFractionDigits: 0,
  })}`;
}

function defaultProjectionYears() {
  const currentYear = new Date().getFullYear();
  return {
    year: currentYear + 1,
    baseYear: currentYear,
  };
}

interface ProjectionLineOverrideDialogProps {
  open: boolean;
  line: ApiProjectionLine | null;
  onOpenChange: (open: boolean) => void;
  onSave: (line: ApiProjectionLine, overrideIncreasePct: number | null, notes: string) => Promise<void>;
}

function ProjectionLineOverrideDialog({
  open,
  line,
  onOpenChange,
  onSave,
}: ProjectionLineOverrideDialogProps) {
  const [overrideIncreasePct, setOverrideIncreasePct] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !line) {
      return;
    }

    setOverrideIncreasePct(
      line.overrideIncreasePct === null ? '' : String(parseAmount(line.overrideIncreasePct))
    );
    setNotes(line.notes ?? '');
    setSubmitError(null);
  }, [line, open]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!line) {
      return;
    }

    const trimmedOverride = overrideIncreasePct.trim();
    const parsedOverride = trimmedOverride === '' ? null : Number(trimmedOverride);

    if (parsedOverride !== null && Number.isNaN(parsedOverride)) {
      setSubmitError('Ingresá un porcentaje válido o dejá el campo vacío para usar el global.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await onSave(line, parsedOverride, notes);
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo ajustar la línea');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open && Boolean(line)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Ajustar proyección por cliente</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="rounded-xl border bg-muted/30 p-3 text-sm">
            <p className="font-medium">{line?.company.name ?? 'Cliente'}</p>
            <p className="text-muted-foreground">
              Global: {line ? parseAmount(line.globalIncreasePct) : 0}% · Moneda:{' '}
              {line?.currency ?? '-'}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="projection-line-override">Incremento específico %</Label>
            <Input
              id="projection-line-override"
              type="number"
              step="0.01"
              value={overrideIncreasePct}
              onChange={(event) => setOverrideIncreasePct(event.target.value)}
              placeholder="Vacío = usa incremento global"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="projection-line-notes">Notas</Label>
            <Textarea
              id="projection-line-notes"
              rows={4}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Motivo del ajuste para este cliente."
            />
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando...' : 'Guardar ajuste'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SalesProjectionView() {
  const { token, canMutate } = useAuth();
  const defaults = defaultProjectionYears();
  const [plans, setPlans] = useState<ApiProjectionPlanSummary[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<ApiProjectionPlan | null>(null);
  const [lineToEdit, setLineToEdit] = useState<ApiProjectionLine | null>(null);
  const [year, setYear] = useState(defaults.year);
  const [baseYear, setBaseYear] = useState(defaults.baseYear);
  const [globalIncreasePct, setGlobalIncreasePct] = useState(15);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPlans = useCallback(async () => {
    if (!token) {
      setPlans([]);
      setSelectedPlan(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const payload = await apiRequest<{ plans: ApiProjectionPlanSummary[] }>(
        '/api/sales-projections',
        token
      );
      setPlans(payload.plans);

      if (payload.plans[0]) {
        const detail = await apiRequest<{ plan: ApiProjectionPlan }>(
          `/api/sales-projections/${payload.plans[0].id}`,
          token
        );
        setSelectedPlan(detail.plan);
      } else {
        setSelectedPlan(null);
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'No se pudo cargar la proyección'
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const generateProjection = async () => {
    if (!token || !canMutate) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      const payload = await apiRequest<{ plan: ApiProjectionPlan }>(
        '/api/sales-projections/generate',
        token,
        {
          method: 'POST',
          body: JSON.stringify({ year, baseYear, globalIncreasePct }),
        }
      );
      setSelectedPlan(payload.plan);
      await loadPlans();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo generar la proyección'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const saveLineOverride = async (
    line: ApiProjectionLine,
    overrideIncreasePct: number | null,
    notes: string
  ) => {
    if (!token || !selectedPlan || !canMutate) {
      return;
    }

    const payload = await apiRequest<{ line: ApiProjectionLine }>(
      `/api/sales-projections/${selectedPlan.id}/lines/${line.id}`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify({
          overrideIncreasePct,
          notes: notes.trim() || null,
        }),
      }
    );

    setSelectedPlan((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        lines: current.lines.map((currentLine) =>
          currentLine.id === payload.line.id ? payload.line : currentLine
        ),
      };
    });
    toast.success('Proyección ajustada');
  };

  const totals = useMemo(() => {
    const lines = selectedPlan?.lines ?? [];

    return lines.reduce(
      (acc, line) => {
        acc.base[line.currency] =
          (acc.base[line.currency] ?? 0) + parseAmount(line.baseAmountGross);
        acc.projected[line.currency] =
          (acc.projected[line.currency] ?? 0) + parseAmount(line.projectedAmountGross);
        return acc;
      },
      {
        base: {} as Record<Currency, number>,
        projected: {} as Record<Currency, number>,
      }
    );
  }, [selectedPlan]);

  return (
    <div className="space-y-4">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={loadPlans}
      />
      <ViewToolbar
        icon={<TrendingUp className="h-5 w-5" />}
        title="Proyección anual"
        description="Forecast por cliente desde proyectos cerrados/cobrados del año base."
        summary={
          selectedPlan
            ? `${selectedPlan.year} desde ${selectedPlan.baseYear} · ${selectedPlan.lines.length} clientes/monedas`
            : 'Sin proyección generada'
        }
        actions={
          <Button variant="outline" className="gap-2" onClick={() => void loadPlans()}>
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Generar plan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="projection-year">Año proyectado</Label>
                <Input
                  id="projection-year"
                  type="number"
                  value={year}
                  onChange={(event) => setYear(Number(event.target.value))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="projection-base-year">Año base</Label>
                <Input
                  id="projection-base-year"
                  type="number"
                  value={baseYear}
                  onChange={(event) => setBaseYear(Number(event.target.value))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="projection-increase">Incremento %</Label>
                <Input
                  id="projection-increase"
                  type="number"
                  value={globalIncreasePct}
                  onChange={(event) => setGlobalIncreasePct(Number(event.target.value))}
                />
              </div>
            </div>
            <Button
              className="w-full gap-2"
              disabled={!canMutate || isMutating}
              onClick={() => void generateProjection()}
            >
              <BarChart3 className="h-4 w-4" />
              Generar desde proyectos cerrados/cobrados
            </Button>
            <p className="text-xs text-muted-foreground">
              Esta acción recalcula el plan del año indicado usando facturación real del año base.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Totales</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {(['USD', 'ARS'] as Currency[]).map((currency) => (
              <div key={currency} className="rounded-2xl border bg-muted/30 p-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  {currency}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">Base bruto</p>
                <p className="text-xl font-semibold">
                  {formatMoney(totals.base[currency] ?? 0, currency)}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">Proyectado bruto</p>
                <p className="text-xl font-semibold">
                  {formatMoney(totals.projected[currency] ?? 0, currency)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Planes</CardTitle>
          {selectedPlan ? (
            <Badge variant="outline">
              {selectedPlan.status} · incremento {parseAmount(selectedPlan.globalIncreasePct)}%
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          {plans.length > 0 ? (
            <div className="mb-4 flex flex-wrap gap-2">
              {plans.map((plan) => (
                <Button
                  key={plan.id}
                  variant={selectedPlan?.id === plan.id ? 'default' : 'outline'}
                  size="sm"
                  onClick={async () => {
                    if (!token) return;
                    const detail = await apiRequest<{ plan: ApiProjectionPlan }>(
                      `/api/sales-projections/${plan.id}`,
                      token
                    );
                    setSelectedPlan(detail.plan);
                  }}
                >
                  {plan.year} · {plan._count?.lines ?? 0} líneas
                </Button>
              ))}
            </div>
          ) : null}

          {selectedPlan && selectedPlan.lines.length > 0 ? (
            <>
            <div className="grid gap-3 md:hidden">
              {selectedPlan.lines.map((line) => (
                <div key={line.id} className="rounded-2xl border p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{line.company.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {line.company.segment ?? 'Sin segmento'} ·{' '}
                        {formatLocationParts(line.company.province, line.company.city) || 'Sin ubicación'}
                      </p>
                    </div>
                    <Badge variant="secondary">{line.currency}</Badge>
                  </div>

                  <div className="mt-3 grid gap-2 text-sm">
                    <div className="rounded-xl bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Base bruto</p>
                      <p className="mt-1 font-medium">
                        {formatMoney(line.baseAmountGross, line.currency)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Incremento</p>
                      <p className="mt-1 font-medium">
                        {parseAmount(line.overrideIncreasePct ?? line.globalIncreasePct)}%
                        {line.overrideIncreasePct !== null ? (
                          <span className="ml-2 text-xs text-muted-foreground">ajustado</span>
                        ) : null}
                      </p>
                      {line.notes ? (
                        <p className="mt-1 text-xs text-muted-foreground">{line.notes}</p>
                      ) : null}
                    </div>
                    <div className="rounded-xl bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Proyectado bruto</p>
                      <p className="mt-1 font-medium">
                        {formatMoney(line.projectedAmountGross, line.currency)}
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full gap-2"
                    disabled={!canMutate}
                    onClick={() => setLineToEdit(line)}
                  >
                    <Pencil className="h-4 w-4" />
                    Ajustar
                  </Button>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Cliente</th>
                    <th className="py-2 pr-3 font-medium">Moneda</th>
                    <th className="py-2 pr-3 font-medium">Base bruto</th>
                    <th className="py-2 pr-3 font-medium">Incremento</th>
                    <th className="py-2 pr-3 font-medium">Proyectado bruto</th>
                    <th className="py-2 pr-3 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedPlan.lines.map((line) => (
                    <tr key={line.id} className="border-b last:border-0">
                      <td className="py-3 pr-3">
                        <p className="font-medium">{line.company.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {line.company.segment ?? 'Sin segmento'} · {formatLocationParts(line.company.province, line.company.city) || 'Sin ubicación'}
                        </p>
                      </td>
                      <td className="py-3 pr-3">{line.currency}</td>
                      <td className="py-3 pr-3">
                        {formatMoney(line.baseAmountGross, line.currency)}
                      </td>
                      <td className="py-3 pr-3">
                        {parseAmount(line.overrideIncreasePct ?? line.globalIncreasePct)}%
                        {line.overrideIncreasePct !== null ? (
                          <span className="ml-2 text-xs text-muted-foreground">ajustado</span>
                        ) : null}
                        {line.notes ? (
                          <p className="mt-1 text-xs text-muted-foreground">{line.notes}</p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-3 font-medium">
                        {formatMoney(line.projectedAmountGross, line.currency)}
                      </td>
                      <td className="py-3 pr-3">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-2"
                          disabled={!canMutate}
                          onClick={() => setLineToEdit(line)}
                        >
                          <Pencil className="h-4 w-4" />
                          Ajustar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay líneas de proyección. Puede que no existan proyectos cerrados/cobrados en el
              año base seleccionado.
            </p>
          )}
        </CardContent>
      </Card>

      <ProjectionLineOverrideDialog
        open={Boolean(lineToEdit)}
        line={lineToEdit}
        onOpenChange={(open) => {
          if (!open) {
            setLineToEdit(null);
          }
        }}
        onSave={saveLineOverride}
      />
    </div>
  );
}
