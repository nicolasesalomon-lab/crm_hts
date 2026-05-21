# Checklist operación y salida a producción

Fecha de referencia: 2026-04-28

## Estado de Fases 7 y 8

Fase 7 queda cerrada a nivel técnico. El CRM ya tiene dominio, API, UI, migraciones, seed operativo, pruebas smoke, documentación de reglas, health/readiness y preparación de storage para evidencia. También queda aplicado el endurecimiento post-Fase 7 para OC, aprobaciones de Gerencia, descuento, cierre/cobro y tipo de cambio manual para ARS.

Fase 8 queda cerrada a nivel técnico. Los flujos críticos visibles ya no dependen de `prompt()` del navegador, la conversión a proyecto usa un diálogo operativo con OC adjunta, solicitudes internas registran respuesta/devolución con trazabilidad obligatoria, ajustes administrativos usan diálogos y existe una vista de reportes operativos en `/reportes`.

## Validación local obligatoria

Ejecutar desde `api/`:

```bash
npm run build
npm run test:smoke
npx prisma migrate status --schema prisma/schema.prisma
npm run db:seed
```

Ejecutar desde `app/`:

```bash
npm run lint
npm run build
```

El endpoint de readiness debe responder `200`:

```bash
curl http://localhost:4000/api/health/ready
```

## Base de datos

- Aplicar migraciones con Prisma antes de levantar la API.
- Verificar que esté aplicada `20260429090000_notification_operational_status` para operar alertas activas, pospuestas y resueltas.
- Ejecutar seed solo en ambientes controlados o de demo.
- El seed crea áreas, roles de contacto, usuarios iniciales, oportunidades con contactos múltiples, actividades con medio/motivo, solicitudes internas, compromisos y un proyecto cerrado/cobrado de ejemplo.
- El seed incluye un caso de proyecto cerrado/cobrado con OC adjunta, factura, monto cobrado y tipo de cambio manual para ARS.
- Revisar credenciales iniciales luego del primer despliegue.

Usuarios de seed:

- `admin@hts.local`
- `user@hts.local`
- `ingenieria@hts.local`
- `comex@hts.local`
- `readonly@hts.local`

Password inicial de seed:

```text
ChangeMe123!
```

## Variables críticas

- `DATABASE_URL`: conexión PostgreSQL.
- `JWT_SECRET`: secreto fuerte, mínimo 16 caracteres, distinto por ambiente.
- `APP_BASE_URL`: URL pública del frontend.
- `ATTACHMENT_STORAGE_PROVIDER`: `LOCAL` en esta fase.
- `LOCAL_UPLOAD_DIR`: directorio persistente para evidencia.
- `UPLOAD_MAX_BYTES`: límite de adjuntos.
- SMTP: requerido si se quiere recuperación de contraseña por email real y avisos por asignación de solicitudes internas.

## Evidencia

- El storage local está operativo.
- Google Drive está modelado como proveedor futuro, pero no debe activarse todavía en producción porque falta implementar el adaptador real y validar credenciales/permisos.
- El directorio local de evidencia debe persistirse fuera del contenedor/proceso si se despliega con Docker o servicio administrado.

## Seguridad operativa

- Usuarios desactivados quedan bloqueados aunque tengan token viejo.
- Solo `ADMIN` y `USER` pueden mutar datos.
- `READ_ONLY` puede consultar, pero no modificar.
- Solicitudes internas solo pueden ser operadas por Administrador, solicitante, asignado directo o miembro del área asignada.
- Ingeniería y Comex ven todo, pero solo intervienen en solicitudes asignadas a ellos o a su área.
- Ajustes administrativos solo pueden ser modificados por `ADMIN`.
- Las aprobaciones reservadas `APROBACION_GERENCIA_CONVERSION`, `DESCUENTO_APROBADO` y `FECHA_ENTREGA_APROBADA` solo pueden ser registradas o modificadas por `ADMIN`.

## Reglas obligatorias de negocio

- Convertir oportunidad a proyecto requiere aprobación confirmada de Gerencia.
- La conversión requiere número de OC, fecha de OC y plazo de pago.
- La OC debe adjuntarse al proyecto antes de cerrarlo/cobrarlo.
- Todo descuento mayor a 0% requiere aprobación confirmada de Gerencia.
- Toda fecha de entrega comprometida requiere aprobación confirmada de Gerencia.
- Cerrar/cobrar requiere factura, fecha de factura, fecha de cobro y monto cobrado.
- Para proyectos en ARS, cerrar/cobrar requiere tipo de cambio manual al momento del cobro.

## Revisión funcional preproducción

- Ingresar como `admin@hts.local` y registrar aprobación de conversión desde una oportunidad.
- Convertir una oportunidad ganada a proyecto desde el diálogo, cargando OC y adjunto.
- Ingresar como `ingenieria@hts.local` o `comex@hts.local` y resolver/devolver una solicitud asignada.
- Verificar que `/reportes` muestre pendientes de cobro, OC incompletas, fechas vencidas y solicitudes vencidas.
- Verificar que `/reportes` muestre aging de cobro por tramos y permita descargar CSV.
- Verificar que `/admin/ajustes` permita crear área interna y rol de contacto sin usar prompts del navegador.

## Pendientes no bloqueantes

- Integración real con Google Drive.
- Decidir si el tipo de cambio seguirá manual o se automatizará.
- Exportación XLSX de reportes operativos si gerencia la requiere además de CSV.
- Reportes gerenciales adicionales por vendedor, cliente, línea de solución y aging de cobro por tramo.
