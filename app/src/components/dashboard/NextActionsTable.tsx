import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { prioridadColors } from '@/data/crmData';
import { useCrm } from '@/lib/crm-store';
import { dateOnlyTimestamp, formatDateOnly } from '@/lib/date-utils';
import { AlertCircle } from 'lucide-react';

export function NextActionsTable() {
  const { pipeline } = useCrm();

  const sortedData = [...pipeline]
    .filter(p => p.fechaProximaAccion)
    .sort((a, b) => {
      const dateA = dateOnlyTimestamp(a.fechaProximaAccion);
      const dateB = dateOnlyTimestamp(b.fechaProximaAccion);
      return dateA - dateB;
    })
    .slice(0, 5);

  const getDiasColor = (dias: number) => {
    if (dias < 0) return 'text-red-600 font-semibold';
    if (dias === 0) return 'text-primary font-semibold';
    if (dias <= 2) return 'text-yellow-600';
    return 'text-muted-foreground';
  };

  const formatDias = (dias: number) => {
    if (dias < 0) return `${Math.abs(dias)} días vencidos`;
    if (dias === 0) return 'Hoy';
    return `${dias} días`;
  };

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col items-start justify-between gap-2 pb-2 sm:flex-row sm:items-center">
        <CardTitle className="text-base font-semibold">Próximas Acciones</CardTitle>
        <AlertCircle className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="min-w-0">
        <div className="space-y-3 md:hidden">
          {sortedData.map((item) => (
            <div key={item.id} className="rounded-2xl border p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/oportunidades/${item.id}`} className="font-medium text-primary hover:underline">
                    {item.empresa}
                  </Link>
                  <p className="mt-1 text-sm">{item.proximaAccion}</p>
                </div>
                <Badge variant="outline" className={prioridadColors[item.prioridad]}>
                  {item.prioridad}
                </Badge>
              </div>

              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Fecha</p>
                  <p className="mt-1">
                    {item.fechaProximaAccion
                      ? formatDateOnly(item.fechaProximaAccion)
                      : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Estado</p>
                  <p className={`mt-1 ${getDiasColor(item.diasParaProximaAccion)}`}>
                    {formatDias(item.diasParaProximaAccion)}
                  </p>
                </div>
              </div>
            </div>
          ))}

          {sortedData.length === 0 ? (
            <div className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              No hay próximas acciones programadas
            </div>
          ) : null}
        </div>

        <div className="hidden min-w-0 md:block">
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Próxima Acción</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Días</TableHead>
                  <TableHead>Prioridad</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedData.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      <Link to={`/oportunidades/${item.id}`} className="text-primary hover:underline">
                        {item.empresa}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate">
                      <Link to={`/oportunidades/${item.id}`} className="hover:text-primary">
                        {item.proximaAccion}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {item.fechaProximaAccion 
                        ? formatDateOnly(item.fechaProximaAccion)
                        : '-'
                      }
                    </TableCell>
                    <TableCell>
                      <span className={getDiasColor(item.diasParaProximaAccion)}>
                        {formatDias(item.diasParaProximaAccion)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={prioridadColors[item.prioridad]}>
                        {item.prioridad}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {sortedData.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-5 text-center text-muted-foreground">
                      No hay próximas acciones programadas
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
