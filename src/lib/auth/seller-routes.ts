export function sellerRoute(path: string) {
  return ["/", "/dashboard", "/sales", "/sales/pos", "/seller-profile", "/seller-profile/pdf", "/feature-access", "/api/client-notices", "/api/expiry-email/active", "/customers", "/customers/all", "/customers/all/new", "/delivery", "/delivery/orders", "/delivery/orders/export", "/delivery/riders", "/reports", "/reports/sales", "/reports/sales/download", "/notifications", "/api/workspace-notifications"].includes(path)
    || /^\/customers\/all\/[\da-f-]{36}$/i.test(path)
    || /^\/sales\/(?:all|invoices|history|returns)(?:\/|$)/.test(path);
}
