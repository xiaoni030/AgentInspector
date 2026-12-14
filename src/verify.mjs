import {plan} from './plan.mjs';
export {plan} from './plan.mjs';

const display = cell => !cell ? '（空）' : cell.kind === 'text' ? '「'+cell.value+'」' : cell.value;
const same = (x,y) => x?.kind === y?.kind && x?.value === y?.value;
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
  if (before.type === 'xlsx') {
    const goals = new Map(rules.map(r => [r.key,r]));
    for (const key of new Set([...goals.keys(),...before.cells.keys(),...after.cells.keys()])) {
      const x = before.cells.get(key), y = after.cells.get(key), goal = goals.get(key);
      if (goal) {
        const required = goal.protect ? x : goal.expected;
        add(same(required,y) ? 'ok' : goal.protect ? 'extra':'miss',key,display(x),display(y),display(required),goal.label);
      }
      else if (!same(x,y)) add('extra',key,display(x),display(y),display(x));
    }
    const summary = book => book.sheets.map(s => s.name+' ('+s.state+') '+s.merges.join(',')).join(' / ');
    if (JSON.stringify(before.sheets) !== JSON.stringify(after.sheets))
      add('extra','工作表顺序、名称、可见性或合并区域',summary(before),summary(after),summary(before));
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
  const scope = before.type === 'xlsx' ? '检查值、公式文本、工作表名称与顺序、可见性和合并区域。未检查样式、图表、打印设置或公式计算结果。' :
    '按顺序核对正文及表格内的段落文字。未检查样式、页眉页脚、批注和排版。增删段落可能造成后续错位。';
  return {version:'0.3.1', checklist:checklist(before,rules), type:before.type, task, verdict:counts.miss+counts.extra ? 'FAIL':'PASS', scope, counts, rows};
}

// A comparison describes changes only. It cannot certify the user's intent.
export function compare(before,after) {
  const result = verify(before,after,'',[]);
  const rows = result.rows.map(({at,from,to})=>({at,from,to,status:'change'}));
  return {type:result.type,version:result.version,scope:result.scope,verdict:'DIFF_ONLY',
    task:'',rows,counts:{change:rows.length}};
}
