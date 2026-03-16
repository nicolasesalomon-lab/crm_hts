# CRM HTS

Demo frontend de un CRM comercial orientado a seguimiento de contactos, actividades y pipeline de ventas para HTS.

El proyecto vive dentro de `app/` y está construido con React 19, TypeScript, Vite y Tailwind CSS. Actualmente funciona como una SPA con datos mockeados en memoria: no tiene backend, autenticación ni persistencia.

## Estado actual

- Dashboard con métricas, gráficos y tabla de próximas acciones.
- Vista de contactos con búsqueda y filtros por estado y prioridad.
- Vista de pipeline en formato kanban con agrupación por etapa comercial.
- Vista de actividades con filtro por tipo y resumen de actividad reciente.
- Datos de ejemplo definidos en código en `app/src/data/crmData.ts`.

## Estructura del repositorio

```text
CRM_HTS/
├── app/                  # Aplicación frontend Vite + React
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
cd app
npm install
npm run dev
```

La app queda disponible por defecto en `http://localhost:5173`.

## Scripts útiles

Dentro de `app/`:

```bash
npm run dev      # servidor de desarrollo
npm run build    # build de producción
npm run preview  # servir build local
npm run lint     # lint del proyecto
```

## Arquitectura resumida

- `app/src/App.tsx`: punto de entrada de la app.
- `app/src/components/Layout.tsx`: shell principal, navegación y renderizado de vistas.
- `app/src/components/dashboard/*`: métricas, gráficos y reglas SOP.
- `app/src/components/contacts/*`: tabla y filtros de contactos.
- `app/src/components/pipeline/*`: pipeline comercial tipo kanban.
- `app/src/components/activities/*`: historial de actividades y resumen.
- `app/src/data/crmData.ts`: dataset mock, métricas derivadas y configuraciones visuales.
- `app/src/types/crm.ts`: tipos del dominio comercial.

## Limitaciones conocidas

- Sin backend ni base de datos.
- Sin login, roles o permisos.
- Las acciones de editar/eliminar/ver detalle todavía son de UI y no persisten cambios.
- Parte del contenido de texto presenta problemas de codificación de caracteres heredados del origen de los archivos.

## Documentación adicional

- `docs/arquitectura.md`: descripción técnica de módulos, flujo de datos y puntos de extensión.
- `app/README.md`: guía técnica específica del frontend.
