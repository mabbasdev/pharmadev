"use client";

import { useEffect, useRef } from "react";

export function useDebouncedCallback(callback:(query:string,status:string)=>void){
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  return (query:string,status:string,delay=220)=>{
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>callback(query,status),delay);
  };
}
