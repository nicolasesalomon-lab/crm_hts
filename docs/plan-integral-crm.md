# Plan integral CRM HTS

Fecha de referencia: 2026-04-28

## Objetivo

Evolucionar CRM HTS desde un CRM centrado en contactos/pipeline hacia una plataforma operativa centrada en oportunidades, con continuidad natural hacia proyecto, actividad trazable, solicitudes internas, alertas y proyección anual de ventas.

Flujo principal:

```text
Empresa -> Contactos -> Oportunidad -> Proyecto -> Cierre/Cobro -> Proyección
```

## Decisiones confirmadas

- La oportunidad es el eje comercial.
- Toda oportunidad debe estar asociada a una empresa y al menos un contacto cliente.
- La oportunidad tiene un responsable HTS y puede tener colaboradores internos.
- Una oportunidad ganada se convierte en proyecto, aunque sea una venta simple.
- El proyecto queda activo hasta que la venta se entregue y cobre.
- La proyección anual se basa en proyectos cerrados/cobrados, equivalentes a facturación real.
- Se manejan dos monedas: USD y ARS.
- Cada proyecto puede tener un porcentaje fijo de impuestos.
- Los proyectos en USD permanecen en USD; no se convierten para reportes operativos.
- Los proyectos en ARS registran manualmente el tipo de cambio al momento del cobro.
- Para convertir una oportunidad a proyecto se requiere aprobación confirmada de Administración/Gerencia.
- La orden de compra del proyecto requiere número, fecha, plazo de pago y documento adjunto antes del cierre/cobro.
- Todo descuento requiere aprobación confirmada de Administración/Gerencia.
- Las fechas de entrega comprometidas requieren aprobación confirmada de Administración/Gerencia.
- El cierre/cobro exige factura, fecha de factura, fecha de cobro, monto cobrado y, si corresponde, tipo de cambio.
- Los roles de contacto cliente deben ser configurables.
- Los colaboradores internos por ahora ven y participan; no afectan comisiones.
- Las áreas internas iniciales son Administración/Gerencia, Ventas, Comex e Ingeniería.
- Todos los roles ven toda la información; Ingeniería y Comex solo pueden intervenir operativamente en solicitudes asignadas a ellos o a su área.
- La evidencia/adjuntos se almacenará localmente al inicio, dejando el diseño listo para Google Drive más adelante.
- Las tareas internas deben permitir delegación entre áreas/personas, fecha de necesidad, devolución, reasignación y respuesta.
- Las alertas deben ser visibles al ingresar, con campanita/panel.

## Modelo objetivo

### Oportunidades

- Empresa obligatoria.
- Al menos un contacto cliente vinculado.
- Contacto principal y roles configurables: principal, decisor, técnico, compras, usuario u otros.
- Responsable HTS como relación a usuario.
- Colaboradores internos como relaciones a usuarios.
- Etapas comerciales configurables a futuro.
- Actividad relacionada obligatoria para avance real.

### Proyectos

- Nacen desde una oportunidad ganada.
- Estados: activo, en pausa, cancelado, finalizado, cerrado/cobrado.
- Incluyen orden de compra con número, fecha, plazo de pago y adjunto.
- Monto, moneda, impuesto fijo, descuento, fechas de inicio/entrega/finalización/cobro.
- Los proyectos en ARS registran tipo de cambio manual al momento del cobro.
- No pueden cerrarse/cobrarse sin OC adjunta, factura, fecha de factura, fecha de cobro y monto cobrado.
- Responsable y colaboradores internos.
- Actividad, tareas internas, compromisos y adjuntos propios.

### Actividades

- Relacionadas con empresa y, según el caso, oportunidad o proyecto.
- Incluyen contacto cliente, fecha y hora, motivo, medio, resultado/notas, próxima acción y evidencia.
- Deben servir como punto de origen para una solicitud interna.

### Solicitudes internas

