"use client";

import { PricingBadge } from "@/components/ui/pricing-badge";
import { customerPricingTier } from "@/lib/inventory/pricing-tier";
import { invoiceAmount, invoiceDiscount, invoiceRoundingAdjustment, invoiceUnits, lineGross } from "@/lib/inventory/invoice-arithmetic";
import { OutstandingBalances } from "./outstanding-balances";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import CustomerPicker from "./customer-picker";
import type { CustomerGroup,POSCustomer } from "@/lib/inventory/shop-types";
import { useRouter } from "next/navigation";
import { quoteSale, saveInventoryDocument } from "../../inventory/_ledger/actions";
import type { SaleQuote } from "@/lib/inventory/ledger-types";
import { SearchInput } from "@/components/ui/search-input";
import { useCurrencyFormatter, useMedicineImages, useFeatureAccess, useProjectSettings } from "@/components/providers/ProjectSettings";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { publishWorkspaceChange } from "@/lib/workspace-sync";
import { Label } from "@/components/ui/label";
import {
  ShoppingCart, Plus, Minus, Trash2, X, CreditCard, Banknote,
  Smartphone, ScanBarcode,
  Package, Clock, CheckCircle, Zap, CameraOff, ScanLine,
} from "lucide-react";
import { toast } from "sonner";

interface CartItem {
  id: string;
  name: string;
  price: number;
  warrantyPrice: number | null;
  quantity: number;
  stock: number;
  batch: string;
  image: string;
  discount: number;
  taxRate?: number;
  unitPrice?: string;
  rememberPrice?: boolean;
}

export interface PosMedicine {
  id: string;
  name: string;
  sku: string;
  formula: string;
  barcode: string;
  price: number;
  warrantyPrice: number | null;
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

export default function POSClient({ products, warehouses, quantities,customers,groups,canCreateCustomer,canSavePrice,offlineCheckout=false }: {
  customers:POSCustomer[];groups:CustomerGroup[];canCreateCustomer:boolean;canSavePrice:boolean;offlineCheckout?:boolean;
  products: (PosMedicine & { threshold: number })[];
  warehouses: { id: string; name: string }[];
  quantities: { medicine_id: string; warehouse_id: string; quantity: number }[];
}) {
  const router = useRouter();
  const access = useFeatureAccess();
  const {currency}=useProjectSettings();
  const [previous,setPrevious]=useState<Record<string,string>>({});
  const [warehouse,setWarehouse] = useState(warehouses[0]?.id ?? "");
  const [taxRate,setTaxRate] = useState(0);
  const [walkInNote,setWalkInNote]=useState("");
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
  const [cartPage,setCartPage]=useState(0);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [showCheckout, setShowCheckout] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amountReceived, setAmountReceived] = useState("");
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [holdCart, setHoldCart] = useState<{items:CartItem[];customer:POSCustomer|null;discount:number;tax:number;walkInNote:string} | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const lastScanRef = useRef<string>("");

