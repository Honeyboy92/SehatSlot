import test from 'node:test';
import assert from 'node:assert/strict';
import {nearbySearch, metres, inKarachi} from '../src/lib/nearby.ts';

test('nearby phrases preserve facility names and type',()=>{
  for(const q of ['Near me','nearby','NEAR-ME','around me','mere paas','mere aas paas','میرے قریب']){
    assert.deepEqual(nearbySearch(q),{near:true,kind:'',term:''});
  }
  assert.deepEqual(nearbySearch('nearest dental clinic'),{near:true,kind:'clinic',term:'dental'});
  assert.deepEqual(nearbySearch('hospitals near my location'),{near:true,kind:'hospital',term:''});
});
test('ordinary searches do not trigger permission',()=>{
  for(const q of ['','Gulshan','Family Care Clinic & Ultrasound Center','Near Medical Centre']){
    assert.equal(nearbySearch(q).near,false);
  }
});
test('Karachi bounds and three kilometre limit',()=>{
  const p={lat:24.898668,lon:67.113977};
  assert.ok(inKarachi(p));
  assert.ok(!inKarachi({lat:31.52,lon:74.35}));
  assert.equal(metres(p,p),0);
  assert.ok(metres(p,{...p,lat:p.lat+.026})<3000);
  assert.ok(metres(p,{...p,lat:p.lat+.028})>3000);
});
