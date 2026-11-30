"use client";

import { useState } from "react";
import { cn, formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import ActionMenu from "@/components/ui/action-menu";
import {
  Plus,
  Search,
  Download,
  Eye,
  Edit,
  Trash2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";

interface Medicine {
  id: string;
  name: string;
  genericName: string;
  sku: string;
  barcode: string;
  category: string;
  brand: string;
  currentStock: number;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  status: "active" | "inactive";
  requiresPrescription: boolean;
  image: string;
}

const demoMedicines: Medicine[] = [
  { id: "1", name: "Amoxicillin 500mg", genericName: "Amoxicillin", sku: "MED-001", barcode: "8901234567890", category: "Antibiotics", brand: "PharmaCorp", currentStock: 156, unit: "capsules", purchasePrice: 8.50, sellingPrice: 12.99, status: "active", requiresPrescription: true, image: "/img/products/amoxicillin.png" },
  { id: "2", name: "Paracetamol 500mg", genericName: "Acetaminophen", sku: "MED-002", barcode: "8901234567891", category: "Analgesics", brand: "HealthFirst", currentStock: 420, unit: "tablets", purchasePrice: 3.20, sellingPrice: 5.99, status: "active", requiresPrescription: false, image: "/img/products/paracetamol.png" },
  { id: "3", name: "Omeprazole 20mg", genericName: "Omeprazole", sku: "MED-003", barcode: "8901234567892", category: "Gastrointestinal", brand: "MediCare", currentStock: 89, unit: "capsules", purchasePrice: 12.00, sellingPrice: 18.50, status: "active", requiresPrescription: false, image: "/img/products/omeprazole.png" },
  { id: "4", name: "Metformin 500mg", genericName: "Metformin HCl", sku: "MED-004", barcode: "8901234567893", category: "Diabetes", brand: "PharmaCorp", currentStock: 45, unit: "tablets", purchasePrice: 10.00, sellingPrice: 15.99, status: "active", requiresPrescription: true, image: "/img/products/metformin.png" },
  { id: "5", name: "Amlodipine 5mg", genericName: "Amlodipine Besylate", sku: "MED-005", barcode: "8901234567894", category: "Cardiovascular", brand: "HealthFirst", currentStock: 78, unit: "tablets", purchasePrice: 12.50, sellingPrice: 19.99, status: "active", requiresPrescription: true, image: "/img/products/amlodipine.png" },
  { id: "6", name: "Cetirizine 10mg", genericName: "Cetirizine HCl", sku: "MED-006", barcode: "8901234567895", category: "Antihistamines", brand: "MediCare", currentStock: 210, unit: "tablets", purchasePrice: 4.50, sellingPrice: 7.99, status: "active", requiresPrescription: false, image: "/img/products/cetirizine.png" },
  { id: "7", name: "Salbutamol Inhaler", genericName: "Salbutamol", sku: "MED-007", barcode: "8901234567896", category: "Respiratory", brand: "GlobalMed", currentStock: 34, unit: "inhalers", purchasePrice: 25.00, sellingPrice: 38.99, status: "active", requiresPrescription: true, image: "/img/products/salbutamol.png" },
  { id: "8", name: "Vitamin D3 1000IU", genericName: "Cholecalciferol", sku: "MED-008", barcode: "8901234567897", category: "Vitamins", brand: "NutriPharm", currentStock: 167, unit: "capsules", purchasePrice: 6.00, sellingPrice: 9.99, status: "active", requiresPrescription: false, image: "/img/products/vitamin-d.png" },
  { id: "9", name: "Ciprofloxacin 500mg", genericName: "Ciprofloxacin", sku: "MED-009", barcode: "8901234567898", category: "Antibiotics", brand: "PharmaCorp", currentStock: 0, unit: "tablets", purchasePrice: 9.50, sellingPrice: 14.99, status: "inactive", requiresPrescription: true, image: "/img/products/ciprofloxacin.png" },
  { id: "10", name: "Ibuprofen 400mg", genericName: "Ibuprofen", sku: "MED-010", barcode: "8901234567899", category: "Analgesics", brand: "HealthFirst", currentStock: 67, unit: "tablets", purchasePrice: 4.00, sellingPrice: 6.99, status: "active", requiresPrescription: false, image: "/img/products/ibuprofen.png" },
  { id: "11", name: "Losartan 50mg", genericName: "Losartan Potassium", sku: "MED-011", barcode: "8901234567900", category: "Cardiovascular", brand: "PharmaCorp", currentStock: 8, unit: "tablets", purchasePrice: 11.00, sellingPrice: 17.50, status: "active", requiresPrescription: true, image: "/img/products/losartan.png" },
  { id: "12", name: "Pantoprazole 40mg", genericName: "Pantoprazole", sku: "MED-012", barcode: "8901234567901", category: "Gastrointestinal", brand: "MediCare", currentStock: 92, unit: "tablets", purchasePrice: 13.50, sellingPrice: 20.99, status: "active", requiresPrescription: false, image: "/img/products/pantoprazole.png" },
  { id: "13", name: "Azithromycin 250mg", genericName: "Azithromycin", sku: "MED-013", barcode: "8901234567902", category: "Antibiotics", brand: "GlobalMed", currentStock: 3, unit: "tablets", purchasePrice: 7.00, sellingPrice: 11.99, status: "active", requiresPrescription: true, image: "/img/products/azithromycin.png" },
  { id: "14", name: "Montelukast 10mg", genericName: "Montelukast Sodium", sku: "MED-014", barcode: "8901234567903", category: "Respiratory", brand: "HealthFirst", currentStock: 55, unit: "tablets", purchasePrice: 14.00, sellingPrice: 21.50, status: "active", requiresPrescription: true, image: "/img/products/montelukast.png" },
  { id: "15", name: "Vitamin C 1000mg", genericName: "Ascorbic Acid", sku: "MED-015", barcode: "8901234567904", category: "Vitamins", brand: "NutriPharm", currentStock: 280, unit: "tablets", purchasePrice: 5.50, sellingPrice: 8.99, status: "active", requiresPrescription: false, image: "/img/products/vitamin-c.png" },
  { id: "16", name: "Gliclazide 80mg", genericName: "Gliclazide", sku: "MED-016", barcode: "8901234567905", category: "Diabetes", brand: "PharmaCorp", currentStock: 42, unit: "tablets", purchasePrice: 8.00, sellingPrice: 12.50, status: "active", requiresPrescription: true, image: "/img/products/gliclazide.png" },
  { id: "17", name: "Loratadine 10mg", genericName: "Loratadine", sku: "MED-017", barcode: "8901234567906", category: "Antihistamines", brand: "MediCare", currentStock: 135, unit: "tablets", purchasePrice: 5.00, sellingPrice: 8.50, status: "active", requiresPrescription: false, image: "/img/products/loratadine.png" },
  { id: "18", name: "Diclofenac Gel 1%", genericName: "Diclofenac Sodium", sku: "MED-018", barcode: "8901234567907", category: "Analgesics", brand: "HealthFirst", currentStock: 0, unit: "tubes", purchasePrice: 6.50, sellingPrice: 10.99, status: "inactive", requiresPrescription: false, image: "/img/products/diclofenac.png" },
  { id: "19", name: "Atorvastatin 20mg", genericName: "Atorvastatin Calcium", sku: "MED-019", barcode: "8901234567908", category: "Cardiovascular", brand: "GlobalMed", currentStock: 95, unit: "tablets", purchasePrice: 15.00, sellingPrice: 23.99, status: "active", requiresPrescription: true, image: "/img/products/atorvastatin.png" },
  { id: "20", name: "ORS Sachets", genericName: "Oral Rehydration Salts", sku: "MED-020", barcode: "8901234567909", category: "Gastrointestinal", brand: "NutriPharm", currentStock: 200, unit: "sachets", purchasePrice: 1.50, sellingPrice: 2.99, status: "active", requiresPrescription: false, image: "/img/products/ors.png" },
];

const categories = ["All", "Antibiotics", "Analgesics", "Cardiovascular", "Diabetes", "Respiratory", "Antihistamines", "Gastrointestinal", "Vitamins"];
const stockStatuses = ["All", "In Stock", "Low Stock", "Out of Stock"];

function getStockStatus(qty: number) {
  if (qty === 0) return { label: "Out of Stock", color: "bg-destructive/10 text-destructive border-destructive/20" };
  if (qty <= 10) return { label: "Low Stock", color: "bg-warning/10 text-warning border-warning/20" };
  return { label: "In Stock", color: "bg-success/10 text-success border-success/20" };
}

export default function MedicinesPage() {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [stockFilter, setStockFilter] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openAdd, setOpenAdd] = useState(false);
  const [viewItem, setViewItem] = useState<Medicine | null>(null);
  const [editItem, setEditItem] = useState<Medicine | null>(null);
  const [deleteItem, setDeleteItem] = useState<Medicine | null>(null);
  const [addImagePreview, setAddImagePreview] = useState<string | null>(null);
  const [editImagePreview, setEditImagePreview] = useState<string | null>(null);
  const itemsPerPage = 10;

  const filtered = demoMedicines.filter((m) => {
    const matchSearch = m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.genericName.toLowerCase().includes(search.toLowerCase()) ||
      m.sku.toLowerCase().includes(search.toLowerCase()) ||
      m.barcode.includes(search);
    const matchCategory = categoryFilter === "All" || m.category === categoryFilter;
    const matchStock = stockFilter === "All" ||
      (stockFilter === "In Stock" && m.currentStock > 10) ||
      (stockFilter === "Low Stock" && m.currentStock > 0 && m.currentStock <= 10) ||
      (stockFilter === "Out of Stock" && m.currentStock === 0);
    return matchSearch && matchCategory && matchStock;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Medicine created successfully!");
    setOpenAdd(false);
    setAddImagePreview(null);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Medicine updated successfully!");
    setEditItem(null);
    setEditImagePreview(null);
  };

  const handleDelete = () => {
    toast.success("Medicine deleted successfully!");
    setDeleteItem(null);
  };

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Medicines</h1>
          <p className="text-muted-foreground mt-1">
            Manage your medicine inventory ({filtered.length} products)
          </p>
        </div>
        <Button onClick={() => setOpenAdd(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Add Medicine
        </Button>
      </div>

      {/* Toolbar */}
      <div className="bg-card rounded-xl border border-border p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by name, generic name, SKU, or barcode..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
              className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setShowFilters(!showFilters)}>
              <SlidersHorizontal className="h-4 w-4 mr-2" />
              Filters
            </Button>
            <Button variant="outline">
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
          </div>
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-border">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Category</label>
              <select
                value={categoryFilter}
                onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
                className="px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Stock Status</label>
              <select
                value={stockFilter}
                onChange={(e) => { setStockFilter(e.target.value); setCurrentPage(1); }}
                className="px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                {stockStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="flex items-end">
              <button
                onClick={() => { setCategoryFilter("All"); setStockFilter("All"); setCurrentPage(1); }}
                className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Clear Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Medicine</th>
                <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3 hidden lg:table-cell">SKU</th>
                <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3 hidden md:table-cell">Category</th>
                <th className="text-right text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Stock</th>
                <th className="text-right text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3 hidden sm:table-cell">Price</th>
                <th className="text-center text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Status</th>
                <th className="text-right text-xs font-medium text-muted-foreground uppercase tracking-wider px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginated.map((med) => {
                const status = getStockStatus(med.currentStock);
                return (
                  <tr key={med.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-muted shrink-0">
                          <img src={med.image} alt={med.name} className="w-full h-full object-cover" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">{med.name}</p>
                          <p className="text-xs text-muted-foreground">{med.genericName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 hidden lg:table-cell">
                      <span className="text-sm text-muted-foreground font-mono">{med.sku}</span>
                    </td>
                    <td className="px-5 py-3.5 hidden md:table-cell">
                      <span className="text-sm text-foreground">{med.category}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <span className={cn("text-sm font-semibold", med.currentStock === 0 ? "text-destructive" : med.currentStock <= 10 ? "text-warning" : "text-foreground")}>
                        {med.currentStock} {med.unit}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right hidden sm:table-cell">
                      <span className="text-sm text-foreground">{formatCurrency(med.sellingPrice)}</span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className={cn("inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border", status.color)}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <ActionMenu
                        activeMenu={openMenu}
                        menuId={med.id}
                        setActiveMenu={setOpenMenu}
                        items={[
                          { label: "View", icon: Eye, onClick: () => setViewItem(med) },
                          { label: "Edit", icon: Edit, onClick: () => setEditItem(med) },
                          { label: "Delete", icon: Trash2, onClick: () => setDeleteItem(med), destructive: true },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-border">
          <p className="text-sm text-muted-foreground">
            Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filtered.length)} of {filtered.length} medicines
          </p>
          <div className="flex items-center gap-1">
            <button onClick={() => setCurrentPage(Math.max(1, currentPage - 1))} disabled={currentPage === 1} className="p-2 rounded-lg hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
              <ChevronLeft className="h-4 w-4" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button key={page} onClick={() => setCurrentPage(page)} className={cn("w-8 h-8 rounded-lg text-sm font-medium transition-colors", currentPage === page ? "bg-accent text-accent-foreground" : "hover:bg-muted text-foreground")}>
                {page}
              </button>
            ))}
            <button onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage === totalPages} className="p-2 rounded-lg hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* View Dialog */}
      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Medicine Details</DialogTitle>
          </DialogHeader>
          {viewItem && (
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 bg-muted/30 rounded-xl">
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-muted shrink-0">
                  <img src={viewItem.image} alt={viewItem.name} className="w-full h-full object-cover" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-foreground">{viewItem.name}</h3>
                  <p className="text-sm text-muted-foreground">{viewItem.genericName}</p>
                  <p className="text-xs text-muted-foreground mt-1">{viewItem.brand} &middot; {viewItem.sku}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-xs text-muted-foreground">Name</p><p className="text-sm font-medium">{viewItem.name}</p></div>
                <div><p className="text-xs text-muted-foreground">Generic Name</p><p className="text-sm font-medium">{viewItem.genericName}</p></div>
                <div><p className="text-xs text-muted-foreground">SKU</p><p className="text-sm font-mono">{viewItem.sku}</p></div>
                <div><p className="text-xs text-muted-foreground">Barcode</p><p className="text-sm font-mono">{viewItem.barcode}</p></div>
                <div><p className="text-xs text-muted-foreground">Category</p><p className="text-sm font-medium">{viewItem.category}</p></div>
                <div><p className="text-xs text-muted-foreground">Brand</p><p className="text-sm font-medium">{viewItem.brand}</p></div>
                <div><p className="text-xs text-muted-foreground">Stock</p><p className="text-sm font-semibold">{viewItem.currentStock} {viewItem.unit}</p></div>
                <div><p className="text-xs text-muted-foreground">Status</p><p className="text-sm font-medium capitalize">{viewItem.status}</p></div>
                <div><p className="text-xs text-muted-foreground">Purchase Price</p><p className="text-sm font-medium">{formatCurrency(viewItem.purchasePrice)}</p></div>
                <div><p className="text-xs text-muted-foreground">Selling Price</p><p className="text-sm font-semibold">{formatCurrency(viewItem.sellingPrice)}</p></div>
                <div><p className="text-xs text-muted-foreground">Prescription Required</p><p className="text-sm font-medium">{viewItem.requiresPrescription ? "Yes" : "No"}</p></div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewItem(null)}>Close</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(open) => { if (!open) { setEditItem(null); setEditImagePreview(null); } }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Medicine</DialogTitle>
          </DialogHeader>
          {editItem && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              {/* Image Upload */}
              <div className="flex items-start gap-4">
                <div className="w-24 h-24 rounded-xl border-2 border-dashed border-border bg-muted/50 flex items-center justify-center overflow-hidden shrink-0">
                  {editImagePreview ? (
                    <div className="relative w-full h-full">
                      <img src={editImagePreview} alt="Preview" className="w-full h-full object-cover" />
                      <button type="button" onClick={() => setEditImagePreview(null)} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-destructive text-white flex items-center justify-center hover:bg-destructive/80">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : editItem.image ? (
                    <img src={editItem.image} alt={editItem.name} className="w-full h-full object-cover" />
                  ) : (
                    <Upload className="h-8 w-8 text-muted-foreground/50" />
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <Label>Medicine Image</Label>
                  <p className="text-xs text-muted-foreground">Upload a product image (PNG, JPG, SVG)</p>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-background text-sm cursor-pointer hover:bg-muted transition-colors">
                      <Upload className="h-4 w-4" />
                      {editItem.image ? "Change Image" : "Choose Image"}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onloadend = () => setEditImagePreview(reader.result as string);
                          reader.readAsDataURL(file);
                        }
                      }} />
                    </label>
                    {editItem.image && !editImagePreview && (
                      <button type="button" onClick={() => setEditItem({ ...editItem, image: "" })} className="text-xs text-destructive hover:text-destructive/80">Remove</button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Medicine Name</Label>
                  <Input defaultValue={editItem.name} required />
                </div>
                <div>
                  <Label>Generic Name</Label>
                  <Input defaultValue={editItem.genericName} required />
                </div>
                <div>
                  <Label>SKU</Label>
                  <Input defaultValue={editItem.sku} required />
                </div>
                <div>
                  <Label>Barcode</Label>
                  <Input defaultValue={editItem.barcode} required />
                </div>
                <div>
                  <Label>Category</Label>
                  <select defaultValue={editItem.category} className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30">
                    {categories.filter(c => c !== "All").map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <Label>Brand</Label>
                  <select defaultValue={editItem.brand} className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30">
                    <option value="PharmaCorp">PharmaCorp</option>
                    <option value="HealthFirst">HealthFirst</option>
                    <option value="MediCare">MediCare</option>
                    <option value="GlobalMed">GlobalMed</option>
                    <option value="NutriPharm">NutriPharm</option>
                  </select>
                </div>
                <div>
                  <Label>Purchase Price</Label>
                  <Input type="number" step="0.01" defaultValue={editItem.purchasePrice} required />
                </div>
                <div>
                  <Label>Selling Price</Label>
                  <Input type="number" step="0.01" defaultValue={editItem.sellingPrice} required />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditItem(null)}>Cancel</Button>
                <Button type="submit">Update</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={() => setDeleteItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Medicine</DialogTitle>
          </DialogHeader>
          {deleteItem && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Are you sure you want to delete <span className="font-semibold text-foreground">{deleteItem.name}</span>? This action cannot be undone.
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteItem(null)}>Cancel</Button>
                <Button variant="destructive" onClick={handleDelete}>Delete</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Dialog */}
      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add Medicine</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Image Upload */}
            <div className="flex items-start gap-4">
              <div className="w-24 h-24 rounded-xl border-2 border-dashed border-border bg-muted/50 flex items-center justify-center overflow-hidden shrink-0">
                {addImagePreview ? (
                  <div className="relative w-full h-full">
                    <img src={addImagePreview} alt="Preview" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setAddImagePreview(null)} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-destructive text-white flex items-center justify-center hover:bg-destructive/80">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <Upload className="h-8 w-8 text-muted-foreground/50" />
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <Label>Medicine Image</Label>
                <p className="text-xs text-muted-foreground">Upload a product image (PNG, JPG, SVG)</p>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-background text-sm cursor-pointer hover:bg-muted transition-colors">
                  <Upload className="h-4 w-4" />
                  Choose Image
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => setAddImagePreview(reader.result as string);
                      reader.readAsDataURL(file);
                    }
                  }} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="medicineName">Medicine Name</Label>
                <Input id="medicineName" placeholder="Medicine name" required />
              </div>
              <div>
                <Label htmlFor="genericName">Generic Name</Label>
                <Input id="genericName" placeholder="Generic name" required />
              </div>
              <div>
                <Label htmlFor="sku">SKU</Label>
                <Input id="sku" placeholder="SKU" required />
              </div>
              <div>
                <Label htmlFor="barcode">Barcode</Label>
                <Input id="barcode" placeholder="Barcode" required />
              </div>
              <div>
                <Label htmlFor="category">Category</Label>
                <select id="category" required className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30">
                  <option value="">Select category</option>
                  {categories.filter(c => c !== "All").map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <Label htmlFor="brand">Brand</Label>
                <select id="brand" required className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30">
                  <option value="">Select brand</option>
                  <option value="PharmaCorp">PharmaCorp</option>
                  <option value="HealthFirst">HealthFirst</option>
                  <option value="MediCare">MediCare</option>
                  <option value="GlobalMed">GlobalMed</option>
                  <option value="NutriPharm">NutriPharm</option>
                </select>
              </div>
              <div>
                <Label htmlFor="unit">Unit</Label>
                <select id="unit" required className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30">
                  <option value="">Select unit</option>
                  <option value="tablets">tablets</option>
                  <option value="capsules">capsules</option>
                  <option value="ml">ml</option>
                  <option value="inhalers">inhalers</option>
                  <option value="tubes">tubes</option>
                  <option value="sachets">sachets</option>
                  <option value="bottles">bottles</option>
                </select>
              </div>
              <div>
                <Label htmlFor="purchasePrice">Purchase Price</Label>
                <Input id="purchasePrice" type="number" step="0.01" placeholder="0.00" required />
              </div>
              <div>
                <Label htmlFor="sellingPrice">Selling Price</Label>
                <Input id="sellingPrice" type="number" step="0.01" placeholder="0.00" required />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="requiresPrescription" className="flex items-center gap-2">
                  <Input id="requiresPrescription" type="checkbox" className="w-4 h-4" />
                  Requires Prescription
                </Label>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
