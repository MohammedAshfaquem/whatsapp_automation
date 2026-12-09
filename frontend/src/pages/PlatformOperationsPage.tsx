import { LoadingState } from '../components/LoadingState';
import React, { useEffect, useRef, useState } from 'react';
import { fetchApi } from '../api/client';
import { Pencil, Plus, RefreshCw, Search } from 'lucide-react';
import { RowActions } from '../components/RowActions';
import './platform-directory.css';
const clientGroups = [{title:'WhatsApp diagnostics',resources:['deliveries','webhooks','templates']}];
type Row = Record<string, any>;
type Result = { items: Row[]; total: number; page: number; page_size: number };
const label = (s: string) => s.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const display = (v: any): string => v == null ? '—' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'object' ? JSON.stringify(v) : String(v);
const errorText = (e: any) => e?.error || e?.message || 'Unable to load operations.';
export const PlatformOperationsPage: React.FC<{ onNavigate?: (path: string) => void; canAddClientUser?: boolean }> = ({ onNavigate, canAddClientUser }) => (
  <OperationsTable onNavigate={onNavigate} canAddClientUser={canAddClientUser} />
);
export const ClientDiagnostics: React.FC = () => <OperationsTable client />;
const OperationsTable: React.FC<{ client?: boolean; onNavigate?: (path: string) => void; canAddClientUser?: boolean }> = ({ client = false, onNavigate, canAddClientUser }) => {
  const groups=clientGroups;
  const base=client ? '/api/client/operations' : '/api/platform/operations';
  const detailVersion = useRef(0);
  const [resource, setResource] = useState(client ? 'deliveries' : 'users');
  const [draft, setDraft] = useState(() => {
    const params = new URLSearchParams(location.search);
    return { tenant_id: client ? '' : params.get('tenant_id') || '', status: '', q: client ? '' : params.get('q') || '' };
  });
  const [filters, setFilters] = useState(draft);
  const [page, setPage] = useState(() => {
    const value = Number(new URLSearchParams(location.search).get('page'));
    return !client && Number.isSafeInteger(value) && value > 0 ? value : 1;
  });
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Result>({ items: [], total: 0, page: 1, page_size: 25 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  useEffect(() => {
    let active = true;
    detailVersion.current += 1; setDetailLoading(false);
    setLoading(true); setError(''); setDetail(null);
    const params = new URLSearchParams({ ...filters, page: String(page) });
    fetchApi<Result>(`${base}/${resource}/?${params}`).then(result => { if (active) setData(result); }).catch(e => { if (active) setError(errorText(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; detailVersion.current += 1; };
  }, [resource, filters, page, revision]);
  const inspect = async (row: Row) => {
    const version = ++detailVersion.current;
    setDetail(null); setDetailLoading(true); setError('');
    try { const result = await fetchApi<{ item: Row }>(`${base}/${resource}/${row.id}/`); if (version === detailVersion.current) setDetail(result.item); }
    catch (e) { if (version === detailVersion.current) setError(errorText(e)); }
    finally { if (version === detailVersion.current) setDetailLoading(false); }
  };
  const columns = Array.from(new Set(data.items.flatMap(row => Object.keys(row)))).filter(key => key !== 'tenant_url');
  const userEditQuery = new URLSearchParams();
  if (filters.q) userEditQuery.set('q', filters.q);
  if (filters.tenant_id) userEditQuery.set('tenant_id', filters.tenant_id);
  if (page > 1) userEditQuery.set('page', String(page));
  return <div className="platform-directory">
    <header className="platform-directory-heading">
      <div><h1>{client ? 'WhatsApp Diagnostics' : 'Users'}</h1><p>{client ? 'Review delivery failures, webhook activity and templates for this workspace.' : 'Manage user accounts and workspace access.'}</p></div>
      {canAddClientUser && <button type="button" className="btn btn-primary" onClick={() => onNavigate?.('/app/platform/users/new')}>
        <Plus size={16} aria-hidden="true" /> Add user
      </button>}
    </header>
    {client && <nav aria-label="Operations resources" style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>{groups.map(group => <div key={group.title}><h2 style={{ fontSize: '.8rem', color: "var(--text-muted)", marginBottom: '.5rem' }}>{group.title}</h2><div role="tablist" aria-label={group.title} style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>{group.resources.map(name => <button key={name} role="tab" aria-selected={resource === name} className={`btn btn-sm ${resource === name ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setResource(name); setPage(1); setDraft(v => ({ ...v, status: '' })); setFilters(v => ({ ...v, status: '' })); }}>{label(name)}</button>)}</div></div>)}</nav>}
    {!client && <form className="platform-directory-tools" onSubmit={event => { event.preventDefault(); setFilters({ ...draft }); setPage(1); }}>
      <label className="platform-directory-search">
        <Search size={16} aria-hidden="true" />
        <input type="search" aria-label="Search" placeholder="Find a user…" value={draft.q} onChange={event => setDraft({ ...draft, q: event.target.value })} />
      </label>
      <input className="platform-workspace-id" aria-label="Tenant ID" type="number" min={1} placeholder="Workspace ID" value={draft.tenant_id} onChange={event => setDraft({ ...draft, tenant_id: event.target.value })} />
      <button className="btn btn-secondary" type="submit">Apply filters</button>
      <button className="btn btn-secondary" type="button" aria-label="Refresh users" title="Refresh users" onClick={() => setRevision(value => value + 1)}><RefreshCw size={15} aria-hidden="true" /></button>
      {!loading && !error && <span className="platform-directory-count" aria-live="polite">{data.total} {data.total === 1 ? 'user' : 'users'}</span>}
    </form>}
    {client && (
    <form onSubmit={e => { e.preventDefault(); setFilters({ ...draft }); setPage(1); }} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '.75rem' }}>
      {((client ? ['status', 'q'] : ['tenant_id', 'q']) as Array<'tenant_id'|'status'|'q'>).map(key => <label key={key} style={{ display: 'grid', gap: '.35rem', color: "var(--text-main)" }}>{key === 'tenant_id' ? 'Tenant ID' : key === 'q' ? 'Search' : 'Status'}<input className="form-input" type={key === 'tenant_id' ? 'number' : 'text'} min={key === 'tenant_id' ? 1 : undefined} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} placeholder={key === 'status' ? 'All statuses' : ''} /></label>)}
      <button className="btn btn-primary" type="submit">Apply filters</button><button className="btn btn-secondary" type="button" onClick={() => setRevision(v => v + 1)}>Refresh</button>
    </form>
    )}
    {error && <div role="alert" style={{ color: "var(--danger)" }}>{error}</div>}
    {client ? <div className="table-container"><table className="custom-table"><caption style={{ textAlign: 'left', padding: '.75rem', color: "var(--text-muted)" }}>{label(resource)} · {data.total} records</caption><thead><tr>{columns.map(key => <th key={key}>{label(key)}</th>)}{resource === 'deliveries' && <th>Investigation</th>}</tr></thead><tbody>{loading ? <tr><td colSpan={columns.length + 1}><LoadingState variant="table" label="Loading operations..." /></td></tr> : error ? null : data.items.length === 0 ? <tr><td colSpan={columns.length + 1}>No records found.</td></tr> : data.items.map((row, index) => <tr key={row.id ?? index}>{columns.map(key => <td key={key} style={{ maxWidth: '24rem', overflowWrap: 'anywhere' }}>{display(row[key])}</td>)}{resource === 'deliveries' && <td><button className="btn btn-sm btn-secondary" onClick={() => inspect(row)}>Inspect {row.id}</button></td>}</tr>)}</tbody></table></div> :
      <div className="table-container">
        <table className="custom-table platform-directory-table" aria-busy={loading}>
          <thead><tr><th>Account</th><th>Role</th><th>Workspaces</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {loading || !data.items.length || error ? (
              <tr><td colSpan={5}>{loading ? <LoadingState variant="table" label="Loading users…" /> : error ? 'Users unavailable.' : 'No users found.'}</td></tr>
            ) : data.items.map(row => (
              <tr key={row.id}>
                <td><strong>{row.full_name || row.username}</strong><span className="platform-directory-subtext">{row.email || (row.full_name ? `@${row.username}` : '—')}</span></td>
                <td>{row.is_superuser || row.platform_role === 'SUPER_ADMIN' ? 'Super admin' : row.platform_role ? label(row.platform_role.toLowerCase()) : row.awaiting_workspace || row.workspaces?.length ? 'Client' : 'Standard user'}</td>
                <td>{row.workspaces?.length ? row.workspaces.map((workspace: Row) => (
                  <a className="platform-directory-workspace" key={workspace.tenant_id} href={`/app/platform/tenants?tenant_id=${encodeURIComponent(workspace.tenant_id)}`}>
                    {workspace.tenant_name}
                  </a>
                )) : '—'}</td>
                <td><span className={`tenant-status ${row.awaiting_workspace || row.client_setup_pending || row.admin_setup_pending ? 'is-pending' : row.is_active ? 'is-active' : 'is-inactive'}`}><span className="tenant-status-dot" aria-hidden="true" />{row.awaiting_workspace ? 'Awaiting workspace' : row.client_setup_pending || row.admin_setup_pending ? 'Setup pending' : row.is_active ? 'Active' : 'Inactive'}</span></td>
                <td style={{ textAlign: 'right' }}>
                  <RowActions name={row.full_name || row.username} actions={[{
                    label: 'Edit user',
                    icon: Pencil,
                    onSelect: () => {
                      const path = `/app/platform/users/${row.id}/edit${userEditQuery.size ? `?${userEditQuery}` : ''}`;
                      if (onNavigate) onNavigate(path);
                      else location.assign(path);
                    },
                  }]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    {(client || page > 1 || data.total > data.page_size) && <div className="platform-directory-pagination"><button className="btn btn-secondary" disabled={loading || page <= 1} onClick={() => setPage(v => v - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(data.total / data.page_size))}</span><button className="btn btn-secondary" disabled={loading || page * data.page_size >= data.total} onClick={() => setPage(v => v + 1)}>Next</button></div>}
    {detailLoading && <LoadingState label="Loading delivery details..." />}
    {detail && <section aria-label="Delivery details" style={{ background: "var(--bg-card)", padding: '1.25rem', border: "1px solid var(--border)", borderRadius: '.5rem' }}><h2>Delivery {detail.id}</h2>{detail.status === 'UNKNOWN' && <p style={{ color: "var(--warning)" }}>Manual inspection required: the provider outcome is unknown. Verify provider delivery before taking further action.</p>}{['FAILED', 'PENDING'].includes(detail.status) && (detail.attempts_exhausted ?? detail.attempts >= (detail.max_attempts ?? 3)) && <p style={{ color: "var(--danger)" }}>Attempts exhausted: this delivery has reached the automatic attempt limit. Review the failure reason and provider record.</p>}{detail.status === 'FAILED' && !(detail.attempts_exhausted ?? detail.attempts >= (detail.max_attempts ?? 3)) && <p style={{ color: "var(--danger)" }}>Delivery failed. Review the failure reason and attempts below.</p>}<dl style={{ display: 'grid', gridTemplateColumns: 'minmax(8rem, 12rem) 1fr', gap: '.6rem' }}>{Object.entries(detail).map(([key, value]) => <React.Fragment key={key}><dt style={{ color: "var(--text-muted)" }}>{label(key)}</dt><dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{display(value)}</dd></React.Fragment>)}</dl><button className="btn btn-secondary" onClick={() => setDetail(null)}>Close details</button></section>}
  </div>;
};

