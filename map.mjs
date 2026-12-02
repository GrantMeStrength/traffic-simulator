import { angle, APPROACH, CAR_HALF_LENGTH, EXITS, HEIGHT, POINTS, pose, position, RING, ROUNDABOUT, stopLineInset, STREETS, WIDTH } from './simulation.mjs';

const palette = { grass: '#30463b', curb: '#627367', asphalt: '#263435', accent: '#e5f39d',
  green: '#9ff581', amber: '#ffcc70', red: '#ff6d5d', stop: '#e68861' };
const paints = ['#f5efe0', '#92d2db', '#d3e89c', '#f3cd78', '#e89d73', '#d7b1ca', '#aeb4ed'];

export class TownMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.staticMap = document.createElement('canvas');
  }

  resize() {
    const width = Math.max(1, Math.round(this.canvas.clientWidth * Math.min(devicePixelRatio || 1, 3)));
    if (width === this.staticMap.width && this.staticMap.height === this.canvas.height && this.ready) return;
    this.ready = true;
    this.canvas.width = this.staticMap.width = width;
    this.canvas.height = this.staticMap.height = Math.round(width * HEIGHT / WIDTH);
    const c = this.staticMap.getContext('2d');
    c.scale(this.canvas.width / WIDTH, this.canvas.height / HEIGHT);
    c.fillStyle = palette.grass;
    c.fillRect(0, 0, WIDTH, HEIGHT);
    this.drawLandmarks(c);
    this.drawBlocks(c);
    for (const { from, to } of STREETS) {
      line(c, POINTS[from], POINTS[to], palette.curb, 40);
      line(c, POINTS[from], POINTS[to], palette.asphalt, 33);
    }
    for (const [index, [x, y]] of POINTS.entries()) {
      if (index !== ROUNDABOUT) roundRect(c, x - 17, y - 17, 34, 34, 4, palette.asphalt);
    }
    const [x, y] = POINTS[ROUNDABOUT];
    circle(c, x, y, 59, palette.curb);
    circle(c, x, y, 55.5, palette.asphalt);
    circle(c, x, y, 30, '#93a684');
    circle(c, x, y, 27, '#50664c');
    circle(c, x, y, 15, '#a7b394');
    circle(c, x, y, 11, '#527f84');
    circle(c, x, y, 4, '#9ebcb4');
    for (let index = 0; index < 4; index++) {
      const heading = index * Math.PI / 2 + Math.PI / 4;
      const tx = x + RING * Math.cos(heading), ty = y + RING * Math.sin(heading);
      c.save();
      c.translate(tx, ty);
      c.rotate(heading - Math.PI / 2);
      line(c, [-4, 0], [5, 0], '#c1cdb5', 1.3);
      line(c, [2, -3], [5, 0], '#c1cdb5', 1.3);
      line(c, [2, 3], [5, 0], '#c1cdb5', 1.3);
      c.restore();
    }
  }

  draw(sim, selected) {
    this.resize();
    const c = this.context;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.staticMap, 0, 0);
    c.scale(this.canvas.width / WIDTH, this.canvas.height / HEIGHT);
    for (const street of STREETS) {
      const a = POINTS[street.from], b = POINTS[street.to];
      const active = selected === 'road:' + street.id;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / length, dy = (b[1] - a[1]) / length;
      const insetA = street.from === ROUNDABOUT ? APPROACH + 1 : 22;
      const insetB = street.to === ROUNDABOUT ? APPROACH + 1 : 22;
      const p = [a[0] + dx * insetA, a[1] + dy * insetA], q = [b[0] - dx * insetB, b[1] - dy * insetB];
      if (active) {
        for (const side of [-18, 18]) {
          line(c, [p[0] - dy * side, p[1] + dx * side],
            [q[0] - dy * side, q[1] + dx * side], palette.accent, 2);
        }
      }
      c.setLineDash([8, 8]);
      line(c, p, q, '#8e9b87', 1);
      c.setLineDash([]);
      const x = (a[0] + b[0]) / 2 + (dx === 0 ? 27 : 0);
      const y = (a[1] + b[1]) / 2 - (dy === 0 ? 27 : 0);
      roundRect(c, x - 12, y - 9, 24, 18, 4, active ? palette.accent : '#c4d3bb');
      label(c, String(sim.limits[street.id]), x, y, '#233329', 'bold 11px monospace');
    }

    for (const [node, [x, y]] of POINTS.entries()) {
      if (selected === 'node:' + node) {
        c.setLineDash([4, 3]);
        c.strokeStyle = palette.accent;
        c.lineWidth = 2;
        c.beginPath();
        if (node === ROUNDABOUT) c.arc(x, y, 58, 0, Math.PI * 2);
        else c.roundRect(x - 22, y - 22, 44, 44, 6);
        c.stroke();
        c.setLineDash([]);
      }
      const phase = sim.phase(node);
      for (const lane of EXITS[node]) {
        const direction = angle(lane);
        const [sx, sy] = position(lane, stopLineInset(node));
        // The incoming approach is across the centreline from the outgoing lane.
        const nx = -Math.sin(direction), ny = Math.cos(direction);
        const stop = [sx - nx * 15, sy - ny * 15];
        line(c, [stop[0] - nx * 5, stop[1] - ny * 5], [stop[0] + nx * 5, stop[1] + ny * 5], '#bbc4aa', 1);
        const px = stop[0] - nx * 15, py = stop[1] - ny * 15;
        if (node === ROUNDABOUT) {
          c.save(); c.translate(px, py); c.rotate(direction + Math.PI / 2);
          c.fillStyle = '#ead6a0'; c.beginPath();
          c.moveTo(0, -5); c.lineTo(-5, 4); c.lineTo(5, 4); c.closePath(); c.fill();
          c.restore();
          continue;
        }
        const state = phase ? (lane.horizontal ? phase.ew : phase.ns) : 'stop';
        circle(c, px, py, 5.5, palette.asphalt);
        if (phase) circle(c, px, py, 3.4, palette[state]);
        else roundRect(c, px - 3, py - 3, 6, 6, 1, palette.stop);
      }
    }
    for (const car of sim.cars) {
      const [x, y, heading] = pose(car);
      const color = car.mode === 'broken' ? palette.red : car.mode === 'speeding' ? '#ffd574' : paints[car.id % paints.length];
      if (selected === 'car:' + car.id || car.mode === 'broken') {
        c.strokeStyle = car.mode === 'broken' ? palette.red : palette.accent;
        c.lineWidth = 1.5;
        c.beginPath(); c.arc(x, y, 12, 0, Math.PI * 2); c.stroke();
      }
      c.save();
      c.translate(x, y);
      c.rotate(heading);
      roundRect(c, -6, -3.5, 14, 8, 2.5, '#182322');
      roundRect(c, -CAR_HALF_LENGTH, -3.8, CAR_HALF_LENGTH * 2, 7.6, 2.5, color);
      roundRect(c, -1.5, -2.8, 3.5, 5.6, 1, '#334748');
      c.fillStyle = '#fff4c0';
      c.fillRect(5, -2.4, 1, 1.3); c.fillRect(5, 1.1, 1, 1.3);
      c.restore();
    }
  }

  drawLandmarks(c) {
    // Mill Brook runs outside the street loop. The station sits on the old branch line.
    c.beginPath(); c.moveTo(771, -12);
    c.bezierCurveTo(739, 126, 806, 170, 768, 314);
    c.bezierCurveTo(741, 436, 790, 496, 755, 612);
    c.strokeStyle = '#456d69'; c.lineWidth = 31; c.stroke();
    c.strokeStyle = '#669088'; c.lineWidth = 20; c.stroke();
    for (let x = 103; x < 679; x += 9) line(c, [x, 560], [x, 578], '#526056', 2.5);
    for (const y of [565, 573]) line(c, [100, y], [680, y], '#a0a89b', 1.2);
    roundRect(c, 481, 549, 130, 10, 2, '#89917e');
    roundRect(c, 500, 563, 105, 12, 3, '#405957');
    for (const x of [513, 529, 545, 561, 577, 593]) roundRect(c, x, 566, 7, 5, 1, '#e1c99a');
    label(c, 'MILL BROOK', 768, 36, '#d9e4cd', '600 8px monospace');
    label(c, 'STATION', 552, 587, '#d9e4cd', '600 9px monospace');
    roundRect(c, 104, 28, 65, 28, 3, '#64776a');
    roundRect(c, 109, 32, 29, 20, 2, '#9b7e61');
    for (const x of [146, 155, 164]) line(c, [x, 33], [x, 50], '#a8b39c', 1);
  }

  drawBlocks(c) {
    const names = ['MILL QUARTER', 'TOWN GREEN', 'MARKET QUARTER', 'STATION QUARTER'];
    const roofs = ['#a08668', '#8b9b97', '#9b6f59', '#737f75'];
    for (let i = 0; i < 4; i++) {
      const x = 119 + i % 2 * 308, y = 109 + Math.floor(i / 2) * 218, park = i === 1;
      roundRect(c, x, y, 254, 164, 11, park ? '#415e45' : '#46594c');
      if (i === 2) {
        roundRect(c, x + 43, y + 23, 167, 119, 9, '#a29773');
        roundRect(c, x + 54, y + 30, 145, 104, 5, '#b5a77f');
        for (let n = 0; n < 8; n++) {
          const px = x + 65 + n % 4 * 32, py = y + 43 + Math.floor(n / 4) * 61;
          const color = ['#9e5149', '#688054', '#597b7d', '#ad6d4f'][n % 4];
          roundRect(c, px + 1, py + 3, 21, 18, 2, '#776749');
          roundRect(c, px, py, 21, 16, 2, color);
          for (const step of [5, 10, 15]) line(c, [px + step, py + 2], [px + step, py + 14], '#efe1b7', 1.3);
        }
      } else if (park) {
        line(c, [x + 16, y + 130], [x + 237, y + 34], '#8c9878', 7);
        c.fillStyle = '#47716a'; c.beginPath(); c.ellipse(x + 173, y + 108, 41, 25, -0.18, 0, Math.PI * 2); c.fill();
      } else {
        for (let n = 0; n < 8; n++) {
          const bx = x + 16 + n % 4 * 60, by = y + 16 + Math.floor(n / 4) * 92;
          const w = 31 + (n * 9 + i * 5) % 16, h = 28 + (n * 15 + i * 9) % 20;
          roundRect(c, bx + 5, by + 5, w, h, 3, '#313e33');
          roundRect(c, bx, by, w, h, 3, roofs[(i + n) % roofs.length]);
          line(c, [bx + 4, by + h / 2], [bx + w - 4, by + h / 2], '#bbaa93', 1);
        }
      }
      for (let n = 0; n < 9; n++) {
        const tx = i === 2 ? x + (n % 2 === 0 ? 20 : 231) : x + 16 + (n * 40 + i * 13) % 225;
        const ty = y + (i === 2 ? 24 + n * 30 % 117 : park ? 22 + n * 27 % 123 : 77 + n % 2 * 11);
        circle(c, tx + 2, ty + 3, 7.5, '#263b2f'); circle(c, tx, ty, 6.5, '#648661');
      }
      label(c, names[i], x + 127, y + (park ? 18 : i === 2 ? 87 : 71), i === 2 ? '#332c21' : '#d9e4cd', '600 9px monospace');
    }
  }

  hit(event, sim) {
    const box = this.canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * WIDTH / box.width;
    const y = (event.clientY - box.top) * HEIGHT / box.height;
    const reach = Math.max(13, 10 * WIDTH / box.width);
    const nearest = sim.cars.map(car => {
      const [cx, cy] = pose(car);
      return { id: car.id, distance: Math.hypot(x - cx, y - cy) };
    }).sort((a, b) => a.distance - b.distance)[0];
    if (nearest.distance <= reach) return 'car:' + nearest.id;
    const node = POINTS.findIndex(([px, py], index) => Math.hypot(x - px, y - py) < (index === ROUNDABOUT ? 66 : 32));
    if (node >= 0) return 'node:' + node;
    const street = STREETS.find(({ from, to }) => {
      const [ax, ay] = POINTS[from], [bx, by] = POINTS[to];
      return ay === by ? x >= ax && x <= bx && Math.abs(ay - y) < 37 : y >= ay && y <= by && Math.abs(ax - x) < 37;
    });
    return street ? 'road:' + street.id : '';
  }
}

function roundRect(c, x, y, w, h, radius, color) {
  c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, radius); c.fill();
}

function line(c, [x, y], [endX, endY], color, width) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x, y); c.lineTo(endX, endY); c.stroke();
}

function circle(c, x, y, radius, color) {
  c.fillStyle = color; c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fill();
}

function label(c, value, x, y, color, font) {
  c.fillStyle = color; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(value, x, y);
}
