# Reglas operativas CRM HTS

Fecha de referencia: 2026-04-28

## Principio central

La oportunidad es el eje comercial. Todo dato operativo debe quedar vinculado a una empresa y, cuando corresponda, a una oportunidad o proyecto para evitar información dispersa en contactos, mails o notas externas.

Flujo estándar:

```text
Empresa -> Contactos -> Oportunidad -> Proyecto -> Cierre/Cobro -> Proyección
```

## Roles y áreas

Roles del sistema:

- Administrador: gestiona usuarios, catálogos, ajustes, umbrales, auditoría y puede operar cualquier entidad.
- Gerente de sucursal: valida cierres/cobros de proyectos de su sucursal y recibe alertas operativas de facturación/cobro.
- Usuario operativo: crea y edita oportunidades, proyectos, actividades, solicitudes internas, compromisos y proyecciones.
- Solo lectura: consulta información sin modificar datos.

Visibilidad y permisos operativos:

- El acceso a oportunidades y proyectos se restringe a responsable, colaboradores, administradores y gerentes de la sucursal correspondiente.
- Ingeniería y Comex solo pueden intervenir modificando, respondiendo o reasignando solicitudes internas asignadas a ellos o a su área.
- Administración/Gerencia puede aprobar condiciones reservadas y operar cualquier entidad.
- Los gerentes de sucursal no reemplazan al Administrador global; su rol principal es validar cierre/cobro de proyectos de su sucursal.

Áreas operativas:

- Ventas: responsable de oportunidades, actividad con cliente, seguimiento comercial y coordinación de solicitudes internas.
- Ingeniería: valida solución técnica, alcance, factibilidad y riesgos técnicos.
- Comex: valida disponibilidad, tiempos de importación, logística y fechas comprometibles.
- Administración/Gerencia: aprueba precios, condiciones, excepciones, facturación, cobro y cierre.

## Oportunidades

- Deben tener empresa, al menos un contacto cliente y responsable HTS.
- Pueden tener colaboradores internos; por ahora los colaboradores ven y participan, sin impacto en comisión.
- Los contactos de cliente deben llevar rol cuando aplique: decisor, técnico, compras, usuario u otros configurables.
- Antes de avanzar etapas sensibles conviene registrar actividad reciente y solicitudes internas pendientes.
- El pipeline activo no incluye estados terminales. Las etapas activas son Sin contacto, Contacto establecido, Oportunidad detectada, Cotización enviada y Negociación en curso.
- La sucursal responsable se define al cargar la oportunidad y puede ser distinta de la sucursal habitual del vendedor.
- Una oportunidad se gana desde el detalle con la acción Cargar OC, no moviéndola a una columna Ganada.
- Una oportunidad se pierde desde el detalle con la acción Dar por perdida, no moviéndola a una columna Perdida.
- Las oportunidades perdidas salen del pipeline activo y quedan en la vista Oportunidades perdidas.
- Una oportunidad ganada debe iniciar conversión a proyecto, aunque sea una venta simple.
- Para convertir a proyecto debe existir un compromiso confirmado de tipo `APROBACION_GERENCIA_CONVERSION`.
- Si la conversión incluye descuento mayor a 0%, debe existir un compromiso confirmado de tipo `DESCUENTO_APROBADO`.
- Cuando la conversión queda aprobada, la oportunidad permanece trazable como Negociación en curso con probabilidad 100 y el seguimiento operativo pasa al proyecto.

## Proyectos

- Todo proyecto nace desde una oportunidad con OC cargada y conversión aprobada.
- El proyecto hereda la sucursal de la oportunidad, salvo que se indique otra sucursal responsable al cargar la OC o editar el proyecto.
- Una venta simple queda como proyecto activo hasta que se entregue y cobre.
- Estados:
- Activo: operación en curso o pendiente de entrega/cobro.
- En pausa: bloqueado temporalmente.
- Cancelado: operación descartada luego de creada.
- Finalizado: estado interno asignado automáticamente durante el cierre aprobado por Gerencia de sucursal.
- Cerrado/Cobrado: facturación real reconocida para proyección.

Datos mínimos recomendados:

- Responsable HTS.
- Monto neto, moneda y porcentaje de impuesto.
- Descuento, si corresponde, aprobado por Gerencia.
- Orden de compra con número, fecha, plazo de pago y documento adjunto.
- Fecha esperada o comprometida de entrega cuando exista promesa al cliente.
- Fecha comprometida de entrega aprobada por Gerencia cuando se cargue como compromiso al cliente.
- Factura, fecha de factura, fecha de cobro y monto cobrado para cierre real.
- Tipo de cambio manual al cobro para proyectos en ARS.

Reglas de cierre/cobro:

- No se puede cerrar/cobrar un proyecto sin OC cargada y adjunta.
- No existe cierre directo desde edición del proyecto.
- No existe acción manual de Finalizar; el usuario solo completa factura/entrega y solicita cierre.
- El cierre se solicita con un checklist operativo.
- El hito Cobrado requiere factura cargada con número, fecha, vencimiento/plazo de pago y archivo adjunto.
- El hito Entregado requiere fecha de entrega; los remitos se adjuntan si están disponibles.
- El cierre final lo aprueba un Administrador o el Gerente de sucursal correspondiente.
- Si se rechaza el cierre, el proyecto vuelve a quedar abierto con comentario de revisión.
- Al aprobar el cierre se registran fecha de cobro, monto cobrado y cierre real.
- Los proyectos en USD quedan en USD.
- Los proyectos en ARS deben registrar tipo de cambio al momento del cobro.
- Al cerrar el proyecto se agenda automáticamente una alerta de fidelización a 6 meses.

