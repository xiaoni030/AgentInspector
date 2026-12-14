import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {strToU8,zipSync} from 'fflate';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {reviews} from '../src/reviews.mjs';

const task = '只把 预算!B2 改为 12，其他不变', file = '我的 预算.xlsx';
const server = fileURLToPath(new URL('../mcp.mjs',import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'agent-review-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root = join(dir,'中文 工作夹');
  mkdirSync(root);
  const save = (n=8,extras=0,dest=file) => writeFileSync(join(root,dest),zipSync({
    'xl/workbook.xml':strToU8('<workbook xmlns:r="urn:r"><sheets><sheet name="预算" r:id="s"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels':strToU8('<Relationships><Relationship Id="s" Target="worksheets/s.xml"/></Relationships>'),
    'xl/worksheets/s.xml':strToU8('<worksheet><sheetData><row><c r="B2"><v>'+n+'</v></c>'+
      Array.from({length:extras},(_,i)=>'<c r="A'+(i+1)+'"><v>4</v></c>').join('')+'</row></sheetData></worksheet>')
  }));
  save();
  return {root,save,store:reviews(root),path:join(root,file)};
}
async function connect(root) {
  const client = new Client({name:'test',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[server,'--root',root]}));
  return client;
}
test('MCP handshake, on-disk snapshot, restart, failure, repair, and read-only review',async t=>{
  const {root,save,path} = fixture(t);
  const old = readFileSync(path);
  let client = await connect(root);
  const call = (name,args)=>client.callTool({name,arguments:args});
  try {
    const {tools} = await client.listTools();
    assert.deepEqual(tools.map(x=>x.name).sort(),['check_review','start_review']);
    const {reviewId,originalSha256} = (await call('start_review',{file,task})).structuredContent;
    assert.match(reviewId,/^[a-f0-9]{64}$/);
    assert.deepEqual(old,readFileSync(path));
    await client.close();
    save(10,1);
    client = await connect(root);
    const bad = await call('check_review',{reviewId});
    assert.deepEqual(bad.structuredContent.counts,{ok:0,miss:1,extra:1});
    assert.equal(bad.structuredContent.verdict,'FAIL');
    assert.equal(bad.structuredContent.issues[0].expected,'12');
    assert.deepEqual(JSON.parse(bad.content[0].text),bad.structuredContent);
    assert.equal((await call('check_review',{reviewId,task:'new task'})).isError,true);
    save(12);
    const current = readFileSync(path);
    const good = (await call('check_review',{reviewId})).structuredContent;
    assert.equal(good.originalSha256,originalSha256);
    assert.equal(good.verdict,'PASS');
    assert.deepEqual(current,readFileSync(path));
    assert.deepEqual(old,readFileSync(join(root,'.agent-inspector',reviewId,'original.xlsx')));
    const lost = await call('check_review',{reviewId,candidate:'不存在.xlsx'});
    assert.equal(lost.isError,true);
    assert.equal(lost.structuredContent.verdict,'UNKNOWN');
  } finally { await client.close(); }
});
test('reject invalid task, parent, absolute path, hidden directory, link and snapshot aliases',t=>{
  const {store,root,save,path} = fixture(t);
  assert.throws(()=>store.start({file,task:'任意改'}));
  assert.equal(existsSync(join(root,'.agent-inspector')),false);
  save(8,0,'../outside.xlsx');
  symlinkSync(join(root,'..'),join(root,'link'),process.platform==='win32'?'junction':'dir');
  for (const f of [path,'../outside.xlsx','..\\outside.xlsx','link/outside.xlsx','.agent-inspector/a.xlsx','bad.txt','C:foo.xlsx'])
    assert.throws(()=>store.start({file:f,task}));
  const {reviewId} = store.start({file,task});
  assert.throws(()=>store.check({reviewId,candidate:'../outside.xlsx'}));
  assert.throws(()=>store.check({reviewId:'..'}));
});
test('manifest and snapshot are independently checked',t=>{
  const {store,root} = fixture(t);
  for(const target of ['original.xlsx','review.json']){
    const {reviewId} = store.start({file,task});
    writeFileSync(join(root,'.agent-inspector',reviewId,target),'tampered');
    assert.throws(()=>store.check({reviewId}),/已改变/);
  }
});
test('alternative candidate, paged feedback bound to candidate digest',t=>{
  const {store,save} = fixture(t);
  const {reviewId} = store.start({file,task});
  const candidate = '输出.xlsx';
  save(12,16,candidate);
  const first = store.check({reviewId,candidate});
  assert.equal(first.issues.length,12);
  assert.equal(first.totalIssues,16);
  const params = {reviewId,candidate,offset:first.nextOffset,candidateSha256:first.candidateSha256};
  assert.equal(store.check(params).issues.length,4);
  save(12,0,candidate);
  assert.throws(()=>store.check(params),/重新验收/);
  assert.equal(store.check({reviewId,candidate}).verdict,'PASS');
});
