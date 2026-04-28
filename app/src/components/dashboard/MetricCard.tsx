import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
  icon: React.ReactNode;
  className?: string;
  containerClassName?: string;
  to?: string;
}

export function MetricCard({
  title,
  value,
  subtitle,
  trend,
  trendValue,
  icon,
  className,
  containerClassName,
  to,
}: MetricCardProps) {
  const trendTone =
    trend === 'up'
      ? 'text-emerald-600 dark:text-emerald-400'
      : trend === 'down'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-muted-foreground';

  const content = (
    <Card
      className={cn(
        'crm-panel crm-panel-dark group relative overflow-hidden border-border/80 py-0 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/10',
        className
      )}
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-accent to-primary/40" />
      <div className="absolute -right-10 -top-10 h-28 w-28 rounded-full bg-primary/8 blur-2xl transition-transform duration-300 group-hover:scale-110" />
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
        <div className="space-y-2">
          <p className="crm-kicker">Panel</p>
          <CardTitle className="pr-2 text-xs font-medium leading-snug text-muted-foreground sm:text-sm">
            {title}
          </CardTitle>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[1.15rem] border border-primary/15 bg-primary/10 text-primary shadow-inner shadow-white/5 sm:h-12 sm:w-12">
          {icon}
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display text-2xl font-semibold leading-none sm:text-[2rem]">{value}</div>
            {subtitle ? (
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground sm:text-xs">{subtitle}</p>
            ) : null}
          </div>
          {to ? (
            <div className="hidden items-center gap-1 rounded-full border border-border bg-background/80 px-2.5 py-1 text-[11px] font-medium text-muted-foreground md:inline-flex">
              Ver
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          ) : null}
        </div>

        {trend ? (
          <div className={cn('mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] font-medium sm:text-xs', trendTone)}>
            {trend === 'up' && <TrendingUp className="h-3.5 w-3.5" />}
            {trend === 'down' && <TrendingDown className="h-3.5 w-3.5" />}
            {trend === 'neutral' && <Minus className="h-3.5 w-3.5" />}
            <span>{trendValue ?? 'Sin cambio'}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );

  if (!to) {
    return content;
  }

  return (
    <Link to={to} className={cn('block', containerClassName)}>
      {content}
    </Link>
  );
}
