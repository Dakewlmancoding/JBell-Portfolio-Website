// ============================================
// SHARED COMPONENTS
// Small functions that return HTML strings from
// parameters, so a page just calls a function
// instead of hand-writing repeated markup.
// ============================================

// ---------- TAG ----------
// A small pill labeling a tool/platform (e.g. "Unreal Engine", "VR").
function tag(label) {
  return `<span class="tag">${label}</span>`;
}

function tagRow(labels = []) {
  return `<div class="project-card-tags">${labels.map(tag).join('')}</div>`;
}

// ---------- PROJECT CARD ----------
// image:       path to a splash image (optional — falls back to a gradient)
// title:       project name
// roles:       your role(s) on the project
// description: one or two sentence gist
// tags:        array of strings, e.g. ['Unreal Engine', 'VR']
// href:        page this card links to
function projectCard({ image = '', title, roles, description, tags = [], href }) {
  const imageStyle = image ? ` style="background-image:url('${image}')"` : '';
  return `
    <a class="project-card" href="${href}">
      <div class="project-card-image"${imageStyle}></div>
      ${tagRow(tags)}
      <h3 class="project-card-title">${title}</h3>
      <p class="project-card-roles">Roles: ${roles}</p>
      <p class="project-card-desc">${description}</p>
      <span class="project-card-cta">Click to learn more!</span>
    </a>
  `;
}

// ---------- AUTO-LOADED PROJECT CARDS ----------
// Reads a project page's <script type="application/json" id="card-data">
// block and turns it into a projectCard(). Uses fetch() + DOMParser, so
// none of that page's own <script> tags run and none of its images or
// videos start loading — only the thumbnail we actually build a card
// with ever gets requested.
async function fetchProjectCard(href) {
  const res = await fetch(href);
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const dataEl = doc.getElementById('card-data');
  if (!dataEl) return null;
  const card = JSON.parse(dataEl.textContent);
  return projectCard({
    image: card.thumbnail,
    title: card.title,
    roles: card.roles,
    description: card.tagline,
    tags: card.tags,
    href
  });
}

// Loads every project page listed for `category` in PROJECT_INDEX (see
// assets/js/project-index.js) into the element with id `containerId`.
// Shows `emptyMessage` instead if that category has no projects yet.
async function loadCategoryCards(category, containerId, emptyMessage = 'Nothing here yet — check back soon!') {
  const container = document.getElementById(containerId);
  if (!container) return;
  const hrefs = (typeof PROJECT_INDEX !== 'undefined' && PROJECT_INDEX[category]) || [];
  if (hrefs.length === 0) {
    container.innerHTML = `<p class="project-grid-empty">${emptyMessage}</p>`;
    return;
  }
  const cards = await Promise.all(hrefs.map(fetchProjectCard));
  container.innerHTML = cards.filter(Boolean).join('');
}

// ---------- EMBEDS (YouTube / Google Drive / blueprintue) ----------
// Paste whatever URL you'd naturally copy for each site — a normal
// watch/share link, not a special embed link. These convert it for you.
function extractYouTubeId(url) {
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]{11})/);
  return match ? match[1] : url;
}

function extractGoogleDriveId(url) {
  const match = url.match(/\/d\/([\w-]+)/);
  return match ? match[1] : url;
}

function extractBlueprintUeSlug(url) {
  const match = url.match(/blueprintue\.com\/blueprint\/([\w-]+)/);
  return match ? match[1] : url;
}

function embedFrame(src, extraClass = '') {
  const cls = extraClass ? `embed-wrap ${extraClass}` : 'embed-wrap';
  return `<div class="${cls}"><iframe src="${src}" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div>`;
}

// ---------- VIDEO MUTE TOGGLE ----------
// Icons for the hover-to-reveal speaker button (see videoTag below).
const MUTE_ICON_MUTED = `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 9v6h4l5 5V4L7 9H3z" fill="currentColor"/><line x1="16" y1="9" x2="22" y2="15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="22" y1="9" x2="16" y2="15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const MUTE_ICON_UNMUTED = `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 9v6h4l5 5V4L7 9H3z" fill="currentColor"/><path d="M16 8a5 5 0 0 1 0 8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M18.5 5.5a9 9 0 0 1 0 13" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;