## Actividades

- Toda interacción relevante con cliente debe registrarse como actividad.
- Campos mínimos: fecha y hora, tipo de interacción, medio/canal, motivo/objetivo, contacto cuando aplique y resultado/notas.
- El tipo describe la naturaleza de la gestión: contacto comercial, seguimiento, reunión, validación técnica, coordinación logística, envío de documentación u otro.
- El medio describe el canal o herramienta usada: WhatsApp, email, teléfono, reunión presencial/virtual, LinkedIn u otro.
- El motivo describe para qué se hizo la gestión: primer contacto, seguimiento de propuesta, validación, negociación, entrega, cobro, postventa o reclamo/incidencia.
- La próxima acción debe registrarse si queda un seguimiento pendiente.
- La evidencia se adjunta a la actividad, no al proyecto de forma suelta, para conservar contexto.
- Los catálogos de medios y motivos son configurables desde ajustes, pero se mantiene texto libre para casos no previstos.

## Solicitudes internas

- Toda validación a otra área debe cargarse como solicitud interna.
- La solicitud debe tener título claro, descripción suficiente, prioridad y responsable por persona o área.
- Si afecta una promesa al cliente, debe tener fecha de necesidad.
- Las devoluciones o reasignaciones deben mantener hilo mediante solicitud hija, no reemplazar la original.
- La respuesta del área debe resolver la pregunta o explicitar qué falta para resolverla.
- Solo Administrador, solicitante, asignado directo o miembro del área asignada puede modificar, responder, reasignar o generar compromisos sobre una solicitud.
- Cuando SMTP está configurado, la asignación o reasignación de una solicitud envía un correo al usuario asignado o a cada usuario activo del área asignada.

## Compromisos

- Un compromiso es un dato validado que puede ser usado frente al cliente o para operar el proyecto.
- Ejemplos: fecha de entrega validada, precio aprobado, solución técnica validada, plazo Comex, condición comercial.
- Si una respuesta de área fija precio, fecha, alcance o condición, debe convertirse en compromiso formal.
- Los compromisos deben tener dueño interno cuando requieran seguimiento.
- Los tipos `APROBACION_GERENCIA_CONVERSION`, `DESCUENTO_APROBADO` y `FECHA_ENTREGA_APROBADA` son aprobaciones reservadas.
- Las aprobaciones reservadas solo pueden ser registradas o modificadas por Administración/Gerencia.

## Alertas

El sistema debe priorizar visualmente:

- Solicitudes asignadas a mí o a mi área.
- Solicitudes próximas a vencer o vencidas.
- Compromisos próximos o vencidos.
- Oportunidades sin actividad reciente.
- Proyectos activos sin actividad reciente.
- Proyectos finalizados pendientes de cobro.
- Oportunidades ganadas sin proyecto.
- Fechas comprometidas de entrega vencidas.
- Cobros vencidos según factura y plazo de pago.
- Vencimiento del plazo de pago de factura para Gerente de sucursal.
- Solicitudes de cierre de proyecto pendientes de aprobación.
- Seguimiento de fidelización a 6 meses después del cierre.
- Proyectos con OC o factura incompleta.
- Oportunidades sin contacto asignado o sin responsable HTS.

Los umbrales se administran desde ajustes para no depender de cambios de código.
Las alertas activas requieren acción; se pueden posponer con fecha de reaparición o resolver cuando el riesgo fue gestionado.
Las solicitudes vencidas se muestran al asignado/área y también al solicitante para mantener trazabilidad de ida y vuelta.

## Proyección comercial

- La base anual son proyectos cerrados/cobrados del año anterior.
- Cerrado/cobrado equivale a facturación real para efectos de proyección.
- El incremento global lo define gerencia.
- Cada cliente puede tener ajuste propio por moneda, con nota de justificación.
- Los totales deben verse separados por USD y ARS; no se debe mezclar moneda sin tipo de cambio decidido.

## Reportes operativos

- La vista `/reportes` concentra señales gerenciales de uso diario.
- Pendientes de cobro: proyectos finalizados o entregados que todavía no tienen cobro registrado.
- OC incompletas: proyectos abiertos sin número, fecha, plazo de pago o documento adjunto de OC.
- Descuentos: proyectos con descuento cargado y referencia a aprobación formal cuando exista.
- Entrega en riesgo: proyectos con fecha comprometida vencida y sin entrega registrada.
- Solicitudes vencidas: tareas internas abiertas con fecha de necesidad vencida.
- Los reportes separan importes por moneda y no convierten USD/ARS automáticamente.
- El aging de cobro pendiente se agrupa en tramos 0-15, 16-30, 31-60 y +60 días.
- Los listados operativos pueden exportarse a CSV para análisis externo.

## Evidencia y storage

- El proveedor activo inicial es storage local.
- La API ya modela proveedor por adjunto para migrar a Google Drive sin cambiar la interfaz funcional.
- Para activar Google Drive falta definir credenciales, carpeta destino, permisos y política de retención.

## Pendientes de decisión

- Integración real con Google Drive para evidencias y documentos.
- Si el tipo de cambio seguirá manual o se automatizará con una fuente externa.
- Si además de CSV se necesita exportación XLSX.
- Qué reportes gerenciales adicionales se priorizan: aging de cobro por tramo, performance comercial, línea de solución o cliente.
