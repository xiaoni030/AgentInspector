import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser} from '@xmldom/xmldom';
import {strToU8,zipSync} from 'fflate';
import {verify,compare} from '../src/verify.mjs';
import {column} from '../src/align.mjs';
import {readOffice} from '../src/read.mjs';

const task='把安全帽的数量改为100，单价不变';
const table=[['品名','数量','单价','合计'],['安全帽',80,35,2800],['手套',2,3,6],['水杯',3,8,24],
  ['胶带',12,2,24],['口罩',5,1,5]];
function sheet(data) {
  const cells=new Map();
  data.forEach((row,i)=>row.forEach((v,j)=>{
    if (v!==null) cells.set('预算!'+column(j+1)+(i+1),typeof v==='object'?v:
      {kind:typeof v==='number'?'number':v.startsWith('=')?'formula':'text',value:String(v)});
  }));
  return {type:'xlsx',sheets:[{name:'预算',state:'visible',merges:[]}],cells};
}
const base=sheet(table);
test('a four-cell row inserted above four records gives one structural change, in both directions',()=>{
  const add=sheet([...table.slice(0,2),['纸箱',1,2,2],...table.slice(2)]);
  assert.deepEqual(compare(base,add).rows.map(r=>r.label),['新增行']);
  assert.deepEqual(compare(add,base).rows.map(r=>r.label),['删除行']);
});
test('column alignment tracks simultaneous edits without excusing extra edits',()=>{
  const data=table.map((line,i)=>[line[0],i?'件':'单位',...line.slice(1)]);
  data[1][2]=100; data[2][3]=50;
  const result=verify(base,sheet(data),task);
  assert.deepEqual(result.counts,{ok:2,miss:0,extra:2});
  assert.equal(result.rows[0].at,'预算!B2 → C2');
  assert.deepEqual(result.rows.slice(2).map(r=>r.label),['新增列','']);
  assert.equal(compare(sheet(data),base).rows[0].label,'删除列');
});
test('deleting a requested row cannot silently remove its acceptance rule',()=>{
  const result=verify(base,sheet([table[0],...table.slice(2)]),task);
  assert.equal(result.verdict,'FAIL');
  assert.equal(result.counts.miss,1);
  assert.ok(result.rows.some(r=>r.label==='删除行'));
});
test('repeated rows and reordering do not get silently dropped',()=>{
  const a=sheet([['甲',1],['甲',1],['乙',2]]);
  assert.ok(compare(a,sheet([['甲',1],['乙',2],['甲',1]])).rows.length);
  assert.ok(compare(a,sheet([['甲',2],['甲',1],['乙',2]])).rows.length);
});
test('moving references collapse into structure but arbitrary formula edits remain visible',()=>{
  const a=sheet([['品名','数量','合计'],['甲',2,'=$B2*3'],['乙',4,'=B3*3']]);
  const b=sheet([['品名','数量','合计'],['新增',1,3],['甲',2,'=$B3*3'],['乙',4,'=B4*3']]);
  assert.equal(compare(a,b).rows.length,1);
  assert.equal(compare(a,b).formulas.adjusted,2);
  b.cells.get('预算!C4').value='=B4*4';
  assert.equal(compare(a,b).rows[1].label,'公式已修改');
});
const f=(value,cached)=>({kind:'formula',value,cached});
test('partial recalculation follows cell dependencies, ranges, parentheses and percentages',()=>{
  const row=[2,3,f('=SUM($A$1:B1,5)',10),f('=(C1+2)*50%',6),f('=MAX(A1:B1)',3)];
  const a=sheet([row]);
  const report=compare(a,a);
  assert.equal(report.formulas.computed,2);
  assert.equal(report.formulas.compared,2);
  assert.equal(report.rows.length,0);
  const bad=sheet([[2,3,row[2],f('=(C1+2)*50%',5),row[4]]]);
  assert.match(compare(a,bad).rows[0].to,/复算值 6/);
});
test('stale cache after a requested edit fails and missing cache is explicitly not compared',()=>{
  const original=sheet([[3,f('=A1*2',6)]]);
  const bad=verify(original,sheet([[4,f('=A1*2',6)]]),'预算!A1改成4');
  assert.equal(bad.verdict,'FAIL');
  assert.equal(bad.rows[1].label,'公式异常');
  const ok=verify(original,sheet([[4,f('=A1*2')]]),'预算!A1改成4');
  assert.equal(ok.verdict,'PASS');
  assert.equal(ok.formulas.compared,0);
});
test('new broken references, circular formulas, zero division and cached errors are reported',()=>{
  for (const formula of [f('=#REF!+1'),f('=B1'),f('=2/0'),{...f('=NA()'),error:'#N/A'}]) {
    const x=compare(sheet([[2,3]]),sheet([[2,formula]]));
    assert.ok(x.rows.some(r=>r.label==='公式异常'));
  }
  const same=sheet([[f('="#REF!"'),f('=SUM(A1:XFD1048576)')]]);
  assert.equal(compare(same,same).formulas.errors,0);
  assert.equal(compare(sheet([['=2+3']]),sheet([[5]])).rows[0].label,'公式被覆盖');
});
function xmlBook(xfs,idx,extra='',content='<v>35</v>',type='n') {
  const parts={
    'xl/workbook.xml':'<workbook xmlns:r="urn:r"><sheet name="预算" r:id="a"/></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="a" Target="worksheets/s.xml"/></Relationships>',
    'xl/styles.xml':'<styleSheet>'+extra+'<cellXfs>'+xfs+'</cellXfs></styleSheet>',
    'xl/worksheets/s.xml':'<worksheet><sheetData><row><c r="A1"><v>2</v></c><c r="B1" t="'+type+'" s="'+idx+'">'+content+'</c></row></sheetData></worksheet>'
  };
  return readOffice(zipSync(Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,strToU8(v)]))),DOMParser);
}
test('resolve actual formats, ignore style ID reordering and report percentage changes',()=>{
  const a=xmlBook('<xf/><xf numFmtId="10"/>',0);
  const b=xmlBook('<xf/><xf numFmtId="10"/>',1);
  const c=xmlBook('<xf/><xf/><xf numFmtId="164"/>',2,'<numFmts><numFmt numFmtId="164" formatCode="0.00%"/></numFmts>');
  assert.deepEqual(compare(b,c).rows,[]);
  const r=verify(a,b,'预算!B1改成35');
  assert.equal(r.verdict,'FAIL');
  assert.equal(r.rows[1].category,'format');
  assert.match(r.rows[1].to,/0.00%/);
  assert.throws(()=>xmlBook('<xf/>',5),/样式/);
});
test('font, border, fill and alignment are checked together per occupied cell',()=>{
  const extra='<fonts><font/><font><b/></font></fonts><fills><fill/><fill><patternFill patternType="solid"/></fill></fills><borders><border/><border><left style="thin"/></border></borders>';
  const before=xmlBook('<xf/>',0,extra);
  const after=xmlBook('<xf/><xf fontId="1" fillId="1" borderId="1"><alignment horizontal="right"/></xf>',1,extra);
  const diff=compare(before,after);
  assert.equal(diff.rows.length,1);
  assert.match(diff.rows[0].label,/字体、填充、边框、对齐/);
});
test('read cached error and stale numeric value from Office XML',()=>{
  const correct=xmlBook('<xf/>',0,'','<f>A1+1</f><v>3</v>');
  const stale=xmlBook('<xf/>',0,'','<f>A1+1</f><v>4</v>');
  const bad=xmlBook('<xf/>',0,'','<f>A1+1</f><v>#VALUE!</v>','e');
  assert.match(compare(correct,stale).rows[0].to,/复算值 3/);
  assert.match(compare(correct,bad).rows[0].to,/#VALUE!/);
});
test('a blank row between anchored records has a single location',()=>{
  const b=sheet([table[0],[],...table.slice(1)]);
  assert.deepEqual(compare(base,b).rows.map(r=>r.label),['新增行']);
  assert.deepEqual(compare(b,base).rows.map(r=>r.label),['删除行']);
});
test('explicit targets in a new last row are still checked against the requested coordinates',()=>{
  const a=sheet([['名称','数量']]), b=sheet([['名称','数量'],['演示',10]]);
  const result=verify(a,b,'预算!A2改为「演示」\n预算!B2改为10');
  assert.equal(result.verdict,'PASS');
});
test('pre-existing formula errors stay visible without inventing a change',()=>{
  const a=sheet([['=1/0']]);
  const result=compare(a,a);
  assert.deepEqual(result.rows,[]);
  assert.deepEqual(result.formulas.existingAt,['预算!A1']);
});
