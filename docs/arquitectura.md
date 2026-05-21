# Arquitectura de CRM HTS

## Objetivo

CRM HTS es una aplicación web para gestión de leads, oportunidades y actividades. Hoy combina un frontend SPA y un backend propio: autenticación, roles y CRUD comercial ya viven en la API.

## Stack

- React 19
- TypeScript
- Vite 7
- Fastify 5
- Prisma
- PostgreSQL
- Tailwind CSS 3
- shadcn/ui + Radix UI
- Recharts para visualizaciones
- Lucide React para iconografía

## Módulos principales

### Shell de aplicación

- `app/src/main.tsx` monta React.
- `app/src/App.tsx` declara la redirección inicial y las rutas por vista.
- `app/src/components/Layout.tsx` controla:
  - navegación lateral y superior basada en `primaryRoutes` y `adminRoutes`
  - sincronización de la vista activa con `location.pathname`
  - estado de sidebar colapsable persistido en `localStorage`
  - header compartido y render del `Outlet`
  - menú mobile con `Sheet`
- `app/src/components/ViewToolbar.tsx` estandariza la cabecera de las vistas operativas:
  - título y resumen breve
  - búsqueda
  - filtros rápidos
  - acciones primarias
- `app/src/components/RemoteStateAlert.tsx` concentra loading, mutación y error remoto visible.
- `app/src/lib/auth.tsx` maneja sesión JWT, usuario autenticado y capacidades por rol.
- `app/src/components/auth/LoginView.tsx` y `app/src/components/auth/PasswordResetView.tsx` resuelven acceso y recuperación de contraseña.

La navegación ahora está resuelta con `react-router-dom`. Ya no depende de `useState` local.

### Dashboard

Ubicación: `app/src/components/dashboard/`

Responsabilidades:

- mostrar KPIs comerciales
- presentar gráficos de pipeline y segmentos
- listar próximas acciones
- exhibir SOP comercial
- ocultar bloques secundarios cuando no aportan dato útil

La información se alimenta desde fetches a la API y selectors de cliente, con normalización y sincronización en `app/src/lib/crm-store.tsx`.

### CRM de contactos

Ubicación: `app/src/components/crm/ContactKanbanView.tsx`

Responsabilidades:

- agrupar contactos por etapa comercial de contacto
- permitir búsqueda por texto y filtros por empresa/responsable
- mover contactos entre etapas vía drag and drop o botones rápidos
- mantener un layout denso con columnas compactas y estados vacíos bajos

### Contactos

Ubicación: `app/src/components/contacts/ContactsView.tsx`

Responsabilidades:

- búsqueda por texto
- filtros por tipo, estado de relación, potencial y prioridad
- vistas rápidas por query params
- visualización tabular por empresa, contacto principal, scoring y gestión comercial
- paginación de empresas

Las acciones del menú contextual respetan el rol autenticado y disparan mutaciones remotas.

### Pipeline

Ubicación: `app/src/components/pipeline/PipelineView.tsx`

Responsabilidades:

- agrupar oportunidades por etapa del embudo
- resumir valor total y ponderado por columna
- visualizar vencimientos de próxima acción
- filtrar por prioridad

Esta vista es el pipeline de oportunidades. El kanban de contactos vive separado en `/crm/contactos`.

El pipeline se deriva desde `opportunities`; no es una fuente independiente.

### Actividades

Ubicación: `app/src/components/activities/ActivitiesView.tsx`

Responsabilidades:

- búsqueda por texto
- filtro por tipo de interacción
- filtro por vínculo con oportunidad
- tabla o cards de historial comercial según breakpoint
- tarjetas de resumen semanal compactas
- estado vacío compacto para no reservar altura excesiva

Los cálculos comerciales siguen realizándose en el cliente a partir de los recursos obtenidos desde la API.

## Patrones de interfaz y densidad

- El shell compartido busca mostrar más contenido útil en el primer pliegue.
- El copy descriptivo se mantiene corto; los resúmenes largos o redundantes se evitan.
- `ViewToolbar.tsx` concentra título, resumen, búsqueda, filtros y CTA para no repetir estructuras distintas por vista.
- Los estados vacíos y paneles secundarios no deberían reservar altura grande cuando no hay datos.
- Cuando se tocan spacing, composición o densidad, conviene validar desktop y mobile con Playwright sobre las vistas principales.

## Modelo de datos

El dominio está tipado en `app/src/types/crm.ts`.

Entidades principales:

- `Contacto`
- `Actividad`
- `PipelineItem`
- `MetricasCRM`

Catálogos tipados:

- `EstadoLead`
- `Prioridad`
- `SegmentoIndustria`
- `LineaSolucionHTS`
- `CanalContacto`
- `TipoActividad`

