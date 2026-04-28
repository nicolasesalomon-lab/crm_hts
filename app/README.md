# CRM HTS Frontend

Aplicación frontend del CRM HTS. Está construida como una SPA con React + TypeScript y consume autenticación y datos comerciales desde la API propia del proyecto.

## Stack

- React 19
- TypeScript
- Vite
- react-router-dom 7
- Tailwind CSS
- shadcn/ui + Radix UI
- Recharts
- Lucide React

## Scripts

```bash
npm install
npm run dev
npm run build
npm run preview
npm run lint
```

## Vistas disponibles

### Dashboard

- resumen comercial con KPIs y accesos directos
- gráficos por etapa y segmento
- foco operativo, próximas acciones y reglas CRM
- layout compacto para priorizar contenido above-the-fold

### CRM de contactos

- ruta `/crm/contactos`
- kanban por etapa de contacto
- búsqueda por contacto, empresa o cargo
- filtros por empresa y responsable
- movimiento entre columnas por drag and drop o acciones rápidas

### Contactos

- listado tabular por empresa
- búsqueda por empresa, contacto, industria o solución
- filtros por tipo, relación, potencial y prioridad
- vistas rápidas, paginación y deep links por query params

### Pipeline

- pipeline de oportunidades por etapa comercial
- filtros enlazables desde dashboard y contactos
- detalle de oportunidad, score, monto y próxima acción

### Actividades

- historial de interacciones comerciales
- filtro por tipo de actividad y vínculo con oportunidad
- resumen semanal y próximos seguimientos
- estado vacío compacto para no reservar altura innecesaria

### Auth

- login con email + contraseña
- recuperación de contraseña desde `/reset-password`
- validación de token de un solo uso
- confirmación de nueva contraseña con validaciones básicas

## Estructura relevante

```text
app/
├── src/
│   ├── components/
│   │   ├── activities/
│   │   ├── contacts/
│   │   ├── dashboard/
│   │   ├── pipeline/
│   │   └── ui/
│   ├── data/
│   ├── lib/
│   ├── types/
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
└── vite.config.ts
```

## Fuente de datos actual

El estado de trabajo vive en `src/lib/crm-store.tsx` y se sincroniza con la API backend.

Eso incluye:

- fetch de empresas, contactos, actividades y oportunidades
- pipeline derivado en cliente
- métricas derivadas en cliente
- reglas visuales para badges y prioridades
- sesión autenticada por JWT
- CRUD remoto de contactos, actividades y oportunidades

## Patrones de interfaz compartidos

- `components/Layout.tsx` define el shell persistente: sidebar colapsable, header con navegación superior y contenedor principal.
- `components/ViewToolbar.tsx` unifica título, resumen, búsqueda, filtros y acciones en dashboard, contactos, actividades y CRM kanban.
- `components/RemoteStateAlert.tsx` centraliza feedback remoto visible para carga inicial, mutaciones y errores.
- La interfaz prioriza densidad útil: menos copy explicativo, resúmenes inline, panels secundarios más bajos y estados vacíos compactos.

## Limitaciones

- no hay sincronización remota multiusuario
- no hay refresh token ni gestión avanzada de sesión
- parte de la documentación heredada todavía puede referirse a estados anteriores

## Navegación y estado de UI

- `App.tsx` define las rutas principales `/dashboard`, `/crm/contactos`, `/contactos`, `/pipeline` y `/actividades`
- también resuelve detalle y administración en `/contactos/:id`, `/empresas/:companyName`, `/oportunidades/:opportunityId`, `/actividades/:id` y `/admin/*`
- `components/Layout.tsx` mantiene el shell compartido y resuelve la vista activa desde la URL
- `lib/navigation.tsx` centraliza `primaryRoutes`, `adminRoutes`, labels, paths, títulos e iconos
- `lib/search-params.ts` permite sincronizar filtros simples con query params
- `ContactsView`, `PipelineView`, `ActivitiesView` y `ContactKanbanView` soportan deep links con filtros activos

## QA visual

- Para cambios de spacing, layout o densidad visual conviene validar al menos `Dashboard`, `Contactos`, `Actividades` y `CRM Kanban`.
- La revisión manual reciente se hizo en desktop y mobile usando Playwright para confirmar que el recorte de whitespace no afectara legibilidad ni acciones.

## Próximos pasos sugeridos

1. Agregar tests visuales o de interacción sobre las vistas de mayor densidad.
2. Mover cálculos derivados sensibles al backend o a una capa de servicios compartida.
3. Refinar estados vacíos y condicionales para vistas con poco dato real.
4. Agregar tests de componentes, auth y dominio.
