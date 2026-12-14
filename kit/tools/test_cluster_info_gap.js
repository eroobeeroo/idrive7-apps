'use strict';

// Cluster Info's following distance widget (apps/cluster_info overlay.js gapRect / drawGap / the widget layer, and
// headway.js): where it sits on the HUD and the cluster, when it shows, what it says. No SDK or car needed:
//   node kit/tools/test_cluster_info_gap.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EventEmitter = require('events');
const Module = require('module');

const ROOT = path.join(__dirname, '..', '..'), KIT = path.join(ROOT, 'kit', 'runtime');
const load = Module._load;
Module._load = function (req, parent, isMain) {
    if (req.startsWith('./kit/')) return load.call(this, path.join(KIT, req.slice(6)), parent, isMain);
    return load.call(this, req, parent, isMain);
};
const { startOverlay, mapRect, badgeRect, gapRect, drawGap, panelSpan } = require(path.join(ROOT, 'apps', 'cluster_info', 'overlay.js'));
const H = require(path.join(ROOT, 'apps', 'cluster_info', 'headway.js'));
const { Canvas } = require(path.join(KIT, 'canvas'));
const theme = require(path.join(KIT, 'themes')).theme('m_tricolour');
let ok = 0;
const check = (name, fn) => { fn(); ok++; console.log('ok   ' + name); };
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/* ---------- where it sits ---------- */
check('HUD: top right of the standard map, right of the turn signal arrows (they end at x 451)', () => {
    assert.deepStrictEqual(gapRect(mapRect('hud', 0), 'hud', false), { x: 455, y: 144, w: 220, h: 88 });
});
check('HUD, every map size: inside what the HUD shows, clear of the arrows and of the panel at the bottom', () => {
    [0, 40, 60, 70, 85].forEach((pct) => {
        const r = mapRect('hud', pct), g = gapRect(r, 'hud', false, panelSpan(r, 'hud'));
        assert(g.x >= 455 && g.x + g.w <= 680 && g.y >= 0 && g.y + g.h <= 400, pct + ' ' + JSON.stringify(g));
        [0, 1, 2, 3, 4].forEach((n) => [true, false].forEach((pw) => {
            const b = badgeRect(r, 'bottom', 'hud', n, pw, true);
            assert(!overlaps(g, b), 'panel ' + pct + ' ' + n + ' ' + JSON.stringify([g, b]));
        }));
    });
});
check('panel at the top: the widget goes to the bottom right, clear of it', () => {
    ['hud', 'map', 'panel'].forEach((tg) => {
        const r = mapRect(tg, 0), g = gapRect(r, tg, true), b = badgeRect(r, 'top', tg, 4, false, false);
        assert(!overlaps(g, b) && g.y > r.y + r.h / 2, tg + ' ' + JSON.stringify([g, b]));
    });
});
check('cluster: 1.4 times the HUD size, 32 in from the map\'s top right', () => {
    assert.deepStrictEqual(gapRect(mapRect('map', 0), 'map', false), { x: 748, y: 32, w: 308, h: 124 });
    const r = mapRect('panel', 0), g = gapRect(r, 'panel', false);
    assert.strictEqual(g.x + g.w, r.x + r.w - 32); assert.strictEqual(g.y, r.y + 32);
});

/* ---------- what it says ---------- */
check('parts: seconds and distance, closing speed past 2 mph, its colours', () => {
    assert.strictEqual(H.widgetParts(null, true), null);
    assert.deepStrictEqual(H.widgetParts({ gapM: 45, sec: 1.9, relKmh: 0.5 }, true), { main: '1.9', unit: 's', level: null, dist: '148 ft', rel: '', relLevel: null });
    const c = H.widgetParts({ gapM: 18, sec: 0.8, relKmh: -19 }, true);
    assert.deepStrictEqual([c.level, c.rel, c.relLevel], ['crit', '-12 mph', 'crit']);
    assert.deepStrictEqual([H.widgetParts({ gapM: 30, sec: 1.3, relKmh: -8 }, true).relLevel, H.widgetParts({ gapM: 60, sec: 2.4, relKmh: 7 }, true).rel], ['warn', '+4 mph']);
    assert.deepStrictEqual(H.widgetParts({ gapM: 4.3, sec: null, relKmh: null }, false), { main: '4.3', unit: 'm', level: null, dist: '', rel: '', relLevel: null });
    assert.strictEqual(H.widgetParts({ gapM: 40, sec: 1.4, relKmh: -20 }, false).rel, '-20 km/h');
});
check('closing speed from the gap: 0.5 m less every 0.3 s = 6 km/h closing; another car starts again', () => {
    let t = 0;
    const h = H.createHeadway({ now: () => t });
    h.fine({ frontVehicleObjectID: 5, frontVehicleGapX: 40 * 16 });
    for (let i = 1; i <= 10; i++) { t += 300; h.fine({ frontVehicleObjectID: 5, frontVehicleGapX: Math.round((40 - i * 0.5) * 16) }); }
    assert(Math.abs(h.now(100).relKmh + 6) < 0.3, JSON.stringify(h.now(100)));
    t += 300; h.fine({ frontVehicleObjectID: 9, frontVehicleGapX: 20 * 16 });
    assert.strictEqual(h.now(100).relKmh, null);
});
check('drawn: backdrop with clear corners, the main value in the warning colour when close', () => {
    const cv = new Canvas(220, 88);
    drawGap(cv, theme, H.widgetParts({ gapM: 18, sec: 0.8, relKmh: -19 }, true), true);
    assert.strictEqual(cv.d[3], 0, 'corner transparent');
    assert(cv.d[(44 * 220 + 110) * 4 + 3] > 150, 'middle covered');
    const blank = new Canvas(220, 88);
    drawGap(blank, theme, null, true);
    assert(blank.d.every((v) => v === 0), 'nobody ahead: nothing');
});

