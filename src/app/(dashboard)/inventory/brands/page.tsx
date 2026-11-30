"use client";

import { useState } from "react";
import { Plus, Search, Edit, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import ActionMenu from "@/components/ui/action-menu";

interface Brand {
  id: string;
  name: string;
  manufacturer: string;
  description: string;
  medicineCount: number;
  image: string;
}

const defaultBrands: Brand[] = [
  { id: "1", name: "PharmaCorp", manufacturer: "PharmaCorp International", description: "Leading pharmaceutical manufacturer specializing in antibiotics and cardiovascular medications", medicineCount: 85, image: "/img/brands/pharmacorp.png" },
  { id: "2", name: "HealthFirst", manufacturer: "HealthFirst Laboratories", description: "Trusted producer of over-the-counter and prescription medications", medicineCount: 72, image: "/img/brands/healthfirst.png" },
  { id: "3", name: "MediCare", manufacturer: "MediCare Pharmaceuticals", description: "Specialized in gastrointestinal and antihistamine medications", medicineCount: 58, image: "/img/brands/medicare.png" },
  { id: "4", name: "GlobalMed", manufacturer: "GlobalMed Distribution", description: "International pharmaceutical company with diverse product range", medicineCount: 64, image: "/img/brands/globalmed.png" },
  { id: "5", name: "NutriPharm", manufacturer: "NutriPharm Supplements", description: "Premium vitamins and dietary supplements manufacturer", medicineCount: 45, image: "/img/brands/nutripharm.png" },
  { id: "6", name: "BioGenix", manufacturer: "BioGenix Laboratories", description: "Innovative biotechnology-based pharmaceutical products", medicineCount: 32, image: "/img/brands/biogenix.png" },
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
        <p className="text-xs text-muted-foreground">Upload brand logo (PNG, JPG, SVG)</p>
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

export default function BrandsPage() {
  const [brands, setBrands] = useState<Brand[]>(defaultBrands);
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openAdd, setOpenAdd] = useState(false);
  const [editItem, setEditItem] = useState<Brand | null>(null);
  const [deleteItem, setDeleteItem] = useState<Brand | null>(null);
  const [addImagePreview, setAddImagePreview] = useState<string | null>(null);
  const [editImagePreview, setEditImagePreview] = useState<string | null>(null);

  const filtered = brands.filter((b) =>
    b.name.toLowerCase().includes(search.toLowerCase()) || b.manufacturer.toLowerCase().includes(search.toLowerCase())
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("brandName") as HTMLInputElement).value;
    const manufacturer = (form.elements.namedItem("manufacturer") as HTMLInputElement).value;
    const description = (form.elements.namedItem("description") as HTMLTextAreaElement).value;
    const newBrand: Brand = {
      id: String(Date.now()),
      name,
      manufacturer,
      description,
      medicineCount: 0,
      image: addImagePreview || "/img/brands/pharmacorp.png",
    };
    setBrands((prev) => [...prev, newBrand]);
    toast.success("Brand created successfully!");
    setOpenAdd(false);
    setAddImagePreview(null);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    const form = e.target as HTMLFormElement;
    const name = (form.elements.namedItem("editName") as HTMLInputElement).value;
    const manufacturer = (form.elements.namedItem("editManufacturer") as HTMLInputElement).value;
    const description = (form.elements.namedItem("editDescription") as HTMLTextAreaElement).value;
    setBrands((prev) => prev.map((b) =>
      b.id === editItem.id ? { ...b, name, manufacturer, description, image: editImagePreview || b.image } : b
    ));
    toast.success("Brand updated!");
    setEditItem(null);
    setEditImagePreview(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Brands</h1>
          <p className="text-muted-foreground mt-1">Manage medicine brands ({filtered.length} brands)</p>
        </div>
        <Button onClick={() => setOpenAdd(true)}><Plus className="h-4 w-4 mr-2" /> Add Brand</Button>
      </div>

      <div className="bg-card rounded-xl border border-border p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search brands..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all" />
        </div>
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-border">
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Brand</th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3 hidden md:table-cell">Manufacturer</th>
              <th className="text-center text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Medicines</th>
              <th className="text-right text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-border">
              {filtered.map((brand) => (
                <tr key={brand.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-muted shrink-0">
                        <img src={brand.image} alt={brand.name} className="w-full h-full object-cover" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{brand.name}</p>
                        <p className="text-xs text-muted-foreground md:hidden">{brand.manufacturer}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 hidden md:table-cell"><span className="text-sm text-foreground">{brand.manufacturer}</span></td>
                  <td className="px-5 py-3.5 text-center"><span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">{brand.medicineCount}</span></td>
                  <td className="px-5 py-3.5 text-right">
                    <ActionMenu activeMenu={openMenu} menuId={brand.id} setActiveMenu={setOpenMenu} items={[
                      { label: "Edit", icon: Edit, onClick: () => { setEditItem(brand); setEditImagePreview(null); } },
                      { label: "Delete", icon: Trash2, onClick: () => setDeleteItem(brand), destructive: true },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(open) => { if (!open) { setEditItem(null); setEditImagePreview(null); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Brand</DialogTitle></DialogHeader>
          {editItem && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <ImageUpload label="Brand Logo" preview={editImagePreview} setPreview={setEditImagePreview} existingImage={editItem.image} />
              <div className="space-y-4">
                <div><Label>Brand Name</Label><Input name="editName" defaultValue={editItem.name} required /></div>
                <div><Label>Manufacturer</Label><Input name="editManufacturer" defaultValue={editItem.manufacturer} required /></div>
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
          <DialogHeader><DialogTitle>Delete Brand</DialogTitle></DialogHeader>
          {deleteItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Are you sure you want to delete <span className="font-semibold text-foreground">{deleteItem.name}</span>?</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteItem(null)}>Cancel</Button>
                <Button variant="destructive" onClick={() => { setBrands((prev) => prev.filter((b) => b.id !== deleteItem.id)); toast.success("Brand deleted!"); setDeleteItem(null); }}>Delete</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Dialog */}
      <Dialog open={openAdd} onOpenChange={(open) => { if (!open) { setOpenAdd(false); setAddImagePreview(null); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Brand</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <ImageUpload label="Brand Logo" preview={addImagePreview} setPreview={setAddImagePreview} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><Label htmlFor="brandName">Brand Name</Label><Input id="brandName" placeholder="Brand name" required /></div>
              <div><Label htmlFor="manufacturer">Manufacturer</Label><Input id="manufacturer" placeholder="Manufacturer" required /></div>
              <div className="sm:col-span-2"><Label htmlFor="description">Description</Label><Textarea id="description" placeholder="Brand description" rows={3} /></div>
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
