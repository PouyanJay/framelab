// Generated version history. Update with npm run release:version from the repository root.
const releases = ["3.8.1","3.8.0","3.7.0","3.6.0","3.5.0"]
export const VERSION = releases[0]
const suffix = version => version.replace(/\.0$/, '').replaceAll('.', '-')
export const workbenches = releases.map(v => 'ui://framelab/workbench-v'+suffix(v)+'.html')
export const widgets = releases.map(v => 'ui://widget/framelab-v'+suffix(v)+'.html')
