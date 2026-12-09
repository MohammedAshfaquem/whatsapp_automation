import { LoadingState } from '../components/LoadingState';
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye } from 'lucide-react';
import toast from 'react-hot-toast';
import { fetchApi, type ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ClientSetupLink, type ClientSetup } from '../components/ClientSetupLink';
import { ServiceOffersPanel } from '../components/services/ServiceOffersPanel';
import type { Service } from '../types';

interface AssignableClient { id: number; name: string; email: string }
type OwnerAssignment = { owner_email: string; owner_username: string } & Partial<ClientSetup>;

function AssignClientOwner({ tenantId, onAssign, onNavigate }: {
  tenantId: number;
  onAssign: (owner: OwnerAssignment) => void;
  onNavigate: (path: string) => void;
}) {
  const [clients, setClients] = useState<AssignableClient[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    fetchApi<{ clients: AssignableClient[] }>('/api/platform/operations/users/unassigned-clients/')
      .then(data => { if (current) setClients(data.clients); })
      .catch(() => { if (current) setError('Could not load client users.'); });
    return () => { current = false; };
  }, []);

  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const clientId = Number(new FormData(event.currentTarget).get('client_user_id'));
    if (!clientId) return;
    setError('');
    setSaving(true);
    try {
      const result = await fetchApi<OwnerAssignment>(`/api/platform/tenants/${tenantId}/assign-owner/`, {
        method: 'POST', body: JSON.stringify({ client_user_id: clientId }),
      });
      onAssign(result);
      toast.success('Client owner assigned.');
    } catch (cause) {
      setError((cause as Partial<ApiError> | null)?.error || 'Could not assign the client owner.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ borderTop: '1px solid var(--border)', marginTop: '1rem', paddingTop: '1rem' }}>
      {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
      {!clients && !error && <LoadingState label="Loading client users…" />}
      {clients?.length === 0 && <p>No unassigned client users. <button className="btn btn-sm btn-secondary" type="button" onClick={() => onNavigate('/app/platform/users/new')}>Add user</button></p>}
      {!!clients?.length && (
        <form onSubmit={assign} aria-busy={saving}>
          <label htmlFor="assign-client-owner">Assign client user</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', alignItems: 'center', marginTop: '.35rem' }}>
            <select id="assign-client-owner" name="client_user_id" className="form-input" required disabled={saving} defaultValue="" style={{ width: 'min(100%, 24rem)' }}>
              <option value="">Select a client user</option>
              {clients.map(client => <option key={client.id} value={client.id}>{client.name ? `${client.name} (${client.email})` : client.email}</option>)}
            </select>
            <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>{saving ? 'Assigning…' : 'Assign as owner'}</button>
          </div>
        </form>
      )}
    </div>
  );
}

function ClientServiceOffers({ client }: { client: { id: number; name: string } }) {
  const [opened, setOpened] = useState(false);
  const [services, setServices] = useState<Service[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!opened) return;
    let current = true;
    fetchApi<{ services: Service[] }>(`/api/platform/tenants/${client.id}/services/`)
      .then(data => { if (current) setServices(data.services); })
      .catch(cause => { if (current) setError(cause?.error || 'Could not load client services.'); });
    return () => { current = false; };
  }, [client.id, opened]);

  return (
    <details className="card" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
      <summary style={{ cursor: 'pointer', fontSize: '.95rem', fontWeight: 700 }}>Service offers</summary>
      {opened && (
        <div style={{ marginTop: '1rem' }}>
          {error ? <p role="alert">{error}</p>
            : services ? <ServiceOffersPanel client={client} services={services} />
              : <LoadingState label="Loading client services…" />}
        </div>
      )}
    </details>
  );
}

