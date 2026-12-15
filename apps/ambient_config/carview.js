'use strict';
/**
 * carview.js - the car as a see-through line drawing after a G20 saloon, nose up, seen from straight above or tilted
 * (a finger drags it: pitch leans the view back over the boot, roll turns it about its length to show a side), with its
 * ambient lights glowing inside at their places. Only the cabin: from the windscreen's foot to the rear window's, with
 * its dash, steering wheel, console, seats and door cards, so the lights' places read.
 *
 *   drawCarView(cv, t, box, lights, colourOf, opts)
 *     box       { x, y, w, h }: the car fits its height, centred
 *     lights    [{ part, x, y, x2, y2, fault }] (lin.js), x 0..1 across from the driver's side, y 0..1 from the dash
 *     colourOf  (light) -> { rgb, bright } | null (null: the car's own colour, drawn dim grey)
 *     opts      { rhd (the driver on the right), pitch (0 straight above .. MAX_PITCH, degrees), roll (-MAX_ROLL .. MAX_ROLL) }
 *
 * The car in metres: x forward, y to the left, z up, the middle at 0. Lines nearer the eye are brighter.
 */
const L = 2.3, W = 0.92;
const MAX_PITCH = 55, MAX_ROLL = 40;

// the plan's half width along the car (v = x / L: 1 nose .. -1 tail): a round nose, a slim waist at the doors,
// the rear haunches a little wider, a squarer tail
const plan = (x) => {
    const v = x / L, p = v > 0 ? 3.2 : 5;
    const base = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), p)), 1 / p);
    return W * base * (0.95 + 0.03 * Math.exp(-Math.pow((x + 1.25) / 0.45, 2)) - 0.015 * Math.exp(-Math.pow((x - 0.1) / 0.6, 2)) + 0.02 * (v > 0.6 ? 0 : 1));
};
// the side profile: the top of the body (a short bonnet, the windscreen, the roof, the fastback rear window, a short boot)
const top = (x) => {
    if (x > 2.2) return 0.74 - (x - 2.2) * 2.2;
    if (x > 1.25) return 0.74 + 0.2 * (2.2 - x) / 0.95;
    if (x > 0.5) return 0.94 + 0.46 * Math.sin((1.25 - x) / 0.75 * Math.PI / 2);
    if (x > -0.75) return 1.4 - 0.02 * (0.5 - x) / 1.25;
    if (x > -1.65) return 1.38 - 0.4 * Math.sin((-0.75 - x) / 0.9 * Math.PI / 2);
    if (x > -2.2) return 0.98 - 0.02 * (-1.65 - x) / 0.55;
    return 0.96 - (-2.2 - x) * 2.4;
};
const belt = (x) => Math.min(top(x) - 0.01, 0.9 + 0.04 * (L - x) / (2 * L));
const inCabin = (x) => x < 1.25 && x > -1.65;
// the roof's half width (the glass's top edge), the side glass's foot, over the cabin
const roofW = (x) => plan(x) * (0.7 + 0.06 * Math.cos(((x + 0.2) / 1.45) * Math.PI / 2));

/* The section across the car at x, from the left sill over the top to the right sill: [y, z]. */
function section(x) {
    const hw = plan(x), b = belt(x), t = top(x), tw = inCabin(x) ? Math.min(hw * 0.9, roofW(x)) : hw * 0.86;
    const mid = (b + t) / 2;
    return [[hw * 0.94, 0.28], [hw, 0.5], [hw * 0.995, b], [(hw + tw) / 2 * 1.03, mid], [tw, t], [tw * 0.4, t + 0.02], [0, t + 0.025],
        [-tw * 0.4, t + 0.02], [-tw, t], [-(hw + tw) / 2 * 1.03, mid], [-hw * 0.995, b], [-hw, 0.5], [-hw * 0.94, 0.28]];
}

/* The cabin's ends: the windscreen's foot (the dash) and the rear window's; the bonnet and the boot are left out. */
const XF = 1.3, XR = -1.55, XM = (XF + XR) / 2;
const SEATS = [0.42, -0.42];                   // the front seats' middles across

