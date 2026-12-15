'use strict';
// Ambient config's Sequencer and Stealth (apps/ambient_config/lamps.js, from Exterior Lights, PR #254): a sequence plays
// on the body controller's light functions and gives every used one back (time 0, session left); Stealth darkens both
// FLM01 headlight units and writes their channels back; both stop at once when the gate says no (the car moving),
// Stop stops them, nothing is written while the gate says no; FLM02 headlights can't do Stealth. Against a stubbed
// diagnostic transport that records every request:
//   node kit/tools/test_ambient_lamps.js
const path = require('path');
const APP = path.join(__dirname, '..', '..', 'apps', 'ambient_config');
const { Lamps, stealthWhy, playWhy } = require(path.join(APP, 'lamps'));
const Presets = require(path.join(APP, 'presets'));

let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL ' + m); } else console.log('ok   ' + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = (c, ms) => new Promise((res) => { const end = Date.now() + ms; const poll = () => (c() || Date.now() > end ? res() : setTimeout(poll, 20)); poll(); });

/* The body controller has its light functions (22 D542), the headlight units are FLM01 (22 D667), or FLM02 (22 D6DB). */
let sent = [];
const diag = (head) => ({
    available: true,
    async physical(target, sid, data) {
        sent.push([target, sid].concat(data));
        if (sid === 0x10) return [0x50, data[0]];
        if (sid === 0x3E) return [0x7E, 0x00];
        if (sid === 0x2E) return [0x6E, data[0], data[1]];
        if (sid === 0x31) return [0x71].concat(data.slice(0, 3));
        if (sid === 0x22 && target === 0x40 && data[0] === 0xD5 && data[1] === 0x42) return [0x62, 0xD5, 0x42, 0, 0, 0, 0, 0, 0];
        if (sid === 0x22 && (target === 0x43 || target === 0x44) && head === 'flm' && data[0] === 0xD6 && data[1] === 0x67) {
            const r = [0x62, 0xD6, 0x67];
            for (let i = 0; i < 12; i++) r.push(i < 3 ? 50 : 0, i < 3 ? 80 : 0);
            return r;
        }
        if (sid === 0x22 && (target === 0x43 || target === 0x44) && head === 'flm2' && data[0] === 0xD6 && data[1] === 0xDB) {
            const r = [0x62, 0xD6, 0xDB];
            for (let i = 0; i < 15 * 5; i++) r.push(0);
            return r;
        }
        return null;
    },
});
const writes = () => sent.filter((r) => [0x2E, 0x31].indexOf(r[1]) >= 0);
const log = { info() {}, warn() {}, error() {} };

