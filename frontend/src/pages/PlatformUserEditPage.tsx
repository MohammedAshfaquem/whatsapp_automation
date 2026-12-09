import { LoadingState } from '../components/LoadingState';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { fetchApi, type ApiError } from '../api/client';
import { ClientSetupLink, type ClientSetup } from '../components/ClientSetupLink';
import './platform-tenant-create.css';

interface Account {
  username: string;
  full_name: string;
  email: string;
  platform_role?: string;
  is_superuser?: boolean;
  is_active: boolean;
  client_setup_pending?: boolean;
  admin_setup_pending?: boolean;
  awaiting_workspace?: boolean;
  workspaces?: { tenant_id: number }[];
}

export function PlatformUserEditPage({ userId, onNavigate, canIssueSetupLink = false }: { userId: number; onNavigate: (path: string) => void; canIssueSetupLink?: boolean }) {
  const endpoint = `/api/platform/operations/users/${userId}/`;
  const backPath = '/app/platform/users' + location.search;
  const [account, setAccount] = useState<Account>();
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [pending, setPending] = useState<'save' | 'revoke' | 'setup' | null>(null);
  const [setup, setSetup] = useState<ClientSetup>();
  const [setupError, setSetupError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    let current = true;
    fetchApi<{ item: Account }>(endpoint)
      .then(({ item }) => { if (current) setAccount(item); })
      .catch((cause: ApiError) => { if (current) setLoadError(cause.error || 'Could not load this user.'); });
    return () => { current = false; };
  }, [endpoint]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const payload = {
      full_name: String(fields.get('full_name') ?? '').trim(),
      email: String(fields.get('email') ?? '').trim(),
    };

    setPending('save');
    setSaveError('');
    try {
      await fetchApi(endpoint, { method: 'PATCH', body: JSON.stringify(payload) });
      toast.success('User updated');
      onNavigate(backPath);
    } catch (cause) {
      setSaveError((cause as Partial<ApiError> | null)?.error || 'Could not save the user.');
    } finally {
      setPending(null);
    }
  }

  async function revokeSessions() {
    if (pending || !account || !window.confirm(`Revoke active sessions for @${account.username}?`)) return;
    setPending('revoke');
    setSessionError('');
    try {
      const { revoked_sessions: count } = await fetchApi<{ revoked_sessions: number }>(`${endpoint}revoke-sessions/`, { method: 'POST' });
      toast.success(count === 0 ? 'No active sessions to revoke' : `Revoked ${count} ${count === 1 ? 'session' : 'sessions'}`);
    } catch (cause) {
      setSessionError((cause as Partial<ApiError> | null)?.error || 'Could not revoke sessions.');
    } finally {
      setPending(null);
    }
  }

  async function renewSetupLink() {
    if (pending) return;
    setPending('setup');
    setSetup(undefined);
    setSetupError('');
    try {
      setSetup(await fetchApi<ClientSetup>(`${endpoint}activation/`, { method: 'POST' }));
    } catch (cause) {
      setSetupError((cause as Partial<ApiError> | null)?.error || 'Could not create a new setup link.');
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="client-create user-edit-page">
      <button type="button" className="client-create-back" disabled={Boolean(pending)} onClick={() => onNavigate(backPath)}>
        <ArrowLeft size={16} aria-hidden="true" /> Users
      </button>
      <header className="client-create-heading">
        <span className="client-create-icon" aria-hidden="true">{(account?.full_name || account?.username)?.slice(0, 2).toUpperCase() || <ShieldCheck size={20} />}</span>
        <div>
          <h1 ref={heading} tabIndex={-1}>Edit user</h1>
          {account && <p>{account.full_name && account.email ? `${account.full_name} · ${account.email}` : account.full_name || account.email || `@${account.username}`}</p>}
        </div>
      </header>
      {loadError && <p className="client-create-error" role="alert">{loadError}</p>}
      {!account && !loadError && <LoadingState label="Loading account…" />}
      {account && (
        <>
          <form className="client-create-card" aria-label="Edit user" onSubmit={save}>
            {saveError && <p className="client-create-error" role="alert">{saveError}</p>}
            <fieldset className="client-create-fieldset" disabled={Boolean(pending)}>
              <div className="client-create-section client-create-fields">
                <div><label htmlFor="user-edit-name">Full name</label><input id="user-edit-name" name="full_name" defaultValue={account.full_name} /></div>
                <div><label htmlFor="user-edit-email">Email</label><input id="user-edit-email" name="email" type="email" defaultValue={account.email} /></div>
                <div className="client-create-full">
                  <label htmlFor="user-edit-role">Role</label>
                  <input id="user-edit-role" readOnly value={account.is_superuser || account.platform_role === 'SUPER_ADMIN'
                    ? 'Super admin'
                    : account.platform_role
                      ? account.platform_role.toLowerCase().replaceAll('_', ' ').replace(/^./, value => value.toUpperCase())
                      : account.awaiting_workspace || account.workspaces?.length ? 'Client' : 'Standard user'} />
                </div>
              </div>
              <div className="client-create-footer">
                <button type="button" className="btn btn-secondary" onClick={() => onNavigate(backPath)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{pending === 'save' ? 'Saving…' : 'Save changes'}</button>
              </div>
            </fieldset>
          </form>
          {account.awaiting_workspace && <p>Assign this account when you add its client business.</p>}
          {(account.client_setup_pending || account.admin_setup_pending) && canIssueSetupLink && (
            <section className="client-create-card user-edit-sessions" aria-label="Account setup">
              <div><h2>Account setup</h2><p>A new link replaces the previous unused link.</p></div>
              <button type="button" className="btn btn-secondary" disabled={Boolean(pending)} onClick={renewSetupLink}>
                {pending === 'setup' ? 'Creating link…' : 'Get new setup link'}
              </button>
              {setupError && <p className="user-edit-session-error" role="alert">{setupError}</p>}
              {setup && <div className="client-create-full-width"><ClientSetupLink setup={setup} /></div>}
            </section>
          )}
          <section className="client-create-card user-edit-sessions" aria-label="Sessions">
            <div><h2>Sessions</h2><p>Require sign-in again on devices using this account.</p></div>
            <button type="button" className="btn btn-secondary" disabled={Boolean(pending)} onClick={revokeSessions}>
              <LogOut size={15} aria-hidden="true" /> {pending === 'revoke' ? 'Revoking…' : 'Revoke sessions'}
            </button>
            {sessionError && <p className="user-edit-session-error" role="alert">{sessionError}</p>}
          </section>
        </>
      )}
    </div>
  );
}
