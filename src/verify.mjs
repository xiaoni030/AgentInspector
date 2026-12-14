function parseRule(task, book) {
  const line = task.trim().replace(/[。.]$/, '').replace(/[，,]\s*其他(?:内容)?(?:保持)?不变$/, '').trim();
  if (book.type === 'docx') {
    const m = line.match(/^(?:只)?(?:把|将)\s*「([^「」]+)」\s*(?:全部)?(?:替换为|改为)\s*「([^「」]*)」$/);
    if (!m || m[1] === m[2]) throw Error('请使用不同的原文和新文，例如 将「初稿」替换为「定稿」');
    return { old:m[1], next:m[2] };
  }
  const m = line.match(/^(?:只|仅)?(?:把|将)\s*([^!\n]+)!\s*([a-z]{1,3}[1-9]\d*)\s*(?:改为|设为|改成)\s*(「[^「」]*」|-?(?:0|[1-9]\d*)(?:\.\d+)?|=[^\n，。]+)$/i);
  if (!m) throw Error('请指定工作表、坐标和目标值，例如 只把 预算!B2 改为 12。文本用「」包住。');
  const name = m[1].trim(), ref = m[2].toUpperCase(), val = m[3].trim();
  if (!book.sheets.some(s => s.name === name)) throw Error('原文件中没有工作表「' + name + '」');
  const col = [...ref.match(/[A-Z]+/)[0]].reduce((v,c) => v*26+c.charCodeAt(0)-64,0);
  if (col > 16384 || Number(ref.match(/\d+/)[0]) > 1048576) throw Error('单元格超出有效范围');
  const expected = val.startsWith('「') ? {kind:'text', value:val.slice(1,-1)} :
    {kind:val.startsWith('=') ? 'formula':'number', value:val};
  return {key:name+'!'+ref, expected};
}

export function plan(task, book) {
  const rules = task.trim().split(/\r?\n/).filter(s => s.trim()).map(s => parseRule(s,book));
  if (!rules.length) throw Error('请填写验收要求');
  if (book.type === 'docx' && rules.length !== 1) throw Error('Word 暂支持一条全文替换要求');
  if (book.type === 'xlsx' && new Set(rules.map(r => r.key)).size !== rules.length) throw Error('同一单元格只能指定一次');
  return rules;
}

const display = cell => !cell ? '（空）' : cell.kind === 'text' ? '「'+cell.value+'」' : cell.value;
const same = (x,y) => x?.kind === y?.kind && x?.value === y?.value;
export function verify(before, after, task) {
  if (before.type !== after.type) throw Error('请对比相同格式的文件');
  const rules = plan(task,before), rows = [];
  const add = (status, at, from, to, expected) => rows.push({status, at, from, to, expected});
  if (before.type === 'xlsx') {
    const goals = new Map(rules.map(r => [r.key,r.expected]));
    for (const key of new Set([...goals.keys(),...before.cells.keys(),...after.cells.keys()])) {
      const x = before.cells.get(key), y = after.cells.get(key), goal = goals.get(key);
      if (goal) add(same(goal,y) ? 'ok':'miss',key,display(x),display(y),display(goal));
      else if (!same(x,y)) add('extra',key,display(x),display(y),display(x));
    }
    const summary = book => book.sheets.map(s => s.name+' ('+s.state+') '+s.merges.join(',')).join(' / ');
    if (JSON.stringify(before.sheets) !== JSON.stringify(after.sheets))
      add('extra','工作表顺序、名称、可见性或合并区域',summary(before),summary(after),summary(before));
  } else {
    const {old,next} = rules[0];
    let hits = 0;
    const a = before.paragraphs, b = after.paragraphs;
    if (a.length !== b.length) add('extra','段落数量',String(a.length),String(b.length),String(a.length));
    for (let i=0;i<Math.max(a.length,b.length);i++) {
      const from = a[i], to = b[i], target = from?.includes(old);
      const expected = target ? from.replaceAll(old,()=>next) : from;
      const at = '第 '+(i+1)+' 段';
      if (target) hits++;
      if (target || to !== from)
        add(to === expected ? 'ok' : target ? 'miss':'extra',at,from ?? '（无）',to ?? '（无）',expected ?? '（无）');
    }
    if (!hits) throw Error('原文件正文找不到目标原文，请检查替换要求');
  }
  const counts = {ok:0,miss:0,extra:0};
  for (const row of rows) counts[row.status]++;
  const scope = before.type === 'xlsx' ? '检查值、公式文本、工作表名称与顺序、可见性和合并区域。未检查样式、图表、打印设置或公式计算结果。' :
    '按顺序核对正文及表格内的段落文字。未检查样式、页眉页脚、批注和排版。增删段落可能造成后续错位。';
  return {version:'0.2.0', type:before.type, task, verdict:counts.miss+counts.extra ? 'FAIL':'PASS', scope, counts, rows};
}
