// Tipos del CRM HTS

export type EtapaComercial =
  | 'Sin contactar'
  | 'Contacto inicial'
  | 'Reunión agendada'
  | 'Reunión realizada'
  | 'Oportunidad detectada'
  | 'Propuesta enviada'
  | 'Negociación'
  | 'Ganado'
  | 'Perdido';

export type EstadoLead = EtapaComercial;
export type Prioridad = 'A' | 'B' | 'C';
export type PotencialCuenta = 'Alto' | 'Medio' | 'Bajo';
export type TipoCuenta = 'Cliente' | 'Excliente' | 'Prospecto';
export type EstadoRelacion = 'Activo' | 'Dormido' | 'En prospección' | 'Sin gestionar';

export type SegmentoIndustria =
  | 'Electrónica'
  | 'Logística'
  | 'Alimentos y bebidas'
  | 'Automotriz / Autopartes'
  | 'Metalmecánica'
  | 'Plástico'
  | 'Química'
  | 'Farmacéutica / Droguería'
  | 'Papel / Packaging'
  | 'Textil / Indumentaria'
  | 'Agroindustria'
  | 'Energía'
  | 'Construcción'
  | 'Ingeniería / Consultoría'
  | 'Telecomunicaciones'
  | 'Educación / Academia'
  | 'Retail / Ecommerce'
  | 'Tabaco'
  | 'Otros';

export type TamañoEmpresa = 'Micro' | 'Pequeña' | 'Mediana' | 'Grande' | 'Corporativa';

export type OrigenLead =
  | 'Web HTS'
  | 'LinkedIn'
  | 'Referido'
  | 'Base de datos'
  | 'Feria / Evento'
  | 'Frío'
  | 'Gastón'
  | 'Nicolás';

export type LineaSolucionHTS =
  | 'SMT'
  | 'Consumibles y repuestos'
  | 'Automatización'
  | 'Cobots'
  | 'AGV/AMR'
  | 'ESD'
  | 'Estructuras modulares'
  | 'Servicio técnico';

export type CanalContacto = 'Email' | 'Teléfono' | 'WhatsApp' | 'Reunión' | 'LinkedIn' | 'Referido';
export type TipoActividad = 'Llamada' | 'Email' | 'Reunión' | 'WhatsApp' | 'Demo' | 'Visita';

export const ETAPAS_COMERCIALES = [
  'Sin contactar',
  'Contacto inicial',
  'Reunión agendada',
  'Reunión realizada',
  'Oportunidad detectada',
  'Propuesta enviada',
  'Negociación',
  'Ganado',
  'Perdido',
] as const satisfies readonly EtapaComercial[];

export const ESTADOS_LEAD = ETAPAS_COMERCIALES;
export const PRIORIDADES = ['A', 'B', 'C'] as const satisfies readonly Prioridad[];
export const POTENCIALES = ['Alto', 'Medio', 'Bajo'] as const satisfies readonly PotencialCuenta[];
export const TIPOS_CUENTA = ['Cliente', 'Excliente', 'Prospecto'] as const satisfies readonly TipoCuenta[];
export const ESTADOS_RELACION = ['Activo', 'Dormido', 'En prospección', 'Sin gestionar'] as const satisfies readonly EstadoRelacion[];
export const CANALES_CONTACTO = ['Email', 'Teléfono', 'WhatsApp', 'Reunión', 'LinkedIn', 'Referido'] as const satisfies readonly CanalContacto[];
export const LINEAS_SOLUCION_HTS = ['SMT', 'Consumibles y repuestos', 'Automatización', 'Cobots', 'AGV/AMR', 'ESD', 'Estructuras modulares', 'Servicio técnico'] as const satisfies readonly LineaSolucionHTS[];
export const TIPOS_ACTIVIDAD = ['Llamada', 'Email', 'Reunión', 'WhatsApp', 'Demo', 'Visita'] as const satisfies readonly TipoActividad[];