- Entidad separada de actividad.
- Puede nacer desde oportunidad, proyecto o actividad.
- Asignable a usuario o área.
- Tiene solicitante, prioridad, fecha de necesidad, estado, respuesta y adjuntos opcionales.
- Permite devolución y reasignación.
- Puede generar compromisos formales del sistema.

### Compromisos

- Datos validados internamente que afectan lo prometido al cliente.
- Ejemplos: fecha de entrega validada, precio aprobado, plazo Comex, solución validada por Ingeniería.
- Deben quedar visibles en oportunidad/proyecto y auditables.
- Tipos reservados de aprobación:
- `APROBACION_GERENCIA_CONVERSION`: habilita convertir oportunidad a proyecto.
- `DESCUENTO_APROBADO`: habilita descuentos mayores a 0%.
- `FECHA_ENTREGA_APROBADA`: habilita fecha de entrega comprometida.
- Estos tipos solo pueden ser creados o modificados por usuarios `ADMIN`.

### Alertas

- Tareas asignadas a mí.
- Tareas asignadas a mi área.
- Tareas vencidas o próximas a vencer.
- Oportunidades sin actividad reciente.
- Proyectos activos sin próxima acción.
- Proyectos finalizados pendientes de cobro.
- Compromisos próximos o vencidos.
- Oportunidades ganadas sin proyecto.

### Proyección anual

- Base: proyectos cerrados/cobrados del año anterior.
- Cálculo por cliente: facturación real del año base * incremento global.
- Ajuste por cliente: override del porcentaje global.
- Visualización neto/bruto, moneda original y totales por moneda.

## Fases de implementación

## Estado implementado en esta pasada

