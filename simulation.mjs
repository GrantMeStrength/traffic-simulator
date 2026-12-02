export const WIDTH = 800;
export const HEIGHT = 600;
export const DT = 1 / 30;
export const MPH = 0.9;
export const RADIUS = 17;
export const ROUNDABOUT = 4;
export const RING = 43;
export const APPROACH = 60;
export const CAR_HALF_LENGTH = 6.5;
const STOP_CLEARANCE = 2;
const MERGE = 17;
const TAU = 2 * Math.PI;
const junctionRadius = node => node === ROUNDABOUT ? APPROACH : RADIUS;
export const stopLineInset = node => junctionRadius(node) + (node === ROUNDABOUT ? 2 : 3);
export const stoppingDistance = lane => lane.length - stopLineInset(lane.to) - CAR_HALF_LENGTH - STOP_CLEARANCE;
const mergeEntryLength = MERGE + stopLineInset(ROUNDABOUT) - APPROACH + CAR_HALF_LENGTH + STOP_CLEARANCE;
const crossingLength = RADIUS + stopLineInset(0) + CAR_HALF_LENGTH + STOP_CLEARANCE;
export const NAMES = ['Mill & West', 'Mill & High', 'Mill & East', 'Market & West', 'Market Square Roundabout', 'Market & East', 'Station & West', 'Station & High', 'Station & East'];
export const POINTS = NAMES.map((_, i) => [92 + i % 3 * 308, 82 + Math.floor(i / 3) * 218]);
const roadNames = ['Mill Lane', 'Market Street', 'Station Road', 'West Road', 'High Street', 'East Road'];
export const STREETS = roadNames.flatMap((name, index) => [0, 1].map(segment => {
  const horizontal = index < 3;
  const from = horizontal ? index * 3 + segment : index - 3 + segment * 3;
  return { id: index * 2 + segment, name, from, to: from + (horizontal ? 1 : 3), limit: index % 3 === 1 ? 30 : 20 };
}));
export const LANES = STREETS.flatMap(street => [[street.from, street.to], [street.to, street.from]].map(([from, to]) => ({
  id: from * 9 + to, from, to, street: street.id, horizontal: Math.floor(from / 3) === Math.floor(to / 3),
  length: Math.floor(from / 3) === Math.floor(to / 3) ? 308 : 218,
})));
export const EXITS = POINTS.map((_, node) => LANES.filter(lane => lane.from === node));
export const SIGNALS = [1, 3, 7];

export function position(lane, distance) {
  const [x, y] = POINTS[lane.from];
  const [endX, endY] = POINTS[lane.to];
  const dx = (endX - x) / lane.length, dy = (endY - y) / lane.length;
  return [x + dx * distance - dy * 7.5, y + dy * distance + dx * 7.5];
}

