import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser} from '@xmldom/xmldom';
import {zipSync,strToU8} from 'fflate';
import {readOffice} from '../src/read.mjs';
import {verify} from '../src/verify.mjs';

function parse(parts) {
  const bytes = zipSync(Object.fromEntries(Object.entries(parts).map(([key,s])=>[key,strToU8(s)])));
  return readOffice(bytes,DOMParser);
}
const book = (val='8',formula='<f>B2*C2</f>',state='visible',cache=32) => parse({
  'xl/workbook.xml':'<workbook xmlns:r="urn:rels"><sheets><sheet name="预算" r:id="r1" state="'+state+'"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="r1" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml':'<sst><si><r><t>测</t></r><r><t>试</t></r></si></sst>',
  'xl/worksheets/sheet1.xml':'<worksheet><sheetData><row><c r="A2" t="s"><v>0</v></c><c r="B2"><v>'+val+'</v></c><c r="D2">'+formula+'<v>'+cache+'</v></c></row></sheetData></worksheet>'
});
const doc = (...parts) => parse({'word/document.xml':'<w:document xmlns:w="urn:w"><w:body>'+
  parts.map(s=>'<w:p><w:r><w:t>'+s+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>'});
const task='只把 预算!B2 改为 12，其他不变';
const replace='将「初稿」替换为「定稿」';
test('only requested edits and formula recalc',()=>{
  const result=verify(book(),book('12',undefined,'visible',48),task+'\n将 预算!A2 改为「测试」');
  assert.equal(result.verdict,'PASS');
  assert.equal(result.counts.ok,2);
});
test('formula overwritten, sheet hidden, target missed',()=>{
  const result=verify(book(),book('9','','hidden'),task);
  assert.deepEqual(result.counts,{ok:0,miss:1,extra:2});
  assert.equal(result.verdict,'FAIL');
});
test('formula target',()=>assert.equal(verify(book(),book('8','<f>B2+5</f>','visible',13),'将 预算!D2 改为 =B2+5').verdict,'PASS'));
test('text and numbers differ',()=>assert.equal(verify(book(),book('12'),'将 预算!B2 改为「12」').counts.miss,1));
test('reject unknown, duplicate and invalid rules',()=>{
  for (const q of ['',task+'\n'+task,'检查一下',task+'，再改标题',task.replace('预算','不存在'),task.replace('B2','XFE2')])
    assert.throws(()=>verify(book(),book(),q));
});
test('Word replacement across runs and repeated matches',()=>{
  assert.equal(verify(doc('初</w:t><w:t>稿、初稿'),doc('定稿、定稿'),replace).verdict,'PASS');
});
test('Word missing replacement and collateral edit',()=>{
  assert.deepEqual(verify(doc('初稿','不变'),doc('初稿','有变'),replace).counts,{ok:0,miss:1,extra:1});
});
test('Word never passes absent target or changed paragraph count',()=>{
  assert.throws(()=>verify(doc('终稿'),doc('定稿'),replace));
  assert.equal(verify(doc('初稿'),doc('定稿','新增'),replace).verdict,'FAIL');
});
test('reject broken package, mixed formats, unsupported and ambiguous data',()=>{
  assert.throws(()=>readOffice(new Uint8Array(3),DOMParser));
  assert.throws(()=>verify(book(),doc('初稿'),task));
  assert.throws(()=>book('8','<f t="shared"/>'));
  assert.throws(()=>parse({'word/document.xml':'<!DOCTYPE document><document/>'}));
  assert.throws(()=>doc('初稿<w:ins/>'));
});
