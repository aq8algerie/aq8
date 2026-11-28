import React, { useRef, useState } from 'react';
import type { Client, Measurement } from '../../../types';
import { ClientSearchField } from './ClientSearchField';

export type MeasurementEntry = Pick<Measurement, 'clientId' | 'weight' | 'bodyFat' | 'muscleMass' |
  'chest' | 'waist' | 'hips' | 'thighs' | 'leftArm' | 'navel' | 'lowerAbdomen' | 'thighHigh' | 'thighMid'>;

interface MeasurementModalProps {
  clients: Client[];
  onClose: () => void;
  onSubmit: (data: MeasurementEntry) => Promise<void>;
  initialClientId?: string;
}

const composition = [
  { key: 'weight', label: 'Poids (kg)', max: 500, placeholder: '70' },
  { key: 'bodyFat', label: 'Masse grasse (%)', max: 100, placeholder: '22' },
  { key: 'muscleMass', label: 'Masse musculaire (%)', max: 100, placeholder: '35' },
] as const;

const anatomy = [
  { key: 'chest', label: 'Tour de poitrine', placeholder: '95' },
  { key: 'waist', label: 'Tour de taille', placeholder: '78' },
  { key: 'hips', label: 'Tour de fessier (hanches)', placeholder: '102' },
  { key: 'thighs', label: 'Tour de cuisses', placeholder: '58' },
  { key: 'leftArm', label: 'Tour du bras gauche', placeholder: '32' },
  { key: 'navel', label: 'Tour au nombril', placeholder: '86' },
  { key: 'lowerAbdomen', label: 'Bas du ventre', placeholder: '90' },
  { key: 'thighHigh', label: 'Cuisses haut', placeholder: '63' },
  { key: 'thighMid', label: 'Cuisses milieu', placeholder: '58' },
] as const;

export function MeasurementModal({ clients, onClose, onSubmit, initialClientId }: MeasurementModalProps) {
  const [clientId, setClientId] = useState(initialClientId || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!clients.some(client => client.id === clientId && client.status !== 'archived' && client.status !== 'suspended')) {
      setError('Sélectionnez une cliente dans les résultats.');
      return;
    }

    const form = new FormData(event.currentTarget);
    const weight = Number(form.get('weight'));
    if (!Number.isFinite(weight) || weight <= 0 || weight > 500) {
      setError('Saisissez un poids valide.');
      return;
    }
    const values: MeasurementEntry = { clientId, weight };
    for (const field of [...composition.slice(1), ...anatomy]) {
      if (field.key === 'weight') continue;
      const raw = form.get(field.key);
      if (raw === '' || raw === null) continue;
      const value = Number(raw);
      const min = 'max' in field ? 0 : 0.01;
      const max = 'max' in field ? field.max : 400;
      if (!Number.isFinite(value) || value < min || value > max) {
        setError(`Vérifiez la valeur « ${field.label} ».`);
        return;
      }
      values[field.key] = value;
    }

    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await onSubmit(values);
    } catch {
      setError('Impossible d’enregistrer le relevé. Vérifiez votre connexion ou vos droits, puis réessayez.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const inputClass = 'w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base sm:text-sm';
  return (
    <div id="modal-measurement" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="measurement-title" className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50 p-5">
          <h4 id="measurement-title" className="font-display text-sm font-bold text-slate-800">Saisie des mensurations</h4>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Fermer" className="text-slate-500">✕</button>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col text-xs">
          <fieldset disabled={saving} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="space-y-1">
              <label htmlFor="measurement-client" className="block font-semibold text-slate-600">Cliente concernée *</label>
              <ClientSearchField inputId="measurement-client" clients={clients} value={clientId} onChange={setClientId} disabled={!!initialClientId} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {composition.map(field => <label key={field.key} className="block space-y-1 font-semibold text-slate-600">
                <span>{field.label}{field.key === 'weight' ? ' *' : ''}</span>
                <input name={field.key} type="number" inputMode="decimal" min={field.key === 'weight' ? 0.01 : 0}
                  max={field.max} step="0.01" required={field.key === 'weight'} placeholder={field.placeholder} className={inputClass} />
              </label>)}
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <h5 className="text-[11px] font-bold uppercase tracking-wider text-slate-800">Mensurations anatomiques (cm)</h5>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {anatomy.map(field => <label key={field.key} className="block space-y-1 font-semibold text-slate-600">
                  <span>{field.label}</span>
                  <input name={field.key} type="number" inputMode="decimal" min="0.01" max="400" step="0.01" placeholder={field.placeholder} className={inputClass} />
                </label>)}
              </div>
            </div>
          </fieldset>
          <div className="shrink-0 border-t border-slate-100 p-4">
            {error && <p role="alert" className="mb-2 text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} disabled={saving} className="rounded-xl bg-slate-100 px-4 py-2 font-semibold">Annuler</button>
              <button type="submit" disabled={saving} className="rounded-xl bg-[#0284c7] px-4 py-2 font-semibold text-white disabled:opacity-60">
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
