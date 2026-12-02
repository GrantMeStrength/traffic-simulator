export const WIDTH = 1375;
export const HEIGHT = 875;
export const DT = 1 / 30;
export const MPH = 0.9;
export const RADIUS = 17;
export const ROUNDABOUT = 4;
export const ROUNDABOUTS = new Set([ROUNDABOUT, 12]);
export const isRoundabout = node => ROUNDABOUTS.has(node);
export const RING = 43;
export const APPROACH = 60;
export const CAR_HALF_LENGTH = 6.5;
const STOP_CLEARANCE = 2;
const MIN_GAP = 15;
const ENTRY_HEADWAY = MIN_GAP + 1;
const MERGE = 17;
const TAU = 2 * Math.PI;
const junctionRadius = node => isRoundabout(node) ? APPROACH : RADIUS;
export const stopLineInset = node => junctionRadius(node) + (isRoundabout(node) ? 2 : 3);
export const stoppingDistance = lane => lane.length - stopLineInset(lane.to) - CAR_HALF_LENGTH - STOP_CLEARANCE;
const mergeEntryLength = MERGE + stopLineInset(ROUNDABOUT) - APPROACH + CAR_HALF_LENGTH + STOP_CLEARANCE;
const PATH_SAMPLES = 48;
const PATH_CLEARANCE = 16;
const TURN_GAP = 17;
const junctions = [
  ['Mill & West', 92, 82], ['Mill & High', 400, 82], ['Mill & East', 708, 82],
  ['Market & West', 92, 300], ['Market Square Roundabout', 400, 300], ['Market & East', 708, 300],
  ['Station & West', 92, 518], ['Station & High', 400, 518], ['Station & East', 708, 518],
  ['North Bridge', 982, 82], ['Orchard Gate', 1263, 82], ['Harbour Bridge', 982, 300],
  ['Granary Roundabout', 1263, 300], ['Quay & Foundry', 982, 518], ['Foundry Gate', 1263, 518],
  ['West Common', 92, 756], ['Coach Road & High', 400, 756], ['Southern Crossing', 708, 756],
  ['Marsh Junction', 982, 756], ['South Wharf', 1263, 756],
];
export const NAMES = junctions.map(([name]) => name);
export const POINTS = junctions.map(([, x, y]) => [x, y]);

const roads = [
  ['Mill Lane', 20, [0, 1, 2]], ['Market Street', 30, [3, 4, 5]], ['Station Road', 20, [6, 7, 8]],
  ['West Road', 20, [0, 3, 6, 15]], ['High Street', 30, [1, 4, 7, 16]], ['East Road', 20, [2, 5, 8, 17]],
  ['Orchard Road', 25, [2, 9, 10]], ['Harbour Road', 30, [5, 11, 12]], ['Foundry Road', 25, [13, 14]],
  ['Quay Street', 20, [9, 11, 13, 18]], ['Ship Street', 25, [10, 12, 14, 19]],
  ['Coach Road', 35, [15, 16, 17, 18, 19]], ['Marsh Cut', 30, [13, 19]],
];
export const STREETS = roads.flatMap(([name, limit, nodes]) =>
  nodes.slice(1).map((to, index) => ({ name, from: nodes[index], to, limit, segment: index + 1 })))
  .map((street, id) => ({ ...street, id }));