/** The cabin's lines: [[points], kind]. Its shell (body, glass) and what is inside (kind 'inside'). */
function carLines() {
    const out = [];
    const N = 22, ST = [];
    for (let i = 0; i <= N; i++) ST.push(XF - (XF - XR) * i / N);
    const secs = ST.map((x) => section(x).map(([y, z]) => [x, y, z]));
    for (let k = 0; k < secs[0].length; k++) {
        // (the roof's middle lines left out: they would cross what is inside)
        if (k >= 5 && k <= 7) continue;
        const kind = k === 0 || k === 12 ? 'sill' : k === 2 || k === 10 ? 'body' : k === 4 || k === 8 ? 'glass' : 'mesh';
        out.push([secs.map((sc) => sc[k]), kind]);
    }
    secs.forEach((pts, i) => { if (i % 4 === 0 && i > 0 && i < N) { out.push([pts.slice(0, 5), 'mesh']); out.push([pts.slice(8), 'mesh']); } });
    out.push([secs[0].slice(0, 5), 'body'], [secs[0].slice(8), 'body'], [secs[N].slice(0, 5), 'body'], [secs[N].slice(8), 'body']);   // the cut ends, up to the glass
    [1, -1].forEach((s) => {
        const xs = []; for (let i = 0; i <= 30; i++) xs.push(1.2 - 2.8 * i / 30);
        out.push([xs.map((x) => [x, s * plan(x) * 0.985, belt(x) + 0.03]), 'glass']);
        out.push([[[0.42, s * roofW(0.42), top(0.42) - 0.01], [0.38, s * plan(0.38) * 0.98, belt(0.38) + 0.03]], 'glass']);   // B pillar
        out.push([[[-0.62, s * roofW(-0.62), top(-0.62) - 0.01], [-0.7, s * plan(-0.7) * 0.98, belt(-0.7) + 0.03]], 'glass']);
        [[1.15, 0.3], [0.05, 0.3], [-1.1, 0.32]].forEach(([x, z]) => out.push([[[x, s * plan(x) * 0.95, z], [x - 0.03, s * plan(x - 0.03), belt(x - 0.03)]], 'mesh']));
        [0.55, -0.55].forEach((x) => out.push([[[x, s * plan(x) * 1.005, 0.82], [x - 0.16, s * plan(x - 0.16) * 1.005, 0.82]], 'body']));
        out.push([[[1.15, s * plan(1.15), 0.96], [1.02, s * (plan(1.02) + 0.2), 0.98], [0.9, s * (plan(0.9) + 0.16), 0.98], [0.95, s * plan(0.95), 0.96]], 'body']);
        // the door cards inside: the armrest along each door, its pull handle
        out.push([[[1.0, s * plan(1.0) * 0.9, 0.66], [0.45, s * plan(0.45) * 0.9, 0.68]], 'inside']);
        out.push([[[0.3, s * plan(0.3) * 0.9, 0.68], [-0.6, s * plan(-0.6) * 0.9, 0.68]], 'inside']);
        out.push([[[-0.75, s * plan(-0.75) * 0.9, 0.68], [-1.35, s * plan(-1.35) * 0.88, 0.66]], 'inside']);
    });
    const ac = (x, z, k, kind) => out.push([[[x, k * plan(x), z], [x, 0, z + 0.03], [x, -k * plan(x), z]], kind]);
    ac(1.22, top(1.22) + 0.01, 0.72, 'glass'); ac(0.5, top(0.5) - 0.01, 0.68, 'glass'); ac(-0.78, top(-0.78) - 0.01, 0.7, 'glass'); ac(-1.62, top(-1.62) + 0.01, 0.76, 'glass');
    out.push([[[0.36, 0.36, 1.43], [0.36, -0.36, 1.43], [-0.32, -0.36, 1.42], [-0.32, 0.36, 1.42], [0.36, 0.36, 1.43]], 'glass']);
    INSIDE.forEach(([pts]) => out.push([pts.concat([pts[0]]), 'inside']));
    // the dash's top edge, the steering wheel and its hub, the iDrive knob
    out.push([[[1.12, 0.8, 0.9], [1.06, 0.4, 0.93], [1.05, 0, 0.94], [1.06, -0.4, 0.93], [1.12, -0.8, 0.9]], 'inside']);
    const ring = (cx2, cy2, cz, r, n, flat) => { const pts = []; for (let a = 0; a <= n; a++) { const q = a / n * Math.PI * 2; pts.push(flat ? [cx2 + r * Math.cos(q), cy2 + r * Math.sin(q), cz] : [cx2 + r * 0.45 * Math.sin(q), cy2 + r * Math.cos(q), cz + r * 0.9 * Math.sin(q)]); } return pts; };
    out.push([ring(0.72, SEATS[0], 0.86, 0.19, 28), 'inside'], [ring(0.72, SEATS[0], 0.86, 0.06, 14), 'inside']);
    out.push([ring(0.02, 0, 0.66, 0.045, 14, true), 'inside']);
    return out;
}
/* What is inside, as flat shapes (filled, then outlined): [points, fill]. Seats: cushion, back, headrest. */
const INSIDE = (() => {
    const h = (x0, x1, y0, y1, z) => [[x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, z]];
    const back = (x0, x1, y0, y1, z0, z1) => [[x0, y0, z0], [x0, y1, z0], [x1, y1, z1], [x1, y0, z1]];
    const SEAT = [62, 68, 80, 255], BACK = [72, 78, 92, 255], HEAD = [82, 88, 102, 255], TRIM = [44, 48, 57, 255];
    const out = [];
    out.push([h(1.1, 0.78, 0.86, -0.86, 0.9), TRIM]);                                     // the dash's top
    out.push([[[0.98, 0.16, 0.94], [0.98, -0.16, 0.94], [1.02, -0.16, 1.1], [1.02, 0.16, 1.1]], [20, 24, 30, 255]]);   // the centre screen
    out.push([h(0.93, 0.8, SEATS[0] + 0.2, SEATS[0] - 0.2, 0.97), [20, 24, 30, 255]]);  // the instruments' hood
    out.push([h(0.9, -0.62, 0.11, -0.11, 0.6), TRIM]);                                    // the console
    out.push([h(-0.18, -0.6, 0.12, -0.12, 0.7), SEAT]);                                    // its armrest
    out.push([h(0.3, 0.18, 0.05, -0.05, 0.64), [96, 104, 120, 255]]);                    // the gear selector
    SEATS.forEach((y) => {
        out.push([h(0.36, -0.12, y + 0.24, y - 0.24, 0.55), SEAT]);
        out.push([back(-0.12, -0.3, y + 0.23, y - 0.23, 0.6, 1.15), BACK]);
        out.push([h(-0.27, -0.36, y + 0.12, y - 0.12, 1.3), HEAD]);
    });
    out.push([h(-0.66, -1.16, 0.72, -0.72, 0.55), SEAT]);
    out.push([back(-1.16, -1.36, 0.7, -0.7, 0.58, 1.05), BACK]);
    [0.48, 0, -0.48].forEach((y) => out.push([h(-1.32, -1.42, y + 0.12, y - 0.12, 1.12), HEAD]));
    return out;
})();
const LINES = carLines();

