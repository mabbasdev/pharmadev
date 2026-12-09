"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemeChoice = "light" | "dark" | "system";
const themeKey = "pharmadev-theme";
const colorsKey = "pharmadev-colors";
const defaultColors = { primary:"#003032", accent:"#C9F15A" };
const hex = /^#[0-9a-f]{6}$/i;

function contrast(color: string) {
  const [r,g,b] = color.slice(1).match(/../g)!.map(value => {
    const n = parseInt(value,16)/255;
    return n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b>.179 ? "#000000" : "#ffffff";
}

const ThemeContext = createContext({
  theme:"light" as "light"|"dark", choice:"light" as ThemeChoice, colors:defaultColors,
  toggleTheme:()=>{}, setChoice:(_choice:ThemeChoice)=>{void _choice;},
  setColors:(_colors:typeof defaultColors)=>{void _colors;},
});

export const useTheme = () => useContext(ThemeContext);

export default function ThemeProvider({children}:{children:ReactNode}) {
  const [theme,setTheme]=useState<"light"|"dark">("light");
  const [choice,setChoiceState]=useState<ThemeChoice>("light");
  const [colors,setColorsState]=useState(defaultColors);
  useEffect(()=>{
    const device=window.matchMedia("(prefers-color-scheme: dark)");
    function apply(){
      const saved=localStorage.getItem(themeKey)??localStorage.getItem("pharmaly-theme");
      const preference=saved==="dark"||saved==="system"?saved:"light";
      const next=preference==="dark"||(preference==="system"&&device.matches)?"dark":"light";
      setChoiceState(preference);setTheme(next);
      document.documentElement.classList.toggle("dark",next==="dark");
      let palette=defaultColors;
      try{
        const savedColors=JSON.parse(localStorage.getItem(colorsKey)??"null");
        if(savedColors&&hex.test(savedColors.primary)&&hex.test(savedColors.accent))palette=savedColors;
      }catch{}
      setColorsState(palette);
      const primary=next==="dark"?palette.accent:palette.primary;
      const style=document.documentElement.style;
      for(const [key,value] of Object.entries({
        "--primary":primary,"--primary-foreground":contrast(primary),"--accent":palette.accent,
        "--accent-foreground":contrast(palette.accent),"--sidebar-accent":palette.accent,
        "--sidebar-accent-foreground":contrast(palette.accent),
      }))style.setProperty(key,value);
    }
    apply();
    device.addEventListener("change",apply);
    window.addEventListener("storage",apply);
    window.addEventListener("pharmadev-appearance",apply);
    return ()=>{
      device.removeEventListener("change",apply);
      window.removeEventListener("storage",apply);
      window.removeEventListener("pharmadev-appearance",apply);
    };
  },[]);
  function setChoice(value:ThemeChoice){
    localStorage.setItem(themeKey,value);
    window.dispatchEvent(new Event("pharmadev-appearance"));
  }
  function setColors(value:typeof defaultColors){
    if(!hex.test(value.primary)||!hex.test(value.accent))return;
    localStorage.setItem(colorsKey,JSON.stringify(value));
    window.dispatchEvent(new Event("pharmadev-appearance"));
  }
  return <ThemeContext.Provider value={{theme,choice,colors,setChoice,setColors,toggleTheme:()=>setChoice(theme==="light"?"dark":"light")}}>{children}</ThemeContext.Provider>;
}
