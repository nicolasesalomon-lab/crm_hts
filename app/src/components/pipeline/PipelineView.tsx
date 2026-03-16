import { useState } from 'react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { 
  MoreHorizontal, 
  Calendar,
  TrendingUp,
  DollarSign,
  Target,
  Filter
} from 'lucide-react';
import { pipelineData, prioridadColors } from '@/data/crmData';
import type { PipelineItem, EstadoLead, Prioridad } from '@/types/crm';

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
  'Nuevo': 'bg-blue-500',
  'Contactado': 'bg-purple-500',
  'Calificado': 'bg-indigo-500',
  'Reunión agendada': 'bg-yellow-500',
  'Propuesta enviada': 'bg-orange-500',
  'Negociación': 'bg-pink-500',
  'On hold': 'bg-gray-500',
};

interface PipelineCardProps {
  item: PipelineItem;
}

function PipelineCard({ item }: PipelineCardProps) {
  const getDiasColor = (dias: number) => {
    if (dias < 0) return 'text-red-600 bg-red-50';
    if (dias === 0) return 'text-orange-600 bg-orange-50';
    if (dias <= 2) return 'text-yellow-600 bg-yellow-50';
    return 'text-green-600 bg-green-50';
  };

  const formatDias = (dias: number) => {
    if (dias < 0) return `Vencido ${Math.abs(dias)}d`;
    if (dias === 0) return 'Hoy';
    return `${dias} días`;
  };

  return (
    <div className="bg-white rounded-lg border p-3 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-2">
        <h4 className="font-medium text-sm line-clamp-2">{item.empresa}</h4>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-6 w-6 -mr-1 -mt-1">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem>Ver detalle</DropdownMenuItem>
            <DropdownMenuItem>Editar</DropdownMenuItem>
            <DropdownMenuItem>Mover estado</DropdownMenuItem>
            <DropdownMenuItem>Agregar actividad</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      
      <div className="text-xs text-muted-foreground mb-2">
        {item.contacto}
      </div>
      
      <div className="flex items-center gap-2 mb-2">
        <Badge variant="outline" className={`text-xs ${prioridadColors[item.prioridad]}`}>
          {item.prioridad}
        </Badge>
        <div className="flex items-center gap-1 text-xs">
          <TrendingUp className="h-3 w-3 text-primary" />
          <span>{item.score}</span>
        </div>
      </div>
      
      <div className="space-y-1.5 mb-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground flex items-center gap-1">
            <DollarSign className="h-3 w-3" />
            Valor:
          </span>
          <span className="font-medium">${(item.valorPotencial / 1000).toFixed(0)}k</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground flex items-center gap-1">
            <Target className="h-3 w-3" />
            Prob:
          </span>
          <span className="font-medium">{item.probabilidad}%</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground flex items-center gap-1">
            <DollarSign className="h-3 w-3" />
            Pond:
          </span>
          <span className="font-medium text-green-600">${(item.montoPonderado / 1000).toFixed(0)}k</span>
        </div>
      </div>
      
      {item.fechaProximaAccion && (
        <div className={`flex items-center justify-between text-xs rounded px-2 py-1 ${getDiasColor(item.diasParaProximaAccion)}`}>
          <span className="flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            Próx:
          </span>
          <span className="font-medium">{formatDias(item.diasParaProximaAccion)}</span>
        </div>
      )}
    </div>
  );
}

interface ColumnProps {
  estado: EstadoLead;
  items: PipelineItem[];
}

function PipelineColumn({ estado, items }: ColumnProps) {
  const totalValor = items.reduce((sum, item) => sum + item.valorPotencial, 0);
  const totalPonderado = items.reduce((sum, item) => sum + item.montoPonderado, 0);
  
  return (
    <div className="flex-shrink-0 w-[280px]">
      <div className="bg-gray-50 rounded-lg border">
        <div className={`p-3 rounded-t-lg ${estadoColors[estado]} text-white`}>
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">{estado}</h3>
            <Badge variant="secondary" className="bg-white/20 text-white border-0">
              {items.length}
            </Badge>
          </div>
          <div className="mt-2 text-xs opacity-90">
            <div className="flex justify-between">
              <span>Valor: ${(totalValor / 1000).toFixed(0)}k</span>
              <span>Pond: ${(totalPonderado / 1000).toFixed(0)}k</span>
            </div>
          </div>
        </div>
        <ScrollArea className="h-[calc(100vh-380px)]">
          <div className="p-3 space-y-3">
            {items.map(item => (
              <PipelineCard key={item.id} item={item} />
            ))}
            {items.length === 0 && (
              <div className="text-center text-muted-foreground text-sm py-8">
                Sin oportunidades
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

export function PipelineView() {
  const [filterPrioridad, setFilterPrioridad] = useState<Prioridad | 'Todos'>('Todos');
  
  const prioridades: Prioridad[] = ['Alta', 'Media', 'Baja'];
  
  const filteredPipeline = filterPrioridad === 'Todos' 
    ? pipelineData 
    : pipelineData.filter(p => p.prioridad === filterPrioridad);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <CardTitle className="text-2xl font-bold flex items-center gap-2">
              <Target className="h-6 w-6" />
              Pipeline de Ventas
            </CardTitle>
            <div className="flex gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <Filter className="h-4 w-4" />
                    Prioridad: {filterPrioridad}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setFilterPrioridad('Todos')}>
                    Todas
                  </DropdownMenuItem>
                  {prioridades.map(prioridad => (
                    <DropdownMenuItem key={prioridad} onClick={() => setFilterPrioridad(prioridad)}>
                      {prioridad}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </CardHeader>
      </Card>

      <ScrollArea className="w-full whitespace-nowrap">
        <div className="flex gap-4 pb-4">
          {estadosOrden.map(estado => {
            const items = filteredPipeline.filter(p => p.estado === estado);
            return (
              <PipelineColumn 
                key={estado} 
                estado={estado} 
                items={items} 
              />
            );
          })}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
}
