import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { html } from '../studio/worker/server.mjs'
import { ORIGIN, VERSION } from './config.mjs'

export function buildWidget(staticDir) {
  const source = (name) => readFileSync('../studio/worker/' + name, 'utf8')
  const panel = source('panel.html')
    .replaceAll('Sign in with ChatGPT', 'Sign in to FrameLab')
    .replaceAll('/signin-with-chatgpt', '/login')
  // Keep the embedded document small. Do not send every voice recording in
  // resources/read. Only the public sample selected by the user is fetched.
  const sampleRoot = ORIGIN + '/samples/'
  const embeddedPanel = panel
    .replace('data:image/webp;base64,__ART__', sampleRoot + 'studio.webp')
    .replace(
      "appInfo:{name:'FrameLab',version:'2.3.0'}",
      `appInfo:{name:'FrameLab',version:'${VERSION}'}`,
    )
    .replace(/\/\/ Preview speed and pitch[\s\S]*?function playUI/, 'function playUI')
    .replace(
      /function stop\(\)[\s\S]*?function edited\(\)/,
      () =>
        readFileSync('preview-audio.mjs', 'utf8').replace('export function', 'function') +
        '\nfunction edited()',
    )
    .replace(
      / if\(player&&k==='rate'\)[\s\S]*? edited\(\);/,
      " if(k==='gain')previewGain();\n edited();",
    )
    .replace("if(k==='pitch'&&active)", "if((k==='pitch'||k==='rate')&&active)")
  if (
    !embeddedPanel.includes('function stretchVoice') ||
    /blobURL|player\.dataset/.test(embeddedPanel)
  )
    throw Error('Review embedded audio controls after Studio changes')
  const embeddedAssets = {
    host: ORIGIN,
    sounds: JSON.stringify(
      Object.fromEntries(
        Object.keys(JSON.parse(source('voices.txt'))).map((name) => [name, sampleRoot + name + '.mp3']),
      ),
    ),
  }

  // The component is public and identical for all studios. Keep the returned
  // resource self-describing and pin each external asset to this build.
  mkdirSync(staticDir + '/samples', { recursive: true })
  const emit = (ext, body) => {
    const hash = createHash('sha384').update(body).digest()
    const file = '/samples/workbench-' + hash.toString('hex').slice(0, 16) + '.' + ext
    writeFileSync(staticDir + file, body)
    const attrs =
      ' integrity="sha384-' +
      hash.toString('base64') +
      '" crossorigin="anonymous" referrerpolicy="no-referrer"'
    return ext === 'css'
      ? '<link rel="stylesheet" href="' + ORIGIN + file + '"' + attrs + '>'
      : '<script src="' + ORIGIN + file + '"' + attrs + '></script>'
  }
  const document = html(embeddedPanel, source('creative.mjs'), false, embeddedAssets)
    .replace(/<style>([\s\S]*?)<\/style>/, (_, body) => emit('css', body))
    .replace(/<script>([\s\S]*?)<\/script>/, (_, body) => emit('js', body))
  if (
    !document.includes('<script src=') ||
    !document.includes('rel="stylesheet"') ||
    document.length > 4096
  )
    throw Error('Unexpected panel template')
  return document
}
