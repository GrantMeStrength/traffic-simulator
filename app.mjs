import { DT, MPH, pose, Simulation } from './simulation.mjs?v=kirkland-gateways-1';
import { TownMap } from './map.mjs?v=kirkland-gateways-1';
import { MILLBROOK, TOWNS } from './towns.mjs?v=kirkland-gateways-1';

const get = id => document.getElementById(id);
const initialTown = new URL(location.href).searchParams.get('town');
let town = TOWNS.find(candidate => candidate.id === initialTown) ?? MILLBROOK;
const simulations = new Map();
function simulationFor(town) {
  if (!simulations.has(town.id)) simulations.set(town.id, new Simulation(town));
  return simulations.get(town.id);
}
let sim = simulationFor(town);
const canvas = get('map');
const map = new TownMap(canvas, town);
const viewport = get('map-viewport');
const selection = get('selection');
const details = get('details');
let running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let selected = 'node:' + town.defaultNode;
const townPicker = get('town');
for (const choice of TOWNS) townPicker.add(new Option(choice.label, choice.id));
function choices(name, options) {
  const group = document.createElement('optgroup');
  group.label = name;
  for (const [label, value] of options) group.append(new Option(label, value));
  selection.append(group);
}
function updateTownControls() {
  townPicker.value = town.id;
  get('town-name').textContent = town.name;
  document.title = town.name + ' · Traffic Simulator';
  const schematic = get('schematic');
  schematic.hidden = town === MILLBROOK;
  schematic.textContent = 'Simplified downtown ' + town.name + '. Roads, speeds, and signals are for simulation.';
  get('gateway-count').parentElement.hidden = town.gateways.size === 0;
  get('roundabout-count').parentElement.hidden = town.roundabouts.size === 0;
  get('stop-legend').hidden = town.signals.length + town.roundabouts.size + town.gateways.size === town.points.length;
  get('yield-legend').hidden = town.roundabouts.size === 0;
  selection.replaceChildren(new Option('Select an object', ''));
  choices('Junctions', town.names.map((name, i) => [name, 'node:' + i]));
  choices('Road segments', town.streets.map(road => [road.name + ' · ' + road.segment, 'road:' + road.id]));
  choices('Cars', sim.cars.map(car => ['Car ' + car.id, 'car:' + car.id]));
}

townPicker.addEventListener('change', () => {
  const next = TOWNS.find(candidate => candidate.id === townPicker.value);
  if (!next || next === town) return;
  town = next;
  sim = simulationFor(town);
  accumulator = 0;
  map.setTown(town);
  updateTownControls();
  select('node:' + town.defaultNode);
  setZoom(100);
  const url = new URL(location.href);
  if (town === MILLBROOK) url.searchParams.delete('town');
  else url.searchParams.set('town', town.id);
  history.replaceState(null, '', url);
});

function playback() {
  get('play').textContent = running ? 'Ⅱ  Pause' : '▶  Run';
  get('status').classList.toggle('paused', !running);
  get('status').lastChild.textContent = running ? ' Live simulation' : ' Paused';
}

function refresh() {
  get('count').textContent = sim.cars.length;
  get('queue').textContent = sim.queued;
  get('average').textContent = sim.average.toFixed(1);
  get('crossings').textContent = sim.crossings + ' junction crossings';
  get('gateway-count').textContent = sim.gatewayTrips + ' gateway returns';
  get('roundabout-count').textContent = sim.roundaboutTrips + ' roundabout trips';
  get('time').textContent = [Math.floor(sim.elapsed / 60), Math.floor(sim.elapsed % 60)].map(n => String(n).padStart(2, '0')).join(':');
  const [kind, id] = selected.split(':');
  if (kind === 'node' && sim.timings.has(+id)) {
    const phase = sim.phase(+id);
    for (const key of ['ew', 'ns']) {
      const lamp = get(key);
      lamp.dataset.state = phase[key];
      const axis = key === 'ew' ? 'E–W' : 'N–S';
      lamp.textContent = '● ' + axis;
      lamp.setAttribute('aria-label', axis + ' ' + phase[key]);
    }
    get('remaining').textContent = Math.ceil(phase.remaining) + ' s';
  } else if (kind === 'car') {
    const car = sim.cars[id - 1];
    get('car-speed').textContent = Math.round(car.speed / MPH) + ' mph';
    get('car-wait').textContent = Math.floor(car.wait) + ' s';
    get('incident').hidden = car.mode !== 'broken';
  }
}

