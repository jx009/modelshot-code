import {copyFile,cp,mkdir,readFile} from "node:fs/promises";
import {join} from "node:path";

// Serve a version-matched worker and CJK character maps on our own origin.
// Manuscripts are read by the browser, never posted to a conversion service.
const root=join(process.cwd(),"node_modules","pdfjs-dist");
const {version}=JSON.parse(await readFile(join(root,"package.json"),"utf8"));
const output=join(process.cwd(),"public","pdfjs",version);
await mkdir(output,{recursive:true});
await copyFile(join(root,"build","pdf.worker.min.mjs"),join(output,"pdf.worker.min.mjs"));
await copyFile(join(root,"LICENSE"),join(output,"LICENSE"));
await cp(join(root,"cmaps"),join(output,"cmaps"),{recursive:true});