- Plan integral guardado en este documento.
- Modelo Prisma extendido con proyectos, moneda, impuestos, áreas, roles de contacto, colaboradores, solicitudes internas, compromisos, adjuntos, alertas y proyección anual.
- Migración SQL agregada en `api/prisma/migrations/20260428000000_integral_crm_domain/migration.sql`.
- Seed actualizado con áreas internas y roles de contacto iniciales.
- API agregada para proyectos y conversión oportunidad -> proyecto.
- API agregada para solicitudes internas, compromisos derivados de solicitudes y alertas.
- API agregada para proyecciones anuales desde proyectos cerrados/cobrados.
- API agregada para catálogos configurables de áreas y roles de contacto.
- Actividades extendidas para soportar proyecto, medio y motivo.
- Formulario general de actividad extendido con hora, medio y motivo; estos datos se persisten contra el API y quedan visibles en listado y ficha de actividad.
- Semántica de actividades ajustada: tipo = naturaleza de la interacción, medio = canal/herramienta y motivo = objetivo de la gestión.
- Timelines de oportunidad y proyecto alineados para mostrar hora, medio y motivo de cada actividad relacionada.
- Registro de actividad desde proyecto endurecido: medio, motivo y fecha/hora quedan como datos obligatorios.
- Formularios de actividad general y de proyecto consumen el catálogo configurable de medios/motivos desde ajustes, manteniendo texto libre si hace falta.
- Frontend agregado con vistas base de proyectos, solicitudes internas y proyección anual.
- Campanita de alertas agregada al header.
- Ficha de oportunidad conectada con acción de convertir a proyecto.
- Oportunidades reforzadas como eje: API con contactos múltiples, responsable `User` y colaboradores HTS.
- Formulario y ficha de oportunidad muestran responsable, colaboradores HTS y contactos múltiples de la empresa.
- Roles configurables de contacto cliente asignables por contacto dentro de cada oportunidad y visibles en la ficha.
- Formulario, ficha y conversión de oportunidad respetan moneda USD/ARS; el proyecto hereda la moneda de la oportunidad al convertir.
- Solicitudes internas conectadas desde oportunidad, actividad y proyecto.
- Ficha de oportunidad ampliada con solicitudes internas y compromisos visibles en contexto.
- Alta directa de compromisos desde oportunidad agregada, sin requerir una solicitud interna previa.
- Detalle de proyecto agregado con estado, cobro, fechas, actividad, solicitudes y compromisos.
- Edición completa de proyecto agregada desde la ficha: responsable, colaboradores, estado, moneda, monto, impuestos, OC, fechas operativas y notas.
- Facturación del proyecto agregada con número de factura, fecha de factura y notas de facturación/cobro; estos datos quedan visibles en listado, detalle y edición de proyecto.
- Migración `20260428020000_project_billing_fields` aplicada localmente para campos de facturación del proyecto.
- Reglas de negocio post-Fase 7 implementadas: aprobación obligatoria de Gerencia para conversión a proyecto, descuentos y fechas comprometidas; OC con número/fecha/plazo/documento; cierre/cobro con factura, cobro, monto cobrado y tipo de cambio manual para ARS.
- Migración `20260428194442_project_business_rules` aplicada localmente para descuento, plazo de pago OC, monto cobrado, tipo de cambio al cobro y documentos de proyecto.
- API de documentos de proyecto agregada para adjuntar, descargar y eliminar la orden de compra en storage local.
- Frontend actualizado para convertir oportunidades con OC obligatoria, informar aprobación de Gerencia, editar descuento/plazo/cobro/tipo de cambio y gestionar la OC adjunta desde la ficha de proyecto.
- API general de compromisos agregada y alta directa de compromisos desde proyecto sin requerir una solicitud interna previa.
- Registro directo de actividad desde proyecto agregado, con tipo, fecha/hora, medio, motivo, notas y próxima acción.
- Evidencia local agregada para actividades, con upload multipart, descarga autenticada y eliminación.
- Storage de evidencias abstraído detrás de un adaptador local, dejando la ruta preparada para sumar Google Drive sin reescribir endpoints.
- La vista de actividad muestra y administra evidencia.
- El detalle de proyecto muestra evidencia por actividad reciente.
- Las solicitudes internas permiten crear compromisos formales desde la respuesta del área/persona.
- Las solicitudes internas permiten devolución y reasignación creando una solicitud hija vinculada a la original.
- Ficha individual de solicitud interna agregada en `/solicitudes/:taskId`, con contexto, respuesta, compromisos, hilo padre/hijos y acciones de tomar, resolver, devolver y reasignar.
- Listado de solicitudes internas ampliado con alcances operativos: asignadas a mí/mi área, solicitadas por mí y todas.
- Permisos operativos de solicitudes internas agregados: solo Administrador, solicitante, asignado directo o miembro del área asignada puede modificar, responder, reasignar o generar compromisos sobre esa solicitud.
- API de solicitudes internas expone permisos por solicitud para que la UI oculte acciones no disponibles.
- UI de solicitudes internas y ficha de solicitud respeta permisos por solicitud informados por backend.
- Alertas y listado de solicitudes linkean directo a la ficha de la solicitud cuando corresponde.
- La proyección anual permite ajuste de incremento por cliente/moneda y notas de justificación.
- Menú administrativo de ajustes agregado para áreas internas y roles de contacto cliente.
- Menú administrativo de ajustes ampliado con catálogo editable de medios y motivos de actividad.
- Usuarios administrativos conectados con áreas internas para que las solicitudes y alertas por área sean operativas.
- Sesión autenticada ampliada con área del usuario para soportar UI y futuras reglas de permisos por área.
- Autenticación endurecida: cada request autenticado valida usuario activo y rol/área actuales contra base, evitando uso de tokens viejos de usuarios desactivados.
- Modelo operativo expuesto por API en `/settings/operation-model`: roles, responsabilidades por área, ciclo de proyecto, reglas de actividad, solicitudes internas, compromisos y proyección.
- Ajustes administrativos muestran el modelo operativo vigente y el estado real del storage de evidencias.
- Guía de reglas operativas agregada en `docs/reglas-operativas-crm.md` para alinear uso real del CRM con el flujo implementado.
- Proveedor de adjuntos configurable por entorno (`ATTACHMENT_STORAGE_PROVIDER`) con estado expuesto por API y placeholder seguro para Google Drive.
- Configuración Prisma migrada a `api/prisma.config.ts`, eliminando el uso deprecated de `package.json#prisma` antes de Prisma 7.
- Readiness operativo agregado en `/health/ready`, validando base de datos y storage de evidencias.
- Umbrales de alertas configurables desde ajustes: solicitudes próximas, compromisos, oportunidades quietas, proyectos quietos y cobro pendiente.
- Alertas derivadas agregadas para solicitudes/compromisos próximos o vencidos, oportunidades sin actividad, proyectos activos sin actividad, proyectos finalizados pendientes de cobro y oportunidades ganadas sin proyecto.
- Alertas operativas ampliadas con estados `ACTIVE`, `SNOOZED` y `RESOLVED`, reactivación automática de pospuestas vencidas y recálculo de criticidad al vencer.
- Alertas adicionales agregadas para cobro vencido por factura/plazo, fecha comprometida de entrega vencida, OC incompleta, factura incompleta, oportunidad sin contacto y oportunidad sin responsable HTS.
- Centro de alertas agregado en `/alertas`, con filtros por estado operativo, alcance admin, tipo y severidad; permite marcar vista, posponer y resolver.
- La campanita del header enlaza al centro de alertas y permite operar alertas activas sin depender solo del panel completo.
- Dashboard comercial muestra un panel de alertas operativas cuando existen pendientes activos.
- API de notificaciones ampliada con filtros por severidad/tipo/estado/alcance, lectura masiva y cambio de estado operativo.
- Mailing SMTP reutilizado para avisar por correo cuando una solicitud interna se asigna o reasigna a un usuario o área.
- Administración de usuarios permite actualizar el email de cada usuario, manteniendo validación de unicidad.
- Migración `20260428010000_system_settings` aplicada localmente para configuración general.
- Importador de contactos migrado de `xlsx` a `exceljs` para eliminar vulnerabilidades altas conocidas de SheetJS.
- Migración aplicada localmente sobre `crm_hts` en `localhost:5433`.
- Seed operativo ampliado y aplicado localmente: áreas, roles de contacto, usuarios por área, oportunidades con contactos/colaboradores, actividades con medio/motivo, solicitud interna, compromiso y proyecto cerrado/cobrado de ejemplo.
- Checklist de operación y salida a producción agregado en `docs/checklist-operacion-produccion.md`.
- Builds de API y frontend verificados correctamente.
- Lint del frontend corregido y verificado correctamente.
- Smoke test de API con Fastify `inject` verificado para umbrales de alertas, compromisos, filtros de notificaciones, lectura masiva y campanita/notificaciones autenticadas.
- Suite `npm run test:smoke` agregada al API para validar flujos críticos repetibles: conversión oportunidad -> proyecto, moneda, impuestos, facturación/cobro, rechazo de tokens de usuarios desactivados, readiness operativo, bloqueo de mutaciones para solo lectura, permisos operativos de solicitudes internas, modelo operativo publicado, estado de storage, solicitudes internas, filtro de solicitudes solicitadas por mí, alertas, compromisos, detalle/hilo de solicitud, visibilidad desde oportunidad, proyección anual desde proyectos cerrados/cobrados con ajuste por cliente, catálogo configurable de actividad, creación de actividad con medio/motivo/hora y ciclo de evidencia local.

