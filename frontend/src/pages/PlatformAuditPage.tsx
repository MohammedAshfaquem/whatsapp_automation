import { LoadingState } from '../components/LoadingState';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { fetchApi } from '../api/client';
import './platform-directory.css';

interface AuditEntry {
  id: number;
  created_at: string;
  actor__username?: string | null;
  tenant__name?: string | null;
  action: string;
  summary: string;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
const eventNames: Record<string, string> = {
  TENANT_INSPECTED: 'Workspace inspected',
  TENANT_STATUS_CHANGED: 'Workspace status changed',
  TENANT_CREATED: 'Workspace created',
};
const eventName = (action: string) => eventNames[action] || action.toLowerCase().replaceAll('_', ' ').replace(/^./, value => value.toUpperCase());

export function PlatformAuditPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');

  useEffect(() => {
    let current = true;
    fetchApi<{ logs: AuditEntry[] }>('/api/platform/audit/')
      .then(data => { if (current) setLogs(data.logs || []); })
      .catch(cause => { if (current) setError(cause?.error || 'Could not load audit entries.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  const needle = query.trim().toLowerCase();
  const actions = Array.from(new Set(logs.map(log => log.action))).sort();
  const visible = logs.filter(log => (!action || log.action === action) && [
    log.actor__username || 'System', log.tenant__name || 'Platform', eventName(log.action), log.summary,
  ].some(value => value?.toLowerCase().includes(needle)));

  return (
    <section className="platform-directory">
      <header><h1>Security audit</h1><p>Review workspace changes and platform activity.</p></header>
      <div className="platform-directory-tools">
        <label className="platform-directory-search"><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search audit entries" placeholder="Find an audit entry…" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <select aria-label="Audit event type" value={action} onChange={event => setAction(event.target.value)}>
          <option value="">All event types</option>
          {actions.map(value => <option key={value} value={value}>{eventName(value)}</option>)}
        </select>
        {!loading && !error && <span className="platform-directory-count" aria-live="polite">{visible.length} of {logs.length} recent events</span>}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="table-container">
        <table className="custom-table platform-directory-table" aria-busy={loading}>
          <thead><tr><th>Event</th><th>Actor</th><th>Workspace</th><th>Time</th></tr></thead>
          <tbody>
            {visible.map(log => {
              const date = new Date(log.created_at);
              return <tr key={log.id}>
                <td><strong title={log.action}>{eventName(log.action)}</strong><span className="platform-directory-subtext">{log.summary}</span></td>
                <td>{log.actor__username ? `@${log.actor__username}` : 'System'}</td>
                <td>{log.tenant__name || 'Platform'}</td>
                <td><time dateTime={log.created_at}>{dateFormat.format(date)}<span className="platform-directory-subtext">{timeFormat.format(date)}</span></time></td>
              </tr>;
            })}
            {!visible.length && <tr><td colSpan={4}>{loading ? <LoadingState variant="table" label="Loading audit entries…" /> : error ? 'Audit entries unavailable.' : 'No audit entries match.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