// Wired to the button's onclick — finds its paired <video> and flips
// mute state, swapping the icon and label to match.
function toggleVideoMute(button) {
  const video = button.previousElementSibling;
  video.muted = !video.muted;
  button.innerHTML = video.muted ? MUTE_ICON_MUTED : MUTE_ICON_UNMUTED;
  button.setAttribute('aria-label', video.muted ? 'Unmute video' : 'Mute video');
}

// ---------- VIDEO HOVER CONTROLS ----------
// Re-checks whether a hoverControls video should be showing its controls.
// They also stay up while paused by the viewer (so it's clear how to
// resume, unlike a pause for being off screen) and in
// fullscreen (so there's a way back out).
function syncHoverControls(video) {
  video.controls = video.matches(':hover, :focus-visible')
    || (video.paused && !video.hasAttribute('data-play-when-visible'))
    || document.fullscreenElement === video;
}

const HOVER_CONTROLS_ATTRS = 'tabindex="0" ' +
  ['mouseenter', 'mouseleave', 'focus', 'blur', 'play', 'pause', 'fullscreenchange']
    .map((name) => `on${name}="syncHoverControls(this)"`).join(' ');

// ---------- PLAY ONLY WHILE ON SCREEN ----------
// Every local video on the site pauses when it scrolls out of view and
// picks up where it left off when it comes back. `data-play-when-visible`
// marks the ones waiting to (re)start: autoplay videos begin with it, and
// it's added to any video that was playing when it left the screen. A
// video the viewer paused never gets it, so it stays paused.
const videoVisibility = new IntersectionObserver((entries) => {
  entries.forEach(({ target: video, isIntersecting }) => {
    if (isIntersecting) {
      if (!video.hasAttribute('data-play-when-visible')) return;
      video.removeAttribute('data-play-when-visible');
      // Rejects if it's scrolled away again before it starts, or if the
      // browser blocks autoplay — neither needs handling.
      video.play().catch(() => {});
    } else if (!video.paused && document.pictureInPictureElement !== video) {
      video.setAttribute('data-play-when-visible', '');
      video.pause();
    }
  });
});

// Pages render their content from inline scripts, which have all run by now.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('video').forEach((video) => videoVisibility.observe(video));
});

// A local video file. Defaults behave like a background clip: autoplay,
// loop, muted, no controls. muteToggle (default false) adds a translucent
// speaker button that fades in on hover and toggles sound on click.
// hoverControls (default false) shows the browser's own player controls
// (seek, volume, fullscreen) only while the viewer hovers or tabs to the
// video. It replaces hideControls and muteToggle, which are then ignored.
function videoTag(media, { muteToggle = false, hideControls = true, hoverControls = false, autoplay = true, loop = true, muted = true } = {}) {
  const attrs = [
    // Not the native autoplay attribute, which would start (and fully load)
    // videos that aren't on screen yet — see videoVisibility above.
    autoplay && 'data-play-when-visible',
    'preload="metadata"',
    loop && 'loop',
    muted && 'muted',
    'playsinline',
    !hideControls && !hoverControls && 'controls',
    hoverControls && HOVER_CONTROLS_ATTRS
  ].filter(Boolean).join(' ');
  const videoEl = `<video src="${media}" ${attrs}></video>`;

  if (!muteToggle || hoverControls) return videoEl;
  return `
    <div class="video-wrap">
      ${videoEl}
      <button type="button" class="mute-toggle" aria-label="${muted ? 'Unmute video' : 'Mute video'}" onclick="toggleVideoMute(this)">${muted ? MUTE_ICON_MUTED : MUTE_ICON_UNMUTED}</button>
    </div>
  `;
}

// ---------- AUDIO PLAYER ----------
// Icons for the play/pause button (see audioTag below).
const AUDIO_ICON_PLAY = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 4l13 8-13 8V4z" fill="currentColor"/></svg>`;
const AUDIO_ICON_PAUSE = `<svg viewBox="0 0 24 24" width="18" height="18"><rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/></svg>`;

