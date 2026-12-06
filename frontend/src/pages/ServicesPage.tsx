import Modal from '../components/Modal';
import { ServiceOffersPanel } from '../components/services/ServiceOffersPanel';
import React, { useEffect, useState } from 'react';
import { Service } from '../types';
import { fetchApi } from '../api/client';
import { Plus, Phone, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';

export const ServicesPage: React.FC<{ client?: { id: number; name: string } }> = ({ client }) => {
  const endpoint = client ? `/api/platform/tenants/${client.id}/services/` : '/api/services/';
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);

  // New Service Form
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Standard Service');
  const [priceType, setPriceType] = useState('FIXED');
  const [priceAmount, setPriceAmount] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [contactNumber, setContactNumber] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [updatingServiceId, setUpdatingServiceId] = useState<number | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [activeTab, setActiveTab] = useState<'catalog' | 'offers'>('catalog');

  const loadServices = async (includeInactive = showInactive) => {
    try {
      setLoading(true);
      setCatalogError(null);
      const url = includeInactive ? `${endpoint}?include_inactive=1` : endpoint;
      const data = await fetchApi<{ services: Service[] }>(url);
      setServices(data.services || []);
    } catch (err: any) {
      setCatalogError(err?.reason || err?.error || 'Could not load the service catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices(showInactive);
  }, [showInactive]);

  const handleToggle = async (service: Service) => {
    try {
      setUpdatingServiceId(service.id);
      setCatalogError(null);
      const toggleUrl = client
        ? `/api/platform/tenants/${client.id}/services/${service.id}/availability/`
        : `/api/services/${service.id}/availability/`;
      const updated = await fetchApi<Pick<Service, 'id' | 'is_active'>>(toggleUrl, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !service.is_active }),
      });
      toast.success(updated.is_active ? `Activated "${service.name}".` : `Deactivated "${service.name}".`);
      if (!showInactive && !updated.is_active) {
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

  const resetForm = () => {
    setName('');
    setCategory('Standard Service');
    setPriceType('FIXED');
    setPriceAmount('');
    setMaxPrice('');
    setCurrency('INR');
    setContactNumber('');
    setDescription('');
    setError(null);
  };

  const openAddModal = () => {
    setEditingService(null);
    resetForm();
    setShowAddModal(true);
  };

  const openEditModal = (service: Service) => {
    setEditingService(service);
    setName(service.name || '');
    setCategory(service.category || 'Standard Service');
    setPriceType(service.price_type || 'FIXED');
    setPriceAmount(service.price_amount != null ? String(service.price_amount) : '');
    setMaxPrice(service.max_price != null ? String(service.max_price) : '');
    setCurrency(service.currency || 'INR');
    setContactNumber(service.contact_number || '');
    setDescription(service.description || '');
    setError(null);
    setShowAddModal(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const payload = {
      name: name.trim(),
      category,
      price_type: priceType,
      price_amount: priceType === 'INSPECTION_REQUIRED' ? null : priceAmount,
      max_price: priceType === 'PRICE_RANGE' ? maxPrice : null,
      currency: currency.trim().toUpperCase() || 'INR',
      contact_number: contactNumber.trim(),
      description: description.trim(),
    };
    try {
      setSaving(true);
      setError(null);
      if (editingService) {
        await fetchApi(`${endpoint}${editingService.id}/`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success(`Updated "${payload.name}".`);
      } else {
        await fetchApi(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowAddModal(false);
      setEditingService(null);
      resetForm();
      await loadServices();
    } catch (err: any) {
      setError(err?.reason || err?.error || (editingService ? 'Could not update service' : 'Could not create service'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%', minWidth: 0, maxWidth: '80rem', margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          {client ? (
            <h2 style={{ fontSize: '1.125rem', fontWeight: 650 }}>{client.name} catalog</h2>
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
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Show inactive
            </label>
            <button onClick={openAddModal} className="btn btn-primary">
              <Plus size={16} /> Add Service
            </button>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`btn btn-sm ${activeTab === 'catalog' ? 'btn-primary' : 'btn-secondary'}`}
        >
          Services Catalog
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('offers')}
          className={`btn btn-sm ${activeTab === 'offers' ? 'btn-primary' : 'btn-secondary'}`}
        >
          Offers
        </button>
      </div>

      {activeTab === 'offers' ? (
        <ServiceOffersPanel client={client} services={services} />
      ) : (
        <>
      {catalogError && <p role="alert" style={{ color: 'var(--danger)' }}>{catalogError}</p>}
      <div className="table-container">
        <table className="custom-table">
          <thead>
            <tr>
              <th>Status</th>
              <th>Service Name</th>
              <th>Category</th>
              <th>Pricing Mode</th>
              <th>Amount</th>
              <th>Assigned WhatsApp Contact</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {services.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: "var(--text-muted)" }}>
                  {loading ? 'Loading services...' : catalogError ? 'Catalog unavailable.' : 'No active services in catalog yet.'}
                </td>
              </tr>
            ) : (
              services.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className={`badge ${s.is_active ? 'badge-green' : 'badge-gray'}`}>
                      {s.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{s.name}</td>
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
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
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
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
        </>
      )}

      {showAddModal && (
        <Modal
          title={editingService ? `Edit Service: ${editingService.name}` : (client ? `Add service for ${client.name}` : 'Add Catalog Service')}
          onClose={() => { setShowAddModal(false); setEditingService(null); }}
        >
            
            <form onSubmit={handleSaveService} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {error && <div role="alert" style={{ color: "var(--danger)", fontSize: '0.85rem' }}>{error}</div>}
              <div>
                <label htmlFor="service-name" style={{ fontSize: '0.8rem', color: "var(--text-muted)", display: 'block', marginBottom: '0.35rem' }}>Service Name *</label>
                <input
                  id="service-name"
                  type="text"
                  required
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-field"
                  placeholder="e.g. Equipment installation"
                />
              </div>

              <div>
                <label htmlFor="service-category" style={{ fontSize: '0.8rem', color: "var(--text-muted)", display: 'block', marginBottom: '0.35rem' }}>Category</label>
                <input
                  id="service-category"
                  type="text"
                  required
                  maxLength={100}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input-field"
                  placeholder="Maintenance, Repair, Installation..."
                />
              </div>

              <div>
                <label htmlFor="service-price-type" style={{ fontSize: '0.8rem', color: "var(--text-muted)", display: 'block', marginBottom: '0.35rem' }}>Price Type</label>
                <select id="service-price-type" value={priceType} onChange={(e) => setPriceType(e.target.value)} className="input-field">
                  <option value="FIXED">Fixed Price</option>
                  <option value="STARTING_FROM">Starting From</option>
                  <option value="PRICE_RANGE">Price Range</option>
                  <option value="INSPECTION_REQUIRED">Inspection Required</option>
                </select>
              </div>

              {priceType !== 'INSPECTION_REQUIRED' && (
                <>
                  <div>
                    <label htmlFor="service-price">{priceType === 'PRICE_RANGE' ? 'Minimum price' : 'Price amount'}</label>
                    <input id="service-price" type="number" min="0.01" step="0.01" required
                      value={priceAmount} onChange={(e) => setPriceAmount(e.target.value)} className="input-field" />
                  </div>
                  {priceType === 'PRICE_RANGE' && (
                    <div>
                      <label htmlFor="service-max-price">Maximum price</label>
                      <input id="service-max-price" type="number" min={priceAmount || '0.01'} step="0.01" required
                        value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="input-field" />
                    </div>
                  )}
                  <div>
                    <label htmlFor="service-currency">Currency</label>
                    <input id="service-currency" type="text" maxLength={10} required
                      value={currency} onChange={(e) => setCurrency(e.target.value)} className="input-field" />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="service-contact" style={{ fontSize: '0.8rem', color: "var(--text-muted)", display: 'block', marginBottom: '0.35rem' }}>Direct WhatsApp Number</label>
                <input
                  id="service-contact"
                  type="tel"
                  maxLength={30}
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  className="input-field"
                  placeholder="+919876543210 (Optional specialized line)"
                />
              </div>

              <div>
                <label htmlFor="service-description">Description</label>
                <textarea id="service-description" value={description} onChange={(e) => setDescription(e.target.value)}
                  className="input-field" rows={3} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setShowAddModal(false); setEditingService(null); }} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Saving...' : editingService ? 'Save Changes' : 'Add Service'}
                </button>
              </div>
            </form>
          </Modal>
      )}
    </div>
  );
};
