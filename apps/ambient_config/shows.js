'use strict';
/**
 * shows.js - the welcome and goodbye shows: the outside lights (the body controller's light functions, strobe.js F)
 * and the cabin's ambient light together, played when the car is unlocked (welcome) and when it is locked and left
 * (goodbye), or from the Welcome tab.
 *
 * A show is a list of beats. Each beat flashes its outside lights (ext: names of strobe.js F; the body controller lights
 * each for at most 150 ms and switches it off itself) and may set the whole cabin (cabin, one NAD 0 write a bus):
 *   'own'     the driver's look's upper colour, at bright (0-100, default its own brightness)
 *   'accent'  the moving strip's colour (scenes.js accentOf)
 *   'off'     dark
 *   [r,g,b]   that colour
 * and lasts ms (the writes take ~200 ms each, so a beat with more lights lasts longer than asked). A show is at
 * most SHOW_MAX_MS; after it the cabin goes back to the look (or the car's own colour, for a goodbye).
 *
 *   SHOWS: [{ id, name, when: 'welcome' | 'goodbye', text, beats: [{ ext, cabin, bright, ms }] }]
 *   byId(id)   lengthMs(show) (as designed)   carMs(show, buses) (on the car, the writes taking ~200 ms each)
 */
const SHOW_MAX_MS = 12000;

const b = (ms, ext, cabin, bright) => ({ ms, ext: ext || [], cabin: cabin || null, bright: bright === undefined ? null : bright });
const rep = (n, f) => [].concat.apply([], Array.from({ length: n }, (_, i) => f(i)));

const SIDES = ['parkL', 'parkR'], CORN = ['cornL', 'cornR'], INDS = ['indL', 'indR'];
// the car's front, from the driver's side to the passenger's
const ROW = ['indL', 'cornL', 'fog', 'high', 'cornR', 'indR'];

const SHOWS = [
    {
        id: 'awaken', name: 'Awaken', when: 'welcome',
        text: 'The car wakes up: parking lights, cornering, fogs, a double high-beam blink, the cabin glowing up into your colour',
        beats: [
            b(250, [], 'off'),
            b(300, SIDES, 'own', 10),
            b(300, CORN),
            b(300, ['fog'], 'own', 35),
            b(250, ['high']),
            b(150, []),
            b(250, ['high'], 'own', 70),
            b(400, SIDES.concat(['brake']), 'own'),
        ],
    },
    {
        id: 'sweep', name: 'Sweep', when: 'welcome',
        text: 'A light runs across the front from left to right and back, then the rear lights answer; the cabin goes from the strip\'s colour to yours',
        beats: [b(200, [], 'accent', 60)]
            .concat(ROW.map((f) => b(180, [f])))
            .concat(ROW.slice(0, -1).reverse().map((f) => b(180, [f])))
            .concat([b(250, ['brake'], 'own', 50), b(250, ['reverse']), b(400, ['brake', 'reverse'], 'own')]),
    },
    {
        id: 'heartbeat', name: 'Heartbeat', when: 'welcome',
        text: 'Three heartbeats front and back, the cabin pulsing with them, then settling into your colour',
        beats: rep(3, () => [b(200, ['high', 'brake'], 'accent', 100), b(150, ['high', 'brake']), b(500, [], 'accent', 15)])
            .concat([b(400, SIDES, 'own')]),
    },
    {
        id: 'scanner', name: 'Scanner', when: 'welcome',
        text: 'A light scans across the front and back twice, the cabin in the strip\'s colour, then your colour',
        beats: [b(200, [], 'accent', 80)]
            .concat(rep(2, () => ROW.concat(ROW.slice(1, -1).reverse()).map((f) => b(160, [f]))))
            .concat([b(400, SIDES, 'own')]),
    },
    {
        id: 'fade', name: 'Fade out', when: 'goodbye',
        text: 'A last high-beam blink and the lights going out from the front to the back, the cabin dimming to dark',
        beats: [
            b(300, ['high', 'fog'], 'own'),
            b(300, CORN, 'own', 60),
            b(300, SIDES, 'own', 30),
            b(300, ['brake'], 'own', 10),
            b(300, [], 'off'),
        ],
    },
    {
        id: 'wave', name: 'Wave goodbye', when: 'goodbye',
        text: 'Both indicators wave twice, the rear lights blink, and the cabin fades from the strip\'s colour to dark',
        beats: rep(2, () => [b(300, INDS, 'accent', 80), b(300, [])])
            .concat([b(250, ['brake', 'rearFog'], 'accent', 40), b(250, ['reverse'], 'accent', 15), b(300, [], 'off')]),
    },
];

const byId = (id) => SHOWS.find((s) => s.id === id) || null;
const lengthMs = (show) => show.beats.reduce((n, x) => n + x.ms, 0);
/** How long a show takes on the car: each beat at least its writes (one per outside light, one per cabin change and bus). */
const WRITE_MS = 200;
const carMs = (show, buses) => show.beats.reduce((n, x) => n + Math.max(x.ms, (x.ext.length + (x.cabin ? buses : 0)) * WRITE_MS), 0);

module.exports = { SHOWS, SHOW_MAX_MS, byId, lengthMs, carMs };
