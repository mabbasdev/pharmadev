"use client";

import { OutstandingBalances } from "./outstanding-balances";
import CustomerPicker from "./customer-picker";
import type { CustomerGroup,POSCustomer } from "@/lib/inventory/shop-types";
import { useRouter } from "next/navigation";
import { quoteSale, saveInventoryDocument } from "../../inventory/_ledger/actions";
import type { SaleQuote } from "@/lib/inventory/ledger-types";
import { SearchInput } from "@/components/ui/search-input";
import { useCurrencyFormatter, useMedicineImages, useFeatureAccess } from "@/components/providers/ProjectSettings";
import { useState, useRef, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ShoppingCart, Plus, Minus, Trash2, X, CreditCard, Banknote,
  Smartphone, ScanBarcode, Percent,
  Package, Clock, CheckCircle, Zap, CameraOff, ScanLine,
} from "lucide-react";
import { toast } from "sonner";

interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  stock: number;
  batch: string;
  image: string;
  discount: number;
}

export interface PosMedicine {
  id: string;
  name: string;
  sku: string;
  formula: string;
  barcode: string;
  price: number;
  stock: number;
  recorded: boolean;
  batch: string;
  category: string;
  image: string;
  unit: string;
  low: boolean;
}

const categoryColors: Record<string, string> = {
  All: "bg-foreground/10 text-foreground border-foreground/20",
  Antibiotics: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  Analgesics: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
  Gastrointestinal: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  Diabetes: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20",
  Cardiovascular: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20",
  Antihistamines: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20",
  Respiratory: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20",
  Vitamins: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
};

