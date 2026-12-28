import { startRegistration, startAuthentication } from '@simplewebauthn/browser'
const $ = (id) => document.getElementById(id)
async function send(path, data) {
  const response = await fetch('/session/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'error',
  })
  if (!response.ok) throw Error('Sign-in could not be verified. Try again.')
  return response.json()
}
async function attempt(action) {
  const buttons = document.querySelectorAll('button')
  buttons.forEach((b) => (b.disabled = true))
  $('status').textContent = 'Connecting…'
  try {
    if (action === 'demo') {
      await send('review', { key: $('review-key').value.trim() })
      $('review-key').value = ''
    } else {
      const optionsJSON = await send('start', { action })
      const credential =
        action === 'create'
          ? await startRegistration({ optionsJSON })
          : await startAuthentication({ optionsJSON })
      await send('verify', { credential })
    }
    if (location.pathname === '/authorize') location.reload()
    else
      location.replace(
        new URLSearchParams(location.search).get('return_to') === '/?view=jobs'
          ? '/?view=jobs'
          : '/',
      )
  } catch (error) {
    $('status').textContent =
      error.name === 'NotAllowedError'
        ? 'Sign-in canceled. You can try again.'
        : 'Could not sign in. Use your existing passkey or try again.'
    buttons.forEach((b) => (b.disabled = false))
  }
}
$('signin').onclick = () => attempt('login')
$('create').onclick = () => attempt('create')
$('review')?.addEventListener('submit', (e) => {
  e.preventDefault()
  attempt('demo')
})
