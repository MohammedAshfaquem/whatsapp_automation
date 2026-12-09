import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, UserRoundPlus } from 'lucide-react';
import { fetchApi, type ApiError } from '../api/client';
import { ClientSetupLink, type ClientSetup } from '../components/ClientSetupLink';
import './platform-tenant-create.css';

const usersPath = '/app/platform/users';

interface CreatedAccount {
  item: { email: string };
  activation_url?: string;
}

export function PlatformUserCreatePage({ onNavigate, canCreateSuperAdmin }: { onNavigate: (path: string) => void; canCreateSuperAdmin: boolean }) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [setup, setSetup] = useState<ClientSetup>();
  const [createdEmail, setCreatedEmail] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, [createdEmail]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      const result = await fetchApi<CreatedAccount>('/api/platform/operations/users/', {
        method: 'POST',
        body: JSON.stringify({
          full_name: String(fields.get('full_name') ?? '').trim(),
          email: String(fields.get('email') ?? '').trim(),
          role: fields.get('role'),
        }),
      });
      if (result.activation_url) {
        setSetup({ activation_url: result.activation_url, email: result.item.email, workspace: null });
      }
      setCreatedEmail(result.item.email);
    } catch (cause) {
      setError((cause as Partial<ApiError> | null)?.error || 'Could not create the user.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="client-create workspace-create-page">
      <button type="button" className="client-create-back" disabled={saving} onClick={() => onNavigate(usersPath)}>
        <ArrowLeft size={16} aria-hidden="true" /> Users
      </button>
      <header className="client-create-heading">
        <span className="client-create-icon" aria-hidden="true">{createdEmail ? <Check size={22} /> : <UserRoundPlus size={22} />}</span>
        <div>
          <h1 ref={heading} tabIndex={-1}>{createdEmail ? 'User created' : 'Add user'}</h1>
          {!createdEmail && <p>Choose the account role. Client workspace access is assigned when you add the client business.</p>}
        </div>
      </header>
      {createdEmail ? (
        <section className="client-create-card" aria-label="Account setup">
          <div className="client-create-section">
            {setup ? <ClientSetupLink setup={setup} /> : <p><strong>{createdEmail}</strong> is waiting for a workspace. Select this account when you add the client business.</p>}
          </div>
          <div className="client-create-footer">
            <button type="button" className={setup ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => onNavigate(usersPath)}>Done</button>
            {!setup && canCreateSuperAdmin && <button type="button" className="btn btn-primary" onClick={() => onNavigate('/app/platform/tenants/new')}>Add client business</button>}
          </div>
        </section>
      ) : (
            <form className="client-create-card" onSubmit={create} aria-busy={saving}>
              {error && <p role="alert" className="client-create-error">{error}</p>}
              <fieldset className="client-create-fieldset" disabled={saving}>
                <div className="client-create-section client-create-fields">
                  <div><label htmlFor="client-user-name">Full name</label><input id="client-user-name" name="full_name" required maxLength={150} autoComplete="name" /></div>
                  <div><label htmlFor="client-user-email">Sign-in email</label><input id="client-user-email" name="email" type="email" required maxLength={254} /></div>
                  <div>
                    <label htmlFor="client-user-role">Role</label>
                    <select id="client-user-role" name="role" defaultValue="CLIENT">
                      <option value="CLIENT">Client</option>
                      {canCreateSuperAdmin && <option value="SUPER_ADMIN">Super admin</option>}
                    </select>
                  </div>
                </div>
                <div className="client-create-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => onNavigate(usersPath)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">{saving ? 'Adding user…' : 'Add user'}</button>
                </div>
              </fieldset>
            </form>
      )}
    </div>
  );
}
