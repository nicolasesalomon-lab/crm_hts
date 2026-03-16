# Arquitectura de CRM HTS

## Objetivo

CRM HTS es una SPA frontend que simula un tablero comercial para gestión de leads, oportunidades y actividades. Su propósito actual es servir como demo navegable o base para una implementación posterior con backend.

## Stack

- React 19
- TypeScript
- Vite 7
- Tailwind CSS 3
- shadcn/ui + Radix UI
- Recharts para visualizaciones
- Lucide React para iconografía

## Módulos principales

### Shell de aplicación

- `app/src/main.tsx` monta React.
- `app/src/App.tsx` delega todo en `Layout`.
- `app/src/components/Layout.tsx` controla:
  - navegación lateral
  - header principal
  - selección de vista activa
  - menú mobile con `Sheet`

La navegación es local, manejada con `useState`. No hay router.

### Dashboard

Ubicación: `app/src/components/dashboard/`

Responsabilidades:

- mostrar KPIs comerciales
- presentar gráficos de pipeline y segmentos
- listar próximas acciones
- exhibir SOP comercial

La información se alimenta desde `metricasData`, `pipelineData` y constantes relacionadas en `app/src/data/crmData.ts`.

### Contactos

Ubicación: `app/src/components/contacts/ContactsView.tsx`

Responsabilidades:

- búsqueda por texto
- filtro por estado
- filtro por prioridad
- visualización tabular de empresa, contacto, scoring y oportunidad

Las acciones del menú contextual son placeholders de interfaz.

### Pipeline

Ubicación: `app/src/components/pipeline/PipelineView.tsx`

Responsabilidades:

- agrupar oportunidades por etapa del embudo
- resumir valor total y ponderado por columna
- visualizar vencimientos de próxima acción
- filtrar por prioridad

El pipeline se deriva desde `contactosData`; no es una fuente independiente.

### Actividades

Ubicación: `app/src/components/activities/ActivitiesView.tsx`

Responsabilidades:

- búsqueda por texto
- filtro por tipo de actividad
- tabla de historial comercial
- tarjetas de resumen semanal

Los cálculos se realizan en el cliente a partir de `actividadesData`.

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
crmData.ts
  ├── contactosData
  ├── actividadesData
  ├── pipelineData      (derivado de contactosData)
  └── metricasData      (derivado de contactosData + pipelineData)

Views
  ├── DashboardView
  ├── ContactsView
  ├── PipelineView
  └── ActivitiesView
```

Todo el estado persistente actual está en archivos TypeScript. Las vistas solo manejan estado de UI local para filtros y navegación.

## Decisiones actuales

- Sin `react-router`: una sola pantalla con navegación local.
- Sin store global: el volumen de estado actual no lo requiere.
- Sin capa de servicios: no existe integración API todavía.
- Componentes UI reutilizables centralizados en `app/src/components/ui/`.

## Puntos de extensión recomendados

### 1. Reemplazar mocks por API

- mover datos desde `crmData.ts` a una capa `services/`
- definir fetchers por recurso: contactos, actividades, oportunidades
- desacoplar métricas en selectors o endpoints dedicados

### 2. Agregar enrutado

- migrar vistas a rutas separadas
- preservar layout como shell compartido
- permitir deep links y navegación directa

### 3. Persistencia y formularios reales

- conectar acciones de crear/editar/eliminar
- validar formularios con `react-hook-form` + `zod`
- reflejar cambios en estado remoto o cache local

### 4. Corregir codificación

Hay cadenas con caracteres mal codificados en varios archivos (`GestiÃ³n`, `NicolÃ¡s`, etc.). Antes de producción conviene normalizar todo a UTF-8.

## Riesgos técnicos actuales

- Dependencia total de datos estáticos.
- Fechas calculadas con `new Date()` en cliente, lo que hace variar algunos indicadores con el tiempo.
- No hay tests automáticos.
- No hay control de errores porque no existe capa asíncrona aún.
