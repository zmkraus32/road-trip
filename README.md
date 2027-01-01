# Road trip planner

Plan a road trip with national park stamps, museums, landmarks, roadside oddities and scenic stops along the way. Free, with no account and nothing to install or build.

- **Website:** https://zmkraus32.github.io/road-trip/
- **Android app:** [download the latest build](https://github.com/zmkraus32/road-trip/releases/latest)

- **Route:** pick a start and destination and it adds suggested stops. Remove any you don't want, compare miles and time with and without them, then open the whole trip in Google Maps (nine stops per link).
- **Find stops:** everything within 1 to 60 miles of the route, in driving order.
- **Days:** splits the trip by how long you want to drive each day, suggests overnight towns and opens each day in Google Maps. It adds gas stops for your tank, breaks with food and playgrounds nearby, and warns when a park has a closure notice or its visitor center is listed as closed that day.
- **Journal:** notes, dates and photos for each stop.
- **Stamps:** a checklist of 462 park sites and trails by passport region, with where each stamp is kept.

## Your data

Trips, notes and stamps are saved in the browser (`road.*` in localStorage), and photos in IndexedDB, not in this repo or on a server. **My trips > Back up** saves a file with the photos in it. A shared link carries the trip inside the link, without the journal. To work out a route or look up an address, the places you enter, or your location if you choose to use it, are sent to the services below.

## How it's put together

- `index.html`, `style.css` and `app.js` are the whole app. `sw.js` lets it open with no signal, including saved routes and map tiles already viewed.
- `tools/build_data.py` rebuilds `data/` from the sources below. `tools/icons.txt` is the hand-written list of roadside, scenic and famous stops; edit it to add your own.
- `tools/fetch_live.py` gets stamp spots, visitor center hours, park notices and museums. `.github/workflows/data.yml` runs it daily (museums on the 1st) and saves to the `live` branch, which the app reads. Copies in `data/` are the starting point for a new install.
- `tests/run.py` checks the app in Chrome: `pip install playwright`, then `python3 tests/run.py`.

## Android app

`android/` wraps the site in an app that opens with no signal. GitHub Actions builds it, tests it on an emulator and posts it under Releases. Changes to `index.html`, `app.js` and `style.css` reach the app without a new install, the second time it's opened. Changes to `data/` make a new release. Releases are signed with the private key in the `SIGNING_KEY` secret. Changing that key would stop updates from installing over the current app.

## Live services

- Map: OpenStreetMap tiles. Campgrounds and viewpoints: OpenStreetMap through Overpass.
- Routes: OSRM's public server, with FOSSGIS Valhalla as the backup. Address search: Photon by Komoot.

These are free, shared services for light use. They can be slow or down, and they don't know about traffic or closures.

## Where the data comes from

- Park sites: National Park Service data, by way of [hstought/nps-map](https://github.com/hstought/nps-map) and [sriaiforge/junior-ranger-gis](https://github.com/sriaiforge/junior-ranger-gis) (fall 2026). Points for big parks and long trails were set by hand near a visitor center and are approximate. The National Capital region is approximate.
- Stamp spots, visitor center hours and closure notices: [National Park Service API](https://www.nps.gov/subjects/developer/), daily. It works with the shared `DEMO_KEY`; a free key saved as the `NPS_API_KEY` secret is more dependable. About 1 in 6 stamp spots has no position. Many heritage area and partner stamps aren't in this feed.
- Museums, zoos and botanical gardens: OpenStreetMap contributors (ODbL), monthly. "Well-known" means the place has articles in at least three Wikipedia or sister-site editions, counted by Wikidata, or is in `icons.txt`.
- Landmarks: National Historic Landmark names and locations from [Historypin/NPS-Historic-Landmarks](https://github.com/Historypin/NPS-Historic-Landmarks).
- Towns: GeoNames (CC BY 4.0), by way of the all-the-cities npm package.
- Map data © OpenStreetMap contributors (ODbL). Leaflet is BSD 2-Clause. Lettering is National Park and League Gothic (SIL Open Font License 1.1).

Check hours, closures and stamp locations before you go. Not affiliated with the National Park Service or the Passport To Your National Parks program.
