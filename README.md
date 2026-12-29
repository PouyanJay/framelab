<p align="center">
  <a href="https://framelab.pouyan.ai/"><img src="website/media/studio.webp" alt="FrameLab — a clapperboard, microphone and amber play button on a black studio set" width="100%"></a>
</p>

<h1 align="center">FrameLab</h1>

<p align="center"><strong>Direct a video in conversation. Keep the final cut in your hands.</strong></p>

<p align="center">
  <a href="https://studio.framelab.pouyan.ai/"><strong>Open Studio</strong></a>
  &nbsp; · &nbsp;
  <a href="https://framelab.pouyan.ai/#example">Watch the example</a>
  &nbsp; · &nbsp;
  <a href="#run-locally">Run locally</a>
  &nbsp; · &nbsp;
  <a href="https://framelab.pouyan.ai/support/">Get help</a>
</p>

FrameLab is a free video workspace for ChatGPT. Start with a question, a line of dialogue, or a rough cut. Describe the result you want in your own words. Open the controls when you want to make a specific choice about the voice, composition, pacing, or release.

**Availability** · The [web studio](https://studio.framelab.pouyan.ai/) is live. The ChatGPT integration is in private development. The [public connector](connector/#deploy-on-vercel) supports Vercel deployment, passkey sign-in and OAuth registration for the directory release. Public directory access and general YouTube upload access are pending.

Use `npm run release:version -- X.Y.Z` to synchronize every package and website before a release. Follow [AGENTS.md](AGENTS.md) to stage the two Sites, verify the Vercel deployment and read back both installed ChatGPT packages. The `verified-release` branch identifies the last commit that passed the managed release checks.

## Try a shot

> Follow one raindrop from a rooftop to the river. Give me a 45-second vertical film. Let the sound change every time the surface changes. Hold the first line of narration until we hit the street.

1. Type or dictate your idea in **Brief**, or select **Guide me** for four short questions. Skip a question to keep your current setting. **Finish** returns you to the same brief.
2. Choose a format and deliverable. **Find a topic** offers three starter ideas, or three angles on an existing prompt. **Research with ChatGPT** opens a separate request for sourced suggestions.
3. Open **Visual direction** to try 18 palette and type pairings or match up to five images. In **Match reference**, adjust the colors, percentages, lighting and contrast. **Match frame** appears when the images share a supported aspect ratio. Select **Apply direction** to update the brief. Images stay on your device.
4. In **Voice**, play or pause a sample and select a narrator by name. **All 9 voices** expands the list. Speed, pitch and gain affect playback. Accent and tone guide the build.
5. Open **More settings → Length** for presets and **Custom length**. Choose the audience, languages, extras and sound. Under **Video**, choose 9:16, 1080p and 60 fps. Resolve conflicts and select **Review package**.
6. Inside ChatGPT, select **Build in this chat**. On the connected website, use **Continue in ChatGPT** first. This saves a private draft and opens it in the same FrameLab account. The independent private Studio and the offline design preview cannot send to the connector.

Under **More settings**, **Creative team** lets you assign roles, add notes and set review and retry limits. **Production schedule** starts on **Manual**. Choose **Once** or **Repeat**, set the time and time zone, then select **Review schedule**. A task starts only after ChatGPT confirms it. Manage YouTube release timing separately in **Publish**.

Dictation uses your browser’s speech service where available. Tap the microphone, stop to review, then check to insert the words or cancel to discard them. Inserting text leaves it editable. You can also use your keyboard’s microphone.

Select a pencil in **Review package** to edit a section. **Done** updates the brief and **Cancel** restores it. Inside ChatGPT, **Edit as text** changes only the outgoing message. Enter in the main idea box opens the review. Shift+Enter adds a line. Sending always takes a separate action.

The connected version also opens these controls inside ChatGPT. Rendering, speech generation, and scheduling depend on the tools available in the chat. Export settings describe the intended result. Check the finished file before release.

## One scene, three readings

Hear the same line against the same shot. Each link opens a short example with sound.

| Narrator | Delivery | Landscape | Vertical |
| --- | --- | --- | --- |
| Ellis | Understated | [16:9](https://framelab.pouyan.ai/media/cradle-ellis.mp4) | [9:16](https://framelab.pouyan.ai/media/tall-ellis.mp4) |
| Mira | Clear | [16:9](https://framelab.pouyan.ai/media/cradle-mira.mp4) | [9:16](https://framelab.pouyan.ai/media/tall-mira.mp4) |
| Reed | Energetic | [16:9](https://framelab.pouyan.ai/media/cradle-reed.mp4) | [9:16](https://framelab.pouyan.ai/media/tall-reed.mp4) |

## How it works

The browser and the in-chat panel share a [settings schema](studio/worker/creative.mjs) and [interface](studio/worker/panel.html). You can override a setting for one video without changing your defaults. Open **More settings → Creative team** for roles and review passes. **Production schedule** prepares a request to create the video. A run starts only after a scheduling tool confirms it. Set YouTube release timing separately in **Publish**.

| Creator action | MCP tools | Stored effect |
| --- | --- | --- |
| Explore a brief or compare voices | `show_studio`, `production_context` | Read only |
| Keep or clear a workspace preference | `save_preferences`, `reset_preferences` | Updates this creator’s defaults |
| Prepare a release | `create_job`, `list_jobs` | Creates or reads private drafts |
| Revise or remove a release | `update_job`, `remove_job` | Checks ownership and revision before writing |

A release draft contains metadata. Saving one never starts a render, schedules a background job, or uploads a file. Removing a draft leaves YouTube unchanged.

### Brief preferences

Select **Refine in chat** next to **Review package** to discuss the brief. Use **Brief → Templates → Save current settings** to name a setup. Open a saved draft in Publish and return to Brief to capture that project. Choose a template to start a fresh project, or apply one to an unsaved brief while keeping its words. Use the menu next to a template to rename, replace, delete or make it the default.

Templates keep visual direction, palette shares, typography, narrator tuning, production roles and recurring timing, export targets, and the writing styles for YouTube. Release preferences are opt-in. Always confirm the channel, disclosures, approvals and dates for a new release. Original reference images remain on the device. Only the settings extracted from them are reusable. Existing defaults appear as **My defaults**. The two installations keep separate private libraries. More settings remembers its open or closed state on supported devices. Speech recognition is optional. A browser may process audio through its speech service. FrameLab receives the text you choose to insert and does not store recordings. If microphone access is unavailable, use keyboard dictation.

### YouTube writing

Choose title and description styles in **Publish → New videos**. **Custom** accepts typed or dictated direction. **Write my own** keeps your text. For full videos and packaging, review the choices with the brief, then send the request in ChatGPT. The connected workflow saves an editable private draft. A one-time text override leaves the answer in chat.

ChatGPT can return three titles and one description to the requested revision. Reopen **Publish** to review them. Switch titles, revise the text, or regenerate one field and compare it with the previous wording. Approve both before marking ready. Editing the wording requires another approval. YouTube transfer still requires a separate confirmation.

### YouTube and privacy

On the web, **Publish → Connect YouTube** starts with read access. Pick a channel if Google returns several. The channel name opens the same menu in both views. Use it to switch channels, try another Google account or disconnect. Selected channels stay in this browser tab. In ChatGPT, open the matching web studio for Google authorization.

[Publish → Existing videos](https://studio.framelab.pouyan.ai/#channel) opens the editor for existing videos. Select up to ten uploads and compare your changes before applying them. You can edit titles, descriptions, tags, visibility, eligible release times and thumbnails. This keeps the existing video and URL. Access may be limited to Google test users.

The editor starts with read access. It asks for editing permission when you apply a change. The browser checks the channel and video details again before writing. YouTube processes videos individually. Check the results if a batch stops partway through. Google tokens stay in the browser and go directly to Google. The ChatGPT connector cannot make channel changes.

For writing suggestions, choose **Edit with ChatGPT** and **Copy for ChatGPT**. Review the selected details before pasting them into your chat. Paste the returned JSON back into the editor to preview it. Suggestions can only change titles, descriptions and tags.

[Publish → New videos](https://studio.framelab.pouyan.ai/#jobs) opens your release drafts. Save a draft and select **Mark ready**. For enabled testers, **Allow uploads** requests upload permission separately. Google must confirm the selected channel before you can attach a file. The uploader asks for a ready draft, a local video, and a final review of the destination and visibility. The browser sends the approved video directly to Google. The Google access token stays in page memory. Creators can also finish in [YouTube Studio](https://studio.youtube.com/).

[Privacy policy](https://framelab.pouyan.ai/privacy/) · [Terms](https://framelab.pouyan.ai/terms/) · [Support](https://framelab.pouyan.ai/support/)

## Run locally

Use **Node.js 24** and npm for Studio. Python 3 is optional for the static site. The following checks use an in-memory database and sample data. They require no API keys.

```sh
git clone https://github.com/PouyanJay/framelab.git
cd framelab
node tools/check-release.mjs
cd studio
node worker/check.mjs
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173/brief). See the [Studio notes](studio/README.md) for local identity, database setup and the production build. To serve the marketing site independently, run this from the repository root.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory website
```

Open [localhost:8080](http://localhost:8080/). The website’s Studio links point to the live deployment.

## Source map

| Path | What lives here |
| --- | --- |
| [studio/worker](studio/worker/) | Studio UI, creative settings, MCP service, upload flow and contract tests |
| [studio/drizzle](studio/drizzle/) | SQLite migrations for preferences and release drafts |
| [connector](connector/) | Independent OAuth service, passkey sign-in, reviewer studio, integration tests and directory build |
| [plugin](plugin/) | Base manifest, private beta connection settings, skill, artwork and review cases |
| [website](website/) | Homepage, demo clips, timed captions, support and policy pages |
| [tools](tools/) | Release checks and reproducible draft packaging |

For changes, run `node tools/check-release.mjs` from the root, then run `node worker/check.mjs` and `npm run build` inside `studio/`. Use [the release notes](plugin/README.md) for packaging and the separate checks that need a live ChatGPT connection.

## Credits

Created by [Pouyan Jahangiri](https://pouyan.ai). Code is available under the [MIT license](LICENSE). The bundled [Hugeicons](website/media/hugeicons-license.txt), [Manrope](website/media/manrope-license.txt), [Inter](website/media/inter-license.txt), [Newsreader](website/media/newsreader-license.txt) and [vendored UI styles](studio/vendor/shadcn-tailwind-4.13.0.LICENSE.md) retain their respective licenses.
