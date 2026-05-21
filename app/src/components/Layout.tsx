import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { getRoleLabel, useAuth } from '@/lib/auth';
import type { AppTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { adminRoutes, getRouteByPath, primaryRoutes } from '@/lib/navigation';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Factory,
  LogOut,
  Menu,
  MoonStar,
  SunMedium,
} from 'lucide-react';

interface SidebarProps {
  pathname: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}

const themeOptions: Array<{
  id: AppTheme;
  label: string;
  icon: typeof SunMedium;
  previewClassName: string;
}> = [
  {
    id: 'light',
    label: 'HTS claro',
    icon: SunMedium,
    previewClassName: 'from-white via-sky-100 to-[#00619D]',
  },
  {
    id: 'dark',
    label: 'Noche técnica',
    icon: MoonStar,
    previewClassName: 'from-[#003657] via-[#00619D] to-[#489ED3]',
  },
  {
    id: 'cyberpunk',
    label: 'Planta',
    icon: Factory,
    previewClassName: 'from-[#003657] via-[#61CE70] to-[#A9C9DD]',
  },
];

function ThemeSelector({ collapsed = false }: { collapsed?: boolean }) {
  const { theme, setTheme } = useTheme();
  const activeTheme = (theme as AppTheme | undefined) ?? 'light';

  if (collapsed) {
    return (
      <div className="mt-3 space-y-1.5">
        {themeOptions.map((option) => {
          const Icon = option.icon;
          const isActive = activeTheme === option.id;

          return (
            <button
              key={option.id}
              type="button"
              title={option.label}
              aria-label={`Activar tema ${option.label}`}
              aria-pressed={isActive}
              onClick={() => setTheme(option.id)}
              className={cn(
                'flex h-8 w-full items-center justify-center rounded-lg border transition-all',
                isActive
                  ? 'border-sidebar-primary/50 bg-sidebar-primary text-sidebar-primary-foreground shadow-sm'
                  : 'border-sidebar-border/60 bg-sidebar-accent/40 text-sidebar-foreground/70 hover:border-sidebar-primary/30 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground'
              )}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-2xl border border-sidebar-border/70 bg-sidebar-accent/45 p-3">
      <p className="crm-kicker text-sidebar-foreground/55">Apariencia</p>
      <div className="mt-2.5 space-y-2">
        {themeOptions.map((option) => {
          const Icon = option.icon;
          const isActive = activeTheme === option.id;

          return (
            <button
              key={option.id}
              type="button"
              aria-label={`Activar tema ${option.label}`}
              aria-pressed={isActive}
              onClick={() => setTheme(option.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all',
                isActive
                  ? 'border-sidebar-primary/40 bg-sidebar text-sidebar-foreground shadow-sm'
                  : 'border-sidebar-border/60 bg-sidebar-accent/30 text-sidebar-foreground hover:border-sidebar-primary/30 hover:bg-sidebar-accent/65'
              )}
            >
              <div
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
                  isActive
                    ? 'border-sidebar-primary/40 bg-sidebar-primary text-sidebar-primary-foreground'
                    : 'border-sidebar-border/70 bg-sidebar text-sidebar-foreground/70'
                )}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{option.label}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div
                  className={cn(
                    'h-5 w-10 rounded-full border border-white/10 bg-gradient-to-r',
                    option.previewClassName
                  )}
                />
                {isActive ? (
                  <span className="rounded-full bg-sidebar-primary px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-primary-foreground">
                    Activo
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Sidebar({ pathname, collapsed = false, onToggleCollapse, onNavigate }: SidebarProps) {
  const { user, logout, isAdmin, isReadOnly } = useAuth();

  return (
    <div className="hts-sidebar flex h-full min-h-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className={cn('border-b border-sidebar-border', collapsed ? 'px-1.5 pb-2 pt-2' : 'px-3 pb-3 pt-3.5 sm:px-4')}>
        <div
          className={cn(
            'border border-sidebar-border/80 bg-sidebar-accent/40 shadow-[0_18px_42px_-30px_rgba(0,0,0,0.55)]',
            collapsed ? 'rounded-xl p-1.5' : 'rounded-[1.45rem] p-3'
          )}
        >
          <div className={cn('flex items-start gap-3', collapsed ? 'justify-center' : 'justify-between')}>
            <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
              <div
                className={cn(
                  'hts-logo-tile flex items-center justify-center rounded-xl px-2',
                  collapsed ? 'h-9 w-9 rounded-lg px-1' : 'h-11 w-[4.8rem]'
                )}
              >
                <img src="/brand/logo-hts.webp" alt="HTS" className={cn('relative z-10 w-full object-contain', collapsed ? 'h-5' : 'h-7')} />
              </div>
              {!collapsed ? (
                <div>
                  <p className="crm-kicker text-sidebar-foreground/55">CRM comercial</p>
                  <h1 className="font-display text-xl font-semibold leading-tight">HTS</h1>
                  <p className="text-xs text-sidebar-foreground/62">Tecnología industrial</p>
                </div>
              ) : null}
            </div>

            {!collapsed ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden h-9 w-9 items-center justify-center rounded-xl border border-sidebar-border/70 bg-sidebar/70 text-sidebar-foreground/72 transition-colors hover:border-sidebar-primary/30 hover:text-sidebar-foreground lg:flex"
                title="Minimizar barra"
                aria-label="Minimizar barra lateral"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="mt-1.5 flex h-8 w-full items-center justify-center rounded-lg border border-sidebar-border/70 bg-sidebar/70 text-sidebar-foreground/72 transition-colors hover:border-sidebar-primary/30 hover:text-sidebar-foreground"
              title="Expandir barra"
              aria-label="Expandir barra lateral"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className={cn('hts-sidebar-scroll min-h-0 flex-1 overflow-y-auto', collapsed ? 'px-1.5 py-2' : 'px-2.5 py-3')}>
        <div className={cn(collapsed ? 'space-y-3' : 'space-y-5')}>
          <div>
            {!collapsed ? <p className="crm-kicker px-2 text-sidebar-foreground/55">Operación comercial</p> : null}
            <nav className={cn(!collapsed ? 'mt-3 space-y-1.5' : 'space-y-1')}>
              {primaryRoutes.map((item) => {
                const Icon = item.icon;
                const isActive = getRouteByPath(pathname).id === item.id;

                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    onClick={onNavigate}
                    title={item.label}
                    className={cn(
                      'group flex w-full items-center border text-sm font-medium transition-all duration-200',
                      collapsed
                        ? 'justify-center rounded-lg px-1 py-2'
                        : 'gap-3 rounded-2xl px-3 py-2.5',
                      isActive
                        ? 'border-sidebar-primary/45 bg-sidebar-primary/95 text-sidebar-primary-foreground shadow-[0_14px_32px_-22px_rgba(72,158,211,0.72)]'
                        : 'border-sidebar-border/10 text-sidebar-foreground/78 hover:border-sidebar-primary/35 hover:bg-sidebar-accent/82 hover:text-sidebar-foreground'
                    )}
                  >
                    <Icon className={cn('shrink-0', collapsed ? 'h-4 w-4' : 'h-5 w-5')} />
                    {!collapsed ? <span className="flex-1">{item.label}</span> : null}
                    {!collapsed ? (
                      <ArrowUpRight
                        className={cn(
                          'h-4 w-4 opacity-0 transition-opacity',
                          isActive ? 'opacity-100' : 'group-hover:opacity-50'
                        )}
                      />
                    ) : null}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          {isAdmin ? (
            <div>
              {!collapsed ? (
                <p className="crm-kicker px-2 text-sidebar-foreground/50">Administración</p>
              ) : null}
              <nav className={cn(!collapsed ? 'mt-3 space-y-1.5' : 'space-y-1')}>
                {adminRoutes.map((item) => {
                  const Icon = item.icon;
                  const isActive = getRouteByPath(pathname).id === item.id;

                  return (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      onClick={onNavigate}
                      title={item.label}
                      className={cn(
                        'flex w-full items-center border text-sm font-medium transition-all duration-200',
                        collapsed
                          ? 'justify-center rounded-lg px-1 py-2'
                          : 'gap-3 rounded-2xl px-3 py-2.5',
                        isActive
                          ? 'border-sidebar-primary/35 bg-sidebar text-sidebar-foreground shadow-[0_14px_30px_-24px_rgba(0,0,0,0.58)]'
                          : 'border-sidebar-border/25 text-sidebar-foreground/72 hover:border-sidebar-primary/35 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground'
                        )}
                      >
                      <Icon className={cn('shrink-0', collapsed ? 'h-4 w-4' : 'h-5 w-5')} />
                      {!collapsed ? <span>{item.label}</span> : null}
                    </NavLink>
                  );
                })}
              </nav>
            </div>
          ) : null}

          <ThemeSelector collapsed={collapsed} />
        </div>
      </div>

      <div className={cn('border-t border-sidebar-border', collapsed ? 'p-1.5' : 'p-2.5')}>
        <div
          className={cn(
            'border border-sidebar-border/80 bg-sidebar-accent/45',
            collapsed ? 'rounded-xl p-1.5' : 'rounded-[1.25rem] p-3'
          )}
        >
          <div className={cn('flex items-center', collapsed ? 'justify-center' : 'gap-3')}>
            <div className={cn('flex items-center justify-center bg-sidebar-primary font-medium text-sidebar-primary-foreground', collapsed ? 'h-8 w-8 rounded-lg text-sm' : 'h-10 w-10 rounded-xl')}>
              {user?.fullName?.slice(0, 1).toUpperCase() ?? 'U'}
            </div>
            {!collapsed ? (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user?.fullName ?? 'Sin usuario'}</p>
                  <p className="truncate text-xs text-sidebar-foreground/60">{user?.email ?? '-'}</p>
                </div>
                <Badge variant={isAdmin ? 'default' : isReadOnly ? 'secondary' : 'outline'}>
                  {user ? getRoleLabel(user.role) : '-'}
                </Badge>
              </>
            ) : null}
          </div>

          {!collapsed ? <Separator className="my-2.5 bg-sidebar-border" /> : <div className="h-1.5" />}

          <Button
            variant="outline"
            title="Salir"
            aria-label="Cerrar sesión"
            className={cn(
              'border-sidebar-border bg-sidebar text-sidebar-foreground hover:bg-sidebar-accent',
              collapsed ? 'h-8 w-full rounded-lg px-0' : 'w-full gap-2 rounded-xl'
            )}
            onClick={logout}
          >
            <LogOut className="h-4 w-4" />
            {!collapsed ? 'Salir' : null}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

function Header({ onOpenMobileMenu }: HeaderProps) {
  const location = useLocation();
  const currentRoute = getRouteByPath(location.pathname);
  const { user } = useAuth();

  return (
    <header className="crm-header-shell sticky top-0 z-20 border-b border-border/60 bg-background/84 shadow-[0_10px_32px_-28px_hsl(var(--foreground)/0.55)] backdrop-blur-xl">
      <div className="flex min-h-14 items-center gap-2.5 px-2.5 py-2 sm:min-h-16 sm:gap-3 sm:px-4 sm:py-2.5">
        <SheetTrigger asChild className="lg:hidden">
          <Button variant="ghost" size="icon" onClick={onOpenMobileMenu} className="rounded-2xl" aria-label="Abrir menú de navegación">
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>

        <div className="hidden h-10 w-[4.6rem] items-center justify-center rounded-xl border border-border/70 bg-white px-2 shadow-sm sm:flex">
          <img src="/brand/logo-hts.webp" alt="HTS" className="h-6 w-full object-contain" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[8px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:text-[10px] sm:tracking-[0.22em]">
            <span className="truncate">High Tech Solutions</span>
            <span>·</span>
            <span>{currentRoute.shortcut}</span>
          </div>
          <h2 className="truncate font-display text-xl font-semibold leading-tight sm:text-[1.75rem] sm:leading-none">
            {currentRoute.title}
          </h2>
        </div>

        {user ? <NotificationBell /> : null}
        {user ? (
          <div className="hidden items-center gap-2 xl:flex">
            {user.department ? (
              <Badge variant="secondary" className="rounded-full px-3 py-1">
                {user.department.name}
              </Badge>
            ) : null}
            <Badge variant="outline" className="rounded-full px-3 py-1">
              {getRoleLabel(user.role)}
            </Badge>
          </div>
        ) : null}
      </div>

      <div className="hidden border-t border-border/60 bg-card/35 px-3 py-2 sm:px-4 md:block">
        <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          <nav className="flex min-w-max gap-1.5 sm:min-w-0 sm:flex-wrap">
            {primaryRoutes.map((route) => {
              const Icon = route.icon;
              const isActive = getRouteByPath(location.pathname).id === route.id;

              return (
                <NavLink
                  key={route.id}
                  to={route.path}
                  className={() =>
                    cn(
                      'inline-flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1.5 text-[13px] whitespace-nowrap transition-all duration-200',
                      isActive
                        ? 'border-primary/85 bg-primary text-primary-foreground shadow-[0_16px_28px_-20px_hsl(var(--primary)/0.8)]'
                        : 'border-border/70 bg-background/80 text-muted-foreground hover:border-primary/30 hover:bg-background hover:text-foreground hover:shadow-[0_12px_28px_-24px_hsl(var(--foreground)/0.45)]'
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  {route.label}
                </NavLink>
              );
            })}
            {user?.role === 'ADMIN'
              ? adminRoutes.map((route) => {
                  const Icon = route.icon;
                  const isActive = getRouteByPath(location.pathname).id === route.id;

                  return (
                    <NavLink
                      key={route.id}
                      to={route.path}
                      className={() =>
                        cn(
                          'inline-flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1.5 text-[13px] whitespace-nowrap transition-all',
                          isActive
                            ? 'border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/15'
                            : 'border-border bg-background/85 text-muted-foreground hover:border-primary/30 hover:text-foreground hover:shadow-[0_12px_28px_-24px_hsl(var(--foreground)/0.45)]'
                        )
                      }
                    >
                      <Icon className="h-4 w-4" />
                      {route.label}
                    </NavLink>
                  );
                })
              : null}
          </nav>
        </div>
      </div>
    </header>
  );
}

export function Layout() {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('crm-hts-sidebar-collapsed') === 'true';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem('crm-hts-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  return (
    <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
      <div className="crm-shell flex h-dvh min-h-0 overflow-hidden bg-background">
        <div
          className={cn(
            'sticky top-0 hidden h-screen flex-shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block',
            sidebarCollapsed ? 'w-[4.25rem]' : 'w-64'
          )}
        >
          <Sidebar
            pathname={location.pathname}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
          />
        </div>

        <SheetContent side="left" className="w-[min(92vw,22rem)] max-w-sm p-0 lg:hidden sm:w-80">
          <SheetTitle className="sr-only">Navegación principal</SheetTitle>
          <Sidebar pathname={location.pathname} onNavigate={() => setMobileMenuOpen(false)} />
        </SheetContent>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Header onOpenMobileMenu={() => setMobileMenuOpen(true)} />
          <main className="min-h-0 flex-1 overflow-y-auto p-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-4">
            <div className="mx-auto max-w-[1480px]">
              <Outlet key={location.pathname} />
            </div>
          </main>
        </div>
      </div>
    </Sheet>
  );
}
