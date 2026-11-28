import React from 'react';
import { strict as assert } from 'node:assert';
import { renderToStaticMarkup } from 'react-dom/server';
import { MeasurementDetails } from '../src/components/manager/cards/MeasurementDetails';
import { MeasurementComparison } from '../src/components/manager/cards/MeasurementComparison';
import { MeasurementHistory } from '../src/components/manager/cards/MeasurementHistory';
import { ManagerMeasurementsView } from '../src/components/manager/ManagerMeasurementsView';
import { HistoricalMemberships } from '../src/components/manager/cards/HistoricalMemberships';
import type { Client, Measurement } from '../src/types';

const measurement: Measurement = {
  id:'measurement-a',clientId:'client-a',centerId:'center-a',date:'2023-08-28',weight:103.2,
  waist:94,heightCm:160,leftArm:37,lowerAbdomen:114,navel:112,thighHigh:72,thighMid:65,targetWeight:90,loggedBy:'legacy-import',
};
const details=renderToStaticMarkup(<MeasurementDetails measurement={measurement} />);
for(const label of ['Taille corporelle','Tour de taille','Bras gauche','Bas du ventre','Nombril','Cuisses H','Cuisses M','Objectif de poids']) assert(details.includes(label),label);
for(const value of ['160 cm','94 cm','90 kg','72 cm','65 cm']) assert(details.includes(value),value);
const invalid: Measurement={...measurement,heightCm:undefined,targetWeight:undefined,historicalMeasurements:{height:'1068.00',waist:'94.00',leftArm:'37.00',lowerAbdomen:'114.00',navel:'112.00',thighHigh:'72.00',thighMid:'65.00',targetWeight:'1.65',measuredAt:'2023-08-28T20:49:51',sourceSha256:'source',sourcePage:3}};
const anomaly=renderToStaticMarkup(<MeasurementDetails measurement={invalid} />);
assert(anomaly.includes('à vérifier'));assert(anomaly.includes('1068.00'));assert(!anomaly.includes('1068 cm'));assert(!anomaly.includes('1,65 kg'));
const history=renderToStaticMarkup(<MeasurementHistory measurements={[measurement,{...measurement,id:'measurement-b',weight:104}]} />);
assert.equal((history.match(/<details /g)||[]).length,2,'Same-day source records must remain separate.');
const manager=renderToStaticMarkup(<ManagerMeasurementsView centerId="center-a" clients={[{id:'client-a',centerId:'center-a',firstName:'Client',lastName:'Test'} as Client]} measurements={[measurement,{...measurement,id:'foreign',centerId:'center-b',weight:999}]} onLogMeasurementClick={()=>{}} />);
assert(!manager.includes('999'),'A measurement from another center must not be rendered.');
console.log('Measurement display: complete fields, distinct height/waist, flagged anomalies, separate records and center isolation OK.');
const member: NonNullable<Client['legacyMemberships']>[string] = {
  id:'5256',clientId:'client-a',centerId:'center-a',centerName:'BirKhadem',status:'inactive',sourceStatus:'Inactif',
  validFrom:'2023-12-30T16:49:27',validTo:'2026-01-29T16:49:27',createdAt:'2023-12-30T16:50:16Z',modifiedAt:'2026-01-30T01:02:11Z',
  amount:null,source:{file:'07_AQ8_Adhesions_Premium.pdf',sha256:'source',page:3},
};
const client: Client={id:'client-a',centerId:'center-a',firstName:'Client',lastName:'Test',email:'test@example.com',phone:'',createdAt:'2023-01-01',legacyMemberships:{membership_5256:member}};
const archive=renderToStaticMarkup(<HistoricalMemberships client={client} />);
assert(archive.includes('Inactive'));assert(archive.includes('30/12/2023'));assert(archive.includes('29/01/2026'));
assert(!archive.includes('<button'),'Historical memberships must not offer activation or payment actions.');
assert.equal(renderToStaticMarkup(<HistoricalMemberships client={{...client,centerId:'center-b'}} />),'');
assert.equal(renderToStaticMarkup(<HistoricalMemberships client={{...client,id:'client-b'}} />),'');
console.log('Historical memberships: inactive archive, dates, no activation actions and client/center isolation OK.');

const comparison = renderToStaticMarkup(<MeasurementComparison measurements={[
  { ...measurement, date: '2026-10-02', leftArm: 99, hips: 120 },
  { ...measurement, id: 'october-last', date: '2026-10-23', leftArm: 36, hips: 104 },
  { ...measurement, id: 'november', date: '2026-11-07', leftArm: 34.5, hips: 101, navel: undefined, lowerAbdomen: 110.5, thighHigh: 70.75, thighMid: 63.5 },
]} />);
assert.match(comparison, /23\/10\/2026/);
assert.match(comparison, /7\/11\/2026|07\/11\/2026/);
assert.match(comparison, /-1,5 cm/);
assert.match(comparison, /-3 cm/);
assert.doesNotMatch(comparison, /99 cm|NaN/);
assert.match(comparison, /Nombril<\/th><td[^>]*>112 cm<\/td><td[^>]*>—<\/td><td[^>]*>—<\/td>/);

for (const [label, before, after, delta] of [
  ['Bas du ventre', '114', '110,5', '-3,5'],
  ['Cuisses haut', '72', '70,75', '-1,25'],
  ['Cuisses milieu', '65', '63,5', '-1,5'],
]) {
  assert.match(comparison, new RegExp(`${label}</th><td[^>]*>${before} cm</td><td[^>]*>${after} cm</td><td[^>]*>${delta} cm</td>`));
}
