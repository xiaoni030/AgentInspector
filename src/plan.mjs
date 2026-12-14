// Only use the original document to locate targets. The candidate must not influence the plan.
const compact = s => s.trim().replace(/\s+/g,'');
const unquote = s => s.trim().replace(/^(?:「(.*)」|“(.*)”|"(.*)")$/,(_,a,b,c)=>a??b??c);
const identity = /^(?:(?:项目|产品|商品|物品|物资|材料|设备|部门|货物|物料|用品|品种|类别)(?:名称)?|品名|名称|姓名|人员姓名|员工姓名|采购项目)$/;
const fieldName = s => compact(s).replace(/[（(][^()（）]*[）)]$/,'');
const num = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
export class RuleConflict extends Error {}
const keep = /^(?:其他|其它|其余)(?:内容|单元格|数据|部分|地方|项)?(?:都|全部)?(?:保持不变|不变|不要变|不要动|不要改|不用改了?|不动|不修改|不改)$/;
const unsupported = () => {throw Error('试试写“原来的内容改成新的内容”，也可以留空，只看两个文件的差别。')};

function target(value) {
  const v = value.trim();
  if (/^(?:「[^「」]*」|“[^“”]*”|"[^"]*")$/.test(v)) return {kind:'text',value:unquote(v)};
  if (num.test(v)) return {kind:'number',value:v};
  if (/^=[^\n，。；]+$/.test(v)) return {kind:'formula',value:v};
  unsupported();
}

function coordinate(book,sheet,cell) {
  if (!book.sheets.some(s=>s.name===sheet)) throw Error('原文件中没有工作表「'+sheet+'」');
  const m = /^([A-Z]{1,3})([1-9]\d*)$/.exec(cell.toUpperCase());
  if (!m || +m[2]>1048576 || [...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)>16384)
    throw Error('单元格超出有效范围');
  return sheet+'!'+cell.toUpperCase();
}

function indexBook(book) {
  const index = new Map();
  for (const [address,{kind,value}] of book.cells) {
    if (kind!=='text') continue;
    const pos = address.lastIndexOf('!');
    const sheet = address.slice(0,pos), [,col,r] = /^([A-Z]+)(\d+)$/.exec(address.slice(pos+1));
    if (!index.has(sheet)) index.set(sheet,new Map());
    const rows = index.get(sheet);
    if (!rows.has(+r)) rows.set(+r,[]);
    rows.get(+r).push({col,value:compact(value)});
  }
  // A repeated header starts a new table. Avoid treating category values as column names.
  const entries = [];
  for (const [sheet,rows] of index) {
    const headers = new Map();
    for (const [row,cells] of [...rows].sort((a,b)=>a[0]-b[0])) {
      for (const {col,value} of cells) {
        if (identity.test(fieldName(value)) && cells.length>1 &&
            (!headers.has(col) || headers.get(col).some(h=>h.col===col && h.value===value))) {
          headers.set(col,cells);
        } else if (headers.has(col) && value) {
          entries.push({sheet,item:value,row,headers:headers.get(col)});
        }
      }
    }
  }
  return entries;
}

// Let the user disambiguate a location without having to enter a cell address.
function selectHits(matches,subject,choices,all=false) {
  if (matches.length<2 || all) return matches;
  const selected = choices.get(subject);
  if (selected==='*' && matches.every(m=>m.expected)) return matches;
  const match = matches.find(m=>m.key===selected);
  if (match) return [match];
  const e = new RuleConflict('原稿有多处“'+subject+'”，请点选要检查的位置。');
  e.options = matches.map(m=>({key:m.key,context:m.context}));
  e.subject = subject;
  e.allowAll = matches.every(m=>m.expected);
  throw e;
}

function literalRules(book,subject,value,choices,all) {
  const old=unquote(subject), next=unquote(value);
  if (!old || old===next) throw Error('请写出不同的原内容和新内容。');
  const hits=[];
  for (const [key,cell] of book.cells) {
    const {kind,value:source}=cell;
    if (kind!=='text' && kind!=='number') continue;
    if (!source.includes(old)) continue;
    // A numeric fragment should not select 3230 when the user asked about 323.
    if ((kind==='number' || num.test(old)) && source.trim()!==old) continue;
    let count=0;
    const result=source.replaceAll(old,(part,index)=>{
      if ((/\d$/.test(old) && /\d/.test(source[index+old.length]||'')) ||
          (/^\d/.test(old) && /\d/.test(source[index-1]||''))) return part;
      count++;
      return next;
    });
    if (!count) continue;
    hits.push({key,context:source.slice(0,90),expected:{kind:kind==='number' && num.test(value)?'number':'text',value:result},
      label:count===1?'文字替换':'替换 '+count+' 处'});
  }
  if (!hits.length) {
    const e = Error('原稿里没找到“'+old+'”。请核对原文，或检查两个文件是否放反了。');
    e.missingText=old;
    throw e;
  }
  return selectHits(hits,old,choices,all).map(({context,...rule})=>rule);
}

function locate(book,entries,subject,choices) {
  let phrase = compact(subject);
  const prefixes = [];
  for (const {name} of book.sheets) {
    for (const alias of new Set([compact(name),compact(name).replace(/表$/,''),compact(name)+'表'])) {
      if (!alias) continue;
      for (const glue of ['中的','里的','中','里','内','的']) {
        if (phrase.startsWith(alias+glue)) prefixes.push({name,len:alias.length+glue.length});
      }
    }
  }
  const max = Math.max(0,...prefixes.map(p=>p.len));
  const allowed = new Set(prefixes.filter(p=>p.len===max).map(p=>p.name));
  if (allowed.size>1) throw new RuleConflict('工作表名称有歧义，请使用工作表名和坐标');
  phrase = phrase.slice(max);
  const found = [];
  for (const entry of entries) {
    if (allowed.size && !allowed.has(entry.sheet)) continue;
    const {sheet,item,row,headers} = entry;
    if (!phrase.startsWith(item) && !['「','“','"'].includes(phrase[0])) continue;
    for (const header of headers) {
      const field = fieldName(header.value);
      if (!field) continue;
      for (const suffix of new Set([field,header.value])) {
        if (!phrase.endsWith(suffix)) continue;
        const prefix = phrase.slice(0,-suffix.length);
        if (![prefix,prefix.replace(/的$/,'')].some(p=>unquote(p)===item)) continue;
        const key = sheet+'!'+header.col+row;
        found.push({key,field,entry});
        break;
      }
    }
  }
  return selectHits(found,subject,choices)[0];
}

function statements(task) {
  const lines = [];
  for (const raw of task.split(/\r?\n/)) {
    const line = raw.trim().replace(/[。.]$/,'').replace(/^请(?:帮我|帮忙)?\s*/,'');
    if (!line) continue;
    // Keep literal punctuation inside existing coordinate-based formulas.
    if (/!\s*[a-z]{1,3}\d+\s*(?:改为|设为|改成)\s*=/i.test(line)) {
      lines.push(line.replace(/[，,]\s*其他(?:内容)?(?:保持)?不变$/,''));
      continue;
    }
    let close='', start=0;
    for (let i=0;i<line.length;i++) {
      const c=line[i];
      if (close) {if(c===close) close='';continue;}
      if ('「“"'.includes(c)) {close=({'「':'」','“':'”','"':'"'})[c]; continue;}
      if ('，；。'.includes(c) || (',;'.includes(c) && !line.slice(start,i).includes('='))) {
        lines.push(line.slice(start,i).trim());
        start=i+1;
      }
    }
    if (close) unsupported();
    lines.push(line.slice(start).trim());
  }
  if (!lines.length || lines.length>100 || lines.some(s=>!s)) throw Error('请填写 1 至 100 条完整要求');
  return lines.filter(line=>!keep.test(compact(line)));
}

function excelRules(task,book,choices) {
  const rules=[], locks=new Set(), contexts=[];
  let entries;
  for (const line of statements(task)) {
    const lock = compact(line).match(/^(.+?)(?:保持不变|不要变|不要改|不用改了?|不修改|不变|不动|不改)$/);
    if (lock && !/改为|设为|改成|调整为|修改为|更新为/.test(line)) {
      locks.add(lock[1]);continue;
    }
    const m = line.match(/^(?:只|仅)?(?:把|将)?\s*(.+?)\s*(全部|都|统一)?\s*(?:修改为|修改成|调整为|更新为|替换为|替换成|改为|改成|换成|变成|设为|设置为|调到|调整到|->|=>|→)\s*(.+)$/);
    if (!m) unsupported();
    const [,subject,all,value] = m;
    const direct = subject.match(/^(.+)!\s*([a-z]{1,3}[1-9]\d*)$/i);
    if (direct) {
      rules.push({key:coordinate(book,direct[1].trim(),direct[2]),expected:target(value)});
      continue;
    }
    entries ??= indexBook(book);
    const located = locate(book,entries,subject,choices);
    if (!located) {
      rules.push(...literalRules(book,subject,value,choices,!!all));
      continue;
    }
    const {entry,field,key} = located;
    if (book.cells.get(key)?.kind==='formula') throw Error(key+' 是公式，请明确指定坐标后再改写');
    contexts.push(entry);
    rules.push({key,expected:target(value),label:entry.item+' · '+field});
  }
  if (!rules.length) unsupported();
  if (locks.size*contexts.length>100) throw Error('保护字段过多，请拆分任务');
  for (const lock of locks) {
    if (!contexts.length || contexts.length!==rules.filter(r=>!r.protect).length)
      throw Error('保留字段需配合品名定位。使用坐标时其他位置默认不变。');
    for (const entry of new Set(contexts)) {
      const matches = entry.headers.filter(h=>fieldName(h.value)===lock || h.value===lock);
      if (matches.length!==1) throw Error('无法唯一定位要保护的字段「'+lock+'」');
      const key=entry.sheet+'!'+matches[0].col+entry.row;
      rules.push({key,protect:true,label:entry.item+' · '+lock});
    }
  }
  return rules;
}

function wordRules(task) {
  return statements(task).map(line=>{
    const s = line.replace(/[“”]/g,c=>c==='“'?'「':'」').replace(/"([^"]*)"/g,'「$1」');
    const m = s.match(/^(?:只|仅)?(?:把|将)?\s*(?:第\s*([1-9]\d*)\s*段(?:中的|中|的)?\s*)?(?:把|将)?\s*「([^「」]+)」\s*(?:全部)?(?:替换为|替换成|改为|改成|修改为|更新为)\s*「([^「」]*)」$/);
    if (!m) {
      const simple = s.match(/^(?:只|仅)?(?:把|将)?\s*(?:第\s*([1-9]\d*)\s*段(?:中的|中|的)?\s*)?(.+?)\s*(?:全部|都|统一)?\s*(?:修改为|修改成|更新为|替换为|替换成|改为|改成|换成|变成|->|=>|→)\s*(.+)$/);
      if (!simple) unsupported();
      return {old:unquote(simple[2]),next:unquote(simple[3]),...(simple[1]?{paragraph:+simple[1]}:{})};
    }
    return {old:m[2],next:m[3],...(m[1]?{paragraph:Number(m[1])}:{})};
  });
}

