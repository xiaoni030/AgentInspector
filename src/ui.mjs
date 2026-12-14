import {readOffice} from './read.mjs';
import {verify,plan,checklist} from './verify.mjs';

const $ = id => document.getElementById(id);
const labels = {ok:'符合要求',miss:'未达目标',extra:'额外改动'};
const elem = (tag,text,cls='') => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
};
let report, pair = [null,null];
function resetReport() {
  report = null;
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
  for (const id of ['meta','instruction','cards','limit','scope']) $(id).replaceChildren();
}
function renderFiles() {
  ['an','bn'].forEach((key,i)=>{
    $(key).textContent = pair[i]?.name || '点击或拖入文件';
    $(key).parentNode.classList.toggle('ready',!!pair[i]?.data);
  });
}
function clear() {
  pair = [null,null];
  $('task').value = '';
  resetReport();
  renderFiles();
}
async function load(file,i) {
  if (!file) return;
  if (pair.some(p=>p?.sample)) clear();
  resetReport();
  const ref = {name:'正在读取…'};
  pair[i] = ref;
  renderFiles();
  try {
    if (!/\.(xlsx|docx)$/i.test(file.name) || file.size > 16*1024*1024) throw Error('请选择 16 MB 以内的 .xlsx 或 .docx');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    if (pair[i] !== ref) return;
    const data = readOffice(bytes);
    if (!file.name.toLowerCase().endsWith('.'+data.type)) throw Error('文件后缀与内容不一致');
    pair[i] = {name:file.name,data,hash:Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')};
    $('error').textContent = '';
  } catch(e) {
    if (pair[i] !== ref) return;
    pair[i] = null;
    $('error').textContent = '未完成读取 · '+e.message;
  }
  renderFiles();
}
['old','new'].forEach((id,i)=>{
  const el = $(id);
  el.onchange = () => {load(el.files[0],i);el.value=''};
  el.parentNode.ondragover = e=>e.preventDefault();
  el.parentNode.ondrop = e=>{e.preventDefault();load(e.dataTransfer.files[0],i)};
});
function rows(printAll=false) {
  const body = document.querySelector('tbody');
  body.replaceChildren();
  const list = report.rows.filter(r=>printAll || !$('problems').checked || r.status!=='ok');
  for (const r of list.slice(0,printAll ? 2000 : 250)) {
    const tr = elem('tr',''), first = elem('td',r.at);
    if (r.label) first.append(elem('small',r.label));
    first.append(elem('em',labels[r.status],r.status));
    const actual=elem('td',r.to), expected=elem('td',r.expected);
    if (r.status!=='ok') {
      actual.className='problem';
      expected.append(elem('small',r.action));
    }
    tr.append(first,elem('td',r.from),actual,expected);
    body.append(tr);
  }
  $('limit').textContent = !list.length ? '没有发现问题' : list.length > body.children.length ?
    '仅展示前 '+body.children.length+' 条，共 '+list.length+' 条。完整结果请导出 JSON。':'';
}
function preview() {
  resetReport();
  try {
    const original=pair[0]?.data;
    if (!original) throw Error('请先选择原始文件');
    const items=checklist(original,plan($('task').value,original)), pane=$('plan');
    $('title').textContent='验收清单';
    $('badge').textContent='预览 · 未验收';
    $('empty').hidden=true;
    pane.hidden=false;
    pane.append(elem('h3',pair[0].name+'　/　'+items.length+' 条规则'));
    for (const r of items) {
      const line=elem('div','','rule');
      line.append(elem('b',r.action+'　'+r.at),elem('span',r.label),
        elem('p',r.action==='保留'?r.from+'　保持不变':r.from+'　→　'+r.expected));
      pane.append(line);
    }
    pane.append(elem('p','其余受检内容应保持不变。核对位置和预期后，选择修改版并点击「开始验收」。','help'));
  } catch(e) { $('error').textContent='无法预览 · '+e.message; }
}
$('preview').onclick=preview;
function check() {
  resetReport();
  try {
    if (pair.some(v=>!v?.data)) throw Error('请先选好两个文件，或使用示例');
    report = verify(pair[0].data,pair[1].data,$('task').value);
    report.files = pair.map(p=>p.name);
    report.sha256 = pair.map(p=>p.hash ?? null);
    report.example = !!pair[0].sample;
    $('report').hidden = false;
    $('empty').hidden = true;
    const pass = report.verdict === 'PASS';
    $('badge').className = pass?'ok':'extra';
    $('badge').textContent = pass?'已检查项通过':'未通过';
    $('meta').textContent = (report.example?'内置示例　':'')+report.files.join('　→　');
    $('instruction').textContent = report.task;
    $('scope').textContent = report.scope;
    $('cards').replaceChildren(...Object.entries(labels).map(([k,v])=>{
      const div = elem('div',v,k);
      div.append(elem('strong',report.counts[k]));
      return div;
    }));
    $('copy').disabled = pass;
    rows();
  } catch(e) { $('error').textContent = '无法验收 · '+e.message; }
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
    return {data,name:(changed?'交付版.':'原始版.')+data.type,sample:true};
  });
  renderFiles();
  check();
}
$('check').onclick = check;
$('sample').onclick = $('try').onclick = ()=>demo(false);
$('word').onclick = ()=>demo(true);
$('task').oninput = resetReport;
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
    r.at+' · '+labels[r.status]+'，实际 '+r.to+'，请调整为 '+r.expected)].join('\n');
  try {await navigator.clipboard.writeText(text); $('copy').textContent='已复制';}
  catch {window.prompt('请手动复制',text)}
};
