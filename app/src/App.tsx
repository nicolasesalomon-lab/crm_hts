import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginView } from '@/components/auth/LoginView';
import { Layout } from '@/components/Layout';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/lib/auth';
import { isPasswordResetEnabled } from '@/lib/features';
import './App.css';

const DashboardView = lazy(() =>
  import('@/components/dashboard/DashboardView').then((module) => ({ default: module.DashboardView }))
);
const ContactKanbanView = lazy(() =>
  import('@/components/crm/ContactKanbanView').then((module) => ({ default: module.ContactKanbanView }))
);
const ContactsView = lazy(() =>
  import('@/components/contacts/ContactsView').then((module) => ({ default: module.ContactsView }))
);
const ContactDetailView = lazy(() =>
  import('@/components/contacts/ContactDetailView').then((module) => ({
    default: module.ContactDetailView,
  }))
);
const CompanyDetailView = lazy(() =>
  import('@/components/contacts/CompanyDetailView').then((module) => ({
    default: module.CompanyDetailView,
  }))
);
const OpportunityDetailView = lazy(() =>
  import('@/components/pipeline/OpportunityDetailView').then((module) => ({
    default: module.OpportunityDetailView,
  }))
);
const PipelineView = lazy(() =>
  import('@/components/pipeline/PipelineView').then((module) => ({ default: module.PipelineView }))
);
const ActivitiesView = lazy(() =>
  import('@/components/activities/ActivitiesView').then((module) => ({ default: module.ActivitiesView }))
);
const ActivityDetailView = lazy(() =>
  import('@/components/activities/ActivityDetailView').then((module) => ({
    default: module.ActivityDetailView,
  }))
);
const UsersAdminView = lazy(() =>
  import('@/components/admin/UsersAdminView').then((module) => ({
    default: module.UsersAdminView,
  }))
);
const AuditAdminView = lazy(() =>
  import('@/components/admin/AuditAdminView').then((module) => ({
    default: module.AuditAdminView,
  }))
);
const AdminDashboardView = lazy(() =>
  import('@/components/admin/DashboardView').then((module) => ({
    default: module.AdminDashboardView,
  }))
);
const PasswordResetView = lazy(() =>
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
          <Route path="/crm/contactos" element={<ContactKanbanView />} />
          <Route path="/contactos" element={<ContactsView />} />
          <Route path="/empresas/:companyName" element={<CompanyDetailView />} />
          <Route path="/contactos/:contactId" element={<ContactDetailView />} />
          <Route path="/pipeline" element={<PipelineView />} />
          <Route path="/oportunidades/:opportunityId" element={<OpportunityDetailView />} />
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
