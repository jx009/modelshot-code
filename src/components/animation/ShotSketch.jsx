"use client";
import {compositionFor} from '@/lib/video/shot-composition';

// Sketch shapes are non-factual placement guides; never invent a date,
// geographic boundary or chart measurement not supplied by the script.
export default function ShotSketch({scene,index,history,palette}) {
  const [paper,ink,accent]=palette;
  const requested=compositionFor(scene);
  const layout=requested==='auto'?(history?['macro','timeline','route','compare','panorama']:['macro','process','cutaway','compare','panorama'])[index%5]:requested;
  const label=Array.from(scene?.title || '').slice(0,14).join('');
  const count=(n,draw)=>Array.from({length:n},(_,i)=>draw(i));
  const stroke={stroke:ink,strokeWidth:2,fill:'none',strokeLinecap:'round',strokeLinejoin:'round'};
  const pin=(x,y,i)=><g key={i} transform={`translate(${x} ${y})`}><circle r="11" fill={paper} stroke={ink} strokeWidth="2"/><circle r="5" fill={accent}/></g>;
  const face=(x,y,turn)=><g transform={`translate(${x} ${y}) scale(${turn} 1)`}>
    <circle cy="-12" r="29" fill={paper} stroke={ink} strokeWidth="2"/>
    <path d="M-27 -4Q-42 -44 0 -46Q29 -42 31 -21L6 -33L-6 -23L-12 -29Z" fill={ink}/>
    <circle cx="6" cy="-10" r="2.5" fill={ink}/><circle cx="20" cy="-10" r="2.5" fill={ink}/>
    <path d="M-38 52Q-37 13 -4 18Q29 15 36 52" fill={accent} stroke={ink} strokeWidth="2"/>
  </g>;
  return <svg viewBox="0 0 400 176" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
    <rect width="400" height="176" fill={paper}/>
    <g opacity=".11" stroke={ink}>{count(8,i=><path key={i} d={`M${25+i*50} 12v152`}/>)}{count(4,i=><path key={i} d={`M14 ${22+i*44}h372`}/>)}</g>
    <g {...stroke}>
      {layout==='timeline' && <><path d="M32 104H368l-12 -6m12 6l-12 6"/>{count(5,i=><g key={i} transform={`translate(${50+i*68} 104)`}>
        <path d={i%2?'M0 0v25h30':'M0 0v-40h30'}/>{pin(0,0,0)}<path d={i%2?'M5 34H30':'M5 -48H30'} stroke={accent} strokeWidth="5"/>
      </g>)}</>}
      {layout==='compare' && <>{count(3,i=><path key={i} d={`M28 96H72C115 96 96 ${52+i*44} 144 ${52+i*44}H${357-i*20}`} strokeWidth="7" stroke={i===1?accent:ink}/>)}<path d="M235 30V157" strokeDasharray="4 5"/>{count(3,i=>pin(235,52+i*44,i))}</>}
      {layout==='route' && <>{count(8,i=><path key={i} opacity=".32" d={`M-10 ${55+i*13}q78 -51 134 -8t112 -4 197 -4`}/>)}<path d="M38 141Q96 30 172 98T348 44" stroke={accent} strokeWidth="5"/>{pin(38,141,0)}{pin(172,98,1)}{pin(348,44,2)}</>}
      {layout==='cutaway' && <g transform="rotate(-12 200 92)"><path d="M55 97H355" strokeDasharray="6 8"/>{count(5,i=><g key={i} transform={`translate(${85+i*55} 96)`}><ellipse rx={13+i} ry={40+i*3} fill={i===2?accent:paper}/><ellipse rx="7" ry="24"/></g>)}</g>}
      {layout==='data' && <><path d="M41 43V145H360"/>{count(7,i=><rect key={i} x={65+i*40} y="72" width="22" height="73" rx="4" strokeDasharray="4 4"/>)}<path stroke={accent} d="M65 52H326l-12 -6m12 6l-12 6"/></>}
      {layout==='process' && <>{count(3,i=><g key={i} transform={`translate(${73+i*125} 98)`}><circle r="38" fill={paper}/><text fill={accent} stroke="none" x="0" y="9" fontSize="27" textAnchor="middle">{i+1}</text>{i!==2 && <path d="M45 0h35l-6 -6m6 6l-6 6"/>}</g>)}</>}
      {layout==='character' && <><path d="M233 8L171 168" strokeWidth="6"/>{face(112,99,1)}{face(282,108,-1)}<path d="M129 83Q180 52 259 91" strokeDasharray="5 5"/></>}
      {layout==='macro' && <><circle cx="259" cy="89" r="73"/><circle cx="259" cy="89" r="61" stroke={accent}/><rect x="236" y="66" width="46" height="46" rx="7"/><path d="M235 89H135L95 65H32M205 118H90M32 130H141"/></>}
      {layout==='panorama' && <><circle cx="285" cy="61" r="27" fill={accent} stroke="none"/>{count(4,i=><path key={i} d={`M-5 180V${85+i*15}L65 ${44+i*26}L155 ${106+i*15}L215 ${61+i*23}L310 ${94+i*16}L410 ${51+i*27}V180Z`} fill={ink} opacity={.15+i*.13}/>)}</>}
    </g>
    <text x="17" y="26" fontSize="15" fontWeight="600" fill={ink}>{label}</text>
  </svg>;
}