export default function POSClient({ products, warehouses, quantities,customers,groups,canCreateCustomer }: {
  customers:POSCustomer[];groups:CustomerGroup[];canCreateCustomer:boolean;
  products: (PosMedicine & { threshold: number })[];
  warehouses: { id: string; name: string }[];
  quantities: { medicine_id: string; warehouse_id: string; quantity: number }[];
}) {
  const router = useRouter();
  const access = useFeatureAccess();
  const [warehouse,setWarehouse] = useState(warehouses[0]?.id ?? "");
  const [taxRate,setTaxRate] = useState(0);
  const [customer,setCustomer] = useState<POSCustomer|null>(null);
  const [added,setAdded]=useState<POSCustomer[]>([]);
  const [review,setReview] = useState<{ quote: SaleQuote; signature: string } | null>(null);
  const [busy,setBusy] = useState(false);
  const inFlight = useRef(false);
  const retry = useRef<{ id: string; signature: string } | null>(null);
  const balances = new Map(quantities.filter(q=>q.warehouse_id===warehouse).map(q=>[q.medicine_id,q.quantity]));
  const medicines = products.map(m=>{
    const stock=balances.get(m.id) ?? 0;
    return {...m,stock,recorded:balances.has(m.id),low:stock>0 && stock<=m.threshold};
  });
  const categories = ["All", ...new Set(medicines.map(({ category }) => category))];
  const formatCurrency = useCurrencyFormatter();
  const imagesEnabled = useMedicineImages();
  const searchRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [showCheckout, setShowCheckout] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amountReceived, setAmountReceived] = useState("");
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [holdCart, setHoldCart] = useState<{items:CartItem[];customer:POSCustomer|null;discount:number;tax:number} | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const lastScanRef = useRef<string>("");

  // Auto-focus search input on mount
  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  // Keyboard shortcut: Cmd/Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
      if (e.key === "Escape" && isScanning) {
        stopScanning();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isScanning]);

  const filteredMedicines = medicines.filter((med) => {
    const q = search.toLowerCase();
    const matchSearch = med.name.toLowerCase().includes(q) || med.sku.toLowerCase().includes(q) || med.formula.toLowerCase().includes(q) || med.barcode.includes(q) || med.category.toLowerCase().includes(q);
    const matchCategory = selectedCategory === "All" || med.category === selectedCategory;
    return matchSearch && matchCategory;
  });

  // Exact lookup by barcode or SKU.
  const findByBarcode = useCallback((code: string) => {
    const clean = code.trim();
    return medicines.find((m) => m.barcode === clean || m.sku.toLowerCase() === clean.toLowerCase());
  }, [medicines]);

  // Handle barcode scan — auto-add to cart
  const handleBarcodeScan = useCallback((code: string) => {
    const med = findByBarcode(code);
    if (med) {
      addToCart(med);
      setSearch("");
      searchRef.current?.focus();
    } else {
      toast.error(`No product found for barcode: ${code}`);
    }
  }, [findByBarcode]);

  // Search input change — detect barcode patterns (numeric, 8+ chars)
  const handleSearchChange = (value: string) => {
    setSearch(value);
    // Auto-detect barcode: if input is purely numeric and 8+ chars, auto-search
    if (/^\d{8,14}$/.test(value.trim())) {
      const med = findByBarcode(value.trim());
      if (med) {
        handleBarcodeScan(value.trim());
        return;
      }
    }
  };

  // Handle Enter key in search — exact barcode match
  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && search.trim()) {
      const med = findByBarcode(search.trim());
      if (med) {
        handleBarcodeScan(search.trim());
      } else {
        toast.warning(`No product found for: "${search.trim()}"`);
      }
    }
  };

  // Camera barcode scanning
  const scanHandler = useRef(handleBarcodeScan);
  useEffect(() => { scanHandler.current = handleBarcodeScan; }, [handleBarcodeScan]);

  const startScanning = async () => {
    setScannerError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      setIsScanning(true);

      // Wait for state to update, then attach stream
      setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play();

          // Use BarcodeDetector API if available
          if ("BarcodeDetector" in window) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const detector = new (window as any).BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
            const detectLoop = async () => {
              if (!videoRef.current || !streamRef.current) return;
              try {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes.length > 0) {
                  const code = barcodes[0].rawValue;
                  if (code !== lastScanRef.current) {
                    lastScanRef.current = code;
                    scanHandler.current(code);
                    // Brief cooldown to prevent duplicate scans
                    setTimeout(() => { lastScanRef.current = ""; }, 2000);
                  }
                }
              } catch { /* ignore detection errors */ }
              if (streamRef.current) requestAnimationFrame(detectLoop);
            };
            detectLoop();
          } else {
            // Fallback: manual entry prompt
            setScannerError("BarcodeDetector API not supported in this browser. Use a USB scanner or type the barcode manually.");
          }
        }
      }, 100);
    } catch (err) {
      setScannerError("Camera access denied. Please allow camera access or use a USB barcode scanner.");
      toast.error("Could not access camera");
    }
  };

  const stopScanning = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
    setScannerError("");
    searchRef.current?.focus();
  };

  const addToCart = (med: typeof medicines[0]) => {
    if (med.stock === 0) { toast.warning(med.recorded ? "Out of stock" : "Stock quantity has not been recorded"); return; }
    const existing = cart.find((c) => c.id === med.id);
    if (existing) {
      if (existing.quantity >= med.stock) { toast.warning("Cannot exceed available stock"); return; }
      setCart(cart.map((c) => c.id === med.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, { id: med.id, name: med.name, price: med.price, quantity: 1, stock: med.stock, batch: med.batch, image: med.image, discount: 0 }]);
    }
    toast.success(`${med.name} added to cart`, { duration: 1500 });
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart(cart.map((c) => {
      if (c.id !== id) return c;
      const newQty = c.quantity + delta;
      if (newQty <= 0) return c;
      if (newQty > c.stock) { toast.warning("Cannot exceed available stock"); return c; }
      return { ...c, quantity: newQty };
    }));
  };

  const updateItemDiscount = (id: string, discount: number) => {
    setCart(cart.map((c) => c.id === id ? { ...c, discount: Math.min(100, Math.max(0, discount)) } : c));
  };

  const removeFromCart = (id: string) => setCart(cart.filter((c) => c.id !== id));
  const clearCart = () => { setCart([]); setShowCheckout(false); setAmountReceived(""); setGlobalDiscount(0); setCustomer(null); setReview(null); retry.current=null; };

  const draft={warehouseId:warehouse,items:cart.map(i=>({medicineId:i.id,quantity:i.quantity,discount:i.discount})),discount:globalDiscount,taxRate,customerId:access("/customers/all")==="available"?customer?.id??null:null};
  const signature=JSON.stringify(draft);
  const quote=signature===review?.signature ? review.quote : null;
  const subtotal=Number(quote?.net ?? 0);
  const tax=Number(quote?.tax ?? 0);
  const grandTotal=Number(quote?.total ?? 0);
  const change=amountReceived ? parseFloat(amountReceived)-grandTotal : 0;
  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);

  const handleHold = () => {
    if (cart.length === 0) return;
    setHoldCart({items:[...cart],customer,discount:globalDiscount,tax:taxRate});
    clearCart();
    toast.success("Cart held for later");
  };

  const handleRecall = () => {
    if (holdCart) {
      setCart(holdCart.items);setCustomer(holdCart.customer);setGlobalDiscount(holdCart.discount);setTaxRate(holdCart.tax);
      setHoldCart(null);
      toast.success("Held cart restored");
    }
  };

  const reviewSale = async () => {
    if (inFlight.current) return;
    inFlight.current=true;
    setBusy(true);
    try {
      const response=await quoteSale(draft);
      if (!response.quote) { toast.error(response.error); return; }
      setReview({quote:response.quote,signature});
      setAmountReceived(response.quote.total);
      setShowCheckout(true);
    } catch { toast.error("Could not load a sale quote."); }
    finally { inFlight.current=false; setBusy(false); }
  };

  const handleCheckout = async () => {
    if (!quote || inFlight.current) return;
    const payload={...draft,quotedLines:quote.lines,quotedTotal:quote.total,payment:paymentMethod,
      paidAmount:amountReceived || "0"};
    const fingerprint=JSON.stringify(payload);
    if (retry.current && retry.current.signature!==fingerprint) {
      toast.error("The previous checkout is unconfirmed. Restore its original payment details and retry, or check Sales Invoices before clearing the cart.");
      return;
    }
    retry.current ??= {id:crypto.randomUUID(),signature:fingerprint};
    inFlight.current=true;
    setBusy(true);
    try {
      const result=await saveInventoryDocument("sale",retry.current.id,payload);
      if (!result.posted && result.uncertain) { toast.error(result.error); return; }
      if (!result.posted) { retry.current=null; setReview(null); setShowCheckout(false); toast.error(result.error); return; }
      clearCart();
      toast.success("Sale posted.");
      if (access("/sales/invoices")==="available") router.push(`/sales/invoices/${result.posted.id}/receipt`);
      else if (access("/sales/all")==="available") router.push(`/sales/all/${result.posted.id}/receipt`);
    } catch { toast.error("Checkout confirmation was interrupted. Retry with the same payment details."); }
    finally { inFlight.current=false; setBusy(false); }
  };

  return (
    <div inert={busy} className="flex flex-col lg:flex-row gap-4 lg:gap-5 min-h-[calc(100vh-8rem)]">
      {/* Left: Products */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Search & Quick Actions Bar */}
        <div className="bg-card rounded-2xl border border-border p-4 mb-4">
          {/* Camera Scanner */}
          {isScanning && (
            <div className="mb-3 relative rounded-xl overflow-hidden border border-accent/30 bg-black">
              <video ref={videoRef} className="w-full h-48 object-cover" playsInline muted />
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-3/4 h-0.5 bg-accent/80 animate-pulse" />
              </div>
              <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/60 text-white text-xs font-medium">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                Scanning...
              </div>
              <button
                onClick={stopScanning}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80 transition-colors"
              >
                <CameraOff className="h-4 w-4" />
              </button>
              {scannerError && (
                <div className="absolute bottom-0 inset-x-0 p-2 bg-black/70 text-white text-xs text-center">
                  {scannerError}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <SearchInput ref={searchRef} placeholder="Search by name, SKU, formula, or barcode…" value={search} onChange={(e) => handleSearchChange(e.target.value)} onKeyDown={handleSearchKeyDown} inputClassName="pr-24" />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {search && (
                  <button onClick={() => { setSearch(""); searchRef.current?.focus(); }} className="p-0.5 rounded text-muted-foreground hover:text-foreground">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground border border-border">⌘K</kbd>
              </div>
            </div>
            <button
              onClick={isScanning ? stopScanning : startScanning}
              className={cn(
                "flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium transition-all",
                isScanning
                  ? "border-accent bg-accent/10 text-accent animate-pulse"
                  : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {isScanning ? <CameraOff className="h-4 w-4" /> : <ScanBarcode className="h-4 w-4" />}
              <span className="hidden sm:inline">{isScanning ? "Stop" : "Scan"}</span>
            </button>
          </div>

          {/* Barcode hint */}
          <div className="flex items-center gap-2 mt-2 px-1">
            <ScanLine className="h-3 w-3 text-muted-foreground/50" />
            <p className="text-[10px] text-muted-foreground/60">
              Type a barcode and press Enter, or click <strong>Scan</strong> to use your camera. USB scanners work automatically.
            </p>
          </div>

          {/* Category Tabs */}
          <div className="flex gap-1.5 mt-3 overflow-x-auto pb-1 scrollbar-thin">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  "px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all border",
                  selectedCategory === cat
                    ? categoryColors[cat] || "bg-accent text-accent-foreground border-accent"
                    : "bg-transparent text-muted-foreground border-transparent hover:bg-muted hover:text-foreground"
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredMedicines.map((med) => {
              const inCart = cart.find((c) => c.id === med.id);
              const isLow = med.low;
              return (
                <button
                  key={med.id}
                  onClick={() => addToCart(med)}
                  className={cn(
                    "group relative bg-card rounded-2xl border border-border p-3 text-left hover:border-accent/50 hover:shadow-md transition-all duration-200",
                    med.stock === 0 && "cursor-not-allowed border-dashed",
                    inCart && "border-accent/40 ring-1 ring-accent/20"
                  )}
                >
                  {inCart && (
                    <div className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-bold flex items-center justify-center shadow-sm">
                      {inCart.quantity}
                    </div>
                  )}
                  {isLow && !inCart && (
                    <div className="absolute top-2 left-2">
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-warning/15 text-warning border border-warning/20">
                        <Zap className="h-2.5 w-2.5" /> Low
                      </span>
                    </div>
                  )}
                  {imagesEnabled && <div className="w-full aspect-square rounded-xl overflow-hidden mb-3 bg-muted/50">
                    <img src={med.image} alt={med.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  </div>}
                  <p className="text-[13px] font-semibold text-foreground truncate leading-tight">{med.name}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{med.unit} &middot; {med.category}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                    <div>
                      <span className="whitespace-nowrap text-sm font-bold text-primary">{formatCurrency(med.price)}</span>
                    </div>
                    <span className={cn("whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-medium", med.stock === 0 ? "bg-muted text-muted-foreground" : isLow ? "bg-warning/10 text-warning" : "bg-success/10 text-success")}>
                      {med.stock === 0 ? "Out of stock" : `${med.stock} available`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {filteredMedicines.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
              <Package className="h-16 w-16 mb-4 opacity-20" />
              <p className="text-base font-medium">No medicines found</p>
              <p className="text-sm mt-1">Try a different search or category</p>
            </div>
          )}
        </div>
      </div>

      {/* Right: Cart & Checkout */}
      <div className="w-full lg:w-[400px] xl:w-[420px] shrink-0 flex flex-col bg-card rounded-2xl border border-border lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)]">
        {/* Cart Header */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                <ShoppingCart className="h-5 w-5 text-accent" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">Current Order</h2>
                <p className="text-[11px] text-muted-foreground">{totalItems} item{totalItems !== 1 ? "s" : ""} &middot; {cart.length} line{cart.length !== 1 ? "s" : ""}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {holdCart && (
                <button onClick={handleRecall} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-info/10 text-info hover:bg-info/20 transition-colors">
                  <Clock className="h-3.5 w-3.5" /> Recall
                </button>
              )}
              {cart.length > 0 && (
                <>
                  <button onClick={handleHold} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground transition-colors">
                    <Clock className="h-3.5 w-3.5" /> Hold
                  </button>
                  <button onClick={clearCart} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors">
                    <Trash2 className="h-3.5 w-3.5" /> Clear
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3 grid gap-3">
            <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="selling-warehouse">Selling warehouse</label>
              <select id="selling-warehouse" className="h-10 rounded-lg border border-border bg-background px-3" value={warehouse}
                disabled={cart.length>0 || !!holdCart} onChange={e=>setWarehouse(e.target.value)}>
                {warehouses.length===0 && <option value="">No active warehouse</option>}
                {warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            {access("/customers/all")==="available" && <CustomerPicker customers={[...customers,...added.filter(c=>!customers.some(p=>p.id===c.id))]}
              groups={groups} value={customer} canCreate={canCreateCustomer} onChange={c=>{setCustomer(c);if(c&&!customers.some(p=>p.id===c.id))setAdded(a=>[...a.filter(p=>p.id!==c.id),c]);}}/>}
            {customer && access("/customers/all")==="available" && <OutstandingBalances key={customer.id} customerId={customer.id}/>}
          </div>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-thin">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <div className="w-20 h-20 rounded-2xl bg-muted/50 flex items-center justify-center mb-4">
                <ShoppingCart className="h-10 w-10 opacity-25" />
              </div>
              <p className="text-sm font-medium">Cart is empty</p>
              <p className="text-xs mt-1 text-center">Click on products to add them<br />to the current order</p>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.id} className="group p-3 rounded-xl bg-muted/30 border border-border/50 hover:border-border transition-colors">
                <div className="flex items-start gap-3">
                  {imagesEnabled && <div className="w-11 h-11 rounded-lg overflow-hidden bg-muted shrink-0">
                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  </div>}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-semibold text-foreground truncate">{item.name}</p>
                      <button onClick={() => removeFromCart(item.id)} className="shrink-0 p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{formatCurrency(item.price)} each &middot; {item.batch}</p>

                    {/* Quantity & Price Row */}
                    <div className="flex items-center justify-between mt-2">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => updateQuantity(item.id, -1)}
                          className="w-7 h-7 rounded-lg bg-background border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-8 text-center text-sm font-bold text-foreground">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, 1)}
                          className="w-7 h-7 rounded-lg bg-background border border-border flex items-center justify-center hover:bg-muted active:scale-95 transition-all"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <p className="text-sm font-bold text-foreground">
                        {formatCurrency(item.price * item.quantity * (1 - item.discount / 100))}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Cart Footer */}
        <div className="p-4 border-t border-border space-y-3 bg-card/50 backdrop-blur-sm rounded-b-2xl">
          {/* Discount */}
          {cart.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 flex-1 px-3 py-2 rounded-lg border border-border bg-background">
                <Percent className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={globalDiscount}
                  onChange={(e) => setGlobalDiscount(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                  placeholder="0"
                  className="w-12 bg-transparent text-sm font-medium text-foreground focus:outline-none"
                />
                <span className="text-xs text-muted-foreground">% discount</span>
              </div>
            </div>
          )}

          {/* Summary */}
          <div className="space-y-1.5">
            <label className="grid gap-1 text-xs font-medium">Tax rate (%)
              <Input className="bg-background text-foreground" type="number" min={0} max={100} step="0.01" value={taxRate} onChange={e=>setTaxRate(Number(e.target.value))}/>
            </label>
            {quote ? <div className="space-y-2 text-sm">
              <p className="font-semibold">Order review</p>
              {Number(quote.customerDiscount)>0&&<p className="text-success">Customer group discount {Number(quote.customerDiscount)}%</p>}
              {globalDiscount>0&&<p className="text-muted-foreground">Additional discount {globalDiscount}%</p>}
              {quote.lines.map(l=><div key={l.layerId} className="flex flex-wrap justify-between gap-1 text-muted-foreground">
                <span>{l.name}{l.lot ? ` · Lot ${l.lot}` : ""} × {l.quantity}</span><span>{formatCurrency(Number(l.revenue))}</span>
              </div>)}
              <p>Subtotal {formatCurrency(subtotal)} · Tax {formatCurrency(tax)}</p>
              <p className="text-base font-bold">Total {formatCurrency(grandTotal)}</p>
            </div> : <p className="text-sm text-muted-foreground">Review medicine prices and quantities before taking payment.</p>}
          </div>

          {/* Action Buttons */}
          {!showCheckout || !quote ? (
            <div className="flex gap-2">
              <Button onClick={reviewSale} className="flex-1 h-11" disabled={!cart.length || !warehouse || busy}>
                <CreditCard className="h-4 w-4 mr-1.5" /> {busy ? "Checking stock…" : "Review order"}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Payment Method */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "cash", label: "Cash", icon: Banknote, desc: "Physical cash" },
                  { id: "card", label: "Card", icon: CreditCard, desc: "Credit/Debit" },
                  { id: "mobile", label: "Mobile", icon: Smartphone, desc: "Apple/Google Pay" },
                ].map(({ id, label, icon: Icon, desc }) => (
                  <button
                    key={id}
                    onClick={() => setPaymentMethod(id)}
                    className={cn(
                      "flex flex-col items-center gap-1 p-3 rounded-xl border-2 text-center transition-all",
                      paymentMethod === id
                        ? "border-accent bg-accent/10 text-accent shadow-sm"
                        : "border-border text-muted-foreground hover:border-accent/30 hover:bg-muted/50"
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-xs font-semibold">{label}</span>
                    <span className="text-[9px] opacity-60">{desc}</span>
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <Label htmlFor="amount-collected" className="text-xs font-semibold">Amount received</Label>
                <Input id="amount-collected" type="number" min={0} step="0.0001" max={paymentMethod==="cash"?undefined:quote.total}
                  value={amountReceived} onChange={e=>setAmountReceived(e.target.value)} className="bg-background text-foreground" />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" type="button" variant="outline" onClick={()=>setAmountReceived(quote.total)}>Exact amount</Button>
                  <Button size="sm" type="button" variant="outline" disabled={!customer} onClick={()=>setAmountReceived("0")}>Mark unpaid</Button>
                </div>
                {!customer && Number(amountReceived)<grandTotal && <p className="text-sm text-muted-foreground">Select a saved customer to leave a balance.</p>}
                <p className="text-sm font-medium">{grandTotal===0||Number(amountReceived)>=grandTotal?"Paid":Number(amountReceived)>0?"Partial payment":"Unpaid"}
                  {Number(amountReceived)<grandTotal?` · Balance ${formatCurrency(grandTotal-Number(amountReceived))}`:""}
                  {paymentMethod==="cash"&&change>0?` · Change ${formatCurrency(change)}`:""}
                </p>
              </div>

              {/* Confirm */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => { setShowCheckout(false); setAmountReceived(""); }}
                  className="flex-1 h-11"
                >
                  Back
                </Button>
                <Button
                  onClick={handleCheckout}
                  className="flex-1 h-11"
                  disabled={busy || (!customer && Number(amountReceived)<grandTotal) || !/^\d+(\.\d{1,4})?$/.test(amountReceived) || (paymentMethod!=="cash" && Number(amountReceived)>grandTotal)}
                >
                  <CheckCircle className="h-4 w-4 mr-1.5" /> Complete Sale
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
