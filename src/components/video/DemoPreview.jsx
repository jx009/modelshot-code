import {useId} from "react";

// 两幅图使用同一张画布。视频里的镜头、鼠标和点击光圈都以画布内的导出按钮为基准。
export default function DemoPreview({zh, live = false}) {
  const shade = useId();
  const label = live
    ? (zh ? "镜头放大，鼠标点击导出，按钮显示已导出" : "The view zooms in, the pointer clicks Export and the button changes to Saved")
    : (zh ? "海岸插画编辑器，右上角有导出按钮" : "A coastal illustration in an editor with Export in the top right");
  return <svg className="de-preview" viewBox="0 0 320 208" role="img" aria-label={label} focusable="false"
    fontFamily="system-ui, sans-serif" fontSize="14" fontWeight="600">
    <g className={live ? "de-camera" : undefined}>
      <rect width="320" height="208" fill="#12151d"/>
      <path fill="#242832" d="M0 0h320v44H0z"/>
      <path fill="#1d212b" d="M0 44h36v164H0z"/>
      <path fill="none" stroke="#363944" d="M0 43.5h320M35.5 44v164M57 13v18"/>
      <circle cx="14" cy="22" r="4" fill="#fb8978"/>
      <circle cx="27" cy="22" r="4" fill="#ffc371"/>
      <circle cx="40" cy="22" r="4" fill="#71c9a7"/>
      <text x="88" y="27" fill="#f5f5f7">{zh ? "日落海岸" : "Sunset coast"}</text>
      <g stroke="#c6cad4" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M193 21l5-5m-5 5 5 5m-5-5h10q7 0 7 7"/>
        <rect x="5" y="52" width="26" height="26" rx="6" fill="#414654" stroke="none"/>
        <path d="M12 58l14 7-6 1-2 6z" stroke="#fff" fill="#fff"/>
        <path d="M11 102l5-6 4 4 3-3 3 3M11 89h15v14H11zM12 124v-3h12v3m-6-3v14m-4 0h8M10 158l8-4 8 4-8 4zM10 163l8 4 8-4m-16 5 8 4 8-4"/>
      </g>
      <image href="/studio/demo-coast.svg" x="44" y="50" width="268" height="150.75"/>
      <g fill="#2a140a">
        <rect x="225" y="9" width="77" height="26" rx="7" fill="#ff8048"/>
        <path d="M243 15v9m-4-4 4 4 4-4m-10 5v3h12v-3" fill="none" stroke="#2a140a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        <text x="273" y="27" textAnchor="middle" fontSize={zh ? 14 : 12}>{zh ? "导出" : "Export"}</text>
      </g>
      {live && <>
        <rect x="221" y="5" width="85" height="34" rx="10" fill="none" stroke="#ff9a62" strokeWidth="1.6"/>
        <g className="de-exported" fill="#10352e">
          <rect x="225" y="9" width="77" height="26" rx="7" fill="#82e7bb"/>
          <path d="M232 22l4 4 7-8" fill="none" stroke="#10352e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
          <text x="272" y="27" textAnchor="middle" fontSize={zh ? 14 : 12}>{zh ? "已导出" : "Saved"}</text>
        </g>
        <g transform="translate(279 30)">
          <circle className="de-pulse" r="14" fill="none" stroke="#fff6dc" strokeWidth="2"/>
          <path className="de-pointer" d="M0 0l20 14-9 1 6 11-5 3-6-11-6 7z" fill="#fff" stroke="#15151d" strokeWidth="1.8" strokeLinejoin="round"/>
        </g>
      </>}
    </g>
    {live && <>
      <defs>
        <linearGradient id={shade} x2="0" y2="1">
          <stop stopColor="#070a12" stopOpacity="0"/>
          <stop offset="1" stopColor="#070a12" stopOpacity=".85"/>
        </linearGradient>
      </defs>
      <rect y="158" width="320" height="50" fill={`url(#${shade})`}/>
      <path d="M14 185h4v13h-4zm7 0h4v13h-4z" fill="#fff"/>
      <path d="M292 190v-5h5m4 0h5v5m0 3v5h-5m-4 0h-5v-5" stroke="#fff" strokeWidth="2" fill="none"/>
      <rect x="38" y="190" width="241" height="3" rx="1.5" fill="#fff" opacity=".45"/>
      <rect className="de-progress" x="38" y="190" width="241" height="3" rx="1.5" fill="#ff8051"/>
    </>}
  </svg>;
}
