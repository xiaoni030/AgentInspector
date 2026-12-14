import {alignment} from './align.mjs';
import {inspectFormulas} from './formula.mjs';
import {styleChanges} from './styles.mjs';

function reason(a,b) {
  if(a?.kind==='formula') return !b?'公式被删除':b.kind==='formula'?'公式已修改':'公式被覆盖';
  if(b?.kind==='formula') return '新增公式';
  return '';
}
// Suppress mechanical reference shifts only in simple local formulas. Do not
// assume that names, quoted text or cross-sheet references moved with the data.
function followsLayout(key,from,to,layout) {
  if (!layout.changes.length || from.value.length>2048) return false;
  const stripped=from.value.replace(/\$?[A-Z]{1,3}\$?[1-9]\d*|SUM\b/g,'');
  if (!/^=[\d.+*/(),%:\s-]*$/.test(stripped)) return false;
  const sheet=key.slice(0,key.lastIndexOf('!')+1);
  let valid=true;
  const translated=from.value.replace(/(\$?)([A-Z]{1,3})(\$?)([1-9]\d*)/g,(_,ac,col,ar,row)=>{
    const target=layout.target(sheet+col+row);
    if (!target) { valid=false; return ''; }
    return target.slice(sheet.length).replace(/^([A-Z]+)(\d+)$/,(_,c,r)=>ac+c+ar+r);
  });
  return valid && translated===to.value;
}
export function inspectExcel(before,after,rules,display,rows) {
  const goals=new Map(rules.map(r=>[r.key,r]));
  const layout=alignment(before,after,goals);
  const formulas=inspectFormulas(after);
  const original=before===after?formulas:formulas.issues.size?inspectFormulas(before):null;
  const formulaStats={...formulas.stats,existing:0,adjusted:0,existingAt:[]};
  const seen=new Set(), details=[];
  function extra(category,at,label,from,to,expected=from,action='恢复原稿内容') {
    details.push({status:'extra',category,at,label,from,to,expected,action});
  }
  for(const {at,label,insert,sample} of layout.changes) {
    extra('structure',at,label,insert?'（无）':sample,insert?sample:'（无）',
      insert?'不新增':'保留原有数据','核对行列，按原稿恢复结构');
  }
  function inspect(key,pos,goal) {
    const x=before.cells.get(key), y=after.cells.get(pos);
    if (pos) seen.add(pos);
    const at=pos && pos!==key?key+' → '+pos.slice(pos.lastIndexOf('!')+1):key;
    const from=display(x),to=display(y);
    const changed=x?.kind!==y?.kind||x?.value!==y?.value;
    const label=changed?reason(x,y):'';
    if(goal) {
      const required=goal.protect?x:goal.expected;
      const ok=required?.kind===y?.kind && required?.value===y?.value;
      rows.push({at,status:ok?'ok':goal.protect?'extra':'miss',from,to,expected:display(required),
        label:[goal.label,!ok?label:''].filter(Boolean).join(' · '),category:label?'formula':'value',target:true,
        action:ok?'无需修改':goal.protect?'恢复原稿内容':'按预期值修正'});
    } else if(changed && !layout.removed.has(key)) {
      if (x?.kind==='formula' && y?.kind==='formula' && followsLayout(key,x,y,layout)) formulaStats.adjusted++;
      else extra(label?'formula':'value',at,label,from,to);
    }
    if(x&&y) {
      const formats=styleChanges(x.style,y.style);
      if(formats.length) {
        const fields=formats.map(t=>t[0]).join('、');
        const summary=i=>formats.map(t=>t[0]+' · '+t[i]).join('\n');
        extra('format',at,'格式变化 · '+fields,summary(1),summary(2),summary(1),'恢复原单元格格式');
      }
    }
    const issue=formulas.issues.get(pos);
    if(issue) {
      if(!changed && original.issues.get(key)===issue) {
        formulaStats.existing++;
        if (formulaStats.existingAt.length<5) formulaStats.existingAt.push(pos);
      }
      else extra('formula',at,'公式异常',original.issues.get(key)??from,issue,
        '公式有效且结果一致','检查公式并重新计算后保存');
    }
  }
  // Targets are always bound to the original, even when a row or column moved.
  for(const [key,goal] of goals) inspect(key,layout.target(key),goal);
  for(const key of before.cells.keys()) if(!goals.has(key)) inspect(key,layout.target(key));
  for(const [key,y] of after.cells) {
    if(seen.has(key)) continue;
    if (!layout.added.has(key)) {
      const label=reason(null,y);
      extra(label?'formula':'value',key,label,'（空）',display(y));
    }
    if(formulas.issues.has(key)) extra('formula',key,'公式异常','（无）',formulas.issues.get(key),
      '公式有效且结果一致','检查公式并重新计算后保存');
  }
  const summary=book=>book.sheets.map(s=>s.name+' ('+s.state+') '+s.merges.join(',')).join(' / ');
  if(JSON.stringify(before.sheets)!==JSON.stringify(after.sheets))
    extra('structure','工作表顺序、名称、可见性或合并区域','工作表结构变化',summary(before),summary(after));
  for(const d of details) rows.push(d);
  return formulaStats;
}