## Cierre de Fase 7

Fase 7 queda finalizada técnicamente al 2026-04-28. Las decisiones de negocio posteriores sobre OC, aprobaciones, moneda, cobro y permisos por área fueron confirmadas e implementadas como endurecimiento post-Fase 7.

## Actualización de paradigma Pipeline/Proyectos

Fecha de referencia: 2026-05-08

Estado: implementado técnicamente.

Decisiones nuevas:

- Las etapas `Ganada` y `Perdida` dejan de formar parte del pipeline activo.
- El pipeline activo queda limitado a: Sin contacto, Contacto establecido, Oportunidad detectada, Cotización enviada y Negociación en curso.
- Cada oportunidad, sin importar su etapa activa, puede ejecutar desde el detalle las acciones `Cargar OC` o `Dar por perdida`.
- `Cargar OC` inicia el circuito de oportunidad ganada y conversión a proyecto, manteniendo la aprobación administrativa antes de crear o confirmar el proyecto.
- Las oportunidades ganadas/con proyecto quedan marcadas internamente en `Negociación en curso` con probabilidad 100 para no contaminar el pipeline activo con estados terminales.
- `Dar por perdida` retira la oportunidad del pipeline activo y la mueve a la vista `Oportunidades perdidas`, accesible desde Pipeline.
- Las oportunidades perdidas conservan fecha, usuario, motivo y notas, y pueden reabrirse si corresponde.
- Se agregan dos sucursales operativas: Buenos Aires y Tierra del Fuego.
- Para los datos históricos ya cargados, las oportunidades/proyectos de Miguel Camaño se asignan inicialmente a Tierra del Fuego.
- Para los datos históricos ya cargados, las oportunidades/proyectos de Nicolás Salomón y Gastón Hervidas se asignan inicialmente a Buenos Aires.
- Para nuevas oportunidades y proyectos, la sucursal responsable es un campo explícito y editable; no queda fija por el vendedor que carga la operación.
- Se agrega el rol `Gerente de sucursal`, separado del `Administrador`.
- Gastón Artigas queda como gerente de sucursal de Buenos Aires.
- Lucas Montenegro queda como gerente de sucursal de Tierra del Fuego.
- El Administrador conserva permisos globales; el Gerente de sucursal interviene en validaciones operativas de cierre de proyectos de su sucursal.
- Para cerrar un proyecto ya no existe cierre directo `Cerrar/cobrar` ni acción manual de `Finalizar`.
- El cierre de proyecto requiere checklist: factura cargada y entrega registrada.
- La factura requiere número, fecha, plazo/vencimiento de pago y archivo adjunto.
- La entrega requiere fecha de entrega y permite adjuntar uno o más remitos si están disponibles.
- Cuando se solicita cierre, el sistema genera una alerta simple para Administradores y Gerentes de sucursal correspondientes.
- El Gerente de sucursal o Administrador revisa la solicitud de cierre, puede corregir datos si hace falta y aprueba o rechaza.
- Al aprobar el cierre, el sistema asigna automáticamente la finalización operativa y deja el proyecto en `Cerrado/Cobrado`, registra cobro real y queda disponible para proyección.
- Cuando se cumple el plazo de pago de la factura sin cierre/cobro, se genera alerta al Gerente de sucursal correspondiente.
- Al cerrar un proyecto se genera automáticamente una alerta de fidelización a 6 meses para seguimiento del cliente.