// Wired to the button's onclick — finds its paired <audio> (via the
// shared .audio-wrap, not sibling order, so markup can't drift out of
// sync) and toggles play/pause, swapping the icon and label to match.
function toggleAudioPlay(button) {
  const audio = button.closest('.audio-wrap').querySelector('audio');
  if (audio.paused) {
    audio.play();
    button.innerHTML = AUDIO_ICON_PAUSE;
    button.setAttribute('aria-label', 'Pause audio');
  } else {
    audio.pause();
    button.innerHTML = AUDIO_ICON_PLAY;
    button.setAttribute('aria-label', 'Play audio');
  }
}

// Wired to the seek slider's oninput — jumps playback to wherever the
// viewer clicked/dragged to (a plain <input type="range"> handles the
// actual click-and-drag interaction natively).
function seekAudio(input) {
  const audio = input.closest('.audio-wrap').querySelector('audio');
  if (!isNaN(audio.duration)) {
    audio.currentTime = (input.value / 100) * audio.duration;
  }
}

// Wired to the <audio>'s ontimeupdate — keeps the slider in sync with
// playback as it progresses.
function updateAudioProgress(audio) {
  if (!audio.duration) return;
  audio.closest('.audio-wrap').querySelector('.audio-seek').value = (audio.currentTime / audio.duration) * 100;
}

// If the clip finishes on its own, reset the button and slider back to
// their starting state instead of leaving them stuck mid-track.
function resetAudioButton(audio) {
  const wrap = audio.closest('.audio-wrap');
  const button = wrap.querySelector('.audio-toggle');
  button.innerHTML = AUDIO_ICON_PLAY;
  button.setAttribute('aria-label', 'Play audio');
  wrap.querySelector('.audio-seek').value = 0;
}

// A local audio file. Never plays by default — a play/pause button plus
// a seek slider the viewer can click or drag to jump around the track.
function audioTag(media) {
  return `
    <div class="audio-wrap">
      <audio src="${media}" ontimeupdate="updateAudioProgress(this)" onended="resetAudioButton(this)"></audio>
      <button type="button" class="audio-toggle" aria-label="Play audio" onclick="toggleAudioPlay(this)">${AUDIO_ICON_PLAY}</button>
      <input type="range" class="audio-seek" min="0" max="100" value="0" step="0.1" oninput="seekAudio(this)" aria-label="Seek audio" />
    </div>
  `;
}

// ---------- PDF EMBED ----------
// Embeds a PDF inline (via <iframe>) with an open/download fallback for
// browsers and mobile devices that won't render a PDF in-page.
// src:    path/URL to the .pdf
// title:  accessible label for the frame
// height: CSS height for the embed box (e.g. '900px', '120vh')
function pdfEmbed(src, { title = 'Document', height = '900px' } = {}) {
  return `
    <div class="pdf-embed" style="height:${height}">
      <iframe src="${src}" title="${title}" loading="lazy"></iframe>
    </div>
    <p class="pdf-fallback">
      Not loading? <a href="${src}" target="_blank" rel="noopener">Open it in a new tab</a>
      or <a href="${src}" download>download the PDF</a>.
    </p>
  `;
}

// ---------- OVERLAY (shared by expanded JSON, images and graphs) ----------
const CLOSE_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;

// Opens a <dialog> over the dimmed page and removes it again on close.
// Closes via the .overlay-close button in `html`, Escape (built into
// <dialog>), or a click on the backdrop.
function openOverlay(className, label, html) {
  const dialog = document.createElement('dialog');
  dialog.className = `overlay ${className}`;
  dialog.setAttribute('aria-label', label);
  dialog.innerHTML = html;
  dialog.querySelector('.overlay-close').addEventListener('click', () => dialog.close());
  // Clicks on the contents target a child element, so one that lands on
  // the dialog itself was outside them.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.appendChild(dialog);
  dialog.showModal();
}

// ---------- JSON EMBED ----------
// Shows a local .json file as a scrollable, syntax-coloured code panel,
// with a button that opens it in a larger overlay.
const JSON_ICON_EXPAND = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

let jsonEmbedCount = 0;

// Escapes the file's text for HTML, then wraps each key/value in a
// colour span. The file's own indentation and line breaks are kept.
function highlightJson(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
      (match, str, colon, keyword) => {
        if (str && colon) return `<span class="json-key">${str}</span>${colon}`;
        if (str) return `<span class="json-string">${str}</span>`;
        return `<span class="${keyword ? 'json-keyword' : 'json-number'}">${match}</span>`;
      });
}

