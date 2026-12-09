import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { InspectionBanner } from './InspectionBanner';
import { ChevronDown, LogOut, MessageSquare, Moon, PanelLeftOpen, Search, Sun, UserRound, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import './sidebar.css';

interface ShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({ currentPath, onNavigate, children }) => {
  const { user, membership, isInspecting } = useAuth();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('neoriz_theme') === 'dark');
  const [pageSearch, setPageSearch] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const toggleDarkMode = (next: boolean) => {
    setDarkMode(next);
    localStorage.setItem('neoriz_theme', next ? 'dark' : 'light');
  };
  const menuToggle = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const pathname = currentPath.split('?')[0];
  const previousPage = useRef(pathname);
  useEffect(() => { setNavigationOpen(false); }, [currentPath]);
  useEffect(() => {
    const menu = accountMenu.current;
    if (!menu) return;
    menu.open = false;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [currentPath]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInput.current?.focus();
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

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
  const searchPages = isSuperAdminConsole
    ? [
      { label: 'Overview', path: '/app/platform/dashboard' },
      { label: 'Clients', path: '/app/platform/tenants' },
      { label: 'Services', path: '/app/platform/services' },
      { label: 'Users', path: '/app/platform/users' },
      { label: 'Support', path: '/app/platform/support' },
      { label: 'Audit', path: '/app/platform/audit' },
    ]
    : [
      { label: 'Overview', path: '/app/dashboard' },
      { label: 'WhatsApp inbox', path: '/app/inbox' },
      { label: 'Contacts', path: '/app/contacts' },
      { label: 'Companies', path: '/app/companies' },
      { label: 'Deals pipeline', path: '/app/deals' },
      { label: 'Tasks and activities', path: '/app/tasks' },
      { label: 'Automations', path: '/app/automations' },
      { label: 'Bookings', path: '/app/bookings' },
      { label: 'Reports', path: '/app/reports' },
      { label: 'Settings', path: '/app/settings' },
    ];
  const fullName = user?.full_name || user?.username || 'My account';
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const roleLabel = isSuperAdminConsole
    ? (user?.is_superuser ? 'Super admin' : 'Platform operator')
    : (membership?.role_display || 'Workspace member');

  const submitPageSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = pageSearch.trim().toLowerCase();
    if (!query) return;
    const match = searchPages.find(page => page.label.toLowerCase() === query)
      || searchPages.find(page => page.label.toLowerCase().startsWith(query));
    if (!match) return;
    setPageSearch('');
    onNavigate(match.path);
  };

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
          <header className="workspace-header pill-header workspace-topbar">
            <div className="topbar-start">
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
            </div>

            <form className="topbar-search" role="search" onSubmit={submitPageSearch}>
              <Search size={17} aria-hidden="true" />
              <input
                ref={searchInput}
                type="search"
                list="workspace-page-search-options"
                aria-label="Search workspace pages"
                placeholder="Find a page..."
                value={pageSearch}
                onChange={event => setPageSearch(event.target.value)}
              />
              <kbd className="topbar-search-shortcut">Ctrl K</kbd>
              <datalist id="workspace-page-search-options">
                {searchPages.map(page => <option key={page.path} value={page.label} />)}
              </datalist>
            </form>

            <div className="topbar-actions">
              <button
                type="button"
                className="topbar-icon-button"
                onClick={() => toggleDarkMode(!darkMode)}
                aria-label={`Switch to ${darkMode ? 'light' : 'dark'} mode`}
                title={`Switch to ${darkMode ? 'light' : 'dark'} mode`}
              >
                {darkMode ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="topbar-icon-button"
                onClick={() => onNavigate(isSuperAdminConsole ? '/app/platform/support' : '/app/inbox')}
                aria-label={isSuperAdminConsole ? 'Open platform support' : 'Open WhatsApp inbox'}
                title={isSuperAdminConsole ? 'Platform support' : 'WhatsApp inbox'}
              >
                <MessageSquare size={17} aria-hidden="true" />
              </button>
              <details ref={accountMenu} className="topbar-account" onKeyDown={event => {
                if (event.key !== 'Escape' || !event.currentTarget.open) return;
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }}>
                <summary className="topbar-profile" aria-label="Account options">
                  <span className="topbar-avatar" aria-hidden="true">{initials}</span>
                  <span className="topbar-profile-copy"><strong>{fullName}</strong><span>{roleLabel}</span></span>
                  <ChevronDown className="topbar-account-chevron" size={14} aria-hidden="true" />
                </summary>
                <div className="topbar-account-panel">
                  <div className="topbar-account-identity">
                    <strong>{fullName}</strong>
                    {user?.email && <span>{user.email}</span>}
                    <span>{roleLabel}</span>
                  </div>
                  <button type="button" onClick={() => {
                    if (accountMenu.current) accountMenu.current.open = false;
                    onNavigate('/app/account');
                  }}><UserRound size={16} aria-hidden="true" /> Account settings</button>
                  <a href="/logout/"><LogOut size={16} aria-hidden="true" /> Sign out</a>
                </div>
              </details>
            </div>
          </header>

          {/* Page Body */}
          <main ref={main} className="workspace-main" style={{ flex: 1, overflowY: 'auto', padding: '1.5rem 1.75rem' }}>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};

