# CRM HTS Frontend

Aplicación frontend del demo CRM HTS. Está construida como una SPA con React + TypeScript y utiliza datos mockeados para representar el flujo comercial.

## Stack

- React 19
- TypeScript
- Vite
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

- métricas principales del funnel
- valor total y ponderado del pipeline
- acciones vencidas
- gráficos por etapa y segmento
- tabla de próximas acciones
- bloque SOP comercial

### Contactos

- listado tabular de contactos
- búsqueda por empresa, contacto, email o segmento
- filtros por estado y prioridad
- acceso rápido a email y teléfono

### Pipeline

- tablero kanban por estado comercial
- tarjetas con valor potencial, ponderado, score y vencimiento
- filtro por prioridad

### Actividades

- historial de interacciones comerciales
- filtro por tipo de actividad
- resumen semanal y próximos seguimientos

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
│   ├── hooks/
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

Toda la información se define en `src/data/crmData.ts`.

Ese archivo contiene:

- contactos de ejemplo
- actividades de ejemplo
- pipeline derivado
- métricas derivadas
- reglas visuales para badges y prioridades

## Limitaciones

- no hay backend
- no hay persistencia
- no hay formularios conectados
- los menús de acción son demostrativos
- parte del texto tiene problemas de codificación UTF-8 heredados

## Próximos pasos sugeridos

1. Extraer datos a una API.
2. Incorporar rutas por vista.
3. Conectar formularios de alta/edición.
4. Agregar tests de componentes y de dominio.
