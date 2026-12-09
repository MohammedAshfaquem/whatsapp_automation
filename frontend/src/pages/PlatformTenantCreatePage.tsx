import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, ChevronDown, Copy, MessageSquare } from 'lucide-react';
import { fetchApi, type ApiError } from '../api/client';
import './platform-tenant-create.css';

interface CreatedWorkspace {
  tenant: { id: number; name: string; owner_username?: string; owner_email?: string };
  activation_url?: string | null;
}

const directoryPath = '/app/platform/tenants';

interface UnassignedClient { id: number; name: string; email: string }

export function PlatformTenantCreatePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CreatedWorkspace | null>(null);
  const [copyFeedback, setCopyFeedback] = useState('');
  const [clients, setClients] = useState<UnassignedClient[]>([]);
  const [clientId, setClientId] = useState('');
  const [clientLoadError, setClientLoadError] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => { headingRef.current?.focus(); }, [result]);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => {
    let current = true;
    fetchApi<{ clients: UnassignedClient[] }>('/api/platform/operations/users/unassigned-clients/')
      .then(data => { if (current) setClients(data.clients || []); })
      .catch(() => { if (current) setClientLoadError('Could not load unassigned client accounts.'); });
    return () => { current = false; };
  }, []);

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    const name = value('name');
    const phone = value('whatsapp_number');
    const email = value('admin_email');

    setError('');
    if (!name || (!clientId && !email)) {
      setError('Enter a business name and select a client account or enter the owner’s email.');
      return;
    }
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) {
      setError('Enter a valid business WhatsApp number with its country code, such as +919876543210.');
      return;
    }

    setSaving(true);
    try {
      const created = await fetchApi<CreatedWorkspace>('/api/platform/tenants/', {
        method: 'POST',
        body: JSON.stringify({
          name,
          whatsapp_number: phone,
          ...(clientId ? { client_user_id: Number(clientId) } : { contact_email: email, admin_email: email }),
          plan: value('plan'),
          admin_mode: 'new',
          meta_config: {
            access_token: value('access_token'),
            phone_number_id: value('phone_number_id'),
            business_account_id: value('business_account_id'),
            verify_token: value('verify_token'),
            app_secret: value('app_secret'),
          },
        }),
      });
      setResult(created);
    } catch (cause) {
      setError((cause as Partial<ApiError> | null)?.error || 'Could not create the workspace. Try again.');
    } finally {
      setSaving(false);
    }
  }

  async function copyActivationLink() {
    if (!result?.activation_url) return;
    try {
      await navigator.clipboard.writeText(result.activation_url);
      setCopyFeedback('Setup link copied.');
    } catch {
      setCopyFeedback('Clipboard unavailable. Select and copy the link manually.');
    }
  }

  return (
    <div className="client-create workspace-create-page">
      <button type="button" className="client-create-back" disabled={saving} onClick={() => onNavigate(directoryPath)}>
        <ArrowLeft size={16} aria-hidden="true" /> Client workspaces
      </button>

      {result ? (
        <>
          <header className="client-create-heading">
            <span className="client-create-icon"><Check size={22} aria-hidden="true" /></span>
            <div>
              <h1 ref={headingRef} tabIndex={-1}>Client workspace created</h1>
              <p>{result.tenant.name} is ready for its owner.</p>
            </div>
          </header>
          <section className="client-create-card" aria-labelledby="client-activation-title">
            <div className="client-create-section client-create-activation">
              <h2 id="client-activation-title">Client Access &amp; Activation</h2>
              {(result.tenant.owner_email || result.tenant.owner_username) && <p>Workspace owner <strong>{result.tenant.owner_email || result.tenant.owner_username}</strong></p>}
              {result.activation_url ? (
                <>
                  <label htmlFor="client-activation-url">Owner setup link</label>
                  <div className="client-create-copy">
                    <input id="client-activation-url" type="text" readOnly value={result.activation_url} aria-describedby="client-activation-help" />
                    <button type="button" className="btn btn-secondary" onClick={copyActivationLink}>
                      <Copy size={15} aria-hidden="true" /> Copy link
                    </button>
                  </div>
                  <p id="client-activation-help">Share this single-use link with the owner so they can set their password. It expires after 48 hours and is not emailed automatically.</p>
                  {copyFeedback && <p role="status">{copyFeedback}</p>}
                </>
              ) : <p>{clientId ? 'The owner can sign in with their email and existing password.' : 'You can find owner access options in the workspace directory.'}</p>}
            </div>
            <div className="client-create-footer">
              <button type="button" className="btn btn-primary" onClick={() => onNavigate(`${directoryPath}/${result.tenant.id}`)}>
                Open workspace details <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          <header className="client-create-heading">
            <span className="client-create-icon"><Building2 size={22} aria-hidden="true" /></span>
            <div>
              <h1 ref={headingRef} tabIndex={-1}>Add client</h1>
              <p>Create the workspace and assign an owner.</p>
            </div>
          </header>

          <form className="client-create-card" onSubmit={createWorkspace} aria-busy={saving}>
            {error && <p className="client-create-error" role="alert" ref={errorRef} tabIndex={-1}>{error}</p>}
            <fieldset disabled={saving} className="client-create-fieldset">
              <section className="client-create-section" aria-label="Workspace details">
                <div className="client-create-fields">
                  <div>
                    <label htmlFor="provision-client-name">Client business name <span aria-hidden="true">*</span></label>
                    <input id="provision-client-name" name="name" type="text" required maxLength={150} autoComplete="organization" placeholder="e.g. Apex Dental Clinic" />
                  </div>
                  <div>
                    <label htmlFor="provision-plan">Plan</label>
                    <select id="provision-plan" name="plan" defaultValue="GROWTH">
                      <option value="STARTER">Starter</option>
                      <option value="GROWTH">Growth</option>
                      <option value="PRO">Pro</option>
                      <option value="ENTERPRISE">Enterprise</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="provision-whatsapp-number">WhatsApp number <span aria-hidden="true">*</span></label>
                    <input id="provision-whatsapp-number" name="whatsapp_number" type="tel" required pattern="\+[1-9][0-9]{7,14}" placeholder="+919876543210" aria-describedby="provision-phone-hint" />
                    <p id="provision-phone-hint">Include the country code, without spaces.</p>
                  </div>
                  <div>
                    {clients.length > 0 && (
                      <>
                        <label htmlFor="provision-client-user">Client account</label>
                        <select id="provision-client-user" value={clientId} onChange={event => setClientId(event.target.value)}>
                          <option value="">Enter a new owner email</option>
                          {clients.map(client => <option key={client.id} value={client.id}>{client.name ? `${client.name} (${client.email})` : client.email}</option>)}
                        </select>
                      </>
                    )}
                    {!clientId && <div className={clients.length ? 'workspace-owner-email' : undefined}>
                      <label htmlFor="provision-admin-email">Owner email <span aria-hidden="true">*</span></label>
                      <input id="provision-admin-email" name="admin_email" type="email" required placeholder="owner@client.com" />
                    </div>}
                    {clientLoadError && <p role="status">{clientLoadError}</p>}
                  </div>
                </div>
              </section>

              <details className="client-create-meta">
                <summary>
                  <MessageSquare size={18} aria-hidden="true" />
                  <span>
                    <strong>Meta WhatsApp configuration <small>Optional</small></strong>
                    <span>The owner can connect Meta after activation.</span>
                  </span>
                  <ChevronDown size={17} className="client-create-chevron" aria-hidden="true" />
                </summary>
                <div className="client-create-fields client-create-meta-fields">
                  <div className="client-create-full">
                    <label htmlFor="provision-access-token">Access token</label>
                    <input id="provision-access-token" name="access_token" type="password" autoComplete="off" />
                  </div>
                  <div>
                    <label htmlFor="provision-meta-phone">Phone number ID</label>
                    <input id="provision-meta-phone" name="phone_number_id" type="text" inputMode="numeric" />
                  </div>
                  <div>
                    <label htmlFor="provision-meta-account">Business account ID</label>
                    <input id="provision-meta-account" name="business_account_id" type="text" inputMode="numeric" />
                  </div>
                  <div>
                    <label htmlFor="provision-verify-token">Verify token</label>
                    <input id="provision-verify-token" name="verify_token" type="password" autoComplete="off" />
                  </div>
                  <div>
                    <label htmlFor="provision-app-secret">App secret</label>
                    <input id="provision-app-secret" name="app_secret" type="password" autoComplete="off" />
                  </div>
                </div>
              </details>

              <div className="client-create-footer">
                <button type="button" className="btn btn-secondary" onClick={() => onNavigate(directoryPath)}>Cancel</button>
                <button type="submit" className="btn btn-primary">
                  {saving ? 'Creating client…' : 'Create client'}
                  {!saving && <ArrowRight size={16} aria-hidden="true" />}
                </button>
              </div>
            </fieldset>
          </form>
        </>
      )}
    </div>
  );
}
