import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { Shell } from './components/Layout/Shell';
import { WorkspaceToolsPage } from './pages/WorkspaceToolsPage';
import { DashboardPage } from './pages/DashboardPage';
import { InboxPage } from './pages/InboxPage';
import { ContactsPage } from './pages/ContactsPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { DealsPage } from './pages/DealsPage';
import { TasksPage } from './pages/TasksPage';
import { BookingsPage } from './pages/BookingsPage';
import { ServicesPage } from './pages/ServicesPage';
import { ServiceFormPage } from './pages/ServiceFormPage';
import { PlatformServicesPage } from './pages/PlatformServicesPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { TeamPage } from './pages/TeamPage';
import { AccountProfile } from './components/settings/AccountProfile';
import { SettingsPage } from './pages/SettingsPage';
import { PlatformDashboardPage } from './pages/PlatformDashboardPage';
import { PlatformTenantsPage } from './pages/PlatformTenantsPage';
import { PlatformTenantCreatePage } from './pages/PlatformTenantCreatePage';
import { PlatformTenantDetailPage } from './pages/PlatformTenantDetailPage';
import { PlatformOperationsPage } from './pages/PlatformOperationsPage';
import { PlatformUserEditPage } from './pages/PlatformUserEditPage';
import { PlatformUserCreatePage } from './pages/PlatformUserCreatePage';
import { LoadingState } from './components/LoadingState';
import { PlatformAuditPage } from './pages/PlatformAuditPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsagePage } from './pages/UsagePage';
import { OnboardingPage } from './pages/OnboardingPage';
import { WorkQueuePage } from './pages/WorkQueuePage';
import { AutomationsPage } from './pages/AutomationsPage';
import { SupportPage } from './pages/SupportPage';
import { HelpSupportPage } from './pages/HelpSupportPage';
import { PlatformSupportPage } from './pages/PlatformSupportPage';
import { GrowthPage } from './pages/GrowthPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AlertCircle } from 'lucide-react';
import { Toaster } from 'react-hot-toast';