## Flujo de datos

```text
crm-store.tsx
  ├── fetch y normalización inicial
  ├── derivación de companies, pipeline y metrics
  ├── sincronización remota contra la API
  └── CRUD de contactos, actividades y oportunidades

crmData.ts
  ├── dataset mock heredado de referencia
  ├── mapas visuales de estado y prioridad
  └── reglas SOP usadas por dashboard

api/
  ├── auth            → login, sesión actual y password reset
  ├── users           → administración de usuarios
  ├── companies       → CRUD backend
  ├── contacts        → CRUD backend
  ├── opportunities   → CRUD backend
  ├── activities      → CRUD backend
  └── prisma/import-contacts.ts → importación masiva desde Excel/CSV/TSV

Views (rutas)
  ├── `/dashboard`        → DashboardView
  ├── `/crm/contactos`    → ContactKanbanView
  ├── `/contactos`        → ContactsView
  ├── `/contactos/:id`    → ContactDetailView
  ├── `/empresas/:companyName` → CompanyDetailView
  ├── `/pipeline`         → PipelineView
  ├── `/oportunidades/:opportunityId` → OpportunityDetailView
  ├── `/actividades`      → ActivitiesView
  ├── `/actividades/:id`  → ActivityDetailView
  └── `/admin/*`          → vistas administrativas
```

El estado comercial visible actual vive en el store del frontend y se sincroniza con la API. La autenticación, los roles, la persistencia de dominio y los tokens de recuperación de contraseña corren en backend. Los filtros principales de contactos, pipeline y actividades se sincronizan con query params para permitir deep links.

## Decisiones actuales

- Con `react-router-dom`: una ruta por vista y shell compartido.
- Con store global remoto: el estado comercial se centraliza en `crm-store.tsx` y refresca desde la API.
- Con auth remota: la sesión se resuelve contra la API con JWT y roles `ADMIN`, `USER`, `READ_ONLY`.
- Con password reset de un solo uso: la API genera token temporal, lo invalida al usarlo y puede enviarlo por SMTP si está configurado.
- Con backend modular: la API expone CRUD de dominio y administración básica de usuarios.
- Componentes UI reutilizables centralizados en `app/src/components/ui/`.
- Con shell y toolbars compartidos: se prioriza densidad útil y consistencia visual entre vistas.

## Recuperación de contraseña

Backend:

- `PasswordResetToken` en Prisma, asociado a `User`
- expiración de 1 hora
- invalidación de tokens previos al generar uno nuevo
- invalidación del token consumido al confirmar nueva contraseña
- auditoría de request y confirmación

SMTP:

- variables definidas en `api/.env.example`
- si `SMTP_HOST` y credenciales existen, el backend envía correo real
- si SMTP no está configurado y el entorno no es producción, el endpoint devuelve `resetUrl` para desarrollo local

Frontend:

- `LoginView` enlaza a `/reset-password`
- `PasswordResetView` soporta modo request y modo confirm por query param `token`
- validaciones básicas: email válido, mínimo 8 caracteres y confirmación coincidente

## Importación masiva

Backend:

- script `api/prisma/import-contacts.ts`
- soporta `.xlsx`, `.xls`, `.csv` y `.tsv`
- crea o actualiza `Company` y `Contact`
- deduplica por `empresa + email`, con fallback a `empresa + nombre completo`
- asigna `Contact.stage` a la etapa inicial del kanban, visible como `Potenciales`

Comando:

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
- metadatos restantes → `Contact.notes`

## Puntos de extensión recomendados

### 1. Endurecer la capa remota

- extraer fetchers y mutaciones desde `crm-store.tsx` a `services/`
- sumar manejo de errores, retries y loading states más ricos
- desacoplar métricas en selectors compartidos o endpoints dedicados

### 2. Profundizar el routing

- modelar tabs o filtros avanzados en search params
- profundizar acciones contextuales y navegación lateral entre detalles
- agregar breadcrumbs y acciones contextuales por ruta

### 3. Persistencia y formularios remotos

- endurecer validación de payloads en cliente y servidor
- mejorar feedback optimista o cache local de mutaciones
- desacoplar formularios de la store cuando el dominio crezca

## Riesgos técnicos actuales

- Parte de los cálculos sigue en cliente y puede diferir del backend si evoluciona el modelo.
- Fechas calculadas con `new Date()` en cliente, lo que hace variar algunos indicadores con el tiempo.
- No hay tests automáticos.
- La capa frontend ya maneja estados remotos visibles, pero todavía sin cobertura automática de regresión visual.
- El envío SMTP depende de variables de entorno que hoy no están cargadas en `api/.env`.
