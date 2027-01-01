const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function worker(offline=false) {
  const handlers={}, writes=[];
  const self={location:{origin:'https://example.test'},addEventListener:(event,fn)=>handlers[event]=fn};
  const caches={match:async key=>key==='/'?'offline':undefined,open:async()=>({put:key=>writes.push(key.url)})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'public/sw.js'),'utf8'),{
    self,caches,URL,fetch:async()=>{if(offline)throw Error();return new Response('ok')}
  });
  return {writes,request(url,mode='navigate',method='GET'){
    let result;
    handlers.fetch({request:{url:new URL(url,self.location.origin).href,method,mode},respondWith:value=>result=value});
    return result;
  }};
}
test('auth, API, foreign origins and mutations bypass cache',()=>{
  const w=worker();
  for(const url of ['/api','/api/public/config','/auth/callback','/login','/register','https://other.test/x'])assert.equal(w.request(url),undefined);
  assert.equal(w.request('/','same-origin','POST'),undefined);
});
test('navigation falls back to app shell offline',async()=>{
  assert.equal(await worker(true).request('/doctors'),'offline');
});
test('static assets cache, query-bearing navigations do not',async()=>{
  const w=worker();
  await w.request('/doctors?search=private');
  await w.request('/assets/app.js','cors');
  assert.deepEqual(w.writes,['https://example.test/assets/app.js']);
});
