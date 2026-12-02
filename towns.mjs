function town(id, name, width, height, defaultNode, junctions, roads, signals, roundaboutNodes, fleetSize, { driveOnLeft = false, label = name, gatewayNodes = [] } = {}) {
  const names = junctions.map(([label]) => label);
  const points = junctions.map(([, x, y]) => [x, y]);
  const roundabouts = new Set(roundaboutNodes);
  const gateways = new Set(gatewayNodes);
  const segments = new Map();
  const streets = roads.flatMap(([name, limit, nodes, oneWay]) =>
    nodes.slice(1).map((to, index) => {
      const segment = (segments.get(name) ?? 0) + 1;
      segments.set(name, segment);
      return { name, from: nodes[index], to, limit, segment, oneWay };
    })).map((street, id) => ({ ...street, id }));
  const lanes = streets.flatMap(street => {
    const directions = [[street.from, street.to]];
    if (!street.oneWay) directions.push([street.to, street.from]);
    return directions.map(([from, to]) => {
      const start = points[from], end = points[to];
      const dx = end[0] - start[0], dy = end[1] - start[1];
      return { from, to, start, end, side: driveOnLeft ? -1 : 1, street: street.id, horizontal: Math.abs(dx) >= Math.abs(dy),
        length: Math.hypot(dx, dy), angle: Math.atan2(dy, dx),
        startsAtRoundabout: roundabouts.has(from), endsAtRoundabout: roundabouts.has(to), endsAtGateway: gateways.has(to) };
    });
  }).map((lane, id) => ({ ...lane, id }));
  const exits = points.map((_, node) => lanes.filter(lane => lane.from === node));
  const incoming = points.map((_, node) => lanes.filter(lane => lane.to === node));
  return { id, name, label, width, height, defaultNode, names, points, streets, lanes, exits, incoming,
    signals: signals ?? points.map((_, node) => node).filter(node => !roundabouts.has(node) && !gateways.has(node)),
    roundabouts, gateways, gatewayEntries: gatewayNodes.flatMap(node => exits[node]),
    fleetSize: fleetSize ?? lanes.length * 2 };
}

export const MILLBROOK = town('millbrook', 'Millbrook', 1375, 875, 4,
[
  ['Mill & West', 92, 82], ['Mill & High', 400, 82], ['Mill & East', 708, 82],
  ['Market & West', 92, 300], ['Market Square Roundabout', 400, 300], ['Market & East', 708, 300],
  ['Station & West', 92, 518], ['Station & High', 400, 518], ['Station & East', 708, 518],
  ['North Bridge', 982, 82], ['Orchard Gate', 1263, 82], ['Harbour Bridge', 982, 300],
  ['Granary Roundabout', 1263, 300], ['Quay & Foundry', 982, 518], ['Foundry Gate', 1263, 518],
  ['West Common', 92, 756], ['Coach Road & High', 400, 756], ['Southern Crossing', 708, 756],
  ['Marsh Junction', 982, 756], ['South Wharf', 1263, 756],
],
[
  ['Mill Lane', 20, [0, 1, 2]], ['Market Street', 30, [3, 4, 5]], ['Station Road', 20, [6, 7, 8]],
  ['West Road', 20, [0, 3, 6, 15]], ['High Street', 30, [1, 4, 7, 16]], ['East Road', 20, [2, 5, 8, 17]],
  ['Orchard Road', 25, [2, 9, 10]], ['Harbour Road', 30, [5, 11, 12]], ['Foundry Road', 25, [13, 14]],
  ['Quay Street', 20, [9, 11, 13, 18]], ['Ship Street', 25, [10, 12, 14, 19]],
  ['Coach Road', 35, [15, 16, 17, 18, 19]], ['Marsh Cut', 30, [13, 19]],
],
[1, 3, 7, 11, 14, 17], [4, 12]);

