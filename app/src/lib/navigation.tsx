import type { LucideIcon } from 'lucide-react';
import { BarChart3, Bell, BriefcaseBusiness, ClipboardCheck, ClipboardList, History, LayoutDashboard, Settings, Shield, Target, TrendingUp, Users } from 'lucide-react';

export type CrmRouteId =
  | 'dashboard'
  | 'contacts'
  | 'pipeline'
  | 'projects'
  | 'internal-tasks'
  | 'notifications'
  | 'operational-reports'
  | 'sales-projections'
  | 'activities'
  | 'admin-dashboard'
  | 'admin-users'
  | 'admin-settings'
  | 'admin-audit';

export interface CrmRouteDefinition {
  id: CrmRouteId;
  path: string;
  label: string;
  title: string;
  shortcut: string;
  icon: LucideIcon;
  section?: 'crm' | 'admin';
}

export const crmRoutes: CrmRouteDefinition[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    title: 'Dashboard comercial',
    shortcut: 'DB',
    icon: LayoutDashboard,
    section: 'crm',
  },
  {
    id: 'contacts',
    path: '/contactos',
    label: 'Contactos',
    title: 'Base de contactos',
    shortcut: 'CT',
    icon: Users,
    section: 'crm',
  },
  {
    id: 'pipeline',
    path: '/pipeline',
    label: 'Pipeline',
    title: 'Pipeline de ventas',
    shortcut: 'PL',
    icon: Target,
    section: 'crm',
  },
  {
    id: 'projects',
    path: '/proyectos',
    label: 'Proyectos',
    title: 'Proyectos y entregas',
    shortcut: 'PY',
    icon: BriefcaseBusiness,
    section: 'crm',
  },
  {
    id: 'internal-tasks',
    path: '/solicitudes',
    label: 'Solicitudes',
    title: 'Solicitudes internas',
    shortcut: 'SI',
    icon: ClipboardCheck,
    section: 'crm',
  },
  {
    id: 'notifications',
    path: '/alertas',
    label: 'Alertas',
    title: 'Centro de alertas',
    shortcut: 'AL',
    icon: Bell,
    section: 'crm',
  },
  {
    id: 'operational-reports',
    path: '/reportes',
    label: 'Reportes',
    title: 'Reportes operativos',
    shortcut: 'RO',
    icon: BarChart3,
    section: 'crm',
  },
  {
    id: 'sales-projections',
    path: '/proyeccion',
    label: 'Proyección',
    title: 'Proyección anual',
    shortcut: 'PR',
    icon: TrendingUp,
    section: 'crm',
  },
  {
    id: 'activities',
    path: '/actividades',
    label: 'Actividades',
    title: 'Historial de actividades',
    shortcut: 'AC',
    icon: History,
    section: 'crm',
  },
  {
    id: 'admin-dashboard',
    path: '/admin/dashboard',
    label: 'Estadísticas',
    title: 'Dashboard administrativo',
    shortcut: 'AE',
    icon: BarChart3,
    section: 'admin',
  },
  {
    id: 'admin-users',
    path: '/admin/usuarios',
    label: 'Usuarios',
    title: 'Administración de usuarios',
    shortcut: 'AU',
    icon: Shield,
    section: 'admin',
  },
  {
    id: 'admin-settings',
    path: '/admin/ajustes',
    label: 'Ajustes',
    title: 'Ajustes del CRM',
    shortcut: 'AJ',
    icon: Settings,
    section: 'admin',
  },
  {
    id: 'admin-audit',
    path: '/admin/auditoria',
    label: 'Auditoría',
    title: 'Auditoría de cambios',
    shortcut: 'AD',
    icon: ClipboardList,
    section: 'admin',
  },
];

export const primaryRoutes = crmRoutes.filter((route) => route.section !== 'admin');
export const adminRoutes = crmRoutes.filter((route) => route.section === 'admin');

export function getRouteByPath(pathname: string) {
  if (pathname.startsWith('/admin/dashboard')) {
    return crmRoutes.find((route) => route.id === 'admin-dashboard') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/crm/contactos')) {
    return crmRoutes.find((route) => route.id === 'contacts') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/admin/usuarios')) {
    return crmRoutes.find((route) => route.id === 'admin-users') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/admin/ajustes')) {
    return crmRoutes.find((route) => route.id === 'admin-settings') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/admin/auditoria')) {
    return crmRoutes.find((route) => route.id === 'admin-audit') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/contactos/') || pathname.startsWith('/empresas/')) {
    return crmRoutes.find((route) => route.id === 'contacts') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/oportunidades/')) {
    return crmRoutes.find((route) => route.id === 'pipeline') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/proyectos')) {
    return crmRoutes.find((route) => route.id === 'projects') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/solicitudes')) {
    return crmRoutes.find((route) => route.id === 'internal-tasks') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/alertas')) {
    return crmRoutes.find((route) => route.id === 'notifications') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/reportes')) {
    return crmRoutes.find((route) => route.id === 'operational-reports') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/proyeccion')) {
    return crmRoutes.find((route) => route.id === 'sales-projections') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/actividades/')) {
    return crmRoutes.find((route) => route.id === 'activities') ?? crmRoutes[0];
  }

  return crmRoutes.find((route) => route.path === pathname) ?? crmRoutes[0];
}
