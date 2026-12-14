import {column,colIndex} from './align.mjs';

// Deliberately limited grammar. Never evaluate workbook code, names or external references.
const unsupported=Symbol('skip');
const token=/\s*(SUM\b|\$?[A-Z]{1,3}\$?[1-9]\d*|(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?|[-+*/():%,])/iy;
const ref=/^([A-Z]{1,3})([1-9]\d*)$/;
function evaluate(text,read,charge) {
  if(text.length>2048) throw unsupported;
  const parts=[];
  for(let i=0;i<text.length;){
    token.lastIndex=i;
    const m=token.exec(text);
    if(!m||parts.length>=256) throw unsupported;
    parts.push(m[1].toUpperCase().replaceAll('$',''));
    i=token.lastIndex;
  }
  let i=0;
  function take(s) { if(parts[i]===s){i++;return true} return false; }
  function need(s) {if(!take(s)) throw unsupported;}
  function atom(){
    if(take('-')) return -atom();
    if(take('+')) return atom();
    let v;
    if(take('(')){ v=sum(); need(')'); }
    else if(take('SUM')){
      need('(');v=0;
      do {
        if (parts[i+1]!==':') { v+=sum();continue; }
        const a=ref.exec(parts[i]),b=ref.exec(parts[i+2]); i+=3;
        if(!a||!b) throw unsupported;
        const l=colIndex(a[1]),r=colIndex(b[1]),t=+a[2],u=+b[2];
        if(l>r||t>u||r>16384||u>1048576||(r-l+1)*(u-t+1)>10000) throw unsupported;
        for(let row=t;row<=u;row++) for(let c=l;c<=r;c++) {
          charge();v+=read(column(c)+row,true);
        }
      } while(take(','));
      need(')');
    } else if(ref.test(parts[i])) v=read(parts[i++],false);
    else if(Number.isFinite(+parts[i])) v=+parts[i++];
    else throw unsupported;
    return take('%')?v/100:v;
  }
  function product(){
    let n=atom();
    for(;;) {
      if(take('*')) n*=atom();
      else if(take('/')) {
        const d=atom();
        if(d===0) throw '除数为零';
        n/=d;
      } else return n;
    }
  }
  function sum(){
    let n=product();
    for(;;) {
      if(take('+')) n+=product();
      else if(take('-')) n-=product();
      else return n;
    }
  }
  const result=sum();
  if(i!==parts.length||!Number.isFinite(result)) throw unsupported;
  return result;
}
function directIssue(cell) {
  if(cell.error) return '错误值 '+cell.error;
  const raw=cell.value.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g,'');
  if(/#REF!/i.test(raw)) return '引用已失效 #REF!';
}
export function inspectFormulas(book) {
  const cache=new Map(),active=new Set(),issues=new Map();
  const stats={total:0,computed:0,compared:0,errors:0};
  let budget=500000;
  function charge(){ if(--budget<0) throw unsupported; }
  function calc(key,range=false){
    const cell=book.cells.get(key);
    if(!cell && range) return 0;
    if(cell?.kind==='number' && Number.isFinite(+cell.value)) return +cell.value;
    if(cell?.kind!=='formula') throw unsupported;
    if(cache.has(key)) {
      const value=cache.get(key);
      if(typeof value!=='number') throw value;
      return value;
    }
    if(active.has(key)) throw '循环引用';
    if(active.size>=32) throw unsupported;
    active.add(key);
    try {
      charge();
      const prefix=key.slice(0,key.lastIndexOf('!')+1);
      const value=evaluate(cell.value.slice(1).trim(),(ref,inSum)=>calc(prefix+ref,inSum),charge);
      cache.set(key,value);
      return value;
    }catch(e){
      const reason=typeof e==='string'?e:unsupported;
      cache.set(key,reason);
      throw reason;
    }finally{active.delete(key)}
  }
  for(const [key,cell] of book.cells){
    if(cell.kind!=='formula') continue;
    stats.total++;
    let reason=directIssue(cell);
    if(!reason) {
      try {
        const value=calc(key);
        stats.computed++;
        if(cell.cached!==undefined){
          stats.compared++;
          if(Math.abs(value-cell.cached)>Math.max(1,Math.abs(value),Math.abs(cell.cached))*1e-12)
            reason='保存值 '+cell.cached+'，复算值 '+Number(value.toPrecision(15));
        }
      } catch(e) {if(typeof e==='string') reason=e;}
    }
    if(reason) issues.set(key,reason);
  }
  stats.errors=issues.size;
  return {stats,issues};
}