export interface Contacto {
  id: string; fechaAlta: string; empresa: string; contacto: string; cargo: string; email: string; telefono: string;
  industria: SegmentoIndustria; subindustria: string; zona: string; tamaño: TamañoEmpresa; tipoCuenta: TipoCuenta; estadoRelacion: EstadoRelacion; origen: OrigenLead;
  solucionPrioritaria: LineaSolucionHTS; potencial: PotencialCuenta; prioridad: Prioridad; canal: CanalContacto; ultimoContacto: string | null; proximaAccion: string; fechaProximaAccion: string | null;
  responsable: string; etapaComercial: EtapaComercial; valorPotencial: number; probabilidad: number; montoPonderado: number; notas: string; score: number;
  ciudad: string; segmento: SegmentoIndustria; lineaSolucion: LineaSolucionHTS; estado: EtapaComercial; diasSinContacto: number; ultimaActividad: string | null; esClienteHistorico: boolean;
}

export interface Empresa {
  empresa: string; industria: SegmentoIndustria; zona: string; solucionPrioritaria: LineaSolucionHTS; responsable: string; primaryContactId: string; contactIds: string[]; contactCount: number; activityCount: number; totalPipeline: number; averageScore: number; nextAction: string | null; nextActionDate: string | null;
  segmento: SegmentoIndustria; ciudad: string; lineaSolucion: LineaSolucionHTS;
}

export interface Actividad { id: string; contactId: string | null; opportunityId: string | null; fecha: string; empresa: string; contacto: string; tipo: TipoActividad; resultado: string; proximaAccion: string; fechaProxima: string | null; responsable: string; notas: string; }
export interface Oportunidad { id: string; contactId: string; empresa: string; contacto: string; titulo: string; etapaComercial: EtapaComercial; prioridad: Prioridad; proximaAccion: string; fechaProximaAccion: string | null; ultimaActividad: string | null; responsable: string; valorPotencial: number; probabilidad: number; montoPonderado: number; score: number; notas: string; createdAt: string; estado: EtapaComercial; }
export interface PipelineItem { id: string; contactId: string; empresa: string; contacto: string; titulo: string; etapaComercial: EtapaComercial; proximaAccion: string; valorPotencial: number; probabilidad: number; montoPonderado: number; fechaProximaAccion: string | null; diasParaProximaAccion: number; prioridad: Prioridad; ultimaActividad: string | null; responsable: string; score: number; estado: EtapaComercial; }
export interface MetricasCRM { leadsTotales: number; leadsActivos: number; leadsConOportunidad: number; leadsSinOportunidad: number; oportunidadesPipeline: number; oportunidadesAbiertas: number; oportunidadesGanadas: number; oportunidadesPerdidas: number; tasaCierre: number; valorPipeline: number; montoPonderado: number; vencidas: number; topSegmento: string; scorePromedio: number; scoreMaximo: number; topOportunidad: string; }

export const ETAPAS_SUGERIDAS: { etapaComercial: EtapaComercial; prioridad?: Prioridad }[] = [
  { etapaComercial: 'Sin contactar', prioridad: 'A' }, { etapaComercial: 'Contacto inicial', prioridad: 'B' }, { etapaComercial: 'Reunión agendada', prioridad: 'A' }, { etapaComercial: 'Reunión realizada', prioridad: 'A' }, { etapaComercial: 'Oportunidad detectada', prioridad: 'A' }, { etapaComercial: 'Propuesta enviada', prioridad: 'A' }, { etapaComercial: 'Negociación', prioridad: 'A' }, { etapaComercial: 'Ganado' }, { etapaComercial: 'Perdido' },
];
export const ESTADOS_SUGERIDOS = ETAPAS_SUGERIDAS;

