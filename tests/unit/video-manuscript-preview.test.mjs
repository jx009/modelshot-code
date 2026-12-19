// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from "vitest";
import JSZip from "jszip";
import {importManuscript,readPdfText} from "../../src/lib/video/manuscript-import.js";
import {projectPreviewCache} from "../../src/lib/video/project-preview-cache.js";
import {loadMediaBatch,prepareAnimation} from "../../src/lib/video/animation-media.js";

const upload=(name,data)=>{
  const bytes=typeof data==="string"?new TextEncoder().encode(data):data;
  return {name,size:bytes.length,arrayBuffer:async()=>bytes};
};
afterEach(()=>vi.unstubAllGlobals());
describe("local script import",()=>{
  it("retains punctuation, Markdown syntax and line endings in verbatim mode",async()=>{
    const text="# 标题\r\n\r\n  原文，**不改**！\n";
    for (const name of ["a.TXT","a.md","a.markdown"]) expect(await importManuscript(upload(name,text))).toBe(text);
    expect(await importManuscript(upload("a.txt",Uint8Array.from([0xd6,0xd0,0xce,0xc4])))).toBe("中文");
    expect(await importManuscript(upload("a.txt",Uint8Array.from([255,254,0x2d,0x4e])))).toBe("中");
  });
  it("removes caption timestamps from speech, preserves them in reference material",async()=>{
    const srt="1\n00:00:01,000 --> 00:00:02,000\n第一句。\n\n2\n00:00:03,000 --> 00:00:04,000\n第二句。";
    expect(await importManuscript(upload("a.srt",srt))).toBe("第一句。\n第二句。");
    expect(await importManuscript(upload("a.srt",srt),{reference:true})).toBe(srt);
    expect(await importManuscript(upload("a.vtt","WEBVTT\n\n00:01.000 --> 00:03.000\n字幕"))).toBe("字幕");
  });
  it("extracts DOCX runs, tabs and line breaks without deleted text",async()=>{
    const zip=new JSZip();
    zip.file("word/document.xml",'<w:document xmlns:w="urn:test"><w:body><w:p><w:r><w:t>第一</w:t><w:tab/><w:t>句</w:t><w:br/><w:t>第二句</w:t></w:r></w:p><w:del><w:p><w:t>删除</w:t></w:p></w:del><w:p><w:t>第三句</w:t></w:p></w:body></w:document>');
    const data=await zip.generateAsync({type:"uint8array",compression:"DEFLATE"});
    expect(await importManuscript(upload("a.docx",data))).toBe("第一\t句\n第二句\n第三句");
  });
  it("extracts ODT paragraphs and explicit spaces",async()=>{
    const zip=new JSZip();
    zip.file("content.xml",'<o:text xmlns:o="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:t="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><t:h>标题</t:h><t:p>甲<t:s t:c="2"/>乙</t:p></o:text>');
    expect(await importManuscript(upload("a.odt",await zip.generateAsync({type:"uint8array"})))).toBe("标题\n甲  乙");
  });
  it("assembles PDF pages, releases pages and rejects a mixed scan instead of silently skipping it",async()=>{
    const cleanup=vi.fn(),pages=[[{str:"第"},{str:"一",hasEOL:true},{str:"页"}],[{str:"第二页"}]];
    const pdf={numPages:2,getPage:async n=>({cleanup,getTextContent:async()=>({items:pages[n-1]})})};
    expect(await readPdfText(pdf)).toBe("第一\n页\n第二页");
    pages[1]=[];
    await expect(readPdfText(pdf)).rejects.toThrow("scan");
    expect(cleanup).toHaveBeenCalledTimes(4);
    await expect(readPdfText({numPages:101})).rejects.toThrow("pages");
  });
  it("never truncates or reads over-limit documents",async()=>{
    await expect(importManuscript(upload("a.txt","a".repeat(12001)))).rejects.toThrow("length");
    await expect(importManuscript({name:"a.pdf",size:11*1024*1024})).rejects.toThrow("size");
    await expect(importManuscript(upload("a.doc","raw"))).rejects.toThrow("format");
    await expect(importManuscript(upload("a.md","\0"))).rejects.toThrow();
  });
});

describe("opening a saved film",()=>{
  const snapshot={account:"u1",session:{id:"s1"},fileId:"f1",run:{id:"r1",version:1,revision:4,status:"completed"}};
  const file={id:"f1",mode:"scenes",preview:"<html>test</html>"};
  it("requires account, version, run, revision and file ID to match a fresh snapshot",()=>{
    let time=0;
    const cache=projectPreviewCache({now:()=>time,ttl:100});
    cache.put(snapshot,file);
    expect(cache.get(snapshot)).toBe(file);
    for (const change of [{account:"u2"},{fileId:"f2"},{session:{id:"s2"}},...[
      {status:"running"},{version:3},{revision:5},{id:"r2"}].map(patch=>({run:{...snapshot.run,...patch}}))]){
      expect(cache.get({...snapshot,...change})).toBeUndefined();
    }
    time=101;
    expect(cache.hint("s1")).toBeUndefined();
  });
  it("does not cache partial, failed, or oversized media",()=>{
    const cache=projectPreviewCache({maxBytes:100});
    for (const patch of [{preparing:true},{mediaError:"error"},{tracks:[{src:"a".repeat(100)}]}]) {
      cache.put(snapshot,{...file,...patch});
      expect(cache.get(snapshot)).toBeUndefined();
    }
  });
  it("bounds in-flight transfers, stops work on abort",async()=>{
    let active=0,max=0;
    const tasks=Array.from({length:9},()=>async()=>{
      active++;max=Math.max(active,max);
      await Promise.resolve();active--;
    });
    await loadMediaBatch(tasks,new AbortController().signal);
    expect(max).toBe(3);
    const never=vi.fn(),cancel=new AbortController();cancel.abort();
    await expect(loadMediaBatch([never],cancel.signal)).rejects.toThrow();
    expect(never).not.toHaveBeenCalled();
  });
  it("shows visuals before audio, coalesces repeated takes and preserves shot order",async()=>{
    const fetch=vi.fn(async()=>new Response(new Uint8Array([1,2,3]),{headers:{"content-type":"audio/mpeg"}}));
    vi.stubGlobal("fetch",fetch);
    const scenes=[1,2,3].map(index=>({index,voiceId:index===2?"other":"shared",start:index-1,duration:1,ready:true}));
    const sources=Object.fromEntries(scenes.map(s=>["scenes/"+s.index+".json",JSON.stringify({html:"<div>shot</div>",css:"",tracks:[]})]));
    const early=vi.fn();
    const ready=await prepareAnimation({...file,preview:null,compilePreview:true,downloadable:true,scenes,sources},
      {width:640,height:360,duration:3},new AbortController().signal,early);
    expect(early.mock.calls[0][0]).toMatchObject({preparing:true,preview:ready.preview});
    expect(early.mock.calls[0][0].tracks[0].src).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(ready.tracks.map(t=>t.shot)).toEqual([1,2,3]);
    expect(ready.tracks[0].src).toMatch(/^data:audio/);
    expect(ready.content).toBeUndefined();
  });
});