  const stopScanning = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
    setScannerError("");
    searchRef.current?.focus();
  }, []);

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
  }, [isScanning,stopScanning]);

  const filteredMedicines = medicines.filter((med) => {
    const q = search.toLowerCase();
    const matchSearch = med.name.toLowerCase().includes(q) || med.sku.toLowerCase().includes(q) || med.formula.toLowerCase().includes(q) || med.barcode.includes(q) || med.category.toLowerCase().includes(q);
    const matchCategory = selectedCategory === "All" || med.category === selectedCategory;
    return matchSearch && matchCategory;
  });

  const addToCart = (med: typeof medicines[0]) => {
    if (med.stock === 0) { toast.warning(med.recorded ? "Out of stock" : "Stock quantity has not been recorded"); return; }
    const existing = cart.find((c) => c.id === med.id);
    if (existing) {
      if (existing.quantity >= med.stock) { toast.warning("Cannot exceed available stock"); return; }
      setCart(cart.map((c) => c.id === med.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, { id: med.id, name: med.name, price: med.price, warrantyPrice:med.warrantyPrice, quantity: 1, stock: med.stock, batch: med.batch, image: med.image, discount: 0 }]);
    }
    toast.success(`${med.name} added to cart`, { duration: 1500 });
  };

  // Exact lookup by barcode or SKU.
  const findByBarcode = (code: string) => {
    const clean = code.trim();
    return medicines.find((m) => m.barcode === clean || m.sku.toLowerCase() === clean.toLowerCase());
  };

  // Handle barcode scan — auto-add to cart
  const handleBarcodeScan = (code: string) => {
    const med = findByBarcode(code);
    if (med) {
      addToCart(med);
      setSearch("");
      searchRef.current?.focus();
    } else {
      toast.error(`No product found for barcode: ${code}`);
    }
  };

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
  useEffect(() => { scanHandler.current = handleBarcodeScan; });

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
    } catch {
      setScannerError("Camera access denied. Please allow camera access or use a USB barcode scanner.");
      toast.error("Could not access camera");
    }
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

  const removeFromCart = (id: string) => setCart(cart.filter((c) => c.id !== id));
  const clearCart = () => { setCart([]); setShowCheckout(false); setAmountReceived(""); setGlobalDiscount(0); setTaxRate(0); setPrevious({}); setCustomer(null);setWalkInNote(""); setReview(null); retry.current=null; };

  const customerForPricing=access("/customers/all")==="available"?customer:null;
  const pricingTier=customerPricingTier(customerForPricing);
  const warranty=pricingTier==="warranty";
  const draft={warehouseId:warehouse,items:cart.map(i=>({medicineId:i.id,quantity:i.quantity,discount:i.discount,taxRate:i.taxRate??taxRate,...(!warranty&&i.unitPrice?{unitPrice:i.unitPrice,...(i.rememberPrice?{rememberPrice:true as const}:{})}:{})})),discount:globalDiscount,taxRate,customerId:access("/customers/all")==="available"?customer?.id??null:null};
  const signature=JSON.stringify(draft);
  const previewDraft=useMemo(()=>JSON.parse(signature) as typeof draft,[signature]);
  const [cartPreview,setCartPreview]=useState<{signature:string;total?:string;error?:string}|null>(null);
  useEffect(()=>{
    if(showCheckout||!warehouse||!cart.length)return;
    let active=true;
    const timer=window.setTimeout(()=>{
      void quoteSale(previewDraft).then(result=>{
        if(active)setCartPreview({signature,total:result.quote?.total,error:result.error});
      }).catch(()=>{
        if(active)setCartPreview({signature,error:"Could not check the current cart total."});
      });
    },350);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[previewDraft,signature,warehouse,cart.length,showCheckout]);
  const cartTotal=cartPreview?.signature===signature?cartPreview:null;
  const quote=signature===review?.signature ? review.quote : null;
  const subtotalUnits=quote?.lines.reduce((sum,line)=>sum+lineGross(line.unitPrice,line.quantity),BigInt(0))??BigInt(0);
  const subtotal=invoiceAmount(subtotalUnits);
  const discount=invoiceDiscount(subtotalUnits,quote?.net??"0");
  const rounding=invoiceRoundingAdjustment(subtotalUnits,quote?.net??"0");
  const tax=quote?.tax??"0";
  const grandTotal=quote?.total??"0";
  const zero=BigInt(0), totalUnits=invoiceUnits(grandTotal);
  const collected=/^\d{1,22}(\.\d{0,2})?$/.test(amountReceived)?invoiceUnits(amountReceived):zero;
  const difference=collected-totalUnits;
  const change=difference>zero?difference:zero;
  const balance=difference<zero?-difference:zero;
  const scale=BigInt(10000);
  const roundedUp=(totalUnits+scale-BigInt(1))/scale;
  const previousTotal=Object.values(previous).reduce((total,value)=>total+invoiceUnits(value),zero);
  const paying=showCheckout && quote!==null;
  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);

  const handleHold = () => {
    if (cart.length === 0) return;
    setHoldCart({items:[...cart],customer,discount:globalDiscount,tax:taxRate,walkInNote});
    clearCart();
    toast.success("Cart held for later");
  };

  const handleRecall = () => {
    if (holdCart) {
      setCart(holdCart.items);setCustomer(holdCart.customer);setGlobalDiscount(holdCart.discount);setTaxRate(holdCart.tax);setWalkInNote(holdCart.walkInNote);
      setHoldCart(null);
      toast.success("Held cart restored");
    }
  };

  const reviewSale = async () => {
    if (inFlight.current) return;
    inFlight.current=true;
    setBusy(true);
    try {
      if(!warranty&&cart.some(item=>item.unitPrice&&!/^\d{1,10}(\.\d{1,4})?$/.test(item.unitPrice))){
        toast.error("Enter a valid unit selling price, or clear the price override.");
        return;
      }
      if(cart.length>250){
        toast.error("An invoice can include up to 250 different medicines.");
        return;
      }
      const response=await quoteSale(draft);
      if (!response.quote) { toast.error(response.error); return; }
      setReview({quote:response.quote,signature});
      setAmountReceived(response.quote.total);
      if(isScanning) stopScanning();
      setShowCheckout(true);
    } catch { toast.error("Could not load a sale quote."); }
    finally { inFlight.current=false; setBusy(false); }
  };

  const handleCheckout = async () => {
    if (!quote || inFlight.current) return;
    const payload={...draft,...(!draft.customerId&&walkInNote.trim()?{walkInNote:walkInNote.trim()}:{}),quotedLines:quote.lines,quotedTotal:quote.total,payment:paymentMethod,
      paidAmount:amountReceived || "0",previousPayments:Object.entries(previous).map(([saleId,amount])=>({saleId,amount}))};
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
      if (!result.posted) { retry.current=null; setReview(null); setShowCheckout(false); setPrevious({}); toast.error(result.error); return; }
      clearCart();
      publishWorkspaceChange();
      window.dispatchEvent(new Event("pharmadev-notice-read"));
      toast.success("Sale posted.");
      if (access("/sales/invoices")==="available") router.push(`/sales/invoices/${result.posted.id}/receipt`);
      else if (access("/sales/all")==="available") router.push(`/sales/all/${result.posted.id}/receipt`);
    } catch { toast.error("Checkout confirmation was interrupted. Retry with the same payment details."); }
    finally { inFlight.current=false; setBusy(false); }
  };

  const cartIndex=Math.min(cartPage,Math.max(0,cart.length-1));
  return (
    <div inert={busy} className="flex flex-col gap-4 lg:flex-row lg:gap-5 lg:h-[calc(100dvh-7rem)] xl:h-[calc(100dvh-8rem)]">
      {/* Left: Products */}
      {!paying && <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Search & Quick Actions Bar */}
        <div className="bg-card shrink-0 rounded-2xl border border-border p-3 mb-3">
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin p-1 max-lg:max-h-[60dvh]">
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
                      <span className="text-right text-sm font-bold text-primary">{warranty
                        ? med.warrantyPrice===null?"Priced by lot":formatCurrency(med.warrantyPrice)
                        : formatCurrency(med.price)}</span>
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
      </div>}

      {/* Order and payment steps */}
      <div className={cn("w-full shrink-0 flex flex-col self-start bg-card rounded-2xl border border-border",
        paying ? "mx-auto max-w-xl" : "lg:w-[400px] xl:w-[420px]")}>
        <nav aria-label="Checkout steps" className="grid grid-cols-2 gap-2 border-b px-4 py-3 text-sm">
          <span aria-current={!paying?"step":undefined} className={cn("rounded-lg px-3 py-2",!paying?"bg-primary/10 font-semibold text-primary":"text-muted-foreground")}>1. Order</span>
          <span aria-current={paying?"step":undefined} className={cn("rounded-lg px-3 py-2",paying?"bg-primary/10 font-semibold text-primary":"text-muted-foreground")}>2. Payment</span>
        </nav>
        {!paying && <>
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
              <CatalogSelect id="selling-warehouse" label="Selling warehouse" value={warehouse}
                disabled={cart.length>0 || !!holdCart || !warehouses.length} onChange={setWarehouse}
                placeholder="No active warehouse" items={warehouses.map(w=>({value:w.id,label:w.name}))}/>
            </div>
            {access("/customers/all")==="available" && <CustomerPicker customers={[...customers,...added.filter(c=>!customers.some(p=>p.id===c.id))]}
              groups={groups} value={customer} canCreate={canCreateCustomer} onChange={c=>{setPrevious({});setCustomer(c);if(c&&!customers.some(p=>p.id===c.id))setAdded(a=>[...a.filter(p=>p.id!==c.id),c]);}}/>}
            <div className="flex flex-wrap items-center gap-2"><PricingBadge tier={pricingTier}/>
              {warranty&&<span className="text-xs text-muted-foreground">Rates are confirmed against allocated lots at review.</span>}</div>
            {!draft.customerId&&<label className="grid gap-1.5 text-sm font-medium">Walk-in sale notes
              <textarea maxLength={500} rows={2} value={walkInNote} onChange={event=>setWalkInNote(event.target.value)}
                placeholder="Add an internal note about this sale" className="w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm"/>
              <span className="text-xs font-normal text-muted-foreground">Optional · {walkInNote.length}/500</span>
            </label>}
            {!offlineCheckout&&customer && access("/customers/all")==="available" && <OutstandingBalances key={customer.id} customerId={customer.id}/>}
          </div>
        </div>

        {/* Cart Items */}
        <div className="p-3 space-y-2">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-5 text-muted-foreground">
              <div className="w-20 h-20 rounded-2xl bg-muted/50 flex items-center justify-center mb-4">
                <ShoppingCart className="h-10 w-10 opacity-25" />
              </div>
              <p className="text-sm font-medium">Cart is empty</p>
              <p className="text-xs mt-1 text-center">Click on products to add them<br />to the current order</p>
            </div>
          ) : (
            cart.slice(cartIndex,cartIndex+1).map((item) => (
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
                    <p className="text-[11px] text-muted-foreground mt-0.5">{warranty?(item.warrantyPrice===null?"Priced by lot":`${formatCurrency(item.warrantyPrice)} catalog warranty`):`${formatCurrency(item.price)} catalog price`} &middot; {item.batch}</p>

                    {!warranty&&<div className="mt-3 grid gap-2">
                      <label className="grid gap-1 text-xs">Override unit selling price
                        <Input type="text" inputMode="decimal" placeholder="Use allocated stock price"
                          value={item.unitPrice??""} onChange={event=>{
                            const value=event.target.value;
                            if(/^\d{0,10}(\.\d{0,4})?$/.test(value))setCart(items=>items.map(i=>i.id===item.id?{...i,unitPrice:value,rememberPrice:!!value&&i.rememberPrice}:i));
                          }}/>
                      </label>
                      {canSavePrice&&<label className="flex items-start gap-2 text-xs text-muted-foreground">
                        <Checkbox checked={item.rememberPrice??false} disabled={!item.unitPrice}
                          onCheckedChange={checked=>setCart(items=>items.map(i=>i.id===item.id?{...i,rememberPrice:checked===true}:i))}/>
                        Save for allocated lots or the catalog if untracked stock is used
                      </label>}
                    </div>}

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <label className="grid gap-1 text-xs">Item discount (%)
                        <Input type="number" min={0} max={100} step="0.001" value={item.discount}
                          onChange={event=>{const discount=Math.min(100,Math.max(0,Number(event.target.value)));setCart(items=>items.map(i=>i.id===item.id?{...i,discount}:i));}}/>
                      </label>
                      <label className="grid gap-1 text-xs">Item tax (%)
                        <Input type="number" min={0} max={100} step="0.001" value={item.taxRate??""} placeholder={`Default ${taxRate}%`}
                          onChange={event=>{const taxRate=event.target.value===""?undefined:Math.min(100,Math.max(0,Number(event.target.value)));setCart(items=>items.map(i=>i.id===item.id?{...i,taxRate}:i));}}/>
                      </label>
                    </div>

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
                        {warranty?"Priced at review":formatCurrency(Number(item.unitPrice||item.price) * item.quantity * (1 - item.discount / 100))}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
          {cart.length>1&&<div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <Button size="sm" variant="ghost" disabled={cartIndex===0} onClick={()=>setCartPage(cartIndex-1)}>Previous</Button>
            <span aria-live="polite">Item {cartIndex+1} of {cart.length}</span>
            <Button size="sm" variant="ghost" disabled={cartIndex===cart.length-1} onClick={()=>setCartPage(cartIndex+1)}>Next</Button>
          </div>}
        </div>

          <div className="grid gap-3 rounded-b-2xl border-t p-4">
            <div className="grid grid-cols-2 gap-2.5">
              <label className="grid gap-1.5 text-xs font-medium">Default tax (%)
                <Input type="number" min={0} max={100} step="0.01" value={taxRate}
                  onChange={e=>setTaxRate(Math.min(100,Math.max(0,Number(e.target.value))))}/>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">Order discount (%)
                <Input type="number" min={0} max={100} step="0.01" value={globalDiscount}
                  onChange={e=>setGlobalDiscount(Math.min(100,Math.max(0,Number(e.target.value))))}/>
              </label>
            </div>
            <div className="rounded-lg border bg-background p-3" aria-live="polite">
              <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Net total <span className="font-normal text-muted-foreground">(incl. tax)</span></span>
                <strong>{!cart.length?formatCurrency(0):cartTotal?.total!==undefined?formatCurrency(cartTotal.total):cartTotal?.error||!warehouse?"—":"Calculating…"}</strong></div>
              {cartTotal?.error&&cart.length>0&&<p className="mt-1 text-xs text-muted-foreground">{cartTotal.error}</p>}
            </div>
            <Button onClick={reviewSale} disabled={!cart.length || !warehouse || busy}>
              <CreditCard className="size-4" /> {busy ? "Checking stock…" : "Continue to payment"}
            </Button>
          </div>
        </>}

        {paying && <section aria-label="Payment" className="space-y-4 p-4 sm:p-5">
          <PricingBadge tier={quote.pricingTier??"regular"}/>
          <div><h2 className="text-base font-bold">Payment</h2><p className="text-sm text-muted-foreground">{customer?.name || "Walk-in customer"} · {totalItems} units</p>{!draft.customerId&&walkInNote.trim()&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{walkInNote.trim()}</p>}</div>
          <details className="rounded-xl border bg-background p-3 text-sm">
            <summary className="cursor-pointer font-medium">Allocated stock and unit prices</summary>
            <ul className="mt-2 divide-y">{quote.lines.map(line=><li key={line.layerId} className="flex justify-between gap-2 py-2">
              <div><p>{line.name} · {line.lot||"Untracked lot"}</p>
                <p className="text-xs text-muted-foreground">Item discount {Number(line.itemDiscount??0)}% · Tax {Number(line.lineTaxRate??taxRate)}%{line.lineTax!==undefined&&` (${formatCurrency(line.lineTax)})`}</p>
              </div><span className="text-right">{line.quantity} × {formatCurrency(line.unitPrice)}</span>
            </li>)}</ul>
          </details>
          <dl className="space-y-2 rounded-xl border bg-background p-3 text-sm">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatCurrency(subtotal)}</dd></div>
            {Number(discount)>0&&<div className="flex justify-between text-success"><dt>Discount{Number(quote.customerDiscount)>0?` (includes ${Number(quote.customerDiscount)}% customer group discount)`:""}</dt><dd>−{formatCurrency(discount)}</dd></div>}
            {Number(rounding)>0&&<div className="flex justify-between"><dt>Rounding adjustment</dt><dd>{formatCurrency(rounding)}</dd></div>}
            <div className="flex justify-between"><dt>Tax by item</dt><dd>{formatCurrency(tax)}</dd></div>
            <div className="flex justify-between border-t pt-2 font-bold"><dt>Total</dt><dd>{formatCurrency(grandTotal)}</dd></div>
          </dl>
          <div className="grid grid-cols-3 gap-2" aria-label="Payment method">
            {([{id:"cash",label:"Cash",icon:Banknote},{id:"card",label:"Card",icon:CreditCard},{id:"mobile",label:"Mobile",icon:Smartphone}]).filter(method=>!offlineCheckout||method.id==="cash").map(({id,label,icon:Icon})=>
              <Button key={id} type="button" aria-pressed={paymentMethod===id} variant={paymentMethod===id?"default":"outline"}
                onClick={()=>{setPaymentMethod(id);if(id!=="cash"&&collected>totalUnits)setAmountReceived(grandTotal);}}><Icon className="size-4"/>{label}</Button>)}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="amount-collected">{paymentMethod==="cash"?"Cash tendered for this sale":"Payment for this sale"}</Label>
            <Input id="amount-collected" type="number" inputMode="decimal" min={0} step="0.01" max={paymentMethod==="cash"?undefined:quote.total}
              value={amountReceived} onChange={e=>{if(/^\d*(\.\d{0,2})?$/.test(e.target.value))setAmountReceived(e.target.value);}}/>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={()=>setAmountReceived(grandTotal)}>Exact {formatCurrency(grandTotal)}</Button>
              {paymentMethod==="cash" && <Button size="sm" variant="outline" onClick={()=>setAmountReceived(String(roundedUp))}>Round up {formatCurrency(String(roundedUp))}</Button>}
              <Button size="sm" variant="outline" disabled={!customer} onClick={()=>setAmountReceived("0")}>Mark unpaid</Button>
            </div>
          </div>
          {!offlineCheckout&&customer && <OutstandingBalances customerId={customer.id} selection={{currency,amounts:previous,toggle:sale=>setPrevious(current=>{
            const next={...current}; if(Object.hasOwn(next,sale.id))delete next[sale.id];else next[sale.id]=sale.balance;return next;
          })}}/>}
          <dl className="space-y-2 rounded-xl bg-muted p-3 text-sm">
            <div className="flex justify-between"><dt>Payment status</dt><dd className="font-semibold">{!balance?"Paid":collected>0?"Partial":"Unpaid"}</dd></div>
            {balance>0 && <div className="flex justify-between"><dt>Balance due on this sale</dt><dd>{formatCurrency(invoiceAmount(balance))}</dd></div>}
            {previousTotal>0 && <><div className="flex justify-between"><dt>Earlier invoices selected</dt><dd>{formatCurrency(invoiceAmount(previousTotal))}</dd></div>
              <div className="flex justify-between"><dt>Total to collect now</dt><dd>{formatCurrency(invoiceAmount(collected+previousTotal))}</dd></div></>}
            {paymentMethod==="cash" && change>zero && <div className="flex justify-between"><dt>Payment applied to this sale</dt><dd>{formatCurrency(grandTotal)}</dd></div>}
            {paymentMethod==="cash" && <div className="flex justify-between"><dt>Change</dt><dd>{formatCurrency(invoiceAmount(change))}</dd></div>}
          </dl>
          {!customer && balance>0 && <p className="text-sm text-warning">Select a saved customer to leave a balance.</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={()=>setShowCheckout(false)}>Back to order</Button>
            <Button onClick={handleCheckout} disabled={busy || (!customer&&balance>0) || !/^\d+(\.\d{0,2})?$/.test(amountReceived) || (paymentMethod!=="cash"&&collected>totalUnits)}>
              <CheckCircle className="size-4"/> Complete sale
            </Button>
          </div>
        </section>}
      </div>
    </div>
  );
}
