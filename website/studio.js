(() => {
  'use strict';
  const one = s => document.querySelector(s);
  const all = s => Array.from(document.querySelectorAll(s));
  const film = one('#film'), screen = one('#screen'), scrub = one('#scrub');
  const track = one('#subtitles'), captions = one('#captions'), cc = one('#cc');
  const notice = one('#notice'), clock = one('#clock'), voices = all('.voice');
  const tabs = all('[role="tab"]'), formats = all('[data-format]'), rates = all('[data-rate]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const label = (el, value) => el.setAttribute('aria-label', value);
  const press = (el, value) => el.setAttribute('aria-pressed', String(value));
  const light = (el, value) => el.classList.toggle('is-on', value);
  const showExample = () => one('#example').scrollIntoView({block:'start'});
  let current = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
  function showPage(key) {
    const index = tabs.findIndex(t => t.dataset.page === key);
    if (index < 0 || index === current) return;
    const next = one('#pane-' + key);
    const distance = index > current ? 14 : -14;
    current = index;
    next.style.setProperty('--enter', distance + 'px');
    tabs.forEach((tab, n) => {
      tab.setAttribute('aria-selected', String(n === index));
      tab.tabIndex = n === index ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = n !== index;
    });
    one('.tabs').style.setProperty('--position', (index * 100) + '%');
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => showPage(tab.dataset.page);
    tab.onkeydown = e => {
      const next = {ArrowLeft:(i + tabs.length - 1) % tabs.length,
                    ArrowRight:(i + 1) % tabs.length, Home:0, End:tabs.length - 1}[e.key];
      if (next === undefined) return;
      e.preventDefault();
      tabs[next].focus();
      tabs[next].click();
    };
  });
  function deepLink() {
    const key = location.hash.slice(1);
    if (tabs.some(t => t.dataset.page === key)) {
      showPage(key);
      showExample();
    }
  }
  one('.explore').onclick = event => {
    event.preventDefault();
    showExample();
    tabs[current].focus({preventScroll:true});
  };
  window.addEventListener('hashchange', deepLink);
  if (location.hash) deepLink();
  one('[data-show]').onclick = e => {
    e.preventDefault();
    showPage('voice');
    showExample();
    one('#tab-voice').focus({preventScroll:true});
  };

  let narrator = 'ellis', format = 'cradle', rate = 1;
  let interacted = false, autoPreview = false, request = 0, frame;
  let stops = all('.voice[data-key=ellis] stop');
  const mainButton = one('.watch');
  const touch = one('#touch'), toggle = one('#toggle'), sound = one('#sound');
  function updateButtons() {
    const playing = !film.paused && !film.ended;
    const audible = playing && !film.muted;
    const verb = playing ? 'Pause' : 'Play';
    screen.classList.toggle('playing', playing);
    light(toggle, playing);
    label(toggle, verb);
    label(touch, verb + ' preview');
    light(sound, !film.muted);
    label(sound, film.muted ? 'Unmute' : 'Mute');
    light(mainButton, audible);
    mainButton.querySelector('span').textContent = audible ? 'Pause demo' : 'Play demo';
    label(one('.art-play'), (audible ? 'Pause' : 'Play') + ' the example film');
    for (const voice of voices) {
      const selected = voice.dataset.key === narrator;
      const on = selected && audible;
      voice.classList.toggle('current', selected);
      light(voice, on);
      press(voice, on);
      label(voice, (on ? 'Pause ' : 'Play ') + voice.dataset.name);
    }
  }
  track.track.mode = 'hidden';
  function updateCaptions() {
    const cue = track.track.activeCues?.[0]?.text || '';
    captions.hidden = !cue || cc.getAttribute('aria-pressed') !== 'true';
    captions.textContent = cue;
  }
  track.track.oncuechange = updateCaptions;
  cc.onclick = () => {
    press(cc, screen.classList.toggle('with-cc'));
    updateCaptions();
  };
  function paint() {
    const t = film.currentTime || 0;
    const progress = Math.min(1, t / (film.duration || 7));
    screen.style.setProperty('--at', progress * 100 + '%');
    clock.textContent = '0:0' + Math.min(7, Math.floor(t));
    scrub.value = t;
    for (const stop of stops) stop.setAttribute('offset', progress);
  }
  function draw() {
    paint();
    if (!film.paused) frame = requestAnimationFrame(draw);
  }
  function loadClip() {
    request++;
    notice.textContent = '';
    for (const stop of stops) stop.setAttribute('offset', 0);
    stops = all('.voice[data-key="' + narrator + '"] stop');
    screen.classList.toggle('portrait', format === 'tall');
    film.poster = '/media/' + format + '.webp';
    if (!track.src.endsWith('/' + narrator + '.vtt')) track.src = '/media/' + narrator + '.vtt';
    film.src = '/media/' + format + '-' + narrator + '.mp4';
    film.defaultPlaybackRate = rate;
    film.load();
    film.playbackRate = rate;
    track.track.mode = 'hidden';
    paint();
    updateButtons();
    updateCaptions();
  }
  function play(ambient = false) {
    const token = ++request;
    notice.textContent = '';
    film.playbackRate = rate;
    film.play().catch(err => {
      if (token !== request || err.name === 'AbortError') return;
      if (!ambient) notice.textContent = 'Couldn’t start the preview. Press play to try again.';
      updateButtons();
    });
  }
  function takeControl() { interacted = true; autoPreview = false; }
  function pauseOrPlay() {
    const first = !interacted;
    takeControl();
    if (!film.paused) { film.pause(); return; }
    if (first) film.muted = false;
    if (film.error) loadClip();
    play();
  }
  function listen(key) {
    const same = key === narrator, muted = film.muted;
    takeControl();
    if (same && !muted && !film.paused) { film.pause(); return; }
    narrator = key;
    if (!same || film.error) loadClip();
    else if (muted || film.ended) film.currentTime = 0;
    film.muted = false;
    play();
  }
  film.onloadedmetadata = () => {
    film.playbackRate = rate;
    track.track.mode = 'hidden';
    scrub.max = film.duration || 7;
    paint();
  };
  film.onplay = () => { updateButtons(); cancelAnimationFrame(frame); draw(); };
  film.onpause = () => { cancelAnimationFrame(frame); paint(); updateButtons(); };
  film.onvolumechange = updateButtons;
  film.onseeked = () => { paint(); updateCaptions(); };
  film.onended = () => {
    film.currentTime = 0;
    autoPreview = false;
    paint();
    updateButtons();
  };
  film.onerror = () => {
    notice.textContent = 'Preview unavailable. Press play to retry.';
    updateButtons();
  };
  for (const button of all('[data-demo]')) {
    button.onclick = () => {
      showPage('voice');
      showExample();
      listen(narrator);
      if (button.matches(':focus-visible')) toggle.focus({preventScroll:true});
    };
  }
  voices.forEach(voice => voice.onclick = () => listen(voice.dataset.key));
  touch.onclick = toggle.onclick = pauseOrPlay;
  sound.onclick = () => { takeControl(); film.muted = !film.muted; };
  scrub.oninput = () => {
    takeControl();
    film.currentTime = Number(scrub.value);
    paint();
  };
  formats.forEach(button => button.onclick = () => {
    if (format === button.dataset.format) return;
    takeControl();
    format = button.dataset.format;
    formats.forEach(b => press(b, b === button));
    const resume = !film.paused;
    loadClip();
    if (resume || !motion.matches) play();
  });
  rates.forEach(button => button.onclick = () => {
    rate = Number(button.dataset.rate);
    film.playbackRate = film.defaultPlaybackRate = rate;
    rates.forEach(b => press(b, b === button));
  });
  updateButtons();
  if ('IntersectionObserver' in window && !motion.matches && !navigator.connection?.saveData) {
    const observer = new IntersectionObserver(entries => {
      if (interacted || motion.matches) { observer.disconnect(); return; }
      if (entries[0].intersectionRatio < .35) return;
      observer.disconnect();
      autoPreview = true;
      film.muted = true;
      play(true);
    }, {threshold:.35});
    observer.observe(screen);
  }
  motion.addEventListener?.('change', () => {
    if (motion.matches && autoPreview) film.pause();
  });
  const expand = one('#expand');
  expand.onclick = () => {
    const large = screen.classList.toggle('expanded');
    document.body.classList.toggle('large', large);
    for (const other of all('header,footer,.skip,.hero,.tabs,.panels')) other.inert = large;
    light(expand, large);
    label(expand, large ? 'Close preview' : 'Expand preview');
    expand.focus({preventScroll:true});
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && screen.classList.contains('expanded')) expand.click();
  });
  const copy = one('[data-copy]'), prompt = one('#prompt'), feedback = one('#feedback');
  let copyTimer;
  function resetCopy() {
    clearTimeout(copyTimer);
    light(copy, false);
    copy.querySelector('span').textContent = 'Copy prompt';
    feedback.textContent = '';
    copy.disabled = !prompt.value.trim();
  }
  prompt.oninput = resetCopy;
  one('#reset').onclick = () => {
    prompt.value = prompt.defaultValue;
    resetCopy();
    prompt.focus();
    feedback.textContent = 'Original prompt restored.';
  };
  copy.onclick = async () => {
    resetCopy();
    const value = prompt.value;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      prompt.select();
      if (!document.execCommand('copy')) {
        copy.querySelector('span').textContent = 'Select and copy';
        feedback.textContent = 'Copy the selected text manually.';
        return;
      }
    }
    if (prompt.value !== value) return;
    light(copy, true);
    feedback.textContent = copy.querySelector('span').textContent = 'Copied';
    copyTimer = setTimeout(resetCopy, 2100);
  };
})();
