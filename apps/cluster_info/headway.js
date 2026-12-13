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
 * STALE_MS counts as nobody ahead.
 */
const STALE_MS = 2500;
const FINE_MS = 900;          // DataFrontVehicle this recent: GapVehicleDrivingAhead's whole metres are not used
const MIN_KMH = 12;

const isNum = (x) => typeof x === 'number' && isFinite(x);

function createHeadway(opts) {
    const now = (opts && opts.now) || Date.now;
    let gapM = null, gapT = 0, fineT = 0;
    const clear = () => { gapM = null; gapT = 0; fineT = 0; };
    const set = (m, fine) => {
        if (!isNum(m) || m < 0.4 || m > 260) return;
        gapM = m; gapT = now();
        if (fine) fineT = gapT;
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
            if (isNum(gx)) set(gx / 16, true);
        },
        /** { gapM, sec } with someone ahead (sec null below MIN_KMH or with no speed), else null. */
        now(speedKmh) {
            if (gapM === null || now() - gapT > STALE_MS) return null;
            const sec = isNum(speedKmh) && speedKmh >= MIN_KMH ? Math.min(9.9, Math.max(0.1, gapM / (speedKmh / 3.6))) : null;
            return { gapM, sec };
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

module.exports = { createHeadway, headwayItem, STALE_MS, MIN_KMH };
