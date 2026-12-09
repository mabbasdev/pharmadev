"use client";

import { Button } from "@/components/ui/button";
import { useTheme, type ThemeChoice } from "@/components/providers/ThemeProvider";

const themes:ThemeChoice[]=["light","dark","system"];
const presets=[
  {name:"Teal",primary:"#003032",accent:"#C9F15A"},{name:"Blue",primary:"#1E3A5F",accent:"#60A5FA"},
  {name:"Purple",primary:"#4C1D95",accent:"#A78BFA"},{name:"Green",primary:"#14532D",accent:"#4ADE80"},
];

export default function Appearance(){
  const {choice,colors,setChoice,setColors}=useTheme();
  return <main className="max-w-3xl space-y-5">
    <h1 className="text-2xl font-bold">Appearance</h1>
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Theme</h2>
      <div className="flex flex-wrap gap-2">{themes.map(theme=>
        <Button key={theme} className="capitalize" aria-pressed={choice===theme} variant={choice===theme?"default":"outline"} onClick={()=>setChoice(theme)}>{theme}</Button>)}</div>
    </section>
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Colors</h2>
      <div className="flex flex-wrap gap-2">{presets.map(({name,primary,accent})=>
        <Button key={name} variant="outline" onClick={()=>setColors({primary,accent})}><span className="size-4 rounded-full border" style={{backgroundColor:accent}}/>{name}</Button>)}</div>
      <div className="flex flex-wrap gap-6">
        {(["primary","accent"] as const).map(key=><label key={key} className="grid gap-2 text-sm capitalize">{key} color
          <input type="color" value={colors[key]} onChange={event=>setColors({...colors,[key]:event.target.value})}/></label>)}
      </div>
      <p className="text-sm text-muted-foreground">Changes apply immediately and are saved on this browser.</p>
    </section>
  </main>;
}
