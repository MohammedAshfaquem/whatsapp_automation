import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { InspectionBanner } from './InspectionBanner';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { Moon, PanelLeftOpen, Sun, X } from 'lucide-react';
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
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('neoriz_theme') === 'dark');
  const toggleDarkMode = (next: boolean) => {
    setDarkMode(next);
    localStorage.setItem('neoriz_theme', next ? 'dark' : 'light');
  };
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
    <div className="workspace-shell" data-theme={darkMode ? 'dark' : 'light'}>
      <InspectionBanner />

      <div className="workspace-shell-body">
        {navigationOpen && <div className="workspace-navigation-backdrop" aria-hidden="true" onClick={() => setNavigationOpen(false)} />}
        <Sidebar
          currentPath={currentPath}
          consoleMode={isSuperAdminConsole}
          isOpen={navigationOpen}
          darkMode={darkMode}
          onNavigate={(path) => {
            setNavigationOpen(false);
            onNavigate(path);
          }}
        />

        {/* Main Content Area */}
        <div className="workspace-content-frame">
          {/* Floating Pill Header */}
          <header className="workspace-header pill-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
              <button
                ref={menuToggle}
                type="button"
                className="workspace-menu-toggle"
                aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'}
                aria-expanded={navigationOpen}
                aria-controls="workspace-navigation"
                onClick={() => setNavigationOpen(open => !open)}
              >
                {navigationOpen ? <X size={18} aria-hidden="true" /> : <PanelLeftOpen size={18} aria-hidden="true" />}
              </button>

              <span className="pill-header-logo" onClick={() => onNavigate(isSuperAdminConsole ? '/app/platform/dashboard' : '/app/dashboard')}>
                <img src="/static/apple-touch-icon.png" alt="Neoriz" />
              </span>

              {isSuperAdminConsole ? (
                <nav className="pill-header-nav" aria-label="Quick navigation">
                  <button type="button" onClick={() => onNavigate('/app/platform/dashboard')} className={pathname === '/app/platform/dashboard' ? 'is-active' : ''}>Overview</button>
                  <button type="button" onClick={() => onNavigate('/app/platform/tenants')} className={pathname.startsWith('/app/platform/tenants') ? 'is-active' : ''}>Clients</button>
                  <button type="button" onClick={() => onNavigate('/app/platform/services')} className={pathname === '/app/platform/services' ? 'is-active' : ''}>Services</button>
                  <button type="button" onClick={() => onNavigate('/app/platform/users')} className={pathname === '/app/platform/users' ? 'is-active' : ''}>Users</button>
                </nav>
              ) : (
                <div className="workspace-header-client" style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <span className="workspace-header-name" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                    {tenant?.name || 'Workspace'}
                  </span>
                  <div className="workspace-header-switcher"><WorkspaceSwitcher /></div>
                </div>
              )}
            </div>

            {/* Right: Theme Toggle + Account Pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
              <div className="pill-theme-toggle" role="group" aria-label="Theme toggle">
                <button
                  type="button"
                  className={!darkMode ? 'is-active' : ''}
                  onClick={() => toggleDarkMode(false)}
                  aria-label="Light mode"
                  title="Light mode"
                >
                  <Sun size={14} />
                </button>
                <button
                  type="button"
                  className={darkMode ? 'is-active' : ''}
                  onClick={() => toggleDarkMode(true)}
                  aria-label="Dark mode"
                  title="Dark mode"
                >
                  <Moon size={14} />
                </button>
              </div>

              <button
                type="button"
                className="pill-account-btn"
                onClick={() => onNavigate('/app/account')}
                title="Account & Profile"
              >
                {user?.email || user?.username || 'Account'}
              </button>
            </div>
          </header>

          {/* Page Body */}
          <main ref={main} className="workspace-main" style={{ flex: 1, overflowY: 'auto', padding: '1.25rem 1.5rem' }}>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};

