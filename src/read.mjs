import { unzipSync, strFromU8 } from 'fflate';
import {styles} from './styles.mjs';

const all = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
const attr = (node, key) => node.getAttribute(key) ?? '';
const txt = node => all(node, 't').map(t => t.textContent).join('');
const MB = 1024 * 1024;

export function readOffice(bytes, Parser = globalThis.DOMParser) {
  if (bytes.length > 16 * MB) throw Error('文件超过 16 MB');
  let size = 0, count = 0;
  const files = unzipSync(bytes, { filter(entry) {
    if (++count > 4000) throw Error('文件部件过多');
    if (!/^(word\/document\.xml|xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml|sharedStrings\.xml|styles\.xml))$/.test(entry.name)) return false;
    size += entry.originalSize;
    if (size > 32 * MB) throw Error('解压的 XML 超过 32 MB');
    return true;
  }});
  function xml(path, root) {
    if (!files[path]) throw Error('缺少文件部件 ' + path);
    const s = strFromU8(files[path]);
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('不支持含 DTD 的文档');
    const doc = new Parser().parseFromString(s, 'application/xml');
    if (all(doc, 'parsererror').length || doc.documentElement.localName !== root) throw Error('无法解析 ' + path);
    return doc;
  }
  if (files['word/document.xml']) {
    const doc = xml('word/document.xml', 'document');
    if (['ins','del','moveFrom','moveTo','txbxContent'].some(n => all(doc,n).length))
      throw Error('含修订或文本框，请人工复核或使用已清理的副本');
    const paragraphs = all(doc, 'p').map(p => all(p, '*')
      .map(el => el.localName === 't' ? el.textContent : el.localName === 'tab' ? '\t' :
        ['br','cr'].includes(el.localName) ? '\n' : '').join(''));
    if (!paragraphs.length) throw Error('未找到 Word 正文段落');
    return { type: 'docx', paragraphs };
  }
  const book = xml('xl/workbook.xml', 'workbook');
  const rels = new Map(all(xml('xl/_rels/workbook.xml.rels','Relationships'), 'Relationship')
    .map(r => [attr(r,'Id'),attr(r,'Target')]));
  const shared = files['xl/sharedStrings.xml'] ? all(xml('xl/sharedStrings.xml','sst'),'si').map(txt) : [];
  const formats=styles(files['xl/styles.xml'] ? xml('xl/styles.xml','styleSheet').documentElement : null);
  const sheets = [], cells = new Map();
  for (const sheet of all(book,'sheet')) {
    const name = attr(sheet,'name');
    const id = Array.from(sheet.attributes).find(a => a.localName === 'id')?.value;
    const target = rels.get(id);
    if (!name || !target || sheets.some(s => s.name === name)) throw Error('异常工作表索引');
    const path = new URL(target,'https://local.invalid/xl/workbook.xml').pathname.slice(1);
    const doc = xml(path, 'worksheet');
    sheets.push({name, state: attr(sheet,'state') || 'visible', merges: all(doc,'mergeCell').map(c => attr(c,'ref')).sort()});
    for (const cell of all(doc,'c')) {
      const ref = attr(cell,'r');
      if (!/^[A-Z]{1,3}[1-9]\d*$/.test(ref)) throw Error('不支持缺少坐标的单元格');
      const key = name + '!' + ref;
      const f = all(cell,'f')[0], v = all(cell,'v')[0], t = attr(cell,'t');
      let value = v?.textContent, kind = 'text';
      if (f) {
        if (!f.textContent || !['','normal'].includes(attr(f,'t'))) throw Error(key + ' 含共享或数组等特殊公式，需人工复核');
        value = '=' + f.textContent;
        kind = 'formula';
      } else if (t === 'inlineStr') value = txt(cell);
      else if (!v) continue;
      else if (t === 's') {
        if (!/^\d+$/.test(value) || shared[Number(value)] === undefined) throw Error('异常共享字符串索引');
        value = shared[Number(value)];
      } else if (!t || t === 'n') {
        if (!value.trim()) continue;
        kind = 'number';
      } else if (t !== 'str') kind = t;
      if (cells.has(key)) throw Error('重复坐标 ' + key);
      const style=formats[Number(attr(cell,'s'))];
      if (!style) throw Error(key+' 样式索引无效');
      const item={kind,value,style};
      if (f && v?.textContent) {
        if (t==='e') item.error=v.textContent;
        if ((!t || t==='n') && v.textContent.trim() && Number.isFinite(+v.textContent))
          item.cached=+v.textContent;
      }
      cells.set(key,item);
      if (cells.size > 100000) throw Error('超过 10 万个非空单元格');
    }
  }
  if (!sheets.length) throw Error('未找到工作表');
  return { type:'xlsx', sheets, cells };
}
