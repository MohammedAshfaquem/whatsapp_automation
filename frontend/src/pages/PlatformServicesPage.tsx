import { useEffect, useState } from 'react';
import { fetchApi, type ApiError } from '../api/client';
import { ServicesPage } from './ServicesPage';

interface ClientOption {
  id: number;
  name: string;
  slug: string;
}

export function PlatformServicesPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    fetchApi<{ clients: ClientOption[] }>('/api/platform/services/clients/')
      .then(({ clients }) => { if (mounted) setClients(clients); })
      .catch((error: ApiError) => { if (mounted) setError(error.error || 'Could not load clients.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return <ServicesPage platformClients={clients} clientsLoading={loading} clientsError={error} onNavigate={onNavigate} />;
}
