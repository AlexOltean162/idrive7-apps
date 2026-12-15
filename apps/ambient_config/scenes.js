'use strict';
/**
 * scenes.js - what each light shows at a moment. Pure: a scene and a light in, { rgb, bright } out.
 *
 * A scene: { kind, upper: { rgb, bright }, lower: { rgb, bright }, speed }
 *   solid      upper and lower lights each their own colour (the same colour for both: one colour)
 *   breathing  the colour slowly brighter and dimmer
 *   rainbow    the whole cabin through every colour
 *   fade       slowly from the upper colour to the lower one and back
 *   wave       a band of colour rolling from one side of the cabin to the other (bus by bus)
 *   welcome    a sweep of the colour from the dash to the rear, once (then solid)
 *   pulse      red for 1.5 s, then the colour (Sport)
 * The ring ones: the upper strips round the cabin as a loop (ringOf: the dash's three, the doors' lines, the rear's),
 * the upper colour the base, scene.accent { rgb, bright } the moving strip's colour; they go in steps, each changing
 * one or two strips, so a step is one or two writes and keeps the gateway's pace (~5 writes a second):
 *   comet      the strip runs round the cabin                                  2 writes a step
 *   trail      the strip with a half-colour strip behind it                    3
 *   bounce     the strip from the driver's rear door to the passenger's and back  2
 *   wipe       one strip after another takes the strip's colour, then the base again  1
 *   centre     from the dash's middle out to the rear doors, then back to the base    1-2
 *   sparkle    a strip here and there lights in the strip's colour for a step    2
 *   twin       two strips round the cabin, on opposite sides                   4
 * The lower lights keep the lower colour, an upper light off the ring (console, sunroof) the base.
 * speed: 1 slow, 2 normal, 3 fast.
 */
const KINDS = ['solid', 'breathing', 'rainbow', 'fade', 'wave', 'comet', 'trail', 'bounce', 'wipe', 'centre', 'sparkle', 'twin'];
const ONCE = { welcome: 2600, pulse: 2000 };
const NAMES = { solid: 'Solid', breathing: 'Breathing', rainbow: 'Rainbow', fade: 'Smooth fade', wave: 'Colour wave', welcome: 'Welcome sweep', pulse: 'Sport pulse',
    comet: 'Comet', trail: 'Comet trail', bounce: 'Bounce', wipe: 'Colour wipe', centre: 'Centre out', sparkle: 'Sparkle', twin: 'Two comets' };
/* The ring kinds: ms a step at normal speed, as long as the gateway takes for the step's writes (~0.25 s each). */
const STEP = { comet: 550, trail: 750, bounce: 550, wipe: 330, centre: 500, sparkle: 450, twin: 1000 };
const ACCENT = [0, 70, 255];
const PERIOD = { 1: 1.6, 2: 1, 3: 0.55 };      // x the base time of each animation

