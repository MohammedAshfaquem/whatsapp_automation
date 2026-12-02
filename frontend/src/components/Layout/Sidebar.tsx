import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  Activity, BarChart2, BookOpen, Building2, CalendarCheck, CheckSquare,
  ChevronDown, ChevronRight, Clock, Compass, CreditCard, FileText, Gauge,
  Headphones, Kanban, Layers, LayoutDashboard, LogOut, Mail, MessageSquare,
  Package, Plug, Send, Server, Settings, ShieldCheck, SlidersHorizontal,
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
      { label: 'Client Onboarding', path: '/app/platform/onboarding', icon: Compass },
      { label: 'Staff Access Requests', path: '/app/platform/staff-requests', icon: UserPlus },
    ],
  },
  {
    label: 'Billing & Plans',
    items: [
      { label: 'Subscriptions & Payments', path: '/app/platform/billing', icon: CreditCard },
      { label: 'Plans & Menus', path: '/app/platform/matrix', icon: SlidersHorizontal },
    ],
  },
  {
    label: 'Operations & Email',
    items: [
      { label: 'Operations Health', path: '/app/platform/health', icon: Activity },
      { label: 'Email Delivery', path: '/app/platform/emails', icon: Mail },
      { label: 'Email Provider', path: '/app/platform/email-provider', icon: Server },
    ],
  },
  {
    label: 'Platform Administration',
    items: [
      { label: 'Users', path: '/app/platform/users', icon: Users },
      { label: 'Support & Escalations', path: '/app/platform/support', icon: Headphones },
      { label: 'Security & Audit', path: '/app/platform/audit', icon: FileText },
      { label: 'System Settings', path: '/app/platform/system-settings', icon: Settings },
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
  onNavigate: (path: string) => void;
}

export function Sidebar({ currentPath, consoleMode, isOpen, onNavigate }: SidebarProps) {
  const { user, tenant, membership, capabilities } = useAuth();
  const sidebar = useRef<HTMLElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLDivElement>(null);
  const pathname = currentPath.split('?')[0].replace(/\/$/, '');
  const activePath = pathname === '/app/platform/operations' ? '/app/platform/users' : pathname;
  const setupLocked = !consoleMode && tenant?.meta_setup_required === true && tenant?.meta_setup_ready !== true;
  const manager = membership?.role === 'OWNER' || membership?.role === 'ADMIN' || user?.is_superuser;
  const platformAdmin = user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : user?.is_superuser;
  const name = user?.full_name || user?.username || 'My Account';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const role = consoleMode
    ? (user?.is_superuser ? 'Super Admin' : 'Platform operator')
    : (membership?.role_display || 'Client Staff');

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
      aria-current={activePath === path ? 'page' : undefined}
      onClick={() => onNavigate(path)}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );

  return (
    <aside ref={sidebar} id="workspace-navigation" className={`workspace-sidebar${isOpen ? ' is-open' : ''}`}>
      <div className="sidebar-brand">
        <img src="/static/logo.png" alt="" width={34} height={34} />
        <div>
          <div className="sidebar-brand-name">Neoriz Automation</div>
          <div className="sidebar-brand-context">{consoleMode ? 'Platform console' : 'Client workspace'}</div>
        </div>
      </div>
      {!consoleMode && <div className="workspace-mobile-switcher"><WorkspaceSwitcher /></div>}

      <nav ref={navigation} className="sidebar-navigation" aria-label={consoleMode ? 'Software management' : 'Client workspace'}>
        <div ref={highlight} className="sidebar-highlight" aria-hidden="true" />
        {setupLocked ? setupLinks.map(renderItem) : (
          <>
            {[consoleMode ? platformOverview : clientOverview].filter(canShow).map(renderItem)}
            {(consoleMode ? platformSections : clientSections).map(({ label, items }) => {
              const visible = items.filter(canShow);
              if (!visible.length) return null;
              return (
                <SidebarSection key={label} label={label} startOpen={consoleMode}
                  activePath={visible.some(item => item.path === activePath) ? activePath : undefined}>
                  {visible.map(renderItem)}
                </SidebarSection>
              );
            })}
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-account" aria-label="My Account"
          aria-current={activePath === '/app/account' ? 'page' : undefined}
          onClick={() => onNavigate('/app/account')}>
          <span className="sidebar-avatar" aria-hidden="true">{initials}</span>
          <span className="sidebar-identity">
            <strong>{name}</strong>
            <span>{role}</span>
          </span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
        <a href="/logout/" className="sidebar-logout" aria-label="Sign out" title="Sign out">
          <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
