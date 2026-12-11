"use client";

import { useCallback,useEffect,useState } from "react";
import { AlertTriangle,Bell,CheckCheck,Package,ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover,PopoverContent,PopoverTrigger } from "@/components/ui/popover";
import Link from "@/components/ui/feature-link";
import { openWorkspaceChannel } from "@/lib/workspace-sync";
import { cn } from "@/lib/utils";
import type { WorkspaceNotice } from "@/lib/inventory/notifications";

const icons={expiry:AlertTriangle,stock:Package,sale:ReceiptText,purchase:Package};
const endpoint="/api/workspace-notifications";
const noticeTime=new Intl.DateTimeFormat("en-PK",{timeZone:"Asia/Karachi",dateStyle:"medium",timeStyle:"short"});
const relativeTime=new Intl.RelativeTimeFormat("en");

function useWorkspaceNotices(initial?:WorkspaceNotice[]) {
  const [items,setItems]=useState(initial??[]);
  const [error,setError]=useState(false);
  const reload=useCallback(async(signal?:AbortSignal)=>{
    try{
      const response=await fetch(endpoint,{signal,cache:"no-store"});
      if(!response.ok)throw new Error("Unavailable");
      setItems(await response.json() as WorkspaceNotice[]);setError(false);
    }catch{if(!signal?.aborted)setError(true);}
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    const first=window.setTimeout(()=>void reload(controller.signal),0);
    const timer=window.setInterval(()=>{if(!document.hidden)void reload(controller.signal);},15000);
    const sync=()=>void reload(controller.signal);
    const channel=openWorkspaceChannel();
    if(channel)channel.onmessage=event=>{if(event.data==="workspace-changed"&&!document.hidden)sync();};
    window.addEventListener("pharmadev-notice-read",sync);
    return ()=>{channel?.close();controller.abort();window.clearTimeout(first);window.clearInterval(timer);window.removeEventListener("pharmadev-notice-read",sync);};
  },[reload]);
  async function mark(id?:string){
    try{
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(id?{id}:{})});
      if(!response.ok)throw new Error("Unavailable");
      const {updated}=await response.json() as {updated:string[]};
      const read=new Set(updated);setItems(current=>current.map(item=>read.has(item.id)?{...item,read:true}:item));
      window.dispatchEvent(new Event("pharmadev-notice-read"));
    }catch{setError(true);}
  }
  return {items,mark,error,reload};
}

function NoticeTime({postedAt}:{postedAt:string}){
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(timer);
  },[]);
  const elapsed=now===null?0:Math.max(0,Math.floor((now-Date.parse(postedAt))/1000));
  const unit=elapsed>=86400?"day":elapsed>=3600?"hour":elapsed>=60?"minute":"second";
  const count=Math.floor(elapsed/({day:86400,hour:3600,minute:60,second:1}[unit]));
  return <time dateTime={new Date(postedAt).toISOString()} className="mt-1 block text-xs text-muted-foreground">
    {noticeTime.format(new Date(postedAt))} PKT · {count<5&&unit==="second"?"Just now":relativeTime.format(-count,unit)}
  </time>;
}

function Notice({item,mark}:{item:WorkspaceNotice;mark:()=>void}) {
  const Icon=icons[item.kind];
  return <div className={cn("flex items-start gap-3 border-b p-3 last:border-b-0",!item.read&&"bg-primary/5")}>
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg",item.tone==="critical"?"bg-destructive/10 text-destructive":item.tone==="warning"?"bg-warning/10 text-warning":"bg-primary/10 text-primary")}><Icon className="size-4"/></span>
    <div className="min-w-0 flex-1"><Link href={item.href} className="text-sm font-semibold hover:underline">{item.title}</Link>
      <p className="mt-0.5 break-words text-xs text-muted-foreground">{item.message}</p>{item.postedAt&&<NoticeTime postedAt={item.postedAt}/>}</div>
    {!item.read&&<button type="button" className="mt-1 rounded-md p-1 text-primary hover:bg-muted" onClick={mark} aria-label={`Mark ${item.title} as read`}><CheckCheck className="size-4"/></button>}
  </div>;
}
export function NotificationBell() {
  const {items,mark,error,reload}=useWorkspaceNotices();
  const unread=items.filter(item=>!item.read);
  return <Popover onOpenChange={open=>{if(open)void reload();}}>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={unread.length?`Notifications, ${unread.length} unread`:"Notifications"} className="relative text-foreground dark:text-foreground">
      <Bell className="size-5"/>{unread.length>0&&<span className="absolute right-1 top-1 size-2 rounded-full bg-destructive"/>}
    </Button></PopoverTrigger>
    <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border bg-card p-0 text-foreground shadow-xl">
      <div className="flex items-center justify-between gap-2 border-b p-3"><div><p className="font-semibold">Notifications</p><p className="text-xs text-muted-foreground">{unread.length} unread</p></div>
        {unread.length>0&&<Button size="sm" variant="ghost" onClick={()=>void mark()}>Mark all read</Button>}</div>
      <div className="max-h-80 overflow-y-auto">
        {error&&<p role="status" className="p-3 text-xs text-muted-foreground">Could not refresh notifications.</p>}
        {!items.length&&!error&&<p className="p-4 text-sm text-muted-foreground">You’re caught up.</p>}
        {(unread.length?unread:items).slice(0,6).map(item=><Notice key={item.id} item={item} mark={()=>void mark(item.id)}/>)}
      </div>
      <Link href="/notifications" className="block border-t px-4 py-3 text-center text-sm font-medium text-primary hover:bg-muted">View all notifications</Link>
    </PopoverContent>
  </Popover>;
}

export function NotificationsFeed({initial,salesOnly=false}:{initial:WorkspaceNotice[];salesOnly?:boolean}) {
  const {items,mark,error}=useWorkspaceNotices(initial);
  const [filter,setFilter]=useState("all");
  const visible=items.filter(item=>filter==="all"||(filter==="unread"?!item.read:item.kind===filter));
  return <div className="space-y-4">
    <div className="flex flex-wrap justify-between gap-2">
      <div className="flex flex-wrap gap-2">{[["all","All"],["unread","Unread"],["expiry","Expiry"],["stock","Stock"],["sale","Sales"],["purchase","Purchases"]].filter(([key])=>!salesOnly||["all","unread","sale"].includes(key)).map(([key,label])=>
        <Button key={key} size="sm" variant={filter===key?"default":"outline"} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</Button>)}</div>
      <Button variant="outline" onClick={()=>void mark()} disabled={items.every(item=>item.read)}><CheckCheck/>Mark all read</Button>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">Could not update notifications.</p>}
    <section className="rounded-xl border bg-card">{visible.length?visible.map(item=><Notice key={item.id} item={item} mark={()=>void mark(item.id)}/>):
      <p className="p-6 text-center text-sm text-muted-foreground">No matching notifications.</p>}</section>
  </div>;
}