export const LANES = STREETS.flatMap(street => [[street.from, street.to], [street.to, street.from]].map(([from, to], index) => {
  const [x, y] = POINTS[from], [nextX, nextY] = POINTS[to];
  const dx = nextX - x, dy = nextY - y;
  return { id: street.id * 2 + index, from, to, street: street.id, horizontal: Math.abs(dx) >= Math.abs(dy),
    length: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
}));
export const EXITS = POINTS.map((_, node) => LANES.filter(lane => lane.from === node));
export const SIGNALS = [1, 3, 7, 11, 14, 17];
const isStraight = (first, second) => Math.cos(angle(first) - angle(second)) > 0.99999;


export function position(lane, distance) {
  const [x, y] = POINTS[lane.from];
  const [endX, endY] = POINTS[lane.to];
  const dx = (endX - x) / lane.length, dy = (endY - y) / lane.length;
  return [x + dx * distance - dy * 7.5, y + dy * distance + dx * 7.5];
}

export function angle(lane) {
  return lane.angle;
}

function wrap(angle) {
  return (angle % TAU + TAU) % TAU;
}

function ringRoute(car) {
  const entry = angle(car.lane) + Math.PI - 0.19;
  const exit = angle(car.next) + 0.19;
  return { entry, exit, arc: wrap(entry - exit) * RING };
}

function ringAngle(car, route = ringRoute(car)) {
  return route.entry - Math.max(0, Math.min(route.arc, car.crossing - mergeEntryLength)) / RING;
}

function ringPoint(node, heading) {
  const [x, y] = POINTS[node];
  return [x + RING * Math.cos(heading), y + RING * Math.sin(heading)];
}

function interpolate(a, b, progress) {
  return a.map((value, i) => value + (b[i] - value) * progress);
}

function roundaboutPosition(car, distance, route) {
  const node = car.lane.to;
  const entry = ringPoint(node, route.entry), exit = ringPoint(node, route.exit);
  if (distance < mergeEntryLength) {
    const start = position(car.lane, stoppingDistance(car.lane));
    return interpolate(start, entry, Math.max(0, distance) / mergeEntryLength);
  }
  if (distance <= mergeEntryLength + route.arc) return ringPoint(node, route.entry - (distance - mergeEntryLength) / RING);
  const end = position(car.next, APPROACH);
  return interpolate(exit, end, Math.min(1, (distance - mergeEntryLength - route.arc) / MERGE));
}

function turnPosition(car, t) {
  t = Math.max(0, Math.min(1, t));
  const a = position(car.lane, stoppingDistance(car.lane));
  const c = position(car.next, RADIUS);
  // Parallel incoming and outgoing lanes share a centerline through this junction.
  if (isStraight(car.lane, car.next)) return interpolate(a, c, t);

  const ux = Math.cos(angle(car.lane)), uy = Math.sin(angle(car.lane));
  const vx = Math.cos(angle(car.next)), vy = Math.sin(angle(car.next));
  const dx = c[0] - a[0], dy = c[1] - a[1];
  const determinant = ux * vy - uy * vx;
  const incoming = (dx * vy - dy * vx) / determinant;
  const outgoing = (ux * dy - uy * dx) / determinant;
  // Where the lane centrelines meet, the arc stays on the correct side of the junction.
  const b = incoming > 0 && outgoing > 0
    ? [a[0] + ux * incoming, a[1] + uy * incoming]
    : POINTS[car.lane.to];
  return a.map((v, i) => (1 - t) ** 2 * v + 2 * (1 - t) * t * b[i] + t ** 2 * c[i]);
}

function createMovement(lane, next) {
  let length = 0;
  const samples = Array.from({ length: PATH_SAMPLES + 1 }, (_, index) => {
    const point = turnPosition({ lane, next }, index / PATH_SAMPLES);
    return { point, distance: 0 };
  });
  for (let index = 1; index < samples.length; index++) {
    const [x, y] = samples[index].point, [u, v] = samples[index - 1].point;
    length += Math.hypot(x - u, y - v);
    samples[index].distance = length;
  }
  return { samples, length, gap: isStraight(lane, next) ? MIN_GAP : TURN_GAP, clearAfter: new Map() };
}

const movementKey = ({ lane, next }) => lane.id * LANES.length + next.id;
const movements = new Map();
for (const lane of LANES) {
  if (isRoundabout(lane.to)) continue;
  for (const next of EXITS[lane.to].filter(next => next.to !== lane.from)) {
    movements.set(movementKey({ lane, next }), createMovement(lane, next));
  }
}

function movementPosition(movement, fraction) {
  const distance = Math.max(0, Math.min(1, fraction)) * movement.length;
  const { samples } = movement;
  let low = 0, high = samples.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (samples[middle].distance < distance) low = middle;
    else high = middle;
  }
  const a = samples[low], b = samples[high];
  return interpolate(a.point, b.point, (distance - a.distance) / (b.distance - a.distance));
}

