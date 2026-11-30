"use client";

import { useState } from "react";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ActionMenu from "@/components/ui/action-menu";
import { Search, Plus, Eye, Edit, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";

interface Supplier {
  id: string;
  name: string;
  company: string;
  contactPerson: string;
  phone: string;
  email: string;
  city: string;
  balance: number;
  status: string;
}

const demoSuppliers: Supplier[] = [
  { id: "1", name: "PharmaCorp Distribution", company: "PharmaCorp International", contactPerson: "Ahmad Hassan", phone: "+1-555-0101", email: "ahmad@pharmacorp.com", city: "New York", balance: 2500.00, status: "active" },
  { id: "2", name: "GlobalMed Supply", company: "GlobalMed Inc.", contactPerson: "Lisa Chen", phone: "+1-555-0102", email: "lisa@globalmed.com", city: "Los Angeles", balance: 1200.50, status: "active" },
  { id: "3", name: "HealthFirst Pharmacy", company: "HealthFirst Labs", contactPerson: "Mark Johnson", phone: "+1-555-0103", email: "mark@healthfirst.com", city: "Chicago", balance: 0, status: "active" },
  { id: "4", name: "MediCare Distributors", company: "MediCare Pharmaceuticals", contactPerson: "Sarah Williams", phone: "+1-555-0104", email: "sarah@medicare.com", city: "Houston", balance: 3400.00, status: "active" },
  { id: "5", name: "BioGenix Labs", company: "BioGenix Corporation", contactPerson: "David Kim", phone: "+1-555-0105", email: "david@biogenix.com", city: "San Francisco", balance: 800.00, status: "active" },
  { id: "6", name: "NutriPharm Supplies", company: "NutriPharm International", contactPerson: "Emma Brown", phone: "+1-555-0106", email: "emma@nutrapharm.com", city: "Miami", balance: 150.00, status: "inactive" },
];

export default function SuppliersPage() {
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openAdd, setOpenAdd] = useState(false);
  const [viewItem, setViewItem] = useState<Supplier | null>(null);
  const [editItem, setEditItem] = useState<Supplier | null>(null);
  const [deleteItem, setDeleteItem] = useState<Supplier | null>(null);

  const filtered = demoSuppliers.filter((s) =>
    s.name.toLowerCase().includes(search.toLowerCase()) || s.contactPerson.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Suppliers</h1>
          <p className="text-muted-foreground mt-1">Manage supplier directory ({filtered.length} suppliers)</p>
        </div>
        <Button onClick={() => setOpenAdd(true)}><Plus className="h-4 w-4 mr-2" /> Add Supplier</Button>
      </div>

      <div className="bg-card rounded-xl border border-border p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input type="text" placeholder="Search suppliers..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((supplier) => (
          <div key={supplier.id} className="bg-card rounded-xl border border-border p-5 hover:shadow-sm transition-shadow">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center"><Truck className="h-5 w-5 text-primary" /></div>
                <div><h3 className="font-semibold text-foreground">{supplier.name}</h3><p className="text-xs text-muted-foreground">{supplier.contactPerson}</p></div>
              </div>
              <ActionMenu activeMenu={openMenu} menuId={supplier.id} setActiveMenu={setOpenMenu} items={[
                { label: "View", icon: Eye, onClick: () => setViewItem(supplier) },
                { label: "Edit", icon: Edit, onClick: () => setEditItem(supplier) },
                { label: "Delete", icon: Trash2, onClick: () => setDeleteItem(supplier), destructive: true },
              ]} />
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Phone</span><span className="text-foreground">{supplier.phone}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Email</span><span className="text-foreground truncate ml-4">{supplier.email}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">City</span><span className="text-foreground">{supplier.city}</span></div>
              <div className="flex justify-between border-t border-border pt-2"><span className="text-muted-foreground">Balance</span><span className="font-semibold text-foreground">{formatCurrency(supplier.balance)}</span></div>
            </div>
          </div>
        ))}
      </div>

      {/* View Dialog */}
      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Supplier Details</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-4">
              <div className="flex items-center gap-3"><div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center"><Truck className="h-6 w-6 text-primary" /></div><div><p className="text-lg font-semibold">{viewItem.name}</p><p className="text-sm text-muted-foreground">{viewItem.company}</p></div></div>
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-xs text-muted-foreground">Contact Person</p><p className="text-sm font-medium">{viewItem.contactPerson}</p></div>
                <div><p className="text-xs text-muted-foreground">Phone</p><p className="text-sm font-medium">{viewItem.phone}</p></div>
                <div><p className="text-xs text-muted-foreground">Email</p><p className="text-sm font-medium">{viewItem.email}</p></div>
                <div><p className="text-xs text-muted-foreground">City</p><p className="text-sm font-medium">{viewItem.city}</p></div>
                <div><p className="text-xs text-muted-foreground">Balance</p><p className="text-sm font-semibold">{formatCurrency(viewItem.balance)}</p></div>
                <div><p className="text-xs text-muted-foreground">Status</p><p className="text-sm font-medium capitalize">{viewItem.status}</p></div>
              </div>
              <DialogFooter><Button variant="outline" onClick={() => setViewItem(null)}>Close</Button></DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Supplier</DialogTitle></DialogHeader>
          {editItem && (
            <form onSubmit={(e) => { e.preventDefault(); toast.success("Supplier updated!"); setEditItem(null); }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
                <div className="space-y-2"><Label>Name</Label><Input defaultValue={editItem.name} required /></div>
                <div className="space-y-2"><Label>Company</Label><Input defaultValue={editItem.company} required /></div>
                <div className="space-y-2"><Label>Contact Person</Label><Input defaultValue={editItem.contactPerson} required /></div>
                <div className="space-y-2"><Label>Phone</Label><Input defaultValue={editItem.phone} required /></div>
                <div className="space-y-2"><Label>Email</Label><Input type="email" defaultValue={editItem.email} required /></div>
                <div className="space-y-2"><Label>City</Label><Input defaultValue={editItem.city} required /></div>
              </div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setEditItem(null)}>Cancel</Button><Button type="submit">Update</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={() => setDeleteItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete Supplier</DialogTitle></DialogHeader>
          {deleteItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Are you sure you want to delete <span className="font-semibold text-foreground">{deleteItem.name}</span>?</p>
              <DialogFooter><Button variant="outline" onClick={() => setDeleteItem(null)}>Cancel</Button><Button variant="destructive" onClick={() => { toast.success("Supplier deleted!"); setDeleteItem(null); }}>Delete</Button></DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Dialog */}
      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader><DialogTitle>Add Supplier</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); toast.success("Supplier created successfully!"); setOpenAdd(false); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
              <div className="space-y-2"><Label htmlFor="name">Supplier Name</Label><Input id="name" placeholder="Enter supplier name" /></div>
              <div className="space-y-2"><Label htmlFor="company">Company</Label><Input id="company" placeholder="Enter company name" /></div>
              <div className="space-y-2"><Label htmlFor="contactPerson">Contact Person</Label><Input id="contactPerson" placeholder="Enter contact person" /></div>
              <div className="space-y-2"><Label htmlFor="phone">Phone</Label><Input id="phone" placeholder="Enter phone number" /></div>
              <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" placeholder="Enter email address" /></div>
              <div className="space-y-2"><Label htmlFor="city">City</Label><Input id="city" placeholder="Enter city" /></div>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>Cancel</Button><Button type="submit">Save</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
