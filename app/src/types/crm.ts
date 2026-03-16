// Tipos del CRM HTS

export type EstadoLead = 
  | 'Nuevo' 
  | 'Contactado' 
  | 'Calificado' 
  | 'Reunión agendada' 
  | 'Propuesta enviada' 
  | 'Negociación' 
  | 'On hold' 
  | 'Ganado' 
  | 'Perdido';

export type Prioridad = 'Alta' | 'Media' | 'Baja';

export type SegmentoIndustria = 
  | 'Electrónica de consumo'
  | 'Automotriz / Autopartista'
  | 'Informática / Telecom'
  | 'Línea blanca / Electrodomésticos'
  | 'EMS / CMs'
  | 'Metalmecánica / Manufactura general'
  | 'Logística interna / Intralogística'
  | 'Integradores de automatización'
  | 'Distribuidores técnicos / canal'
  | 'Otros industriales';

export type LineaSolucionHTS = 
  | 'SMT'
  | 'Automatización'
  | 'AGV/AMR'
  | 'Cobots'
  | 'ESD'
  | 'Estructuras modulares'
  | 'Consumibles y repuestos';

export type CanalContacto = 'Email' | 'Teléfono' | 'WhatsApp' | 'Reunión' | 'LinkedIn' | 'Referido';

export type TipoActividad = 'Llamada' | 'Email' | 'Reunión' | 'WhatsApp' | 'Demo' | 'Visita';

export interface Contacto {
  id: string;
  fechaAlta: string;
  empresa: string;
  segmento: SegmentoIndustria;
  contacto: string;
  cargo: string;
  canal: CanalContacto;
  email: string;
  telefono: string;
  ciudad: string;
  estado: EstadoLead;
  prioridad: Prioridad;
  proximaAccion: string;
  fechaProximaAccion: string | null;
  diasSinContacto: number;
  ultimaActividad: string | null;
  responsable: string;
  valorPotencial: number;
  probabilidad: number;
  montoPonderado: number;
  notas: string;
  lineaSolucion: LineaSolucionHTS;
  score: number;
}

export interface Actividad {
  id: string;
  fecha: string;
  empresa: string;
  contacto: string;
  tipo: TipoActividad;
  resultado: string;
  proximaAccion: string;
  fechaProxima: string | null;
  responsable: string;
  notas: string;
}

export interface PipelineItem {
  id: string;
  empresa: string;
  contacto: string;
  estado: EstadoLead;
  valorPotencial: number;
  probabilidad: number;
  montoPonderado: number;
  fechaProximaAccion: string | null;
  diasParaProximaAccion: number;
  prioridad: Prioridad;
  ultimaActividad: string | null;
  responsable: string;
  score: number;
}

export interface MetricasCRM {
  leadsTotales: number;
  leadsActivos: number;
  oportunidadesPipeline: number;
  tasaCierre: number;
  valorPipeline: number;
  montoPonderado: number;
  vencidas: number;
  topSegmento: string;
  scorePromedio: number;
  scoreMaximo: number;
  topOportunidad: string;
}

// Configuración del CRM
export const ESTADOS_SUGERIDOS: { estado: EstadoLead; prioridad?: Prioridad }[] = [
  { estado: 'Nuevo', prioridad: 'Alta' },
  { estado: 'Contactado', prioridad: 'Media' },
  { estado: 'Calificado', prioridad: 'Baja' },
  { estado: 'Reunión agendada' },
  { estado: 'Propuesta enviada' },
  { estado: 'Negociación' },
  { estado: 'On hold' },
  { estado: 'Ganado' },
  { estado: 'Perdido' },
];

export const SEGMENTOS_INDUSTRIA: { segmento: SegmentoIndustria; lineaSolucion: LineaSolucionHTS }[] = [
  { segmento: 'Electrónica de consumo', lineaSolucion: 'SMT' },
  { segmento: 'Automotriz / Autopartista', lineaSolucion: 'Automatización' },
  { segmento: 'Informática / Telecom', lineaSolucion: 'AGV/AMR' },
  { segmento: 'Línea blanca / Electrodomésticos', lineaSolucion: 'Cobots' },
  { segmento: 'EMS / CMs', lineaSolucion: 'ESD' },
  { segmento: 'Metalmecánica / Manufactura general', lineaSolucion: 'Estructuras modulares' },
  { segmento: 'Logística interna / Intralogística', lineaSolucion: 'Consumibles y repuestos' },
  { segmento: 'Integradores de automatización', lineaSolucion: 'SMT' },
  { segmento: 'Distribuidores técnicos / canal', lineaSolucion: 'Automatización' },
  { segmento: 'Otros industriales', lineaSolucion: 'SMT' },
];

export const SOP_CRM = [
  { regla: '1. Registro único en CONTACTS', detalle: 'Una fila por empresa; no duplicar.' },
  { regla: '2. Toda interacción a ACTIVITY', detalle: 'Llamadas, mails, reuniones y WhatsApp.' },
  { regla: '3. Siempre próxima acción + fecha', detalle: 'Si no hay next step, está estancado.' },
  { regla: '4. Actualizar Estado en CONTACTS', detalle: 'Reflejar avance real luego de cada contacto.' },
  { regla: '5. Prioridad con criterio', detalle: 'Alta (<=7 días), Media, Baja.' },
  { regla: '6. Foco diario en PIPELINE', detalle: 'Atacar vencidos, Alta y mayor score.' },
  { regla: '7. Cierre obligatorio', detalle: 'Toda oportunidad termina en Ganado o Perdido.' },
  { regla: '8. Higiene semanal', detalle: 'Depurar duplicados y oportunidades dormidas.' },
];
