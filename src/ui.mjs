import {readOffice} from './read.mjs';
import {verify,plan,checklist,compare} from './verify.mjs';

const $ = id => document.getElementById(id);
const labels = {ok:'符合要求',miss:'未达目标',extra:'额外改动'};
const elem = (tag,text,cls='') => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
};
let category='';
const categories={structure:'行列与工作表',format:'格式',formula:'公式',value:'内容'};
let report, timer, pair = [null,null];
const choices=new Map();
const both=()=>pair.every(p=>p?.data);
const task=()=>$('task').value.trim();
const identical=()=>both() && !!pair[0].hash && pair[0].hash===pair[1].hash;
function buttons(){
  $('check').textContent=task()?'开始验收　→':'查看差异　→';
  $('swap').disabled=!both();
  $('preview').disabled=!task();
}
function guide(message,error) {
  const box=$('guide');
  box.hidden=false;
  box.replaceChildren(elem('b',message));
  if (error?.options) {
    const list=elem('div','','options');
    const options=error.allowAll ? [{key:'*',context:'全部位置'},...error.options] : error.options;
    for (const option of options.slice(0,100)) {
      const b=elem('button',option.key==='*'?'检查所有匹配位置':option.key+'　'+(option.context || '选择此位置'));
      b.onclick=()=>{choices.set(error.subject,option.key);refresh()};
      list.append(b);
    }
    if (options.length>100) list.append(elem('p','仅显示前 100 项，请缩小查找范围。'));
    box.append(list);
  }
}
function refresh(){
  if (both()) check();
  else if (pair[0]?.data && task()) preview();
  else resetReport();
}
function resetReport() {
  clearTimeout(timer);
  buttons();
  report = null;
  category='';
  $('filters').replaceChildren();
  $('audit').hidden=true;
  $('guide').hidden=true;
  $('guide').replaceChildren();
  $('empty').querySelector('h2').textContent=pair[0]?.data?'再选一份修改后的文件':pair[1]?.data?'还需要修改前的文件':'选好两份文件就会自动对比';
  $('empty').querySelector('p').textContent=pair[0]?.data?'如果原地修改，请先保存，再到右侧文件框选择同一份文件。':'可分别选择，也可把两份文件一起拖进文件框。';
  $('plan').replaceChildren();
  $('plan').hidden = true;
  $('title').textContent = '验收报告';
  $('report').hidden = true;
  $('empty').hidden = false;
  $('badge').className = '';
  $('badge').textContent = '等待验收';
  $('error').textContent = '';
  $('copy').textContent = '复制返工清单';
  $('problems').checked = false;
  document.querySelector('tbody').replaceChildren();
  for (const id of ['meta','instruction','cards','limit','scope','summary']) $(id).replaceChildren();
}
function renderFiles() {
  ['an','bn'].forEach((key,i)=>{
    $(key).textContent = pair[i]?.name || '点击或拖入文件';
    $(key).parentNode.classList.toggle('ready',!!pair[i]?.data);
  });
  buttons();
  const note=$('fileNote');
  note.hidden=true;
  note.replaceChildren();
  if (identical()) {
    note.hidden=false;
    note.className='warn';
    note.textContent='两份文件内容完全相同。如果已在表格或文档里修改，请先保存，再重新选择修改后的文件。';
    const pick=elem('button','重新选择修改稿');
    pick.onclick=()=>$('new').click();
    note.append(pick);
  } else if (both() && pair[0].name===pair[1].name) {
    note.hidden=false;
    note.className='info';
    note.textContent='文件同名，但内容不同，可以正常对比。';
  }
}
function clear() {
  choices.clear();
  pair = [null,null];
  $('task').value = '';
  resetReport();
  renderFiles();
}
async function load(file,i) {
  if (!file) return;
  if (pair.some(p=>p?.sample)) clear();
  if (i===0) choices.clear();
  const ref = {name:'正在读取…'};
  pair[i] = ref;
  resetReport();
  renderFiles();
  try {
    if (!/\.(xlsx|docx)$/i.test(file.name) || file.size > 16*1024*1024) throw Error('请选择 16 MB 以内的 .xlsx 或 .docx');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    if (pair[i] !== ref) return;
    const data = readOffice(bytes);
    if (!file.name.toLowerCase().endsWith('.'+data.type)) throw Error('文件后缀与内容不一致');
    pair[i] = {name:file.name,data,hash:Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')};
  } catch(e) {
    if (pair[i] !== ref) return;
    pair[i] = null;
    $('error').textContent = '未完成读取 · '+(e.name==='NotReadableError'?'请在 Office 或 WPS 里保存并关闭文件，再重新选择。':e.message);
  }
  renderFiles();
  if (both()) refresh();
  else if (i===0 && pair[0]?.data && task() && !pair[1]) preview();
}
function choose(files,i){
  if (!files.length) return;
  if (files.length>2) { $('error').textContent='一次请只选两份文件。';return; }
  if (files.length===2) { load(files[0],0);load(files[1],1); }
  else load(files[0],i);
}
$('swap').onclick=()=>{
  pair.reverse();
  choices.clear();
  renderFiles();
  refresh();
};
['old','new'].forEach((id,i)=>{
  const el = $(id);
  el.onchange = () => {choose([...el.files],i);el.value=''};
  el.parentNode.ondragover = e=>e.preventDefault();
  el.parentNode.ondrop = e=>{e.preventDefault();choose([...e.dataTransfer.files],i)};
});
function diagnostics() {
  const bar=$('filters'), audit=$('audit');
  bar.replaceChildren();
  if (!report.formulas) return;
  const problems=$('problems').checked;
  const list=report.rows.filter(r=>!problems||r.status!=='ok');
  const pairs=Object.entries(categories).map(([k,v])=>[k,v,list.filter(r=>r.category===k).length]).filter(a=>a[2]);
  if(!pairs.some(([k])=>k===category)) category='';
  if (pairs.length>1) for(const [key,name,n] of [['','全部',list.length],...pairs]){
    const btn=elem('button',name+' '+n);
    btn.setAttribute('aria-pressed',String(category===key));
    btn.onclick=()=>{category=key;rows()};
    bar.append(btn);
  }
  const f=report.formulas;
  audit.hidden=!(f.total||f.adjusted);
  audit.textContent=[f.total?'公式复算 '+f.computed+'/'+f.total+'，已核对保存值 '+f.compared+' 个':'',
    f.total>f.computed?'其余公式请人工复核':'',f.adjusted?f.adjusted+' 个公式的引用随行列移动':'',
    f.existing?'原稿已有 '+f.existing+' 处异常':''].filter(Boolean).join(' · ');
}
function rows(printAll=false) {
  if(!printAll) diagnostics();
  const body = document.querySelector('tbody');
  body.replaceChildren();
  const list = report.rows.filter(r=>printAll || ((!category||r.category===category) && (!$('problems').checked || r.status!=='ok')));
  for (const r of list.slice(0,printAll ? 2000 : 250)) {
    const tr = elem('tr',''), first = elem('td',r.at);
    if (r.label) first.append(elem('small',r.label));
    if (r.status==='change') {
      tr.append(first,elem('td',r.from),elem('td',r.to));
      body.append(tr);
      continue;
    }
    first.append(elem('em',labels[r.status],r.status));
    const actual=elem('td',r.to), expected=elem('td',r.expected);
    if (r.status!=='ok') {
      actual.className='problem';
      expected.append(elem('small',r.action));
    }
    tr.append(first,elem('td',r.from),actual,expected);
    body.append(tr);
  }
  $('limit').textContent = !list.length ? report.verdict==='DIFF_ONLY'?'':'没有发现问题' : list.length > body.children.length ?
    '仅展示前 '+body.children.length+' 条，共 '+list.length+' 条。完整结果请导出 JSON。':'';
}
function preview() {
  resetReport();
  try {
    const original=pair[0]?.data;
    if (!original) throw Error('请先选择原始文件');
    const items=checklist(original,plan(task(),original,undefined,choices)), pane=$('plan');
    $('title').textContent='验收清单';
    $('badge').textContent='预览 · 未验收';
    $('empty').hidden=true;
    pane.hidden=false;
    pane.append(elem('h3',pair[0].name+'　/　'+items.length+' 条规则'));
    for (const r of items.slice(0,100)) {
      const line=elem('div','','rule');
      line.append(elem('b',r.action+'　'+r.at),elem('span',r.label),
        elem('p',r.action==='保留'?r.from+'　保持不变':r.from+'　→　'+r.expected));
      pane.append(line);
    }
    if(items.length>100) pane.append(elem('p','仅预览前 100 项，验收会核对全部位置。'));
    pane.append(elem('p',both()?'确认后点「开始验收」。':'接下来选择修改稿，自动检查结果。','help'));
  } catch(e) {
    $('empty').hidden=true;
    $('title').textContent='请确认要求';
    guide(e.message,e);
  }
}
$('preview').onclick=preview;
function check() {
  resetReport();
  if (!both()) {
    if (pair[0]?.data && task()) { preview(); return; }
    $('error').textContent=pair[0]?.data?'请再选择修改后的文件。':'请先选择修改前的文件。';
    return;
  }
  const [original,changed]=pair.map(p=>p.data);
  if (original.type!==changed.type) {
    $('error').textContent='文件类型不同，请选择两份 Excel，或两份 Word。';
    return;
  }
  let warning;
  if (task()) {
    try { report=verify(original,changed,task(),plan(task(),original,undefined,choices)); }
    catch(e) {
      warning=e.message;
      $('empty').hidden=true;
      if (e.options) {
        $('title').textContent='选择要核对的位置';
        $('badge').textContent='等待选择';
        guide(warning,e);
        return;
      }
      if (e.missingText && !identical()) {
        try {
          plan(task(),changed);
          warning='在修改稿里找到了原文，两份文件可能放反了。试试「交换顺序」。';
        } catch { /* Show the original explanation. */ }
      }
      guide(warning+' 下面只列出实际差别，尚未按要求验收。');
    }
  }
  const diff=!report;
  if (diff) {
    report=compare(original,changed);
    if (warning) { report.unverifiedTask=task(); report.reason=warning; }
  }
  report.files = pair.map(p=>p.name);
  report.sha256 = pair.map(p=>p.hash ?? null);
  report.example = !!pair[0].sample;
  $('report').hidden=false;
  $('report').classList.toggle('diff',diff);
  $('empty').hidden=true;
  $('problems').parentNode.hidden=diff;
  $('cards').hidden=diff;
  $('copy').hidden=diff;
  $('meta').textContent=(report.example?'内置示例　':'')+report.files.join('　→　');
  $('instruction').textContent=report.task;
  $('scope').textContent=report.scope;
  if (diff) {
    $('title').textContent='文件对比';
    $('badge').textContent=warning?'要求未确认':'仅对比';
    $('tableTitle').textContent='改动明细';
    $('summary').textContent=identical()?'两份文件一模一样':
      report.rows.length?'发现 '+report.rows.length+' 处改动':'检查范围内没有发现差别';
    if (!warning) $('instruction').textContent=identical()?'请确认修改后已保存，并重新选择文件。':
      report.rows.length?'想知道有没有改对？在左侧写下要求，自动验收。':'图片或其他未检查内容仍可能有变化。';
  } else {
    const pass=report.verdict==='PASS';
    const {miss,extra}=report.counts;
    $('tableTitle').textContent='核对明细';
    $('badge').className=pass?'ok':'extra';
    $('badge').textContent=pass?'已检查项通过':'未通过';
    $('summary').textContent=pass?'要求已满足，未发现其他受检内容被改动':
      [miss?miss+' 处没改对':'',extra?extra+' 处额外改动':''].filter(Boolean).join('，');
    if (miss===1 && !extra) {
      const missed=report.rows.find(r=>r.status==='miss');
      if (missed.from===missed.to && missed.expected.length<=45)
        $('summary').textContent=missed.at+' 还没改成 '+missed.expected;
    }
    $('cards').replaceChildren(...Object.entries(labels).map(([k,v])=>{
      const div = elem('div',v,k);
      div.append(elem('strong',report.counts[k]));
      return div;
    }));
    $('copy').disabled=pass;
  }
  rows();
}
function demo(word) {
  clear();
  $('task').value = word ? '将「初稿」替换为「定稿」' : '把预算表中安全帽的数量改为100，单价不要变，其他内容保持不变。';
  pair = [false,true].map(changed=>{
    const data = word ? {type:'docx',paragraphs:['项目简报 · '+(changed?'定稿':'初稿'),changed?'发布于周五':'发布于周三','附件为初稿。']} :
      {type:'xlsx',sheets:[{name:'预算',state:'visible',merges:[]}],
        cells:new Map([['预算!A1',{kind:'text',value:'品名'}],['预算!B1',{kind:'text',value:'数量'}],
          ['预算!C1',{kind:'text',value:'单价'}],['预算!D1',{kind:'text',value:'金额'}],
          ['预算!A2',{kind:'text',value:'安全帽'}],['预算!B2',{kind:'number',value:changed?'100':'80'}],
          ['预算!C2',{kind:'number',value:changed?'40':'35'}],
          ['预算!D2',changed?{kind:'number',value:'4000'}:{kind:'formula',value:'=B2*C2'}]])};
    if (changed && !word) {
      data.cells.get('预算!C2').style={'数字格式':{id:'0.00%',text:'0.00%'}};
      data.cells.set('预算!A3',{kind:'text',value:'手套'});
      data.cells.set('预算!B3',{kind:'number',value:'10'});
      data.cells.set('预算!C3',{kind:'number',value:'5'});
      data.cells.set('预算!D3',{kind:'formula',value:'=B3*C3',cached:50});
    }
    return {data,name:(changed?'交付版.':'原始版.')+data.type,sample:true};
  });
  renderFiles();
  check();
}
$('check').onclick = check;
$('sample').onclick = $('try').onclick = ()=>demo(false);
$('word').onclick = ()=>demo(true);
$('task').oninput = event => {
  choices.clear();
  resetReport();
  if (!event.isComposing) timer=setTimeout(refresh,400);
};
$('task').addEventListener('compositionstart',()=>clearTimeout(timer));
$('task').addEventListener('compositionend',()=>{clearTimeout(timer);timer=setTimeout(refresh,400)});
buttons();
$('clear').onclick = clear;
$('problems').onchange = ()=>rows();
$('print').onclick = ()=>window.print();
window.onbeforeprint = ()=>{if(report) rows(true)};
window.onafterprint = ()=>{if(report) rows()};
$('json').onclick = ()=>{
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  a.download = 'AgentInspector.report.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
$('copy').onclick = async ()=>{
  const text = [report.task,...report.rows.filter(r=>r.status!=='ok').map(r=>
    r.at+' · '+(r.label||labels[r.status])+'，实际 '+r.to+'，预期 '+r.expected+'。'+r.action)].join('\n');
  try {await navigator.clipboard.writeText(text); $('copy').textContent='已复制';}
  catch {window.prompt('请手动复制',text)}
};