/* ---------- its layer ---------- */
class FakeCR extends EventEmitter {
    constructor(app) { super(); this.app = app; this.layers = new Map(); this.next = 1; this.log = []; FakeCR.last = this; }
    connect() { this.connected = true; setImmediate(() => this.emit('ready')); }
    close() { this.connected = false; }
    image(o) { const r = this.next++; this.layers.set(r, Object.assign({}, o)); this.log.push(['image', r, o]); return r; }
    set(r, o) { Object.assign(this.layers.get(r), o); this.log.push(['set', r, o]); }
    drop(r) { this.layers.delete(r); this.log.push(['drop', r]); }
    pixels(r, rects, px) {
        const l = this.layers.get(r);
        assert.strictEqual(px.length, l.iw * l.ih * 4, 'whole image');
        this.log.push(['pixels', r]);
    }
}

(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-'));
    const status = path.join(dir, 'status.json');
    fs.writeFileSync(status, JSON.stringify({ state: 'showing', target: 'map', hud_width_pct: 0 }));
    const settings = { v: { show: 'map', place: 'bottom', gapWidget: 'hud', gapRel: 'on', tempUnit: 'f' }, get(k) { return this.v[k]; } };
    let lead = null, parked = false;
    const lv = { power: () => null, extras: () => [], keepFast() {}, indicator: () => 'off', night: () => false, parked: () => parked, gap: () => lead };
    const ov = startOverlay({ settings, log: { info() {}, warn() {} }, theme: () => theme }, lv,
        { statusPath: status, ClusterRender: FakeCR, now: () => 1e6, setInterval: () => 0, clearInterval: () => {} });
    ov._read();
    await new Promise((r) => setTimeout(r, 30));

    ov._gapTick();
    check('nobody ahead: no widget', () => assert.deepStrictEqual(ov.gapWidget(), {}));
    lead = { gapM: 30, sec: 1.3, relKmh: -8 };
    ov._gapTick();
    const cr = FakeCR.last;
    check('a car ahead: the widget on the HUD, at its spot, shown', () => {
        const w = ov.gapWidget();
        assert(w.hud && w.hud.shown);
        const l = cr.layers.get(w.hud.ref);
        assert.deepStrictEqual([l.target, l.x, l.y, l.w, l.h, l.visible], ['hud', 455, 144, 220, 88, true]);
    });
    let n = cr.log.filter((e) => e[0] === 'pixels').length;
    ov._gapTick();
    check('the same reading: not drawn again', () => assert.strictEqual(cr.log.filter((e) => e[0] === 'pixels').length, n));
    lead = { gapM: 28, sec: 1.2, relKmh: -9 };
    ov._gapTick();
    check('a new reading: drawn again', () => assert.strictEqual(cr.log.filter((e) => e[0] === 'pixels').length, n + 1));
    lead = null;
    ov._gapTick();
    check('the car ahead gone: hidden', () => assert.strictEqual(ov.gapWidget().hud.shown, false));
    lead = { gapM: 30, sec: 1.3, relKmh: -8 };
    parked = true;
    ov._gapTick();
    check('parked: hidden', () => assert.strictEqual(ov.gapWidget().hud.shown, false));
    parked = false;
    settings.v.gapWidget = 'both';
    ov._gapTick();
    check('on the HUD and where the map is (the cluster): two widgets', () => {
        const w = ov.gapWidget();
        assert(w.hud.shown && w.map && w.map.shown);
        const l = cr.layers.get(w.map.ref);
        assert.deepStrictEqual([l.target, l.x, l.y, l.w, l.h], ['map', 748, 32, 308, 124]);
    });
    settings.v.gapWidget = 'off';
    ov._gapTick();
    check('off: none shown', () => { const w = ov.gapWidget(); assert(!w.hud.shown && !w.map.shown); });
    ov.stop();
    console.log(ok + ' checks passed');
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
