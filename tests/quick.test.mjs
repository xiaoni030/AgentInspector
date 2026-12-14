import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,verify,compare} from '../src/verify.mjs';
import {RuleConflict} from '../src/plan.mjs';

const sheet = (a,b='附件',c='保留')=>({
  type:'xlsx',sheets:[{name:'Sheet1'}],
  cells:new Map([a,b,c].map((value,i)=>['Sheet1!B'+(9+i),{kind:'text',value}]))
});
const old=sheet('初稿'), done=sheet('定稿'), request='初稿改成定稿';
test('unquoted replacements locate text in a sheet with no headers',()=>{
  for (const t of [request,'把初稿换成定稿，其他不变','初稿 → 定稿','将“初稿”替换为“定稿”']) {
    const report=verify(old,done,t);
    assert.equal(report.verdict,'PASS');
    assert.deepEqual(report.rows.map(r=>r.at),['Sheet1!B9']);
  }
  assert.equal(verify(old,old,request).counts.miss,1);
  assert.equal(verify(old,sheet('定稿','附件','多改'),request).counts.extra,1);
  assert.throws(()=>plan(request,done),/没找到/);
});
test('an item number does not match a longer number',()=>{
  const report=verify(sheet('物料12','物料120'),sheet('物料13','物料120'),'物料12改成物料13');
  assert.equal(report.verdict,'PASS');
  assert.deepEqual(report.rows.map(r=>r.at),['Sheet1!B9']);
});
test('match within a cell without discarding surrounding text or allowing other edits',()=>{
  const a=sheet('文件：初稿，请查收');
  assert.equal(verify(a,sheet('文件：定稿，请查收'),request).verdict,'PASS');
  assert.equal(verify(a,sheet('定稿'),request).verdict,'FAIL');
});
test('duplicate text offers positions, checks only the chosen location or all on request',()=>{
  const repeated=sheet('初稿','初稿');
  assert.throws(()=>plan(request,repeated),e=>e instanceof RuleConflict && e.options.length===2);
  const rules=plan(request,repeated,undefined,new Map([['初稿','Sheet1!B10']]));
  assert.equal(verify(repeated,sheet('初稿','定稿'),request,rules).verdict,'PASS');
  assert.equal(verify(repeated,sheet('定稿','定稿'),request,rules).counts.extra,1);
  assert.equal(verify(repeated,sheet('定稿','定稿'),'初稿全部改成定稿').counts.ok,2);
});
test('plain word replacements, numeric content and formula protection',()=>{
  const doc=text=>({type:'docx',paragraphs:[text]});
  assert.equal(verify(doc('初稿'),doc('定稿'),request).verdict,'PASS');
  const n=sheet('名称');
  n.cells.set('Sheet1!A1',{kind:'number',value:'18'});
  n.cells.set('Sheet1!B1',{kind:'formula',value:'=18+5'});
  assert.deepEqual(plan('18改为20',n).map(r=>r.key),['Sheet1!A1']);
  assert.throws(()=>plan('18+5改成24',n));
});
test('no task comparison lists changes and never declares acceptance',()=>{
  assert.equal(compare(old,done).verdict,'DIFF_ONLY');
  assert.equal(compare(old,old).rows.length,0);
  assert.deepEqual(compare(old,done).rows.map(r=>r.at),['Sheet1!B9']);
  const word=paragraphs=>({type:'docx',paragraphs});
  assert.equal(compare(word(['甲']),word(['乙'])).rows[0].to,'乙');
  assert.throws(()=>compare(old,word([])),/相同格式/);
});
