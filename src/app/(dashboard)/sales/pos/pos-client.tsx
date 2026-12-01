"use client";

import { SearchInput } from "@/components/ui/search-input";
import { useCurrencyFormatter, useMedicineImages } from "@/components/providers/ProjectSettings";
import { useState, useRef, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ShoppingCart, Plus, Minus, Trash2, X, CreditCard, Banknote,
  Smartphone, Printer, ScanBarcode, User, Percent, Receipt, ArrowRight,
  Package, Clock, CheckCircle, ChevronDown, Star, Zap, Tag, Camera, CameraOff, ScanLine,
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

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  type: "regular" | "vip" | "insurance";
  totalOrders: number;
  lastVisit: string;
}

const existingCustomers: Customer[] = [
  { id: "c1", name: "John Smith", phone: "(555) 123-4567", email: "john.smith@email.com", type: "regular", totalOrders: 12, lastVisit: "2024-12-10" },
  { id: "c2", name: "Maria Garcia", phone: "(555) 234-5678", email: "maria.g@email.com", type: "vip", totalOrders: 48, lastVisit: "2024-12-14" },
  { id: "c3", name: "Robert Chen", phone: "(555) 345-6789", email: "r.chen@email.com", type: "insurance", totalOrders: 25, lastVisit: "2024-12-12" },
  { id: "c4", name: "Sarah Johnson", phone: "(555) 456-7890", email: "sarah.j@email.com", type: "regular", totalOrders: 8, lastVisit: "2024-11-28" },
  { id: "c5", name: "Ahmed Hassan", phone: "(555) 567-8901", email: "a.hassan@email.com", type: "vip", totalOrders: 67, lastVisit: "2024-12-15" },
  { id: "c6", name: "Emily Davis", phone: "(555) 678-9012", email: "emily.d@email.com", type: "regular", totalOrders: 5, lastVisit: "2024-12-01" },
  { id: "c7", name: "Michael Brown", phone: "(555) 789-0123", email: "m.brown@email.com", type: "insurance", totalOrders: 31, lastVisit: "2024-12-13" },
  { id: "c8", name: "Lisa Wang", phone: "(555) 890-1234", email: "lisa.w@email.com", type: "regular", totalOrders: 15, lastVisit: "2024-12-08" },
];

const WALKING_CUSTOMER: Customer = { id: "walking", name: "Walking Customer", phone: "", email: "", type: "regular", totalOrders: 0, lastVisit: "" };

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

function printThermalReceipt(invoiceNumber: string, cart: CartItem[], subtotal: number, discount: number, tax: number, grandTotal: number, paymentMethod: string, amountReceived: string, change: number, customerName: string, formatCurrency: (amount: number) => string) {
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
  const timeStr = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const methodLabel = paymentMethod === "cash" ? "CASH" : paymentMethod === "card" ? "CARD" : "MOBILE";
  const itemLines = cart.map(item => {
    const name = item.name.length > 20 ? item.name.substring(0, 20) + "..." : item.name;
    const lineTotal = item.price * item.quantity * (1 - item.discount / 100);
    return `<tr><td>${name}</td><td class="right">${item.quantity}</td><td class="right">${formatCurrency(lineTotal)}</td></tr>`;
  }).join("");

  const html = `<!DOCTYPE html><html><head><title>${invoiceNumber}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: 80mm; font-family: 'Courier New', monospace; font-size: 11px; padding: 2mm; color: #172B2C; }
    .header { text-align: center; border-bottom: 2px dashed #ccc; padding-bottom: 4px; margin-bottom: 4px; }
    .pharmacy-name { font-size: 16px; font-weight: 900; letter-spacing: 1px; }
    .pharmacy-info { font-size: 8px; color: #666; margin-top: 2px; }
    .title { font-size: 11px; font-weight: 700; text-align: center; margin: 4px 0; }
    .invoice-info { font-size: 9px; margin-bottom: 4px; }
    .divider { border-top: 1px dashed #ccc; margin: 4px 0; }
    .divider-thick { border-top: 2px dashed #ccc; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 1px 0; font-size: 10px; vertical-align: top; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .small { font-size: 9px; }
    .center { text-align: center; }
    .total-row { border-top: 1px dashed #003032; padding-top: 2px; font-weight: 700; font-size: 12px; }
  </style></head><body>
    <div class="header">
      <div class="pharmacy-name">PharmaDev</div>
      <div class="pharmacy-info">123 Health Street, Medical District<br/>Tel: (555) 123-4567 | License: PH-2024-001</div>
    </div>
    <div class="title">SALES INVOICE</div>
    <div class="divider"></div>
    <div class="invoice-info">
      <div>Invoice: <span class="bold">${invoiceNumber}</span></div>
      <div>Date: ${dateStr} ${timeStr}</div>
      <div>Cashier: Sarah Mitchell</div>
      ${customerName ? `<div>Customer: ${customerName}</div>` : ""}
    </div>
    <div class="divider"></div>
    <table>
      <tr><td class="bold">Item</td><td class="bold right">Qty</td><td class="bold right">Total</td></tr>
      <div class="divider"></div>
      ${itemLines}
    </table>
    <div class="divider-thick"></div>
    <table>
      <tr><td>Subtotal</td><td class="right">${formatCurrency(subtotal)}</td></tr>
      ${discount > 0 ? `<tr><td>Discount</td><td class="right">-${formatCurrency(discount)}</td></tr>` : ""}
      <tr><td>Tax (10%)</td><td class="right">${formatCurrency(tax)}</td></tr>
      <tr class="total-row"><td class="bold">GRAND TOTAL</td><td class="right bold">${formatCurrency(grandTotal)}</td></tr>
    </table>
    <div class="divider-thick"></div>
    <table>
      <tr><td class="small">Payment Method</td><td class="right small bold">${methodLabel}</td></tr>
      ${paymentMethod === "cash" ? `
        <tr><td class="small">Amount Received</td><td class="right small">${formatCurrency(parseFloat(amountReceived))}</td></tr>
        <tr><td class="small bold">Change</td><td class="right small bold">${formatCurrency(change)}</td></tr>
      ` : ""}
    </table>
    <div class="divider-thick"></div>
    <div class="center" style="margin-top:6px;">
      <div style="font-size:9px;">Thank you for your purchase!</div>
      <div style="font-size:8px;margin-top:2px;">Please keep this receipt for your records.</div>
      <div style="font-size:8px;margin-top:4px;">Powered by PharmaDev v2.4</div>
      <div style="font-size:8px;margin-top:1px;">${dateStr} ${timeStr}</div>
    </div>
  </body>
  </html>`;

  const printWindow = window.open("", "_blank", "width=320,height=600");
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 300);
  } else {
    toast.error("Pop-up blocked. Please allow pop-ups to print receipts.");
  }
}