function pathClearances(path, leaderKey, leadingPath) {
  if (path.clearAfter.has(leaderKey)) return path.clearAfter.get(leaderKey);

  let clearance = 0;
  const clearances = path.samples.map(({ point: [x, y] }) => {
    for (let index = leadingPath.samples.length - 1; index >= 0; index--) {
      const [u, v] = leadingPath.samples[index].point;
      if (Math.hypot(x - u, y - v) < PATH_CLEARANCE) {
        clearance = Math.max(clearance, leadingPath.samples[index + 1]?.distance ?? Infinity);
        break;
      }
    }
    return clearance;
  });
  path.clearAfter.set(leaderKey, clearances);
  return clearances;
}

function requiredClearance(car, leader) {
  const key = movementKey(car), leaderKey = movementKey(leader);
  const path = movements.get(key), leadingPath = movements.get(leaderKey);
  if (key === leaderKey) return path.gap + 1;
  if (path.gap === MIN_GAP && leadingPath.gap === MIN_GAP &&
      Math.cos(angle(car.lane) - angle(leader.lane)) < -0.99999) return 0;
  const clearances = pathClearances(path, leaderKey, leadingPath);
  // Followers from the same approach share the entrance, then diverge. Check the
  // rest of their path as they move. Cross traffic must clear the whole path.
  return car.lane.id === leader.lane.id ? clearances[1] : clearances.at(-1);
}

function sharedApproachLimit(leader, path) {
  const leaderKey = movementKey(leader), leadingPath = movements.get(leaderKey);
  const progress = leader.crossing * leadingPath.length;
  const clearances = pathClearances(path, leaderKey, leadingPath);
  const conflict = clearances.findIndex(distance => distance > progress);
  return conflict < 0 ? Infinity : path.samples[Math.max(0, conflict - 1)].distance;
}

function canShareGreen(car, leader) {
  const clearance = requiredClearance(car, leader);
  if (clearance === 0) return true;
  if (leader.mode === 'broken' && movementKey(car) === movementKey(leader)) return false;
  return leader.crossing * movements.get(movementKey(leader)).length >= clearance;
}

