import React, { useId, useState } from 'react';
import type { Measurement } from '../../../types';

const metrics = [
  ['weight', 'Poids', 'kg'], ['chest', 'Poitrine', 'cm'], ['waist', 'Tour de taille', 'cm'],
  ['hips', 'Fessier (hanches)', 'cm'], ['leftArm', 'Bras gauche', 'cm'], ['navel', 'Nombril', 'cm'],
  ['lowerAbdomen', 'Bas du ventre', 'cm'], ['thighs', 'Cuisses', 'cm'],
  ['thighHigh', 'Cuisses haut', 'cm'], ['thighMid', 'Cuisses milieu', 'cm'],
  ['bodyFat', 'Masse grasse', '%'], ['muscleMass', 'Masse musculaire', '%'],
] as const;

const monthLabel = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateLabel = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC' });
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const stamp = (m: Measurement) => m.historicalMeasurements?.measuredAt || m.createdAt || m.date;

function reading(value: unknown, unit: string): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && (unit === '%' ? value >= 0 : value > 0)) return value;
}

export function MeasurementComparison({ measurements }: { measurements: Measurement[] }) {
  const titleId = useId();
  const [firstMonth, setFirstMonth] = useState('');
  const [secondMonth, setSecondMonth] = useState('');
  const latestByMonth = new Map<string, Measurement>();
  const sorted = [...measurements].filter(m => /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(m.date) && Number.isFinite(Date.parse(m.date)))
    .sort((a, b) => b.date.localeCompare(a.date) || stamp(b).localeCompare(stamp(a)) || b.id.localeCompare(a.id));
  for (const m of sorted) {
    const month = m.date.slice(0, 7);
    if (!latestByMonth.has(month)) latestByMonth.set(month, m);
  }
  const months = [...latestByMonth.keys()];
  const recent = latestByMonth.has(secondMonth) ? secondMonth : months[0];
  const earlier = latestByMonth.has(firstMonth) && firstMonth !== recent ? firstMonth : months.find(month => month !== recent);
  const first = earlier ? latestByMonth.get(earlier) : undefined;
  const second = latestByMonth.get(recent);
  if (!second) return null;

  function monthPicker(label: string, selected: string | undefined, other: string | undefined, change: (value: string) => void) {
    return <label className="space-y-1 text-xs font-semibold text-slate-600">
      <span className="block">{label}</span>
      <select value={selected || ''} onChange={event => change(event.target.value)} disabled={!selected}
        className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-sm">
        {!selected && <option value="">Aucun autre mois</option>}
        {months.filter(month => month !== other).map(month => <option key={month} value={month}>{monthLabel.format(new Date(`${month}-01`))}</option>)}
      </select>
    </label>;
  }

  return <section aria-labelledby={titleId} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
    <h4 id={titleId} className="font-bold text-slate-800">Comparatif mensuel</h4>
    <p className="text-xs text-slate-600">Le tableau utilise le dernier relevé de chaque mois choisi. Un tiret indique une mesure non renseignée.</p>
    {months.length < 2 && <p className="text-xs text-slate-600">Ajoutez un relevé dans un autre mois pour voir les écarts.</p>}
    <div className="grid grid-cols-2 gap-2">
      {monthPicker('Mois de référence', earlier, recent, setFirstMonth)}
      {monthPicker('Mois comparé', recent, earlier, setSecondMonth)}
    </div>
    <div className="overflow-x-auto rounded-xl border border-slate-100" tabIndex={0} role="region" aria-label="Tableau des mensurations par mois">
      <table className="w-full text-left text-xs tabular-nums">
        <thead className="bg-slate-50 text-slate-700">
          <tr>
            <th scope="col" className="p-2">Mesure</th>
            {first && <th scope="col" className="whitespace-nowrap p-2">{dateLabel.format(new Date(first.date))}</th>}
            <th scope="col" className="whitespace-nowrap p-2">{dateLabel.format(new Date(second.date))}</th>
            {first && <th scope="col" className="p-2">Écart</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {metrics.map(([key, label, unit]) => {
            const before = reading(first?.[key], unit);
            const after = reading(second[key], unit);
            const delta = before !== undefined && after !== undefined ? Math.round((after - before) * 100) / 100 : undefined;
            return <tr key={key}>
              <th scope="row" className="p-2 font-medium text-slate-700">{label}</th>
              {first && <td className="whitespace-nowrap p-2">{before === undefined ? '—' : `${number.format(before)} ${unit}`}</td>}
              <td className="whitespace-nowrap p-2">{after === undefined ? '—' : `${number.format(after)} ${unit}`}</td>
              {first && <td className="whitespace-nowrap p-2 font-semibold">{delta === undefined ? '—' : `${delta > 0 ? '+' : ''}${number.format(delta)} ${unit === '%' ? 'pts' : unit}`}</td>}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </section>;
}