## Fase 8: estabilización operativa y preproducción

Estado: finalizada técnicamente.

Objetivo: pulir los flujos críticos visibles para operación diaria, validar punta a punta con usuarios reales y preparar el entorno de uso estable.

Alcance cerrado:

- Conversión de oportunidad a proyecto reemplazada por un diálogo operativo, sin `prompt()`.
- El diálogo valida aprobación de Gerencia, aprobación de descuento cuando aplica, número/fecha/plazo de OC y archivo adjunto de OC.
- La conversión crea el proyecto y adjunta automáticamente la OC al proyecto.
- Desde el mismo flujo, un usuario Administrador puede abrir el alta de compromiso con el tipo reservado correcto para aprobar conversión o descuento.
- Al finalizar la conversión, la UI navega directo al proyecto creado.
- Resolución y devolución de solicitudes internas reemplazadas por diálogos con respuesta obligatoria.
- Alta de áreas internas y roles de contacto cliente reemplazada por diálogos administrativos con clave, nombre/etiqueta y descripción.
- Se eliminaron los `prompt()` del frontend.
- Vista `/reportes` agregada con reportes operativos de pendientes de cobro, OC incompletas, descuentos, fechas comprometidas vencidas y solicitudes internas vencidas.
- Navegación principal ampliada con acceso a Reportes.
- Reportes operativos ampliados con aging de cobro por tramos: 0-15, 16-30, 31-60 y +60 días.
- Exportación CSV agregada para pendientes de cobro, OC incompletas, descuentos y solicitudes internas vencidas.

