import { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginView } from '@/components/auth/LoginView';
import { Layout } from '@/components/Layout';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/lib/auth';
import { isPasswordResetEnabled } from '@/lib/features';
import { lazyWithReload } from '@/lib/lazy-with-reload';
import './App.css';

const DashboardView = lazyWithReload(() =>
  import('@/components/dashboard/DashboardView').then((module) => ({ default: module.DashboardView }))
);
const ContactsView = lazyWithReload(() =>
  import('@/components/contacts/ContactsView').then((module) => ({ default: module.ContactsView }))
);
const ContactDetailView = lazyWithReload(() =>
  import('@/components/contacts/ContactDetailView').then((module) => ({
    default: module.ContactDetailView,
  }))
);
const CompanyDetailView = lazyWithReload(() =>
  import('@/components/contacts/CompanyDetailView').then((module) => ({
    default: module.CompanyDetailView,
  }))
);
const OpportunityDetailView = lazyWithReload(() =>
  import('@/components/pipeline/OpportunityDetailView').then((module) => ({
    default: module.OpportunityDetailView,
  }))
);
const PipelineView = lazyWithReload(() =>
  import('@/components/pipeline/PipelineView').then((module) => ({ default: module.PipelineView }))
);
const ProjectsView = lazyWithReload(() =>
  import('@/components/projects/ProjectsView').then((module) => ({ default: module.ProjectsView }))
);
const ProjectDetailView = lazyWithReload(() =>
  import('@/components/projects/ProjectDetailView').then((module) => ({
    default: module.ProjectDetailView,
  }))
);
const InternalTasksView = lazyWithReload(() =>
  import('@/components/internal-tasks/InternalTasksView').then((module) => ({
    default: module.InternalTasksView,
  }))
);
const InternalTaskDetailView = lazyWithReload(() =>
  import('@/components/internal-tasks/InternalTaskDetailView').then((module) => ({
    default: module.InternalTaskDetailView,
  }))
);
const NotificationsView = lazyWithReload(() =>
  import('@/components/notifications/NotificationsView').then((module) => ({
    default: module.NotificationsView,
  }))
);
const OperationalReportsView = lazyWithReload(() =>
  import('@/components/reports/OperationalReportsView').then((module) => ({
    default: module.OperationalReportsView,
  }))
);
const SalesProjectionView = lazyWithReload(() =>
  import('@/components/forecasts/SalesProjectionView').then((module) => ({
    default: module.SalesProjectionView,
  }))
);
const ActivitiesView = lazyWithReload(() =>
  import('@/components/activities/ActivitiesView').then((module) => ({ default: module.ActivitiesView }))
);
const ActivityDetailView = lazyWithReload(() =>
  import('@/components/activities/ActivityDetailView').then((module) => ({
    default: module.ActivityDetailView,
  }))
);
const UsersAdminView = lazyWithReload(() =>
  import('@/components/admin/UsersAdminView').then((module) => ({
    default: module.UsersAdminView,
  }))
);
const AuditAdminView = lazyWithReload(() =>
  import('@/components/admin/AuditAdminView').then((module) => ({
    default: module.AuditAdminView,
  }))
);
const SettingsAdminView = lazyWithReload(() =>
  import('@/components/admin/SettingsAdminView').then((module) => ({
    default: module.SettingsAdminView,
  }))
);
const AdminDashboardView = lazyWithReload(() =>
  import('@/components/admin/DashboardView').then((module) => ({
    default: module.AdminDashboardView,
  }))
);
const PasswordResetView = lazyWithReload(() =>
  import('@/components/auth/PasswordResetView').then((module) => ({
    default: module.PasswordResetView,
  }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="flex items-center gap-3 rounded-full border bg-background px-4 py-2 text-sm text-muted-foreground shadow-sm">
        <Spinner className="size-4" />
        Cargando vista...
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status, isAuthenticated } = useAuth();

  if (status === 'loading') {
    return <RouteFallback />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { status, isAuthenticated } = useAuth();

  if (status === 'loading') {
    return <RouteFallback />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { status, isAuthenticated, isAdmin } = useAuth();

  if (status === 'loading') {
    return <RouteFallback />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnly>
              <LoginView />
            </PublicOnly>
          }
        />
        <Route
          path="/reset-password"
          element={
            isPasswordResetEnabled ? (
              <PublicOnly>
                <PasswordResetView />
              </PublicOnly>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardView />} />
          <Route path="/crm/contactos" element={<Navigate to="/contactos" replace />} />
          <Route path="/contactos" element={<ContactsView />} />
          <Route path="/empresas/:companyName" element={<CompanyDetailView />} />
          <Route path="/contactos/:contactId" element={<ContactDetailView />} />
          <Route path="/pipeline" element={<PipelineView />} />
          <Route path="/oportunidades/:opportunityId" element={<OpportunityDetailView />} />
          <Route path="/proyectos" element={<ProjectsView />} />
          <Route path="/proyectos/:projectId" element={<ProjectDetailView />} />
          <Route path="/solicitudes" element={<InternalTasksView />} />
          <Route path="/solicitudes/:taskId" element={<InternalTaskDetailView />} />
          <Route path="/alertas" element={<NotificationsView />} />
          <Route path="/reportes" element={<OperationalReportsView />} />
          <Route path="/proyeccion" element={<SalesProjectionView />} />
          <Route path="/actividades" element={<ActivitiesView />} />
          <Route path="/actividades/:activityId" element={<ActivityDetailView />} />
          <Route
            path="/admin/dashboard"
            element={
              <RequireAdmin>
                <AdminDashboardView />
              </RequireAdmin>
            }
          />
          <Route
            path="/admin/usuarios"
            element={
              <RequireAdmin>
                <UsersAdminView />
              </RequireAdmin>
            }
          />
          <Route
            path="/admin/ajustes"
            element={
              <RequireAdmin>
                <SettingsAdminView />
              </RequireAdmin>
            }
          />
          <Route
            path="/admin/auditoria"
            element={
              <RequireAdmin>
                <AuditAdminView />
              </RequireAdmin>
            }
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default App;