export function pose(car) {
  if (car.crossing === null) return [...position(car.lane, car.distance), angle(car.lane)];
  if (isRoundabout(car.lane.to)) {
    const route = ringRoute(car);
    const a = roundaboutPosition(car, car.crossing - 0.2, route);
    const b = roundaboutPosition(car, car.crossing + 0.2, route);
    return [...roundaboutPosition(car, car.crossing, route), Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  const movement = movements.get(movementKey(car));
  const a = movementPosition(movement, car.crossing - 0.01);
  const b = movementPosition(movement, car.crossing + 0.01);
  return [...movementPosition(movement, car.crossing), Math.atan2(b[1] - a[1], b[0] - a[0])];
}

export class Simulation {
  constructor() {
    this.limits = STREETS.map(street => street.limit);
    this.timings = new Map(SIGNALS.map(node => [node, { horizontal: 21, vertical: 17 }]));
    this.reset();
  }

  reset() {
    this.seed = 42;
    this.elapsed = 0;
    this.crossings = 0;
    this.roundaboutTrips = 0;
    this.cars = Array.from({ length: LANES.length * 2 }, (_, i) => {
      const lane = LANES[i % LANES.length];
      return { id: i + 1, lane, next: this.chooseExit(lane), distance: Math.min(stoppingDistance(lane) - 6, Math.max(junctionRadius(lane.from) + 5, lane.length * (i < LANES.length ? 0.31 : 0.70))),
        speed: 10 + this.random() * 6, pace: 0.85 + this.random() * 0.17, accel: 6 + this.random() * 6,
        gap: 16 + this.random() * 8, mode: 'normal', crossing: null, arrived: null, wait: 0 };
    });
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  chooseExit(lane) {
    const choices = EXITS[lane.to].filter(exit => exit.to !== lane.from);
    const straight = choices.find(exit => isStraight(lane, exit));
    return straight && this.random() < 0.62 ? straight : choices[Math.floor(this.random() * choices.length)];
  }

  phase(node) {
    const timing = this.timings.get(node);
    if (!timing) return null;
    const { horizontal, vertical } = timing;
    let time = (this.elapsed + Math.floor(node / 3) * 7) % (horizontal + vertical + 6);
    const phases = [[horizontal, 'green', 'red'], [2, 'amber', 'red'], [1, 'red', 'red'],
      [vertical, 'red', 'green'], [2, 'red', 'amber'], [1, 'red', 'red']];
    for (const [duration, ew, ns] of phases) {
      if (time < duration) return { ew, ns, remaining: duration - time };
      time -= duration;
    }
    return { ew: 'red', ns: 'red', remaining: 0 };
  }

  setMode(id, mode) {
    const car = this.cars[id - 1];
    car.mode = mode;
    if (mode === 'broken') car.speed = 0;
  }

  get queued() { return this.cars.filter(car => car.speed < 1 && car.mode !== 'broken').length; }
  get average() { return this.cars.reduce((sum, car) => sum + car.speed, 0) / this.cars.length / MPH; }

  advance() {
    this.elapsed += DT;
    const circulating = new Map();
    const lanes = new Map(), crossingsByNode = new Map(), heads = new Map(), leaders = new Map();
    const exitTraffic = new Map();
    for (const car of this.cars) {
      if (car.crossing !== null) {
        if (!crossingsByNode.has(car.lane.to)) crossingsByNode.set(car.lane.to, []);
        crossingsByNode.get(car.lane.to).push({
          id: car.id, lane: car.lane, next: car.next, crossing: car.crossing, enteredAt: car.enteredAt, mode: car.mode, speed: car.speed,
        });
        if (isRoundabout(car.lane.to)) {
          if (!circulating.has(car.lane.to)) circulating.set(car.lane.to, []);
          circulating.get(car.lane.to).push({ id: car.id, heading: ringAngle(car) });
        }
      } else {
        if (!lanes.has(car.lane.id)) lanes.set(car.lane.id, []);
        lanes.get(car.lane.id).push(car);
      }
    }
    for (const cars of lanes.values()) {
      cars.sort((a, b) => b.distance - a.distance);
      const node = cars[0].lane.to;
      const { distance, speed } = cars.at(-1);
      exitTraffic.set(cars[0].lane.id, { distance, speed });
      if (!heads.has(node)) heads.set(node, []);
      heads.get(node).push(cars[0]);
      cars.slice(1).forEach((car, i) => leaders.set(car.id, { distance: cars[i].distance, speed: cars[i].speed }));
    }
    const admitted = new Set();
    for (const [node, candidates] of heads) {
      const crossing = crossingsByNode.get(node) ?? [];
      candidates.sort((a, b) => (a.arrived ?? Infinity) - (b.arrived ?? Infinity) || a.id - b.id);
      const phase = this.phase(node);
      for (const car of candidates) {
        if (car.mode === 'broken' || car.distance < stoppingDistance(car.lane) - 0.35) continue;
        const exiting = exitTraffic.get(car.next.id);
        const exitMoving = phase && exiting?.speed >= 5;
        if (exiting && exiting.distance <= junctionRadius(node) + 22 && !exitMoving) continue;
        if (isRoundabout(node)) {
          if (crossing.some(other => other.next.id === car.next.id)) continue;
          const { entry } = ringRoute(car);
          if (circulating.get(node)?.some(other => wrap(other.heading - entry) * RING < 43 ||
              wrap(entry - other.heading) * RING < 25)) continue;
        } else if (phase) {
          if ((car.lane.horizontal ? phase.ew : phase.ns) !== 'green' ||
              !crossing.every(other => canShareGreen(car, other))) continue;
        } else if (crossing.length || car.arrived === null || this.elapsed - car.arrived < 0.85) {
          continue;
        }
        admitted.add(car.id);
        break;
      }
    }
    for (const car of this.cars) {
      if (car.mode === 'broken') continue;
      if (car.crossing !== null) {
        const node = car.lane.to;
        const inRoundabout = isRoundabout(node);
        car.speed = Math.min(15, car.speed + 14 * DT);
        let finish = 1;
        if (inRoundabout) {
          finish = this.advanceRoundabout(car, circulating.get(node));
        } else {
          this.advanceCrossing(car, crossingsByNode.get(node), exitTraffic.get(car.next.id)?.distance);
        }
        if (car.crossing >= finish) {
          if (inRoundabout) this.roundaboutTrips++;
          car.lane = car.next;
          car.next = this.chooseExit(car.lane);
          car.distance = junctionRadius(node);
          car.crossing = car.arrived = null;
          this.crossings++;
        }
      } else if (admitted.has(car.id)) {
        car.crossing = 0;
        car.enteredAt = this.elapsed;
        car.speed = Math.max(6, Math.min(15, car.speed));
      } else {
        const ahead = leaders.get(car.id) ?? this.crossingLeader(car, crossingsByNode.get(car.lane.to));
        this.followLane(car, ahead);
      }
    }
  }

  crossingLeader(car, vehicles) {
    if (!vehicles || !this.timings.has(car.lane.to)) return;
    let nearest;
    for (const other of vehicles) {
      if (other.lane.id !== car.lane.id) continue;
      const length = movements.get(movementKey(other)).length;
      const clearance = Math.min(length, requiredClearance(car, other));
      const distance = stoppingDistance(car.lane) + other.crossing * length - Math.max(0, clearance - ENTRY_HEADWAY);
      if (!nearest || distance < nearest.distance) nearest = { distance, speed: other.speed };
    }
    return nearest;
  }

  advanceCrossing(car, vehicles, exitDistance = Infinity) {
    const key = movementKey(car);
    const path = movements.get(key);
    const { length, gap } = path;
    const distance = car.crossing * length;
    let available = length + exitDistance - RADIUS - MIN_GAP;
    for (const other of vehicles) {
      if (other.lane.id !== car.lane.id || other.enteredAt >= car.enteredAt) continue;
      const boundary = movementKey(other) === key
        ? other.crossing * length - gap
        : sharedApproachLimit(other, path);
      available = Math.min(available, boundary);
    }
    const travel = Math.min(car.speed * DT, Math.max(0, available - distance));
    car.crossing = (distance + travel) / length;
    car.speed = travel / DT;
    if (car.speed < 1) car.wait += DT;
  }

  advanceRoundabout(car, circulating) {
    const route = ringRoute(car);
    const heading = ringAngle(car, route);
    const front = circulating.reduce((gap, other) => other.id === car.id ? gap :
      Math.min(gap, wrap(heading - other.heading) * RING), Infinity);
    const distance = Math.min(car.speed * DT, Math.max(0, front - 17));
    car.speed = distance / DT;
    car.crossing += distance;
    if (car.speed < 1) car.wait += DT;
    return mergeEntryLength + route.arc + MERGE;
  }

  followLane(car, ahead) {
    const stop = stoppingDistance(car.lane);
    let boundary = stop;
    const cruise = this.limits[car.lane.street] * MPH * car.pace * (car.mode === 'speeding' ? 1.65 : 1);
    const phase = this.phase(car.lane.to);
    const green = phase && (car.lane.horizontal ? phase.ew : phase.ns) === 'green';
    let target = Math.min(cruise, green ? Infinity : Math.sqrt(Math.max(0, 46 * (stop - car.distance))));
    if (ahead) {
      boundary = Math.min(boundary, ahead.distance - MIN_GAP);
      const cushion = Math.max(0, ahead.distance - car.distance - car.gap);
      target = Math.min(target, Math.sqrt(ahead.speed ** 2 + 36 * cushion));
    }
    const speed = Math.max(0, Math.min(car.speed + car.accel * DT, Math.max(target, car.speed - 30 * DT)));
    const distance = Math.max(car.distance, Math.min(boundary, car.distance + speed * DT));
    car.speed = (distance - car.distance) / DT;
    car.distance = distance;
    if (stop - car.distance <= 0.35 && car.speed < 2) car.arrived ??= this.elapsed;
    if (car.speed < 1) car.wait += DT;
  }
}
