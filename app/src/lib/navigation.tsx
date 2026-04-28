import type { LucideIcon } from 'lucide-react';
import { BarChart3, ClipboardList, History, LayoutDashboard, PanelsTopLeft, Shield, Target, Users } from 'lucide-react';

export type CrmRouteId =
  | 'dashboard'
  | 'contact-kanban'
  | 'contacts'
  | 'pipeline'
  | 'activities'
  | 'admin-dashboard'
  | 'admin-users'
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
    id: 'contact-kanban',
    path: '/crm/contactos',
    label: 'CRM Kanban',
    title: 'CRM de contactos',
    shortcut: 'CK',
    icon: PanelsTopLeft,
    section: 'crm',
  },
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
    return crmRoutes.find((route) => route.id === 'contact-kanban') ?? crmRoutes[0];
  }

  if (pathname.startsWith('/admin/usuarios')) {
    return crmRoutes.find((route) => route.id === 'admin-users') ?? crmRoutes[0];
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

  if (pathname.startsWith('/actividades/')) {
    return crmRoutes.find((route) => route.id === 'activities') ?? crmRoutes[0];
  }

  return crmRoutes.find((route) => route.path === pathname) ?? crmRoutes[0];
}
