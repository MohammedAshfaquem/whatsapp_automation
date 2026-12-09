import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchApi } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import {
  ArrowUpRight, CalendarCheck, Check, CircleAlert, FileText,
  MessageSquare, Users, UserCheck,
} from 'lucide-react';
import './dashboard.css';

export const DashboardPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { tenant, usage, membership, isInspecting } = useAuth();
  const setupPending = !isInspecting && tenant?.meta_setup_required === true && tenant.meta_setup_ready !== true;
  const [crmMetrics, setCrmMetrics] = useState<any>(null);
  const [recentActivities, setRecentActivities] = useState<any[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);

  useEffect(() => {
    if (setupPending) return;
    fetchApi('/api/crm/overview/')
      .then((data: any) => {
        setCrmMetrics(data.metrics);
        setRecentActivities(data.recent_activities || []);
      })
      .catch(() => {})
      .finally(() => setLoadingOverview(false));
  }, [setupPending]);

  if (setupPending) {
    return (
      <div className="dashboard-page">
        <header className="dashboard-welcome">
          <div className="dashboard-welcome-copy">
            <p className="dashboard-date">Your workspace</p>
            <h1>{tenant.name}</h1>
            <p className="dashboard-subtitle">Connect WhatsApp to start using the inbox and client tools.</p>
          </div>
          <button onClick={() => onNavigate('/app/settings?tab=whatsapp')} className="btn btn-primary dashboard-inbox-button">
            <MessageSquare size={17} aria-hidden="true" /> Set up WhatsApp
          </button>
        </header>
      </div>
    );
  }

  if (loadingOverview) return <LoadingState label="Loading workspace overview…" />;

  return (
    <div className="dashboard-page">
      <header className="dashboard-welcome">
        <div className="dashboard-welcome-copy">
          <p className="dashboard-date">Your workspace</p>
          <h1>{tenant?.name || 'Workspace overview'}</h1>
          <p className="dashboard-subtitle">Keep conversations moving and follow-ups close at hand.</p>
          <div className="dashboard-status-line">
            <span className="dashboard-status-dot" />
            <span>Workspace operational</span>
            {tenant?.plan_name && <span className="dashboard-status-detail">{tenant.plan_name} plan</span>}
            {membership?.role_display && <span className="dashboard-status-detail">{membership.role_display}</span>}
          </div>
        </div>
        <button onClick={() => onNavigate('/app/inbox')} className="btn btn-primary dashboard-inbox-button">
          <MessageSquare size={17} aria-hidden="true" /> Open WhatsApp inbox
        </button>
      </header>

      <div className="dashboard-primary-grid">
        <section className="dashboard-panel dashboard-tasks" aria-labelledby="dashboard-tasks-heading">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="dashboard-tasks-heading">Needs your attention</h2>
              <p>Follow-ups that are still in progress</p>
            </div>
            <button onClick={() => onNavigate('/app/tasks')} className="dashboard-text-action">
              All tasks <ArrowUpRight size={15} aria-hidden="true" />
            </button>
          </div>

          {recentActivities.length === 0 ? (
            <div className="dashboard-empty-state">
              <span className="dashboard-empty-icon"><Check size={18} aria-hidden="true" /></span>
              <div><strong>Nothing waiting on you</strong><span>New follow-ups will appear here.</span></div>
            </div>
          ) : (
            <div className="dashboard-task-list">
              {recentActivities.slice(0, 5).map((act) => (
                <div className="dashboard-task-row" key={act.id}>
                  <span className={`dashboard-task-priority${act.priority === 'HIGH' ? ' is-high' : ''}`} aria-hidden="true" />
                  <div className="dashboard-task-copy">
                    <strong>{act.title}</strong>
                    <span>{act.customer_name || 'No customer'} <span aria-hidden="true">·</span> {act.assigned_to || 'Team'}</span>
                  </div>
                  <span className="dashboard-task-status">{act.status}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dashboard-panel dashboard-usage" aria-labelledby="dashboard-usage-heading">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="dashboard-usage-heading">Workspace capacity</h2>
              <p>Current plan usage</p>
            </div>
            <button onClick={() => onNavigate('/app/usage')} className="dashboard-text-action">Details <ArrowUpRight size={15} aria-hidden="true" /></button>
          </div>
          {usage ? (
            <div className="dashboard-quota-list">
              <QuotaRow label="Messages" icon={<MessageSquare size={16} />} used={usage.messages.sent} limit={usage.messages.allowance} detail={`${usage.messages.remaining?.toLocaleString()} remaining`} />
              <QuotaRow label="Contacts" icon={<Users size={16} />} used={usage.contacts.count} limit={usage.contacts.limit} detail={`${usage.contacts.remaining?.toLocaleString()} available`} />
              <QuotaRow label="Knowledge files" icon={<FileText size={16} />} used={usage.documents.count} limit={usage.documents.limit} detail="AI reference library" />
              <QuotaRow label="Team seats" icon={<UserCheck size={16} />} used={usage.staff.count} limit={usage.staff.limit} detail="Active and invited" />
            </div>
          ) : <p className="dashboard-usage-loading">Usage details are unavailable.</p>}
        </section>
      </div>

      <section className="dashboard-metrics" aria-label="Customer and sales overview">
        <button className="dashboard-metric" onClick={() => onNavigate('/app/deals')}>
          <span className="dashboard-metric-label">Open pipeline</span>
          <strong>₹{crmMetrics?.pipeline_value ? Number(crmMetrics.pipeline_value).toLocaleString('en-IN') : '0'}</strong>
          <span>{crmMetrics?.open_deals_count || 0} active deals <ArrowUpRight size={14} aria-hidden="true" /></span>
        </button>
        <button className="dashboard-metric" onClick={() => onNavigate('/app/contacts')}>
          <span className="dashboard-metric-label">Contacts</span>
          <strong>{crmMetrics?.total_contacts?.toLocaleString() || '0'}</strong>
          <span>Across {crmMetrics?.total_companies || 0} companies <ArrowUpRight size={14} aria-hidden="true" /></span>
        </button>
        <button className="dashboard-metric" onClick={() => onNavigate('/app/tasks')}>
          <span className="dashboard-metric-label">Pending activities</span>
          <strong>{crmMetrics?.pending_activities_count || 0}</strong>
          <span className={crmMetrics?.overdue_activities_count ? 'is-alert' : ''}>
            {crmMetrics?.overdue_activities_count ? <CircleAlert size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
            {crmMetrics?.overdue_activities_count || 0} overdue
          </span>
        </button>
        <button className="dashboard-metric" onClick={() => onNavigate('/app/bookings')}>
          <span className="dashboard-metric-label">Recent bookings</span>
          <strong>{crmMetrics?.recent_bookings_count || 0}</strong>
          <span>Scheduled consultations <CalendarCheck size={14} aria-hidden="true" /></span>
        </button>
      </section>
    </div>
  );
};

function QuotaRow({ label, icon, used = 0, limit = 0, detail }: { label: string; icon: React.ReactNode; used?: number; limit?: number; detail: string }) {
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="dashboard-quota-row">
      <span className="dashboard-quota-icon" aria-hidden="true">{icon}</span>
      <div className="dashboard-quota-info">
        <div className="dashboard-quota-label"><strong>{label}</strong><span>{used?.toLocaleString()} / {limit?.toLocaleString()}</span></div>
        <div className="dashboard-quota-meter" role="progressbar" aria-label={`${label} used`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${percent}%` }} />
        </div>
        <span className="dashboard-quota-detail">{detail}</span>
      </div>
    </div>
  );
}
