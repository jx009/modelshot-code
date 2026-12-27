import {monoPcm,monoWave} from "@/lib/video/mono-wave";

// Decode and downmix locally so the user hears the exact WAV that will be sent.
export async function voiceWave(blob) {
  const rate=16000;
  const context=new OfflineAudioContext(1,1,rate);
  const buffer=await context.decodeAudioData(await blob.arrayBuffer());
  if (buffer.duration<10 || buffer.duration>22) throw new Error("length");
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  return monoWave(rate,[monoPcm(channels)]);
}

export function asBase64(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(",")[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
