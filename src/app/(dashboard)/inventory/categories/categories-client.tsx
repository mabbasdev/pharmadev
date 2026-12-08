"use client";

import { SearchInput } from "@/components/ui/search-input";
import Link from "@/components/ui/feature-link";
import { publishWorkspaceChange } from "@/lib/workspace-sync";
import { useRouter } from "next/navigation";
import { mutateCategory } from "./actions";
import { useState, useTransition } from "react";
import { Plus, Edit, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import ActionMenu from "@/components/ui/action-menu";

export interface Category {
  id: string;
  name: string;
  description: string;
  medicineCount: number;
  image: string;
}

function ImageUpload({ label, preview, setPreview, existingImage }: { label: string; preview: string | null; setPreview: (v: string | null) => void; existingImage?: string }) {
  return (
    <div className="flex items-start gap-4">
      <div className="w-20 h-20 rounded-xl border-2 border-dashed border-border bg-muted/50 flex items-center justify-center overflow-hidden shrink-0">
        {preview ? (
          <div className="relative w-full h-full">
            <img src={preview} alt="Preview" className="w-full h-full object-cover" />
            <button type="button" onClick={() => setPreview(null)} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-destructive text-white flex items-center justify-center hover:bg-destructive/80">
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : existingImage ? (
          <div className="relative w-full h-full">
            <img src={existingImage} alt="Current" className="w-full h-full object-cover" />
          </div>
        ) : (
          <Upload className="h-7 w-7 text-muted-foreground/50" />
        )}
      </div>
      <div className="flex-1 space-y-1.5">
        <Label>{label}</Label>
        <p className="text-xs text-muted-foreground">Upload category icon (PNG, JPG, WebP · up to 250 KB)</p>
        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-background text-sm cursor-pointer hover:bg-muted transition-colors">
          <Upload className="h-4 w-4" />
          {existingImage || preview ? "Change Image" : "Choose Image"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              if(file.size>250000||!["image/png","image/jpeg","image/webp"].includes(file.type)){
                toast.error("Choose a PNG, JPG or WebP image under 250 KB.");e.target.value="";return;
              }
              const reader = new FileReader();
              reader.onloadend = () => setPreview(reader.result as string);
              reader.readAsDataURL(file);
            }
          }} />
        </label>
      </div>
    </div>
  );
}

export default function CategoriesClient({categories}:{categories:Category[]}) {
  const router=useRouter();
  const [pending,start]=useTransition();
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openAdd, setOpenAdd] = useState(false);
  const [editItem, setEditItem] = useState<Category | null>(null);
  const [deleteItem, setDeleteItem] = useState<Category | null>(null);
  const [addImagePreview, setAddImagePreview] = useState<string | null>(null);
  const [editImagePreview, setEditImagePreview] = useState<string | null>(null);

  const filtered = categories.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()) || c.description.toLowerCase().includes(search.toLowerCase())
  );

  function save(raw:Parameters<typeof mutateCategory>[0],success:string,close:()=>void) {
    start(async()=>{
      try {
        const error=await mutateCategory(raw);
        if(error){toast.error(error);return;}
        toast.success(success);publishWorkspaceChange();close();router.refresh();
      }catch{toast.error("Category could not be saved.");}
    });
  }

  function handleSubmit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    save({operation:"create",name:data.get("name"),description:data.get("description"),image:addImagePreview},
      "Category created successfully!",()=>{setOpenAdd(false);setAddImagePreview(null);});
  }

  function handleEditSubmit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!editItem)return;
    const data=new FormData(event.currentTarget);
    save({operation:"update",id:editItem.id,name:data.get("editName"),description:data.get("editDescription"),image:editImagePreview},
      "Category updated!",()=>{setEditItem(null);setEditImagePreview(null);});
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Categories</h1>
          <p className="text-muted-foreground mt-1">Organize medicines into categories ({filtered.length} categories)</p>
        </div>
        <Button onClick={() => setOpenAdd(true)}><Plus className="h-4 w-4 mr-2" /> Add Category</Button>
      </div>

      <div className="bg-card rounded-xl border border-border p-4">
        <div className="relative">
          <SearchInput placeholder="Search categories..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((cat) => (
          <div key={cat.id} className="bg-card rounded-xl border border-border p-5 hover:shadow-sm transition-shadow">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl overflow-hidden bg-muted shrink-0">
                  <img src={cat.image} alt={cat.name} className="w-full h-full object-cover" />
                </div>
                <div>
                  <h3 className="font-semibold"><Link className="text-foreground hover:text-primary hover:underline" href={`/inventory/categories?category=${cat.id}`}>{cat.name}</Link></h3>
                  <p className="text-xs text-muted-foreground">{cat.medicineCount} medicines</p>
                </div>
              </div>
              <ActionMenu activeMenu={openMenu} menuId={cat.id} setActiveMenu={setOpenMenu} items={[
                { label: "Edit", icon: Edit, onClick: () => { setEditItem(cat); setEditImagePreview(null); } },
                { label: "Delete", icon: Trash2, onClick: () => setDeleteItem(cat), destructive: true },
              ]} />
            </div>
            <p className="text-sm text-muted-foreground mt-3">{cat.description}</p>
          </div>
        ))}
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(open) => { if (!open) { setEditItem(null); setEditImagePreview(null); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Category</DialogTitle></DialogHeader>
          {editItem && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <ImageUpload label="Category Image" preview={editImagePreview} setPreview={setEditImagePreview} existingImage={editItem.image} />
              <div className="space-y-4">
                <div><Label>Name</Label><Input name="editName" maxLength={120} defaultValue={editItem.name} required /></div>
                <div><Label>Description</Label><Textarea name="editDescription" maxLength={500} defaultValue={editItem.description} rows={3} required /></div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => { setEditItem(null); setEditImagePreview(null); }}>Cancel</Button>
                <Button type="submit" disabled={pending}>Update</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={open=>{if(!open)setDeleteItem(null);}}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete Category</DialogTitle></DialogHeader>
          {deleteItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Are you sure you want to delete <span className="font-semibold text-foreground">{deleteItem.name}</span>? {deleteItem.medicineCount > 0 && `${deleteItem.medicineCount} medicines are in this category.`}</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteItem(null)}>Cancel</Button>
                <Button variant="destructive" disabled={pending} onClick={()=>save({operation:"delete",id:deleteItem.id},"Category deleted!",()=>setDeleteItem(null))}>Delete</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Dialog */}
      <Dialog open={openAdd} onOpenChange={(open) => { if (!open) { setOpenAdd(false); setAddImagePreview(null); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Category</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <ImageUpload label="Category Image" preview={addImagePreview} setPreview={setAddImagePreview} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><Label htmlFor="name">Name</Label><Input id="name" name="name" maxLength={120} placeholder="Category name" required /></div>
              <div className="sm:col-span-2"><Label htmlFor="description">Description</Label><Textarea id="description" name="description" maxLength={500} placeholder="Category description" rows={3} /></div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setOpenAdd(false); setAddImagePreview(null); }}>Cancel</Button>
              <Button type="submit" disabled={pending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
