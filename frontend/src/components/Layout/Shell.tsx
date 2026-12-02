import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { InspectionBanner } from './InspectionBanner';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { ExternalLink, PanelLeftOpen, ShieldCheck, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import './sidebar.css';

interface ShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({ currentPath, onNavigate, children }) => {
  const { user, tenant, isInspecting } = useAuth();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const pathname = currentPath.split('?')[0];
  const previousPage = useRef(pathname);
  useEffect(() => { setNavigationOpen(false); }, [currentPath]);

  useLayoutEffect(() => {
    if (previousPage.current === pathname) return;
    previousPage.current = pathname;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const animation = main.current?.animate?.(
      [{ opacity: 0.78, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: 180, easing: 'cubic-bezier(.2, .75, .3, 1)' },
    );
    return () => animation?.cancel();
  }, [pathname]);

  useEffect(() => {
    if (!navigationOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNavigationOpen(false);
        menuToggle.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigationOpen]);

  const isPlatformUser = Boolean(user?.is_superuser || user?.is_platform_operator || user?.platform_role);
  const isSuperAdminConsole = isPlatformUser && !isInspecting;

  return (
    <div className="workspace-shell">
      <InspectionBanner />

      <div className="workspace-shell-body">
        {navigationOpen && <div className="workspace-navigation-backdrop" aria-hidden="true" onClick={() => setNavigationOpen(false)} />}
        <Sidebar
          currentPath={currentPath}
          consoleMode={isSuperAdminConsole}
          isOpen={navigationOpen}
          onNavigate={(path) => {
            setNavigationOpen(false);
            onNavigate(path);
          }}
        />

        {/* Main Content Area */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Top Bar Header */}
          <header className="workspace-header"
            style={{
              flex: '0 0 3.75rem',
              backgroundColor: "var(--bg-card)",
              borderBottom: "1px solid var(--border)",
              padding: '0 1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              zIndex: 20,
            }}
          >
            <button
              ref={menuToggle}
              type="button"
              className="workspace-menu-toggle"
              aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={navigationOpen}
              aria-controls="workspace-navigation"
              onClick={() => setNavigationOpen(open => !open)}
            >
              {navigationOpen ? <X size={20} aria-hidden="true" /> : <PanelLeftOpen size={20} aria-hidden="true" />}
            </button>
            {/* Left Context & Branding */}
            <div className="workspace-header-context" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              {isSuperAdminConsole ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    style={{
                      background: 'var(--primary-light)',
                      color: "var(--primary)",
                      border: '1px solid var(--primary-border)',
                      padding: '0.3rem 0.75rem',
                      borderRadius: '6px',
                      fontSize: '0.825rem',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <ShieldCheck size={14} /> Super Admin Console
                  </span>
                  <span className="workspace-header-description" style={{ fontSize: '0.8rem', color: "var(--text-muted)" }}>
                    Software Management
                  </span>
                </div>
              ) : (
                <div className="workspace-header-client" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  {/* Client Logo & Product UI Logo */}
                  <div className="workspace-header-logos" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <img
                      src="/static/logo.png"
                      alt="Neoriz Product"
                      style={{ width: '1.75rem', height: '1.75rem', borderRadius: '5px', objectFit: 'contain' }}
                      title="Neoriz WhatsApp Automation"
                    />
                    <span style={{ color: "var(--text-muted)", fontSize: '1rem', fontWeight: 300 }}>/</span>
                    {tenant?.logo_url ? (
                      <img
                        src={tenant.logo_url}
                        alt={`${tenant.name} Logo`}
                        style={{
                          width: '1.75rem',
                          height: '1.75rem',
                          borderRadius: '5px',
                          objectFit: 'contain',
                          border: "1px solid var(--border)",
                          background: '#ffffff',
                          padding: '2px',
                        }}
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '1.75rem',
                          height: '1.75rem',
                          borderRadius: '5px',
                          backgroundColor: "var(--primary-light)",
                          color: "var(--primary)",
                          fontWeight: 700,
                          fontSize: '0.75rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '1px solid #059669',
                        }}
                      >
                        {(tenant?.name || 'W').substring(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>

                  {/* Header Title with Business Name */}
                  <div className="workspace-header-tenant" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="workspace-header-name" style={{ fontSize: '0.925rem', fontWeight: 700, color: "var(--text-main)" }}>
                      Client Workspace: {tenant?.name || 'Workspace'}
                    </span>
                    {tenant && (
                      <span className={`badge ${tenant.is_active ? 'badge-green' : 'badge-red'}`} style={{ fontSize: '0.7rem' }}>
                        {tenant.is_active ? 'Active' : 'Suspended'}
                      </span>
                    )}
                  </div>

                  <div className="workspace-header-switcher"><WorkspaceSwitcher /></div>
                </div>
              )}
            </div>

            {/* Right Quick Links */}
            <div className="workspace-header-links" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              {user && !user.email_verified && (
                <a
                  href="/verify-email/notice/"
                  className="badge badge-amber"
                  style={{ textDecoration: 'none', cursor: 'pointer' }}
                >
                  Verify Email
                </a>
              )}

              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: "var(--text-muted)",
                  fontSize: '0.8rem',
                  textDecoration: 'none',
                }}
              >
                Marketing Site <ExternalLink size={13} />
              </a>


            </div>
          </header>

          {/* Page Body */}
          <main ref={main} className="workspace-main" style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', backgroundColor: "var(--bg-card)" }}>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};

