// Tipos del CRM HTS

export type EtapaComercial =
  | 'Sin contacto'
  | 'Contacto establecido'
  | 'Oportunidad detectada'
  | 'Cotización enviada'
  | 'Negociación en curso';

export type EstadoLead = EtapaComercial;
export type Prioridad = 'A' | 'B' | 'C';
export type Moneda = 'USD' | 'ARS';
export type PotencialCuenta = 'Alto' | 'Medio' | 'Bajo';
export type TipoCuenta = 'Cliente' | 'Excliente' | 'Prospecto';
export type EstadoRelacion = 'Activo' | 'Dormido' | 'En desarrollo' | 'Sin gestionar';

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
  | 'Feria / Evento';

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
export type TipoActividad =
  | 'Contacto comercial'
  | 'Seguimiento'
  | 'Reunión'
  | 'Validación técnica'
  | 'Coordinación logística'
  | 'Envío de documentación'
  | 'Otro';

export const ETAPAS_COMERCIALES = [
  'Sin contacto',
  'Contacto establecido',
  'Oportunidad detectada',
  'Cotización enviada',
  'Negociación en curso',
] as const satisfies readonly EtapaComercial[];
export const ETAPAS_PIPELINE = [
  'Sin contacto',
  'Contacto establecido',
  'Oportunidad detectada',
  'Cotización enviada',
  'Negociación en curso',
] as const satisfies readonly EtapaComercial[];
export const ETAPAS_CIERRE = [] as const satisfies readonly EtapaComercial[];

export const ESTADOS_LEAD = ETAPAS_COMERCIALES;
export const PRIORIDADES = ['A', 'B', 'C'] as const satisfies readonly Prioridad[];
export const POTENCIALES = ['Alto', 'Medio', 'Bajo'] as const satisfies readonly PotencialCuenta[];
export const TIPOS_CUENTA = ['Cliente', 'Excliente', 'Prospecto'] as const satisfies readonly TipoCuenta[];
export const TIPO_CUENTA_LABELS: Record<TipoCuenta, string> = {
  Cliente: 'Cliente',
  Excliente: 'Excliente',
  Prospecto: 'Potenciales',
};
export const ESTADOS_RELACION = ['Activo', 'Dormido', 'En desarrollo', 'Sin gestionar'] as const satisfies readonly EstadoRelacion[];
export const CANALES_CONTACTO = ['Email', 'Teléfono', 'WhatsApp', 'Reunión', 'LinkedIn', 'Referido'] as const satisfies readonly CanalContacto[];
export const LINEAS_SOLUCION_HTS = ['SMT', 'Consumibles y repuestos', 'Automatización', 'Cobots', 'AGV/AMR', 'ESD', 'Estructuras modulares', 'Servicio técnico'] as const satisfies readonly LineaSolucionHTS[];
export const TIPOS_ACTIVIDAD = [
  'Contacto comercial',
  'Seguimiento',
  'Reunión',
  'Validación técnica',
  'Coordinación logística',
  'Envío de documentación',
  'Otro',
] as const satisfies readonly TipoActividad[];

export function formatTipoCuenta(tipoCuenta: TipoCuenta | 'Todos') {
  return tipoCuenta === 'Todos' ? 'Todos' : TIPO_CUENTA_LABELS[tipoCuenta];
}

export interface Contacto {
  id: string; fechaAlta: string; empresa: string; contacto: string; cargo: string; email: string; telefono: string;
  industria: SegmentoIndustria; subindustria: string; provincia: string; zona: string; tamaño: TamañoEmpresa; tipoCuenta: TipoCuenta; estadoRelacion: EstadoRelacion; origen: OrigenLead;
  solucionPrioritaria: LineaSolucionHTS; potencial: PotencialCuenta; prioridad: Prioridad; canal: CanalContacto; ultimoContacto: string | null; proximaAccion: string; fechaProximaAccion: string | null;
  responsable: string; etapaComercial: EtapaComercial; valorPotencial: number; probabilidad: number; montoPonderado: number; notas: string; score: number;
  ciudad: string; segmento: SegmentoIndustria; lineaSolucion: LineaSolucionHTS; estado: EtapaComercial; diasSinContacto: number; ultimaActividad: string | null; esClienteHistorico: boolean;
}

