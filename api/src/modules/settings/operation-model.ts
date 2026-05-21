import { ProjectStatus, Role } from '@prisma/client'

export const operationModel = {
  roles: [
    {
      role: Role.ADMIN,
      label: 'Administrador',
      description: 'Dueños, gerencia y administradores del CRM.',
      capabilities: [
        'Configurar catálogos, usuarios, áreas y umbrales.',
        'Crear, editar y cerrar oportunidades, proyectos, actividades, solicitudes y compromisos.',
        'Generar y ajustar proyecciones comerciales.',
        'Auditar actividad operativa.',
      ],
    },
    {
      role: Role.USER,
      label: 'Usuario operativo',
      description: 'Vendedores, Comex e Ingeniería trabajando dentro del flujo comercial.',
      capabilities: [
        'Crear y editar oportunidades, proyectos, actividades, solicitudes y compromisos.',
        'Responder, devolver o reasignar solicitudes internas.',
        'Consultar alertas, proyecciones y catálogos operativos.',
      ],
    },
    {
      role: Role.READ_ONLY,
      label: 'Solo lectura',
      description: 'Consulta ejecutiva u operativa sin modificación de datos.',
      capabilities: [
        'Ver empresas, contactos, oportunidades, proyectos, actividades, solicitudes y alertas.',
        'Consultar proyecciones y configuración operativa publicada.',
      ],
    },
  ],
  departments: [
    {
      key: 'ADMINISTRACION_GERENCIA',
      label: 'Administración/Gerencia',
      responsibilities: [
        'Aprobar precios, márgenes, condiciones comerciales y excepciones.',
        'Validar facturación, cobro y cierre administrativo.',
        'Resolver compromisos de gerencia frente a fechas o condiciones críticas.',
      ],
      typicalCommitments: ['PRECIO_APROBADO', 'CONDICION_COMERCIAL', 'COBRO_VALIDADO'],
    },
    {
      key: 'VENTAS',
      label: 'Ventas',
      responsibilities: [
        'Crear y mantener oportunidades como eje comercial.',
        'Registrar actividad con cliente y próxima acción.',
        'Coordinar solicitudes internas hasta convertir la oportunidad en proyecto.',
      ],
      typicalCommitments: ['PROPUESTA_ENVIADA', 'PROXIMA_ACCION', 'COMPROMISO_CLIENTE'],
    },
    {
      key: 'COMEX',
      label: 'Comex',
      responsibilities: [
        'Validar tiempos de importación, disponibilidad y restricciones logísticas.',
        'Informar fechas comprometibles y riesgos de entrega.',
      ],
      typicalCommitments: ['PLAZO_COMEX', 'FECHA_IMPORTACION', 'RIESGO_LOGISTICO'],
    },
    {
      key: 'INGENIERIA',
      label: 'Ingeniería',
      responsibilities: [
        'Validar solución técnica, alcance y compatibilidad.',
        'Responder desvíos técnicos y confirmar factibilidad antes de ofertar.',
      ],
      typicalCommitments: ['SOLUCION_VALIDADA', 'ALCANCE_TECNICO', 'RIESGO_TECNICO'],
    },
  ],
  opportunityPolicy: {
    requiredLinks: [
      'empresa',
      'al menos un contacto cliente',
      'responsable HTS',
    ],
    conversionRule:
      'Una oportunidad ganada debe convertirse en proyecto; incluso una venta simple queda como proyecto activo hasta entrega y cobro.',
  },
  projectLifecycle: [
    {
      status: ProjectStatus.ACTIVO,
      meaning: 'Venta/proyecto en ejecución o pendiente de entrega/cobro.',
    },
    {
      status: ProjectStatus.EN_PAUSA,
      meaning: 'Bloqueado temporalmente por decisión interna, cliente o proveedor.',
    },
    {
      status: ProjectStatus.CANCELADO,
      meaning: 'Operación descartada luego de haber sido creada como proyecto.',
    },
    {
      status: ProjectStatus.FINALIZADO,
      meaning: 'Entregado o terminado operativamente, pero todavía pendiente de cobro/cierre.',
    },
    {
      status: ProjectStatus.CERRADO_COBRADO,
      meaning: 'Facturación real reconocida para proyección comercial.',
    },
  ],
  activityPolicy: {
    requiredFields: [
      'fecha y hora',
      'tipo de interacción',
      'medio/canal',
      'motivo/objetivo',
      'notas o resultado',
    ],
    evidenceRule:
      'El tipo describe la naturaleza de la gestión; el medio describe el canal usado. La evidencia se adjunta a actividades. El storage local es el proveedor activo; Google Drive queda previsto como proveedor futuro.',
  },
  internalTaskPolicy: {
    assignmentRule:
      'Toda solicitud interna debe tener área o persona asignada y una fecha de necesidad cuando impacte una promesa al cliente.',
    handoffRule:
      'Una devolución o reasignación conserva el hilo creando una solicitud hija vinculada a la original.',
    commitmentRule:
      'Las respuestas que fijan precio, fecha, solución o condición deben registrarse como compromiso formal.',
  },
  projectionPolicy: {
    base:
      'La proyección anual se calcula desde proyectos cerrados/cobrados del año base, equivalentes a facturación real.',
    adjustment:
      'El incremento global se puede ajustar por cliente y moneda, dejando nota de justificación.',
  },
} as const
