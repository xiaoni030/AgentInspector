import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DOMParser } from '@xmldom/xmldom';
import { readOffice } from './src/read.mjs';
import { verify } from './src/verify.mjs';

try {
  const [a,b,...args] = process.argv.slice(2);
  if (!a || !b || !args.length) throw Error('node cli.mjs before.xlsx after.xlsx "只把 预算!B2 改为 12"');
  const bytes = [a,b].map(p=>readFileSync(p));
  const report = verify(...bytes.map(x=>readOffice(x,DOMParser)),args.join('\n'));
  report.sha256 = bytes.map(x=>createHash('sha256').update(x).digest('hex'));
  console.log(JSON.stringify(report,null,2));
  process.exitCode = report.verdict === 'PASS' ? 0 : 1;
} catch (err) {
  console.log(JSON.stringify({verdict:'UNKNOWN', error:err.message}));
  process.exitCode = 2;
}
