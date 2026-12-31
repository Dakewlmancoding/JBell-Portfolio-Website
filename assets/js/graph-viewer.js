// ---------- UNREAL GRAPH VIEWER ----------
// Draws nodes copied out of Unreal (Ctrl+C, pasted into a .txt file) as a
// view-only graph you can pan and zoom. Works for Blueprints, MetaSounds,
// materials and Unreal's other node graphs, since they all copy as the
// same kind of text.
//
// You don't use this file directly — set mediaType: 'blueprint' on a block
// (see components.js), which loads it only once a graph is near the screen.
//
// The drawing is done by a modified copy of ueblueprint (MIT), kept with
// its licenses in /assets/vendor/ueblueprint/.

import { Configuration } from '/assets/vendor/ueblueprint/ueblueprint.js';

// ---------- GRAPH TYPE ----------
// Worked out from the node classes in the text, so file names don't matter.
// Checked in order; anything unrecognised is an ordinary Blueprint.
const GRAPH_TYPES = [
  ['MetaSound', '/Script/MetasoundEditor.'],
  ['Material', '/Script/UnrealEd.MaterialGraphNode'],
  ['Niagara', '/Script/NiagaraEditor.'],
  ['PCG', '/Script/PCGEditor.'],
  ['Sound Cue', '/Script/AudioEditor.SoundCueGraph'],
  ['Animation', '/Script/AnimGraph.'],
];

export function detectGraphType(text) {
  // Only top-level nodes count: their "Begin Object" lines aren't indented.
  const classes = [...text.matchAll(/^Begin Object Class="?([^\s"]+)/gm)].map((match) => match[1]);
  const found = GRAPH_TYPES.find(([, prefix]) => classes.some((name) => name.startsWith(prefix)));
  return found ? found[0] : 'Blueprint';
}

// ---------- TEXT CLEAN-UP ----------
// MetaSound inputs and outputs all name their pin "Value" or use an internal
// path. Unreal shows the input/output's own name there instead, so add it.
const METASOUND_PIN_NAMES = {
  'UE.Source.OnPlay': 'On Play',
  'UE.Source.OneShot.OnFinished': 'On Finished',
  'UE.OutputFormat.Mono.Audio:0': 'Out Mono',
  'UE.OutputFormat.Stereo.Audio:0': 'Out Left',
  'UE.OutputFormat.Stereo.Audio:1': 'Out Right',
};

function nameMetasoundPins(text) {
  const member = /^Begin Object Class=\S*MetasoundEditorGraph(?:Input|Output|Variable)Node [\s\S]*?^End Object/gm;
  return text.replace(member, (node) => {
    const name = node.match(/\bMemberName="([^"]+)"/)?.[1];
    if (!name) return node;
    const label = METASOUND_PIN_NAMES[name] ?? name.split('.').pop();
    return node.replace(/(CustomProperties Pin \(PinId=\w+,PinName="[^"]*",)(?!PinFriendlyName)/g,
      (match) => `${match}PinFriendlyName="${label}",`);
  });
}

// ---------- STYLESHEET ----------
let stylesheet;
function loadStylesheet() {
  stylesheet ??= new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/vendor/ueblueprint/ueb-style.css';
    link.onload = resolve;
    link.onerror = () => reject(new Error(`Could not load ${link.href}`));
    document.head.prepend(link); // before style.css, so the site's rules win
  });
  return stylesheet;
}

const nextFrame = () => new Promise(requestAnimationFrame);

