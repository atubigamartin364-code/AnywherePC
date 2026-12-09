// ExamGuard paper-script OCR. Loaded only when a lecturer opens the scanner.
const OCR_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@6/dist/tesseract.esm.min.js";
let workerPromise;
async function getWorker(onProgress) {
  if (!workerPromise) workerPromise = import(/* @vite-ignore */ OCR_CDN).then(({createWorker}) =>
    createWorker("eng", 1, {
      workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@6/dist/worker.min.js",
      corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@6",
      langPath:"https://tessdata.projectnaptha.com/4.0.0",
      logger:m=>{ if(m.status==="recognizing text") onProgress?.(Math.round((m.progress||0)*100)); }
    })
  ).catch(e=>{workerPromise=null;throw e;});
  return workerPromise;
}
export async function recognizeAnswerScript(file,onProgress) {
  if(!file || !/^image\/(jpeg|png|webp|bmp|tiff)$/i.test(file.type)) throw new Error("Choose a JPG, PNG, WebP, BMP or TIFF image.");
  if(file.size>12*1024*1024) throw new Error("Image must be 12 MB or smaller.");
  const worker=await getWorker(onProgress);
  const {data}=await worker.recognize(file);
  return {text:data.text||"",confidence:Number(data.confidence||0),words:(data.words||[]).length};
}
export function parseNumberedAnswers(text) {
  const out=new Map();
  const lines=String(text||"").replace(/\r/g,"").split("\n");
  let current=null;
  for(const line of lines){
    const m=line.match(/^\s*(?:question\s*)?(?:q\s*)?(\d{1,3})\s*[).:\-]\s*(.*)$/i);
    if(m){current=Number(m[1]);out.set(current,m[2].trim());}
    else if(current!==null && line.trim()) out.set(current,(out.get(current)+" "+line.trim()).trim());
  }
  return out;
}
export function normalizedAnswer(s) {
  return String(s||"").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
}
export function scoreAgainstRubric(answer,rubric,maxMarks) {
  const terms=[...new Set(normalizedAnswer(rubric).split(" ").filter(w=>w.length>3))];
  if(!terms.length)return {proposed:0,coverage:0,matched:[]};
  const body=normalizedAnswer(answer),matched=terms.filter(t=>body.includes(t));
  const coverage=matched.length/terms.length;
  return {proposed:Math.round(maxMarks*coverage*2)/2,coverage,matched};
}
