import {MANUSCRIPT_LIMIT} from "./manuscript.js";
import {readDocumentImages} from "./screens.js";

export const manuscriptTypes=".txt,.text,.md,.markdown,.mdown,.pdf,.docx,.odt,.srt,.vtt";
const documentLimit=10*1024*1024;
function fail(code="invalid") {throw new Error(code);}
function checked(text) {
  if (text.length>MANUSCRIPT_LIMIT) fail("length");
  if (!text.trim() || text.includes("\0") || text.includes("\uFFFD")) fail();
  return text;
}
function decode(bytes) {
  const bom=bytes[0]*256+bytes[1];
  if (bom===0xfeff || bom===0xfffe) return new TextDecoder(bom===0xfeff?"utf-16be":"utf-16le",{fatal:true}).decode(bytes);
  try {return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
  catch {return new TextDecoder("gb18030",{fatal:true}).decode(bytes);}
}

export async function readPdfText(pdf) {
  if (pdf.numPages>100) fail("pages");
  let text="";
  for (let n=1;n<=pdf.numPages;n++) {
    const page=await pdf.getPage(n);
    try {
      const {items}=await page.getTextContent();
      let part="";
      for (const item of items) {
        if (typeof item.str!=="string") continue;
        part+=item.str+(item.hasEOL?"\n":"");
        if (text.length+part.length>MANUSCRIPT_LIMIT+1) fail("length");
      }
      // Never silently drop an image-only page from a verbatim script.
      if (!part.trim()) fail("scan");
      text+=(n>1?"\n":"")+part.replace(/\n$/,"");
    } finally {page.cleanup();}
  }
  return checked(text);
}

// Read only the main document. Limit actual expanded bytes even when the
// archive metadata is wrong. Never process attachments, macros or links.
async function officeText(bytes,docx) {
  const {default:JSZip}=await import("jszip");
  const zip=await JSZip.loadAsync(bytes);
  const part=zip.file(docx?"word/document.xml":"content.xml");
  if (!part || Object.keys(zip.files).length>2048) fail();
  const xml=await new Promise((resolve,reject)=>{
    const stream=part.internalStream("uint8array");
    const decoder=new TextDecoder("utf-8",{fatal:true});
    let result="",length=0;
    stream.on("data",chunk=>{
      try {
        length+=chunk.byteLength;
        if (length>4*1024*1024) fail("expanded");
        result+=decoder.decode(chunk,{stream:true});
      } catch(error) {stream.pause();reject(error);}
    }).on("error",reject).on("end",()=>{
      try {resolve(result+decoder.decode());} catch(error) {reject(error);}
    }).resume();
  });
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) fail();
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if (doc.querySelector("parsererror")) fail();
  const ns=docx ? doc.documentElement.namespaceURI : "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
  const body=doc.getElementsByTagNameNS(docx?ns:"urn:oasis:names:tc:opendocument:xmlns:office:1.0",docx?"body":"text")[0];
  if (!body) fail();
  let text="",paragraphs=0;
  function visit(node,depth) {
    if (depth>80) fail();
    if (node.nodeType===3) {
      if (!docx && paragraphs && node.parentElement?.namespaceURI===ns) text+=node.nodeValue;
      return;
    }
    if (node.nodeType!==1) return;
    const name=node.namespaceURI===ns?node.localName:"";
    if (["del","moveFrom","tracked-changes"].includes(name)) return;
    if (name==="p" || (!docx && name==="h")) {
      if (paragraphs++) text+="\n";
    }
    if (docx && name==="t") text+=node.textContent;
    else if (name==="tab") text+="\t";
    else if (["br","cr","line-break"].includes(name)) text+="\n";
    else if (!docx && name==="s") {
      const count=Number(node.getAttributeNS(ns,"c") || 1);
      if (!Number.isSafeInteger(count) || count<1 || count>MANUSCRIPT_LIMIT) fail("length");
      text+=" ".repeat(count);
    } else for (const child of node.childNodes) visit(child,depth+1);
    if (text.length>MANUSCRIPT_LIMIT) fail("length");
  }
  visit(body,0);
  return checked(text);
}