export const INDUSTRIAS_HTS: { industria: SegmentoIndustria; solucionSugerida: LineaSolucionHTS }[] = [
  { industria: 'Logística', solucionSugerida: 'AGV/AMR' },
  { industria: 'Alimentos y bebidas', solucionSugerida: 'Automatización' },
  { industria: 'Automotriz / Autopartes', solucionSugerida: 'Automatización' },
  { industria: 'Metalmecánica', solucionSugerida: 'Estructuras modulares' },
  { industria: 'Electrónica', solucionSugerida: 'SMT' },
  { industria: 'Plástico', solucionSugerida: 'Automatización' },
  { industria: 'Química', solucionSugerida: 'Automatización' },
  { industria: 'Farmacéutica / Droguería', solucionSugerida: 'Automatización' },
  { industria: 'Papel / Packaging', solucionSugerida: 'Cobots' },
  { industria: 'Textil / Indumentaria', solucionSugerida: 'Automatización' },
  { industria: 'Agroindustria', solucionSugerida: 'Automatización' },
  { industria: 'Energía', solucionSugerida: 'Automatización' },
  { industria: 'Construcción', solucionSugerida: 'Estructuras modulares' },
  { industria: 'Ingeniería / Consultoría', solucionSugerida: 'Automatización' },
  { industria: 'Telecomunicaciones', solucionSugerida: 'Servicio técnico' },
  { industria: 'Educación / Academia', solucionSugerida: 'Servicio técnico' },
  { industria: 'Retail / Ecommerce', solucionSugerida: 'AGV/AMR' },
  { industria: 'Tabaco', solucionSugerida: 'Automatización' },
  { industria: 'Otros', solucionSugerida: 'Servicio técnico' },
];
export const SEGMENTOS_INDUSTRIA = INDUSTRIAS_HTS.map((i) => ({ segmento: i.industria, lineaSolucion: i.solucionSugerida }));

const INDUSTRIA_ALIASES_HTS: Record<string, SegmentoIndustria> = {
  alimentos: 'Alimentos y bebidas',
  autopartes: 'Automotriz / Autopartes',
  automotriz: 'Automotriz / Autopartes',
  concesionaria: 'Automotriz / Autopartes',
  'linea blanca': 'Automotriz / Autopartes',
  metalurgica: 'Metalmecánica',
  metalurgia: 'Metalmecánica',
  'manufactura general': 'Metalmecánica',
  drogueria: 'Farmacéutica / Droguería',
  farmaceutica: 'Farmacéutica / Droguería',
  papelera: 'Papel / Packaging',
  packaging: 'Papel / Packaging',
  indumentaria: 'Textil / Indumentaria',
  textil: 'Textil / Indumentaria',
  agricola: 'Agroindustria',
  energias: 'Energía',
  constructora: 'Construcción',
  ingenieria: 'Ingeniería / Consultoría',
  consultoria: 'Ingeniería / Consultoría',
  telecomun: 'Telecomunicaciones',
  universidad: 'Educación / Academia',
  educacion: 'Educación / Academia',
  ecommerce: 'Retail / Ecommerce',
  'retail / warehouse': 'Retail / Ecommerce',
  tabaquera: 'Tabaco',
  integradores: 'Ingeniería / Consultoría',
  'distribuidor tecnico': 'Otros',
};

function normalizeIndustriaKey(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function resolveSegmentoIndustria(segment?: string | null): SegmentoIndustria {
  if (!segment) return 'Otros';
  const directMatch = INDUSTRIAS_HTS.find((item) => item.industria === segment)?.industria;
  return directMatch ?? INDUSTRIA_ALIASES_HTS[normalizeIndustriaKey(segment)] ?? 'Otros';
}

export function getIndustriaSolucionSugerida(industria: SegmentoIndustria): LineaSolucionHTS {
  return INDUSTRIAS_HTS.find((item) => item.industria === industria)?.solucionSugerida ?? 'Servicio técnico';
}

export const SOP_CRM = [
  { regla: '1. Una cuenta, varios contactos', detalle: 'La empresa es la cuenta; cada persona se registra por separado.' },
  { regla: '2. Clasificación primero', detalle: 'Rubro, tipo de cuenta y solución prioritaria antes de vender.' },
  { regla: '3. Toda interacción se registra', detalle: 'Llamadas, mails, reuniones y WhatsApp van a actividades.' },
  { regla: '4. Siempre próxima acción + fecha', detalle: 'Si no hay siguiente paso, la cuenta está quieta.' },
  { regla: '5. Prioridad y potencial no son lo mismo', detalle: 'Potencial = valor estructural; prioridad = urgencia comercial.' },
  { regla: '6. Etapa comercial refleja avance real', detalle: 'No adelantar etapas sin evidencia.' },
  { regla: '7. Cierre obligatorio', detalle: 'Toda oportunidad termina en Ganado o Perdido.' },
  { regla: '8. Higiene semanal', detalle: 'Depurar duplicados, dormidos y cuentas sin gestionar.' },
];
