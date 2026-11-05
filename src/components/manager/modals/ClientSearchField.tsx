import React, { useId, useMemo, useState } from 'react';
import type { Client } from '../../../types';
export function searchClients(clients: Client[], query: string) {
  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const q = normalize(query);
  return clients.filter(c => c.status !== 'archived' && c.status !== 'suspended').filter(c => {
    if (!q) return true;
    if (/^[+\d\s().-]+$/.test(q)) {
      const phone = (c.phone || '').replace(/\D/g, '').replace(/^213/, '0');
      return phone.includes(q.replace(/\D/g, '').replace(/^213/, '0'));
    }
    const words = normalize(`${c.firstName || ''} ${c.lastName || ''}`).split(/\s+/);
    return q.split(/\s+/).every(part => words.some(word => word.startsWith(part)));
  }).sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'fr'));
}
export function ClientSearchField({ clients, value, onChange, disabled = false, inputId }: {
  clients: Client[]; value: string; onChange: (id: string) => void; disabled?: boolean; inputId?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const results = useMemo(() => searchClients(clients, query), [clients, query]);
  const selected = clients.find(c => c.id === value);
  const choose = (client: Client) => { onChange(client.id); setQuery(''); setOpen(false); };
  return <div className="relative" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <input id={inputId} role="combobox" aria-label="Rechercher une cliente par nom ou téléphone" aria-expanded={open} aria-controls={id}
      aria-autocomplete="list" aria-activedescendant={open && results[index] ? `${id}-${index}` : undefined}
      disabled={disabled} required={!value} autoComplete="off"
      value={open ? query : selected ? `${selected.firstName} ${selected.lastName}${selected.phone ? ` · ${selected.phone}` : ''}` : query}
      placeholder="Saisissez un nom, prénom ou téléphone…"
      onFocus={() => { setOpen(true); setIndex(0); }}
      onChange={e => { setQuery(e.target.value); onChange(''); setIndex(0); setOpen(true); }}
      onKeyDown={e => {
        if (e.key === 'Escape') { setOpen(false); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setIndex(i => Math.max(0, Math.min(results.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
        if (e.key === 'Enter' && open) { e.preventDefault(); if (results[index]) choose(results[index]); }
      }} className="w-full min-h-11 px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-base sm:text-sm" />
    {open && !disabled && <div className="mt-2 rounded-xl border border-slate-200 bg-white">
      <p className="p-2 text-xs text-slate-500" role="status">{results.length} résultat(s) — sélectionnez une cliente</p>
      <div id={id} role="listbox" aria-label="Clientes" className="max-h-52 overflow-y-auto overscroll-contain touch-pan-y">
        {results.map((c, i) => <button key={c.id} id={`${id}-${i}`} type="button" role="option" aria-selected={c.id === value}
          onClick={() => choose(c)} className={`block w-full min-h-12 px-3 py-2 text-left text-sm ${i === index ? 'bg-sky-50' : 'hover:bg-slate-50'}`}>
          <span className="block font-semibold">{c.firstName} {c.lastName}</span><span className="text-xs text-slate-500">{c.phone || 'Téléphone à compléter'}</span>
        </button>)}
        {!results.length && <p className="p-3 text-sm text-slate-500">Aucune cliente ne correspond à votre recherche.</p>}
      </div>
    </div>}
  </div>;
}
