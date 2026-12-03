import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity, BarChart2, BookOpen, Building2, CalendarCheck, CheckSquare,
  ChevronDown, ChevronRight, ChevronsUpDown, Clock, Compass, CreditCard, FileText, Gauge,
  Headphones, Kanban, Layers, LayoutDashboard, LogOut, Mail, MessageSquare, Moon,
  Package, Plug, Send, Server, Settings, ShieldCheck, SlidersHorizontal, Sun,
  TrendingUp, UserCheck, UserPlus, Users, Zap,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  capability?: string;
  managerOnly?: boolean;
  platformAdminOnly?: boolean;
}

interface NavigationSection {
  label: string;
  items: NavigationItem[];
}

const platformOverview = { label: 'Software Overview', path: '/app/platform/dashboard', icon: LayoutDashboard };
const clientOverview = { label: 'Overview', path: '/app/dashboard', icon: LayoutDashboard, capability: 'dashboard' };
const setupLinks: NavigationItem[] = [
  { label: 'Meta Setup', path: '/app/settings', icon: Settings },
  { label: 'Setup Checklist', path: '/app/onboarding', icon: Compass },
  { label: 'Help & Support', path: '/app/help-support', icon: Headphones },
];

const platformSections: NavigationSection[] = [
  {
    label: 'Clients',
    items: [
      { label: 'Client Workspaces', path: '/app/platform/tenants', icon: Layers },
      { label: 'Services', path: '/app/platform/services', icon: Package, platformAdminOnly: true },
    ],
  },
  {
    label: 'Platform Administration',
    items: [
      { label: 'Users', path: '/app/platform/users', icon: Users },
      { label: 'Support & Escalations', path: '/app/platform/support', icon: Headphones },
      { label: 'Security & Audit', path: '/app/platform/audit', icon: FileText },
    ],
  },
];

const clientSections: NavigationSection[] = [
  {
    label: 'WhatsApp',
    items: [
      { label: 'WhatsApp Inbox', path: '/app/inbox', icon: MessageSquare, capability: 'inbox' },
      { label: 'Saved Replies', path: '/app/saved-replies', icon: BookOpen, capability: 'inbox' },
      { label: 'Delivery Activity', path: '/app/delivery-activity', icon: Send, capability: 'inbox', managerOnly: true },
      { label: 'Consent Directory', path: '/app/consent', icon: ShieldCheck, capability: 'growth' },
      { label: 'Workflow Automations', path: '/app/automations', icon: Zap, capability: 'automations' },
      { label: 'Growth & Broadcasts', path: '/app/growth', icon: TrendingUp, capability: 'growth' },
      { label: 'Integration Centre', path: '/app/integrations', icon: Plug, capability: 'integrations' },
      { label: 'Connection & Profile', path: '/app/settings', icon: Settings, capability: 'whatsapp_settings' },
    ],
  },
  {
    label: 'CRM',
    items: [
      { label: 'Work Queue', path: '/app/work-queue', icon: Clock, capability: 'work_queue' },
      { label: 'Contacts', path: '/app/contacts', icon: Users, capability: 'contacts' },
      { label: 'Companies', path: '/app/companies', icon: Building2, capability: 'companies' },
      { label: 'Deals Pipeline', path: '/app/deals', icon: Kanban, capability: 'deals' },
      { label: 'Tasks & Activities', path: '/app/tasks', icon: CheckSquare, capability: 'tasks' },
    ],
  },
  {
    label: 'Business',
    items: [
      { label: 'Bookings', path: '/app/bookings', icon: CalendarCheck, capability: 'bookings' },
      { label: 'Catalog Services', path: '/app/services', icon: Package, capability: 'services' },
      { label: 'Knowledge Base', path: '/app/knowledge', icon: BookOpen, capability: 'knowledge' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Team & Staff', path: '/app/team', icon: UserCheck, capability: 'team' },
      { label: 'Subscription & Payments', path: '/app/subscription', icon: CreditCard, managerOnly: true },
      { label: 'Setup Checklist', path: '/app/onboarding', icon: Compass, capability: 'onboarding' },
      { label: 'Reports', path: '/app/reports', icon: BarChart2, capability: 'reports' },
      { label: 'Usage & Quotas', path: '/app/usage', icon: Gauge, capability: 'dashboard' },
      { label: 'Support & Onboarding', path: '/app/support', icon: Headphones, capability: 'support' },
      { label: 'Help & Support', path: '/app/help-support', icon: Headphones, capability: 'help_support' },
    ],
  },
];

function SidebarSection({ label, activePath, startOpen, children }: {
  label: string;
  activePath?: string;
  startOpen: boolean;
  children: React.ReactNode;
}) {
  const details = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    if (activePath && details.current) details.current.open = true;
  }, [activePath]);

  return (
    <details ref={details} className="sidebar-section" open={startOpen}>
      <summary className="sidebar-section-label">
        <span>{label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="sidebar-section-items">{children}</div>
    </details>
  );
}

interface SidebarProps {
  currentPath: string;
  consoleMode: boolean;
  isOpen: boolean;
  darkMode?: boolean;
  onNavigate: (path: string) => void;
}

