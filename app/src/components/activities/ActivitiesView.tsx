import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { 
  Search, 
  Filter, 
  MoreHorizontal, 
  Phone, 
  Mail, 
  Calendar,
  MessageSquare,
  Video,
  User,
  Building2,
  Clock,
  ArrowRight,
  History
} from 'lucide-react';
import { actividadesData } from '@/data/crmData';
import type { TipoActividad } from '@/types/crm';

const tipoIcons: Record<TipoActividad, React.ReactNode> = {
  'Llamada': <Phone className="h-4 w-4" />,
  'Email': <Mail className="h-4 w-4" />,
  'Reunión': <User className="h-4 w-4" />,
  'WhatsApp': <MessageSquare className="h-4 w-4" />,
  'Demo': <Video className="h-4 w-4" />,
  'Visita': <Building2 className="h-4 w-4" />,
};

const tipoColors: Record<TipoActividad, string> = {
  'Llamada': 'bg-blue-100 text-blue-800 border-blue-200',
  'Email': 'bg-purple-100 text-purple-800 border-purple-200',
  'Reunión': 'bg-green-100 text-green-800 border-green-200',
  'WhatsApp': 'bg-green-100 text-green-700 border-green-200',
  'Demo': 'bg-orange-100 text-orange-800 border-orange-200',
  'Visita': 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

export function ActivitiesView() {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTipo, setFilterTipo] = useState<TipoActividad | 'Todos'>('Todos');

  const filteredActivities = actividadesData.filter(actividad => {
    const matchesSearch = 
      actividad.empresa.toLowerCase().includes(searchTerm.toLowerCase()) ||
      actividad.contacto.toLowerCase().includes(searchTerm.toLowerCase()) ||
      actividad.resultado.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesTipo = filterTipo === 'Todos' || actividad.tipo === filterTipo;
    
    return matchesSearch && matchesTipo;
  });

  const tipos: TipoActividad[] = ['Llamada', 'Email', 'Reunión', 'WhatsApp', 'Demo', 'Visita'];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <CardTitle className="text-2xl font-bold flex items-center gap-2">
              <History className="h-6 w-6" />
              Actividades
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar actividad..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 w-[250px]"
                />
              </div>
              
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <Filter className="h-4 w-4" />
                    Tipo: {filterTipo}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setFilterTipo('Todos')}>
                    Todos
                  </DropdownMenuItem>
                  {tipos.map(tipo => (
                    <DropdownMenuItem key={tipo} onClick={() => setFilterTipo(tipo)}>
                      {tipo}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button className="gap-2">
                <Calendar className="h-4 w-4" />
                Nueva Actividad
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Próxima Acción</TableHead>
                  <TableHead>Responsable</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredActivities.map((actividad) => (
                  <TableRow key={actividad.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <span>{new Date(actividad.fecha).toLocaleDateString('es-AR')}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`gap-1.5 ${tipoColors[actividad.tipo]}`}>
                        {tipoIcons[actividad.tipo]}
                        {actividad.tipo}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{actividad.empresa}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-muted-foreground" />
                        {actividad.contacto}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="max-w-[200px] truncate" title={actividad.resultado}>
                        {actividad.resultado}
                      </div>
                    </TableCell>
                    <TableCell>
                      {actividad.proximaAccion && (
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5 text-sm">
                            <ArrowRight className="h-3.5 w-3.5 text-primary" />
                            <span className="truncate max-w-[150px]">{actividad.proximaAccion}</span>
                          </div>
                          {actividad.fechaProxima && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {new Date(actividad.fechaProxima).toLocaleDateString('es-AR')}
                            </div>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium text-primary">
                          {actividad.responsable.charAt(0)}
                        </div>
                        {actividad.responsable}
                      </div>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem>Ver detalle</DropdownMenuItem>
                          <DropdownMenuItem>Editar</DropdownMenuItem>
                          <DropdownMenuItem className="text-red-600">Eliminar</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredActivities.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                      No se encontraron actividades
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 text-sm text-muted-foreground">
            Mostrando {filteredActivities.length} de {actividadesData.length} actividades
          </div>
        </CardContent>
      </Card>

      {/* Resumen de actividades */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Actividades esta semana
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {actividadesData.filter(a => {
                const fecha = new Date(a.fecha);
                const hoy = new Date();
                const diffTime = Math.abs(hoy.getTime() - fecha.getTime());
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                return diffDays <= 7;
              }).length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tipo más frecuente
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {Object.entries(
                actividadesData.reduce((acc, a) => {
                  acc[a.tipo] = (acc[a.tipo] || 0) + 1;
                  return acc;
                }, {} as Record<string, number>)
              ).sort((a, b) => b[1] - a[1])[0]?.[0] || '-'}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Próximas acciones pendientes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {actividadesData.filter(a => a.fechaProxima && new Date(a.fechaProxima) >= new Date()).length}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