function proposed(proposal,book) {
  if (!Array.isArray(proposal) || !proposal.length || proposal.length>30) unsupported();
  return proposal.map(r=>{
    if (book.type==='xlsx' && r.op==='set') {
      const key=coordinate(book,r.sheet,r.cell);
      const expected = {kind:r.kind,value:r.value};
      if (typeof r.value!=='string' || !['text','number','formula'].includes(r.kind) ||
          (r.kind==='number' && !num.test(r.value)) || (r.kind==='formula' && !/^=.+$/.test(r.value))) unsupported();
      return {key,expected};
    }
    if (book.type==='docx' && r.op==='replace' && typeof r.find==='string' && typeof r.replace==='string')
      return {old:r.find,next:r.replace,...(r.paragraph!==undefined?{paragraph:r.paragraph}:{})};
    unsupported();
  });
}

export function plan(task,book,proposal,choices=new Map()) {
  if (!task.trim() || task.length>4096) throw Error('请填写不超过 4096 字符的验收要求');
  const rules = proposal ? proposed(proposal,book) : book.type==='xlsx'?excelRules(task,book,choices):wordRules(task);
  if (!rules.length) unsupported();
  if (book.type==='xlsx') {
    if (new Set(rules.map(r=>r.key)).size!==rules.length) throw new RuleConflict('同一单元格不能重复指定或同时要求修改和保护');
  } else {
    const seen = new Set();
    for (const r of rules) {
      if (!r.old || r.old===r.next) throw Error('原文和新文必须不同且原文非空');
      let hit=false;
      book.paragraphs.forEach((s,i)=>{
        if (r.paragraph!==undefined && r.paragraph!==i+1 || !s.includes(r.old)) return;
        if (seen.has(i)) throw new RuleConflict('同一段落有多条替换要求，请合并后再试');
        seen.add(i);hit=true;
      });
      if (!hit) throw Error('原稿指定范围未找到「'+r.old+'」');
    }
  }
  return rules;
}
