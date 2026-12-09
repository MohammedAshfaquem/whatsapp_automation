import { LoadingState } from '../components/LoadingState';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Package } from 'lucide-react';
import toast from 'react-hot-toast';
import { fetchApi, type ApiError } from '../api/client';
import type { Service } from '../types';
import './platform-tenant-create.css';

interface Props {
  platform?: boolean;
  tenantId?: number;
  serviceId?: number;
  onNavigate: (path: string) => void;
}

export function ServiceFormPage({ platform = false, tenantId, serviceId, onNavigate }: Props) {
  const [clients, setClients] = useState<{ id: number; name: string }[]>([]);
  const [service, setService] = useState<Service>();
  const [priceType, setPriceType] = useState('FIXED');
  const [minimum, setMinimum] = useState('');
  const [loading, setLoading] = useState(platform || Boolean(serviceId));
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const backPath = (platform ? '/app/platform/services' : '/app/services') + location.search;
  const catalogEndpoint = platform ? `/api/platform/tenants/${tenantId}/services/` : '/api/services/';

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    let current = true;
    if (!platform && !serviceId) return;
    Promise.all([
      platform ? fetchApi<{ clients: { id: number; name: string }[] }>('/api/platform/services/clients/').then(data => data.clients) : [],
      serviceId ? fetchApi<{ services: Service[] }>(`${catalogEndpoint}?include_inactive=1`).then(data => data.services.find(item => item.id === serviceId)) : undefined,
    ]).then(([availableClients, existing]) => {
      if (!current) return;
      if (serviceId && !existing) {
        setLoadError('This service could not be found in the catalog.');
        return;
      }
      setClients(availableClients);
      setService(existing);
      setPriceType(existing?.price_type || 'FIXED');
      setMinimum(existing?.price_amount || '');
    }).catch((cause: ApiError) => {
      if (current) setLoadError(cause.error || 'Could not load the service form.');
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [catalogEndpoint, platform, serviceId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || saving || loadError) return;
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const name = value('name');
    const category = value('category');
    const clientId = tenantId || Number(value('client'));
    if (!name || !category || (platform && !clientId)) {
      setError('Complete the required fields before saving.');
      return;
    }
    const endpoint = platform ? `/api/platform/tenants/${clientId}/services/` : catalogEndpoint;
    setError('');
    setSaving(true);
    try {
      await fetchApi(serviceId ? `${endpoint}${serviceId}/` : endpoint, {
        method: serviceId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name, category, price_type: priceType,
          price_amount: priceType === 'INSPECTION_REQUIRED' ? null : value('price_amount'),
          max_price: priceType === 'PRICE_RANGE' ? value('max_price') : null,
          currency: value('currency').toUpperCase() || service?.currency || 'INR',
          contact_number: value('contact_number'),
          description: value('description'),
        }),
      });
      toast.success(serviceId ? 'Service updated' : 'Service added');
      onNavigate(backPath);
    } catch (cause) {
      const response = cause as Partial<ApiError> | null;
      setError(response?.reason || response?.error || 'Could not save the service. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="client-create service-form-page">
      <button type="button" className="client-create-back" disabled={saving} onClick={() => onNavigate(backPath)}>
        <ArrowLeft size={16} aria-hidden="true" /> {platform ? 'Client services' : 'Services'}
      </button>
      <header className="client-create-heading">
        <span className="client-create-icon"><Package size={22} aria-hidden="true" /></span>
        <div>
          <h1 ref={heading} tabIndex={-1}>{serviceId ? 'Edit service' : 'Add service'}</h1>
          {platform && tenantId && <p>{clients.find(client => client.id === tenantId)?.name}</p>}
        </div>
      </header>
      {loading && <LoadingState label="Loading service form…" />}
      {loadError && <p role="alert" className="client-create-error">{loadError}</p>}
      {!loading && !loadError && (
        <form className="client-create-card" aria-label={serviceId ? 'Edit service' : 'Add service'} onSubmit={save} aria-busy={saving}>
          {error && <p className="client-create-error" role="alert">{error}</p>}
          <fieldset className="client-create-fieldset" disabled={saving}>
            <div className="service-form-columns">
            <section className="client-create-section service-form-section">
              <h2>Service details</h2>
              <div className="client-create-fields">
                {platform && !serviceId && <div className="client-create-full">
                  <label htmlFor="service-form-client">Client workspace</label>
                  <select name="client" id="service-form-client" required defaultValue={new URLSearchParams(location.search).get('client') || ''}>
                    <option value="">Choose a client</option>
                    {clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
                  </select>
                </div>}
                <div><label htmlFor="service-name">Service name</label><input id="service-name" name="name" required maxLength={150} defaultValue={service?.name} /></div>
                <div><label htmlFor="service-category">Category</label><input id="service-category" name="category" required maxLength={100} defaultValue={service?.category || 'Standard Service'} /></div>
              </div>
            </section>
            <section className="client-create-section service-form-section service-form-pricing">
              <h2>Pricing</h2>
              <div className="client-create-fields">
                <div className="client-create-full">
                  <label htmlFor="service-price-type">Price type</label>
                  <select id="service-price-type" value={priceType} onChange={event => setPriceType(event.target.value)}>
                    <option value="FIXED">Fixed price</option>
                    <option value="STARTING_FROM">Starting from</option>
                    <option value="PRICE_RANGE">Price range</option>
                    <option value="INSPECTION_REQUIRED">Inspection required</option>
                  </select>
                </div>
                <div hidden={priceType === 'INSPECTION_REQUIRED'}>
                  <label htmlFor="service-price">{priceType === 'PRICE_RANGE' ? 'Minimum price' : 'Price amount'}</label>
                  <input id="service-price" name="price_amount" type="number" min="0.01" step="0.01" disabled={priceType === 'INSPECTION_REQUIRED'} required value={minimum} onChange={event => setMinimum(event.target.value)} />
                </div>
                <div hidden={priceType !== 'PRICE_RANGE'}>
                  <label htmlFor="service-max-price">Maximum price</label>
                  <input id="service-max-price" name="max_price" type="number" min={minimum || '0.01'} step="0.01" disabled={priceType !== 'PRICE_RANGE'} required defaultValue={service?.max_price ?? ''} />
                </div>
                <div hidden={priceType === 'INSPECTION_REQUIRED'}>
                  <label htmlFor="service-currency">Currency</label>
                  <input id="service-currency" name="currency" required maxLength={10} disabled={priceType === 'INSPECTION_REQUIRED'} defaultValue={service?.currency || 'INR'} />
                </div>
              </div>
            </section>
            </div>
            <details className="client-create-meta">
              <summary>Optional details</summary>
              <div className="client-create-fields client-create-meta-fields">
                <div><label htmlFor="service-description">Description</label><textarea id="service-description" name="description" rows={2} defaultValue={service?.description} /></div>
                <div><label htmlFor="service-contact">Direct WhatsApp number</label><input id="service-contact" name="contact_number" type="tel" maxLength={30} defaultValue={service?.contact_number} /><p>Leave blank to use the workspace’s default number.</p></div>
              </div>
            </details>
            <div className="client-create-footer">
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate(backPath)}>Cancel</button>
              <button type="submit" className="btn btn-primary">{saving ? 'Saving…' : serviceId ? 'Save changes' : 'Add service'}</button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
