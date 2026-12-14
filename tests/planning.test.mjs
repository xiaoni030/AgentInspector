import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plan,verify,checklist} from '../src/verify.mjs';
import {RuleConflict} from '../src/plan.mjs';
import {secondOpinion,evidence} from '../src/opinion.mjs';

const task='把预算表中安全帽的数量改为100，单价不要变，其他内容保持不变。';
function book(n=80,price=35,name='预算') {
  const raw={A1:'年末预算',B3:'物资名称',C3:'单价（元）',AA3:'数 量（个）',
    B8:'安全帽',C8:price,AA8:n,B9:'工作服',C9:20,AA9:60};
  const cells=new Map(Object.entries(raw).map(([ref,v])=>[name+'!'+ref,{kind:typeof v==='string'?'text':'number',value:String(v)}]));
  return {type:'xlsx',sheets:[{name}],cells};
}
const doc=(...paragraphs)=>({type:'docx',paragraphs});
test('resolve by original label and header with units, multi-letter columns, and explicit protection',()=>{
  const original=book();
  assert.deepEqual(checklist(original,plan(task,original)).map(r=>[r.action,r.at,r.expected]),[
    ['修改','预算!AA8','100'],['保留','预算!C8','35']]);
  assert.deepEqual(verify(original,book(100,40),task).counts,{ok:1,miss:0,extra:1});
  assert.equal(verify(original,book(100),task).verdict,'PASS');
  assert.equal(verify(original,book(),task).verdict,'FAIL');
  const changed=book(100);
  changed.cells.delete('预算!B8');
  assert.equal(verify(original,changed,task).counts.extra,1);
});
test('multi-item edits, explicit coordinates and quoted delimiters',()=>{
  const req='请把安全帽的数量改成100；将工作服的数量调整为70，单价不变';
  assert.equal(plan(req,book()).length,4);
  assert.equal(plan('将 预算!A1 改为「预算，定稿」',book())[0].expected.value,'预算，定稿');
  assert.equal(plan('将 预算!D4 改为 =SUM(B4,C4)',book())[0].expected.value,'=SUM(B4,C4)');
  assert.equal(plan('将 预算!D4 改为 =SUM(B4,C4)，其他不变',book())[0].expected.value,'=SUM(B4,C4)');
});
test('reject ambiguous rows and columns, unsupported clauses and conflicting locks',()=>{
  const a=book();
  a.cells.set('预算!B9',a.cells.get('预算!B8'));
  assert.throws(()=>plan(task,a),RuleConflict);
  const b=book();
  b.cells.set('预算!D3',b.cells.get('预算!AA3'));
  assert.throws(()=>plan(task,b),RuleConflict);
  for (const line of ['把安全帽的数量改成100，数量不变','把安全帽的数量改成100，重写所有备注',
    '把不存在的数量改成100','把安全帽的数量改成100，未知字段不变','把安全帽的数量改为100个以上'])
    assert.throws(()=>plan(line,book()));
});
test('multiple worksheets and exact sheet qualification',()=>{
  const a=book(), b=book(80,35,'采购');
  a.sheets.push(...b.sheets);
  for (const pair of b.cells) a.cells.set(...pair);
  assert.throws(()=>plan('把安全帽数量改为100',a),RuleConflict);
  assert.equal(plan(task,a)[0].key,'预算!AA8');
});
test('Word target paragraph leaves matching text elsewhere protected',()=>{
  const q='把第2段中的“周三”改为“周五”，其他内容保持不变';
  assert.equal(verify(doc('周三','周三'),doc('周三','周五'),q).verdict,'PASS');
  assert.equal(verify(doc('周三','周三'),doc('周五','周五'),q).counts.extra,1);
  assert.throws(()=>plan(q,doc('周三','周四')));
  assert.throws(()=>plan(q+'\n将「周三」替换为「周四」',doc('周三','周三')),RuleConflict);
  assert.equal(verify(doc('初稿','周三'),doc('定稿','周五'),q+'\n将「初稿」替换为「定稿」').counts.ok,2);
});
test('API adapters send only bounded evidence, never file paths or secrets in payload',async()=>{
  const report={...verify(book(),book(100,50),task),files:['private.xlsx']};
  for(const provider of ['openai','deepseek','ollama']){
    const env={INSPECTOR_PROVIDER:provider,INSPECTOR_MODEL:'mock',OPENAI_API_KEY:'test-secret',DEEPSEEK_API_KEY:'test-secret'};
    let called=false;
    const result=await secondOpinion(report,env,async (url,req)=>{
      called=true;
      assert.equal(new URL(url).hostname,({openai:'api.openai.com',deepseek:'api.deepseek.com',ollama:'127.0.0.1'})[provider]);
      assert.equal(req.headers.Authorization,provider==='ollama'?undefined:'Bearer test-secret');
      assert.doesNotMatch(req.body,/private\.xlsx|test-secret|originalSha256/);
      assert.equal(req.redirect,'error');
      return Response.json({choices:[{message:{content:'{"assessment":"AGREE","notes":["单价有变化"]}'}}]});
    });
    assert.ok(called);
    assert.equal(result.assessment,'AGREE');
    assert.equal(report.verdict,'FAIL');
  }
});
test('no config, bad responses and incomplete evidence never count as a positive opinion',async()=>{
  const report=verify(book(),book(100),task);
  assert.equal((await secondOpinion(report,{})).needsHuman,true);
  const env={INSPECTOR_PROVIDER:'ollama',INSPECTOR_MODEL:'mock'};
  for (const res of [new Response('not json'),new Response('',{status:429}),Response.json({choices:[{message:{content:'{"assessment":"PASS"}'}}]})])
    assert.equal((await secondOpinion(report,env,async()=>res)).assessment,'UNCERTAIN');
  report.rows[0].to='x'.repeat(300);
  assert.ok(evidence(report).partial);
  report.rows=Array(50).fill(report.rows[0]);
  assert.equal(evidence(report).sample.length,12);
});
