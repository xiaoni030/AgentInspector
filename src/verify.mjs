import {inspectExcel} from './excel.mjs';
import {plan} from './plan.mjs';
export {plan} from './plan.mjs';

const display = cell => !cell ? '（空）' : cell.kind === 'text' ? '「'+cell.value+'」' : cell.value;

export function checklist(book,rules) {
  return rules.map(r=>r.key ? {
    action:r.protect?'保留':'修改', at:r.key, label:r.label || '',
    from:display(book.cells.get(r.key)), expected:display(r.protect ? book.cells.get(r.key) : r.expected)
  } : {action:'替换',at:r.paragraph?'第 '+r.paragraph+' 段':'全文',label:'',from:r.old,expected:r.next});
}

export function verify(before,after,task,rules=plan(task,before)) {
  if (before.type !== after.type) throw Error('请对比相同格式的文件');
  const rows = [];
  const add = (status, at, from, to, expected, label='') => rows.push({status, at, from, to, expected,label,
    action:status==='ok'?'无需修改':status==='extra'?'恢复原稿内容':'按预期值修正'});
  let formulas;
  if (before.type === 'xlsx') {
    formulas=inspectExcel(before,after,rules,display,rows);
  } else {
    const a = before.paragraphs, b = after.paragraphs;
    if (a.length !== b.length) add('extra','段落数量',String(a.length),String(b.length),String(a.length));
    for (let i=0;i<Math.max(a.length,b.length);i++) {
      const from = a[i], to = b[i];
      const target = rules.find(r=>(r.paragraph===undefined || r.paragraph===i+1) && from?.includes(r.old));
      const expected = target ? from.replaceAll(target.old,()=>target.next) : from;
      const at = '第 '+(i+1)+' 段';
      if (target || to !== from)
        add(to === expected ? 'ok' : target ? 'miss':'extra',at,from ?? '（无）',to ?? '（无）',expected ?? '（无）');
    }
  }
  const counts = {ok:0,miss:0,extra:0};
  for (const row of rows) counts[row.status]++;
  const scope = before.type === 'xlsx' ?
    '检查内容、常用单元格格式、公式文本和工作表结构。按唯一内容推断增删行列，位置不明确时按坐标比较。未检查空白格样式、主题、条件格式、图表和打印设置。'+
    (formulas.total?' 修改稿共 '+formulas.total+' 个公式，已复算 '+formulas.computed+' 个，未复算 '+(formulas.total-formulas.computed)+' 个，与保存值比对 '+formulas.compared+' 个。':'')+
    (formulas.adjusted?formulas.adjusted+' 个公式的引用随行列调整，已合并到结构变动。':'')+
    (formulas.existing?' 原稿已有 '+formulas.existing+' 处公式异常，未计入新增问题，请人工复核 '+formulas.existingAt.join('、')+(formulas.existing>5?' 等。':'。'):'') :
    '按顺序核对正文及表格内的段落文字。未检查样式、页眉页脚、批注和排版。增删段落可能造成后续错位。';
  return {version:'0.4.0', ...(formulas?{formulas}:{}),checklist:checklist(before,rules), type:before.type, task, verdict:counts.miss+counts.extra ? 'FAIL':'PASS', scope, counts, rows};
}

// A comparison describes changes only. It cannot certify the user's intent.
export function compare(before,after) {
  const result = verify(before,after,'',[]);
  const rows = result.rows.map(({at,from,to,label,category})=>({at,from,to,label,category,status:'change'}));
  return {type:result.type,version:result.version,...(result.formulas?{formulas:result.formulas}:{}),scope:result.scope,verdict:'DIFF_ONLY',
    task:'',rows,counts:{change:rows.length}};
}
