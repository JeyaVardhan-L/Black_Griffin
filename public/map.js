// The Leaflet map: country outlines from our own files, one marker per visitor.

import { WORLD_URL } from './connection.js';

const PIN_MS = 6000; // how long a new visitor stays a pin before becoming a dot
const LEAVE_MS = 1200; // matches .pin.is-leaving in console.css
const FAINTEST = 0.35; // opacity of a visitor about to leave

const PIN_HTML = '<span class="pin-ring"></span><span class="pin-dot"></span>'
  + '<svg class="pin-drop" viewBox="0 0 18 24" aria-hidden="true"><path d="M9 23C4.500 16.500 1 13 1 9a8 8 0 0 1 16 0c0 4-3.500 7.500-8 14Z"/></svg>';

// The inhabited world, trimmed so the map is not mostly ice and ocean.
const BOUNDS = [[-56, -168], [76, 190]];

export function createMap(element, message) {
  const map = L.map(element, {
    zoomSnap: 0, zoomDelta: 1, maxZoom: 6, attributionControl: false,
    maxBounds: [[-75, -200], [85, 210]], maxBoundsViscosity: 1, scrollWheelZoom: false,
  });
  // Fill the frame: cover it, cropping a little ocean when shapes differ.
  let fitting = false;
  let userMoved = false;
  const fit = () => {
    fitting = true;
    map.setMinZoom(0);
    const zoom = map.getBoundsZoom(BOUNDS);
    map.setView(map.unproject(map.project(BOUNDS[0], zoom).add(map.project(BOUNDS[1], zoom)).divideBy(2), zoom), zoom, { animate: false });
    map.setMinZoom(zoom);
    fitting = false;
  };
  fit();
  map.on('zoomstart dragstart', () => { if (!fitting) userMoved = true; });
  new ResizeObserver(() => {
    map.invalidateSize({ animate: false });
    if (!userMoved) fit();
  }).observe(element);

  fetch(WORLD_URL)
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    })
    .then((world) => {
      L.geoJSON(world, { interactive: false, style: { className: 'land', fillOpacity: 1 } }).addTo(map);
      message.hidden = true;
    })
    .catch(() => { message.textContent = 'The map outlines did not load. Reload the page to try again.'; });

  const markers = new Map(); // id -> { marker, visitor }
  const pinOf = (marker) => marker.getElement()?.firstElementChild;

  function describe(visitor) {
    const box = document.createElement('div');
    const place = document.createElement('strong');
    place.textContent = `${visitor.city}, ${visitor.country}`;
    box.append(place);
    for (const line of [visitor.ip, `${visitor.path}, ${visitor.scrollDepth}% read`, `From ${visitor.referrer}`, visitor.browser]) {
      const div = document.createElement('div');
      div.textContent = line;
      box.append(div);
    }
    return box;
  }

  function add(visitor, state) {
    const marker = L.marker([visitor.lat, visitor.lng], {
      icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="pin ${state}">${PIN_HTML}</div>` }),
      keyboard: false, // the session list is the keyboard route to this data
      riseOnHover: true,
    });
    marker.bindTooltip(() => describe(visitor), { direction: 'top', opacity: 1, offset: [0, -12] });
    marker.addTo(map);
    markers.set(visitor.id, { marker, visitor });
    return marker;
  }

  return {
    /** Replace everything, after connecting or reconnecting. */
    reset(visitors, simNow) {
      for (const { marker } of markers.values()) marker.remove();
      markers.clear();
      for (const visitor of visitors) add(visitor, 'is-settled');
      this.fade(simNow);
    },

    arrive(visitor) {
      const marker = add(visitor, 'is-new');
      setTimeout(() => pinOf(marker)?.classList.replace('is-new', 'is-settled'), PIN_MS);
    },

    /** One ripple when someone opens another page. */
    ping(visitor) {
      const entry = markers.get(visitor.id);
      const pin = entry && pinOf(entry.marker);
      if (!pin || pin.classList.contains('is-new')) return;
      pin.classList.add('is-active');
      setTimeout(() => pin.classList.remove('is-active'), 1000);
    },

    leave(id) {
      const entry = markers.get(id);
      if (!entry) return;
      markers.delete(id);
      pinOf(entry.marker)?.classList.add('is-leaving');
      setTimeout(() => entry.marker.remove(), LEAVE_MS);
    },

    /** Pale each marker as its visit runs out. */
    fade(simNow) {
      for (const { marker, visitor } of markers.values()) {
        const left = Math.max(0, Math.min(1, (visitor.endSim - simNow) / (visitor.endSim - visitor.startSim)));
        pinOf(marker)?.style.setProperty('--strength', (FAINTEST + (1 - FAINTEST) * left).toFixed(2));
      }
    },
  };
}
