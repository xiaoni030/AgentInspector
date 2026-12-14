import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {strToU8,zipSync} from 'fflate';
import assert from 'node:assert/strict';

const root = mkdtempSync(join(tmpdir(),'agentinspector-demo-'));
const file = '简报.docx';
const client = new Client({name:'agent-inspector-demo',version:'0.4.0'});
const transport = new StdioClientTransport({
  command:process.execPath,args:[fileURLToPath(new URL('./mcp.mjs',import.meta.url)),'--root',root]
});

// Create a new, fictional two-paragraph Word document for each demo step.
function save(title,day) {
  const ns = 'http://schemas.openxmlformats.org/';
  writeFileSync(join(root,file),zipSync({
    '[Content_Types].xml':strToU8('<Types xmlns="'+ns+'package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels':strToU8('<Relationships xmlns="'+ns+'package/2006/relationships">'+
      '<Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml':strToU8('<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+
      [title,day].map(s=>'<w:p><w:r><w:t>'+s+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>')
  }));
}
async function call(name,args) {
  const result = await client.callTool({name,arguments:args});
  if (result.isError) throw Error(result.content[0].text);
  return result.structuredContent;
}
try {
  await client.connect(transport);
  save('简报 · 初稿','周三发布');
  const {reviewId} = await call('start_review',{file,task:'将「初稿」替换为「定稿」'});
  console.log('1. 已保存原稿和规则',reviewId);
  save('简报 · 定稿','周五发布');
  const first = await call('check_review',{reviewId});
  assert.equal(first.verdict,'FAIL');
  console.log('2.',first.verdict,first.issues);
  save('简报 · 定稿','周三发布');
  const last = await call('check_review',{reviewId});
  assert.equal(last.verdict,'PASS');
  console.log('3. 同一原稿复验',last.verdict,last.counts);
} finally {
  await client.close();
  rmSync(root,{recursive:true,force:true});
}
