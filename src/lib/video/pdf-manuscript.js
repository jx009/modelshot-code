import {getDocument,GlobalWorkerOptions,version} from "pdfjs-dist/build/pdf.mjs";

export async function pdfText(bytes,readPdfText) {
  const root="/pdfjs/"+version+"/";
  GlobalWorkerOptions.workerSrc=root+"pdf.worker.min.mjs";
  const task=getDocument({data:bytes,cMapUrl:new URL(root+"cmaps/",location.href).href,cMapPacked:true,
    isEvalSupported:false,useWasm:false,disableFontFace:true,stopAtErrors:true});
  try {return await readPdfText(await task.promise);}
  catch(error) {
    if (error.name==="PasswordException") throw new Error("password");
    throw error;
  } finally {await task.destroy();}
}