export function angle(lane) {
  const [x, y] = POINTS[lane.from], [endX, endY] = POINTS[lane.to];
  return Math.atan2(endY - y, endX - x);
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

function ringPoint(heading) {
  const [x, y] = POINTS[ROUNDABOUT];
  return [x + RING * Math.cos(heading), y + RING * Math.sin(heading)];
}

function interpolate(a, b, progress) {
  return a.map((value, i) => value + (b[i] - value) * progress);
}

function roundaboutPosition(car, distance, route) {
  const entry = ringPoint(route.entry), exit = ringPoint(route.exit);
  if (distance < mergeEntryLength) {
    const start = position(car.lane, stoppingDistance(car.lane));
    return interpolate(start, entry, Math.max(0, distance) / mergeEntryLength);
  }
  if (distance <= mergeEntryLength + route.arc) return ringPoint(route.entry - (distance - mergeEntryLength) / RING);
  const end = position(car.next, APPROACH);
  return interpolate(exit, end, Math.min(1, (distance - mergeEntryLength - route.arc) / MERGE));
}

function turnPosition(car, t) {
  t = Math.max(0, Math.min(1, t));
  const a = position(car.lane, stoppingDistance(car.lane));
  const c = position(car.next, RADIUS);
  // Parallel incoming and outgoing lanes share a centerline through this junction.
  if (car.lane.horizontal === car.next.horizontal) return interpolate(a, c, t);

  const b = POINTS[car.lane.to];
  return a.map((v, i) => (1 - t) ** 2 * v + 2 * (1 - t) * t * b[i] + t ** 2 * c[i]);
}

export function pose(car) {
  if (car.crossing === null) return [...position(car.lane, car.distance), angle(car.lane)];
  if (car.lane.to === ROUNDABOUT) {
    const route = ringRoute(car);
    const a = roundaboutPosition(car, car.crossing - 0.2, route);
    const b = roundaboutPosition(car, car.crossing + 0.2, route);
    return [...roundaboutPosition(car, car.crossing, route), Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  const a = turnPosition(car, car.crossing - 0.01), b = turnPosition(car, car.crossing + 0.01);
  return [...turnPosition(car, car.crossing), Math.atan2(b[1] - a[1], b[0] - a[0])];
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
    this.cars = Array.from({ length: 48 }, (_, i) => {
      const lane = LANES[i * 7 % LANES.length];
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
    const straight = choices.find(exit => exit.horizontal === lane.horizontal);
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
    const circulating = [];
    const lanes = new Map(), occupied = new Set(), reservedExits = new Set(), heads = new Map(), leaders = new Map();
    for (const car of this.cars) {
      if (car.crossing !== null) {
        if (car.lane.to === ROUNDABOUT) circulating.push({ id: car.id, heading: ringAngle(car) });
        else occupied.add(car.lane.to);
        reservedExits.add(car.next.id);
      } else {
        if (!lanes.has(car.lane.id)) lanes.set(car.lane.id, []);
        lanes.get(car.lane.id).push(car);
      }
    }
    for (const cars of lanes.values()) {
      cars.sort((a, b) => b.distance - a.distance);
      const node = cars[0].lane.to;
      if (!heads.has(node)) heads.set(node, []);
      heads.get(node).push(cars[0]);
      cars.slice(1).forEach((car, i) => leaders.set(car.id, { distance: cars[i].distance, speed: cars[i].speed }));
    }
    const admitted = new Set();
    for (const [node, candidates] of heads) {
      if (occupied.has(node)) continue;
      candidates.sort((a, b) => (a.arrived ?? Infinity) - (b.arrived ?? Infinity) || a.id - b.id);
      const phase = this.phase(node);
      for (const car of candidates) {
        if (car.mode === 'broken' || car.distance < stoppingDistance(car.lane) - 0.35 ||
            reservedExits.has(car.next.id) || lanes.get(car.next.id)?.some(next => next.distance <= junctionRadius(node) + 22)) continue;
        if (node === ROUNDABOUT) {
          const { entry } = ringRoute(car);
          if (circulating.some(other => wrap(other.heading - entry) * RING < 43 ||
              wrap(entry - other.heading) * RING < 25)) continue;
        } else if (phase ? (car.lane.horizontal ? phase.ew : phase.ns) !== 'green' :
            car.arrived === null || this.elapsed - car.arrived < 0.85) continue;
        admitted.add(car.id);
        reservedExits.add(car.next.id);
        break;
      }
    }
    for (const car of this.cars) {
      if (car.mode === 'broken') continue;
      if (car.crossing !== null) {
        const node = car.lane.to;
        const inRoundabout = node === ROUNDABOUT;
        car.speed = Math.min(15, car.speed + 14 * DT);
        let finish = 1;
        if (inRoundabout) {
          finish = this.advanceRoundabout(car, circulating);
        } else {
          car.crossing += car.speed * DT / crossingLength;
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
        car.speed = Math.max(6, Math.min(15, car.speed));
      } else {
        this.followLane(car, leaders.get(car.id));
      }
    }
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
      boundary = Math.min(boundary, ahead.distance - 15);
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