export function Sidebar({ currentPath, consoleMode, isOpen, darkMode = false, onNavigate }: SidebarProps) {
  const { user, tenant, membership, capabilities } = useAuth();
  const sidebar = useRef<HTMLElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const pathname = currentPath.split('?')[0].replace(/\/$/, '');
  const activePath = pathname === '/app/platform/operations' ? '/app/platform/users' : pathname;
  const setupLocked = !consoleMode && tenant?.meta_setup_required === true && tenant?.meta_setup_ready !== true;
  const manager = membership?.role === 'OWNER' || membership?.role === 'ADMIN' || user?.is_superuser;
  const platformAdmin = user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : user?.is_superuser;
  const name = user?.full_name || user?.username || 'My Account';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const subtitle = user?.email || (consoleMode
    ? (user?.is_superuser ? 'Super Admin' : 'Platform operator')
    : (membership?.role_display || 'Client Staff'));

  useLayoutEffect(() => {
    const nav = navigation.current;
    const marker = highlight.current;
    if (!nav || !marker) return;

    const positionHighlight = () => {
      const row = nav.querySelector<HTMLElement>('.sidebar-item[aria-current="page"]');
      if (!row || !row.getClientRects().length || row.closest('details:not([open])')) {
        nav.removeAttribute('data-highlight');
        return;
      }

      const { top, height } = row.getBoundingClientRect();
      marker.style.transform = `translateY(${top - nav.getBoundingClientRect().top + nav.scrollTop}px)`;
      marker.style.height = `${height}px`;
      nav.setAttribute('data-highlight', '');
    };

    positionHighlight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(positionHighlight);
    observer.observe(nav);
    Array.from(nav.children).filter(child => child !== marker).forEach(child => observer.observe(child));
    return () => observer.disconnect();
  }, [activePath, capabilities, consoleMode, isOpen, manager, setupLocked]);

  useEffect(() => {
    if (!isOpen) return;
    const active = sidebar.current?.querySelector<HTMLElement>('nav [aria-current="page"]');
    const first = sidebar.current?.querySelector<HTMLElement>('nav > button, nav summary');
    (active?.closest('details:not([open])') ? first : active ?? first)?.focus();
  }, [isOpen]);

  const canShow = (item: NavigationItem) =>
    (!item.managerOnly || manager) && (!item.platformAdminOnly || platformAdmin) &&
    (!item.capability || capabilities[item.capability]?.allowed === true);

  const renderItem = ({ label, path, icon: Icon }: NavigationItem) => (
    <button
      key={path}
      type="button"
      className="sidebar-item"
      title={collapsed ? label : undefined}
      aria-current={activePath === path ? 'page' : undefined}
      onClick={() => onNavigate(path)}
    >
      <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
      {!collapsed && <span>{label}</span>}
    </button>
  );

  return (
    <aside
      ref={sidebar}
      id="workspace-navigation"
      className={`workspace-sidebar${isOpen ? ' is-open' : ''}${collapsed ? ' is-collapsed' : ''}${darkMode ? ' is-dark' : ''}`}
    >
      <div className="sidebar-brand">
        <div className="sidebar-brand-mark" aria-hidden="true">
          <img src="/static/apple-touch-icon.png" alt="" width={34} height={34} />
        </div>
        {!collapsed && (
          <div className="sidebar-brand-text">
            <div className="sidebar-brand-name">Neoriz</div>
            <div className="sidebar-brand-context">{consoleMode ? 'Platform Plan' : (tenant?.name || 'Workspace')}</div>
          </div>
        )}
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={() => setCollapsed(c => !c)}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <ChevronsUpDown size={15} />
        </button>
      </div>
      {!consoleMode && !collapsed && <div className="workspace-mobile-switcher"><WorkspaceSwitcher /></div>}

      <nav ref={navigation} className="sidebar-navigation" aria-label={consoleMode ? 'Software management' : 'Client workspace'}>
        <div ref={highlight} className="sidebar-highlight" aria-hidden="true" />
        {setupLocked ? setupLinks.map(renderItem) : (
          <>
            <div className="sidebar-group">
              {[consoleMode ? platformOverview : clientOverview].filter(canShow).map(renderItem)}
            </div>
            {(consoleMode ? platformSections : clientSections).map(({ label, items }) => {
              const visible = items.filter(canShow);
              if (!visible.length) return null;
              return (
                <div key={label} className="sidebar-group">
                  <div className="sidebar-divider" />
                  {!collapsed && <div className="sidebar-group-label">{label}</div>}
                  {visible.map(renderItem)}
                </div>
              );
            })}
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-account" aria-label="My Account"
          title={collapsed ? name : undefined}
          aria-current={activePath === '/app/account' ? 'page' : undefined}
          onClick={() => onNavigate('/app/account')}>
          <span className="sidebar-avatar" aria-hidden="true">{initials}</span>
          {!collapsed && (
            <span className="sidebar-identity">
              <strong>{name}</strong>
              <span>{subtitle}</span>
            </span>
          )}
        </button>
        {!collapsed && (
          <a href="/logout/" className="sidebar-logout" aria-label="Sign out" title="Sign out">
            <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
          </a>
        )}
      </div>
    </aside>
  );
}
