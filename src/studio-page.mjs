// Reuse the canonical Studio markup, not a second builder or account implementation.
// Only this section is delivered to the dedicated application document.
export const studioRoutes=['/studio','/studio/new','/studio/keys','/studio/billing'];
export function renderStudioPage(home){
 const start=home.indexOf('<section id="studio"');
 const end=home.indexOf('</section>',start);
 if(start<0||end<0)throw Error('Missing canonical Studio section');
 const section=home.slice(start,end+10).replace(/<div class="fr-studio-launch">[\s\S]*?<\/div>/,'');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>MCP Studio | MCP Foundry</title>
 <link rel="stylesheet" href="/style.css?v=74"><link rel="stylesheet" href="/premium.css?v=74"><link rel="stylesheet" href="/expansion.css?v=74"><link rel="stylesheet" href="/growth.css?v=74"><link rel="stylesheet" href="/ui-system.css?v=74"><link rel="stylesheet" href="/foundry-shell.css?v=16"><link rel="stylesheet" href="/product-craft.css?v=74"><link rel="stylesheet" href="/product-quality.css?v=74"><link rel="stylesheet" href="/frontier-reference.css?v=8"><link rel="stylesheet" href="/identity.css?v=74"><link rel="stylesheet" href="/studio-route.css?v=1"><script src="/foundry-shell.js?v=16"></script></head>
 <body class="pq-public fr-focused-studio studio-route"><a class="skip-link" href="#main">Skip to content</a><header class="studio-route-header"><a href="/workspace"><strong>MCP Foundry</strong> / Workspace</a><nav aria-label="Application navigation"><a href="/workspace">Overview</a><a href="/studio">Servers</a><a href="/studio/new">New server</a><a href="/studio/keys">API keys</a><a href="/studio/billing">Billing</a><a href="/workflows">Workflows</a><a href="/account.html">Account</a><button id="nav-login" type="button">Sign in</button></nav></header><main id="main">${section}</main><div class="toast hidden" role="status" id="toast"></div><script type="module" src="/identity.js?v=studio-route-1"></script><script type="module" src="/app.js?v=studio-route-1"></script></body></html>`;
}