export default function POSClient({ medicines }: { medicines: PosMedicine[] }) {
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
  const [holdCart, setHoldCart] = useState<CartItem[] | null>(null);
  const [holdCount, setHoldCount] = useState(0);
  const [showHoldWarning, setShowHoldWarning] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer>(WALKING_CUSTOMER);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [showNewCustomerDialog, setShowNewCustomerDialog] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>(existingCustomers);
  const lastScanRef = useRef<string>("");
  const scanTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const customerDropdownRef = useRef<HTMLDivElement>(null);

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
              if (!videoRef.current || !isScanning) return;
              try {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes.length > 0) {
                  const code = barcodes[0].rawValue;
                  if (code !== lastScanRef.current) {
                    lastScanRef.current = code;
                    handleBarcodeScan(code);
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
  const clearCart = () => { setCart([]); setShowCheckout(false); setAmountReceived(""); setGlobalDiscount(0); setSelectedCustomer(WALKING_CUSTOMER); };

  // Close customer dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
        setShowCustomerDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredCustomers = customers.filter((c) =>
    c.name.toLowerCase().includes(customerSearch.toLowerCase()) || c.phone.includes(customerSearch) || c.email.toLowerCase().includes(customerSearch.toLowerCase())
  );

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity * (1 - item.discount / 100), 0);
  const discountAmount = subtotal * (globalDiscount / 100);
  const afterDiscount = subtotal - discountAmount;
  const tax = afterDiscount * 0.1;
  const grandTotal = afterDiscount + tax;
  const change = amountReceived ? parseFloat(amountReceived) - grandTotal : 0;
  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);

  const handleHold = () => {
    if (cart.length === 0) return;
    setHoldCart([...cart]);
    setHoldCount((p) => p + 1);
    clearCart();
    toast.success("Cart held for later");
  };

  const handleRecall = () => {
    if (holdCart) {
      setCart(holdCart);
      setHoldCart(null);
      toast.success("Held cart restored");
    }
  };

  const handleCheckout = () => {
    if (cart.length === 0) { toast.error("Cart is empty"); return; }
    if (paymentMethod === "cash" && (!amountReceived || parseFloat(amountReceived) < grandTotal)) {
      toast.error("Insufficient amount received"); return;
    }
    const invoiceNumber = `PH${Date.now().toString().slice(-8)}`;
    printThermalReceipt(invoiceNumber, cart, subtotal, discountAmount, tax, grandTotal, paymentMethod, amountReceived, change, selectedCustomer.name === "Walking Customer" ? "" : selectedCustomer.name, formatCurrency);
    toast.success("Sale completed!", { description: `Invoice: ${invoiceNumber} | ${formatCurrency(grandTotal)}` });
    clearCart();
    setShowCheckout(false);
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 lg:gap-5 min-h-[calc(100vh-8rem)]">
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
                    med.stock === 0 && "opacity-40 cursor-not-allowed",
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
                  <div className="flex items-end justify-between mt-2">
                    <div>
                      <span className="text-base font-bold text-primary">{formatCurrency(med.price)}</span>
                    </div>
                    <span className={cn("text-[10px] font-medium", med.stock === 0 ? "text-destructive" : isLow ? "text-warning" : "text-muted-foreground")}>
                      {!med.recorded ? "Not recorded" : med.stock === 0 ? "Out of stock" : `${med.stock} left`}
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

          {/* Customer Selector */}
          <div className="relative mt-3" ref={customerDropdownRef}>
            <button
              onClick={() => setShowCustomerDropdown(!showCustomerDropdown)}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl border border-border bg-background text-left hover:border-accent/40 transition-colors"
            >
              <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", selectedCustomer.id === "walking" ? "bg-muted" : selectedCustomer.type === "vip" ? "bg-amber-500/10" : selectedCustomer.type === "insurance" ? "bg-blue-500/10" : "bg-accent/10")}>
                <User className={cn("h-4 w-4", selectedCustomer.id === "walking" ? "text-muted-foreground" : selectedCustomer.type === "vip" ? "text-amber-500" : selectedCustomer.type === "insurance" ? "text-blue-500" : "text-accent")} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">{selectedCustomer.name}</p>
                {selectedCustomer.id !== "walking" && (
                  <p className="text-[10px] text-muted-foreground">{selectedCustomer.phone || selectedCustomer.email}</p>
                )}
              </div>
              {selectedCustomer.type === "vip" && (
                <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20">VIP</span>
              )}
              {selectedCustomer.type === "insurance" && (
                <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/20">INS</span>
              )}
              <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", showCustomerDropdown && "rotate-180")} />
            </button>

            {showCustomerDropdown && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-card rounded-xl border border-border shadow-xl z-50 overflow-hidden">
                {/* Search */}
                <div className="p-2 border-b border-border">
                  <div className="relative">
                    <SearchInput placeholder="Search customers..." value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} autoFocus />
                  </div>
                </div>

                <div className="max-h-64 overflow-y-auto">
                  {/* Walking Customer */}
                  <button
                    onClick={() => { setSelectedCustomer(WALKING_CUSTOMER); setShowCustomerDropdown(false); setCustomerSearch(""); }}
                    className={cn("flex items-center gap-3 w-full px-3 py-2.5 text-left hover:bg-muted transition-colors", selectedCustomer.id === "walking" && "bg-accent/5")}
                  >
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center">
                      <User className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-foreground">Walking Customer</p>
                      <p className="text-[10px] text-muted-foreground">No account required</p>
                    </div>
                    {selectedCustomer.id === "walking" && <CheckCircle className="h-4 w-4 text-accent shrink-0" />}
                  </button>

                  <div className="h-px bg-border mx-3" />

                  {/* Existing Customers */}
                  {filteredCustomers.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-muted-foreground">No customers found</div>
                  ) : (
                    filteredCustomers.map((customer) => (
                      <button
                        key={customer.id}
                        onClick={() => { setSelectedCustomer(customer); setShowCustomerDropdown(false); setCustomerSearch(""); }}
                        className={cn("flex items-center gap-3 w-full px-3 py-2.5 text-left hover:bg-muted transition-colors", selectedCustomer.id === customer.id && "bg-accent/5")}
                      >
                        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", customer.type === "vip" ? "bg-amber-500/10" : customer.type === "insurance" ? "bg-blue-500/10" : "bg-accent/10")}>
                          <span className={cn("text-xs font-bold", customer.type === "vip" ? "text-amber-500" : customer.type === "insurance" ? "text-blue-500" : "text-accent")}>
                            {customer.name.split(" ").map(n => n[0]).join("")}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-medium text-foreground truncate">{customer.name}</p>
                            {customer.type === "vip" && <span className="px-1 py-0.5 rounded text-[8px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">VIP</span>}
                            {customer.type === "insurance" && <span className="px-1 py-0.5 rounded text-[8px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400">INS</span>}
                          </div>
                          <p className="text-[10px] text-muted-foreground">{customer.phone} &middot; {customer.totalOrders} orders</p>
                        </div>
                        {selectedCustomer.id === customer.id && <CheckCircle className="h-4 w-4 text-accent shrink-0" />}
                      </button>
                    ))
                  )}
                </div>

                {/* Add New Customer */}
                <div className="border-t border-border p-2">
                  <button
                    onClick={() => { setShowNewCustomerDialog(true); setShowCustomerDropdown(false); }}
                    className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm font-medium text-accent hover:bg-accent/5 transition-colors"
                  >
                    <Plus className="h-4 w-4" /> Add New Customer
                  </button>
                </div>
              </div>
            )}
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
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="text-foreground font-medium">{formatCurrency(subtotal)}</span>
            </div>
            {globalDiscount > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-success">Discount ({globalDiscount}%)</span>
                <span className="text-success font-medium">-{formatCurrency(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Tax (10%)</span>
              <span className="text-foreground font-medium">{formatCurrency(tax)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold border-t border-border pt-2 mt-2">
              <span className="text-foreground">Total</span>
              <span className="text-primary">{formatCurrency(grandTotal)}</span>
            </div>
          </div>

          {/* Action Buttons */}
          {!showCheckout ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => { toast.info("Printing receipt preview..."); }}
                className="flex-1 h-11"
                disabled={cart.length === 0}
              >
                <Printer className="h-4 w-4 mr-1.5" /> Receipt
              </Button>
              <Button
                onClick={() => setShowCheckout(true)}
                className="flex-1 h-11"
                disabled={cart.length === 0}
              >
                <CreditCard className="h-4 w-4 mr-1.5" /> Pay {formatCurrency(grandTotal)}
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

              {/* Amount Input (Cash) */}
              {paymentMethod === "cash" && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Amount Received</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-4 py-3 rounded-xl border border-border bg-background text-lg font-bold focus:outline-none focus:ring-2 focus:ring-accent/30"
                      autoFocus
                    />
                  </div>
                  {/* Quick Amount Buttons */}
                  <div className="flex gap-1.5">
                    {[grandTotal, Math.ceil(grandTotal), Math.ceil(grandTotal / 5) * 5, Math.ceil(grandTotal / 10) * 10].map((amt, i) => (
                      <button
                        key={i}
                        onClick={() => setAmountReceived(String(amt))}
                        className={cn(
                          "flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
                          parseFloat(amountReceived) === amt
                            ? "border-accent bg-accent/10 text-accent"
                            : "border-border bg-background text-muted-foreground hover:bg-muted"
                        )}
                      >
                        {i === 0 ? "Exact" : formatCurrency(amt)}
                      </button>
                    ))}
                  </div>
                  {amountReceived && parseFloat(amountReceived) >= grandTotal && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-success/10 border border-success/20">
                      <CheckCircle className="h-4 w-4 text-success" />
                      <span className="text-sm font-bold text-success">Change: {formatCurrency(change)}</span>
                    </div>
                  )}
                </div>
              )}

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
                  disabled={paymentMethod === "cash" && (!amountReceived || parseFloat(amountReceived) < grandTotal)}
                >
                  <CheckCircle className="h-4 w-4 mr-1.5" /> Complete Sale
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Customer Dialog */}
      <Dialog open={showNewCustomerDialog} onOpenChange={setShowNewCustomerDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Customer</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => {
            e.preventDefault();
            const form = e.target as HTMLFormElement;
            const name = (form.elements.namedItem("newName") as HTMLInputElement).value;
            const phone = (form.elements.namedItem("newPhone") as HTMLInputElement).value;
            const email = (form.elements.namedItem("newEmail") as HTMLInputElement).value;
            const type = (form.elements.namedItem("newType") as HTMLSelectElement).value as "regular" | "vip" | "insurance";
            const newCustomer: Customer = {
              id: `c${Date.now()}`,
              name,
              phone,
              email,
              type,
              totalOrders: 0,
              lastVisit: new Date().toISOString().slice(0, 10),
            };
            setCustomers((prev) => [newCustomer, ...prev]);
            setSelectedCustomer(newCustomer);
            setShowNewCustomerDialog(false);
            toast.success(`Customer "${name}" added!`);
          }} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="newName">Full Name *</Label>
              <Input id="newName" name="newName" placeholder="e.g. John Smith" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="newPhone">Phone</Label>
                <Input id="newPhone" name="newPhone" placeholder="(555) 000-0000" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="newEmail">Email</Label>
                <Input id="newEmail" name="newEmail" type="email" placeholder="email@example.com" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newType">Customer Type</Label>
              <select id="newType" name="newType" className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/30">
                <option value="regular">Regular</option>
                <option value="vip">VIP</option>
                <option value="insurance">Insurance</option>
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowNewCustomerDialog(false)}>Cancel</Button>
              <Button type="submit">Add Customer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