export const PlatformTenantDetailPage: React.FC<{
  tenantId: number;
  onNavigate: (path: string) => void;
}> = ({ tenantId, onNavigate }) => {
  const { inspectTenant, user } = useAuth();
  const canManageOffers = user?.platform_role ? user.platform_role === 'SUPER_ADMIN' : user?.is_superuser;
  const [tenant, setTenant] = useState<any | null>(null);
  const [meta, setMeta] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ownerSetup, setOwnerSetup] = useState<ClientSetup>();

  const [phoneId, setPhoneId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [testRecipient, setTestRecipient] = useState('');
  const [testMode, setTestMode] = useState<'text' | 'template'>('text');
  const [testMessage, setTestMessage] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDetails = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetchApi<{ tenant: any; meta: any }>(`/api/platform/tenants/${tenantId}/details/`);
      setTenant(res.tenant);
      setMeta(res.meta);
      setPhoneId(res.meta?.phone_number_id || '');
      setWabaId(res.meta?.business_account_id || '');
      setVerifyToken(res.meta?.verify_token || '');
      setAccessToken('');
      setAppSecret('');
      setTestRecipient((prev) => prev || res.tenant?.whatsapp_number || '');
      setTestMessage((prev) => prev || `Test message from ${res.tenant?.name || 'WhatsApp'} config.`);
    } catch (err: any) {
      setError(err?.error || 'Could not load client details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setOwnerSetup(undefined);
    loadDetails();
  }, [tenantId]);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingMeta(true);
      setError(null);
      setNotice(null);
      const res = await fetchApi<{ message: string }>(`/api/platform/tenants/${tenantId}/details/`, {
        method: 'POST',
        body: JSON.stringify({
          phone_number_id: phoneId.trim(),
          business_account_id: wabaId.trim(),
          verify_token: verifyToken.trim(),
          access_token: accessToken.trim(),
          app_secret: appSecret.trim(),
        }),
      });
      const msg = res.message || 'Meta configuration saved.';
      setNotice(msg);
      toast.success(msg);
      await loadDetails();
    } catch (err: any) {
      const msg = err?.error || 'Could not save Meta configuration.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleVerifyMeta = async () => {
    try {
      setVerifying(true);
      setError(null);
      setNotice(null);
      const res = await fetchApi<{ message: string }>(`/api/platform/tenants/${tenantId}/meta-verify/`, {
        method: 'POST',
      });
      const msg = res.message || 'Meta configuration verified.';
      setNotice(msg);
      toast.success(msg);
      await loadDetails();
    } catch (err: any) {
      const msg = err?.message || err?.error || 'Meta verification failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setVerifying(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSendingTest(true);
      setError(null);
      setNotice(null);
      const res = await fetchApi<{ message: string; provider_message_id?: string }>(
        `/api/platform/tenants/${tenantId}/meta-test-send/`,
        {
          method: 'POST',
          body: JSON.stringify({
            recipient_phone: testRecipient.trim(),
            mode: testMode,
            message: testMessage.trim(),
          }),
        }
      );
      const fullMsg = res.provider_message_id
        ? `${res.message} (Message ID: ${res.provider_message_id})`
        : res.message;
      setNotice(fullMsg);
      toast.success(res.message || 'Test message sent.');
      await loadDetails();
    } catch (err: any) {
      const msg = err?.message || err?.error || 'Failed to send test message.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSendingTest(false);
    }
  };

  const handleOutboundPause = async () => {
    if (!tenant) return;
    const nextPaused = !tenant.outbound_paused;
    const reason = nextPaused ? (window.prompt('Optional reason for pausing outbound WhatsApp:', '') || '') : '';
    try {
      await fetchApi(`/api/platform/tenants/${tenantId}/outbound-pause/`, {
        method: 'POST',
        body: JSON.stringify({ paused: nextPaused, reason }),
      });
      toast.success(nextPaused ? 'Outbound WhatsApp paused.' : 'Outbound WhatsApp resumed.');
      await loadDetails();
    } catch (err: any) {
      toast.error(err?.error || 'Could not update outbound pause state.');
    }
  };

  const handleSoftDelete = async () => {
    if (!tenant) return;
    if (tenant.is_active && !window.confirm(`Suspend "${tenant.name}"? They will not be able to send or receive messages until reactivated.`)) {
      return;
    }
    try {
      await fetchApi(`/api/platform/tenants/${tenantId}/toggle/`, { method: 'POST' });
      toast.success(tenant.is_active ? `Suspended "${tenant.name}".` : `Activated "${tenant.name}".`);
      await loadDetails();
    } catch (err: any) {
      toast.error(err?.error || 'Could not update client status.');
    }
  };

  const handleDeletePermanently = async () => {
    if (!tenant) return;
    if (!window.confirm(`Permanently delete "${tenant.name}" and all its data? This cannot be undone.`)) {
      return;
    }
    try {
      setDeleting(true);
      const res = await fetchApi<{ message: string }>(`/api/platform/tenants/${tenantId}/delete/`, { method: 'POST' });
      toast.success(res.message || `Deleted "${tenant.name}".`);
      onNavigate('/app/platform/tenants');
    } catch (err: any) {
      toast.error(err?.error || 'Could not delete client.');
    } finally {
      setDeleting(false);
    }
  };

  const handleInspect = async () => {
    await inspectTenant(tenantId);
    onNavigate('/app/dashboard');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '58rem', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button type="button" onClick={() => onNavigate('/app/platform/tenants')} className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} /> Back to Clients
          </button>
          <div>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0 }}>
              {tenant ? tenant.name : 'Client Details'}
            </h1>
            {tenant && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {tenant.slug} {tenant.whatsapp_number ? `· ${tenant.whatsapp_number}` : ''}
              </div>
            )}
          </div>
        </div>
        {tenant && (
          <span className={`badge ${tenant.is_active ? 'badge-green' : 'badge-red'}`}>
            {tenant.is_active ? 'Active' : 'Suspended'}
          </span>
        )}
      </div>

      {error && (
        <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}
      {notice && (
        <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.85rem', overflowWrap: 'anywhere' }}>
          {notice}
        </div>
      )}

      {loading && !tenant ? (
        <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px' }}>
          <LoadingState label="Loading client details..." />
        </div>
      ) : tenant && (
        <>
          {/* Entered Client Details */}
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1.25rem' }}>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.75rem' }}>Client Details</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem 1.25rem', fontSize: '0.85rem' }}>
              <div><span style={{ color: 'var(--text-muted)' }}>Business Name:</span> <strong>{tenant.name}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>WhatsApp Number:</span> <strong>{tenant.whatsapp_number || '—'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Owner Email:</span> <strong>{tenant.owner_email || '—'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Plan:</span> <strong>{tenant.plan_name || tenant.plan}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Status:</span> <strong>{tenant.is_active ? 'Active' : 'Suspended'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Meta Status:</span> <strong>{meta?.ready ? `Verified (${meta.display_phone_number || tenant.whatsapp_number})` : (meta?.reason || 'Not configured')}</strong></div>
            </div>
            {tenant.id === tenantId && tenant.is_active && tenant.has_owner === false && user?.is_superuser && (
              <AssignClientOwner key={tenantId} tenantId={tenantId} onNavigate={onNavigate} onAssign={owner => {
                setTenant((current: any) => ({ ...current, owner_email: owner.owner_email, owner_username: owner.owner_username, has_owner: true }));
                if (owner.activation_url) setOwnerSetup({ activation_url: owner.activation_url, email: owner.owner_email, workspace: tenant.name });
              }} />
            )}
            {ownerSetup && <ClientSetupLink setup={ownerSetup} />}
          </div>

          {tenant.is_active && canManageOffers && (
            <ClientServiceOffers key={tenantId} client={{ id: tenantId, name: tenant.name }} />
          )}

          {/* Meta Config (5 fields) */}
          <form onSubmit={handleSaveMeta} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Meta WhatsApp Config</div>
              <button
                type="button"
                onClick={handleVerifyMeta}
                disabled={verifying || !meta?.phone_number_id}
                className="btn btn-sm btn-secondary"
                title={!meta?.phone_number_id ? 'Save Meta config first' : 'Verify Meta credentials'}
              >
                {verifying ? 'Verifying...' : 'Verify Meta Config'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Phone Number ID *</label>
                <input type="text" required value={phoneId} onChange={(e) => setPhoneId(e.target.value)} placeholder="1432169266641522" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Business Account ID (WABA) *</label>
                <input type="text" required value={wabaId} onChange={(e) => setWabaId(e.target.value)} placeholder="1170352185515741" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Access Token {meta?.has_access_token ? `(Saved: ${meta.access_token_masked})` : '*'}</label>
                <input type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder={meta?.has_access_token ? 'Leave blank to keep saved token' : 'EAA...'} className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Verify Token</label>
                <input type="text" value={verifyToken} onChange={(e) => setVerifyToken(e.target.value)} placeholder="mySecret123" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Meta App Secret {meta?.has_app_secret ? '(Saved)' : '*'}</label>
              <input type="password" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder={meta?.has_app_secret ? 'Leave blank to keep saved secret' : 'App secret'} className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" disabled={savingMeta} className="btn btn-primary btn-sm">
                {savingMeta ? 'Saving...' : 'Save Meta Config'}
              </button>
            </div>
          </form>

          {/* Test Config */}
          <form onSubmit={handleSendTest} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1.25rem' }}>
            <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Test Config (Send Test WhatsApp Message)</div>
            {!meta?.phone_number_id && (
              <div style={{ fontSize: '0.8rem', color: 'var(--warning)' }}>
                Save the Meta WhatsApp Config above first before verifying or sending a test message.
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Test Recipient *</label>
                <input type="tel" required pattern="\+[1-9][0-9]{7,14}" value={testRecipient} onChange={(e) => setTestRecipient(e.target.value)} placeholder="+919876543210" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Test Type</label>
                <select value={testMode} onChange={(e) => setTestMode(e.target.value as 'text' | 'template')} className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }}>
                  <option value="text">Text Message (Production — needs 24h chat window)</option>
                  <option value="template">Template: hello_world (Meta Sandbox Test Number only)</option>
                </select>
              </div>
            </div>
            {testMode === 'text' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>Message</label>
                <input type="text" value={testMessage} onChange={(e) => setTestMessage(e.target.value)} placeholder="Test message..." className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" disabled={sendingTest || !meta?.phone_number_id} className="btn btn-primary btn-sm">
                {sendingTest ? 'Sending...' : 'Send Test Message'}
              </button>
            </div>
          </form>

          {/* Workspace Actions */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={handleInspect} className="btn btn-sm btn-secondary">
                <Eye size={13} /> Inspect Workspace
              </button>
              <button type="button" onClick={handleOutboundPause} className="btn btn-sm btn-secondary">
                {tenant.outbound_paused ? 'Resume Outbound' : 'Pause Outbound'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={handleSoftDelete} className="btn btn-sm btn-secondary" style={{ color: tenant.is_active ? '#b45309' : '#047857', borderColor: tenant.is_active ? '#f59e0b' : '#10b981' }}>
                {tenant.is_active ? 'Soft Delete (Suspend)' : 'Restore (Activate)'}
              </button>
              <button type="button" onClick={handleDeletePermanently} disabled={deleting} className="btn btn-sm btn-secondary" style={{ color: '#b91c1c', borderColor: '#fca5a5' }}>
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
