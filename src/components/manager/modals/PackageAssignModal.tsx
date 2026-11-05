/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ClientSearchField } from './ClientSearchField';
import { Client, Package } from '../../../types';

interface PackageAssignModalProps {
  clients: Client[];
  packages: Package[];
  onClose: () => void;
  onSubmit: (data: {
    clientPackageId: string;
    clientId: string;
    packageId: string;
    customSessionsCount?: number;
  }) => Promise<{ ok: boolean }>;
  initialClientId?: string;
  fixedComposition?: boolean;
}

export function PackageAssignModal({
  clients,
  packages,
  onClose,
  onSubmit,
  initialClientId,
  fixedComposition = false
}: PackageAssignModalProps) {
  const [clientId, setClientId] = useState(initialClientId || '');
  const [packageId, setPackageId] = useState(packages[0]?.id || '');
  const selectedPackage = packages.find(p => p.id === packageId);
  const [customSessionsCount, setCustomSessionsCount] = useState<number | ''>(selectedPackage?.sessionsCount || 1);
  const clientPackageIdRef = useRef(`clipkg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => { if (!packages.some(p => p.id === packageId)) { setPackageId(packages[0]?.id || ''); setCustomSessionsCount(packages[0]?.sessionsCount || 1); } }, [packages, packageId]);

  const handlePackageChange = (newPkgId: string) => {
    setPackageId(newPkgId);
    const matched = packages.find(p => p.id === newPkgId);
    if (matched) {
      setCustomSessionsCount(matched.sessionsCount || 1);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId || !packageId || customSessionsCount === '' || !Number.isInteger(customSessionsCount) || customSessionsCount <= 0 || submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await onSubmit({
        clientPackageId: clientPackageIdRef.current,
        clientId,
        packageId,
        customSessionsCount,
      });

      if (!result.ok) {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    } catch {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };
  return (
    <div id="modal-package-assign" className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <h4 className="font-bold text-slate-800 text-sm font-display">Activer un forfait</h4>
          <button type="button" onClick={onClose} disabled={isSubmitting} className="text-slate-400 hover:text-slate-600 font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-40">✕</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="space-y-1">
            <label htmlFor="assign-client" className="font-semibold text-slate-600 block">Sélectionner l'Adhérent *</label>
            <ClientSearchField inputId="assign-client" clients={clients} value={clientId} onChange={setClientId} disabled={!!initialClientId} />
          </div>

          <div className="space-y-1">
            <label htmlFor="assign-package" className="font-semibold text-slate-600 block">Type de Forfait disponible *</label>
            <select id="assign-package"
              value={packageId}
              onChange={(e) => handlePackageChange(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:outline-none"
              required
            >
              {packages.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sessionsCount} {p.sessionsCount > 1 ? 'sessions' : 'session'} - {p.price.toLocaleString('fr-DZ')} DZD)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between items-center">
              <label className="font-semibold text-slate-600 block">Nombre de séances à attribuer *</label>
              {selectedPackage?.isFlexible && (
                <span className="text-[10px] bg-sky-100 text-[#0284c7] font-extrabold px-2 py-0.5 rounded-md uppercase">
                  Séance Libre
                </span>
              )}
            </div>
            <input
              type="number"
              min="1"
              max="500" readOnly={fixedComposition && !selectedPackage?.isFlexible}
              required
              value={customSessionsCount}
              onChange={(e) => setCustomSessionsCount(e.target.value === '' ? '' : Math.max(1, Number(e.target.value)))}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold text-sm text-[#0284c7] focus:outline-none"
            />
            <p className="text-[11px] text-slate-500">
              {selectedPackage?.isFlexible 
                ? "💡 Forfait Séance Libre : ajustez librement le nombre de séances payées par le client (1, 2, 3...)."
                : fixedComposition ? "La composition de ce pack est fixe." : "Vous pouvez personnaliser le nombre de séances attribuées pour ce forfait."}
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-[#0284c7] hover:bg-[#0369a1] font-semibold text-white rounded-xl cursor-pointer disabled:cursor-wait disabled:opacity-70"
            >
              {isSubmitting ? 'Validation...' : "Activer le forfait"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
