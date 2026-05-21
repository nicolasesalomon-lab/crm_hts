import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Search, X } from 'lucide-react';

interface ViewToolbarProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  activeFilters?: number;
  onClearFilters?: () => void;
  summary?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

export function ViewToolbar({
  icon,
  title,
  description,
  searchValue,
  searchPlaceholder = 'Buscar...',
  onSearchChange,
  activeFilters = 0,
  onClearFilters,
  summary,
  actions,
  children,
}: ViewToolbarProps) {
  const hasSearch = typeof onSearchChange === 'function';

  return (
    <Card className="crm-panel gap-0 border-border/70 bg-card/90 py-0 shadow-[0_22px_60px_-38px_hsl(var(--foreground)/0.45)]">
      <CardContent className="space-y-2.5 p-2.5 sm:space-y-4 sm:p-4">
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-start xl:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex size-9 flex-shrink-0 items-center justify-center rounded-[0.95rem] border border-primary/15 bg-primary/10 text-primary shadow-sm sm:size-10">
              {icon}
            </div>
            <div className="min-w-0">
              <h2 className="break-words text-base font-semibold tracking-tight sm:text-xl">{title}</h2>
              <div className="mt-1 flex max-w-3xl flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                <span className="min-w-0">{description}</span>
                {summary ? <span>{summary}</span> : null}
              </div>
            </div>
          </div>

          {(activeFilters > 0 || onClearFilters) ? (
            <div className="flex flex-wrap items-center gap-2 xl:justify-end">
              {activeFilters > 0 ? (
                <Badge variant="secondary" className="rounded-full px-2.5 py-1">
                  {activeFilters} filtro{activeFilters === 1 ? '' : 's'}
                </Badge>
              ) : null}
              {activeFilters > 0 && onClearFilters ? (
                <Button variant="ghost" size="sm" className="h-8 gap-2 rounded-full px-3" onClick={onClearFilters}>
                  <X className="h-4 w-4" />
                  Limpiar filtros
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center">
            {hasSearch ? (
              <div className="relative w-full md:max-w-sm">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  value={searchValue ?? ''}
                  onChange={(event) => onSearchChange(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-10 rounded-xl border-border/70 bg-background/75 pl-9 text-sm shadow-sm"
                />
              </div>
            ) : null}

            {children ? (
              <div className="-mx-1 flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&>*]:shrink-0">
                {children}
              </div>
            ) : null}
          </div>

          {actions ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
              {actions}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
