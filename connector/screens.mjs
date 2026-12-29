const escape = (value) => String(value).replace(/[&<>"']/g, (s) => '&#' + s.charCodeAt(0) + ';')
export function page(title, body, headers = new Headers(), status = 200, consentForm = false) {
  headers.set('Content-Type', 'text/html; charset=utf-8')
  // Chromium can apply form-action to every redirect after the form POST,
  // including ChatGPT's return to the developer dashboard. Registration and
  // grant issuance still accept only the exact ChatGPT callback patterns.
  const formTargets = consentForm ? ' https://chatgpt.com https://platform.openai.com' : ''
  headers.set(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'" +
      formTargets,
  )
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<title>${escape(title)} · FrameLab</title><link rel="icon" href="/media/slate.svg"><style>
@font-face{font-family:Manrope;src:url(/media/manrope.woff2) format('woff2');font-weight:200 800;font-display:swap}
*{box-sizing:border-box}body{margin:0;background:black;color:#f9f6f2;font:1rem/1.6 Manrope,system-ui}
main{width:min(100% - 2.7rem,26rem);min-height:100svh;margin:auto;display:flex;flex-direction:column;justify-content:center;padding:2rem 0}
header{display:flex;align-items:center;gap:.65rem;font-size:1.25rem;font-weight:780;letter-spacing:-.045em}
img{width:2rem;height:2rem}h1{font-size:clamp(1.75rem,7vw,2.2rem);line-height:1.12;letter-spacing:-.045em;margin:2.3rem 0 .7rem}
h2,summary{font-size:1rem;font-weight:650}p,li{color:#b7b7ba;margin:.4rem 0 1rem}ul{padding-left:1.2rem;margin:.4rem 0}li{margin:.2rem 0}li::marker{color:#ff893e}
a{color:#f3ad78;text-underline-offset:.25em}b,strong{color:#fff;overflow-wrap:anywhere}
button,input,.action{display:block;width:100%;height:3.1rem;padding:0 1.1rem;border:0;border-radius:.85rem;font:inherit;font-weight:680;margin:.6rem 0}
button,.action{display:grid;place-items:center;background:#202023;cursor:pointer;color:#fff;text-decoration:none}
button.primary,.action{background:#ff964f;color:#140900}button:disabled{opacity:.55}
[hidden]{display:none!important}#status:not(:empty){margin:.5rem 0}#passkey-help{color:#c7c4c1}
button:hover,a:hover{filter:brightness(1.14)}:focus-visible{outline:2px solid #ffa877;outline-offset:3px}
input{background:#111;border:1px solid #454546;color:white}summary{cursor:pointer;color:#b6b6bb}
details{margin:1rem 0}footer,small{font-size:.885rem;color:#afacaa}footer{margin-top:2rem;display:flex;gap:1.15rem;flex-wrap:wrap}
footer a{color:inherit}form,section{margin:.55rem 0}output{color:#ffc08d}code{word-break:break-all}
</style></head><body><main><header><img src="/media/slate.svg" alt="">FrameLab</header>
<h1>${escape(title)}</h1>${body}
<footer><a href="/privacy">Privacy</a><a href="https://framelab.pouyan.ai/terms/">Terms</a><a href="https://framelab.pouyan.ai/support/">Support</a></footer>
</main></body></html>`,
    { headers, status },
  )
}
export function login(demo) {
  return page(
    'Open your studio',
    `<p>Use a passkey to keep your drafts in sync with ChatGPT.</p>
<button id="signin" class="primary">Sign in with a passkey</button>
<button id="create">Create a new studio</button>
<output role="status" id="status"></output>
<small id="passkey-help" hidden></small>
<small id="setup-note">Creating a studio? Save its passkey on your device. Your private beta drafts stay separate.</small>
${demo ? '<details><summary>OpenAI reviewer access</summary><form id="review"><label>Username<input type="text" value="reviewer" readonly autocomplete="username"></label><label>Reviewer password<input type="password" id="review-key" autocomplete="current-password" required maxlength="128"></label><button>Open sample studio</button></form></details>' : ''}
<script type="module" src="/sign-in.js"></script>`,
  )
}
function label(user) {
  return user.id.startsWith('review-') ? 'Sample studio' : 'Studio ' + escape(user.id.slice(0, 8))
}
export function consent(user, info, handle, headers) {
  return page(
    'Connect to ChatGPT?',
    `<p><strong>${label(user)}</strong> will share access with <b>${escape(info.redirectHost)}</b>.</p>
<small>App name supplied at registration · ${escape(info.clientName)}</small>
<ul><li>Read briefs and compare narrators</li><li>Read and manage your project templates and defaults</li>
<li>Read, create, edit and delete your drafts</li></ul>
<p>${user.id.startsWith('review-') ? 'The sample studio has no upload access.' : 'Only you can approve a YouTube upload in the web studio. This connection cannot upload videos.'}</p>
<form method="post" action="/authorize" id="consent">
<input type="hidden" name="handle" value="${escape(handle)}">
<button name="decision" value="approve" class="primary">Allow access</button>
<button name="decision" value="deny">Cancel</button></form>
<output id="return-status" role="status" hidden></output>
<small>Permission · ${escape(info.scope.join(', '))}</small>
<script defer src="/media/consent.js"></script>`,
    headers,
    200,
    true,
  )
}
export function account(user, revoked) {
  return page(
    label(user),
    `<p>${revoked ? 'ChatGPT access has been revoked.' : 'Manage this studio and its connection to ChatGPT.'}</p>
<a class="action" href="/">Open studio</a>
<form method="post" action="/logout"><button>Sign out on this device</button></form>
<form method="post" action="/disconnect"><button>Disconnect ChatGPT</button></form>
${
  user.id.startsWith('review-')
    ? '<p>This account is limited to sample data. Uploads are off.</p>'
    : '<details><summary>Delete this studio</summary><p>This permanently deletes this studio, settings, drafts and sign-in access. YouTube videos are unaffected.</p><form method="post" action="/delete"><label>Type DELETE to confirm<input name="confirm" required pattern="DELETE" autocomplete="off"></label><button>Delete permanently</button></form></details>'
}`,
  )
}
export function privacy(vercel = false) {
  const hosts = vercel ? 'Vercel and Neon Postgres' : 'Cloudflare'
  const policies = vercel
    ? '<a href="https://vercel.com/legal/privacy-policy">Vercel privacy policy</a> and <a href="https://neon.com/privacy-policy">Neon privacy policy</a>'
    : '<a href="https://www.cloudflare.com/privacypolicy/">Cloudflare privacy policy</a>'
  return page(
    'Connector privacy',
    `<p>This public FrameLab connector runs on ${hosts}. It stores a random account ID, a public passkey credential, settings, and release drafts. Your device keeps the passkey secret. No email or channel login is required to prepare a video.</p>
<h2>Access and retention</h2><p>After you approve, ChatGPT can use the tools listed on the consent screen. Your session cookie lasts up to seven days. The server keeps short-lived sign-in challenges and temporary rate counters. Authorization records are managed separately and expire or are revoked.</p>
<p>Settings and drafts remain until deleted. Use <a href="/account">your account</a> to revoke ChatGPT or delete your studio. Retain your passkey for access. FrameLab cannot recover it. Deleting a studio leaves ChatGPT conversations and published videos unchanged.</p>
<h2>Optional YouTube access</h2><p>Connect YouTube grants read access to channels and videos. You approve uploads and edits separately. The web studio sends these changes directly to Google. Access tokens stay in the tab. Review accounts cannot connect to YouTube.</p>
<p>See the <a href="https://framelab.pouyan.ai/privacy/">FrameLab privacy policy</a> and the ${policies}. For help, contact <a href="mailto:contact@pouyan.ai">contact@pouyan.ai</a>.</p>`,
  )
}
