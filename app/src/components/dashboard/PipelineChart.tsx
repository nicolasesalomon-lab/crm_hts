import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import { useCrm } from '@/lib/crm-store';
import { useIsMobile } from '@/hooks/use-mobile';
import { ETAPAS_PIPELINE } from '@/types/crm';
import type { EstadoLead } from '@/types/crm';

const estadosOrden: EstadoLead[] = [...ETAPAS_PIPELINE];

const estadoColors: Record<string, string> = {
  'Sin contacto': '#A9C9DD',
  'Contacto establecido': '#489ED3',
  'Oportunidad detectada': '#003657',
  'Cotización enviada': '#61CE70',
  'Negociación en curso': '#1F789F',
};

const estadoLabelsCortos: Partial<Record<EstadoLead, string>> = {
  'Sin contacto': 'Sin cont.',
  'Contacto establecido': 'Contacto',
  'Oportunidad detectada': 'Oport.',
  'Cotización enviada': 'Cotiz.',
  'Negociación en curso': 'Negoc.',
};

export function PipelineChart() {
  const { pipeline } = useCrm();
  const isMobile = useIsMobile();
  const data = estadosOrden.map((estado) => {
    const items = pipeline.filter((p) => p.estado === estado);
    const valor = items.reduce((sum, p) => sum + p.valorPotencial, 0);
    const count = items.length;
    return { estado, valor, count, label: `$${(valor / 1000).toFixed(0)}k` };
  }).filter((d) => d.valor > 0);
  const totalValor = data.reduce((sum, item) => sum + item.valor, 0);
  const totalOportunidades = data.reduce((sum, item) => sum + item.count, 0);

  return <Card className="lg:col-span-2"><CardHeader className="flex flex-col items-start gap-2 pb-2 sm:flex-row sm:items-center sm:justify-between"><div className="space-y-1"><CardTitle className="text-base font-semibold">Pipeline por etapa</CardTitle><p className="text-sm text-muted-foreground">{totalOportunidades} oportunidades · ${totalValor.toLocaleString()}</p></div><Link to="/pipeline" className="text-sm font-medium text-primary hover:underline">Ver pipeline</Link></CardHeader><CardContent className="space-y-3"><ResponsiveContainer width="100%" height={isMobile ? 210 : 235}><BarChart data={data} margin={{ top: 6, right: isMobile ? 0 : 10, left: 0, bottom: isMobile ? 8 : 20 }}><XAxis dataKey="estado" tick={{ fontSize: 11 }} tickFormatter={(value: EstadoLead) => isMobile ? estadoLabelsCortos[value] ?? value : value} angle={isMobile ? 0 : -45} textAnchor={isMobile ? 'middle' : 'end'} height={isMobile ? 38 : 76} interval={0} /><YAxis hide={isMobile} tick={{ fontSize: 11 }} tickFormatter={(value) => `$${(value / 1000).toFixed(0)}k`} /><Tooltip formatter={(value: number) => [`$${value.toLocaleString()}`, 'Valor']} labelFormatter={(label) => `${label}`} /><Bar dataKey="valor" radius={[4, 4, 0, 0]} maxBarSize={isMobile ? 28 : 42}>{data.map((entry, index) => <Cell key={`cell-${index}`} fill={estadoColors[entry.estado]} />)}</Bar></BarChart></ResponsiveContainer><div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">{data.map((d) => <Link key={d.estado} to={`/pipeline?estado=${encodeURIComponent(d.estado)}`} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2 transition-colors hover:border-primary/40 hover:bg-muted/40"><div className="flex min-w-0 items-center gap-2"><div className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: estadoColors[d.estado] }} /><div className="min-w-0"><p className="truncate text-xs font-medium">{d.estado}</p><p className="text-[11px] text-muted-foreground">{d.count} oportunidades</p></div></div><span className="shrink-0 text-xs font-medium text-muted-foreground">{d.label}</span></Link>)}</div></CardContent></Card>;
}
