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
  MapPin,
  Building2,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { contactosData, estadoColors, prioridadColors } from '@/data/crmData';
import type { EstadoLead, Prioridad } from '@/types/crm';

export function ContactsView() {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEstado, setFilterEstado] = useState<EstadoLead | 'Todos'>('Todos');
  const [filterPrioridad, setFilterPrioridad] = useState<Prioridad | 'Todos'>('Todos');

  const filteredContacts = contactosData.filter(contacto => {
    const matchesSearch = 
      contacto.empresa.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contacto.contacto.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contacto.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contacto.segmento.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesEstado = filterEstado === 'Todos' || contacto.estado === filterEstado;
    const matchesPrioridad = filterPrioridad === 'Todos' || contacto.prioridad === filterPrioridad;
    
    return matchesSearch && matchesEstado && matchesPrioridad;
  });

  const estados: EstadoLead[] = ['Nuevo', 'Contactado', 'Calificado', 'Reunión agendada', 'Propuesta enviada', 'Negociación', 'On hold', 'Ganado', 'Perdido'];
  const prioridades: Prioridad[] = ['Alta', 'Media', 'Baja'];

  const getDiasColor = (dias: number) => {
    if (dias > 7) return 'text-red-600';
    if (dias > 3) return 'text-yellow-600';
    return 'text-green-600';
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <CardTitle className="text-2xl font-bold flex items-center gap-2">
              <Building2 className="h-6 w-6" />
              Contactos
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar contacto..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 w-[250px]"
                />
              </div>
              
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <Filter className="h-4 w-4" />
                    Estado: {filterEstado}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setFilterEstado('Todos')}>
                    Todos
                  </DropdownMenuItem>
                  {estados.map(estado => (
                    <DropdownMenuItem key={estado} onClick={() => setFilterEstado(estado)}>
                      {estado}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <AlertCircle className="h-4 w-4" />
                    Prioridad: {filterPrioridad}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setFilterPrioridad('Todos')}>
                    Todos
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
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Segmento</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Prioridad</TableHead>
                  <TableHead>Valor Pot.</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Días S/C</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredContacts.map((contacto) => (
                  <TableRow key={contacto.id}>
                    <TableCell>
                      <div className="font-medium">{contacto.empresa}</div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" />
                        {contacto.ciudad}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{contacto.contacto}</div>
                      <div className="text-xs text-muted-foreground">{contacto.cargo}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <a href={`mailto:${contacto.email}`} className="text-primary hover:underline">
                          <Mail className="h-3.5 w-3.5" />
                        </a>
                        <a href={`tel:${contacto.telefono}`} className="text-primary hover:underline">
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{contacto.segmento}</div>
                      <div className="text-xs text-muted-foreground">{contacto.lineaSolucion}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={estadoColors[contacto.estado]}>
                        {contacto.estado}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={prioridadColors[contacto.prioridad]}>
                        {contacto.prioridad}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        ${contacto.valorPotencial.toLocaleString()}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {contacto.probabilidad}% prob.
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <TrendingUp className="h-4 w-4 text-primary" />
                        <span className="font-medium">{contacto.score}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className={getDiasColor(contacto.diasSinContacto)}>
                        {contacto.diasSinContacto}
                      </span>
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
                          <DropdownMenuItem>Agregar actividad</DropdownMenuItem>
                          <DropdownMenuItem className="text-red-600">Eliminar</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredContacts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                      No se encontraron contactos
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 text-sm text-muted-foreground">
            Mostrando {filteredContacts.length} de {contactosData.length} contactos
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
