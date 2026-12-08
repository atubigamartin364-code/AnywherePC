const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const download = (blob, name) => { const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),30000); };
const readAsDataURL = file => new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error||new Error("Could not read file."));r.readAsDataURL(file);});
function printPages(title, pages) {
 const w=window.open("","_blank"); if(!w) throw new Error("Allow pop-ups for AnywherePC to create a PDF.");
 w.document.open();w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
 @page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;font:14px Arial,sans-serif;color:#17283d}
 .page{width:100%;min-height:270mm;page-break-after:always;display:flex;align-items:center;justify-content:center;overflow:hidden}
 .page:last-child{page-break-after:auto}img{max-width:100%;max-height:265mm;object-fit:contain}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 Arial,sans-serif;width:100%}
 </style></head><body>${pages.join("")}<script>window.onload=()=>setTimeout(()=>window.print(),400);<\/script></body></html>`);
 w.document.close();
}
export function initDocumentTools() {
 if(document.getElementById("apcDocumentTools")) return;
 const root=document.createElement("section");root.id="apcDocumentTools";root.className="apc-document-tools";
 root.innerHTML=`
 <style>
 #apcDocumentTools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:20px 0}
 #apcDocumentTools .dt-card{background:#fff;border:1px solid #dce4ee;border-radius:15px;padding:20px;box-shadow:0 8px 26px rgba(24,43,66,.07);min-width:0;color:#17283d}
 #apcDocumentTools h3{margin:0 0 8px;color:#1b3551;font-size:18px}#apcDocumentTools p{color:#63758b;font-size:13px;line-height:1.6}
 #apcDocumentTools input,#apcDocumentTools select{display:block;width:100%;padding:11px;margin:9px 0;border:1px solid #d3deea;border-radius:9px;background:#f8fafc;color:#17283d}
 #apcDocumentTools button{margin:5px 5px 5px 0;min-height:42px}#apcDocumentTools .dt-status{font-size:12px;color:#53677d;white-space:pre-wrap;margin-top:8px}
 #apcDocumentTools .dt-preview{width:100%;max-height:330px;object-fit:contain;border:1px solid #dce4ee;border-radius:9px;background:#f8fafc}
 #apcDocumentTools .dt-pages{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}#apcDocumentTools .dt-thumb{width:82px;height:105px;object-fit:cover;border:1px solid #dce4ee;border-radius:7px}
 @media(max-width:700px){#apcDocumentTools{grid-template-columns:1fr}}
 </style>
 <article class="dt-card"><h3>📄 PDF workspace</h3><p>Open and preview a PDF, then print or save it from the browser. Create a PDF from text or captured/scanned pages. The system print dialog provides the Save as PDF option.</p>
 <input id="dtPdfOpen" type="file" accept="application/pdf,.pdf"><div id="dtPdfViewer"></div><button id="dtPdfPrint" class="secondary" type="button" disabled>Print / Save opened PDF</button>
 <textarea id="dtPdfText" rows="5" style="width:100%;padding:11px;border:1px solid #d3deea;border-radius:9px" placeholder="Type or paste text to create a PDF"></textarea><button id="dtTextPdf" type="button">Create PDF from text</button><div id="dtPdfStatus" class="dt-status" role="status"></div></article>
 <article class="dt-card"><h3>🔄 File converter</h3><p>Convert common browser-supported image files between PNG, JPEG and WebP. Convert plain text, CSV or HTML content to PDF using the print dialog. Office-format conversion is not included in this offline tool.</p>
 <input id="dtConvertFile" type="file" accept="image/*,.txt,.csv,.html,.htm"><select id="dtConvertFormat"><option value="image/png">Image → PNG</option><option value="image/jpeg">Image → JPEG</option><option value="image/webp">Image → WebP</option><option value="text-pdf">Text / CSV / HTML → PDF</option></select><button id="dtConvert" type="button">Convert file</button><div id="dtConvertStatus" class="dt-status" role="status"></div></article>
 <article class="dt-card"><h3>📷 Document scanner</h3><p>Capture pages with your phone camera or choose images from your gallery. Arrange pages, remove mistakes, then create a multi-page PDF using the print dialog. Review the pages before saving.</p>
 <input id="dtScanFiles" type="file" accept="image/*" capture="environment" multiple><div id="dtScanPages" class="dt-pages"></div><button id="dtScanPdf" type="button" disabled>Create scanned PDF</button><button id="dtScanClear" class="secondary" type="button">Clear pages</button><div id="dtScanStatus" class="dt-status" role="status"></div></article>
 <article class="dt-card"><h3>ℹ️ Supported formats & privacy</h3><p>Files are processed in this browser session; this tool does not upload documents to AnywherePC cloud storage. PDF output depends on the device/browser print service. Camera access is requested only when you choose the camera input. Unsupported image codecs (including some HEIC files) may not open in the browser.</p><div class="dt-status">Available: PDF preview/print, text-to-PDF, image format conversion, multi-page image-to-PDF scanning. Not yet available: editing PDF text, OCR, PDF compression, DOCX/XLSX/PPTX conversion, or direct PDF-to-image rendering.</div></article>`;
 const dashboard=document.getElementById("dashboard");(dashboard||document.querySelector("main")).append(root);
 const $=id=>root.querySelector("#"+id);
 let pdfUrl=null,scanPages=[];
 $("dtPdfOpen").addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;if(pdfUrl)URL.revokeObjectURL(pdfUrl);pdfUrl=URL.createObjectURL(file);$("dtPdfViewer").innerHTML="";const frame=document.createElement("iframe");frame.src=pdfUrl;frame.title="PDF preview";frame.style.cssText="width:100%;height:360px;border:1px solid #dce4ee;border-radius:9px";$("dtPdfViewer").append(frame);$("dtPdfPrint").disabled=false;$("dtPdfStatus").textContent=file.name+" · "+(file.size/1024/1024).toFixed(2)+" MB · opened locally.";});
 $("dtPdfPrint").onclick=()=>{if(!pdfUrl)return;const w=window.open(pdfUrl,"_blank");if(!w)$("dtPdfStatus").textContent="Allow pop-ups to open the PDF for printing.";else $("dtPdfStatus").textContent="Use the PDF viewer's print control, then choose Save as PDF if needed.";};
 $("dtTextPdf").onclick=()=>{const value=$("dtPdfText").value;if(!value.trim()){$("dtPdfStatus").textContent="Enter text first.";return;}try{printPages("AnywherePC document",[ "<section class='page'><pre>"+esc(value)+"</pre></section>"]);$("dtPdfStatus").textContent="Print dialog opened. Choose Save as PDF to save the document.";}catch(e){$("dtPdfStatus").textContent=e.message;}};
 $("dtConvert").onclick=async()=>{const file=$("dtConvertFile").files?.[0];if(!file){$("dtConvertStatus").textContent="Choose a file first.";return;}const format=$("dtConvertFormat").value;try{
  if(format==="text-pdf"){const text=await file.text();let safe=esc(text);if(/\.html?$/i.test(file.name))safe=esc(new DOMParser().parseFromString(text,"text/html").body.innerText||text);printPages(file.name,[ "<section class='page'><pre>"+safe+"</pre></section>"]);$("dtConvertStatus").textContent="Print dialog opened. Choose Save as PDF." ;return;}
  if(!file.type.startsWith("image/"))throw new Error("Choose an image file or select Text / CSV / HTML → PDF.");
  const img=new Image();const url=URL.createObjectURL(file);await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(new Error("This image format is not supported by this browser."));img.src=url;});
  const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const ctx=canvas.getContext("2d");if(format==="image/jpeg"){ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);}ctx.drawImage(img,0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve,format,.92));URL.revokeObjectURL(url);if(!blob)throw new Error("The browser could not convert this image.");const ext=format.split("/")[1];download(blob,file.name.replace(/\.[^.]+$/,"")+"."+ext);$("dtConvertStatus").textContent="Converted to "+ext.toUpperCase()+" and downloaded.";
 }catch(e){$("dtConvertStatus").textContent="Conversion failed: "+(e?.message||e);}};
 const renderPages=()=>{const box=$("dtScanPages");box.replaceChildren();scanPages.forEach((p,i)=>{const wrap=document.createElement("div");wrap.style.cssText="position:relative";const img=document.createElement("img");img.className="dt-thumb";img.src=p.url;img.alt="Scanned page "+(i+1);const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","Remove page "+(i+1));remove.style.cssText="position:absolute;right:0;top:0;min-height:28px;padding:2px 8px;background:#a83e48";remove.onclick=()=>{URL.revokeObjectURL(p.url);scanPages.splice(i,1);renderPages();};const label=document.createElement("small");label.textContent="Page "+(i+1);wrap.append(img,remove,label);box.append(wrap);});$("dtScanPdf").disabled=!scanPages.length;};
 $("dtScanFiles").addEventListener("change",e=>{const files=[...(e.target.files||[])];files.forEach(file=>{if(file.type.startsWith("image/"))scanPages.push({file,url:URL.createObjectURL(file)});});renderPages();$("dtScanStatus").textContent=scanPages.length+" page(s) ready. Use the × button to remove any page.";e.target.value="";});
 $("dtScanPdf").onclick=async()=>{try{const pages=[];for(const p of scanPages){const data=await readAsDataURL(p.file);pages.push("<section class='page'><img src='"+data+"' alt='Scanned page'></section>");}printPages("AnywherePC scanned document",pages);$("dtScanStatus").textContent="Print dialog opened with "+scanPages.length+" page(s). Choose Save as PDF.";}catch(e){$("dtScanStatus").textContent="Could not create scanned PDF: "+(e?.message||e);}};
 $("dtScanClear").onclick=()=>{scanPages.forEach(p=>URL.revokeObjectURL(p.url));scanPages=[];renderPages();$("dtScanStatus").textContent="Scanner pages cleared.";};
}
