import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useCrm } from '@/lib/crm-store';
import { formatDateInputValue } from '@/lib/date-utils';

export function OperationalFocus() {
  const { contacts } = useCrm();
  const [todayIso] = useState(() => formatDateInputValue());
  const sinGestionar = contacts.filter((c) => c.estadoRelacion === 'Sin gestionar');
  const dormidos = contacts.filter((c) => c.estadoRelacion === 'Dormido');
  const potencialesCalientes = contacts.filter((c) => c.tipoCuenta === 'Prospecto' && ['Oportunidad detectada', 'Cotización enviada', 'Negociación en curso'].includes(c.etapaComercial));
  const clientesSinContacto = contacts.filter((c) => c.tipoCuenta === 'Cliente' && c.estadoRelacion === 'Activo' && c.diasSinContacto > 15);
  const accionesVencidas = contacts.filter((c) => c.fechaProximaAccion && c.fechaProximaAccion < todayIso);

  const groups = [
    { title: 'Sin gestionar', count: sinGestionar.length, items: sinGestionar, tone: 'border-slate-300 text-slate-700', link: '/contactos?estadoRelacion=Sin%20gestionar' },
    { title: 'Acciones vencidas', count: accionesVencidas.length, items: accionesVencidas, tone: 'border-red-300 text-red-700', link: '/contactos?accion=Vencidas' },
    { title: 'Dormidos', count: dormidos.length, items: dormidos, tone: 'border-zinc-300 text-zinc-700', link: '/contactos?estadoRelacion=Dormido' },
    { title: 'Potenciales calientes', count: potencialesCalientes.length, items: potencialesCalientes, tone: 'border-amber-300 text-amber-700', link: '/contactos?tipoCuenta=Prospecto' },
    { title: 'Clientes activos sin contacto', count: clientesSinContacto.length, items: clientesSinContacto, tone: 'border-indigo-300 text-indigo-700', link: '/contactos?tipoCuenta=Cliente&estadoRelacion=Activo' },
  ];

  return <Card className="border-border/80 shadow-none"><CardHeader className="pb-2"><CardTitle className="text-base font-semibold tracking-tight">Foco operativo</CardTitle></CardHeader><CardContent className="grid gap-2 lg:grid-cols-2">{groups.map((group) => <Link key={group.title} to={group.link} className="rounded-xl border px-3.5 py-2.5 transition-colors hover:border-primary/30 hover:bg-muted/30"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-sm font-medium">{group.title}</p><p className="text-xs text-muted-foreground">{group.items[0] ? `${group.items[0].empresa} · ${group.items[0].contacto}` : 'Sin casos'}</p></div><Badge variant="outline" className={group.tone}>{group.count}</Badge></div></Link>)}</CardContent></Card>;
}