function jsonEmbed(src) {
  const id = `json-embed-${++jsonEmbedCount}`;
  const fileName = src.split('/').pop();
  // Finishes after the page's HTML is in place, so the id exists by then.
  fetch(src)
    .then((res) => {
      if (!res.ok) throw new Error(`${res.status} loading ${src}`);
      return res.text();
    })
    .then((text) => {
      const code = document.getElementById(id);
      code.innerHTML = highlightJson(text);
      code.closest('.json-embed').querySelector('.json-button').disabled = false;
    })
    .catch((err) => {
      console.error(err);
      document.getElementById(id).textContent = 'Could not load this file.';
    });
  return `
    <div class="json-embed">
      <div class="json-bar">
        <span class="json-name">${fileName}</span>
        <button type="button" class="json-button" aria-label="Expand ${fileName}" title="Expand" onclick="expandJson(this)" disabled>${JSON_ICON_EXPAND}</button>
      </div>
      <pre class="json-code" tabindex="0"><code id="${id}">Loading…</code></pre>
    </div>
  `;
}

// Wired to the expand button's onclick — opens a copy of the panel's
// code in a large overlay.
function expandJson(button) {
  const embed = button.closest('.json-embed');
  const fileName = embed.querySelector('.json-name').textContent;
  openOverlay('json-dialog', fileName, `
    <div class="json-dialog-inner">
      <div class="json-bar">
        <span class="json-name">${fileName}</span>
        <button type="button" class="json-button overlay-close" aria-label="Close" title="Close">${CLOSE_ICON}</button>
      </div>
      <pre class="json-code" tabindex="0"><code>${embed.querySelector('code').innerHTML}</code></pre>
    </div>
  `);
}

// ---------- UNREAL GRAPH EMBED ----------
// Shows nodes copied from Unreal as a graph you can pan and zoom. To make
// the file: select the nodes in Unreal, Ctrl+C, paste into a .txt file.
// Works for Blueprints, MetaSounds and materials; the type is detected
// from the file's contents. The drawing itself is in graph-viewer.js.
const GRAPH_ICONS = {
  zoomOut: '<path d="M5 12h14"/>',
  zoomIn: '<path d="M5 12h14M12 5v14"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><rect x="8.5" y="9.5" width="7" height="5"/>',
};

let graphEmbedCount = 0;

function graphButton(action, label) {
  return `<button type="button" class="json-button" data-graph-action="${action}" aria-label="${label}" title="${label}" disabled><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${GRAPH_ICONS[action]}</svg></button>`;
}

// The bar and graph area, shared by the in-page and expanded versions.
// lastButton is whatever goes at the right end of the bar.
function graphPanel(name, lastButton) {
  return `
    <div class="json-bar">
      <span class="json-name"><span class="graph-type"></span>${name}</span>
      <div class="graph-buttons">
        ${graphButton('zoomOut', 'Zoom out')}
        ${graphButton('zoomIn', 'Zoom in')}
        ${graphButton('fit', 'Show whole graph')}
        ${lastButton}
      </div>
    </div>
    <div class="graph-view" tabindex="0" role="group" aria-label="${name} node graph"><p class="graph-status">Loading…</p></div>
  `;
}

// Draws the graph into a panel and switches its buttons on.
async function fillGraphPanel(panel, text, options) {
  const viewer = await import('/assets/js/graph-viewer.js');
  panel.querySelector('.graph-type').textContent = viewer.detectGraphType(text);
  const controls = await viewer.mountGraph(panel.querySelector('.graph-view'), text, options);
  panel.querySelectorAll('.json-button').forEach((button) => {
    button.disabled = false;
    const action = controls[button.dataset.graphAction];
    if (action) button.addEventListener('click', action);
  });
}

