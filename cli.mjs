import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DOMParser } from '@xmldom/xmldom';
import { readOffice } from './src/read.mjs';
import { verify,plan,checklist } from './src/verify.mjs';

try {
  const argv=process.argv.slice(2);
  const mode=['--plan','--second-opinion'].includes(argv[0])?argv.shift():'';
  if (mode==='--plan') {
    const [original,...lines]=argv;
    if (!original || !lines.length) throw Error('node cli.mjs --plan before.xlsx "验收要求"');
    const bytes=readFileSync(original);
    const book=readOffice(bytes,DOMParser), task=lines.join('\n');
    console.log(JSON.stringify({task,originalSha256:createHash('sha256').update(bytes).digest('hex'),
      checklist:checklist(book,plan(task,book))},null,2));
  } else {
    const [a,b,...args] = argv;
    if (!a || !b || !args.length) throw Error('node cli.mjs before.xlsx after.xlsx "只把 预算!B2 改为 12"');
    const bytes = [a,b].map(p=>readFileSync(p));
    const report = verify(...bytes.map(x=>readOffice(x,DOMParser)),args.join('\n'));
    report.sha256 = bytes.map(x=>createHash('sha256').update(x).digest('hex'));
    if (mode==='--second-opinion') {
      const {secondOpinion}=await import('./src/opinion.mjs');
      report.opinion=await secondOpinion(report);
    }
    console.log(JSON.stringify(report,null,2));
    process.exitCode = report.verdict === 'FAIL' ? 1 : report.opinion?.needsHuman ? 2 : 0;
  }
} catch (err) {
  console.log(JSON.stringify({verdict:'UNKNOWN', error:err.message}));
  process.exitCode = 2;
}
