import {
  browserSupportsWebAuthn,
  startRegistration,
  startAuthentication,
} from '@simplewebauthn/browser'
const $ = (id) => document.getElementById(id)
const status = $('status')
const help = $('passkey-help')
const inChatGPT = location.pathname === '/authorize'
const guidance = inChatGPT
  ? 'Using a remote browser? Start a new connection from ChatGPT Plugins on your phone or computer.'
  : 'Open FrameLab directly in Safari or Chrome on a device with passkeys enabled.'
const labels = { login: $('signin').textContent, create: $('create').textContent }
const buttons = { login: $('signin'), create: $('create') }
function explain(message, hint = '') {
  status.textContent = message
  help.textContent = hint
  help.hidden = !hint
  $('setup-note').hidden = Boolean(message)
}
async function send(path, data) {
  const response = await fetch('/session/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'error',
  })
  if (!response.ok) throw Error('Request failed', { cause: response.status })
  return response.json()
}

// When a slow challenge request outlasts the tap, wait for a fresh gesture.
// Only unattempted options live here. Never reuse a submitted challenge.
let pending
async function attempt(action) {
  const ready = pending
  pending = undefined
  buttons.login.textContent = labels.login
  buttons.create.textContent = labels.create
  const controls = document.querySelectorAll('button')
  controls.forEach((b) => (b.disabled = true))
  explain('Connecting…')
  let stage = 'start'
  try {
    if (action === 'demo') {
      await send('review', { key: $('review-key').value.trim() })
      $('review-key').value = ''
    } else {
      if (!browserSupportsWebAuthn() || !navigator.credentials) {
        explain('Passkeys are unavailable in this browser.', guidance)
        return
      }
      let optionsJSON
      if (ready?.action === action && Date.now() < ready.until) {
        optionsJSON = ready.optionsJSON
      } else {
        const until = Date.now() + 120000
        optionsJSON = await send('start', { action })
        if (navigator.userActivation?.isActive === false) {
          pending = { action, optionsJSON, until }
          buttons[action].textContent = action === 'create' ? 'Save passkey' : 'Use passkey'
          explain('Tap again to open your passkey manager.')
          return
        }
      }
      stage = 'passkey'
      explain(
        action === 'create' ? 'Save the passkey on your device.' : 'Choose your FrameLab passkey.',
      )
      const credential =
        action === 'create'
          ? await startRegistration({ optionsJSON })
          : await startAuthentication({ optionsJSON })
      stage = 'verify'
      explain('Verifying…')
      await send('verify', { credential })
    }
    stage = 'redirect'
    if (inChatGPT) location.reload()
    else {
      const next = new URLSearchParams(location.search).get('return_to')
      location.replace(['/?view=jobs', '/?view=channel'].includes(next) ? next : '/')
    }
  } catch (error) {
    if (error.cause === 429) explain('Too many attempts. Wait a minute and try again.')
    else if (action === 'demo') explain('Could not open the sample studio. Check your review code.')
    else if (stage === 'passkey') {
      if (error.name === 'InvalidStateError')
        explain('This passkey already exists. Choose Sign in with a passkey.')
      else
        explain(
          action === 'create' ? 'Passkey setup didn’t finish.' : 'Passkey sign-in didn’t finish.',
          guidance,
        )
    } else if (stage === 'verify' && action === 'create')
      explain('Couldn’t confirm your studio. If you saved a passkey, try signing in with it first.')
    else explain('Couldn’t complete the request. Check your connection and try again.')
  } finally {
    if (stage !== 'redirect') controls.forEach((b) => (b.disabled = false))
  }
}
$('signin').onclick = () => attempt('login')
$('create').onclick = () => attempt('create')
$('review')?.addEventListener('submit', (e) => {
  e.preventDefault()
  attempt('demo')
})