/** The view: a point -> [screen x, screen y (down), depth (larger: nearer the eye)], before fitting. */
function viewer(pitchDeg, rollDeg) {
    const p = pitchDeg * Math.PI / 180, r = rollDeg * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
    return ([x, y, z]) => {
        const y1 = y * cr - z * sr, z1 = y * sr + z * cr;           // rolled about its length
        return [-y1, -(x * cp + z1 * sp), z1 * cp - x * sp];          // leaned back over the boot
    };
}

/** The cabin's light at fx across, fy from the dash, in metres: upper ones at the dash and the doors' tops, lower ones at the floor. */
function lightPoint(fx, fy, part) {
    return [1.25 - fy * 2.9, (0.5 - fx) * 2 * W * 0.86, part === 'upper' ? (fy < 0.2 ? 0.98 : 0.92) : 0.38];
}

const glow = (rgb, bright, a) => { const f = 0.25 + 0.75 * Math.max(0, Math.min(100, bright)) / 100; return [rgb[0], rgb[1], rgb[2], Math.round(255 * a * f)]; };
const COL = { inside: [140, 148, 160], sill: [210, 216, 224], body: [236, 240, 246], edge: [236, 240, 246], mesh: [150, 158, 170], glass: [140, 182, 225], wheel: [190, 196, 204], lamp: [255, 255, 255], tail: [255, 50, 60] };
const WID = { inside: 1.2, sill: 1.6, body: 2, edge: 1.8, mesh: 1, glass: 1.6, wheel: 1.6, lamp: 3, tail: 3 };

/*
 * A view (box, pitch, roll, rhd) worked out once: every point of the car projected, its lines sorted far to near,
 * the body as two lists of draw ops (under the lights: shadow, floor, what is inside, the far lines; over them: the
 * near lines), their bounds, and the lights' places (got on first use). A frame then only replays the ops, or blits
 * them as two cached layers (drawn once into a texture by the renderer), and draws the lights in their colours. The
 * last KEEP_VIEWS views are kept; one turned away from drops its layers (opts.forgetLayer).
 *   op: ['q', [[x, y] x4], colour] | ['l', xa, ya, xb, yb, width, colour] | ['t', [[x, y]...] (a strip), colour]
 */