function hsv(h, s, v) {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
}
function hueOf(rgb) {
    const [r, g, b] = rgb.map((x) => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
}
/** A hue picked on the ring: within 5 degrees of red, yellow, green, cyan, blue or magenta, exactly that one (a
 * finger is not that precise, and a little green in a red shows orange on the car's LEDs); others as they are. */
function snapHue(h) {
    const s = (Math.round(h / 60) * 60) % 360;
    return Math.abs(((h - s + 540) % 360) - 180) <= 5 ? s : (h + 360) % 360;
}
/** The < / > buttons: the next multiple of 15 degrees (d +-15), so red, green and blue come up exactly. */
const stepHue = (h, d) => ((Math.round((h + d) / 15) * 15) % 360 + 360) % 360;
const mix = (a, b, f) => a.map((x, i) => Math.round(x + (b[i] - x) * f));
const hex = (rgb) => '#' + rgb.map((x) => ('0' + Math.max(0, Math.min(255, x | 0)).toString(16)).slice(-2)).join('');

/** The time a once-only scene lasts (ms), 0 for one that runs on. */
const lasts = (scene) => ONCE[scene && scene.kind] || 0;
/** Whether a scene moves (the lights are written over and over). */
const moves = (scene) => !!scene && scene.kind !== 'solid';
/** Whether a scene goes in steps round the ring (few lights change at a time: each holds its colour until it changes). */
const steps = (scene) => !!scene && STEP[scene.kind] !== undefined;
/** The moving strip's colour (default blue, at the upper lights' brightness). */
const accentOf = (scene) => {
    const a = scene.accent || {};
    return { rgb: Array.isArray(a.rgb) ? a.rgb : ACCENT, bright: typeof a.bright === 'number' ? a.bright : scene.upper.bright };
};

/*
 * The decor lights (the strip under each door's accent, the dash decor, the console decor) are upper lights; with the
 * setting decorWith = 'lower' they go with the lower ones, as BMW's own menu has them (a G01: upper = the door lines,
 * lower = decor, footwells, pockets, #140).
 */
let decorLower = false, decorVer = 0;
function setDecor(v) { if (decorLower !== (v === 'lower')) decorVer++; decorLower = v === 'lower'; }
const partOf = (light) => (light.part === 'upper' && decorLower && /\bdecor\b/i.test(light.name || '') ? 'lower' : light.part);

/*
 * The ring: the upper lights round the cabin's edge, in places along a loop from the driver's side of the rear over the
 * driver's doors, the dash and the passenger's doors to the passenger's side of the rear (x 0 the driver's side, y 0
 * the dash, by a light's middle). The lights of one place (a door's line, its decor, a G26's second strip) step
 * together. Only the places the car has count.
 */
const PLACES = ['rear-d', 'side-d-rear', 'side-d-front', 'dash-d', 'dash-c', 'dash-p', 'side-p-front', 'side-p-rear', 'rear-p'];
function ringPlace(l) {
    if (!l || partOf(l) !== 'upper' || typeof l.x !== 'number' || typeof l.y !== 'number') return null;
    const x = l.x2 == null ? l.x : (l.x + l.x2) / 2, y = l.y2 == null ? l.y : (l.y + l.y2) / 2;
    if (y <= 0.2) return x < 0.38 ? 'dash-d' : x > 0.62 ? 'dash-p' : 'dash-c';
    if (x <= 0.15) return y < 0.5 ? 'side-d-front' : 'side-d-rear';
    if (x >= 0.85) return y < 0.5 ? 'side-p-front' : 'side-p-rear';
    if (y >= 0.78) return x < 0.5 ? 'rear-d' : 'rear-p';
    return null;
}
const rings = new WeakMap();
/** The ring of a car's lights (worked out once per list): { index: light -> place number, n, centre (the dash's middle) }. */
function ringOf(lights) {
    if (!Array.isArray(lights)) return null;
    const c = rings.get(lights);
    if (c && c.ver === decorVer && c.len === lights.length) return c.ring;
    const at = lights.map(ringPlace), present = PLACES.filter((p) => at.indexOf(p) >= 0), index = new Map();
    lights.forEach((l, i) => { if (at[i]) index.set(l, present.indexOf(at[i])); });
    const mid = present.indexOf('dash-c');
    const ring = { index, n: present.length, centre: mid >= 0 ? mid : (present.length - 1) / 2, places: present };
    rings.set(lights, { ver: decorVer, len: lights.length, ring });
    return ring;
}
/* A whole number mixed up (the sparkle's pick each step: the same step, the same strip, on the car and the picture). */
function hash(s) {
    let x = s | 0;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return (x ^ (x >>> 16)) >>> 0;
}

/* A ring kind's light at step s: the base (own), the strip's colour, or the trail's half of each. */
function ringAt(scene, own, i, n, centre, s) {
    const acc = accentOf(scene);
    switch (scene.kind) {
    case 'comet': return i === s % n ? acc : own;
    case 'trail': {
        const head = s % n;
        if (i === head) return acc;
        if (n > 2 && i === (head + n - 1) % n) return { rgb: mix(own.rgb, acc.rgb, 0.5), bright: Math.round((own.bright + acc.bright) / 2) };
        return own;
    }
    case 'twin': return i === s % n || (n > 1 && i === (s + Math.floor(n / 2)) % n) ? acc : own;
    case 'bounce': {
        if (n < 2) return i === 0 && s % 2 === 0 ? acc : own;
        const p = s % (2 * (n - 1)), head = p < n ? p : 2 * (n - 1) - p;
        return i === head ? acc : own;
    }
    case 'wipe': {
        // lap 0: one strip after another takes the strip's colour; lap 1: they go back to the base the same way
        const lap = Math.floor(s / n) % 2, pos = s % n;
        return (lap === 0) === (i <= pos) ? acc : own;
    }
    case 'centre': {
        // a level for each step out from the dash's middle (both sides at once); out in the strip's colour, then the
        // base out after it
        const lvl = Math.floor(Math.abs(i - centre) + 1e-9), top = Math.floor(Math.max(centre, n - 1 - centre) + 1e-9), p = s % (2 * (top + 1));
        return p <= top ? (lvl <= p ? acc : own) : (lvl <= p - top - 1 ? own : acc);
    }
    case 'sparkle': {
        // each step another strip than the step before (the same one twice would be a step with no change): from the
        // start of a block of 64 steps, each pick moved on by 1 to n - 1 places (a repeat can only fall where a block starts)
        if (n < 2) return i === 0 && s % 2 === 0 ? acc : own;
        const s0 = s - (s % 64);
        let a = hash(s0) % n;
        for (let q = s0 + 1; q <= s; q++) a = (a + 1 + hash(q) % (n - 1)) % n;
        return i === a ? acc : own;
    }
    default: return own;
    }
}

/** What a light shows: the scene, the light ({ part, name, x, y }), t ms since the scene started, the car's ring (ringOf). */
function lightAt(scene, light, t, ring) {
    const own = scene[partOf(light) === 'upper' ? 'upper' : 'lower'] || scene.upper;
    const base = scene.upper, k = PERIOD[scene.speed] || 1;
    if (STEP[scene.kind] !== undefined) {
        const i = ring && ring.n ? ring.index.get(light) : undefined;
        if (i === undefined) return own;
        return ringAt(scene, own, i, ring.n, ring.centre, Math.floor(Math.max(0, t) / (STEP[scene.kind] * k)));
    }
    switch (scene.kind) {
    case 'breathing': {
        const f = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / (4000 * k));
        return { rgb: own.rgb, bright: Math.round(own.bright * (0.12 + 0.88 * f)) };
    }
    case 'rainbow':
        return { rgb: hsv((t / (12000 * k) * 360) % 360, 1, 1), bright: base.bright };
    case 'fade': {
        const f = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / (8000 * k));
        return { rgb: mix(scene.upper.rgb, scene.lower.rgb, f), bright: Math.round(scene.upper.bright + (scene.lower.bright - scene.upper.bright) * f) };
    }
    case 'wave': {
        // the base colour's hue, a band 120 degrees wide rolling from one LIN bus to the other (on a G20 the passenger's
        // doors, then the dash and the driver's doors): every light of a bus one colour, so a frame is one write a bus
        // (NAD 0) and the wave stays smooth; a light without a bus (the picture's) by where it sits, front to rear
        const at = typeof light.bus === 'number' ? light.bus * 0.25 : light.y;
        const h = hueOf(base.rgb) + 60 * Math.sin(2 * Math.PI * (t / (5000 * k) - at));
        return { rgb: hsv((h + 360) % 360, 1, 1), bright: base.bright };
    }
    case 'welcome': {
        // the lights come on from the dash to the rear
        const front = t / ONCE.welcome * 1.4 - 0.2, f = Math.max(0, Math.min(1, (front - light.y) / 0.2));
        return { rgb: own.rgb, bright: Math.round(own.bright * f) };
    }
    case 'pulse': {
        // one long red: the lights are written one after the other, quick flashes would never reach them all
        return t < 1500 ? { rgb: [255, 0, 0], bright: 100 } : own;
    }
    default:
        return own;
    }
}

module.exports = { KINDS, NAMES, STEP, ACCENT, lightAt, setDecor, partOf, lasts, moves, steps, accentOf, ringOf, ringPlace, hsv, hueOf, snapHue, stepHue, hex, mix };
