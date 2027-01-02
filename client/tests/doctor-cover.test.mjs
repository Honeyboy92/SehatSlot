import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {doctorCover} from '../src/lib/specialties.ts';

for (const [name, surgeon, asset] of [
  ['Orthopedic',false,'bone'],['Orthopaedic Surgeon',true,'bone'],
  ['Orthodontist',false,'tooth'],['Dentist',true,'tooth'],
  ['Neurologist',false,'brain'],['Ophthalmologist',true,'eye'],
  ['Cardiology',false,'heart'],['Pulmonology',false,'lungs'],
  ['General Surgery',true,'surgery'],['Dermatology',false,'clinic']
]) test(name,()=>{
  const src=doctorCover(name,surgeon);
  assert.equal(src,`/care/${asset}.jpg`);
  assert.ok(existsSync(new URL('../public'+src,import.meta.url)));
});