function graphEmbed(src) {
  const id = `graph-embed-${++graphEmbedCount}`;
  // "MusicMaster_ms.txt" -> "MusicMaster"
  const name = src.split('/').pop().replace(/\.\w+$/, '').replace(/_(bp|ms|mat)$/i, '');

  // Waits until the graph is nearly on screen. That keeps the page quick,
  // and a graph in a closed sub-section can't be measured until it opens.
  // The timeout lets the page's HTML get into place first.
  setTimeout(() => {
    const panel = document.getElementById(id);
    new IntersectionObserver(async (entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      import('/assets/js/graph-viewer.js').catch(() => {}); // head start; used once the text arrives
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`${res.status} loading ${src}`);
        const text = await res.text();
        await fillGraphPanel(panel, text);
        panel.querySelector('.graph-expand').addEventListener('click', () => expandGraph(name, text));
      } catch (err) {
        console.error(err);
        panel.querySelector('.graph-view').innerHTML = '<p class="graph-status">Could not load this graph.</p>';
      }
    }, { rootMargin: '300px' }).observe(panel);
  });

  const expandButton = `<button type="button" class="json-button graph-expand" aria-label="Expand ${name}" title="Expand" disabled>${JSON_ICON_EXPAND}</button>`;
  return `
    <div class="graph-embed-wrap">
      <div class="json-embed graph-embed" id="${id}">${graphPanel(name, expandButton)}</div>
      <p class="graph-hint">Drag to pan. Click the graph, then scroll to zoom. Viewer based on <a href="https://github.com/barsdeveloper/ueblueprint" target="_blank" rel="noopener">ueblueprint</a>.</p>
    </div>
  `;
}

function expandGraph(name, text) {
  const closeButton = `<button type="button" class="json-button overlay-close" aria-label="Close" title="Close">${CLOSE_ICON}</button>`;
  openOverlay('json-dialog graph-dialog', name, `<div class="json-dialog-inner">${graphPanel(name, closeButton)}</div>`);
  const panel = document.querySelector('.graph-dialog[open] .json-dialog-inner');
  fillGraphPanel(panel, text, { captureScroll: true }).catch((err) => console.error(err));
}

// ---------- IMAGE ----------
// expandable (default false) makes the image clickable, opening a larger
// copy in an overlay — handy for screenshots with small text.
function imageTag(src, { expandable = false } = {}) {
  const img = `<img src="${src}" alt="" loading="lazy" />`;
  if (!expandable) return img;
  return `<button type="button" class="image-expand" aria-label="Enlarge image" title="Click to enlarge" onclick="expandImage(this)">${img}</button>`;
}

function expandImage(button) {
  openOverlay('image-dialog', 'Enlarged image', `
    <button type="button" class="json-button overlay-close" aria-label="Close" title="Close">${CLOSE_ICON}</button>
    <img src="${button.querySelector('img').getAttribute('src')}" alt="" />
  `);
}

// ---------- MEDIA TAG (shared helper) ----------
// Renders the right thing for mediaType:
//   'image'       -> <img>  (also covers GIFs)
//   'video'       -> local .mp4/.webm file — see videoTag's options below
//   'audio'       -> local .mp3/.wav/etc. file — a speaker button (same
//                    look as the video mute-toggle), always visible since
//                    there's no video frame for it to overlay. Never plays
//                    by default; click to play, click again to pause.
//   'youtube'     -> a plain, normal YouTube embed (paste a normal watch/share
//                    URL) — YouTube's own player, controls and all. There's
//                    no reliable way to fully strip a YouTube embed's UI (see
//                    videoTag if you need real autoplay/loop/mute-toggle
//                    control — that only works for local video files).
//   'gdrive'      -> embedded Google Drive preview (paste a normal share URL)
//   'blueprintue' -> embedded blueprintue.com blueprint (paste the blueprint page URL)
//   'blueprint'   -> local .txt file of nodes copied from Unreal (Blueprint,
//                    MetaSound, material...), drawn as a pan/zoom graph
//   'json'        -> local .json file (saved as UTF-8), shown as a scrollable
//                    code panel with a button to expand it
// Options (3rd arg): expandable applies to 'image' only (see imageTag);
// muteToggle, hideControls, hoverControls, autoplay, loop, and muted apply
// to 'video' only (see videoTag for their defaults).
function mediaTag(media, mediaType = 'image', options = {}) {
  switch (mediaType) {
    case 'video':
      return videoTag(media, options);
    case 'audio':
      return audioTag(media);
    case 'youtube':
      return embedFrame(`https://www.youtube.com/embed/${extractYouTubeId(media)}`);
    case 'gdrive':
      return embedFrame(`https://drive.google.com/file/d/${extractGoogleDriveId(media)}/preview`);
    case 'blueprintue':
      // blueprintue graphs render at their own fixed pixel size (not a
      // responsive video), so they get a tall fixed-height box instead
      // of the 16:9 one — squeezing them into 16:9 just clips the graph
      // and forces a scrollbar. Its own "Fullscreen" button (built into
      // the embed) covers graphs too big even for that.
      return embedFrame(`https://blueprintue.com/render/${extractBlueprintUeSlug(media)}/`, 'embed-wrap-blueprintue');
    case 'blueprint':
      return graphEmbed(media);
    case 'json':
      return jsonEmbed(media);
    default:
      return imageTag(media, options);
  }
}

