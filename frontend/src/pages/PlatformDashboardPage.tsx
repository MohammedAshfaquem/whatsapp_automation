import { LoadingState } from '../components/LoadingState';
import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Layers, MessageSquare, MoreHorizontal, RefreshCw, Users } from 'lucide-react';
import { fetchApi } from '../api/client';

export const PlatformDashboardPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const [metrics, setMetrics] = useState<any>(null);
  const [monitoring, setMonitoring] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = () => {
    setLoading(true);
    Promise.all([
      fetchApi('/api/platform/metrics/'),
      fetchApi('/api/platform/monitoring/'),
      fetchApi<{ tenants: any[] }>('/api/platform/tenants/'),
    ])
      .then(([metricsData, monitoringData, tenantsData]) => {
        setMetrics(metricsData);
        setMonitoring(monitoringData);
        setTenants(tenantsData?.tenants || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalTenants = metrics?.total_tenants ?? 0;
  const activeTenants = metrics?.active_tenants ?? 0;
  const metaReadyCount = tenants.filter((t) => t.meta_setup_ready).length;
  const totalUsers = metrics?.total_users ?? 0;
  const totalMessages = metrics?.total_messages ?? 0;
  const totalBookings = metrics?.total_bookings ?? 0;

  const maxBar = Math.max(totalTenants, totalUsers, totalBookings, metaReadyCount, 1);
  const bars = [
    { label: 'Clients', value: totalTenants, color: '#a5b4fc' },
    { label: 'Active', value: activeTenants, color: '#818cf8' },
    { label: 'Meta Ready', value: metaReadyCount, color: '#6366f1' },
    { label: 'Users', value: totalUsers, color: '#4f46e5' },
  ];

  const cardStyle: React.CSSProperties = {
    background: '#ffffff',
    border: '1px solid var(--border)',
    borderRadius: '14px',
    padding: '1.15rem 1.25rem',
  };

  const pillStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0.28rem 0.75rem',
    borderRadius: '9999px',
    background: '#f4f5f7',
    border: '1px solid var(--border)',
    fontSize: '0.78rem',
    fontWeight: 600,
    color: '#111827',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem', maxWidth: '82rem', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <h1 style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em', margin: 0 }}>
            Overview
          </h1>
          <span style={pillStyle}>Platform</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{ ...pillStyle, background: '#ffffff', cursor: 'pointer' }}
          >
            <RefreshCw size={12} /> {loading ? 'Refreshing...' : 'Today'}
          </button>
        </div>
      </div>

      {/* 3 Clean KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div style={{ ...cardStyle, cursor: 'pointer' }} onClick={() => onNavigate('/app/platform/tenants')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>Client Workspaces</span>
            <span style={{ width: '28px', height: '28px', borderRadius: '8px', background: '#f4f5f7', display: 'grid', placeItems: 'center', color: '#4b5563' }}>
              <Layers size={14} />
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.55rem', fontWeight: 700, color: '#111827' }}>{totalTenants}</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#10b981' }}>{activeTenants} active</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Tenants</div>
        </div>

        <div style={{ ...cardStyle, cursor: 'pointer' }} onClick={() => onNavigate('/app/platform/users')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>Registered Users</span>
            <span style={{ width: '28px', height: '28px', borderRadius: '8px', background: '#f4f5f7', display: 'grid', placeItems: 'center', color: '#4b5563' }}>
              <Users size={14} />
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.55rem', fontWeight: 700, color: '#111827' }}>{totalUsers}</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#10b981' }}>Verified</span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Accounts</div>
        </div>

        <div style={{ ...cardStyle, cursor: 'pointer' }} onClick={() => onNavigate('/app/platform/audit')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>Messages &amp; Bookings</span>
            <span style={{ width: '28px', height: '28px', borderRadius: '8px', background: '#f4f5f7', display: 'grid', placeItems: 'center', color: '#4b5563' }}>
              <MessageSquare size={14} />
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.55rem', fontWeight: 700, color: '#111827' }}>{totalMessages}</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: monitoring?.failed_deliveries_count ? '#ef4444' : '#10b981' }}>
              {totalBookings} bookings
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Health: {monitoring?.overall_health || 'HEALTHY'}
          </div>
        </div>
      </div>

      {/* 2 Clean Visual Cards (Activity Curve + Breakdown Bars) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1rem' }}>
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <span style={pillStyle}>Activity</span>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#111827' }}>
              {totalMessages} <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 600 }}>msgs</span>
            </div>
          </div>
          <svg viewBox="0 0 360 110" style={{ width: '100%', height: '120px', overflow: 'visible' }} aria-hidden="true">
            <line x1="0" y1="25" x2="360" y2="25" stroke="#f3f4f6" strokeWidth="1" />
            <line x1="0" y1="55" x2="360" y2="55" stroke="#f3f4f6" strokeWidth="1" />
            <line x1="0" y1="85" x2="360" y2="85" stroke="#f3f4f6" strokeWidth="1" />
            <path
              d="M 10 85 C 45 78, 55 52, 85 58 C 115 64, 130 35, 165 44 C 195 52, 205 76, 235 62 C 265 48, 285 68, 310 42 C 330 22, 342 18, 355 12"
              fill="none"
              stroke="#6366f1"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: '#9ca3af', paddingTop: '0.25rem' }}>
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <span style={pillStyle}>Workspaces</span>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#111827' }}>
              {totalTenants} <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 600 }}>{metaReadyCount} Meta ready</span>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '1rem', alignItems: 'end', height: '132px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', justifyContent: 'center', height: '100%' }}>
              {bars.map((b) => (
                <div key={b.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.78rem', color: '#374151' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '9999px', background: b.color }} />
                    {b.label}
                  </span>
                  <strong style={{ color: '#111827' }}>{b.value}</strong>
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.65rem', alignItems: 'end', height: '100%', paddingTop: '0.5rem' }}>
              {bars.map((b) => {
                const pct = Math.max(18, Math.round((b.value / maxBar) * 100));
                return (
                  <div key={b.label} style={{ height: '100%', background: '#f4f5f7', borderRadius: '10px', display: 'flex', alignItems: 'flex-end', overflow: 'hidden' }}>
                    <div style={{ width: '100%', height: `${pct}%`, background: b.color, borderRadius: '10px', transition: 'height 250ms ease' }} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Clean Table Card */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
          <span style={pillStyle}>Client Workspaces</span>
          <button
            type="button"
            onClick={() => onNavigate('/app/platform/tenants')}
            style={{ ...pillStyle, background: '#ffffff', cursor: 'pointer' }}
            title="View all clients"
          >
            All <ArrowUpRight size={13} />
          </button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f9fafb', color: '#6b7280', fontSize: '0.74rem', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 0.9rem', fontWeight: 500, borderRadius: '8px 0 0 8px' }}>Client</th>
                <th style={{ padding: '0.65rem 0.9rem', fontWeight: 500 }}>WhatsApp</th>
                <th style={{ padding: '0.65rem 0.9rem', fontWeight: 500 }}>Status</th>
                <th style={{ padding: '0.65rem 0.9rem', fontWeight: 500 }}>Created</th>
                <th style={{ padding: '0.65rem 0.9rem', fontWeight: 500, textAlign: 'right', borderRadius: '0 8px 8px 0' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {tenants.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '1.75rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? <LoadingState variant="table" label="Loading workspaces..." /> : 'No client workspaces yet.'}
                  </td>
                </tr>
              ) : (
                tenants.slice(0, 5).map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onNavigate(`/app/platform/tenants/${t.id}`)}
                    style={{ borderBottom: '1px solid #f3f4f6', cursor: 'pointer' }}
                  >
                    <td style={{ padding: '0.75rem 0.9rem', fontWeight: 600, color: '#111827' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span style={{ width: '28px', height: '28px', borderRadius: '9999px', background: '#f4f5f7', border: '1px solid var(--border)', display: 'grid', placeItems: 'center', fontSize: '0.7rem', fontWeight: 700, color: '#374151' }}>
                          {t.name.substring(0, 2).toUpperCase()}
                        </span>
                        {t.name}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem 0.9rem', color: '#4b5563' }}>{t.whatsapp_number || '—'}</td>
                    <td style={{ padding: '0.75rem 0.9rem', color: t.is_active ? '#10b981' : '#ef4444', fontWeight: 500 }}>
                      {t.is_active ? (t.meta_setup_ready ? 'Connected' : 'Active') : 'Suspended'}
                    </td>
                    <td style={{ padding: '0.75rem 0.9rem', color: '#6b7280' }}>
                      {t.created_at ? new Date(t.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                    </td>
                    <td style={{ padding: '0.75rem 0.9rem', textAlign: 'right', color: '#6b7280' }}>
                      <MoreHorizontal size={16} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