(async () => {
    let gateNo = null;
    const allowed = () => gateNo;
    const l = new Lamps({ diag: diag('flm'), log, allowed, sleep: (ms) => sleep(Math.min(ms, 5)) });
    await l.find();
    await l.findHeads();
    ok(l.kind === 'fn' && playWhy(l) === null, 'the body controller\'s light functions found: a sequence can play (' + l.kind + ')');
    ok(l.headKind === 'flm' && stealthWhy(l) === null, 'FLM01 headlight units found: Stealth possible');
    ok(writes().length === 0, 'finding writes nothing');

    // a sequence: flashes, then every used function back at time 0 and the session left
    const p = Presets.DEFAULTS[0];
    sent = [];
    await l.play(p.beats, { beatMs: 200, loops: 1 });
    const flashes = sent.filter((r) => r[1] === 0x2E && r[2] === 0xD5 && r[3] === 0x42 && r[r.length - 1] > 0);
    const back = sent.filter((r) => r[1] === 0x2E && r[2] === 0xD5 && r[3] === 0x42 && r[r.length - 1] === 0);
    ok(flashes.length > 0 && flashes.every((r) => r[r.length - 1] <= 15), 'sequence: flashes of at most 150 ms (' + flashes.length + ')');
    ok(back.length > 0 && sent[sent.length - 1][1] === 0x10 && sent[sent.length - 1][2] === 0x01, 'sequence: the used functions back at 0, the session left');
    ok(l.running === null, 'sequence: done');

    // the gate says no: nothing written
    gateNo = 'the car standing still (sequence): no';
    sent = [];
    await l.play(p.beats, { beatMs: 200 });
    await l.stealth({ ms: 60000 });
    ok(writes().length === 0 && /not started/.test(l.note), 'the gate says no: neither starts, nothing written (' + l.note + ')');
    gateNo = null;

    // Stealth: both headlights every channel at 0, kept, then written back as they were when the car moves
    sent = [];
    const run = l.stealth({ ms: 600000 });
    await until(() => l.running === 'stealth' && sent.filter((r) => r[1] === 0x31).length >= 2, 2000);
    const dark = sent.filter((r) => r[1] === 0x31);
    ok(dark.length === 2 && l.running === 'stealth', 'Stealth: both headlight units dark (' + dark.length + ')');
    gateNo = 'the car standing still (stealth): no';
    await run;
    const restore = sent.filter((r) => r[1] === 0x31).slice(2);
    ok(restore.length === 2 && l.running === null && /Stealth stopped: the car standing still/.test(l.note), 'the car moving: Stealth stops, both written back (' + l.note + ')');
    ok(sent.filter((r) => r[1] === 0x10 && r[2] === 0x01).length >= 2, 'Stealth: the sessions left');
    gateNo = null;

    // Stop stops it too
    sent = [];
    const run2 = l.stealth({ ms: 600000 });
    await until(() => l.running === 'stealth', 2000);
    l.stop();
    await run2;
    ok(l.running === null && sent.filter((r) => r[1] === 0x31).length === 4, 'Stop: Stealth ends, the channels written back');

    // FLM02 headlights (a G20's): no Stealth
    sent = [];
    const g20 = new Lamps({ diag: diag('flm2'), log, allowed: () => null, sleep: (ms) => sleep(Math.min(ms, 5)) });
    await g20.findHeads();
    ok(g20.headKind === 'flm2' && /cannot be held dark/.test(stealthWhy(g20)), 'FLM02: Stealth not possible, says why');
    await g20.stealth({ ms: 60000 });
    ok(writes().length === 0, 'FLM02: Stealth pressed, nothing written');

    // Light Show's effects fill a slot: 16 beats of known lights, named after the effect
    const q = Presets.clean(null, Presets.DEFAULTS[0]);
    Presets.EFFECTS.forEach((e) => {
        ok(Presets.fill(q, e[0]) && q.name === e[1] && q.beats.length === Presets.BEATS && q.beats.some((b) => b.length)
            && q.beats.every((b) => b.every((f) => Presets.LIGHTS.some((l) => l[0] === f))), 'effect ' + e[1] + ': 16 beats of known lights');
    });
    Presets.fill(q, 'wigwag');
    ok(q.beats[0].indexOf('indL') >= 0 && q.beats[1].indexOf('indR') >= 0 && q.beats[0].indexOf('indR') < 0, 'Wig-Wag: left, then right');
    ok(!Presets.fill(q, 'nope') && q.name === 'Wig-Wag', 'an unknown effect changes nothing');

    // the welcome and goodbye shows: outside flashes and the cabin by NAD 0 a bus, in one session
    const Shows = require(path.join(APP, 'shows'));
    const FN_REAR_FOG = 0x0E;
    Shows.SHOWS.forEach((s) => {
        ok(s.beats.length && s.beats.every((b) => b.ext.every((f) => Presets.LIGHTS.some((x) => x[0] === f))) && Shows.carMs(s, 2) <= Shows.SHOW_MAX_MS,
            'show ' + s.name + ': known lights, ' + (Shows.carMs(s, 2) / 1000).toFixed(1) + ' s on the car (at most ' + Shows.SHOW_MAX_MS / 1000 + ')');
    });
    // a car without rear fogs: that function refused
    const noFog = diag('flm'), base = noFog.physical;
    noFog.physical = async (target, sid, data) => (sid === 0x2E && data[0] === 0xD5 && data[3] === FN_REAR_FOG
        ? (sent.push([target, sid].concat(data)), [0x7F, 0x2E, 0x31]) : base(target, sid, data));
    let showGate = null;
    const sh = new Lamps({ diag: noFog, log, allowed: (what) => (what === 'goodbye' || what === 'welcome' ? showGate : 'no'), sleep: (ms) => sleep(Math.min(ms, 5)) });
    await sh.find();
    const cabinSeen = [];
    const cabin = (beat) => { cabinSeen.push(beat.cabin); return beat.cabin === 'off' ? { rgb: [0, 0, 0], bright: 0 } : { rgb: [255, 40, 170], bright: 50 }; };
    sent = [];
    const wave = Shows.byId('wave');
    const took = await sh.perform(wave, { what: 'goodbye', buses: [0, 1], cabin });
    const cab = sent.filter((r) => r[1] === 0x2E && ((r[2] === 0xDA && r[3] === 0x5E) || (r[2] === 0xE3 && r[3] === 0xD1)));
    const cabinBeats = wave.beats.filter((b) => b.cabin).length;
    ok(took === true && cab.length === 2 * cabinBeats && cab.every((r) => r[4] === 0), 'show: the cabin by NAD 0 on both buses, each beat with a colour (' + cab.length + ' writes)');
    ok(cab.some((r) => r[6] === 50 && r[7] === 254 && r[8] === 40 && r[9] === 170) && cab.some((r) => r[6] === 0), 'show: the cabin\'s colour and dark as the beats ask');
    const fogAsked = sent.filter((r) => r[1] === 0x2E && r[2] === 0xD5 && r[5] === FN_REAR_FOG);
    ok(fogAsked.length === 1, 'show: a light the car refuses is asked once and left out (rear fog ' + fogAsked.length + 'x)');
    const sflash = sent.filter((r) => r[1] === 0x2E && r[2] === 0xD5 && r[r.length - 1] > 0);
    ok(sflash.length > 0 && sflash.every((r) => r[r.length - 1] <= 15), 'show: outside flashes of at most 150 ms (' + sflash.length + ')');
    const last = sent[sent.length - 1];
    ok(last[1] === 0x10 && last[2] === 0x01 && sent.some((r) => r[2] === 0xD5 && r[5] === 0x06 && r[r.length - 1] === 0), 'show: the used functions back at 0, the session left');
    ok(sh.running === null && /Wave goodbye done/.test(sh.note), 'show: done (' + sh.note + ')');
    // resting after it; then the gate (the car moving) stops it before anything is written
    ok(/rest/.test(String(await sh.perform(wave, { what: 'goodbye' }) === undefined || sh.note)), 'show: a second one right after rests (' + sh.note + ')');
    sh.restUntil = 0;
    showGate = 'the car is moving';
    sent = [];
    await sh.perform(Shows.byId('awaken'), { what: 'welcome', buses: [0, 1], cabin });
    ok(writes().length === 0 && /not started: the car is moving/.test(sh.note), 'show: the car moving, nothing written (' + sh.note + ')');
    showGate = null;
    // the car drives off mid-show: it stops at the next beat and gives the lights back
    sent = [];
    let beatsRun = 0;
    sh.on('beat', () => { if (++beatsRun === 2) showGate = 'the car is moving'; });
    await sh.perform(Shows.byId('scanner'), { what: 'welcome', buses: [0, 1], cabin });
    ok(beatsRun === 2 && /stopped: the car is moving/.test(sh.note) && sent[sent.length - 1][2] === 0x01, 'show: stops when the car moves off, session left (' + sh.note + ')');
    showGate = null;

    console.log('ambient lamps: ' + checks + ' checks, ' + fails + ' failed');
    process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