export const KIRKLAND = town('kirkland', 'Kirkland', 1360, 985, 6, [
  ['Market & 4th', 330, 154], ['1st & 4th', 546, 154], ['2nd & 4th', 720, 154], ['3rd & 4th', 944, 154],
  ['Market & Central', 402, 310], ['1st & Central', 546, 338], ['Lake & Central', 644, 373], ['Main & Central', 775, 390], ['3rd & Central', 944, 390], ['Central & Kirkland Way', 1130, 390],
  ['Lake & Park Lane', 644, 493], ['Main & Park Lane', 775, 493], ['3rd & Park Lane', 944, 493],
  ['Lake & Kirkland', 644, 625], ['Main & Kirkland', 775, 625], ['3rd & Kirkland', 944, 625], ['Kirkland Way & Kirkland Ave', 1130, 625],
  ['Lake & 2nd Ave S', 594, 805], ['State & 2nd Ave S', 775, 805], ['3rd & 2nd Ave S', 944, 805],
  ['Market Street · North', 294, 37], ['Central Way · East', 1321, 390], ['Lake Washington Boulevard · South', 564, 947],
], [
  ['4th Avenue', 20, [0, 1, 2, 3]], ['Market Street', 25, [20, 0, 4]], ['1st Street', 20, [1, 5]],
  ['2nd Street', 20, [2, 6]], ['3rd Street', 20, [3, 8, 12, 15, 19]],
  ['Central Way', 25, [4, 5, 6, 7, 8, 9, 21]], ['Main Street', 20, [7, 11, 14]],
  ['Lake Street', 25, [6, 10, 13, 17]], ['Lake Washington Boulevard', 25, [17, 22]], ['Park Lane', 15, [10, 11], true], ['Park Lane', 15, [11, 12]],
  ['Kirkland Avenue', 25, [13, 14, 15, 16]], ['Kirkland Way', 25, [9, 16]],
  ['State Street', 20, [14, 18]], ['2nd Avenue South', 20, [17, 18, 19]],
], [4, 6, 8, 13, 15], [], 76, { gatewayNodes: [20, 21, 22] });

// The outer streets join the city approaches into a closed simulation network.
export const BANGOR = town('bangor', 'Bangor', 1220, 900, 2, [
  ['Queen’s Parade & Gray’s Hill', 170, 349], ['Queen’s Parade & King Street', 379, 306],
  ['Main Street & High Street', 626, 310], ['High Street & Seacliff Road', 830, 269],
  ['Seacliff Road & Clifton Road', 1084, 224], ['Clifton Road & Holborn Avenue', 1081, 459],
  ['High Street & Bingham Street', 831, 407], ['Main Street & Hamilton Road', 607, 490],
  ['Main Street & Abbey Street', 555, 681], ['Hamilton Road & Castle Street', 836, 577],
  ['Hamilton Road & Gransha Road', 1065, 671], ['Gray’s Hill & Brunswick Road', 210, 547],
  ['Brunswick Road & Belfast Road', 333, 713], ['King Street & Central Avenue', 388, 471],
  ['Abbey Street & Castle Park Road', 594, 826], ['Castle Street & Castle Park Road', 825, 826],
  ['Gransha Road & Ward Park', 1061, 826],
], [
  ['Queen’s Parade', 20, [0, 1, 2]], ['Seacliff Road', 25, [3, 4]],
  ['High Street', 20, [2, 6, 3]], ['Clifton Road', 25, [4, 5]],
  ['Holborn Avenue', 20, [5, 6]], ['Main Street', 20, [2, 7, 8]],
  ['Hamilton Road', 25, [7, 9, 10]], ['Bingham Street', 20, [6, 9]],
  ['Gray’s Hill', 20, [0, 11]], ['King Street', 20, [1, 13]], ['Central Avenue', 20, [11, 13, 7]],
  ['Brunswick Road', 25, [11, 12]], ['Belfast Road', 30, [12, 8]], ['Abbey Street', 25, [8, 14]],
  ['Castle Park Road', 20, [14, 15, 16]], ['Castle Street', 25, [9, 15]], ['Gransha Road', 25, [10, 16]],
], null, [], 72, { driveOnLeft: true, label: 'Bangor, Northern Ireland' });

export const TOWNS = [MILLBROOK, KIRKLAND, BANGOR];
