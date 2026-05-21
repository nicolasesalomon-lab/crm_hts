# CRM HTS

Demo frontend de un CRM comercial orientado a seguimiento de contactos, actividades y pipeline de ventas para HTS.

El proyecto vive en un monorepo simple con `app/` y `api/`. El frontend está construido con React 19, TypeScript, Vite y Tailwind CSS; el backend usa Fastify + Prisma + PostgreSQL. La autenticación, los roles y el CRUD comercial ya corren contra la API propia.

## Estado actual

- Dashboard con métricas compactas, accesos directos, gráficos y tabla de próximas acciones.
- Vista `CRM Kanban` en `/crm/contactos` para seguimiento de contactos por etapa.
- Vista de contactos con tabla por empresa, filtros enlazables y paginación.
- Vista de pipeline comercial con agrupación por etapa, score y próxima acción.
- Vista de actividades con filtros por tipo/vínculo y resumen operativo compacto.
- CRUD remoto de empresas, contactos, actividades y oportunidades.
- Shell frontend compartido con header, sidebar y toolbars compactos para priorizar contenido visible.
- Store frontend sincronizado con la API en `app/src/lib/crm-store.tsx`.
- API propia en `api/` con login email+contraseña, RBAC y CRUD base de empresas, contactos, oportunidades y actividades.
- Recuperación de contraseña con tokens de un solo uso y envío SMTP opcional.
- Mailing SMTP para notificar a usuarios cuando se les asigna una solicitud interna.
- Importador inicial de contactos desde Excel/CSV/TSV para altas masivas.

## Estructura del repositorio

```text
CRM_HTS/
├── app/                  # Aplicación frontend Vite + React
├── api/                  # API Fastify + Prisma + PostgreSQL
├── docs/                 # Documentación técnica
├── .gitignore
└── README.md
```

## Requisitos

- Node.js 20+ recomendado
- npm 10+ o superior

## Puesta en marcha

Desde la raíz del repositorio:

```bash
./scripts/start-web.sh --mode dev --access lan
```

La app queda disponible por defecto en `http://localhost:5173` y la API en `http://localhost:4000`.

Si preferís levantar cada parte manualmente:

```bash
cd api && npm install
cd ../app && npm install
```

## Scripts útiles

Dentro de `app/`:

```bash
npm run dev      # servidor de desarrollo
npm run build    # build de producción
npm run preview  # servir build local
npm run lint     # lint del proyecto
```

## Arquitectura resumida

- `app/src/App.tsx`: declara rutas por vista, redirecciones y fallback.
- `app/src/components/Layout.tsx`: shell persistente con sidebar, header, navegación superior y `Outlet`.
- `app/src/components/ViewToolbar.tsx`: patrón compartido para cabeceras de vista, búsqueda, filtros y acciones.
- `app/src/components/RemoteStateAlert.tsx`: feedback remoto común para loading, mutaciones y error.
- `app/src/lib/navigation.tsx`: metadatos únicos de navegación, paths y títulos.
- `app/src/components/dashboard/*`: métricas, gráficos y reglas SOP.
- `app/src/components/crm/*`: kanban de contactos por etapa.
- `app/src/components/contacts/*`: tabla y filtros sincronizados con query params.
- `app/src/components/pipeline/*`: pipeline comercial y detalle de oportunidades.
- `app/src/components/activities/*`: historial y resumen con filtros enlazables.
- `app/src/lib/search-params.ts`: helpers para leer y escribir estado de UI en la URL.
- `app/src/data/crmData.ts`: datos mock heredados y configuraciones visuales reutilizadas.

## Mailing y SMTP

El backend usa la misma configuración SMTP para recuperación de contraseña y avisos de asignación de solicitudes internas.

Password reset expone:

- `POST /api/auth/password-reset/request`
- `GET /api/auth/password-reset/validate?token=...`
- `POST /api/auth/password-reset/confirm`

Las solicitudes internas envían correo cuando se crean o reasignan a un usuario/área. Si se asignan a un área, se notifica a cada usuario activo de esa área con rol operativo o administrador.

Variables SMTP disponibles en `api/.env.example`:

- `APP_BASE_URL`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_STARTTLS`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM_EMAIL`
- `SMTP_FROM_NAME`

Hoy `api/.env` no trae esas variables completas, así que dejé el template listo para que Nicolás lo complete. Mientras SMTP no esté configurado, en desarrollo el backend devuelve un `resetUrl` usable para cerrar el flujo de recuperación sin mail real y omite el envío de avisos de tareas.

## Importación de contactos

El backend incluye un importador CLI en [import-contacts.ts](/home/nico/web_projects/crm_hts/api/prisma/import-contacts.ts) para cargar `.xlsx`, `.xls`, `.csv` o `.tsv` al CRM.

Uso:

```bash
cd api
npm run import:contacts -- /ruta/al/archivo.xlsx
```

Mapeo inicial:

- `Empresa` → `Company.name`
- `Rubro` → `Company.segment`
- `Localidad` → `Company.city`
- `Nombre + Apellido` → `Contact.fullName`
- `Email` → `Contact.email`
- `DDI + DDN + Tel.` → `Contact.phone`
- `Linkedin`, `Mailing`, `Calle`, `Provincia`, `Pais`, `Web` → `Contact.notes`

Reglas actuales:

- crea o actualiza empresas
- crea o actualiza contactos
- deduplica por `empresa + email`, o por `empresa + nombre completo` si no hay email
- los contactos ingresan en la etapa inicial visible como `Potenciales`

## Limitaciones conocidas

- No hay sincronización multiusuario en tiempo real.
- No hay gestión avanzada de sesiones ni refresh token.
- Parte de la documentación heredada todavía puede mencionar estados anteriores del proyecto.

## Documentación adicional

- `docs/arquitectura.md`: descripción técnica de módulos, flujo de datos y puntos de extensión.
- `docs/plan-integral-crm.md`: plan funcional y técnico del CRM centrado en oportunidades.
- `docs/reglas-operativas-crm.md`: reglas de operación para oportunidades, proyectos, actividades, solicitudes, alertas y proyección.
- `docs/checklist-operacion-produccion.md`: checklist de validación, variables críticas y pendientes de negocio antes de producción.
- `app/README.md`: guía técnica específica del frontend.