const VIEWS = new Map(), KEEP_VIEWS = 4;

function viewOf(box, pitch, roll, rhd, forget) {
    const key = [box.x, box.y, box.w, box.h, pitch.toFixed(2), roll.toFixed(2), rhd ? 1 : 0].join('/');
    let v = VIEWS.get(key);
    if (v) { VIEWS.delete(key); VIEWS.set(key, v); return v; }
    const pr = viewer(pitch, rhd ? -roll : roll);
    // a scale that stays as the view turns: the car's length fits the box's height from straight above
    const k = Math.min(box.h / ((XF - XR) * 1.12), box.w / (2 * W * 1.45)), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const lift = 0.55 * Math.sin(pitch * Math.PI / 180);
    const S = (p) => { const q = pr([p[0] - XM, p[1], p[2]]); return [cx + (rhd ? -q[0] : q[0]) * k, cy + (q[1] + lift) * k, q[2]]; };
    const xy = (q) => [q[0], q[1]];
    const under = [], over = [];
    // its shadow on the ground, then the body's mass: the plan at the belt filled dark
    const strip = (f, z, c) => { for (let i = 0; i < 24; i++) { const xa = XF - (XF - XR) * i / 24, xb = XF - (XF - XR) * (i + 1) / 24; under.push(['q', [S([xa, f(xa), z]), S([xa, -f(xa), z]), S([xb, -f(xb), z]), S([xb, f(xb), z])].map(xy), c]); } };
    strip((x) => plan(x) * 1.06, 0, [0, 0, 0, 120]);
    strip(plan, 0.5, [22, 25, 30, 235]);
    // the cabin's floor a shade lighter, what is inside filled, so the lights' places read against them
    strip((x) => plan(x) * 0.9, 0.1, [27, 30, 36, 255]);
    INSIDE.forEach(([pts, c]) => under.push(['q', pts.map((q) => xy(S(q))), c]));
    const segs = [];
    LINES.forEach(([pts, kind]) => { const q = pts.map(S); for (let i = 1; i < q.length; i++) segs.push([q[i - 1], q[i], kind]); });
    let d0 = Infinity, d1 = -Infinity;
    segs.forEach(([a, b]) => { d0 = Math.min(d0, a[2], b[2]); d1 = Math.max(d1, a[2], b[2]); });
    segs.sort((a, b) => (a[0][2] + a[1][2]) - (b[0][2] + b[1][2]));
    const near = (d) => (d - d0) / Math.max(1e-6, d1 - d0);
    // the far lines, (the lights inside,) then the near lines over them (see-through)
    let lit = false;
    segs.forEach(([a, b, kind]) => {
        const n = near((a[2] + b[2]) / 2);
        if (!lit && n > 0.55) lit = true;
        const c = COL[kind], al = kind === 'lamp' || kind === 'tail' ? 0.95 : kind === 'inside' ? 0.75 : (kind === 'mesh' ? 0.08 : 0.16) + (kind === 'mesh' ? 0.4 : 0.78) * n * n;
        (lit ? over : under).push(['l', a[0], a[1], b[0], b[1], WID[kind], [c[0], c[1], c[2], Math.round(255 * al)]]);
    });
    // the bounds of everything drawn (the widest line's half and a pixel more round it): the layers' size
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    under.concat(over).forEach((op) => { if (op[0] === 'l') { grow(op[1], op[2]); grow(op[3], op[4]); } else op[1].forEach((q) => grow(q[0], q[1])); });
    const ox = Math.floor(x0) - 4, oy = Math.floor(y0) - 4;
    v = { key, S, under, over, ox, oy, w: Math.ceil(x1) + 4 - ox, h: Math.ceil(y1) + 4 - oy, places: new Map(), layered: null };
    VIEWS.set(key, v);
    while (VIEWS.size > KEEP_VIEWS) {
        const old = VIEWS.keys().next().value, ov = VIEWS.get(old);
        VIEWS.delete(old);
        if (ov.layered && forget) { forget('carview-under|' + old, ov.layered.textScale); forget('carview-over|' + old, ov.layered.textScale); }
    }
    return v;
}

