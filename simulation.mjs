import { MILLBROOK } from './towns.mjs?v=kirkland-gateways-1';

export const DT = 1 / 30;
export const MPH = 0.9;
const RADIUS = 17;
export const RING = 43;
export const APPROACH = 60;
export const CAR_HALF_LENGTH = 6.5;
const STOP_CLEARANCE = 2;
const MIN_GAP = 15;
const ENTRY_HEADWAY = MIN_GAP + 1;
const MERGE = 17;
const TAU = 2 * Math.PI;
const junctionRadius = roundabout => roundabout ? APPROACH : RADIUS;
export const stopLineInset = roundabout => junctionRadius(roundabout) + (roundabout ? 2 : 3);
export const stoppingDistance = lane => lane.endsAtGateway
  ? lane.length
  : lane.length - stopLineInset(lane.endsAtRoundabout) - CAR_HALF_LENGTH - STOP_CLEARANCE;
const mergeEntryLength = MERGE + stopLineInset(true) - APPROACH + CAR_HALF_LENGTH + STOP_CLEARANCE;
const PATH_SAMPLES = 48;
const PATH_CLEARANCE = 16;
const TURN_GAP = 17;
const isStraight = (first, second) => Math.cos(angle(first) - angle(second)) > 0.99999;


export function position(lane, distance) {
  const [x, y] = lane.start;
  const [endX, endY] = lane.end;
  const dx = (endX - x) / lane.length, dy = (endY - y) / lane.length;
  const offset = lane.side * 7.5;
  return [x + dx * distance - dy * offset, y + dy * distance + dx * offset];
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

function ringPoint([x, y], heading) {
  return [x + RING * Math.cos(heading), y + RING * Math.sin(heading)];
}

function interpolate(a, b, progress) {
  return a.map((value, i) => value + (b[i] - value) * progress);
}

function roundaboutPosition(car, distance, route) {
  const node = car.lane.end;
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
    : car.lane.end;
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

const movementTables = new WeakMap();
function movementFor({ lane, next }) {
  return movementTables.get(lane).get(next);
}
function prepareMovements(town) {
  if (movementTables.has(town.lanes[0])) return;
  for (const lane of town.lanes) {
    const movements = new Map();
    if (!lane.endsAtRoundabout) {
      for (const next of town.exits[lane.to].filter(next => next.to !== lane.from)) {
        movements.set(next, createMovement(lane, next));
      }
    }
    movementTables.set(lane, movements);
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

function pathClearances(path, leadingPath) {
  if (path.clearAfter.has(leadingPath)) return path.clearAfter.get(leadingPath);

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
  path.clearAfter.set(leadingPath, clearances);
  return clearances;
}

function requiredClearance(car, leader) {
  const path = movementFor(car), leadingPath = movementFor(leader);
  if (path === leadingPath) return path.gap + 1;
  if (path.gap === MIN_GAP && leadingPath.gap === MIN_GAP &&
      Math.cos(angle(car.lane) - angle(leader.lane)) < -0.99999) return 0;
  const clearances = pathClearances(path, leadingPath);
  // Followers from the same approach share the entrance, then diverge. Check the
  // rest of their path as they move. Cross traffic must clear the whole path.
  return car.lane.id === leader.lane.id ? clearances[1] : clearances.at(-1);
}

function sharedApproachLimit(leader, path) {
  const leadingPath = movementFor(leader);
  const progress = leader.crossing * leadingPath.length;
  const clearances = pathClearances(path, leadingPath);
  const conflict = clearances.findIndex(distance => distance > progress);
  return conflict < 0 ? Infinity : path.samples[Math.max(0, conflict - 1)].distance;
}

function canShareGreen(car, leader) {
  const clearance = requiredClearance(car, leader);
  if (clearance === 0) return true;
  if (leader.mode === 'broken' && movementFor(car) === movementFor(leader)) return false;
  return leader.crossing * movementFor(leader).length >= clearance;
}

export function pose(car) {
  if (car.crossing === null) return [...position(car.lane, car.distance), angle(car.lane)];
  if (car.lane.endsAtRoundabout) {
    const route = ringRoute(car);
    const a = roundaboutPosition(car, car.crossing - 0.2, route);
    const b = roundaboutPosition(car, car.crossing + 0.2, route);
    return [...roundaboutPosition(car, car.crossing, route), Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  const movement = movementFor(car);
  const a = movementPosition(movement, car.crossing - 0.01);
  const b = movementPosition(movement, car.crossing + 0.01);
  return [...movementPosition(movement, car.crossing), Math.atan2(b[1] - a[1], b[0] - a[0])];
}

export class Simulation {
  constructor(town = MILLBROOK) {
    this.town = town;
    prepareMovements(town);
    this.limits = town.streets.map(street => street.limit);
    this.timings = new Map(town.signals.map(node => [node, { horizontal: 21, vertical: 17 }]));
    this.reset();
  }

  reset() {
    this.seed = 42;
    this.elapsed = 0;
    this.crossings = 0;
    this.roundaboutTrips = 0;
    this.gatewayTrips = 0;
    this.nextGatewayChoice = new Map();
    this.cars = Array.from({ length: this.town.fleetSize }, (_, i) => {
      const lane = this.town.lanes[i % this.town.lanes.length];
      return { id: i + 1, lane, next: this.chooseExit(lane), distance: Math.min(stoppingDistance(lane) - 6, Math.max(junctionRadius(lane.startsAtRoundabout) + 5, lane.length * (i < this.town.lanes.length ? 0.31 : 0.70))),
        speed: 10 + this.random() * 6, pace: 0.85 + this.random() * 0.17, accel: 6 + this.random() * 6,
        gap: 16 + this.random() * 8, mode: 'normal', crossing: null, arrived: null, wait: 0 };
    });
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  chooseExit(lane) {
    if (lane.endsAtGateway) return null;
    const choices = this.town.exits[lane.to].filter(exit => exit.to !== lane.from);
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
        if (car.lane.endsAtRoundabout) {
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
      if (this.town.gateways.has(node)) continue;
      const crossing = crossingsByNode.get(node) ?? [];
      const roundabout = this.town.roundabouts.has(node);
      candidates.sort((a, b) => (a.arrived ?? Infinity) - (b.arrived ?? Infinity) || a.id - b.id);
      const phase = this.phase(node);
      for (const car of candidates) {
        if (car.mode === 'broken' || car.distance < stoppingDistance(car.lane) - 0.35) continue;
        const exiting = exitTraffic.get(car.next.id);
        if (exiting) {
          const reserved = crossing.filter(other => other.next.id === car.next.id).length;
          const room = exiting.distance - junctionRadius(roundabout);
          // Leave space for every car already committed to this exit, even if
          // the downstream queue stops before those cars reach it.
          const required = Math.max((reserved + 1) * MIN_GAP + 0.5,
            phase && exiting.speed >= 5 ? MIN_GAP : 22);
          if (room < required) continue;
        }
        if (roundabout) {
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
        const inRoundabout = car.lane.endsAtRoundabout;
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
          car.distance = junctionRadius(inRoundabout);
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
        if (car.lane.endsAtGateway && car.distance >= car.lane.length - 0.01) {
          this.reenterTown(car, exitTraffic);
        }
      }
    }
  }

  reenterTown(car, entryTraffic) {
    const gateway = car.lane.to;
    const alternate = this.town.gatewayEntries.filter(lane => lane.from !== gateway);
    const first = this.nextGatewayChoice.get(gateway) ?? 0;
    for (let offset = 0; offset < alternate.length; offset++) {
      const index = (first + offset) % alternate.length;
      const lane = alternate[index];
      if ((entryTraffic.get(lane.id)?.distance ?? Infinity) < MIN_GAP + 1) continue;
      this.nextGatewayChoice.set(gateway, (index + 1) % alternate.length);
      car.lane = lane;
      car.next = this.chooseExit(lane);
      car.distance = 0;
      car.speed = Math.min(10, this.limits[lane.street] * MPH);
      car.arrived = null;
      entryTraffic.set(lane.id, { distance: 0, speed: car.speed });
      this.gatewayTrips++;
      return;
    }
  }

  crossingLeader(car, vehicles) {
    if (!vehicles || !this.timings.has(car.lane.to)) return;
    let nearest;
    for (const other of vehicles) {
      if (other.lane.id !== car.lane.id) continue;
      const length = movementFor(other).length;
      const clearance = Math.min(length, requiredClearance(car, other));
      const distance = stoppingDistance(car.lane) + other.crossing * length - Math.max(0, clearance - ENTRY_HEADWAY);
      if (!nearest || distance < nearest.distance) nearest = { distance, speed: other.speed };
    }
    return nearest;
  }

  advanceCrossing(car, vehicles, exitDistance = Infinity) {
    const path = movementFor(car);
    const { length, gap } = path;
    const distance = car.crossing * length;
    let available = length + exitDistance - RADIUS - MIN_GAP;
    for (const other of vehicles) {
      if (other.lane.id !== car.lane.id || other.enteredAt >= car.enteredAt) continue;
      const boundary = movementFor(other) === path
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
    const green = car.lane.endsAtGateway || (phase && (car.lane.horizontal ? phase.ew : phase.ns) === 'green');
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
