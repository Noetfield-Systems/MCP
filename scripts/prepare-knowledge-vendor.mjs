import {cp,mkdir,access} from 'node:fs/promises';
import path from 'node:path';
const dir=path.resolve('public/knowledge-vendor');
await mkdir(dir,{recursive:true});
for(const file of ['pdf.min.mjs','pdf.worker.min.mjs']){
 const source=path.resolve('node_modules/pdfjs-dist/legacy/build',file);await cp(source,path.join(dir,file));
}
for(const sub of ['cmaps','standard_fonts','wasm']){
 const source=path.resolve('node_modules/pdfjs-dist',sub);await access(source);await cp(source,path.join(dir,sub),{recursive:true});
}
await cp('node_modules/mammoth/mammoth.browser.js',path.join(dir,'mammoth.browser.js'));
await cp('node_modules/pdfjs-dist/LICENSE',path.join(dir,'PDFJS-LICENSE'));
const mammothLicense=['LICENSE','LICENSE.txt','LICENSE.md'];let copied=false;
for(const f of mammothLicense){try{await cp('node_modules/mammoth/'+f,path.join(dir,'MAMMOTH-LICENSE'));copied=true;break}catch{}}
if(!copied)throw Error('MAMMOTH_LICENSE_NOT_FOUND');
console.log('KNOWLEDGE_VENDOR_LOCAL_ASSETS_READY');