/* Draw a view's ops, moved by dx, dy (a layer's own place: its top left at 0, 0). */
function replay(cv, ops, dx, dy) {
    const mv = (q) => [q[0] + dx, q[1] + dy];
    for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        if (op[0] === 'l') cv.line(op[1] + dx, op[2] + dy, op[3] + dx, op[4] + dy, op[5], op[6]);
        else if (op[0] === 'q') cv.quad(dx || dy ? op[1].map(mv) : op[1], op[2]);
        else cv.fill(dx || dy ? op[1].map(mv) : op[1], op[2], true);
    }
}

/* A light's place in a view, worked out once: a line's ends, or a lower light's dot and the pool of light round it on
 * the floor (three rings, each one strip: top half then bottom half back). */
function placeOf(v, l) {
    const key = l.x + ',' + l.y + ',' + l.x2 + ',' + l.y2 + ',' + l.part;
    let p = v.places.get(key);
    if (p) return p;
    if (l.x2 != null) p = { a: v.S(lightPoint(l.x, l.y, l.part)), b: v.S(lightPoint(l.x2, l.y2, l.part)) };
    else {
        const [x, y, z] = lightPoint(l.x, l.y, l.part), r = 0.17, rings = [];
        for (let ring = 3; ring >= 1; ring--) {
            const rr = r * ring / 3, at = (q) => { const s = v.S([x + rr * Math.cos(q), y + rr * 0.8 * Math.sin(q), 0.08]); return [s[0], s[1]]; };
            const top = [], bottom = [];
            for (let a = 0; a <= 8; a++) { top.push(at(Math.PI - a * Math.PI / 8)); bottom.push(at(Math.PI + a * Math.PI / 8)); }
            rings.push(top.concat(bottom.reverse()));
        }
        p = { dot: v.S([x, y, z]), rings };
    }
    p.mark = v.S(lightPoint(l.x, l.y, l.part));
    v.places.set(key, p);
    return p;
}

/*
 * opts.layer (kit gauges layer()) and opts.forgetLayer: the body drawn as two cached layers; opts.live (a finger turning
 * the car: a new view each frame) draws it straight, so no texture is made for a view seen once.
 */
function drawCarView(cv, t, box, lights, colourOf, opts) {
    const o = opts || {};
    const pitch = Math.max(0, Math.min(MAX_PITCH, o.pitch || 0)), roll = Math.max(-MAX_ROLL, Math.min(MAX_ROLL, o.roll || 0));
    const v = viewOf(box, pitch, roll, !!o.rhd, o.forgetLayer);
    const layered = !!(o.layer && !o.live && typeof cv.blit === 'function');
    const body = (part, ops) => {
        if (!layered) return replay(cv, ops, 0, 0);
        v.layered = { textScale: cv.textScale };
        cv.blit(o.layer('carview-' + part + '|' + v.key, v.w, v.h, (r) => replay(r, ops, -v.ox, -v.oy), cv.textScale), v.ox, v.oy);
        return null;
    };
    body('under', v.under);
    // the lights: an upper one a bright strip in a soft spread of its colour; a lower one a pool of light on the floor
    // round it (where a footwell or a door pocket lights), the lamp itself a dot in the middle
    lights.forEach((l) => {
        const c = colourOf(l), rgb = c ? c.rgb : [90, 96, 104], br = c ? c.bright : 30;
        if (c && br <= 0) return;
        const p = placeOf(v, l);
        if (p.a) {
            const a = p.a, b = p.b;
            if (c) [[22, 0.12], [13, 0.26], [8, 0.5]].forEach(([w, al]) => cv.line(a[0], a[1], b[0], b[1], w, glow(rgb, br, al)));
            cv.line(a[0], a[1], b[0], b[1], 4, glow(rgb, br, c ? 1 : 0.6));
            if (c) cv.line(a[0], a[1], b[0], b[1], 1.5, glow(rgb.map((x) => Math.round(x + (255 - x) * 0.7)), br, 0.95));
        } else {
            if (c) { const pool = glow(rgb, br, 0.2); p.rings.forEach((ring) => cv.fill(ring, pool, true)); }
            const d = c ? p.dot : p.mark;
            cv.circle(d[0], d[1], 4, glow(c ? rgb.map((x) => Math.round(x + (255 - x) * 0.5)) : rgb, br, c ? 1 : 0.6));
        }
        if (l.fault) cv.circle(p.mark[0], p.mark[1], 6, t.warn || '#ffb000');
    });
    body('over', v.over);
}

module.exports = { drawCarView, MAX_PITCH, MAX_ROLL };
