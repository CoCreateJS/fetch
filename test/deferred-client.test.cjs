const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/client.js'),'utf8');
test('deferred SSR source fetches, renders and clears its 304 marker',async()=>{
 const attrs=new Map([['src','/component.html'],['error','304']]);let content,requests=0,release,markCalled,finished=false;
 const gate=new Promise(resolve=>{release=resolve;}),called=new Promise(resolve=>{markCalled=resolve;});
 const el={tagName:'DIV',getAttribute:key=>attrs.get(key)??null,hasAttribute:key=>attrs.has(key),removeAttribute:key=>attrs.delete(key),async setValue(value){markCalled();await gate;content=value;finished=true;}};
 const init=vm.runInNewContext('const sourceTagNames=new Set();'+source.slice(source.indexOf('async function initElements('),source.indexOf('observer.init({'))+'\ninitElements',{initializing:new WeakMap(),getConfiguredBackendOrigin:async()=>undefined,getDocumentOrigin:()=>"https://example.test",responseOrigin:(response,requestUrl)=>new URL(response.url||requestUrl.href).origin,rebaseResourceReferences:markup=>markup,document:{baseURI:'https://example.test/'},window:{location:{origin:'https://example.test',href:'https://example.test/'}},URL,sessionStorage:{getItem:()=>null},fetch:async url=>{requests++;return {status:200,ok:true,url,text:async()=>'<p>Cached or fetched content</p>'};},console,ObjectId:()=>''});
 let initialized=false;const pending=init([el]).then(()=>{initialized=true;});
 await called;await Promise.resolve();assert.equal(initialized,false);assert.equal(finished,false);
 release();await pending;
 assert.equal(requests,1);assert.equal(content,'<p>Cached or fetched content</p>');assert.equal(finished,true);assert.equal(attrs.has('error'),false);
});
