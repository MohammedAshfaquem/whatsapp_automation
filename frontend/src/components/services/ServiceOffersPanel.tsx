import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from '../Modal';
import { fetchApi } from '../../api/client';
import { Service, ServiceOffer, ServiceOfferPlan } from '../../types';

interface ServiceOffersPanelProps {
  client?: { id: number; name: string };
  services: Service[];
}

const emptyPlan = (): ServiceOfferPlan => ({
  name: '',
  price_amount: '',
  original_price: '',
  currency: 'INR',
  description: '',
  is_active: true,
});

export const ServiceOffersPanel: React.FC<ServiceOffersPanelProps> = ({ client, services }) => {
  const endpoint = client
    ? `/api/platform/tenants/${client.id}/services/offers/`
    : '/api/services/offers/';

  const [offers, setOffers] = useState<ServiceOffer[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingOffer, setEditingOffer] = useState<ServiceOffer | null>(null);
  const [title, setTitle] = useState('');
  const [serviceId, setServiceId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(false);
  const [plans, setPlans] = useState<ServiceOfferPlan[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadOffers = async () => {
    try {
      setLoading(true);
      setPanelError(null);
      const data = await fetchApi<{ offers: ServiceOffer[]; active_count: number }>(
        `${endpoint}?include_inactive=1`
      );
      setOffers(data.offers || []);
      setActiveCount(data.active_count ?? (data.offers || []).filter((o) => o.is_active).length);
    } catch (err: any) {
      setPanelError(err?.reason || err?.error || 'Could not load service offers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOffers();
  }, [endpoint]);

  const resetForm = () => {
    setTitle('');
    setServiceId('');
    setDescription('');
    setIsActive(false);
    setPlans([emptyPlan()]);
    setFormError(null);
  };

  const openAddModal = () => {
    setEditingOffer(null);
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (offer: ServiceOffer) => {
    setEditingOffer(offer);
    setTitle(offer.title || '');
    setServiceId(offer.service_id ? String(offer.service_id) : '');
    setDescription(offer.description || '');
    setIsActive(Boolean(offer.is_active));
    setPlans(
      offer.plans && offer.plans.length > 0
        ? offer.plans.map((p) => ({
            ...p,
            price_amount: p.price_amount ?? '',
            original_price: p.original_price ?? '',
            description: p.description || '',
          }))
        : [emptyPlan()]
    );
    setFormError(null);
    setShowModal(true);
  };

  const handleToggle = async (offer: ServiceOffer) => {
    try {
      setTogglingId(offer.id);
      const url = client
        ? `/api/platform/tenants/${client.id}/services/offers/${offer.id}/availability/`
        : `/api/services/offers/${offer.id}/availability/`;
      const updated = await fetchApi<{ id: number; is_active: boolean }>(url, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !offer.is_active }),
      });
      toast.success(
        updated.is_active
          ? `"${offer.title}" is now Live.`
          : `"${offer.title}" set Offline.`
      );
      await loadOffers();
    } catch (err: any) {
      toast.error(err?.reason || err?.error || 'Could not update offer status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (offer: ServiceOffer) => {
    try {
      await fetchApi(`${endpoint}${offer.id}/`, { method: 'DELETE' });
      toast.success(`Deleted "${offer.title}".`);
      await loadOffers();
    } catch (err: any) {
      toast.error(err?.reason || err?.error || 'Could not delete offer.');
    }
  };

  const updatePlan = (index: number, patch: Partial<ServiceOfferPlan>) => {
    setPlans((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const cleanedPlans = plans
      .filter((p) => p.name.trim())
      .map((p, idx) => ({
        name: p.name.trim(),
        price_amount: p.price_amount ? p.price_amount : null,
        original_price: p.original_price ? p.original_price : null,
        currency: (p.currency || 'INR').trim().toUpperCase(),
        description: (p.description || '').trim(),
        sort_order: idx + 1,
        is_active: p.is_active,
      }));

    const payload = {
      title: title.trim(),
      service_id: serviceId ? Number(serviceId) : null,
      description: description.trim(),
      is_active: isActive,
      plans: cleanedPlans,
    };

    try {
      setSaving(true);
      setFormError(null);
      if (editingOffer) {
        await fetchApi(`${endpoint}${editingOffer.id}/`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success(`Updated "${payload.title}".`);
      } else {
        await fetchApi(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success(`Created "${payload.title}".`);
      }
      setShowModal(false);
      setEditingOffer(null);
      await loadOffers();
    } catch (err: any) {
      setFormError(err?.reason || err?.error || 'Could not save offer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 650, margin: 0 }}>Service Offers</h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.2rem 0 0' }}>
            Manage promotional offers and tiered plans. Only Live offers are shared with customers on WhatsApp.
          </p>
        </div>
        <button type="button" onClick={openAddModal} className="btn btn-primary">
          <Plus size={16} /> Add Offer
        </button>
      </div>

      {!loading && activeCount === 0 && (
        <div
          role="status"
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '0.5rem',
            border: '1px solid var(--border)',
            background: 'var(--bg-muted, rgba(148,163,184,0.08))',
            color: 'var(--text-muted)',
            fontSize: '0.875rem',
          }}
        >
          <strong>No offers are currently running.</strong> All offers are offline — customers asking about offers will be informed that no offers are currently active.
        </div>
      )}

      {panelError && <p role="alert" style={{ color: 'var(--danger)' }}>{panelError}</p>}

      {loading ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading offers...
        </div>
      ) : offers.length === 0 ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', border: '1px dashed var(--border)', borderRadius: '0.5rem' }}>
          No offers configured yet. Click "Add Offer" to create one.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {offers.map((offer) => (
            <div
              key={offer.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: '0.65rem',
                padding: '1rem 1.15rem',
                background: 'var(--surface, #fff)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Tag size={15} style={{ color: 'var(--primary)' }} />
                    <span style={{ fontWeight: 700, fontSize: '1rem' }}>{offer.title}</span>
                    <span className={`badge ${offer.is_active ? 'badge-green' : 'badge-gray'}`}>
                      {offer.is_active ? 'Live' : 'Offline'}
                    </span>
                    {offer.service_name && (
                      <span className="badge badge-gray">{offer.service_name}</span>
                    )}
                  </div>
                  {offer.description && (
                    <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                      {offer.description}
                    </p>
                  )}
                </div>

                <div style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => openEditModal(offer)}
                    className="btn btn-sm btn-secondary"
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={togglingId !== null}
                    onClick={() => handleToggle(offer)}
                    className={`btn btn-sm ${offer.is_active ? 'btn-secondary' : 'btn-primary'}`}
                  >
                    {offer.is_active ? 'Set Offline' : 'Go Live'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(offer)}
                    className="btn btn-sm btn-secondary"
                    aria-label={`Delete ${offer.title}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {offer.plans && offer.plans.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                  {offer.plans.map((plan, idx) => (
                    <div
                      key={plan.id || idx}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: '0.5rem',
                        padding: '0.75rem',
                        opacity: offer.is_active && plan.is_active ? 1 : 0.75,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                        <strong style={{ fontSize: '0.92rem' }}>{plan.name}</strong>
                        <span style={{ fontWeight: 700, color: 'var(--primary)', fontSize: '0.92rem' }}>
                          {plan.formatted_price || (plan.price_amount ? `₹${plan.price_amount}` : 'Quote on Request')}
                        </span>
                      </div>
                      {plan.description && (
                        <p style={{ margin: '0.35rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {plan.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <Modal
          title={editingOffer ? `Edit Offer: ${editingOffer.title}` : 'Add Service Offer'}
          onClose={() => {
            setShowModal(false);
            setEditingOffer(null);
          }}
        >
          <form onSubmit={handleSave} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {formError && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{formError}</div>}

            <div>
              <label htmlFor="offer-title" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                Offer Title *
              </label>
              <input
                id="offer-title"
                type="text"
                required
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field"
                placeholder="e.g. Website Offer"
              />
            </div>

            <div>
              <label htmlFor="offer-service" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                Linked Service (Optional)
              </label>
              <select
                id="offer-service"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="input-field"
              >
                <option value="">General / All Services</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="offer-description" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                Description
              </label>
              <textarea
                id="offer-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input-field"
                placeholder="Offer summary or eligibility details"
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Offer is Live (uncheck to keep Offline)
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Plans</span>
                <button
                  type="button"
                  onClick={() => setPlans((prev) => [...prev, emptyPlan()])}
                  className="btn btn-sm btn-secondary"
                >
                  <Plus size={13} /> Add Plan
                </button>
              </div>
              {plans.map((plan, idx) => (
                <div
                  key={idx}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '0.5rem',
                    padding: '0.75rem',
                    display: 'grid',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                    <input
                      type="text"
                      placeholder="Plan name (e.g. Basic)"
                      value={plan.name}
                      onChange={(e) => updatePlan(idx, { name: e.target.value })}
                      className="input-field"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Price (INR)"
                      value={plan.price_amount ?? ''}
                      onChange={(e) => updatePlan(idx, { price_amount: e.target.value })}
                      className="input-field"
                    />
                    <button
                      type="button"
                      onClick={() => setPlans((prev) => prev.filter((_, i) => i !== idx))}
                      className="btn btn-sm btn-secondary"
                      aria-label="Remove plan"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Plan details / deliverables"
                    value={plan.description}
                    onChange={(e) => updatePlan(idx, { description: e.target.value })}
                    className="input-field"
                  />
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setEditingOffer(null);
                }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn btn-primary">
                {saving ? 'Saving...' : editingOffer ? 'Save Offer' : 'Create Offer'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
