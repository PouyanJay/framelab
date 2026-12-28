// Keep the original submitter in the POST. Only one decision is valid for a
// consent form, even when a redirect takes several seconds or the user goes back.
const consentForm = document.getElementById('consent')
const statusLine = document.getElementById('return-status')
function explain(text) {
  consentForm.hidden = true
  statusLine.hidden = false
  statusLine.textContent = text
}
const restart = 'Return to the plugin and choose Connect again for a fresh approval.'
consentForm.addEventListener('submit', (event) => {
  if (consentForm.hidden) return event.preventDefault()
  explain('Returning to ChatGPT…')
  setTimeout(() => explain(restart), 20000)
})
window.addEventListener('pageshow', (event) => {
  if (event.persisted && consentForm.hidden) explain(restart)
})
document.addEventListener('securitypolicyviolation', (event) => {
  if (event.violatedDirective === 'form-action') explain(restart)
})
