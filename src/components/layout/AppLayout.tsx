"use client";

import { useEffect, useRef, useState } from "react";
import WorkspaceSync from "./WorkspaceSync";
import AppSidebar from "./AppSidebar";
import AppHeader from "./AppHeader";
import MobileSidebar from "./MobileSidebar";

export type HeaderOperator = { name:string; title:string; email:string; photo:string|null; seller?:boolean };

export default function AppLayout({ children, operator }: { children: React.ReactNode; operator:HeaderOperator|null }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [collapsed,setCollapsed]=useState(false);
  const [preview,setPreview]=useState(false);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  function cancelClose() { if(timer.current)clearTimeout(timer.current); }
  function closeSoon() {cancelClose();timer.current=setTimeout(()=>setPreview(false),180);}
  function toggle(collapse:boolean) {
    cancelClose();setCollapsed(collapse);setPreview(false);localStorage.setItem("pharmadev-sidebar",collapse?"collapsed":"expanded");
  }
  useEffect(()=>{
    const task=requestAnimationFrame(()=>setCollapsed(localStorage.getItem("pharmadev-sidebar")==="collapsed"));
    return ()=>{cancelAnimationFrame(task);if(timer.current)clearTimeout(timer.current);};
  },[]);
  return (
    <div className="min-h-screen bg-soft-bg">
      <WorkspaceSync/>
      {/* Skip to content — accessibility & SEO */}
      <a href="#main-content" className="skip-link print:hidden">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      {(!collapsed||preview)&&<div className="hidden lg:block print:hidden"
        onPointerEnter={cancelClose} onPointerLeave={collapsed?closeSoon:undefined}
        onKeyDown={event=>{if(event.key==="Escape")setPreview(false);}}>
        <AppSidebar operator={operator} overlay={collapsed} onCollapse={()=>collapsed?setPreview(false):toggle(true)}/>
      </div>}

      {/* Mobile Sidebar */}
      <MobileSidebar
        operator={operator}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* Main Content */}
      <div className={`${collapsed?"":"lg:ml-64"} print:ml-0 min-h-screen transition-[margin] duration-200 motion-reduce:transition-none`}>
        <div className="contents print:hidden">
          <AppHeader operator={operator} onMobileMenuToggle={()=>setMobileMenuOpen(true)} collapsed={collapsed}
            onPreview={open=>{if(open){cancelClose();setPreview(true);}else closeSoon();}} onExpand={()=>toggle(false)}/>
        </div>
        <main id="main-content" data-dashboard-content className="p-3 sm:p-4 lg:p-6 xl:p-8 print:p-0" role="main">
          {children}
        </main>
      </div>
    </div>
  );
}
