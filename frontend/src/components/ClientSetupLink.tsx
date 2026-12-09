import { useId, useState } from 'react';
import { Copy } from 'lucide-react';

export interface ClientSetup {
  activation_url: string;
  email: string;
  workspace: string | null;
}

export function ClientSetupLink({ setup }: { setup: ClientSetup }) {
  const id = useId();
  const [feedback, setFeedback] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(setup.activation_url);
      setFeedback('Setup link copied.');
    } catch {
      setFeedback('Select the link and copy it manually.');
    }
  }

  return (
    <div className="client-create-activation">
      <p>Share this link with <strong>{setup.email}</strong> so they can set a password and sign in{setup.workspace ? ` to ${setup.workspace}` : ''}.</p>
      <label htmlFor={id}>Password setup link</label>
      <div className="client-create-copy">
        <input id={id} readOnly value={setup.activation_url} />
        <button type="button" className="btn btn-secondary" onClick={copy}><Copy size={15} aria-hidden="true" /> Copy link</button>
      </div>
      <p>The link is valid for 48 hours and can only be used once.</p>
      {feedback && <p role="status">{feedback}</p>}
    </div>
  );
}
