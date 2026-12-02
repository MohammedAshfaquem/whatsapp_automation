import { useEffect, useState } from 'react';
import { fetchApi, type ApiError } from '../api/client';
import { ServicesPage } from './ServicesPage';

interface ClientOption {
  id: number;
  name: string;
  slug: string;
}

export function PlatformServicesPage() {
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const selected = clients.find(client => String(client.id) === selectedId);

  useEffect(() => {
    let mounted = true;
    fetchApi<{ clients: ClientOption[] }>('/api/platform/services/clients/')
      .then(({ clients }) => { if (mounted) setClients(clients); })
      .catch((error: ApiError) => { if (mounted) setError(error.error || 'Could not load clients.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <section style={{ display: 'grid', gap: '1.5rem', maxWidth: '80rem', margin: '0 auto' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Client Services</h1>
        <div style={{ display: 'grid', gap: '.5rem', maxWidth: '24rem', marginTop: '1rem' }}>
          <label htmlFor="service-client" style={{ fontSize: '.875rem', fontWeight: 600 }}>Client workspace</label>
          <select id="service-client" value={selectedId} onChange={event => setSelectedId(event.target.value)}
            disabled={loading || clients.length === 0}>
            <option value="">{loading ? 'Loading clients…' : clients.length ? 'Select a client' : 'No active clients available'}</option>
            {clients.map(client => (
              <option key={client.id} value={client.id}>{client.name} ({client.slug})</option>
            ))}
          </select>
        </div>
        {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
      </div>
      {selected && <ServicesPage key={selected.id} client={selected} />}
    </section>
  );
}