// ---------- VIEWER ----------
// Draws `text` inside `container` (which must be visible, as the wires are
// placed by measuring the nodes). `captureScroll` makes the wheel zoom and
// touches pan straight away; without it the graph has to be clicked first,
// so scrolling down the page never gets stuck on it.
// Returns { zoomIn, zoomOut, fit } for the buttons around it.
export async function mountGraph(container, text, { captureScroll = false } = {}) {
  await Promise.all([loadStylesheet(), document.fonts.load('13px Roboto').catch(() => {})]);

  text = nameMetasoundPins(text.replace(/\r\n/g, '\n'));

  // Built inside a <template> because the graph reads its text the moment
  // it joins the page. `inert` keeps clicks, focus and typing off the nodes.
  const template = document.createElement('template');
  template.innerHTML = '<ueb-blueprint data-view-only inert><template></template></ueb-blueprint>';
  const graph = template.content.firstElementChild;
  graph.firstElementChild.content.textContent = text;
  container.replaceChildren(graph);

  await graph.updateComplete;
  await nextFrame();
  if (!graph.getNodes().length) throw new Error('No Unreal nodes found in this file');
  await Promise.all(graph.getNodes().map((node) => node.updateComplete));
  await nextFrame();

  // ---------- pan + zoom ----------
  const { minZoom, maxZoom, scale: scales } = Configuration;

  // In small steps because the grid behind the graph only grows by one
  // tile per call.
  function pan(x, y) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x), Math.abs(y)) / 200));
    for (let i = 0; i < steps; i++) graph.scrollDelta(x / steps, y / steps);
  }

  // Graph position at the view's top-left corner.
  const origin = () => [
    graph.scrollX / graph.getScale() - graph.translateX,
    graph.scrollY / graph.getScale() - graph.translateY,
  ];

  // Puts graph position (x, y) at view position (viewX, viewY).
  function place(x, y, viewX, viewY) {
    const [left, top] = origin();
    pan((x - left) * graph.getScale() - viewX, (y - top) * graph.getScale() - viewY);
  }

  // Zooms while keeping whatever is at (viewX, viewY) where it is.
  function zoomTo(level, viewX = container.clientWidth / 2, viewY = container.clientHeight / 2) {
    level = Math.min(maxZoom, Math.max(minZoom, level));
    if (level === graph.getZoom()) return;
    const [left, top] = origin();
    const x = left + viewX / graph.getScale();
    const y = top + viewY / graph.getScale();
    graph.setZoom(level);
    place(x, y, viewX, viewY);
  }

  function bounds() {
    const nodes = graph.getNodes();
    const left = Math.min(...nodes.map((node) => node.leftBoundary()));
    const top = Math.min(...nodes.map((node) => node.topBoundary()));
    return {
      left,
      top,
      width: Math.max(...nodes.map((node) => node.rightBoundary())) - left,
      height: Math.max(...nodes.map((node) => node.bottomBoundary())) - top,
    };
  }

  // Shows the whole graph, but never closer than 1:1 or further out than
  // `furthest`. If that doesn't fit it all, starts at the leftmost node
  // that's wired to something, where the logic usually begins.
  const box = bounds();
  function fit(furthest = minZoom) {
    const margin = 24;
    const { clientWidth, clientHeight } = container;
    const fits = (level) => box.width * scales[level] <= clientWidth - margin * 2
      && box.height * scales[level] <= clientHeight - margin * 2;
    let level = 0;
    while (level > furthest && !fits(level)) level--;
    graph.setZoom(level);
    const wired = graph.getNodes().filter((node) => node.getPinElements().some((pin) => pin.isLinked));
    if (fits(level) || level === minZoom || !wired.length) {
      place(box.left + box.width / 2, box.top + box.height / 2, clientWidth / 2, clientHeight / 2);
      return;
    }
    const start = wired.reduce((a, b) => (b.leftBoundary() < a.leftBoundary() ? b : a));
    place(start.leftBoundary(), start.topBoundary(), margin, clientHeight * 0.4);
  }

  // ---------- mouse + touch ----------
  const pointers = new Map();
  let active = captureScroll;
  let pinchDistance = 0;
  let wheelTotal = 0;

  const viewPoint = (e) => {
    const rect = container.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };

  container.classList.toggle('graph-capture', captureScroll);

  container.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button === 1) e.preventDefault(); // middle-click autoscroll
    active = true;
    pointers.set(e.pointerId, viewPoint(e));
    container.setPointerCapture(e.pointerId);
    container.classList.add('graph-dragging');
    pinchDistance = 0;
  });

  container.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const point = viewPoint(e);
    pointers.set(e.pointerId, point);
    if (pointers.size === 1) {
      pan(last[0] - point[0], last[1] - point[1]);
      return;
    }
    // Two fingers: a zoom level for each 15% change in their distance.
    const [a, b] = [...pointers.values()];
    const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (!pinchDistance) pinchDistance = distance;
    const ratio = distance / pinchDistance;
    if (ratio > 1.15 || ratio < 1 / 1.15) {
      zoomTo(graph.getZoom() + (ratio > 1 ? 1 : -1), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pinchDistance = distance;
    }
  });

  const release = (e) => {
    pointers.delete(e.pointerId);
    pinchDistance = 0;
    if (!pointers.size) container.classList.remove('graph-dragging');
  };
  container.addEventListener('pointerup', release);
  container.addEventListener('pointercancel', release);

  // Right-drag pans too, like Unreal, so no menu.
  container.addEventListener('contextmenu', (e) => e.preventDefault());

  // Leaving the graph hands the scroll wheel back to the page.
  container.addEventListener('pointerleave', () => { active = captureScroll; });

  container.addEventListener('wheel', (e) => {
    if (!active && !e.ctrlKey) return;
    e.preventDefault();
    // Trackpads send lots of tiny scrolls, so add them up into steps.
    wheelTotal += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(wheelTotal) < (e.ctrlKey ? 10 : 80)) return;
    zoomTo(graph.getZoom() - Math.sign(wheelTotal), ...viewPoint(e));
    wheelTotal = 0;
  }, { passive: false });

  // ---------- keyboard ----------
  const keys = {
    ArrowLeft: () => pan(-80, 0),
    ArrowRight: () => pan(80, 0),
    ArrowUp: () => pan(0, -80),
    ArrowDown: () => pan(0, 80),
    '+': () => zoomTo(graph.getZoom() + 1),
    '=': () => zoomTo(graph.getZoom() + 1),
    '-': () => zoomTo(graph.getZoom() - 1),
    0: () => fit(),
  };
  container.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !keys[e.key]) return;
    e.preventDefault();
    keys[e.key]();
  });

  // Opens readable rather than tiny; the fit button shows everything.
  fit(-4);

  return {
    zoomIn: () => zoomTo(graph.getZoom() + 1),
    zoomOut: () => zoomTo(graph.getZoom() - 1),
    fit: () => fit(),
  };
}
