export function sellerRoute(path: string) {
  return ["/", "/dashboard", "/sales", "/sales/pos", "/seller-profile", "/feature-access", "/api/client-notices", "/api/expiry-email/active"].includes(path)
    || /^\/sales\/(?:all|invoices|history|returns)(?:\/|$)/.test(path);
}
