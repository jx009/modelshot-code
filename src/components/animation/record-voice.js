// Decode and downmix locally so the user hears the exact WAV that will be sent.
export async function voiceWave(blob) {
  const rate=16000;
  const context=new OfflineAudioContext(1,1,rate);
  const buffer=await context.decodeAudioData(await blob.arrayBuffer());
  if (buffer.duration<10 || buffer.duration>22) throw new Error("length");
  const count=buffer.length,bytes=new ArrayBuffer(44+count*2);
  const view=new DataView(bytes);
  const tag=(i,s)=>{for(const c of s)view.setUint8(i++,c.charCodeAt(0));};
  const u32=(i,n)=>view.setUint32(i,n,true);
  const u16=(i,n)=>view.setUint16(i,n,true);
  tag(0,"RIFF");u32(4,36+count*2);tag(8,"WAVEfmt ");u32(16,16);
  u16(20,1);u16(22,1);u32(24,rate);u32(28,rate*2);u16(32,2);u16(34,16);
  tag(36,"data");u32(40,count*2);
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  for (let i=0;i<count;i++) {
    let n=0;
    for(const channel of channels) n+=channel[i];
    view.setInt16(44+2*i,Math.round(32767*Math.max(-1,Math.min(1,n/channels.length))),true);
  }
  return new Blob([bytes],{type:"audio/wav"});
}

export function asBase64(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(",")[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