Validaciones ejecutadas:

- `npm run lint` en `app/`.
- `npm run build` en `app/`.
- `git diff --check`.

Siguientes tareas no bloqueantes:

- Revisar flujo visual completo con usuarios `admin@hts.local`, `user@hts.local`, `ingenieria@hts.local` y `comex@hts.local`.
- Definir si además de CSV se necesita exportación XLSX.
- Definir métricas adicionales por vendedor, cliente y línea de solución.

## Pendiente técnico conocido

- La migración nueva asume una base alineada con el esquema Prisma actual. El historial previo de migraciones ya estaba incompleto frente al schema antes de esta pasada, por lo que conviene revisar/normalizar migraciones antes de producción.
- `npm audit` del backend ya no reporta vulnerabilidades altas/críticas. Quedan vulnerabilidades moderadas transitivas de `exceljs`/`uuid`; no bloquean el runtime del CRM, pero conviene monitorearlas.

### Fase 1: Dominio compatible

- Agregar modelos Prisma sin romper datos actuales.
- Mantener `contactId` actual como compatibilidad, pero introducir contactos múltiples por oportunidad.
- Agregar responsable real por `User` sin eliminar aún `ownerName`.
- Agregar proyectos, tareas internas, compromisos, adjuntos y proyecciones.
- Crear migración SQL.

### Fase 2: API

- Agregar CRUD de proyectos.
- Agregar acción de conversión oportunidad -> proyecto.
- Agregar CRUD de tareas internas.
- Agregar endpoints de alertas.
- Agregar endpoints de proyección anual.
- Extender actividades para proyectos, medio, motivo y adjuntos.

### Fase 3: Frontend base

- Agregar tipos frontend para proyectos, tareas, alertas y proyecciones.
- Extender store y API client.
- Agregar navegación a proyectos, tareas/alertas y proyección.
- Mantener pantallas actuales operativas.

### Fase 4: Oportunidad como eje

- Rehacer formulario/detalle de oportunidad con responsable, colaboradores y contactos múltiples.
- Agregar sección de actividad y solicitudes internas en la ficha.
- Agregar botón de conversión a proyecto.

### Fase 5: Proyecto operativo

- Vista de proyectos por estado.
- Detalle de proyecto con actividad, tareas, compromisos, adjuntos, OC, moneda, impuestos y cobro.
- Alertas para entrega/cobro.

### Fase 6: Proyección

- Generar plan anual desde proyectos cerrados/cobrados.
- Incremento global.
- Ajuste por cliente.
- Totales por moneda y vista neto/bruto.

### Fase 7: Calidad y operación

- Corregir lint actual del frontend.
- Tests básicos de API para flujos críticos.
- Seed más realista.
- Documentar reglas operativas.
- Preparar abstracción de storage para Google Drive.

## Pendientes no bloqueantes

- Integración real con Google Drive para evidencias y documentos.
- Decidir si se suma cotización automática desde una fuente externa o si el tipo de cambio seguirá manual.
- Definir si el proyecto tendrá múltiples documentos obligatorios además de OC.
- Definir tableros gerenciales adicionales: aging de cobro, cumplimiento de fechas comprometidas, descuentos aprobados y performance por vendedor/cliente.
