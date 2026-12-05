const MAX_TEXT=24000,MAX_BYTES=5*1024*1024,MAX_PAGES=60;
export async function importKnowledgeFile(file){
 const ext=file.name.split('.').at(-1).toLowerCase();
 if(file.size>MAX_BYTES)throw Error('File exceeds 5 MB.');
 if(['txt','md','csv'].includes(ext)){
  const text=(await file.text()).trim();if(!text)throw Error('No text found.');
  return {text:text.slice(0,MAX_TEXT),truncated:text.length>MAX_TEXT,kind:ext};
 }
 if(ext==='docx'){
  const worker=new Worker('/knowledge-docx-worker.js');
  try{const buffer=await file.arrayBuffer();return await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('DOCX extraction timed out.')),25000);
   worker.onmessage=({data})=>{clearTimeout(timer);if(data.error)reject(Error(data.error));else if(!data.text)reject(Error('No document text found.'));else resolve({...data,kind:'docx'})};
   worker.onerror=()=>{clearTimeout(timer);reject(Error('DOCX extraction failed.'))};worker.postMessage(buffer,[buffer]);
  });}finally{worker.terminate()}
 }
 if(ext==='pdf'){
  const pdfjs=await import('/knowledge-vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc='/knowledge-vendor/pdf.worker.min.mjs';
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,enableXfa:false,cMapUrl:'/knowledge-vendor/cmaps/',cMapPacked:true,standardFontDataUrl:'/knowledge-vendor/standard_fonts/',wasmUrl:'/knowledge-vendor/wasm/'});
  const timeout=setTimeout(()=>{void task.destroy().catch(()=>{})},25000);
  try{const doc=await task.promise;let text='',truncated=doc.numPages>MAX_PAGES;
   for(let i=1;i<=Math.min(doc.numPages,MAX_PAGES);i++){
    const page=await doc.getPage(i),content=await page.getTextContent();
    const body=content.items.filter(x=>typeof x.str==='string').map(x=>x.str+(x.hasEOL?'\n':' ')).join('').trim();
    if(body)text+='[Page '+i+']\n'+body+'\n\n';page.cleanup();
    if(text.length>MAX_TEXT){truncated=true;break}
   }
   if(!text.trim())throw Error('No extractable PDF text. Scanned PDFs require OCR, which is not included.');
   return {text:text.slice(0,MAX_TEXT).trim(),truncated,kind:'pdf'};
  }finally{clearTimeout(timeout);await task.destroy().catch(()=>{})}
 }
 throw Error('Choose TXT, Markdown, CSV, PDF or DOCX.');
}