export const App: React.FC = () => {
  const { user, tenant, isInspecting, isLoading, error } = useAuth();
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
  };

  const isPlatformUser = Boolean(user?.is_superuser || (user as any)?.is_platform_operator || (user as any)?.platform_role);
  const canAddClientUser = user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : Boolean(user?.is_superuser);
  const setupLocked = !(isPlatformUser && !isInspecting) && tenant?.meta_setup_required === true && tenant?.meta_setup_ready !== true;
  const setupAllowedPaths = ['/app/settings', '/app/account', '/app/onboarding', '/app/subscription', '/app/usage', '/app/help-support'];

  // Fallback initial redirect
  useEffect(() => {
    if (!isLoading && user) {
      const cleanPath = currentPath.split('?')[0];
      if (setupLocked && !setupAllowedPaths.includes(cleanPath)) { navigate('/app/settings'); } else if (isPlatformUser && !isInspecting && !currentPath.startsWith('/app/platform/') && currentPath !== '/app/account') {
        navigate('/app/platform/dashboard');
      } else if (currentPath === '/' || currentPath === '/app' || currentPath === '/app/') {
        if (isPlatformUser && !isInspecting) {
          navigate('/app/platform/dashboard');
        } else {
          navigate('/app/dashboard');
        }
      }
    }
  }, [isLoading, user, isPlatformUser, tenant, isInspecting, currentPath, setupLocked]);

  if (isLoading) {
    return <LoadingState variant="page" label="Opening Neoriz…" />;
  }

  if (error) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: "var(--bg-card)",
          color: "var(--text-main)",
          padding: '1.5rem',
          textAlign: 'center',
        }}
      >
        <AlertCircle size={40} style={{ color: "var(--danger)", marginBottom: '1rem' }} />
        <h1 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem' }}>Workspace Access Error</h1>
        <p style={{ color: "var(--text-muted)", maxWidth: '28rem', marginBottom: '1.5rem' }}>{error}</p>
        <a href="/login/" className="btn btn-primary">
          Back to Login
        </a>
      </div>
    );
  }

  const renderContent = () => {
    const pathname = currentPath.split('?')[0];
    if (pathname.startsWith('/app/platform/') && !isPlatformUser) {
      return <div role="alert"><h1>Platform access denied</h1><p>This console is available to Super Admins.</p></div>;
    }
    if (isPlatformUser && !isInspecting && !pathname.startsWith('/app/platform/') && pathname !== '/app/account') return null;
    if (setupLocked && !setupAllowedPaths.includes(pathname)) return <SettingsPage />;
    const clientTools:Record<string,string>={'/app/consent':'consent','/app/saved-replies':'replies','/app/delivery-activity':'deliveries','/app/subscription':'subscription'};
    if(clientTools[pathname])return <WorkspaceToolsPage key={pathname} resource={clientTools[pathname]}/>;
    switch (pathname) {
      case '/app/dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case '/app/work-queue':
        return <WorkQueuePage onNavigate={navigate} />;
      case '/app/inbox':
        return <InboxPage onNavigate={navigate} />;
      case '/app/contacts':
        return <ContactsPage onNavigate={navigate} />;
      case '/app/companies':
        return <CompaniesPage />;
      case '/app/deals':
        return <DealsPage onNavigate={navigate} />;
      case '/app/tasks':
        return <TasksPage onNavigate={navigate} />;
      case '/app/automations':
        return <AutomationsPage />;
      case '/app/support':
        return <SupportPage />;
      case '/app/help-support':
        return <HelpSupportPage />;
      case '/app/growth':
        return <GrowthPage />;
      case '/app/integrations':
        return <IntegrationsPage />;
      case '/app/bookings':
        return <BookingsPage />;
      case '/app/services':
        return <ServicesPage key={tenant?.id} onNavigate={navigate} />;
      case '/app/services/new':
        return <ServiceFormPage key="workspace-new-service" onNavigate={navigate} />;
      case '/app/knowledge':
        return <KnowledgePage />;
      case '/app/team':
        return <TeamPage />;
      case '/app/reports':
        return <ReportsPage />;
      case '/app/usage':
        return <UsagePage />;
      case '/app/onboarding':
        return <OnboardingPage />;
      case '/app/account':
        return <AccountProfile />;
      case '/app/settings':
        return <SettingsPage />;
      case '/app/platform/dashboard':
        return <PlatformDashboardPage onNavigate={navigate} />;
      case '/app/platform/tenants':
        return <PlatformTenantsPage onNavigate={navigate} />;
      case '/app/platform/tenants/new':
      case '/app/platform/tenants/new/':
        return user?.is_superuser
          ? <PlatformTenantCreatePage onNavigate={navigate} />
          : <div role="alert">You do not have access to create a client workspace.</div>;
      case '/app/platform/services':
        return (user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : user?.is_superuser)
          ? <PlatformServicesPage onNavigate={navigate} />
          : <div role="alert">Super Admin access is required to manage client services.</div>;
      case '/app/platform/services/new':
        return (user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : user?.is_superuser)
          ? <ServiceFormPage key="platform-new-service" platform onNavigate={navigate} />
          : <div role="alert">Super Admin access is required to manage client services.</div>;
      case '/app/platform/support':
        return <PlatformSupportPage />;
      case '/app/platform/users':
      case '/app/platform/operations':
        return isPlatformUser ? <PlatformOperationsPage onNavigate={navigate} canAddClientUser={canAddClientUser} /> : <NotFoundPage onNavigate={navigate} />;
      case '/app/platform/users/new':
      case '/app/platform/users/new/':
        return canAddClientUser ? <PlatformUserCreatePage onNavigate={navigate} canCreateSuperAdmin={Boolean(user?.is_superuser)} />
          : <div role="alert">Super Admin access is required to add client users.</div>;
      case '/app/platform/audit':
        return <PlatformAuditPage />;
      default: {
        const userEdit = /^\/app\/platform\/users\/(\d+)\/edit\/?$/.exec(pathname);
        if (userEdit) return <PlatformUserEditPage key={pathname} userId={Number(userEdit[1])} onNavigate={navigate} canIssueSetupLink={canAddClientUser} />;
        const platformService = /^\/app\/platform\/services\/(\d+)\/(\d+)\/edit\/?$/.exec(pathname);
        if (platformService) {
          return (user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : user?.is_superuser)
            ? <ServiceFormPage key={pathname} platform tenantId={Number(platformService[1])} serviceId={Number(platformService[2])} onNavigate={navigate} />
            : <div role="alert">Super Admin access is required to manage client services.</div>;
        }
        const workspaceService = /^\/app\/services\/(\d+)\/edit\/?$/.exec(pathname);
        if (workspaceService) {
          return <ServiceFormPage key={pathname} serviceId={Number(workspaceService[1])} onNavigate={navigate} />;
        }
        const tenantDetailMatch = /^\/app\/platform\/tenants\/(\d+)$/.exec(pathname);
        if (tenantDetailMatch) {
          return <PlatformTenantDetailPage tenantId={Number(tenantDetailMatch[1])} onNavigate={navigate} />;
        }
        return <NotFoundPage onNavigate={navigate} />;
      }
    }
  };

  return (
    <Shell currentPath={currentPath} onNavigate={navigate}>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 4000,
          style: {
            maxWidth: '420px',
            wordBreak: 'break-word',
            overflowWrap: 'anywhere',
            fontSize: '0.875rem',
            padding: '12px 16px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.12)',
          },
        }}
      />
      {renderContent()}
    </Shell>
  );
};

