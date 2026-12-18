# Cluster Info

A small panel of live values over the Waze map in the instrument cluster or on the HUD (with
[Waze on cluster](https://github.com/eroobeeroo/idrive-apps)), and turn signal arrows on the HUD. For any car.

- **Its own values from the car:** engine oil and coolant temperature, boost (the car's sport display signal),
  engine speed and torque, the turn signals, day / night (the HUD
  panel and arrows are dimmer at night), the driver profile (each driver keeps their own settings).
- **Values from other apps:** eDrive Live provides the battery's power (the kW meter and its bar: redrawn within a
  frame of each reading, the shared folder watched) and the
  battery temperature. Any app can add values the same way.
- **Following distance** (GAP), from the car's own radar / camera (the gap to the car ahead, as the ACC uses it):
  seconds behind it from 12 km/h, else feet (°F) or metres (°C); amber under 1.5 s, red under 1 s, `---` with
  nobody ahead. Listened to only once it is chosen and the car is on.
- **Following distance widget**, in its own spot (Settings > Following distance: its own widget; on the HUD by
  default, or where the Waze map is, or both): the rear of a car, the seconds behind it (or, slow, the distance)
  large, and below the distance and the closing speed (`-6 mph` closing in: amber, red from 10 mph; `+4 mph`
  pulling away: blue; Settings > closing speed off hides it). On the HUD at the top right of the map, right of
  the turn signal arrows; on the cluster at the map's top right, 1.4 times the HUD size (bottom right with the panel at the top).
  Shown only while there is a car ahead.
- **Heated steering wheel telltale:** a small amber wheel with heat waves just left of the panel while the
  steering wheel heating is on, gone when it's off (Settings > Heated steering wheel telltale).
- **Up to four items** on the panel (Settings > Panel: first to fourth item). Optionally (Settings > Thin kW bar along the
  bottom) a slim centre-zero kW bar runs just under the panel, clear of its values, the width of all the
  slots (whether or not one of them is the kW meter): use to the right, recuperation to the left in green.
- **Where:** where the Waze map is (cluster or HUD), or always on the HUD; at the bottom or top of the map.
  It follows Robert's Waze on cluster (robertnisipeanu/idrive-apps), with the map on the cluster, the HUD or
  both (then on the cluster), and the HUD map's size and position as set there.
  Shown only while the map is (or, on the HUD, while there is something to show), so it never holds the
  cluster or HUD on its own.
- **Its page** shows the panel as it is now, larger, and whether each source works (turn signals, day / night,
  driver profile, the apps providing, the cluster renderer, the Waze map).

## Providing values from your app

Write `/dev/shm/cluster-info/<your app id>.json` a few times a second while you have fresh values, replacing
it whole (write a temporary file, then rename it over it):

```json
{ "v": 1, "t": 1793560000000, "app": "My app",
  "power": { "kw": -1.2, "outMax": 100, "inMax": 60, "old": false },
  "values": { "battery": { "c": 24.5 }, "oil": { "c": 81 } } }
```

`t` is `Date.now()` when written; a file older than 3 s counts as gone. `power` is optional (the kW meter;
`outMax` and `inMax` its ends in kW: eDrive Live sends the battery's discharge and charge limits, which Cluster
Layouts and Cluster Centre use for their power gauges too);
`values` are temperatures in °C under the names the settings offer (`battery`, `oil`, `coolant`), or
`{ "text": "...", "label": "...", "level": "warn" }` (`level`, optional: `warn` or `crit` colours the text). The car's own oil and coolant temperatures win over a provider's.

While its panel is up, Cluster Info writes `wanted.json` in the same folder: `{ "t": ..., "power": true,
"values": ["battery", "oil"] }` - only while the car is switched on (`kit/awake.js`: told it is off, the panel asks
nothing). Read it to know when to read fast and write (and let the car sleep otherwise); eDrive Live does (`apps/edrive2/provider.js`).
