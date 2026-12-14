import {createHash, randomUUID} from 'node:crypto';
import {lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {extname, isAbsolute, join, relative, sep} from 'node:path';
import {DOMParser} from '@xmldom/xmldom';
import {readOffice} from './read.mjs';
import {RuleConflict} from './plan.mjs';
import {verify,plan} from './verify.mjs';

const STORE = '.agent-inspector';
const MAX_FILE = 16 * 1024 * 1024;
const PAGE = 12;
const sha = data => createHash('sha256').update(data).digest('hex');
const read = data => readOffice(data, DOMParser);
const clip = v => v.length > 260 ? v.slice(0,260)+'…' : v;

function checkedPath(root, parts) {
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    if (lstatSync(path).isSymbolicLink()) throw Error('不支持链接或目录联接');
  }
  const actual = realpathSync.native(path);
  const rel = relative(root,actual);
  if (!rel || rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel))
    throw Error('路径超出工作夹');
  return actual;
}

function load(path, limit = MAX_FILE) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit)
    throw Error('仅接受大小合规的普通文件，不支持硬链接');
  const bytes = readFileSync(path);
  if (bytes.length !== stat.size) throw Error('文件正在变化，请等保存完成再试');
  return bytes;
}

function openOffice(root, name) {
  const parts = name.split(/[\\/]/);
  if (parts.some(p=>!p || p.startsWith('.') || /[:\x00-\x1f]|[. ]$/.test(p)) ||
      !/\.(docx|xlsx)$/i.test(name))
    throw Error('请提供工作夹内 .xlsx 或 .docx 文件的相对路径，不允许隐藏目录或上级路径');
  const path = checkedPath(root,parts);
  if (relative(root,path).split(sep).some(p=>p.startsWith('.'))) throw Error('不可读取隐藏目录');
  const bytes = load(path);
  const book = read(bytes);
  if (extname(name).toLowerCase() !== '.'+book.type) throw Error('文档类型与扩展名不一致');
  return {book,bytes,hash:sha(bytes)};
}

function issue(row) {
  const {at,status,from,to,expected} = row;
  return {
    at:clip(at), label:clip(row.label), status, original:clip(from), actual:clip(to), expected:clip(expected),
    truncated:[at,from,to,expected].some(s=>s.length>260),
    action:row.action,category:row.category
  };
}

export function reviews(directory) {
  if (!directory || !isAbsolute(directory)) throw Error('请通过 --root 指定已存在的绝对工作夹路径');
  const root = realpathSync.native(directory);
  if (!lstatSync(root).isDirectory()) throw Error('工作夹无效');

  function prepare({file,task,proposal}) {
    const {book,bytes,hash} = openOffice(root,file);
    const rules = plan(task,book,proposal);
    if (proposal) {
      // Never replace a locally resolvable request with a different set of edits.
      let local;
      try { local = plan(task,book); } catch (e) { if (e instanceof RuleConflict) throw e; }
      if (local) throw Error('本地已能解析原要求，请移除 proposal 并使用原要求。');
    }
    const {scope,rows,version,checklist} = verify(book,book,task,rules);
    const planId = sha(JSON.stringify({file,task,hash,rules}));
    const view = {file,task,version,scope,planId,originalSha256:hash,targets:rows.length,
      basis:proposal?'agent':'offline',
      checklist:checklist.map(c=>({...c,label:clip(c.label),from:clip(c.from),expected:clip(c.expected),
        truncated:[c.label,c.from,c.expected].some(v=>v.length>260)}))};
    return {view,book,bytes,rules};
  }

  function preview(args) {
    return {...prepare(args).view,next:'核对所有定位和预期。若使用 Agent 建议，请用户核实是否完整，再把 planId 和相同参数交给 start_review。'};
  }

  function start(args) {
    const {file,task,planId,proposal} = args;
    const {view,book,bytes,rules} = prepare(args);
    if ((proposal || planId!==undefined) && planId!==view.planId)
      throw Error('请先调用 plan_review。原稿、任务或规则发生变化时需重新预览。');
    const {version,originalSha256:hash} = view;
    if (Buffer.byteLength(JSON.stringify(rules))>64000) throw Error('规则过长，请拆成更小的任务');
    const manifest = JSON.stringify({
      nonce:randomUUID(), file, task, type:book.type, sha256:hash,
      created:new Date().toISOString(), version, rules, basis:view.basis, planId:view.planId
    });
    if (Buffer.byteLength(manifest)>128*1024) throw Error('任务过长，请拆分验收');
    const reviewId = sha(manifest);
    try { mkdirSync(join(root,STORE),{mode:0o700}); }
    catch(e) { if(e.code !== 'EEXIST') throw e; }
    const folder = join(checkedPath(root,[STORE]),reviewId);
    mkdirSync(folder,{mode:0o700});
    const opts = {flag:'wx',mode:0o600};
    writeFileSync(join(folder,'original.'+book.type),bytes,opts);
    writeFileSync(join(folder,'review.json'),manifest,opts);
    return {...view,reviewId,
      next:'保留此 reviewId。完成编辑并保存后调用 check_review，返工时沿用同一编号。'};
  }

  function check({reviewId,candidate,offset=0,candidateSha256}) {
    if (!/^[a-f0-9]{64}$/.test(reviewId)) throw Error('验收编号无效');
    const parts = [STORE,reviewId];
    const manifest = load(checkedPath(root,[...parts,'review.json']),128*1024);
    if (sha(manifest) !== reviewId) throw Error('验收规则或快照记录已改变，不能复验');
    const meta = JSON.parse(manifest);
    if (!['xlsx','docx'].includes(meta.type)) throw Error('快照类型无效');
    const original = load(checkedPath(root,[...parts,'original.'+meta.type]));
    if (sha(original) !== meta.sha256) throw Error('原稿快照已改变，不能复验');
    const file = candidate ?? meta.file;
    const {book,hash} = openOffice(root,file);
    if ((offset && !candidateSha256) || (candidateSha256 && hash !== candidateSha256))
      throw Error('翻页须使用相同文件及 candidateSha256。文件有变化时请从第一页重新验收');
    const result = verify(read(original),book,meta.task,meta.rules);
    const issues = result.rows.filter(row=>row.status!=='ok');
    if (offset && offset >= issues.length) throw Error('页码超出问题列表');
    const nextOffset = offset+PAGE < issues.length ? offset+PAGE : null;
    return {
      reviewId, version:result.version, originalSha256:meta.sha256, candidate:file, candidateSha256:hash,
      task:meta.task, basis:meta.basis ?? 'legacy', verdict:result.verdict, scope:result.scope, counts:result.counts, formulas:result.formulas,
      targets:result.rows.filter(r=>r.status!=='extra'||r.target).slice(0,PAGE).map(r=>({
        at:clip(r.at),label:clip(r.label),status:r.status,expected:clip(r.expected),actual:clip(r.to),
        truncated:[r.at,r.label,r.expected,r.to].some(v=>v.length>260)
      })),
      issues:issues.slice(offset,offset+PAGE).map(issue), totalIssues:issues.length, nextOffset,
      next:nextOffset !== null ? '使用 nextOffset 和 candidateSha256 读取余下问题后再处理。' :
        issues.length ? '按原要求修复后，使用相同 reviewId 从第一页复验。截断的内容请核对原稿。' :
        '受检项通过。交付时说明验收范围及未检查项。'
    };
  }
  return {root,preview,start,check};
}