export interface Empresa {
  empresa: string; industria: SegmentoIndustria; zona: string; solucionPrioritaria: LineaSolucionHTS; responsable: string; primaryContactId: string; contactIds: string[]; contactCount: number; activityCount: number; totalPipeline: number; averageScore: number; nextAction: string | null; nextActionDate: string | null;
  segmento: SegmentoIndustria; provincia: string; ciudad: string; lineaSolucion: LineaSolucionHTS; etapaComercial: EtapaComercial; tipoCuenta: TipoCuenta; estadoRelacion: EstadoRelacion; potencial: PotencialCuenta; prioridad: Prioridad;
}

export interface Actividad {
  id: string; contactId: string | null; contactIds?: string[]; opportunityId: string | null; parentActivityId?: string | null; fecha: string; hora?: string | null; empresa: string; contacto: string; tipo: TipoActividad; medio?: string | null; motivo?: string | null; resultado: string; proximaAccion: string; fechaProxima: string | null; responsable: string; notas: string;
}
export interface Oportunidad {
  id: string; contactId: string; contactIds?: string[]; contactRoleIds?: Record<string, string | null>; ownerUserId?: string | null; collaboratorUserIds?: string[];
  branchId?: string | null; branch?: { id: string; key: string; name: string } | null; empresa: string; contacto: string; titulo: string; etapaComercial: EtapaComercial; prioridad: Prioridad; proximaAccion: string; fechaProximaAccion: string | null; ultimaActividad: string | null; responsable: string; valorPotencial: number; currency?: Moneda; probabilidad: number; montoPonderado: number; score: number; notas: string; createdAt: string; estado: EtapaComercial; lostAt?: string | null; lostReason?: string | null; lostNotes?: string | null;
}
export interface PipelineItem { id: string; contactId: string; empresa: string; contacto: string; titulo: string; etapaComercial: EtapaComercial; proximaAccion: string; valorPotencial: number; probabilidad: number; montoPonderado: number; fechaProximaAccion: string | null; diasParaProximaAccion: number; prioridad: Prioridad; ultimaActividad: string | null; responsable: string; score: number; estado: EtapaComercial; }
export interface MetricasCRM { leadsTotales: number; leadsActivos: number; leadsConOportunidad: number; leadsSinOportunidad: number; oportunidadesPipeline: number; oportunidadesAbiertas: number; oportunidadesGanadas: number; oportunidadesPerdidas: number; tasaCierre: number; valorPipeline: number; montoPonderado: number; vencidas: number; topSegmento: string; scorePromedio: number; scoreMaximo: number; topOportunidad: string; }

export const ETAPAS_SUGERIDAS: { etapaComercial: EtapaComercial; prioridad?: Prioridad }[] = [
  { etapaComercial: 'Sin contacto', prioridad: 'A' }, { etapaComercial: 'Contacto establecido', prioridad: 'B' }, { etapaComercial: 'Oportunidad detectada', prioridad: 'A' }, { etapaComercial: 'Cotización enviada', prioridad: 'A' }, { etapaComercial: 'Negociación en curso', prioridad: 'A' },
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
  { regla: '3. Toda interacción se registra', detalle: 'La actividad separa tipo de interacción, medio/canal y motivo.' },
  { regla: '4. Siempre próxima acción + fecha', detalle: 'Si no hay siguiente paso, la cuenta está quieta.' },
  { regla: '5. Prioridad y potencial no son lo mismo', detalle: 'Potencial = valor estructural; prioridad = urgencia comercial.' },
  { regla: '6. Etapa comercial refleja avance real', detalle: 'No adelantar etapas sin evidencia.' },
  { regla: '7. Cierre obligatorio', detalle: 'La oportunidad se gana cargando OC o se archiva como perdida con motivo.' },
  { regla: '8. Higiene semanal', detalle: 'Depurar duplicados, dormidos y cuentas sin gestionar.' },
];
