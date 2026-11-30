"use client";

import { useState, useRef } from "react";
import { Plus, Search, Edit, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import ActionMenu from "@/components/ui/action-menu";

interface Category {
  id: string;
  name: string;
  description: string;
  medicineCount: number;
  image: string;
}

const defaultCategories: Category[] = [
  { id: "1", name: "Antibiotics", description: "Medicines used to treat bacterial infections", medicineCount: 45, image: "/img/categories/antibiotics.png" },
  { id: "2", name: "Analgesics", description: "Pain relief and anti-inflammatory medicines", medicineCount: 38, image: "/img/categories/analgesics.png" },
  { id: "3", name: "Cardiovascular", description: "Heart and blood pressure medications", medicineCount: 32, image: "/img/categories/cardiovascular.png" },
  { id: "4", name: "Diabetes", description: "Blood sugar management medications", medicineCount: 28, image: "/img/categories/diabetes.png" },
  { id: "5", name: "Respiratory", description: "Asthma and respiratory condition treatments", medicineCount: 24, image: "/img/categories/respiratory.png" },
  { id: "6", name: "Antihistamines", description: "Allergy and anti-histamine medicines", medicineCount: 22, image: "/img/categories/antihistamines.png" },
  { id: "7", name: "Gastrointestinal", description: "Digestive system and stomach medications", medicineCount: 30, image: "/img/categories/gastrointestinal.png" },
  { id: "8", name: "Vitamins", description: "Vitamins and dietary supplements", medicineCount: 35, image: "/img/categories/vitamins.png" },
  { id: "9", name: "Dermatology", description: "Skin care and dermatological treatments", medicineCount: 18, image: "/img/categories/dermatology.png" },
  { id: "10", name: "Neurology", description: "Brain and nervous system medications", medicineCount: 15, image: "/img/categories/neurology.png" },
];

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
        <p className="text-xs text-muted-foreground">Upload category icon (PNG, JPG, SVG)</p>
        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-background text-sm cursor-pointer hover:bg-muted transition-colors">
          <Upload className="h-4 w-4" />
          {existingImage || preview ? "Change Image" : "Choose Image"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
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

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>(defaultCategories);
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("name") as HTMLInputElement).value;
    const description = (form.elements.namedItem("description") as HTMLTextAreaElement).value;
    const newCategory: Category = {
      id: String(Date.now()),
      name,
      description,
      medicineCount: 0,
      image: addImagePreview || "/img/categories/all.png",
    };
    setCategories((prev) => [...prev, newCategory]);
    toast.success("Category created successfully!");
    setOpenAdd(false);
    setAddImagePreview(null);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("editName") as HTMLInputElement).value;
    const description = (form.elements.namedItem("editDescription") as HTMLTextAreaElement).value;
    setCategories((prev) => prev.map((c) =>
      c.id === editItem.id ? { ...c, name, description, image: editImagePreview || c.image } : c
    ));
    toast.success("Category updated!");
    setEditItem(null);
    setEditImagePreview(null);
  };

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
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search categories..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all" />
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
                  <h3 className="font-semibold text-foreground">{cat.name}</h3>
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
                <div><Label>Name</Label><Input name="editName" defaultValue={editItem.name} required /></div>
                <div><Label>Description</Label><Textarea name="editDescription" defaultValue={editItem.description} rows={3} required /></div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => { setEditItem(null); setEditImagePreview(null); }}>Cancel</Button>
                <Button type="submit">Update</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={() => setDeleteItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete Category</DialogTitle></DialogHeader>
          {deleteItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Are you sure you want to delete <span className="font-semibold text-foreground">{deleteItem.name}</span>? {deleteItem.medicineCount > 0 && `${deleteItem.medicineCount} medicines are in this category.`}</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteItem(null)}>Cancel</Button>
                <Button variant="destructive" onClick={() => { setCategories((prev) => prev.filter((c) => c.id !== deleteItem.id)); toast.success("Category deleted!"); setDeleteItem(null); }}>Delete</Button>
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
              <div className="sm:col-span-2"><Label htmlFor="name">Name</Label><Input id="name" placeholder="Category name" required /></div>
              <div className="sm:col-span-2"><Label htmlFor="description">Description</Label><Textarea id="description" placeholder="Category description" rows={3} /></div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setOpenAdd(false); setAddImagePreview(null); }}>Cancel</Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
