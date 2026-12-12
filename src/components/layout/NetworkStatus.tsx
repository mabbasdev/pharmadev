"use client";

import { useSyncExternalStore } from "react";

function subscribe(listener:()=>void){
  window.addEventListener("online",listener);
  window.addEventListener("offline",listener);
  return ()=>{
    window.removeEventListener("online",listener);
    window.removeEventListener("offline",listener);
  };
}

export function NetworkStatus(){
  const connected=useSyncExternalStore(subscribe,()=>navigator.onLine,()=>true);
  return <span role="status">{connected?"Local workstation":"Offline · Local workstation"}</span>;
}