function subtitleText(raw) {
  const blocks=raw.replace(/\r\n?/g,"\n").trim().split(/\n[ \t]*\n+/);
  const lines=[];
  for (const block of blocks) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block)) continue;
    const rows=block.split("\n");
    const i=rows.findIndex(line=>line.includes("-->"));
    if (i<0 || i>1 || !rows[i+1]) fail();
    lines.push(rows.slice(i+1).join("\n").replace(/<\/?(?:b|u|i|c|v|lang|ruby|rt)(?:[ .][^>]*)?>/gi,""));
  }
  return lines.join("\n");
}

export async function importManuscript(file,{reference=false}={}) {
  const ext=file.name.toLowerCase().match(/\.[a-z]+$/)?.[0];
  if (!manuscriptTypes.split(",").includes(ext)) fail("format");
  const document=[".pdf",".docx",".odt"].includes(ext);
  if (file.size>(document?documentLimit:512*1024)) fail("size");
  const bytes=new Uint8Array(await file.arrayBuffer());
  if (ext===".pdf") {
    const {pdfText}=await import("./pdf-manuscript.js");
    return pdfText(bytes,readPdfText);
  }
  if (document) return officeText(bytes,ext===".docx");
  const raw=decode(bytes);
  return checked(!reference && [".srt",".vtt"].includes(ext)?subtitleText(raw):raw);
}

// Markdown 文档里的图片不是正文：把图片引用单独取出来交给截图清单，正文只留文字。
// 只有图片、没有文字的文档也算有效，这时 text 为空。
export const markdownFile=name=>/\.(?:md|markdown|mdown)$/i.test(name);
export async function importDocument(file) {
  if (!markdownFile(file.name)) return {text:await importManuscript(file),images:[],skipped:0,dropped:0};
  // 文档里可能直接嵌着图片数据，体积比纯文字大得多。
  if (file.size>24*1024*1024) fail("size");
  const parsed=readDocumentImages(decode(new Uint8Array(await file.arrayBuffer())));
  if (!parsed.text && parsed.images.length) return parsed;
  return {...parsed,text:checked(parsed.text)};
}

// 只有确实带图的文章才接管粘贴。先校验去掉链接后、替换选区后的整份原稿，再让截图清单取图。
export function importPastedArticle(raw, before="", after="") {
  if (!raw || !/!\[|<img\b/i.test(raw)) return null;
  if (raw.length>24*1024*1024) fail("size");
  const parsed=readDocumentImages(raw,{clipboard:true,before,after});
  if (!parsed.images.length) return null;
  if (parsed.text) parsed.text=checked(before+parsed.text+after);
  return parsed;
}

export function importError(error,zh) {
  const messages={
    size:["文档最多 10 MB，文本与字幕最多 512 KB。","Documents up to 10 MB, text and subtitles up to 512 KB."],
    expanded:["文档解压后的正文过大，请拆分或另存为 TXT。","The expanded document is too large. Split it or save as TXT."],
    length:[`正文超过 ${MANUSCRIPT_LIMIT} 字符，请分段导入。`,`Split the text into parts of up to ${MANUSCRIPT_LIMIT} characters.`],
    locked:["请先解除原句锁定，再粘贴图文。","Unlock passages before pasting an illustrated article."],
    scan:["PDF 含无文字页，请先做文字识别或移除空白页。","Run OCR or remove blank PDF pages first."],
    pages:["PDF 最多 100 页，请拆分文件。","Split the PDF into files of up to 100 pages."],
    password:["请先解除 PDF 密码保护。","Please unlock the PDF first."],
    format:["请选择 TXT、Markdown、PDF、DOCX、ODT、SRT 或 VTT 文件。","Choose TXT, Markdown, PDF, DOCX, ODT, SRT or VTT."],
    archive:["压缩包解压后超过 300 MB，请只打包文档和截图。","The archive expands beyond 300 MB. Pack only the document and screenshots."],
    zip:["压缩包打不开，请重新打包或直接选择里面的文件。","Could not open the archive. Repack it or choose the files directly."],
    invalid:["未能提取文字，请检查文件或粘贴正文。","Could not read text. Check the file or paste the script."],
  };
  return (messages[error?.message] || messages.invalid)[zh?0:1]+(zh?"原内容未改动。":" Your previous text is unchanged.");
}
