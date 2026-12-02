import { angle, APPROACH, CAR_HALF_LENGTH, pose, position, RING, stopLineInset } from './simulation.mjs?v=kirkland-gateways-1';

const palette = { grass: '#30463b', curb: '#627367', asphalt: '#263435', accent: '#e5f39d',
  green: '#9ff581', amber: '#ffcc70', red: '#ff6d5d', stop: '#e68861' };
const paints = ['#f5efe0', '#92d2db', '#d3e89c', '#f3cd78', '#e89d73', '#d7b1ca', '#aeb4ed'];

export class TownMap {
  constructor(canvas, town) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.staticMap = document.createElement('canvas');
    this.setTown(town);
  }

  setTown(town) {
    this.town = town;
    this.ready = false;
    this.canvas.style.aspectRatio = town.width + ' / ' + town.height;
    this.canvas.setAttribute('aria-label', 'Map of ' + town.name + '. Use the inspector to select an object without a pointer.');
  }

  resize() {
    const { width: worldWidth, height, streets, points, roundabouts, gateways } = this.town;
    const width = Math.max(1, Math.min(3000, Math.round(this.canvas.clientWidth * Math.min(devicePixelRatio || 1, 2))));
    if (width === this.staticMap.width && this.staticMap.height === this.canvas.height && this.ready) return;
    this.ready = true;
    this.canvas.width = this.staticMap.width = width;
    this.canvas.height = this.staticMap.height = Math.round(width * height / worldWidth);
    const c = this.staticMap.getContext('2d');
    c.scale(this.canvas.width / worldWidth, this.canvas.height / height);
    c.fillStyle = palette.grass;
    c.fillRect(0, 0, worldWidth, height);
    if (this.town.id === 'kirkland') {
      this.drawKirkland(c);
    } else if (this.town.id === 'bangor') {
      this.drawBangor(c);
    } else {
      this.drawLandmarks(c);
      this.drawBlocks(c);
    }
    for (const { from, to } of streets) {
      line(c, points[from], points[to], palette.curb, 40);
      line(c, points[from], points[to], palette.asphalt, 33);
    }
    for (const [index, [x, y]] of points.entries()) {
      if (!roundabouts.has(index) && !gateways.has(index)) roundRect(c, x - 17, y - 17, 34, 34, 4, palette.asphalt);
    }
    for (const node of roundabouts) this.roundabout(c, ...points[node]);
    for (const node of gateways) {
      const [x, y] = points[node];
      const [a, b] = this.town.incoming[node][0].start;
      const east = Math.abs(x - a) > Math.abs(y - b);
      const caption = east ? 'TO I-405 / REDMOND' : y < b ? 'TO JUANITA' : 'TO HOUGHTON';
      const cx = east ? x - 65 : x + 88;
      const cy = east ? y - 29 : y;
      label(c, caption, cx, cy, '#e0e8cc', 'bold 11px monospace');
      circle(c, x, y, 11, '#b6d5b2');
      label(c, '↔', x, y, '#233329', 'bold 13px monospace');
    }
  }

  roundabout(c, x, y) {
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
    const { width: worldWidth, height, points, streets, incoming, roundabouts, gateways } = this.town;
    this.resize();
    const c = this.context;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.staticMap, 0, 0);
    c.scale(this.canvas.width / worldWidth, this.canvas.height / height);
    for (const street of streets) {
      const a = points[street.from], b = points[street.to];
      const active = selected === 'road:' + street.id;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / length, dy = (b[1] - a[1]) / length;
      const insetA = roundabouts.has(street.from) ? APPROACH + 1 : 22;
      const insetB = roundabouts.has(street.to) ? APPROACH + 1 : 22;
      const p = [a[0] + dx * insetA, a[1] + dy * insetA], q = [b[0] - dx * insetB, b[1] - dy * insetB];
      if (active) {
        for (const side of [-18, 18]) {
          line(c, [p[0] - dy * side, p[1] + dx * side],
            [q[0] - dy * side, q[1] + dx * side], palette.accent, 2);
        }
      }
      if (street.oneWay) {
        c.save();
        c.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 5);
        c.rotate(Math.atan2(dy, dx));
        line(c, [-7, 0], [7, 0], '#ced9c1', 1.6);
        line(c, [3, -4], [7, 0], '#ced9c1', 1.6);
        line(c, [3, 4], [7, 0], '#ced9c1', 1.6);
        c.restore();
      } else {
        c.setLineDash([8, 8]);
        line(c, p, q, '#8e9b87', 1);
        c.setLineDash([]);
      }
      const x = (a[0] + b[0]) / 2 + dy * 27;
      const y = (a[1] + b[1]) / 2 - dx * 27;
      roundRect(c, x - 12, y - 9, 24, 18, 4, active ? palette.accent : '#c4d3bb');
      label(c, String(sim.limits[street.id]), x, y, '#233329', 'bold 11px monospace');
    }

    for (const [node, [x, y]] of points.entries()) {
      if (selected === 'node:' + node) {
        c.setLineDash([4, 3]);
        c.strokeStyle = palette.accent;
        c.lineWidth = 2;
        c.beginPath();
        if (roundabouts.has(node)) c.arc(x, y, 58, 0, Math.PI * 2);
        else c.roundRect(x - 22, y - 22, 44, 44, 6);
        c.stroke();
        c.setLineDash([]);
      }
      if (gateways.has(node)) continue;
      const phase = sim.phase(node);
      for (const lane of incoming[node]) {
        const direction = angle(lane);
        const nx = -Math.sin(direction), ny = Math.cos(direction);
        const stop = position(lane, lane.length - stopLineInset(roundabouts.has(node)));
        line(c, [stop[0] - nx * 5, stop[1] - ny * 5], [stop[0] + nx * 5, stop[1] + ny * 5], '#bbc4aa', 1);
        const px = stop[0] + nx * 15 * lane.side, py = stop[1] + ny * 15 * lane.side;
        if (roundabouts.has(node)) {
          c.save(); c.translate(px, py); c.rotate(direction - Math.PI / 2);
          c.fillStyle = '#ead6a0'; c.beginPath();
          c.moveTo(0, -5); c.lineTo(-5, 4); c.lineTo(5, 4); c.closePath(); c.fill();
          c.restore();
          continue;
        }
        const state = phase ? (lane.horizontal ? phase.ew : phase.ns) : 'stop';
        if (phase) {
          this.signal(c, px, py, state);
        } else {
          circle(c, px, py, 5.5, palette.asphalt);
          roundRect(c, px - 3, py - 3, 6, 6, 1, palette.stop);
        }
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

  signal(c, x, y, active) {
    roundRect(c, x - 6, y - 14, 12, 28, 3, '#101a1b');
    const off = { red: '#5b3733', amber: '#5e4f31', green: '#354a35' };
    for (const [index, state] of ['red', 'amber', 'green'].entries()) {
      const lampY = y + (index - 1) * 8;
      if (state === active) {
        c.save(); c.globalAlpha = 0.22;
        circle(c, x, lampY, 5, palette[state]);
        c.restore();
      }
      circle(c, x, lampY, 3.2, state === active ? palette[state] : off[state]);
    }
  }

  drawBangor(c) {
    const { width, height } = this.town;
    c.fillStyle = '#394f43';
    c.fillRect(0, 0, width, height);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(width, 0); c.lineTo(width, 128);
    c.bezierCurveTo(1065, 137, 1014, 176, 850, 194);
    c.bezierCurveTo(748, 202, 697, 264, 596, 255);
    c.bezierCurveTo(503, 249, 394, 221, 297, 254);
    c.bezierCurveTo(184, 286, 114, 309, 0, 279);
    c.closePath(); c.fillStyle = '#315e6b'; c.fill();

    line(c, [285, 264], [318, 133], '#9da68e', 11);
    line(c, [318, 133], [556, 133], '#9da68e', 10);
    line(c, [613, 253], [613, 158], '#a8a88d', 10);
    for (const x of [365, 415, 465, 515]) {
      line(c, [x, 136], [x, 214], '#b0a380', 4);
      for (const y of [154, 178, 201]) roundRect(c, x + 5, y, 8, 15, 2, '#cbdcce');
    }
    label(c, 'BANGOR MARINA', 457, 239, '#e2eedb', 'bold 13px monospace');
    label(c, 'BELFAST LOUGH', 907, 105, '#b4d2c7', '600 17px monospace');
    label(c, 'N ↑', 1148, 68, '#d9e4cd', 'bold 15px monospace');

    const blocks = [[246, 359, 100, 102], [414, 345, 157, 95], [654, 336, 135, 47],
      [654, 421, 136, 92], [868, 309, 147, 88], [270, 538, 258, 108], [640, 613, 149, 70]];
    for (const [index, [x, y, w, h]] of blocks.entries()) {
      roundRect(c, x, y, w, h, 7, '#526356');
      for (let i = 0; i < 6; i++) {
        const rw = (w - 29) / 3, rx = x + 7 + (i % 3) * (rw + 5);
        const ry = y + 6 + Math.floor(i / 3) * h / 2, rh = Math.min(32, h / 2 - 10);
        roundRect(c, rx + 3, ry + 3, rw, rh, 2, '#37483c');
        roundRect(c, rx, ry, rw, rh, 2, ['#a48169', '#a59779', '#87938b'][(index + i) % 3]);
      }
    }
    for (const [x, y, w, h, name] of [
      [626, 711, 148, 92, 'CASTLE PARK'], [858, 680, 169, 117, 'WARD PARK'],
    ]) {
      roundRect(c, x, y, w, h, 12, '#587752');
      line(c, [x + 14, y + h - 17], [x + w - 15, y + 18], '#a6ad89', 4);
      for (let i = 0; i < 11; i++) {
        const tx = x + 12 + i * 37 % (w - 25), ty = y + 10 + i * 17 % (h - 20);
        circle(c, tx + 2, ty + 3, 7, '#3d573d');
        circle(c, tx, ty, 6.5, '#779266');
      }
      label(c, name, x + w / 2, y + 20, '#ecedd8', 'bold 11px monospace');
    }
    roundRect(c, 675, 754, 52, 22, 3, '#ad9475');
    roundRect(c, 687, 748, 13, 19, 2, '#c2ae88');
    label(c, 'BANGOR CASTLE', 700, 787, '#ecedd8', '600 8px monospace');
    for (let x = 53; x < 364; x += 10) line(c, [x, 766], [x, 784], '#758275', 3);
    for (const y of [770, 780]) line(c, [51, y], [380, y], '#a0a99b', 1.5);
    roundRect(c, 229, 770, 103, 11, 3, '#4f7473');
    for (const x of [240, 255, 270, 285, 300, 315]) roundRect(c, x, 773, 7, 5, 1, '#ecd8a3');
    roundRect(c, 362, 752, 125, 28, 5, '#998668');
    label(c, 'BANGOR STATION', 424, 766, '#222e24', 'bold 10px monospace');
  }

  drawKirkland(c) {
    const height = this.town.height;
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(185, 0);
    c.bezierCurveTo(225, 218, 275, 283, 391, 337);
    c.bezierCurveTo(433, 392, 485, 426, 479, 520);
    c.bezierCurveTo(476, 647, 519, 734, 536, height);
    c.lineTo(0, height); c.closePath();
    c.fillStyle = '#315f68'; c.fill();
    c.strokeStyle = '#9cb3a0'; c.lineWidth = 2; c.stroke();

    for (const [x, y, length] of [[166, 600, 300], [225, 669, 265], [273, 721, 225]]) {
      line(c, [x, y], [x + length, y], '#af9a76', 6);
      for (let stop = x + 23; stop < x + length - 20; stop += 40) {
        line(c, [stop, y], [stop, y - 20], '#b7a782', 2);
        roundRect(c, stop + 4, y - 19, 9, 16, 3, '#cbdcce');
      }
    }
    label(c, 'LAKE WASHINGTON', 187, 398, '#b4d2c7', '600 16px monospace');
    label(c, 'CITY DOCK', 289, 744, '#c1d8c9', '600 10px monospace');

    for (const [x, y, w, h, name] of [
      [470, 517, 148, 91, 'MARINA PARK'], [286, 241, 72, 66, 'HERITAGE PARK'],
      [964, 413, 138, 177, 'PETER KIRK PARK'],
    ]) {
      roundRect(c, x, y, w, h, 13, '#557653');
      line(c, [x + 10, y + h - 15], [x + w - 10, y + 16], '#9fa488', 4);
      for (let i = 0; i < 8; i++) {
        const tx = x + 12 + (i * 31) % (w - 24), ty = y + 11 + (i * 23) % (h - 22);
        circle(c, tx + 2, ty + 2, 7, '#354f3b');
        circle(c, tx, ty, 6.5, '#7b9666');
      }
      label(c, name, x + w / 2, y + h * 0.60, '#e9eed6', w < 90 ? 'bold 8px monospace' : 'bold 11px monospace');
    }

    const blocks = [
      [376, 179, 138, 89], [567, 181, 102, 106], [751, 181, 168, 126],
      [658, 410, 98, 60], [799, 413, 119, 57], [667, 516, 87, 84],
      [796, 516, 125, 78], [669, 652, 86, 110], [797, 650, 124, 124],
      [964, 651, 152, 116],
    ];
    const roofs = ['#a69379', '#93735c', '#8e9c91', '#aa806d'];
    for (const [index, [x, y, w, h]] of blocks.entries()) {
      roundRect(c, x, y, w, h, 7, '#4d6252');
      const size = (w - 27) / 3;
      for (let i = 0; i < 6; i++) {
        const rx = x + 7 + i % 3 * (size + 5);
        const ry = y + 7 + Math.floor(i / 3) * h / 2;
        const depth = Math.min(h / 2 - 11, 28 + (index + i) % 4 * 4);
        roundRect(c, rx + 3, ry + 3, size, depth, 3, '#35483d');
        roundRect(c, rx, ry, size, depth, 3, roofs[(i + index) % roofs.length]);
      }
    }
    label(c, 'DOWNTOWN', 853, 566, '#e7e8ca', 'bold 10px monospace');
    label(c, 'KIRKLAND LIBRARY', 1042, 750, '#e7e8ca', 'bold 10px monospace');
    label(c, 'N ↑', this.town.width - 65, 72, '#d9e4cd', 'bold 15px monospace');
  }

  drawLandmarks(c) {
    // Mill Brook runs outside the street loop. The station sits on the old branch line.
    c.beginPath(); c.moveTo(771, -12);
    c.bezierCurveTo(739, 126, 806, 170, 768, 314);
    c.bezierCurveTo(741, 436, 823, 496, 799, 607);
    c.bezierCurveTo(778, 690, 839, 759, 812, 890);
    c.strokeStyle = '#456d69'; c.lineWidth = 31; c.stroke();
    c.strokeStyle = '#669088'; c.lineWidth = 20; c.stroke();
    for (let x = 103; x < 679; x += 9) line(c, [x, 560], [x, 578], '#526056', 2.5);
    for (const y of [565, 573]) line(c, [100, y], [680, y], '#a0a89b', 1.2);
    roundRect(c, 481, 549, 130, 10, 2, '#89917e');
    roundRect(c, 500, 563, 105, 12, 3, '#405957');
    for (const x of [513, 529, 545, 561, 577, 593]) roundRect(c, x, 566, 7, 5, 1, '#e1c99a');
    label(c, 'MILL BROOK', 770, 36, '#d9e4cd', '600 8px monospace');
    label(c, 'STATION', 552, 587, '#d9e4cd', '600 9px monospace');
    roundRect(c, 104, 28, 65, 28, 3, '#64776a');
    roundRect(c, 109, 32, 29, 20, 2, '#9b7e61');
    for (const x of [146, 155, 164]) line(c, [x, 33], [x, 50], '#a8b39c', 1);

    roundRect(c, 1015, 119, 210, 133, 12, '#465e43');
    for (let row = 0; row < 4; row++) for (let col = 0; col < 7; col++) {
      circle(c, 1036 + col * 28, 140 + row * 23, 6.5, '#71905e');
    }
    label(c, 'ORCHARD', 1119, 233, '#d9e4cd', '600 11px monospace');
    roundRect(c, 1043, 347, 172, 125, 8, '#777968');
    for (const [x, y] of [[1062, 361], [1137, 361], [1062, 412], [1137, 412]]) {
      roundRect(c, x + 4, y + 4, 55, 32, 3, '#414b3e');
      roundRect(c, x, y, 55, 32, 3, '#a39072');
      line(c, [x + 6, y + 16], [x + 49, y + 16], '#d4c4a3', 1);
    }
    label(c, 'GRANARY YARD', 1129, 460, '#d9e4cd', '600 10px monospace');
    for (const [x, labelText] of [[237, 'WEST COMMON'], [549, 'ALLOTMENTS']]) {
      roundRect(c, x - 99, 621, 198, 86, 11, '#526747');
      for (let i = 0; i < 6; i++) {
        roundRect(c, x - 85 + i * 29, 636, 19, 32, 3, i % 2 ? '#768a59' : '#a09065');
      }
      label(c, labelText, x, 687, '#d9e4cd', '600 10px monospace');
    }
    c.fillStyle = '#47716a'; c.beginPath(); c.ellipse(1098, 678, 65, 26, -0.2, 0, Math.PI * 2); c.fill();
    label(c, 'MARSH', 1107, 682, '#d9e4cd', '600 10px monospace');
    label(c, 'FOUNDRY WORKS', 1190, 591, '#d9e4cd', '600 10px monospace');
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
    const { width: worldWidth, height, points, streets, roundabouts } = this.town;
    const box = this.canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * worldWidth / box.width;
    const y = (event.clientY - box.top) * height / box.height;
    const reach = Math.max(13, 10 * worldWidth / box.width);
    const nearest = sim.cars.map(car => {
      const [cx, cy] = pose(car);
      return { id: car.id, distance: Math.hypot(x - cx, y - cy) };
    }).sort((a, b) => a.distance - b.distance)[0];
    if (nearest.distance <= reach) return 'car:' + nearest.id;
    const node = points.findIndex(([px, py], index) => Math.hypot(x - px, y - py) < (roundabouts.has(index) ? 66 : 32));
    if (node >= 0) return 'node:' + node;
    const street = streets.find(({ from, to }) => {
      const [ax, ay] = points[from], [bx, by] = points[to];
      const dx = bx - ax, dy = by - ay;
      const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
      return t >= 0 && t <= 1 && Math.hypot(x - ax - t * dx, y - ay - t * dy) < 35;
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
