import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { useCrm } from '@/lib/crm-store';
import { useIsMobile } from '@/hooks/use-mobile';

const COLORS = ['#00619D', '#489ED3', '#003657', '#A9C9DD', '#61CE70', '#2B7FAE', '#7FB7D4', '#1F789F', '#CED9E0', '#4DA3B1'];

export function SegmentChart() {
  const { contacts } = useCrm();
  const isMobile = useIsMobile();

  const segmentosCount: Record<string, number> = {};
  contacts.forEach(c => {
    segmentosCount[c.segmento] = (segmentosCount[c.segmento] || 0) + 1;
  });

  const data = Object.entries(segmentosCount)
    .map(([name, value]) => ({
      name,
      value,
    }))
    .sort((left, right) => right.value - left.value);

  const totalContactos = data.reduce((sum, item) => sum + item.value, 0);
  const topSegmento = data[0];

  return (
    <Card>
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-semibold">Distribución por Segmento</CardTitle>
        <p className="text-sm text-muted-foreground">
          {totalContactos} contactos · Top: {topSegmento ? `${topSegmento.name} (${topSegmento.value})` : 'Sin datos'}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <ResponsiveContainer width="100%" height={isMobile ? 210 : 235}>
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={isMobile ? 36 : 50}
              outerRadius={isMobile ? 68 : 80}
              paddingAngle={2}
              dataKey="value"
            >
              {data.map((_entry, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {data.map((entry, index) => (
            <div key={entry.name} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
              <div 
                className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" 
                style={{ backgroundColor: COLORS[index % COLORS.length] }}
              />
                <span className="truncate text-xs text-muted-foreground" title={entry.name}>
                  {entry.name}
                </span>
              </div>
              <span className="shrink-0 text-xs font-medium">
                {entry.value}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
