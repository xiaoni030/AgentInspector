import {build} from 'esbuild';
import {readFileSync, writeFileSync} from 'node:fs';
const read = p => readFileSync(p, 'utf8');
const js = (await build({entryPoints:['src/ui.mjs'],bundle:true,write:false,minify:true,target:'es2020'})).outputFiles[0].text;
writeFileSync('AgentInspector.html',read('src/page.html')
  .replace('/*CSS*/',()=>read('src/style.css'))
  .replace('/*JS*/',()=>js.replace(/<\/script/gi,'<\\/script'))
  + '\n<!-- Bundled fflate\n'+read('node_modules/fflate/LICENSE')+'\n-->\n');
