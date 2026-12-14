import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,verify,compare} from '../src/verify.mjs';
import {RuleConflict} from '../src/plan.mjs';

const sheet = (a,b='会议室3010',c='保留')=>({
  type:'xlsx',sheets:[{name:'Sheet1'}],
  cells:new Map([a,b,c].map((value,i)=>['Sheet1!B'+(9+i),{kind:'text',value}]))
});
const old=sheet('会议室301'), done=sheet('会议室302'), request='会议室301改成会议室302';
test('unquoted replacements locate text in a sheet with no headers',()=>{
  for (const t of [request,'把会议室301换成会议室302，其他不变','会议室301 → 会议室302','将“会议室301”替换为“会议室302”']) {
    const report=verify(old,done,t);
    assert.equal(report.verdict,'PASS');
    assert.deepEqual(report.rows.map(r=>r.at),['Sheet1!B9']);
  }
  assert.equal(verify(old,old,request).counts.miss,1);
  assert.equal(verify(old,sheet('会议室302','会议室3010','多改'),request).counts.extra,1);
  assert.throws(()=>plan(request,done),/没找到/);
});
test('match within a cell without discarding surrounding text or allowing other edits',()=>{
  const a=sheet('地址：会议室301，东门');
  assert.equal(verify(a,sheet('地址：会议室302，东门'),request).verdict,'PASS');
  assert.equal(verify(a,sheet('会议室302'),request).verdict,'FAIL');
});
test('duplicate text offers positions, checks only the chosen location or all on request',()=>{
  const repeated=sheet('会议室301','会议室301');
  assert.throws(()=>plan(request,repeated),e=>e instanceof RuleConflict && e.options.length===2);
  const rules=plan(request,repeated,undefined,new Map([['会议室301','Sheet1!B10']]));
  assert.equal(verify(repeated,sheet('会议室301','会议室302'),request,rules).verdict,'PASS');
  assert.equal(verify(repeated,sheet('会议室302','会议室302'),request,rules).counts.extra,1);
  assert.equal(verify(repeated,sheet('会议室302','会议室302'),'会议室301全部改成会议室302').counts.ok,2);
});
test('plain word replacements, numeric content and formula protection',()=>{
  const doc=text=>({type:'docx',paragraphs:[text]});
  assert.equal(verify(doc('会议室301'),doc('会议室302'),request).verdict,'PASS');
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