// ---------- LIGHTWEIGHT MARKDOWN ----------
// Just enough markdown for prose in block text — not a full parser,
// only these three patterns: **bold**, *italics*, [link text](url).
// Order matters: bold before italics, so **x** doesn't get read as two
// stray *italic* markers first.
function parseMarkdown(text) {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

// ---------- TEXT + MEDIA BLOCK ----------
// text:      multiline string — each line becomes its own paragraph.
//            Supports *italics*, **bold**, and [link text](url).
//            Optional; omit it entirely for a plain, centered media block.
// media:     path/URL to the image, video, or embed (see mediaTag above) —
//            optional; omit it entirely for a plain, centered text block
// mediaType:    'image' (default) | 'video' | 'audio' | 'youtube' | 'gdrive' | 'blueprint' | 'blueprintue' | 'json'
// muteToggle:   'video' only — false (default) is a plain clip; true adds
//               a hover-to-reveal speaker button letting the viewer
//               un-mute/re-mute it.
// expandable:   'image' only — true lets the viewer click the image to
//               enlarge it in an overlay. Default false.
// hoverControls: 'video' only — true shows the player controls (including
//               fullscreen) while hovering. Default false.
// hideControls, autoplay, loop, muted: 'video' only — all default to true,
//               matching a looping background clip. Set any to false to
//               get a normal, watch-it-yourself player. ('youtube' is
//               always just a plain embed — see mediaTag for why.)
// reverse:      false = text left / media right, true = media left / text right
//               (ignored when text or media is missing). You won't normally
//               set this by hand — renderBlocks() below assigns it automatically.
function textMediaBlock({ text, media, mediaType = 'image', expandable, muteToggle, hideControls, hoverControls, autoplay, loop, muted, reverse = false }) {
  if (!text) {
    if (!media) return '';
    return `<div class="media-block">${mediaTag(media, mediaType, { expandable, muteToggle, hideControls, hoverControls, autoplay, loop, muted })}</div>`;
  }

  const paragraphs = text.trim().split('\n').map((line) => `<p>${parseMarkdown(line)}</p>`).join('');

  if (!media) {
    return `<div class="text-block">${paragraphs}</div>`;
  }

  return `
    <div class="text-media${reverse ? ' reverse' : ''}">
      <div class="tm-text">${paragraphs}</div>
      <div class="tm-media">${mediaTag(media, mediaType, { expandable, muteToggle, hideControls, hoverControls, autoplay, loop, muted })}</div>
    </div>
  `;
}

// Renders a list of blocks (a section's, a subsection's, or the page
// intro's), automatically alternating which side the media lands on —
// first media block is text-left/media-right, the next is flipped, and
// so on. Text-only and media-only blocks (missing either `text` or
// `media`) are skipped for this count (they always render centered
// anyway) so they don't throw off the pattern. Each call starts its own
// fresh left/right count — a section and its subsections each alternate
// independently, not as one shared sequence.
function renderBlocks(blocks = []) {
  let mediaCount = 0;
  return blocks.map((block) => {
    if (!block.media || !block.text) return textMediaBlock(block);
    const reverse = mediaCount % 2 === 1;
    mediaCount++;
    return textMediaBlock({ ...block, reverse });
  }).join('');
}

// ---------- CREDITS TABLE ----------
// list: array of { role, name }
function creditsTable(list = []) {
  const rows = list.map(({ role, name }) => `
    <div class="credit-row">
      <span class="credit-role">${role}</span>
      <span class="credit-name">${name}</span>
    </div>
  `).join('');
  return `<div class="credits-table">${rows}</div>`;
}

// ---------- PROJECT PAGE SYSTEM ----------
// This is the reusable engine behind every project detail page.
// A page only needs to define one data object (see template-project.html)
// and call renderProjectPage(project) — no hand-written markup required.
//
// project shape:
// {
//   title, tagline, roles, tags: [],
//   credits: [{ role, name }],            // optional — omit to skip the credits table
//   heroMedia: { src, type, expandable, muteToggle, hideControls, hoverControls, autoplay, loop, muted }, // optional —
//     all but src/type only apply when type is 'video' ('youtube' is
//     always a plain embed, see mediaTag). Unlike a body block, a hero
//     video defaults to a normal player: hideControls, autoplay, loop,
//     and muted all default to FALSE here (controls shown, sound on,
//     plays once) — set any of them true for the autoplay/loop/muted
//     background-clip behavior instead.
//   intro: [                              // optional — blocks shown between the
//     { text, media, mediaType }          // credits and the section jump-nav
//   ],
//   sections: [
//     {
//       id: 'unique-anchor-id',
//       heading: 'Section Heading',        // general-info section — always visible
//       blocks: [                          // one or more text+media rows —
//         { text, media, mediaType }       // media side alternates automatically
//       ],
//       subsections: [                     // optional — technical breakdowns, collapsed by default
//         {
//           id: 'unique-anchor-id',
//           heading: 'Sub-section Heading',
//           blocks: [ { text, media, mediaType } ]
//         }
//       ]
//     }
//   ]
// }

function projectHero({ title, tagline, roles, tags = [], credits, heroMedia }) {
  const heroMediaHtml = heroMedia
    ? `<div class="project-hero-media">${mediaTag(heroMedia.src, heroMedia.type, {
        expandable: heroMedia.expandable,
        muteToggle: heroMedia.muteToggle ?? false,
        // Hero video is meant to be watched, not looped in the background —
        // opposite defaults from a body block unless the project overrides them.
        hideControls: heroMedia.hideControls ?? false,
        hoverControls: heroMedia.hoverControls ?? false,
        autoplay: heroMedia.autoplay ?? false,
        loop: heroMedia.loop ?? false,
        muted: heroMedia.muted ?? false
      })}</div>`
    : '';
  const creditsHtml = credits ? `<h3 class="credits-heading">Credits</h3>${creditsTable(credits)}` : '';

  return `
    <header id="top" class="project-hero">
      <h1>${title}</h1>
      <p class="project-hero-tagline">${tagline}</p>
      <p class="project-hero-roles">Roles: ${roles}</p>
      ${tagRow(tags)}
      ${heroMediaHtml}
      ${creditsHtml}
    </header>
  `;
}

function sectionJumpNav(sections = []) {
  if (sections.length < 2) return '';
  const links = sections.map((s) => `<a href="#${s.id}">${s.heading}</a>`).join('');
  return `<nav class="section-jumpnav">${links}</nav>`;
}

// A collapsible technical aside within a section. Collapsed by default
// (native <details>, so no JS is needed to make it expand/collapse).
function subsection({ id, heading, blocks = [] }) {
  const blocksHtml = renderBlocks(blocks);
  return `
    <details id="${id}" class="subsection">
      <summary><span class="subsection-tag">Sub-section</span>${heading}</summary>
      <div class="subsection-body">${blocksHtml}</div>
    </details>
  `;
}

function contentSection({ id, heading, blocks = [], subsections = [] }) {
  const blocksHtml = renderBlocks(blocks);
  const subsectionsHtml = subsections.map(subsection).join('');
  return `
    <section id="${id}" class="content-section">
      <h2>${heading}</h2>
      ${blocksHtml}
      ${subsectionsHtml}
      <a class="back-to-top" href="#top">&uarr; Back to top</a>
    </section>
  `;
}

function renderProjectPage(project) {
  const introHtml = renderBlocks(project.intro || []);
  const sections = (project.sections || []).map(contentSection).join('');
  return `
    ${projectHero(project)}
    ${introHtml ? `<div class="project-intro">${introHtml}</div>` : ''}
    ${sectionJumpNav(project.sections || [])}
    ${sections}
  `;
}
