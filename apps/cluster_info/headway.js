'use strict';
/**
 * headway.js - the following distance to the car ahead, from the car's own radar / camera messages
 * (de.bmw.dass.GapVehicleAhead), for the panel's "Following distance" item.
 *
 *   GapVehicleDrivingAhead  statusMeasurementVehicleDrivingAhead: 1-4 or a name with GEMESSEN / PRAEDIZIERT
 *                           (measured / predicted) = a car ahead; 0, 5 and up, or KEIN_ELEMENT... = none.
 *                           gapVehicleDrivingAhead: the gap in whole metres (1-249).
 *   DataFrontVehicle        frontVehicleGapX: the gap in 1/16 m (0 and 4090 up: none); frontVehicleObjectID
 *                           250 up: none; qualifierEventDataFunctionFrontVehicle 2 / 15 or NOT_AVAILABLE...:
 *                           invalid. Finer and more often, so preferred while it is fresh.
 *
 * Seconds behind the car ahead = gap / own speed, from 12 km/h (below that: the distance). A reading older than
 * STALE_MS counts as nobody ahead. The closing speed is how fast the gap changes (negative: closing in), taken over
 * at least REL_MIN_MS, smoothed, and started again when the radar follows a different car (its object id).
 */
const STALE_MS = 2500;
const FINE_MS = 900;          // DataFrontVehicle this recent: GapVehicleDrivingAhead's whole metres are not used
const MIN_KMH = 12;
const REL_MIN_MS = 240, REL_MAX_MS = 2200;   // a gap change over less is noise; over more, too old to use
const REL_KEEP = 0.6;                        // smoothing: this much of the last closing speed kept per new one

const isNum = (x) => typeof x === 'number' && isFinite(x);

function createHeadway(opts) {
    const now = (opts && opts.now) || Date.now;
    let gapM = null, gapT = 0, fineT = 0, obj = null;
    let rel = null, refM = null, refT = 0;          // closing speed (km/h) and the gap it is measured from
    const clear = () => { gapM = null; gapT = 0; fineT = 0; rel = null; refM = null; refT = 0; };
    const set = (m, fine, id) => {
        if (!isNum(m) || m < 0.4 || m > 260) return;
        const t = now();
        if (isNum(id) && obj !== null && id !== obj) { rel = null; refM = null; }   // another car: start again
        if (isNum(id)) obj = id;
        if (refM === null || t - refT > REL_MAX_MS || t < refT) { refM = m; refT = t; }
        else if (t - refT >= REL_MIN_MS) {
            const kmh = (m - refM) / ((t - refT) / 1000) * 3.6;
            if (Math.abs(kmh) <= 140) rel = rel === null ? kmh : rel * REL_KEEP + kmh * (1 - REL_KEEP);
            refM = m; refT = t;
        }
        gapM = m; gapT = t;
        if (fine) fineT = t;
    };
    return {
        /** de.bmw.dass.GapVehicleAhead GapVehicleDrivingAhead */
        coarse(v) {
            if (!v || typeof v !== 'object') return;
            const st = v.statusMeasurementVehicleDrivingAhead;
            const measured = (isNum(st) && st >= 1 && st <= 4) || (typeof st === 'string' && /GEMESSEN|PRAEDIZIERT/.test(st) && !/KEIN/.test(st));
            if (!measured) {
                // nobody ahead, unless the finer message has just seen someone
                if (now() - fineT > 600) clear();
                return;
            }
            const g = v.gapVehicleDrivingAhead;
            if (now() - fineT >= FINE_MS && isNum(g) && g > 0 && g < 250) set(g, false);
        },
        /** de.bmw.dass.GapVehicleAhead DataFrontVehicle */
        fine(v) {
            if (!v || typeof v !== 'object') return;
            const q = v.qualifierEventDataFunctionFrontVehicle, id = v.frontVehicleObjectID, gx = v.frontVehicleGapX;
            const invalid = q === 2 || q === 15 || (typeof q === 'string' && /NOT_AVAILABLE|UNBEFUELLT|INVALID/.test(q));
            if (invalid || (isNum(id) && id >= 250) || (isNum(gx) && (gx <= 0 || gx >= 4090))) { clear(); return; }
            if (isNum(gx)) set(gx / 16, true, id);
        },
        /** { gapM, sec, relKmh } with someone ahead (sec null below MIN_KMH or with no speed; relKmh null until
         *  measured, negative while closing in), else null. */
        now(speedKmh) {
            if (gapM === null || now() - gapT > STALE_MS) return null;
            const sec = isNum(speedKmh) && speedKmh >= MIN_KMH ? Math.min(9.9, Math.max(0.1, gapM / (speedKmh / 3.6))) : null;
            return { gapM, sec, relKmh: rel };
        },
    };
}

/**
 * The panel item: { text, label, level } - seconds at speed, else feet (imperial) or metres, the unit in the
 * label so the number fits its column; level 'crit' under 1.0 s, 'warn' under 1.5 s; '---' with nobody ahead.
 */
function headwayItem(h, imperial) {
    if (!h) return { text: '---', label: 'GAP' };
    if (h.sec !== null && h.sec !== undefined) {
        return { text: h.sec.toFixed(1), label: 'GAP s', level: h.sec < 1.0 ? 'crit' : h.sec < 1.5 ? 'warn' : undefined };
    }
    if (imperial) return { text: String(Math.round(h.gapM * 3.28084)), label: 'GAP ft' };
    return { text: h.gapM < 10 ? h.gapM.toFixed(1) : String(Math.round(h.gapM)), label: 'GAP m' };
}

/**
 * The widget's parts: { main, unit, level, dist, rel, relLevel } - main the seconds (unit 's') or, slow, the
 * distance (unit ft / m); dist the distance when main is seconds; rel the closing speed ('-6 mph') once it is
 * at least 2 mph / 3 km/h either way, relLevel 'crit' closing 10 mph / 16 km/h or faster, 'warn' closing,
 * 'open' pulling away. null with nobody ahead.
 */
function widgetParts(h, imperial) {
    if (!h) return null;
    const dist = imperial ? Math.round(h.gapM * 3.28084) + ' ft' : (h.gapM < 10 ? h.gapM.toFixed(1) : String(Math.round(h.gapM))) + ' m';
    const p = h.sec !== null && h.sec !== undefined
        ? { main: h.sec.toFixed(1), unit: 's', level: h.sec < 1.0 ? 'crit' : h.sec < 1.5 ? 'warn' : null, dist }
        : { main: dist.split(' ')[0], unit: dist.split(' ')[1], level: null, dist: '' };
    p.rel = ''; p.relLevel = null;
    if (isNum(h.relKmh)) {
        const v = Math.round(imperial ? h.relKmh * 0.621371 : h.relKmh);
        if (Math.abs(v) >= (imperial ? 2 : 3)) {
            p.rel = (v > 0 ? '+' : '') + v + (imperial ? ' mph' : ' km/h');
            p.relLevel = v <= (imperial ? -10 : -16) ? 'crit' : v < 0 ? 'warn' : 'open';
        }
    }
    return p;
}

module.exports = { createHeadway, headwayItem, widgetParts, STALE_MS, MIN_KMH };
