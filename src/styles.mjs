const children = node => Array.from(node?.childNodes ?? []).filter(n=>n.nodeType===1);
const get = (node,name) => children(node).find(n=>n.localName===name);
const attr = (node,name) => node?.getAttribute(name) ?? '';
const builtins = new Map([
  [0,'General'],[1,'0'],[2,'0.00'],[3,'#,##0'],[4,'#,##0.00'],[9,'0%'],[10,'0.00%'],
  [11,'0.00E+00'],[12,'# ?/?'],[13,'# ??/??'],[14,'mm-dd-yy'],[15,'d-mmm-yy'],
  [16,'d-mmm'],[17,'mmm-yy'],[18,'h:mm AM/PM'],[19,'h:mm:ss AM/PM'],[20,'h:mm'],
  [21,'h:mm:ss'],[22,'m/d/yy h:mm'],[49,'@']
]);
function describe(node,depth=0) {
  if (depth>12) throw Error('不支持过深的样式结构');
  const attrs=Array.from(node.attributes).filter(a=>!a.name.startsWith('xmlns'))
    .map(a=>[a.localName,a.value]).sort();
  return [node.localName,attrs,children(node).map(c=>describe(c,depth+1))];
}
const names = {b:'粗体',i:'斜体',u:'下划线',strike:'删除线',sz:'字号',name:'字体',color:'颜色',
  fgColor:'前景',bgColor:'背景',patternFill:'填充',left:'左',right:'右',top:'上',bottom:'下',
  horizontal:'水平',vertical:'垂直',wrapText:'换行',textRotation:'旋转',theme:'主题',indexed:'索引'};
function detail([name,attrs,items]) {
  const val=attrs.map(([k,v])=>(['val','rgb','style','patternType'].includes(k)?'':(names[k]||k)+' ')+v).join(' ');
  const label=names[name] || (val?name:'');
  return [val||!items.length?label:'',val,...items.map(detail)].filter(Boolean).join(' ');
}
function part(node) {
  const tree=describe(node);
  return {id:JSON.stringify(tree),text:detail(tree).slice(0,200)||'默认'};
}
// Resolve workbook-local indexes independently. Different IDs can describe the same format.
export function styles(root) {
  if (!root) return [{}];
  const codes=new Map(children(get(root,'numFmts')).map(n=>[+attr(n,'numFmtId'),attr(n,'formatCode')]));
  const tables=['fonts','fills','borders'].map(name=>children(get(root,name)).map(part));
  const xf=children(get(root,'cellXfs'));
  return xf.length ? xf.map(x=>{
    const fmt=+attr(x,'numFmtId');
    const code=codes.get(fmt)??builtins.get(fmt)??('内置格式 '+fmt);
    const out={'数字格式':{id:code,text:code==='General'?'常规':code}};
    for(const [i,field] of ['font','fill','border'].entries()){
      const idx=+attr(x,field+'Id');
      const item=tables[i][idx];
      if (!item && idx) throw Error('无法解析 Excel 样式索引');
      if (item) out[['字体','填充','边框'][i]]=item;
    }
    const align=get(x,'alignment');
    if (align && align.attributes.length) out['对齐']=part(align);
    return out;
  }) : [{}];
}
export function styleChanges(a={},b={}) {
  if (a===b) return [];
  const out=[];
  for(const k of ['数字格式','字体','填充','边框','对齐']){
    const x=a[k],y=b[k];
    if ((x?.id??(k==='数字格式'?'General':''))===(y?.id??(k==='数字格式'?'General':''))) continue;
    out.push([k,x?.text??(k==='数字格式'?'常规':'默认'),y?.text??(k==='数字格式'?'常规':'默认')]);
  }
  return out;
}
