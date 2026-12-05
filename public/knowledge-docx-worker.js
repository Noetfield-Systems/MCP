self.onmessage=async({data})=>{try{
 importScripts('/knowledge-vendor/mammoth.browser.js');
 const result=await self.mammoth.extractRawText({arrayBuffer:data});
 const text=String(result.value||'').trim();
 self.postMessage({text:text.slice(0,24000),truncated:text.length>24000});
 }catch{self.postMessage({error:'DOCX_TEXT_EXTRACTION_FAILED'})}};
