"use client";

import { useState } from "react";
import { Plus, Search, Edit, Trash2, Boxes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import ActionMenu from "@/components/ui/action-menu";

const demoUnits = [
  { id: "1", name: "Tablets", shortName: "tab", description: "Solid oral dosage form", medicineCount: 120 },
  { id: "2", name: "Capsules", shortName: "cap", description: "Solid oral dosage in capsules", medicineCount: 85 },
  { id: "3", name: "ml", shortName: "ml", description: "Milliliters for liquid medicines", medicineCount: 65 },
  { id: "4", name: "Inhalers", shortName: "inh", description: "Inhalation devices", medicineCount: 18 },
  { id: "5", name: "Tubes", shortName: "tube", description: "Topical preparations", medicineCount: 22 },
  { id: "6", name: "Sachets", shortName: "sachet", description: "Powder or granule sachets", medicineCount: 15 },
  { id: "7", name: "Bottles", shortName: "btl", description: "Liquid formulations in bottles", medicineCount: 28 },
  { id: "8", name: "Injections", shortName: "inj", description: "Injectable preparations", medicineCount: 35 },
];

export default function UnitsPage() {
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openAdd, setOpenAdd] = useState(false);
  const [editItem, setEditItem] = useState<typeof demoUnits[0] | null>(null);
  const [deleteItem, setDeleteItem] = useState<typeof demoUnits[0] | null>(null);

  const filtered = demoUnits.filter((u) =>
    u.name.toLowerCase().includes(search.toLowerCase()) || u.shortName.toLowerCase().includes(search.toLowerCase())
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Unit created successfully!");
    setOpenAdd(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Units</h1>
          <p className="text-muted-foreground mt-1">Manage measurement units ({filtered.length} units)</p>
        </div>
        <Button onClick={() => setOpenAdd(true)}><Plus className="h-4 w-4 mr-2" /> Add Unit</Button>
      </div>

      <div className="bg-card rounded-xl border border-border p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search units..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((unit) => (
          <div key={unit.id} className="bg-card rounded-xl border border-border p-5 hover:shadow-sm transition-shadow">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-accent/15 flex items-center justify-center"><Boxes className="h-5 w-5 text-accent-foreground" /></div>
                <div><h3 className="font-semibold text-foreground">{unit.name}</h3><p className="text-xs text-muted-foreground font-mono">({unit.shortName})</p></div>
              </div>
              <ActionMenu activeMenu={openMenu} menuId={unit.id} setActiveMenu={setOpenMenu} items={[
                { label: "Edit", icon: Edit, onClick: () => setEditItem(unit) },
                { label: "Delete", icon: Trash2, onClick: () => setDeleteItem(unit), destructive: true },
              ]} />
            </div>
            <p className="text-sm text-muted-foreground mt-3">{unit.description}</p>
            <p className="text-xs text-muted-foreground mt-2">{unit.medicineCount} medicines using this unit</p>
          </div>
        ))}
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Unit</DialogTitle></DialogHeader>
          {editItem && (
            <form onSubmit={(e) => { e.preventDefault(); toast.success("Unit updated!"); setEditItem(null); }}>
              <div className="space-y-4 py-4">
                <div><Label>Unit Name</Label><Input defaultValue={editItem.name} required /></div>
                <div><Label>Short Name</Label><Input defaultValue={editItem.shortName} required /></div>
                <div><Label>Description</Label><Textarea defaultValue={editItem.description} rows={3} required /></div>
              </div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setEditItem(null)}>Cancel</Button><Button type="submit">Update</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={() => setDeleteItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete Unit</DialogTitle></DialogHeader>
          {deleteItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Are you sure you want to delete <span className="font-semibold text-foreground">{deleteItem.name}</span>? {deleteItem.medicineCount > 0 && `${deleteItem.medicineCount} medicines use this unit.`}</p>
              <DialogFooter><Button variant="outline" onClick={() => setDeleteItem(null)}>Cancel</Button><Button variant="destructive" onClick={() => { toast.success("Unit deleted!"); setDeleteItem(null); }}>Delete</Button></DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Dialog */}
      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Unit</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><Label htmlFor="unitName">Unit Name</Label><Input id="unitName" placeholder="Unit name" required /></div>
              <div><Label htmlFor="shortName">Short Name</Label><Input id="shortName" placeholder="Short name" required /></div>
              <div className="sm:col-span-2"><Label htmlFor="description">Description</Label><Textarea id="description" placeholder="Unit description" rows={3} /></div>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>Cancel</Button><Button type="submit">Save</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
