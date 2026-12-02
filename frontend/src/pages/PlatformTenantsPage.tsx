import { Modal } from '../components/Modal';
import React, { useEffect, useState } from 'react';
import { fetchApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import {
  Plus,
  Search,
  Eye,
  Check,
  Copy,
  Edit,
} from 'lucide-react';

export const PlatformTenantsPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { inspectTenant } = useAuth();
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedTenant,setFocusedTenant] = useState(new URLSearchParams(window.location.search).get('tenant_id') || '');

  // Provisioning Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [showMetaFields, setShowMetaFields] = useState(false);

  // Form Fields (minimal required + optional Meta config)
  const [name, setName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [plan, setPlan] = useState('GROWTH');
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState('');
  const [metaBusinessAccountId, setMetaBusinessAccountId] = useState('');
  const [metaVerifyToken, setMetaVerifyToken] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Activation Link Modal after provisioning
  const [createdResult, setCreatedResult] = useState<{
    tenantName: string;
    activationUrl?: string;
    ownerUsername?: string;
  } | null>(null);

  // Client Details & Meta Test Modal
  const [detailTenant, setDetailTenant] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailNotice, setDetailNotice] = useState<string | null>(null);
  const [detailMeta, setDetailMeta] = useState<any | null>(null);
  const [dPhoneId, setDPhoneId] = useState('');
  const [dWabaId, setDWabaId] = useState('');
  const [dVerifyToken, setDVerifyToken] = useState('');
  const [dAccessToken, setDAccessToken] = useState('');
  const [dAppSecret, setDAppSecret] = useState('');
  const [dSavingMeta, setDSavingMeta] = useState(false);
  const [dVerifying, setDVerifying] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [testMode, setTestMode] = useState<'template' | 'text'>('text');
  const [testMessage, setTestMessage] = useState('');
  const [dSendingTest, setDSendingTest] = useState(false);

  // Quick Test Modal (from row "Test" button)
  const [quickTestTenant, setQuickTestTenant] = useState<any | null>(null);
  const [quickTestPhone, setQuickTestPhone] = useState('');
  const [quickTestMsg, setQuickTestMsg] = useState('');
  const [quickTestSending, setQuickTestSending] = useState(false);
  const [quickTestError, setQuickTestError] = useState<string | null>(null);

  // Edit Workspace Modal
  const [editingTenant, setEditingTenant] = useState<any | null>(null);
  const [editLogoUrl, setEditLogoUrl] = useState('');
  const [editTimezone, setEditTimezone] = useState('');
  const [editContactEmail, setEditContactEmail] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const loadTenants = async () => {
    try {
      setLoading(true);
      const data = await fetchApi<{ tenants: any[] }>('/api/platform/tenants/');
      setTenants(data.tenants || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTenants();
  }, []);

  const handleActivationLink = async (tenant: any) => {
    try {
      const result = await fetchApi<{activation_url:string;owner_username:string}>(`/api/platform/tenants/${tenant.id}/activation/`, {method:'POST'});
      setCreatedResult({tenantName:tenant.name,activationUrl:result.activation_url,ownerUsername:result.owner_username});
    } catch (error:any) { alert(error.error || 'Could not generate client setup link.'); }
  };

  const handleToggle = async (tenantId: number) => {
    try {
      await fetchApi(`/api/platform/tenants/${tenantId}/toggle/`, { method: 'POST' });
      await loadTenants();
    } catch (err: any) {
      alert(err?.error || 'Could not toggle workspace status');
    }
  };

  const handleOutboundPause = async (t: any) => {
    const nextPaused = !t.outbound_paused;
    const reason = nextPaused ? (window.prompt('Optional reason for pausing outbound WhatsApp:', t.outbound_pause_reason || '') || '') : '';
    try {
      await fetchApi(`/api/platform/tenants/${t.id}/outbound-pause/`, {
        method: 'POST',
        body: JSON.stringify({ paused: nextPaused, reason }),
      });
      await loadTenants();
    } catch (err: any) {
      alert(err?.error || 'Could not update outbound pause state');
    }
  };

  const handleInspect = async (tenantId: number) => {
    await inspectTenant(tenantId);
    onNavigate('/app/dashboard');
  };

  const openClientDetails = async (tenantId: number) => {
    setDetailTenant({ id: tenantId });
    setDetailLoading(true);
    setDetailError(null);
    setDetailNotice(null);
    try {
      const res = await fetchApi<{ tenant: any; meta: any }>(`/api/platform/tenants/${tenantId}/details/`);
      setDetailTenant(res.tenant);
      setDetailMeta(res.meta);
      setDPhoneId(res.meta?.phone_number_id || '');
      setDWabaId(res.meta?.business_account_id || '');
      setDVerifyToken(res.meta?.verify_token || '');
      setDAccessToken('');
      setDAppSecret('');
      setTestRecipient(res.tenant?.whatsapp_number || '');
      setTestMessage(`Test message from ${res.tenant?.name || 'WhatsApp'} config.`);
    } catch (err: any) {
      setDetailError(err?.error || 'Could not load client details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveDetailMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTenant?.id) return;
    try {
      setDSavingMeta(true);
      setDetailError(null);
      setDetailNotice(null);
      const res = await fetchApi<{ message: string }>(`/api/platform/tenants/${detailTenant.id}/details/`, {
        method: 'POST',
        body: JSON.stringify({
          phone_number_id: dPhoneId.trim(),
          business_account_id: dWabaId.trim(),
          verify_token: dVerifyToken.trim(),
          access_token: dAccessToken.trim(),
          app_secret: dAppSecret.trim(),
        }),
      });
      setDetailNotice(res.message || 'Meta configuration saved.');
      toast.success(res.message || 'Meta configuration saved.');
      await openClientDetails(detailTenant.id);
      await loadTenants();
    } catch (err: any) {
      const msg = err?.error || 'Could not save Meta configuration.';
      setDetailError(msg);
      toast.error(msg);
    } finally {
      setDSavingMeta(false);
    }
  };

  const handleVerifyDetailMeta = async () => {
    if (!detailTenant?.id) return;
    try {
      setDVerifying(true);
      setDetailError(null);
      setDetailNotice(null);
      const res = await fetchApi<{ message: string }>(`/api/platform/tenants/${detailTenant.id}/meta-verify/`, {
        method: 'POST',
      });
      setDetailNotice(res.message || 'Meta configuration verified.');
      toast.success(res.message || 'Meta configuration verified.');
      await openClientDetails(detailTenant.id);
      await loadTenants();
    } catch (err: any) {
      const msg = err?.message || err?.error || 'Meta verification failed.';
      setDetailError(msg);
      toast.error(msg);
    } finally {
      setDVerifying(false);
    }
  };

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTenant?.id) return;
    try {
      setDSendingTest(true);
      setDetailError(null);
      setDetailNotice(null);
      const res = await fetchApi<{ message: string; provider_message_id?: string }>(
        `/api/platform/tenants/${detailTenant.id}/meta-test-send/`,
        {
          method: 'POST',
          body: JSON.stringify({
            recipient_phone: testRecipient.trim(),
            mode: testMode,
            message: testMessage.trim(),
          }),
        }
      );
      const okMsg = res.provider_message_id
        ? `${res.message} (Message ID: ${res.provider_message_id})`
        : res.message;
      setDetailNotice(okMsg);
      toast.success(res.message || 'Test message sent.');
      await openClientDetails(detailTenant.id);
      await loadTenants();
    } catch (err: any) {
      const msg = err?.message || err?.error || 'Failed to send test message.';
      setDetailError(msg);
      toast.error(msg);
    } finally {
      setDSendingTest(false);
    }
  };

  const openQuickTest = (t: any) => {
    setQuickTestTenant(t);
    setQuickTestPhone(t.whatsapp_number || '');
    setQuickTestMsg(`Test message from ${t.name}`);
    setQuickTestError(null);
  };

  const handleQuickTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTestTenant?.id) return;
    try {
      setQuickTestSending(true);
      setQuickTestError(null);
      const res = await fetchApi<{ message: string; provider_message_id?: string }>(
        `/api/platform/tenants/${quickTestTenant.id}/meta-test-send/`,
        {
          method: 'POST',
          body: JSON.stringify({
            recipient_phone: quickTestPhone.trim(),
            mode: 'text',
            message: quickTestMsg.trim(),
          }),
        }
      );
      toast.success(res.message || `Test message sent to ${quickTestPhone.trim()}`);
      setQuickTestTenant(null);
    } catch (err: any) {
      const msg = err?.message || err?.error || 'Failed to send test message.';
      setQuickTestError(msg);
      toast.error(msg);
    } finally {
      setQuickTestSending(false);
    }
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Client business name is required.');
      return;
    }
    if (!/^\+[1-9][0-9]{7,14}$/.test(whatsappNumber.trim())) {
      setError('Enter a valid business WhatsApp number in international format, e.g. +919876543210.');
      return;
    }
    if (!adminEmail.trim()) {
      setError('Owner / admin email is required.');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      const res = await fetchApi<{
        status: string;
        tenant: { id: number; name: string; slug: string; logo_url?: string; owner_username?: string };
        activation_url?: string;
        message: string;
      }>('/api/platform/tenants/', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          whatsapp_number: whatsappNumber.trim(),
          contact_email: adminEmail.trim(),
          admin_email: adminEmail.trim(),
          plan,
          admin_mode: 'new',
          meta_config: {
            access_token: metaAccessToken.trim(),
            phone_number_id: metaPhoneNumberId.trim(),
            business_account_id: metaBusinessAccountId.trim(),
            verify_token: metaVerifyToken.trim(),
            app_secret: metaAppSecret.trim(),
          },
        }),
      });

      setShowAddModal(false);
      toast.success(res.message || `Client "${res.tenant.name}" created.`);
      setCreatedResult({
        tenantName: res.tenant.name,
        activationUrl: res.activation_url,
        ownerUsername: res.tenant.owner_username,
      });

      // Reset form
      setName('');
      setWhatsappNumber('');
      setAdminEmail('');
      setMetaAccessToken('');
      setMetaPhoneNumberId('');
      setMetaBusinessAccountId('');
      setMetaVerifyToken('');
      setMetaAppSecret('');
      setShowMetaFields(false);

      await loadTenants();
    } catch (err: any) {
      setError(err?.error || 'Could not provision client workspace');
    } finally {
      setSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenant) return;

    try {
      setEditSaving(true);
      await fetchApi(`/api/platform/tenants/${editingTenant.id}/update/`, {
        method: 'POST',
        body: JSON.stringify({
          logo_url: editLogoUrl.trim(),
          timezone: editTimezone.trim(),
          contact_email: editContactEmail.trim(),
          contact_phone: editContactPhone.trim(),
        }),
      });
      setEditingTenant(null);
      await loadTenants();
    } catch (err: any) {
      alert(err?.error || 'Could not update workspace details');
    } finally {
      setEditSaving(false);
    }
  };

  const filteredTenants = tenants.filter(t => !focusedTenant || String(t.id) === focusedTenant).filter(
    (t) =>
      t.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.slug?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.owner_username?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: '85rem', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: "var(--text-main)" }}>Client Workspaces Directory</h1>
            <span style={{ fontSize: '0.75rem', background: 'var(--primary-light)', color: "var(--primary)", border: '1px solid var(--primary-border)', padding: '0.2rem 0.5rem', borderRadius: '4px', fontWeight: 700 }}>
              Super Admin Console
            </span>
          </div>
          <p style={{ fontSize: '0.875rem', color: "var(--text-muted)" }}>
            Guided client provisioning, branding logos, plan entitlement bundles, and explicit support inspection.
          </p>
        </div>

        <button onClick={() => { setError(null); setShowAddModal(true); }} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
          <Plus size={16} /> Provision Client Workspace
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', background: "var(--bg-card)", padding: '0.75rem 1rem', borderRadius: '8px', border: "1px solid var(--border)" }}>
        <Search size={18} style={{ color: "var(--text-muted)" }} />
        <input
          type="text"
          placeholder="Search by client name, slug, or administrator..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ background: 'transparent', border: 'none', color: "var(--text-main)", fontSize: '0.9rem', outline: 'none', width: '100%' }}
        />
        <span style={{ fontSize: '0.8rem', color: "var(--text-muted)", whiteSpace: 'nowrap' }}>
          {filteredTenants.length} of {tenants.length} Workspaces {focusedTenant && <button className="btn btn-secondary" onClick={()=>setFocusedTenant('')}>Show all workspaces</button>}
        </span>
      </div>

      {/* Workspaces Table */}
      <div className="table-container" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '10px', overflow: 'hidden' }}>
        <table className="custom-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)", background: "var(--bg-card)" }}>
              <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: "var(--text-muted)", textTransform: 'uppercase' }}>Client Branding</th>
              <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: "var(--text-muted)", textTransform: 'uppercase' }}>Workspace &amp; Slug</th>
              <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: "var(--text-muted)", textTransform: 'uppercase' }}>Administrator</th>
              <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: "var(--text-muted)", textTransform: 'uppercase' }}>Plan &amp; Capacity</th>
              <th style={{ padding: '0.85rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: "var(--text-muted)", textTransform: 'uppercase' }}>Status</th>
              <th style={{ padding: '0.85rem 1rem', textAlign: 'right', fontSize: '0.75rem', fontWeight: 700, color: "var(--text-muted)", textTransform: 'uppercase' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: "var(--text-muted)" }}>
                  Loading workspaces...
                </td>
              </tr>
            ) : filteredTenants.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: "var(--text-muted)" }}>
                  No client workspaces found matching your filter.
                </td>
              </tr>
            ) : (
              filteredTenants.map((t) => (
                <tr key={t.id} style={{ borderBottom: "1px solid var(--border)" }}>
                  {/* Logo Column */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      {t.logo_url ? (
                        <img
                          src={t.logo_url}
                          alt={t.name}
                          style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '8px',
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
                            width: '36px',
                            height: '36px',
                            borderRadius: '8px',
                            backgroundColor: "var(--primary-light)",
                            color: "var(--primary)",
                            fontWeight: 800,
                            fontSize: '0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid #059669',
                          }}
                        >
                          {t.name.substring(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <button
                          type="button"
                          onClick={() => openClientDetails(t.id)}
                          style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', fontWeight: 700, color: "var(--text-main)", fontSize: '0.9rem' }}
                          title="View entered details and test Meta config"
                        >
                          {t.name}
                        </button><div style={{fontSize:'.75rem',color:t.meta_setup_required && !t.meta_setup_ready ? "var(--warning)" : "var(--primary)"}}>{t.meta_setup_required ? (t.meta_setup_ready ? 'Meta connected' : 'Meta setup required') : 'Existing workspace'}{t.whatsapp_number ? ' · '+t.whatsapp_number : ''}</div>
                        <div style={{ fontSize: '0.75rem', color: "var(--text-muted)" }}>{t.timezone || 'Asia/Kolkata'}</div>
                      </div>
                    </div>
                  </td>

                  {/* Slug & Contact */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: "var(--primary)" }}>{t.slug}</div>
                    {t.contact_email && (
                      <div style={{ fontSize: '0.75rem', color: "var(--text-muted)" }}>{t.contact_email}</div>
                    )}
                  </td>

                  {/* Administrator */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ fontWeight: 600, color: "var(--text-main)", fontSize: '0.85rem' }}>@{t.owner_username}</div>
                    {t.owner_email && <div style={{ fontSize: '0.75rem', color: "var(--text-muted)" }}>{t.owner_email}</div>}
                    {t.owner_activation_pending && <button className="btn btn-secondary" onClick={()=>handleActivationLink(t)}>Generate setup link</button>}
                  </td>

                  {/* Plan & Capacity */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="badge badge-gray" style={{ fontWeight: 700 }}>
                        {t.plan_name || t.plan}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: "var(--text-muted)" }}>
                        {t.staff_count}/{t.max_staff} seats
                      </span>
                    </div>
                  </td>

                  {/* Status */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'flex-start' }}>
                      <button
                        onClick={() => handleToggle(t.id)}
                        className={`badge ${t.is_active ? 'badge-green' : 'badge-red'}`}
                        style={{ cursor: 'pointer', border: 'none' }}
                        title="Click to toggle Active / Suspended status"
                      >
                        {t.is_active ? 'Active' : 'Suspended'}
                      </button>
                      {t.outbound_paused && (
                        <span className="badge badge-amber" style={{ fontSize: '0.68rem' }}>Outbound Paused</span>
                      )}
                      {t.grace_until && (
                        <span className="badge badge-gray" style={{ fontSize: '0.68rem' }}>Grace: {t.grace_until}</span>
                      )}
                    </div>
                  </td>

                  {/* Actions */}
                  <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button
                        onClick={() => handleOutboundPause(t)}
                        className="btn btn-sm btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                      >
                        {t.outbound_paused ? 'Resume Outbound' : 'Pause Outbound'}
                      </button>
                      <button
                        onClick={() => {
                          setEditingTenant(t);
                          setEditLogoUrl(t.logo_url || '');
                          setEditTimezone(t.timezone || 'Asia/Kolkata');
                          setEditContactEmail(t.contact_email || '');
                          setEditContactPhone(t.contact_phone || '');
                        }}
                        className="btn btn-sm btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                        title="Edit branding and details"
                      >
                        <Edit size={13} /> Edit
                      </button>

                      <button
                        onClick={() => openQuickTest(t)}
                        className="btn btn-sm btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                        title="Send a quick test WhatsApp message"
                      >
                        Test
                      </button>

                      <button
                        onClick={() => openClientDetails(t.id)}
                        className="btn btn-sm btn-primary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                        title="View entered client details and test Meta config"
                      >
                        Details
                      </button>

                      <button
                        onClick={() => handleInspect(t.id)}
                        className="btn btn-sm btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', borderColor: '#3b82f6', color: "var(--primary)" }}
                        title="Open client workspace"
                      >
                        <Eye size={13} /> Inspect
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Client Modal (Minimal Details + Optional Meta Config) */}
      {showAddModal && (
        <Modal title="Add Client Workspace" onClose={() => setShowAddModal(false)} maxWidth="580px" zIndex={100} style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '12px', padding: '1.75rem', width: '100%', maxWidth: '580px', boxShadow: '0 25px 60px -12px rgba(15, 58, 38, 0.18)' }}>
          {error && (
            <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem', fontSize: '0.85rem' }}>
              {error}
            </div>
          )}

          <form onSubmit={handleProvision} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label htmlFor="provision-client-name" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Client Business Name *</label>
              <input id="provision-client-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Apex Dental Clinic" className="form-input" style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label htmlFor="provision-whatsapp-number" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>WhatsApp Number *</label>
                <input id="provision-whatsapp-number" type="tel" required pattern="\+[1-9][0-9]{7,14}" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="+919876543210" className="form-input" style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
              </div>
              <div>
                <label htmlFor="provision-admin-email" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Owner / Admin Email *</label>
                <input id="provision-admin-email" type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="owner@client.com" className="form-input" style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
              </div>
            </div>

            <div>
              <label htmlFor="provision-plan" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Plan</label>
              <select id="provision-plan" value={plan} onChange={(e) => setPlan(e.target.value)} className="form-input" style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }}>
                <option value="STARTER">Starter</option>
                <option value="GROWTH">Growth</option>
                <option value="PRO">Pro</option>
                <option value="ENTERPRISE">Enterprise</option>
              </select>
            </div>

            <div style={{ borderTop: "1px solid var(--border)", paddingTop: '0.75rem' }}>
              <button type="button" onClick={() => setShowMetaFields((v) => !v)} className="btn btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}>
                {showMetaFields ? 'Hide Meta WhatsApp Config' : '+ Add Meta WhatsApp Config (Optional)'}
              </button>
              <div style={{ fontSize: '0.75rem', color: "var(--text-muted)", marginTop: '0.35rem' }}>
                Leave blank if the client will connect their own Meta credentials after activation.
              </div>
            </div>

            {showMetaFields && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', background: "var(--bg-card-hover)", padding: '1rem', borderRadius: '8px', border: "1px solid var(--border)" }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.25rem' }}>Access Token (`WHATSAPP_ACCESS_TOKEN`)</label>
                  <input type="password" value={metaAccessToken} onChange={(e) => setMetaAccessToken(e.target.value)} placeholder="EAA..." className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.25rem' }}>Phone Number ID</label>
                    <input type="text" value={metaPhoneNumberId} onChange={(e) => setMetaPhoneNumberId(e.target.value)} placeholder="e.g. 1432169266641522" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.25rem' }}>Business Account ID (WABA)</label>
                    <input type="text" value={metaBusinessAccountId} onChange={(e) => setMetaBusinessAccountId(e.target.value)} placeholder="e.g. 1170352185515741" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.25rem' }}>Verify Token</label>
                    <input type="text" value={metaVerifyToken} onChange={(e) => setMetaVerifyToken(e.target.value)} placeholder="Webhook verify token" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.25rem' }}>Meta App Secret</label>
                    <input type="password" value={metaAppSecret} onChange={(e) => setMetaAppSecret(e.target.value)} placeholder="App secret" className="form-input" style={{ width: '100%', padding: '0.55rem 0.75rem', background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }} />
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', borderTop: "1px solid var(--border)", paddingTop: '1rem' }}>
              <button type="button" onClick={() => setShowAddModal(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn btn-primary" style={{ fontWeight: 700 }}>
                {saving ? 'Creating...' : 'Create Client'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Activation URL Result Modal */}
      {createdResult && (
        <Modal title="Client Access & Activation" onClose={() => setCreatedResult(null)} maxWidth="580px" zIndex={110} style={{ background: "var(--bg-card)", border: '1px solid #10b981', borderRadius: '12px', padding: '2rem', width: '100%', maxWidth: '580px', boxShadow: '0 25px 60px -12px rgba(15, 58, 38, 0.18)' }}>

            <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: "var(--primary-light)", color: "var(--primary)", display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
              <Check size={24} />
            </div>

            <p style={{ fontSize: '0.875rem', color: "var(--text-muted)", textAlign: 'center', marginBottom: '1.5rem' }}>
              Workspace <strong>"{createdResult.tenantName}"</strong> has been created with administrator <strong>@{createdResult.ownerUsername}</strong>.
            </p>

            {createdResult.activationUrl && (
              <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '8px', padding: '1rem', marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: "var(--primary)", marginBottom: '0.35rem' }}>
                  Single-Use Expiring Activation Link (48 hours):
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="text"
                    readOnly
                    value={createdResult.activationUrl}
                    style={{ flex: 1, padding: '0.5rem', background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--primary)", fontSize: '0.8rem', fontFamily: 'monospace' }}
                  />
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(createdResult.activationUrl!);
                      alert('Activation URL copied to clipboard!');
                    }}
                    className="btn btn-secondary"
                    style={{ padding: '0.5rem 0.75rem', fontSize: '0.8rem' }}
                    title="Copy Link"
                  >
                    <Copy size={14} /> Copy
                  </button>
                </div>
                <div style={{ fontSize: '0.725rem', color: "var(--text-muted)", marginTop: '0.35rem' }}>
                  Copy and send this full link to the client by email or WhatsApp. It is not emailed automatically. Generating a new link invalidates the previous unused link. The client can open it without an existing login and choose their password.
                </div>
              </div>
            )}

            <button onClick={() => setCreatedResult(null)} className="btn btn-primary" style={{ width: '100%', padding: '0.75rem', fontWeight: 700 }}>
              Close
            </button>

        </Modal>
      )}

      {/* Quick Test Message Modal */}
      {quickTestTenant && (
        <Modal
          title={`Send Test Message — ${quickTestTenant.name}`}
          onClose={() => setQuickTestTenant(null)}
          maxWidth="460px"
          zIndex={106}
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '12px', padding: '1.5rem', width: '100%', maxWidth: '460px' }}
        >
          {quickTestError && (
            <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem', fontSize: '0.85rem' }}>
              {quickTestError}
            </div>
          )}
          <form onSubmit={handleQuickTestSend} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.3rem' }}>Phone Number *</label>
              <input
                type="tel"
                required
                pattern="\+[1-9][0-9]{7,14}"
                value={quickTestPhone}
                onChange={(e) => setQuickTestPhone(e.target.value)}
                placeholder="+919876543210"
                className="form-input"
                style={{ width: '100%', padding: '0.6rem 0.8rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.3rem' }}>Message *</label>
              <textarea
                required
                rows={3}
                value={quickTestMsg}
                onChange={(e) => setQuickTestMsg(e.target.value)}
                placeholder="Type your test message..."
                className="form-input"
                style={{ width: '100%', padding: '0.6rem 0.8rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px', resize: 'vertical' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', paddingTop: '0.5rem' }}>
              <button type="button" onClick={() => setQuickTestTenant(null)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={quickTestSending} className="btn btn-primary" style={{ fontWeight: 700 }}>
                {quickTestSending ? 'Sending...' : 'Send Test'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Client Details & Meta Config Test Modal */}
      {detailTenant && (
        <Modal
          title={detailTenant.name ? `Client Details — ${detailTenant.name}` : 'Client Details'}
          onClose={() => setDetailTenant(null)}
          maxWidth="660px"
          zIndex={105}
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '12px', padding: '1.75rem', width: '100%', maxWidth: '660px' }}
        >
          {detailLoading && !detailTenant.name ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading client details...</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {detailError && (
                <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239', padding: '0.75rem', borderRadius: '6px', fontSize: '0.85rem' }}>
                  {detailError}
                </div>
              )}
              {detailNotice && (
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', padding: '0.75rem', borderRadius: '6px', fontSize: '0.85rem' }}>
                  {detailNotice}
                </div>
              )}

              {/* Entered Client Details */}
              <div style={{ background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '8px', padding: '1rem' }}>
                <div style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: '0.65rem', color: 'var(--text-main)' }}>Client Details</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem 1rem', fontSize: '0.82rem' }}>
                  <div><span style={{ color: 'var(--text-muted)' }}>Business Name:</span> <strong>{detailTenant.name}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>WhatsApp Number:</span> <strong>{detailTenant.whatsapp_number || '—'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Owner Email:</span> <strong>{detailTenant.owner_email || detailTenant.contact_email || '—'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Plan:</span> <strong>{detailTenant.plan_name || detailTenant.plan}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Status:</span> <strong>{detailTenant.is_active ? 'Active' : 'Suspended'}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Meta Status:</span> <strong>{detailMeta?.ready ? `Verified (${detailMeta.display_phone_number || detailTenant.whatsapp_number})` : (detailMeta?.reason || 'Not configured')}</strong></div>
                </div>
              </div>

              {/* Meta Config (5 fields) */}
              <form onSubmit={handleSaveDetailMeta} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', border: '1px solid var(--border)', borderRadius: '8px', padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-main)' }}>Meta WhatsApp Config</div>
                  <button
                    type="button"
                    onClick={handleVerifyDetailMeta}
                    disabled={dVerifying || !detailMeta?.phone_number_id}
                    className="btn btn-sm btn-secondary"
                    title={!detailMeta?.phone_number_id ? 'Save Meta config first' : 'Verify Meta credentials'}
                  >
                    {dVerifying ? 'Verifying...' : 'Verify Meta Config'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Phone Number ID *</label>
                    <input type="text" required value={dPhoneId} onChange={(e) => setDPhoneId(e.target.value)} placeholder="1432169266641522" className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Business Account ID (WABA) *</label>
                    <input type="text" required value={dWabaId} onChange={(e) => setDWabaId(e.target.value)} placeholder="1170352185515741" className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Access Token {detailMeta?.has_access_token ? `(Saved: ${detailMeta.access_token_masked})` : '*'}</label>
                    <input type="password" value={dAccessToken} onChange={(e) => setDAccessToken(e.target.value)} placeholder={detailMeta?.has_access_token ? 'Leave blank to keep saved token' : 'EAA...'} className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Verify Token</label>
                    <input type="text" value={dVerifyToken} onChange={(e) => setDVerifyToken(e.target.value)} placeholder="mySecret123" className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Meta App Secret {detailMeta?.has_app_secret ? '(Saved)' : '*'}</label>
                  <input type="password" value={dAppSecret} onChange={(e) => setDAppSecret(e.target.value)} placeholder={detailMeta?.has_app_secret ? 'Leave blank to keep saved secret' : 'App secret'} className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" disabled={dSavingMeta} className="btn btn-primary btn-sm">
                    {dSavingMeta ? 'Saving...' : 'Save Meta Config'}
                  </button>
                </div>
              </form>

              {/* Test Message Send */}
              <form onSubmit={handleSendTestMessage} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', border: '1px solid var(--border)', borderRadius: '8px', padding: '1rem' }}>
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-main)' }}>Test Config (Send Test WhatsApp Message)</div>
                {!detailMeta?.phone_number_id && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--warning)' }}>
                    Save the Meta WhatsApp Config above first before verifying or sending a test message.
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Test Recipient *</label>
                    <input type="tel" required pattern="\+[1-9][0-9]{7,14}" value={testRecipient} onChange={(e) => setTestRecipient(e.target.value)} placeholder="+919876543210" className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Test Type</label>
                    <select value={testMode} onChange={(e) => setTestMode(e.target.value as 'template' | 'text')} className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }}>
                      <option value="text">Text Message (Production — needs 24h chat window)</option>
                      <option value="template">Template: hello_world (Meta Sandbox Test Number only)</option>
                    </select>
                  </div>
                </div>
                {testMode === 'text' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>Message</label>
                    <input type="text" value={testMessage} onChange={(e) => setTestMessage(e.target.value)} placeholder="Test message..." className="form-input" style={{ width: '100%', padding: '0.5rem 0.75rem', background: 'var(--bg-card-hover)', border: '1px solid var(--border)', borderRadius: '6px' }} />
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" disabled={dSendingTest || !detailMeta?.phone_number_id} className="btn btn-primary btn-sm">
                    {dSendingTest ? 'Sending...' : 'Send Test Message'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </Modal>
      )}

      {/* Edit Workspace Modal */}
      {editingTenant && (
        <Modal title={`Edit Workspace: ${editingTenant.name}`} onClose={() => setEditingTenant(null)} maxWidth="540px" zIndex={100} style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: '12px', padding: '2rem', width: '100%', maxWidth: '540px' }}>

            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Client Logo URL</label>
                <input
                  type="url"
                  value={editLogoUrl}
                  onChange={(e) => setEditLogoUrl(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Primary Timezone</label>
                <input
                  type="text"
                  value={editTimezone}
                  onChange={(e) => setEditTimezone(e.target.value)}
                  placeholder="Asia/Kolkata"
                  style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Contact Email</label>
                  <input
                    type="email"
                    value={editContactEmail}
                    onChange={(e) => setEditContactEmail(e.target.value)}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: "var(--text-main)", marginBottom: '0.35rem' }}>Contact Phone</label>
                  <input
                    type="text"
                    value={editContactPhone}
                    onChange={(e) => setEditContactPhone(e.target.value)}
                    style={{ width: '100%', padding: '0.65rem 0.85rem', background: "var(--bg-card-hover)", border: "1px solid var(--border)", borderRadius: '6px', color: "var(--text-main)" }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem', borderTop: "1px solid var(--border)", paddingTop: '1rem' }}>
                <button type="button" onClick={() => setEditingTenant(null)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={editSaving} className="btn btn-primary" style={{ fontWeight: 700 }}>
                  {editSaving ? 'Saving...' : 'Save Workspace Changes'}
                </button>
              </div>
            </form>

        </Modal>
      )}
    </div>
  );
};
