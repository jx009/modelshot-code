// The original path, browser fake path, control codes and directional
// overrides must never become a public asset label or an object key.
function leaf(value) {
  if (typeof value!=='string') return '';
  const name=value.split(/[\\/]/u).at(-1).replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu,'').trim();
  return Array.from(name).slice(0,100).join('');
}
export const audioNameHeader=name=>({'X-Audio-Name':encodeURIComponent(leaf(name))});
export function audioDisplayName(encoded) {
  if (!encoded || encoded.length>1400) return '';
  try {return leaf(decodeURIComponent(encoded));} catch {return '';}
}
export function audioMetadata(profile) {
  if (!profile || !Number.isFinite(profile.duration) || profile.duration<=0 || profile.duration>1800) return {};
  const {duration,peaks}=profile;
  const valid=Array.isArray(peaks) && peaks.length===96 && peaks.every(n=>Number.isInteger(n) && n>=0 && n<=100);
  return {duration,name:leaf(profile.name),...(valid?{peaks}:{})};
}
