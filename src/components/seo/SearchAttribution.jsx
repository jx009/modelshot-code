"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { searchArrival } from "@/lib/seo/referrals";

const key="letai.search.origin";
function record(data) {
  return fetch("/api/search-arrival",{method:"POST",credentials:"same-origin",referrerPolicy:"no-referrer",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(data),keepalive:true}).catch(()=>null);
}

export default function SearchAttribution() {
  const {data}=useSession();
  const started=useRef(false), account=data?.user?.id;
  useEffect(()=>{
    if (started.current) return;
    started.current=true;
    if(navigator.doNotTrack==="1" || navigator.globalPrivacyControl) return;
    const nav=performance.getEntriesByType?.("navigation")[0];
    if(nav && nav.type!=="navigate") return;
    const entry=searchArrival(document.referrer,location.pathname,location.search);
    if (!entry) return;
    void record(entry);
    try {sessionStorage.setItem(key,JSON.stringify({...entry,at:Date.now()}));} catch {}
  },[]);
  useEffect(()=>{
    if(!account) return;
    try {
      const entry=JSON.parse(sessionStorage.getItem(key)||"null");
      if(!entry) return;
      sessionStorage.removeItem(key);
      if(!navigator.globalPrivacyControl && navigator.doNotTrack!=="1" && Date.now()-entry.at<1800000)
        void record({...entry,signup:true});
    } catch {}
  },[account]);
  return null;
}
