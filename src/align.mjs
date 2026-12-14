export function column(n) {
  let s='';
  while (n>0) { n--; s=String.fromCharCode(65+n%26)+s; n=Math.floor(n/26); }
  return s;
}
export const colIndex = s=>Array.from(s).reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
function split(key) {
  const i=key.lastIndexOf('!'), [,col,row]=/^([A-Z]+)(\d+)$/.exec(key.slice(i+1));
  return [key.slice(0,i),+row,colIndex(col)];
}
function index(book) {
  const sheets=new Map();
  for (const [key,cell] of book.cells){
    const [name,r,c]=split(key);
    if (!sheets.has(name)) sheets.set(name,[new Map(),new Map()]);
    const axes=sheets.get(name);
    for(const d of [0,1]){
      const pos=d?c:r,axis=axes[d];
      if (!axis.has(pos)) axis.set(pos,[]);
      axis.get(pos).push({key,cell,order:d?r:c});
    }
  }
  return sheets;
}
function fingerprints(axis) {
  const tokens=new Map();
  for (const [i,line] of axis) {
    line.sort((a,b)=>a.order-b.order);
    const values=line.filter(x=>x.cell.kind!=='formula').map(x=>[x.cell.kind,x.cell.value]);
    if (!values.length) continue;
    const first=values[0];
    const keys=['all'+JSON.stringify(values)];
    if (first[0]==='text' && first[1].trim()) keys.push('text'+first[1]);
    for (const key of keys) tokens.set(key,tokens.has(key)?null:i);
  }
  return tokens;
}
// Infer only bounded gaps between unique, ordered lines. Ambiguous and reordered
// data stays coordinate-based. Structural changes always remain reportable.
function align(a,b,emit,goals) {
  const identity=n=>n;
  if(!a.size||!b.size) return identity;
  const max=axis=>{let m=0; for(const i of axis.keys()) if(i>m)m=i; return m};
  const x=max(a), y=max(b);
  const l=fingerprints(a),r=fingerprints(b),pairs=new Map();
  for(const [k,i] of l){
    const j=r.get(k);
    if (!i||!j) continue;
    if (pairs.has(i) && pairs.get(i)!==j) return identity;
    pairs.set(i,j);
  }
  const anchors=[...pairs].sort((p,q)=>p[0]-q[0]);
  if (!anchors.length) return identity;
  let u=0,v=0;
  const gaps=[];
  for(const [i,j] of [...anchors,[x+1,y+1]]) {
    if (j<=v) return identity;
    const delta=(j-v)-(i-u);
    if(delta) {
      const tail=i===x+1;
      const common=Math.min(i-u,j-v)-1;
      // When unmatched lines remain on both sides their locations are unknown.
      if(common) return identity;
      const start=delta>0?v+1:u+1;
      const source=delta>0?b:a;
      if (Math.abs(delta)>source.size+64) return identity;
      for(let p=start;p<start+Math.abs(delta);p++){
        const line=source.get(p);
        if (tail && (!line || line.length<2 || (delta>0 && line.some(t=>goals.has(t.key))))) return identity;
        if (!line && (Math.abs(delta)>64 || anchors.length<2)) return identity;
      }
      gaps.push({i,j,delta,start,source});
    }
    u=i;v=j;
  }
  if (!gaps.length) return identity;
  for(const {delta,start,source} of gaps)
    for(let p=start;p<start+Math.abs(delta);p++) emit(delta>0,p,source.get(p)??[]);
  return n=>{
    let low=0,high=gaps.length;
    while(low<high){
      const mid=(low+high)>>1;
      if (gaps[mid].i<=n) low=mid+1; else high=mid;
    }
    const next=gaps[low];
    if(next?.delta<0 && n>=next.start) return null;
    return low?n+gaps[low-1].j-gaps[low-1].i:n;
  };
}
export function alignment(before,after,goals) {
  if(before===after) return {changes:[],target:key=>key,added:new Set(),removed:new Set()};
  const left=index(before),right=index(after);
  const added=new Set(), removed=new Set(), mappings=new Map(), changes=[];
  for(const [sheet,axes] of left) {
    if (!right.has(sheet)) continue;
    const maps=axes.map((axis,d)=>align(axis,right.get(sheet)[d],(insert,n,line)=>{
      const location=d?column(n)+' 列':'第 '+n+' 行';
      const label=(insert?'新增':'删除')+(d?'列':'行');
      const cells=line.filter(t=>!(insert?added:removed).has(t.key));
      if (!cells.length && line.length) return;
      const preview=cells.slice(0,4).map(t=>t.cell.value.slice(0,40)).join(' · ');
      const sample=!line.length?'（空白）':preview+(cells.length>4?' …':'')+'（'+cells.length+' 格）';
      changes.push({at:sheet+'!'+location,label,insert,sample});
      for (const {key} of cells) (insert?added:removed).add(key);
    },goals));
    mappings.set(sheet,maps);
  }
  function target(key) {
    const [sheet,r,c]=split(key), axes=mappings.get(sheet);
    if(!axes) return key;
    const row=axes[0](r), col=axes[1](c);
    return row&&col ? sheet+'!'+column(col)+row : null;
  }
  return {changes,added,removed,target};
}
