// Included only in studio-preview.html. No Google SDK, API requests, file selection or persistent storage.
const channelDesk = (() => {
  const examples = [
    { title: 'Field Notes', handle: '@fieldnotes-example', video: 'The path of a raindrop' },
    { title: 'Motion Lab', handle: '@motionlab-example', video: 'Light through a prism' },
  ].map((channel, i) => ({ ...channel, id: 'sample-' + i }))
  let choices = [], active = null
  return {
    enabled: true,
    status: () => ({ choices, active, connected: !!choices.length }),
    prepare() {},
    connect() { choices = examples },
    choose(index) { active = choices[index] },
    disconnect() { choices = []; active = null },
    view() {
      return '<div class="yt-stack"><div class="yt-intro"><h2>' + glyph('video') + 'Existing videos</h2>' +
        (active ? '<p>Sample channel · ' + active.title + '</p></div><div class="plan-row">' + glyph('play') + active.video + '</div>'
          : '<p>Choose a sample channel above to preview its videos.</p></div>') + '</div>'
    },
    bind() {},
  }
})()
function uploadView() {
  return current?.state === 'ready' ? '<p>Uploads are off in this preview.</p>' : ''
}
function bindUpload() {}
const samples = new Map()
async function previewCall(name, args) {
  if (name === 'show_studio') return { preferences: {}, tab: 'brief' }
  if (name === 'list_jobs') return { jobs: [...samples.values()].reverse() }
  if (name === 'remove_job') return samples.delete(args.id)
  if (name === 'create_job' || name === 'update_job') {
    const { topic, id = crypto.randomUUID(), state = 'draft', updated, ...preferences } = args
    if (!topic.trim() && !preferences.title.trim()) throw Error('Add a title or a topic first.')
    const job = { topic, id, state, preferences, updated: Date.now() }
    samples.set(id, job)
    return { job }
  }
  throw Error('Unavailable in the design preview.')
}
