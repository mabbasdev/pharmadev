// Shared by Next's normal 404 and by Proxy, which must return a real HTTP 404
// before rendering any protected route.
const styles = `
.pd-missing{box-sizing:border-box;min-height:100dvh;display:grid;place-items:center;background:#003032;color:#fff;padding:1rem;font-family:system-ui,sans-serif;text-align:center}
.pd-missing main{width:100%;max-width:28rem}
.pd-missing-brand{display:inline-flex;align-items:center;gap:.5rem;font-size:1.5rem;font-weight:700}
.pd-missing-brand span{width:2.5rem;height:2.5rem;border-radius:.75rem;background:#c9f15a;color:#003032;display:grid;place-items:center}
.pd-missing-copy{padding:2.5rem 0}
.pd-missing-copy strong{display:block;font-size:4.5rem;line-height:1;color:#c9f15a}
.pd-missing-copy h1{font-size:1.5rem;font-weight:700;margin:1rem 0 .5rem}
.pd-missing-copy p{color:#94a3b8;margin:0}
.pd-missing-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:.75rem}
.pd-missing-actions a,.pd-missing-activate{min-height:2.75rem;display:inline-flex;align-items:center;justify-content:center;padding:0 1rem;border-radius:.5rem;font-size:.875rem;font-weight:600;text-decoration:none}
.pd-missing-home{background:#c9f15a;color:#003032}
.pd-missing-back{color:#fff;border:1px solid #81989a}
.pd-missing-activate{color:#c9f15a;text-decoration:underline;text-underline-offset:.2em;margin-top:1rem}
.pd-missing a:focus-visible{outline:2px solid white;outline-offset:3px}
`;

export function missingPageMarkup(activationKey = "") {
  // The only variable in the markup is a restricted URL fragment.
  const link = /^[a-zA-Z0-9_-]{32,128}$/.test(activationKey)
    ? `<a class="pd-missing-activate" href="/access/activate#${activationKey}">Open admin sign-in (development)</a>`
    : "";
  return `<style>${styles}</style><div class="pd-missing"><main>
    <div class="pd-missing-brand"><span><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7zM8 9l7 7"/></svg></span>PharmaDev</div>
    <div class="pd-missing-copy"><strong>404</strong><h1>Page Not Found</h1><p>Sorry, the page you are looking for doesn't exist or has been moved.</p></div>
    <div class="pd-missing-actions"><a class="pd-missing-home" href="/dashboard">Go to Dashboard</a>
      <a class="pd-missing-back" href="/" onclick="if(history.length&gt;1){event.preventDefault();history.back()}">Go Back</a></div>
    ${link}</main></div>`;
}