function range(label, key, value, min, max, step, unit) {
  return `<label class="control" for="${key}"><span>${label}<output id="${key}-value" for="${key}">${value} ${unit}</output></span>
    <input id="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
}

function bindRange(key, unit, update) {
  get(key).addEventListener('input', event => {
    const value = event.target.valueAsNumber;
    update(value);
    get(key + '-value').textContent = value + ' ' + unit;
    map.draw(sim, selected);
    refresh();
  });
}

function select(value) {
  selected = value;
  selection.value = value;
  const [kind, key] = value.split(':');
  const id = Number(key);
  get('inspect-selection').textContent = selection.selectedOptions[0]?.textContent ?? '';
  if (kind === 'road') {
    const road = town.streets[id];
    details.innerHTML = `<h3>${road.name}</h3><p>${town.names[road.from]} → ${town.names[road.to]}</p>` +
      range('Speed limit', 'limit', sim.limits[id], 10, 45, 5, 'mph');
    bindRange('limit', 'mph', value => { sim.limits[id] = value; });
  } else if (kind === 'node') {
    const signal = sim.timings.get(id);
    details.innerHTML = `<h3>${town.names[id]}</h3>` + (town.gateways.has(id) ?
      '<p>Cars that leave here return through another gateway when its inbound lane has room.</p>' : town.roundabouts.has(id) ?
      '<p>Drivers yield to traffic already on the roundabout and wait for room to exit.</p>' : signal ? `<div class="phase"><span id="ew"></span><span id="ns"></span><span id="remaining"></span></div>` +
      range('East–west green', 'green-ew', signal.horizontal, 5, 50, 1, 's') +
      range('North–south green', 'green-ns', signal.vertical, 5, 50, 1, 's') :
      '<p><strong>All-way stop.</strong> Drivers stop, then yield to earlier arrivals that have room to exit.</p>');
    if (signal) {
      bindRange('green-ew', 's', value => { signal.horizontal = value; });
      bindRange('green-ns', 's', value => { signal.vertical = value; });
    }
  } else if (kind === 'car') {
    details.innerHTML = `<h3>Car ${id}</h3><label for="driver-mode">Driver behaviour</label>
      <select id="driver-mode"><option value="normal">Normal</option><option value="speeding">Speeding</option><option value="broken">Broken down</option></select>
      <p class="car-metric">Speed <output id="car-speed"></output></p>
      <p class="car-metric">Time queued <output id="car-wait"></output></p>
      <p id="incident">This car blocks its lane. Choose Normal to get it moving again.</p>`;
    get('driver-mode').value = sim.cars[id - 1].mode;
    get('driver-mode').addEventListener('change', event => {
      sim.setMode(id, event.target.value);
      map.draw(sim, selected);
      refresh();
    });
  } else {
    details.innerHTML = '<p>Select a car, road segment, or junction.</p>';
  }
  map.draw(sim, selected);
  refresh();
}

let zoom = 100;
let drag = null;
let skipClick = false;

function mapAnchor(x, y) {
  return { x: (viewport.scrollLeft + x) / canvas.clientWidth,
    y: (viewport.scrollTop + y) / canvas.clientHeight };
}

function setZoom(value, anchorX = viewport.clientWidth / 2, anchorY = viewport.clientHeight / 2,
                 anchor = mapAnchor(anchorX, anchorY)) {
  zoom = Math.max(100, Math.min(300, Math.round(value)));
  canvas.style.setProperty('--map-zoom', zoom + '%');
  viewport.classList.toggle('zoomed', zoom > 100);
  viewport.scrollLeft = anchor.x * canvas.clientWidth - anchorX;
  viewport.scrollTop = zoom === 100 ? 0 : anchor.y * canvas.clientHeight - anchorY;
  get('zoom-level').textContent = zoom + '%';
  get('zoom-out').disabled = zoom <= 100;
  get('zoom-in').disabled = zoom >= 300;
  map.draw(sim, selected);
}

function revealSelected() {
  const [kind, key] = selected.split(':');
  const id = Number(key);
  let point;
  if (kind === 'node') point = town.points[id];
  if (kind === 'road') {
    const street = town.streets[id];
    point = town.points[street.from].map((value, axis) => (value + town.points[street.to][axis]) / 2);
  }
  if (kind === 'car') point = pose(sim.cars[id - 1]);
  if (!point) return;
  const x = point[0] / town.width * canvas.clientWidth, y = point[1] / town.height * canvas.clientHeight;
  if (x < viewport.scrollLeft + 20 || x > viewport.scrollLeft + viewport.clientWidth - 20) {
    viewport.scrollLeft = x - viewport.clientWidth / 2;
  }
  if (y < viewport.scrollTop + 20 || y > viewport.scrollTop + viewport.clientHeight - 20) {
    viewport.scrollTop = y - viewport.clientHeight / 2;
  }
}

get('zoom-in').addEventListener('click', () => setZoom(zoom + 25));
get('zoom-out').addEventListener('click', () => setZoom(zoom - 25));
get('zoom-fit').addEventListener('click', () => setZoom(100));
viewport.addEventListener('wheel', event => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  const rect = viewport.getBoundingClientRect();
  setZoom(zoom + (event.deltaY < 0 ? 10 : -10), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });
// Let the browser handle one-finger scrolling. Only claim two-finger gestures
// that begin on the map, so page zoom stays available everywhere else.
let pinch = null;
function pinchPoint(touches) {
  const first = touches[0], second = touches[1];
  const rect = viewport.getBoundingClientRect();
  return { distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
    x: (first.clientX + second.clientX) / 2 - rect.left,
    y: (first.clientY + second.clientY) / 2 - rect.top };
}
canvas.addEventListener('touchstart', event => {
  if (event.touches.length !== 2) return;
  event.preventDefault();
  const start = pinchPoint(event.touches);
  if (start.distance > 0) pinch = { zoom, distance: start.distance, anchor: mapAnchor(start.x, start.y) };
  skipClick = true;
}, { passive: false });
canvas.addEventListener('touchmove', event => {
  if (!pinch || event.touches.length !== 2) return;
  event.preventDefault();
  const point = pinchPoint(event.touches);
  setZoom(pinch.zoom * point.distance / pinch.distance, point.x, point.y, pinch.anchor);
}, { passive: false });
for (const event of ['touchend', 'touchcancel']) {
  canvas.addEventListener(event, () => { pinch = null; });
}

canvas.addEventListener('pointerdown', event => {
  skipClick = false;
  if (event.pointerType !== 'mouse' || event.button !== 0 || zoom === 100) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
    left: viewport.scrollLeft, top: viewport.scrollTop, moved: false };
});
canvas.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId || !event.buttons) return;
  const x = event.clientX - drag.x, y = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(x, y) < 5) return;
  if (!drag.moved) {
    drag.moved = true;
    canvas.setPointerCapture(event.pointerId);
    viewport.classList.add('dragging');
  }
  viewport.scrollLeft = drag.left - x;
  viewport.scrollTop = drag.top - y;
});
function finishDrag() {
  skipClick = Boolean(drag?.moved);
  drag = null;
  viewport.classList.remove('dragging');
}
canvas.addEventListener('pointerup', finishDrag);
canvas.addEventListener('pointercancel', finishDrag);
canvas.addEventListener('pointerleave', () => { if (!drag?.moved) drag = null; });

selection.addEventListener('change', () => { select(selection.value); revealSelected(); });
canvas.addEventListener('click', event => {
  if (!skipClick) select(map.hit(event, sim));
  skipClick = false;
});
get('play').addEventListener('click', () => {
  running = !running;
  accumulator = 0;
  playback();
});
get('restart').addEventListener('click', () => { sim.reset(); select(selected); });
get('reset-settings').addEventListener('click', () => { sim = new Simulation(town); simulations.set(town.id, sim); select(selected); });
new ResizeObserver(() => map.draw(sim, selected)).observe(canvas);

let accumulator = 0, previous = performance.now(), lastRender = -Infinity, lastStats = -Infinity;
function frame(now) {
  const delta = Math.min(0.10, (now - previous) / 1000);
  previous = now;
  if (running && !document.hidden) {
    accumulator += delta * Number(get('rate').value);
    while (accumulator >= DT) {
      sim.advance();
      accumulator -= DT;
    }
    if (now - lastRender > 25) {
      map.draw(sim, selected);
      lastRender = now;
    }
    if (now - lastStats > 150) {
      refresh();
      lastStats = now;
    }
  }
  requestAnimationFrame(frame);
}

playback();
updateTownControls();
setZoom(100);
select(selected);
requestAnimationFrame(frame);
