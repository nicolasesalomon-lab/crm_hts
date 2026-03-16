import { MetricCard } from './MetricCard';
import { PipelineChart } from './PipelineChart';
import { SegmentChart } from './SegmentChart';
import { NextActionsTable } from './NextActionsTable';
import { SOPRules } from './SOPRules';
import { metricasData } from '@/data/crmData';
import { 
  Users, 
  UserCheck, 
  Target, 
  TrendingUp, 
  DollarSign, 
  Scale, 
  AlertTriangle,
  Award,
  BarChart3,
  Star,
  Building2
} from 'lucide-react';

export function DashboardView() {
  const formatCurrency = (value: number) => {
    return `$${(value / 1000).toFixed(0)}k`;
  };

  return (
    <div className="space-y-6">
      {/* Métricas principales */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Leads Totales"
          value={metricasData.leadsTotales}
          subtitle="Total registrados"
          icon={<Users className="h-4 w-4" />}
        />
        <MetricCard
          title="Leads Activos"
          value={metricasData.leadsActivos}
          subtitle="En proceso"
          trend="up"
          trendValue={`${Math.round((metricasData.leadsActivos / metricasData.leadsTotales) * 100)}%`}
          icon={<UserCheck className="h-4 w-4" />}
        />
        <MetricCard
          title="Oportunidades Pipeline"
          value={metricasData.oportunidadesPipeline}
          subtitle="En negociación"
          icon={<Target className="h-4 w-4" />}
        />
        <MetricCard
          title="Tasa de Cierre"
          value={`${metricasData.tasaCierre}%`}
          subtitle="Ganados / Cerrados"
          trend={metricasData.tasaCierre >= 50 ? 'up' : 'down'}
          icon={<TrendingUp className="h-4 w-4" />}
        />
      </div>

      {/* Métricas financieras */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Valor Pipeline"
          value={formatCurrency(metricasData.valorPipeline)}
          subtitle="Potencial total"
          icon={<DollarSign className="h-4 w-4" />}
        />
        <MetricCard
          title="Monto Ponderado"
          value={formatCurrency(metricasData.montoPonderado)}
          subtitle="Valor esperado"
          icon={<Scale className="h-4 w-4" />}
        />
        <MetricCard
          title="Acciones Vencidas"
          value={metricasData.vencidas}
          subtitle="Requieren atención"
          trend={metricasData.vencidas > 0 ? 'down' : 'up'}
          icon={<AlertTriangle className="h-4 w-4" />}
          className={metricasData.vencidas > 0 ? 'border-red-200' : ''}
        />
        <MetricCard
          title="Score Promedio"
          value={metricasData.scorePromedio}
          subtitle={`Máx: ${metricasData.scoreMaximo}`}
          icon={<Star className="h-4 w-4" />}
        />
      </div>

      {/* Métricas adicionales */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          title="Top Segmento"
          value={metricasData.topSegmento}
          subtitle="Mayor concentración"
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <MetricCard
          title="Top Oportunidad"
          value={metricasData.topOportunidad}
          subtitle="Mayor monto ponderado"
          icon={<Award className="h-4 w-4" />}
        />
        <MetricCard
          title="Responsable"
          value="Nicolás"
          subtitle="Gestor del CRM"
          icon={<Building2 className="h-4 w-4" />}
        />
      </div>

      {/* Gráficos y tablas */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <PipelineChart />
        <SegmentChart />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <NextActionsTable />
        <SOPRules />
      </div>
    </div>
  );
}
