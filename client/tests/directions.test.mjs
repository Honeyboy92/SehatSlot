import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {directionsUrl} from '../src/lib/nearby.ts';

test('directions use only the selected destination for every directory pin',()=>{
  const {points}=JSON.parse(readFileSync(new URL('../public/karachi-directory.json',import.meta.url),'utf8'));
  assert.ok(points.length);
  for(const p of points){
    const url=new URL(directionsUrl(p));
    assert.equal(url.origin+url.pathname,'https://www.google.com/maps/dir/');
    assert.deepEqual(Object.fromEntries(url.searchParams),{api:'1',destination:p.lat+','+p.lon,dir_action:'navigate'});
  }
});
test('invalid or out-of-area pins cannot start directions',()=>{
  for(const lat of [0,null,NaN,Infinity,31])assert.equal(directionsUrl({lat,lon:67}),undefined);
  assert.equal(directionsUrl({lat:24.9,lon:0}),undefined);
});
