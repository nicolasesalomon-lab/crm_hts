import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { pipelineData, prioridadColors } from '@/data/crmData';
import { AlertCircle } from 'lucide-react';

export function NextActionsTable() {
  // Ordenar por fecha próxima acción (vencidos primero, luego por fecha)
  const sortedData = [...pipelineData]
    .filter(p => p.fechaProximaAccion)
    .sort((a, b) => {
      const dateA = new Date(a.fechaProximaAccion!).getTime();
      const dateB = new Date(b.fechaProximaAccion!).getTime();
      return dateA - dateB;
    })
    .slice(0, 5);

  const getDiasColor = (dias: number) => {
    if (dias < 0) return 'text-red-600 font-semibold';
    if (dias === 0) return 'text-orange-600 font-semibold';
    if (dias <= 2) return 'text-yellow-600';
    return 'text-muted-foreground';
  };

  const formatDias = (dias: number) => {
    if (dias < 0) return `${Math.abs(dias)} días vencidos`;
    if (dias === 0) return 'Hoy';
    return `${dias} días`;
  };

  return (
    <Card className="col-span-2">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-lg font-semibold">Próximas Acciones</CardTitle>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <AlertCircle className="h-4 w-4" />
          <span>Vencidos primero</span>
        </div>
      </CardHeader>
      <CardContent>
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
                <TableCell className="font-medium">{item.empresa}</TableCell>
                <TableCell className="max-w-[200px] truncate">
                  {item.fechaProximaAccion}
                </TableCell>
                <TableCell>
                  {item.fechaProximaAccion 
                    ? new Date(item.fechaProximaAccion).toLocaleDateString('es-AR')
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
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                  No hay próximas acciones programadas
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
