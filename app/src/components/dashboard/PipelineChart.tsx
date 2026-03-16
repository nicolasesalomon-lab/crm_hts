import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import { pipelineData } from '@/data/crmData';
import type { EstadoLead } from '@/types/crm';

const estadosOrden: EstadoLead[] = [
  'Nuevo',
  'Contactado',
  'Calificado',
  'Reunión agendada',
  'Propuesta enviada',
  'Negociación',
  'On hold',
];

const estadoColors: Record<string, string> = {
  'Nuevo': '#3b82f6',
  'Contactado': '#8b5cf6',
  'Calificado': '#6366f1',
  'Reunión agendada': '#eab308',
  'Propuesta enviada': '#f97316',
  'Negociación': '#ec4899',
  'On hold': '#6b7280',
};

export function PipelineChart() {
  // Agrupar por estado
  const data = estadosOrden.map(estado => {
    const items = pipelineData.filter(p => p.estado === estado);
    const valor = items.reduce((sum, p) => sum + p.valorPotencial, 0);
    const count = items.length;
    return {
      estado,
      valor,
      count,
      label: `$${(valor / 1000).toFixed(0)}k`,
    };
  }).filter(d => d.valor > 0);

  return (
    <Card className="col-span-2">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">Pipeline por Estado</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={250}>
          <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
            <XAxis 
              dataKey="estado" 
              tick={{ fontSize: 11 }}
              angle={-45}
              textAnchor="end"
              height={80}
            />
            <YAxis 
              tick={{ fontSize: 11 }}
              tickFormatter={(value) => `$${(value / 1000).toFixed(0)}k`}
            />
            <Tooltip 
              formatter={(value: number) => [`$${value.toLocaleString()}`, 'Valor']}
              labelFormatter={(label) => `${label}`}
            />
            <Bar dataKey="valor" radius={[4, 4, 0, 0]}>
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={estadoColors[entry.estado]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap gap-3 mt-4 justify-center">
          {data.map((d) => (
            <div key={d.estado} className="flex items-center gap-1.5">
              <div 
                className="w-3 h-3 rounded-sm" 
                style={{ backgroundColor: estadoColors[d.estado] }}
              />
              <span className="text-xs text-muted-foreground">
                {d.estado} ({d.count})
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
