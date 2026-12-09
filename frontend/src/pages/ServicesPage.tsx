import { LoadingState } from '../components/LoadingState';
import { ServiceOffersPanel } from '../components/services/ServiceOffersPanel';
import React, { useEffect, useState } from 'react';
import { Service } from '../types';
import { fetchApi } from '../api/client';
import { Plus, Phone, Pencil, Power } from 'lucide-react';
import toast from 'react-hot-toast';
import { RowActions } from '../components/RowActions';
import './platform-services.css';

interface ClientOption { id: number; name: string; slug: string }
type CatalogService = Service & { client?: Pick<ClientOption, 'id' | 'name'> };
type ServiceStatusFilter = 'all' | 'active' | 'inactive';

interface ServicesPageProps {
  onNavigate: (path: string) => void;
  platformClients?: ClientOption[];
  clientsLoading?: boolean;
  clientsError?: string;
}

export const ServicesPage: React.FC<ServicesPageProps> = ({ platformClients, clientsLoading, clientsError, onNavigate }) => {
  const isPlatform = platformClients !== undefined;
  const endpoint = isPlatform ? '/api/platform/services/' : '/api/services/';
  const [services, setServices] = useState<CatalogService[]>([]);
  const [clientFilter, setClientFilter] = useState(() => new URLSearchParams(location.search).get('client') || '');
  const [statusFilter, setStatusFilter] = useState<ServiceStatusFilter>(() => {
    const status = new URLSearchParams(location.search).get('status');
    return status === 'active' || status === 'inactive' ? status : 'all';
  });
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [updatingServiceId, setUpdatingServiceId] = useState<number | null>(null);
  const [showInactive, setShowInactive] = useState(() => new URLSearchParams(location.search).get('inactive') === '1');
  const [activeTab, setActiveTab] = useState<'catalog' | 'offers'>('catalog');
  const clientServices = clientFilter
    ? services.filter(service => String(service.client?.id) === clientFilter)
    : services;
  const visibleServices = clientServices.filter(service =>
    statusFilter === 'all' || service.is_active === (statusFilter === 'active'),
  );
  const basePath = isPlatform ? '/app/platform/services' : '/app/services';

  function openServiceForm(service?: CatalogService) {
    if (service && isPlatform && !service.client) return;
    const filters = new URLSearchParams();
    if (isPlatform && clientFilter) filters.set('client', clientFilter);
    if (isPlatform && statusFilter !== 'all') filters.set('status', statusFilter);
    if (!isPlatform && showInactive) filters.set('inactive', '1');
    const editPath = service?.client ? `${service.client.id}/${service.id}/edit` : `${service?.id}/edit`;
    onNavigate(`${basePath}/${service ? editPath : 'new'}${filters.size ? `?${filters}` : ''}`);
  }

  const loadServices = async (includeInactive = showInactive) => {
    try {
      setLoading(true);
      setCatalogError(null);
      const url = includeInactive && !isPlatform ? `${endpoint}?include_inactive=1` : endpoint;
      const data = await fetchApi<{ services: CatalogService[] }>(url);
      setServices(data.services || []);
    } catch (err: any) {
      setCatalogError(err?.reason || err?.error || 'Could not load the service catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices(showInactive);
  }, [endpoint, showInactive]);

  const handleToggle = async (service: CatalogService) => {
    if (updatingServiceId !== null) return;
    if (isPlatform && !service.client) return;
    try {
      setUpdatingServiceId(service.id);
      setCatalogError(null);
      const toggleUrl = service.client
        ? `/api/platform/tenants/${service.client.id}/services/${service.id}/availability/`
        : `/api/services/${service.id}/availability/`;
      const updated = await fetchApi<Pick<Service, 'id' | 'is_active'>>(toggleUrl, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !service.is_active }),
      });
      toast.success(updated.is_active ? `Activated "${service.name}".` : `Deactivated "${service.name}".`);
      if (!isPlatform && !showInactive && !updated.is_active) {
        setServices((current) => current.filter((item) => item.id !== updated.id));
      } else {
        setServices((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      }
    } catch (err: any) {
      const msg = err?.reason || err?.error || 'Could not update service availability.';
      setCatalogError(msg);
      toast.error(msg);
    } finally {
      setUpdatingServiceId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%', minWidth: 0, maxWidth: '80rem', margin: '0 auto' }}>
      <div className="service-directory-heading">
        <div>
          {isPlatform ? (
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Client Services</h1>
          ) : (
            <>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Services & Catalog</h1>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Offerings automatically grounded in AI bot replies and consultation bookings.
              </p>
            </>
          )}
        </div>
        {activeTab === 'catalog' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {!isPlatform && <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Show inactive
            </label>}
            <button type="button" onClick={() => openServiceForm()} className="btn btn-primary" disabled={isPlatform && !platformClients?.length}>
              <Plus size={16} /> Add Service
            </button>
          </div>
        )}
      </div>

      {isPlatform && (
        <>
          <div className="service-directory-filters">
            <div className="service-directory-filter">
              <label htmlFor="service-client">Client workspace</label>
              <select id="service-client" value={clientFilter} onChange={event => setClientFilter(event.target.value)} disabled={clientsLoading}>
                <option value="">All clients</option>
                {platformClients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
            </div>
            <div className="service-directory-filter">
              <label htmlFor="service-status-filter">Status</label>
              <select id="service-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value as ServiceStatusFilter)}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          {clientsError && <p role="alert" className="service-directory-error">{clientsError}</p>}
        </>
      )}

      {!isPlatform && <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          aria-pressed={activeTab === 'catalog'}
          className={`btn btn-sm ${activeTab === 'catalog' ? 'btn-primary' : 'btn-secondary'}`}
        >
          Services Catalog
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('offers')}
          aria-pressed={activeTab === 'offers'}
          className={`btn btn-sm ${activeTab === 'offers' ? 'btn-primary' : 'btn-secondary'}`}
        >
          Offers
        </button>
      </div>}

      {!isPlatform && activeTab === 'offers' ? (
        <ServiceOffersPanel services={services} />
      ) : (
        <>
      {catalogError && <p role="alert" style={{ color: 'var(--danger)' }}>{catalogError}</p>}
      <div className="table-container">
        <table className={isPlatform ? 'custom-table service-directory-table' : 'custom-table'}>
          <thead>
            <tr>
              {!isPlatform && <th>Status</th>}
              <th>{isPlatform ? 'Service' : 'Service Name'}</th>
              <th>Category</th>
              <th>Pricing Mode</th>
              <th>Amount</th>
              <th>Assigned WhatsApp Contact</th>
              {isPlatform && <th>Status</th>}
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleServices.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: "var(--text-muted)" }}>
                  {loading ? <LoadingState variant="table" label="Loading services…" /> : catalogError ? 'Catalog unavailable.' : isPlatform ? 'No services match these filters.' : 'No active services in catalog yet.'}
                </td>
              </tr>
            ) : (
              visibleServices.map((s) => (
                <tr key={s.id}>
                  {!isPlatform && <td>
                    <span className={`badge ${s.is_active ? 'badge-green' : 'badge-gray'}`}>
                      {s.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>}
                  <td>
                    <strong>{s.name}</strong>
                    {isPlatform && s.client && <span className="service-directory-client">{s.client.name}</span>}
                  </td>
                  <td>
                    <span className="badge badge-gray">{s.category}</span>
                  </td>
                  <td>{s.price_type_display}</td>
                  <td style={{ fontWeight: 600, color: "var(--primary)" }}>
                    {s.formatted_price}
                  </td>
                  <td>
                    {s.contact_number ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: "var(--text-muted)" }}>
                        <Phone size={13} style={{ color: "var(--primary)" }} /> {s.contact_number}
                      </span>
                    ) : (
                      'Default Line'
                    )}
                  </td>
                  {isPlatform && (
                    <td>
                      <span className={`tenant-status ${s.is_active ? 'is-active' : 'service-status-inactive'}`}>
                        <span className="tenant-status-dot" aria-hidden="true" />
                        {s.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  )}
                  <td style={{ textAlign: 'right' }}>
                    {isPlatform ? (
                      <RowActions
                        name={s.name}
                        actions={[
                          { label: 'Edit service', icon: Pencil, onSelect: () => openServiceForm(s) },
                          {
                            label: s.is_active ? 'Set inactive' : 'Set active',
                            icon: Power,
                            tone: s.is_active ? 'warning' : 'positive',
                            disabled: updatingServiceId !== null,
                            onSelect: () => handleToggle(s),
                          },
                        ]}
                      />
                    ) : (
                    <div style={{ display: 'inline-flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => openServiceForm(s)}
                        className="btn btn-sm btn-secondary"
                        aria-label={`Edit ${s.name}`}
                      >
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        onClick={() => handleToggle(s)}
                        disabled={updatingServiceId !== null}
                        className={`btn btn-sm ${s.is_active ? 'btn-secondary' : 'btn-primary'}`}
                      >
                        {s.is_active ? 'Set Inactive' : 'Set Active'}
                      </button>
                    </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
        </>
      )}

    </div>
  );
};
