/* Ratspeak Network Map — 2026 Split-Workspace Explorer Engine
   Combines Giga/Atlas-style left country & node data rail with our 2026 coastal-glow
   cartography, full live /api/map-nodes reverse-geocoding, layer modes, and bottom transport dock. */

import { buildMapSnapshot } from '/assets/map-data.js';
import { isIpv6Address, isYggdrasilAddress, textMentionsYggdrasil } from '/assets/map-network.js';
import { buildPlaceIndex, locationLabelForNode } from '/assets/map-places.js';
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl
} from '/assets/vendor/maplibre/maplibre-gl.mjs';

const API_URL = '/api/map-nodes';
const SNAPSHOT_REFRESH_MS = 5 * 60_000;
const VISIBILITY_REFETCH_MIN_AGE_MS = 60_000;
const SEARCH_DEBOUNCE_MS = 90;
const NODE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const LAND_MASK_URL = '/scripts/data/ne_110m_land.geojson';
const PLACE_GAZETTEER_URL = '/scripts/data/ne_110m_populated_places_simple.geojson';
const COUNTRY_GEOJSON_URL = '/scripts/data/ne_110m_admin_0_countries.geojson';
const GRATICULE_GEOJSON_URL = '/assets/map-styles/graticule.geojson';

const STYLE_URLS = Object.freeze({
  dark: '/assets/map-styles/ratspeak-dark.json?v=2026-4',
  light: '/assets/map-styles/ratspeak-light.json?v=2026-4'
});
const PROVIDER_SOURCE_IDS = new Set(['openmaptiles', 'ne2_shaded']);
const PROVIDER_HOST = 'tiles.openfreemap.org';
const PROVIDER_ERROR_THRESHOLD = 4;
const PROVIDER_ERROR_WINDOW_MS = 8_000;
const FORCE_FALLBACK_BASEMAP = new URLSearchParams(window.location.search).get('basemap') === 'fallback';

const WORLD_CENTER = [14, 20];
const MOBILE_WORLD_CENTER = [-22, 28];
const MIN_MAP_ZOOM = 0;
const LOW_ZOOM_LABEL_CUTOFF = 2.45;
const LOW_ZOOM_LABELS = [
  { label: 'North America', lat: 47, lon: -102 },
  { label: 'South America', lat: -17, lon: -59 },
  { label: 'Europe', lat: 53, lon: 16 },
  { label: 'Africa', lat: 7, lon: 21 },
  { label: 'Asia', lat: 47, lon: 88 },
  { label: 'Oceania', lat: -24, lon: 135 }
];

const REGION_GROUPS = [
  { id: 'all', label: 'All' },
  { id: 'Americas', label: 'Americas' },
  { id: 'Europe', label: 'Europe' },
  { id: 'Asia', label: 'Asia' },
  { id: 'Oceania', label: 'Oceania' },
  { id: 'Africa', label: 'Africa' }
];

const KIND_IDS = ['server-ipv4', 'server-ipv6', 'client-auto', 'i2p', 'yggdrasil', 'client-manual'];
const KIND_META = Object.freeze({
  'server-ipv4': { label: 'IPv4', cssVar: '--map-blue' },
  'server-ipv6': { label: 'IPv6', cssVar: '--map-blue-dark' },
  'client-auto': { label: 'Radio', cssVar: '--map-green' },
  i2p: { label: 'I2P', cssVar: '--map-i2p' },
  yggdrasil: { label: 'Yggdrasil', cssVar: '--map-yggdrasil' },
  'client-manual': { label: 'Manual', cssVar: '--map-yellow' }
});

const FRESHNESS_LABEL = { available: 'Seen', unknown: 'Unknown', stale: 'Stale' };
const COORDINATE_ACCURACY_NOTE = 'Coordinates are self-reported and may be rounded or approximate.';
const EARTH_RADIUS_KM = 6371.0088;
const KM_PER_DEG_LAT = (Math.PI * EARTH_RADIUS_KM) / 180;

const COUNTRY_BOUNDS_OVERRIDE = {
  US: [[-125.5, 24.4], [-66.5, 49.5]],
  FR: [[-5.2, 41.3], [9.6, 51.2]],
  ES: [[-9.6, 35.8], [4.4, 43.9]],
  PT: [[-9.7, 36.8], [-6.1, 42.2]],
  NL: [[3.2, 50.7], [7.3, 53.6]],
  NO: [[4.4, 57.9], [31.2, 71.2]],
  GB: [[-8.6, 49.8], [1.9, 59.0]],
  NZ: [[166.2, -47.4], [178.7, -34.3]],
  AU: [[112.8, -43.8], [154.0, -10.5]],
  CA: [[-139.0, 41.8], [-52.6, 62.5]],
  RU: [[27.0, 41.5], [169.0, 72.0]],
  JP: [[129.0, 30.8], [146.0, 45.6]],
  BR: [[-74.0, -33.8], [-34.7, 5.3]],
  FI: [[20.5, 59.8], [31.6, 70.1]],
  DE: [[5.8, 47.2], [15.1, 55.1]],
  CH: [[5.9, 45.8], [10.5, 47.9]]
};

const COUNTRY_NAME_ALIASES = new Map([
  ['United States of America', 'United States'],
  ['Czech Republic', 'Czechia'],
  ['Republic of Korea', 'South Korea'],
  ['Russian Federation', 'Russia'],
  ['Viet Nam', 'Vietnam']
]);

const COPY_ICON_SVG = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="9" height="9" rx="2"/><path d="M4 13V5a1 1 0 0 1 1-1h8"/></svg>';
const CHECK_ICON_SVG = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8"/></svg>';

const state = {
  snapshot: null,
  snapshotUnavailable: false,
  nodes: [],
  nodeById: new Map(),
  countriesGeoJson: null,
  countriesByIso: new Map(),
  countryPolygons: [],
  countrySummaries: new Map(),
  placeIndex: [],
  map: null,
  styleReady: false,
  styleTheme: '',
  usingFallbackBasemap: false,
  providerErrorTimes: [],
  lowZoomLabelMarkers: [],

  // Navigation & filter state
  selectedIso: null,
  selectedNodeId: null,
  hoveredIso: null,
  hoveredNodeId: null,
  kindFilter: 'all',
  statusFilter: 'all',
  regionFilter: 'all',
  query: '',
  sortBy: 'recent',
  mapMode: 'pins', // pins | choropleth | bands
  showCoordInfo: false,
  compareFromId: null,
  compareToId: null,

  // Runtime caches & throttles
  lastSnapshotFetchAt: 0,
  lastCountryStates: new Map(),
  lastChoroMaxCount: 0,
  compareLineActive: false,
  tooltipKey: '',
  hoveredRailEl: null,
  mapRect: null,
  mouseMoveRaf: 0,
  pendingMousePoint: null,
  resizeRaf: 0,
  searchTimer: null,
  isComposingSearch: false,

  refreshTimer: null,
  refreshInFlight: false,
  toastTimer: null
};

const els = {
  app: document.getElementById('mapApp'),
  rail: document.getElementById('mapRail'),
  railBody: document.getElementById('railBody'),
  map: document.getElementById('map'),
  tooltip: document.getElementById('mapTooltip'),
  modeBtns: [...document.querySelectorAll('.mode-btn')],
  modeKey: document.getElementById('modeKey'),
  resetWorldBtn: document.getElementById('resetWorldBtn'),
  pickBanner: document.getElementById('pickBanner'),
  pickBannerText: document.getElementById('pickBannerText'),
  pickCancel: document.getElementById('pickCancel'),
  compareCard: document.getElementById('compareCard'),
  fallback: document.getElementById('mapFallback'),
  kindPills: [...document.querySelectorAll('[data-kind-pill]')],
  toast: document.getElementById('mapToast'),
  themeMeta: document.querySelector('meta[name="theme-color"]')
};

init();

async function init() {
  bindChrome();
  initMap();
  document.addEventListener('visibilitychange', handleVisibilityChange);

  try {
    const [snapshot, countries, places] = await Promise.all([
      loadSnapshot(),
      loadCountriesGeoJson(),
      loadPlacesIndex()
    ]);
    state.snapshot = snapshot;
    state.countriesGeoJson = countries.geojson;
    state.countriesByIso = countries.byIso;
    state.countryPolygons = countries.polygons;
    state.placeIndex = places;
    ingestSnapshot(snapshot);
    applyUrlParams();
    renderAll();
    scheduleSnapshotRefresh();
  } catch (err) {
    els.railBody.innerHTML = `<div class="rail-empty"><p><strong>Could not load network data.</strong> ${escapeHtml(err.message)}</p></div>`;
  }
}

function isMobileLayout() {
  return window.matchMedia('(max-width: 960px)').matches;
}

function initialWorldCenter() {
  const w = els.map?.clientWidth || window.innerWidth;
  return w < 640 ? MOBILE_WORLD_CENTER : WORLD_CENTER;
}

function initialWorldZoom() {
  const w = els.map?.clientWidth || window.innerWidth;
  if (w < 640) return 0.15;
  // Fit all populated continents cleanly from Pacific Americas through Tokyo & Sydney
  const z = Math.log2(Math.max(220, w) / 485);
  return Math.max(0.45, Math.min(1.9, Number(z.toFixed(2))));
}

/* ── Chrome & Keyboard Binding ──────────────────────────── */
function syncThemeColor() {
  if (!els.themeMeta) return;
  els.themeMeta.setAttribute('content', currentTheme() === 'dark' ? '#111b2e' : '#fbfcff');
}

function bindChrome() {
  syncThemeColor();
  window.setTimeout(syncThemeColor, 0);
  document.addEventListener('DOMContentLoaded', () => {
    syncThemeColor();
    window.setTimeout(syncThemeColor, 0);
  }, { once: true });

  new MutationObserver(() => {
    syncThemeColor();
    syncMapTheme();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  els.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapMode = btn.dataset.mode || 'pins';
      els.modeBtns.forEach((b) => {
        const active = b.dataset.mode === state.mapMode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      syncMapPaint();
      renderModeKey();
    });
  });

  els.kindPills.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.kindPill || 'all';
      state.kindFilter = state.kindFilter === next && next !== 'all' ? 'all' : next;
      renderAll();
    });
  });

  els.resetWorldBtn?.addEventListener('click', () => resetWorld());

  els.pickCancel?.addEventListener('click', () => {
    state.compareFromId = null;
    state.compareToId = null;
    updatePickBanner();
    syncCompareLine();
    syncMapData();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const tag = document.activeElement?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        event.preventDefault();
        if (state.selectedIso || state.selectedNodeId) {
          state.selectedIso = null;
          state.selectedNodeId = null;
          renderAll();
        }
        document.getElementById('railSearch')?.focus();
      }
    } else if (event.key === 'Escape') {
      if (state.compareFromId && !state.compareToId) {
        state.compareFromId = null;
        updatePickBanner();
        syncMapData();
      } else if (state.selectedNodeId) {
        state.selectedNodeId = null;
        syncUrl();
        renderAll();
      }
    }
  });
}

/* ── 2026 Cartography & MapLibre Setup ──────────────────── */
function create2026FallbackStyle(theme) {
  const light = theme === 'light';
  return {
    version: 8,
    name: `Ratspeak 2026 ${light ? 'Light' : 'Dark'}`,
    sources: {
      graticule: { type: 'geojson', data: GRATICULE_GEOJSON_URL },
      land: { type: 'geojson', data: LAND_MASK_URL },
      countries: {
        type: 'geojson',
        data: COUNTRY_GEOJSON_URL,
        attribution: '<a href="https://www.naturalearthdata.com/">Natural Earth</a>'
      }
    },
    layers: [
      { id: 'fallback-ocean', type: 'background', paint: { 'background-color': light ? '#dbe4fc' : '#0f1829' } },
      {
        id: 'fallback-graticule',
        type: 'line',
        source: 'graticule',
        paint: {
          'line-color': light ? '#7087d6' : '#5377b8',
          'line-width': ['case', ['boolean', ['get', 'equator'], false], 0.9, 0.55],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 1.5, ['case', ['boolean', ['get', 'equator'], false], light ? 0.17 : 0.14, light ? 0.1 : 0.08], 5, 0]
        }
      },
      {
        id: 'fallback-coast-halo',
        type: 'line',
        source: 'land',
        paint: { 'line-color': light ? '#8da4e6' : '#3b74e8', 'line-width': 7, 'line-blur': 5.5, 'line-opacity': light ? 0.32 : 0.24 }
      },
      { id: 'fallback-land', type: 'fill', source: 'countries', paint: { 'fill-color': light ? '#ffffff' : '#1d2c48', 'fill-opacity': 1 } },
      {
        id: 'fallback-borders',
        type: 'line',
        source: 'countries',
        paint: {
          'line-color': light ? '#d5dff8' : '#344b75',
          'line-opacity': light ? 0.78 : 0.54,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1.5, 0.5, 7, 1.0]
        }
      },
      {
        id: 'fallback-coastline',
        type: 'line',
        source: 'land',
        paint: {
          'line-color': light ? '#a8bae8' : '#3a52c2',
          'line-opacity': light ? 0.9 : 0.84,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1.5, 0.85, 7, 1.35]
        }
      }
    ]
  };
}

function initMap() {
  if (!mapLibreSupported()) {
    showMapFallback('WebGL is unavailable in this browser.', { fatal: true });
    return;
  }

  state.styleTheme = currentTheme();
  state.usingFallbackBasemap = FORCE_FALLBACK_BASEMAP;

  try {
    state.map = new MapLibreMap({
      container: els.map,
      style: FORCE_FALLBACK_BASEMAP
        ? create2026FallbackStyle(state.styleTheme)
        : (STYLE_URLS[state.styleTheme] || STYLE_URLS.dark),
      center: initialWorldCenter(),
      zoom: initialWorldZoom(),
      minZoom: MIN_MAP_ZOOM,
      maxZoom: 19,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: true,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      attributionControl: false,
      fadeDuration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180
    });
  } catch (err) {
    showMapFallback('The interactive map could not start in this browser.', { fatal: true });
    return;
  }

  const navCtrl = new NavigationControl({ showCompass: false, showZoom: true, visualizePitch: false });
  state.map.addControl(navCtrl, 'bottom-right');
  enhanceNavigationControl(navCtrl);
  const attribCtrl = new AttributionControl({ compact: true });
  state.map.addControl(attribCtrl, 'bottom-right');
  // Keep attribution cleanly collapsed to its (i) pill until explicitly toggled,
  // unbinding sourcedata as soon as sources populate attribution.
  let attribUserToggled = false;
  const collapseAttrib = () => {
    if (attribUserToggled) return;
    const c = attribCtrl._container;
    if (!c) return;
    c.classList.add('maplibregl-compact');
    c.classList.remove('maplibregl-compact-show');
    c.removeAttribute('open');
  };
  const onAttribSourceData = () => {
    if (attribUserToggled) {
      state.map?.off('sourcedata', onAttribSourceData);
      return;
    }
    const c = attribCtrl._container;
    if (!c) return;
    collapseAttrib();
    if (!c.classList.contains('maplibregl-attrib-empty')) {
      state.map?.off('sourcedata', onAttribSourceData);
    }
  };
  attribCtrl._container?.addEventListener('click', (e) => {
    if (e.target?.closest('.maplibregl-ctrl-attrib-button')) {
      attribUserToggled = true;
      state.map?.off('sourcedata', onAttribSourceData);
    }
  }, true);
  window.requestAnimationFrame(collapseAttrib);
  state.map.on('style.load', collapseAttrib);
  state.map.on('sourcedata', onAttribSourceData);

  initLowZoomLabels();

  state.map.on('style.load', () => {
    state.styleReady = true;
    setupMapLayers({ forcePaint: true });
    syncMapData();
    syncLowZoomLabels();
    if (!state.usingFallbackBasemap) hideMapFallback();
  });
  state.map.on('error', handleMapError);
  state.map.on('zoomend', syncLowZoomLabels);
  state.map.on('mousemove', handleMapMouseMove);
  state.map.on('mouseout', clearMapHover);
  state.map.on('click', handleMapClick);
  state.map.on('resize', refreshMapRect);
  window.addEventListener('resize', () => {
    if (state.resizeRaf) return;
    state.resizeRaf = window.requestAnimationFrame(() => {
      state.resizeRaf = 0;
      state.map?.resize();
      refreshMapRect();
      syncAllScrollHints();
    });
  }, { passive: true });
  window.addEventListener('scroll', invalidateMapRect, { passive: true });
}

function refreshMapRect() {
  state.mapRect = els.map ? els.map.getBoundingClientRect() : null;
}

function invalidateMapRect() {
  state.mapRect = null;
}

function getMapRect() {
  if (!state.mapRect || !state.mapRect.width) refreshMapRect();
  return state.mapRect || { width: 0, height: 0, left: 0, top: 0 };
}

function enhanceNavigationControl(navCtrl) {
  const container = navCtrl._container;
  if (!container) return;
  const zi = container.querySelector('.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon');
  const zo = container.querySelector('.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon');
  if (zi) zi.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 4.5v11M4.5 10h11"/></svg>';
  if (zo) zo.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4.5 10h11"/></svg>';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'maplibregl-ctrl-reset';
  resetBtn.setAttribute('aria-label', 'Reset map view');
  resetBtn.title = 'Reset';
  resetBtn.innerHTML = '<span class="maplibregl-ctrl-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10a5.5 5.5 0 1 0 1.45-3.72L4.5 7.75"/><path d="M4.5 4.25v3.5H8"/></svg></span>';
  resetBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    resetWorld();
  });
  container.appendChild(resetBtn);
}

function handleMapError(event) {
  const sourceId = event?.sourceId || event?.source?.id || '';
  const msg = String(event?.error?.message || event?.message || '');
  if (state.usingFallbackBasemap || (!PROVIDER_SOURCE_IDS.has(sourceId) && !msg.includes(PROVIDER_HOST))) return;
  const now = Date.now();
  state.providerErrorTimes = state.providerErrorTimes.filter((t) => now - t <= PROVIDER_ERROR_WINDOW_MS);
  state.providerErrorTimes.push(now);
  if (state.providerErrorTimes.length >= PROVIDER_ERROR_THRESHOLD) {
    state.usingFallbackBasemap = true;
    state.styleReady = false;
    state.map.setStyle(create2026FallbackStyle(currentTheme()), { diff: false });
  }
}

function syncMapTheme() {
  if (!state.map) return;
  const next = currentTheme();
  if (FORCE_FALLBACK_BASEMAP) {
    state.styleTheme = next;
    state.styleReady = false;
    state.map.setStyle(create2026FallbackStyle(next), { diff: false });
    return;
  }
  if (state.styleTheme === next && !state.usingFallbackBasemap) {
    syncMapPaint();
    renderModeKey();
    return;
  }
  state.styleTheme = next;
  state.styleReady = false;
  state.usingFallbackBasemap = false;
  state.providerErrorTimes = [];
  state.map.setStyle(STYLE_URLS[next] || STYLE_URLS.dark, { diff: false });
}

function showMapFallback(msg, { fatal = false } = {}) {
  els.fallback.querySelector('.map-fallback-text').textContent = msg;
  els.fallback.classList.toggle('is-fatal', fatal);
  els.fallback.hidden = false;
}
function hideMapFallback() { els.fallback.hidden = true; }

function initLowZoomLabels() {
  if (!state.map || state.lowZoomLabelMarkers.length) return;
  state.lowZoomLabelMarkers = LOW_ZOOM_LABELS.map((item) => {
    const el = document.createElement('div');
    el.className = 'continent-label-marker';
    el.innerHTML = `<span class="continent-label">${escapeHtml(item.label)}</span>`;
    const marker = new Marker({ element: el, anchor: 'center' }).setLngLat([item.lon, item.lat]).addTo(state.map);
    return { element: el, marker };
  });
  syncLowZoomLabels();
}

function syncLowZoomLabels() {
  const show = state.map ? state.map.getZoom() <= LOW_ZOOM_LABEL_CUTOFF : true;
  state.lowZoomLabelMarkers.forEach(({ element }) => element.classList.toggle('is-visible', show));
}

function firstSymbolLayerId(map) {
  for (const l of map.getStyle()?.layers || []) {
    if (l.type === 'symbol') return l.id;
  }
  return undefined;
}

function countryFillBeforeId(map) {
  const layers = map.getStyle()?.layers || [];
  for (const id of ['boundary_state', 'boundary_country_z0-4', 'boundary_2', 'fallback-borders']) {
    if (layers.some((l) => l.id === id)) return id;
  }
  return firstSymbolLayerId(map);
}

function countryOutlineBeforeId(map) {
  const layers = map.getStyle()?.layers || [];
  const placeSymbol = layers.find((l) => l.type === 'symbol' && l['source-layer'] === 'place');
  return placeSymbol ? placeSymbol.id : firstSymbolLayerId(map);
}

function setupMapLayers({ forcePaint = false } = {}) {
  if (!state.map || !state.styleReady) return;
  const fillBeforeId = countryFillBeforeId(state.map);
  const outlineBeforeId = countryOutlineBeforeId(state.map);
  let addedAny = false;

  if (state.countriesGeoJson && !state.map.getSource('rs-countries')) {
    state.map.addSource('rs-countries', {
      type: 'geojson',
      data: state.countriesGeoJson,
      promoteId: 'iso'
    });
    state.map.addLayer({ id: 'rs-country-fill', type: 'fill', source: 'rs-countries', paint: { 'fill-opacity': 0 } }, fillBeforeId);
    state.map.addLayer({ id: 'rs-country-outline', type: 'line', source: 'rs-countries', paint: { 'line-opacity': 0 } }, outlineBeforeId);
    state.lastCountryStates.clear();
    state.lastChoroMaxCount = 0;
    addedAny = true;
  }

  if (!state.map.getSource('rs-compare')) {
    state.map.addSource('rs-compare', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    state.map.addLayer({
      id: 'rs-compare-line',
      type: 'line',
      source: 'rs-compare',
      paint: { 'line-width': 2.2, 'line-dasharray': [4, 3], 'line-color': '#edff9c' }
    });
    state.compareLineActive = false;
    addedAny = true;
  }

  if (!state.map.getSource('rs-nodes')) {
    state.map.addSource('rs-nodes', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      promoteId: 'id'
    });
    state.map.addLayer({ id: 'rs-node-glow', type: 'circle', source: 'rs-nodes', paint: {} });
    state.map.addLayer({ id: 'rs-node-hover', type: 'circle', source: 'rs-nodes', paint: {} });
    state.map.addLayer({
      id: 'rs-node-select',
      type: 'circle',
      source: 'rs-nodes',
      filter: ['==', ['get', 'selected'], true],
      paint: {}
    });
    state.map.addLayer({ id: 'rs-node-core', type: 'circle', source: 'rs-nodes', paint: {} });
    addedAny = true;
  }

  if (addedAny || forcePaint) syncMapPaint();
}

function choroMaxCount() {
  let max = 3;
  for (const c of state.countrySummaries.values()) {
    if (c.total > max) max = c.total;
  }
  return max;
}

function syncChoroFillOpacity() {
  if (!state.styleReady || !state.map || state.mapMode !== 'choropleth' || !state.map.getLayer('rs-country-fill')) return;
  const maxCount = choroMaxCount();
  if (maxCount === state.lastChoroMaxCount) return;
  state.lastChoroMaxCount = maxCount;
  const dark = currentTheme() === 'dark';
  state.map.setPaintProperty('rs-country-fill', 'fill-opacity', [
    'case',
    ['boolean', ['feature-state', 'selected'], false], dark ? 0.24 : 0.13,
    ['boolean', ['feature-state', 'hover'], false], dark ? 0.15 : 0.08,
    ['interpolate', ['linear'], ['coalesce', ['feature-state', 'count'], 0], 0, 0, 1, dark ? 0.18 : 0.12, maxCount, dark ? 0.54 : 0.40]
  ]);
}

function syncMapPaint() {
  if (!state.styleReady || !state.map) return;
  const dark = currentTheme() === 'dark';
  const palette = nodePalette();
  const isChoro = state.mapMode === 'choropleth';
  const isBands = state.mapMode === 'bands';

  if (state.map.getLayer('rs-country-fill')) {
    const maxCount = choroMaxCount();
    state.lastChoroMaxCount = maxCount;
    state.map.setPaintProperty('rs-country-fill', 'fill-color', [
      'case',
      ['boolean', ['feature-state', 'selected'], false], dark ? '#3668d4' : '#1838ed',
      ['boolean', ['feature-state', 'hover'], false], dark ? '#2a55b5' : '#4a66f0',
      dark ? '#386ce0' : '#1838ed'
    ]);
    state.map.setPaintProperty('rs-country-fill', 'fill-opacity', [
      'case',
      ['boolean', ['feature-state', 'selected'], false], dark ? 0.24 : 0.13,
      ['boolean', ['feature-state', 'hover'], false], dark ? 0.15 : 0.08,
      isChoro
        ? ['interpolate', ['linear'], ['coalesce', ['feature-state', 'count'], 0], 0, 0, 1, dark ? 0.18 : 0.12, maxCount, dark ? 0.54 : 0.40]
        : 0
    ]);
    state.map.setPaintProperty('rs-country-outline', 'line-color', [
      'case',
      ['boolean', ['feature-state', 'selected'], false], dark ? '#edff9c' : '#1838ed',
      dark ? '#8fa2ff' : '#3a57e8'
    ]);
    state.map.setPaintProperty('rs-country-outline', 'line-width', [
      'case',
      ['boolean', ['feature-state', 'selected'], false], 1.8,
      ['boolean', ['feature-state', 'hover'], false], 1.1,
      0
    ]);
    state.map.setPaintProperty('rs-country-outline', 'line-opacity', [
      'case',
      ['boolean', ['feature-state', 'selected'], false], 0.92,
      ['boolean', ['feature-state', 'hover'], false], 0.55,
      0
    ]);
  }

  if (state.map.getLayer('rs-compare-line')) {
    state.map.setPaintProperty('rs-compare-line', 'line-color', dark ? '#edff9c' : '#1838ed');
  }
  if (!state.map.getLayer('rs-node-core')) return;

  const colorExpr = isBands ? bandColorExpression(dark) : nodeColorExpression(palette);
  const hoverState = ['boolean', ['feature-state', 'hover'], false];

  state.map.setPaintProperty('rs-node-glow', 'circle-radius', [
    'interpolate', ['linear'], ['zoom'],
    1.5, ['case', ['get', 'selected'], 17, hoverState, 13, 9.5],
    6, ['case', ['get', 'selected'], 21, hoverState, 16, 12]
  ]);
  state.map.setPaintProperty('rs-node-glow', 'circle-color', colorExpr);
  state.map.setPaintProperty('rs-node-glow', 'circle-opacity', [
    'case',
    ['get', 'dimmed'], 0.06,
    ['get', 'selected'], dark ? 0.36 : 0.24,
    hoverState, dark ? 0.36 : 0.26,
    isChoro ? 0.14 : (dark ? 0.25 : 0.18)
  ]);
  state.map.setPaintProperty('rs-node-glow', 'circle-blur', 0.78);

  state.map.setPaintProperty('rs-node-hover', 'circle-radius', [
    'interpolate', ['linear'], ['zoom'],
    1.5, ['case', hoverState, 8.5, 0],
    6, ['case', hoverState, 11, 0]
  ]);
  state.map.setPaintProperty('rs-node-hover', 'circle-color', colorExpr);
  state.map.setPaintProperty('rs-node-hover', 'circle-opacity', [
    'case', hoverState, dark ? 0.34 : 0.22, 0
  ]);

  state.map.setPaintProperty('rs-node-select', 'circle-radius', [
    'interpolate', ['linear'], ['zoom'], 1.5, 8.5, 6, 10.5
  ]);
  state.map.setPaintProperty('rs-node-select', 'circle-color', palette.accent);
  state.map.setPaintProperty('rs-node-select', 'circle-opacity', dark ? 0.92 : 0.86);
  state.map.setPaintProperty('rs-node-select', 'circle-blur', 0.1);

  state.map.setPaintProperty('rs-node-core', 'circle-radius', [
    'interpolate', ['linear'], ['zoom'],
    1.5, ['case', ['get', 'selected'], 5.2, hoverState, 4.8, isChoro ? 3.2 : 4.0],
    5, ['case', ['get', 'selected'], 6.2, hoverState, 5.6, isChoro ? 4.2 : 5.0],
    10, ['case', ['get', 'selected'], 7.2, hoverState, 6.4, 5.8]
  ]);
  state.map.setPaintProperty('rs-node-core', 'circle-color', colorExpr);
  state.map.setPaintProperty('rs-node-core', 'circle-opacity', [
    'case',
    ['get', 'selected'], 1,
    hoverState, 1,
    ['get', 'dimmed'], 0.22,
    isBands ? ['case', ['!=', ['get', 'band'], ''], 0.98, 0.16] : (isChoro ? 0.78 : 0.98)
  ]);
  state.map.setPaintProperty('rs-node-core', 'circle-stroke-color', palette.edge);
  state.map.setPaintProperty('rs-node-core', 'circle-stroke-opacity', dark ? 0.88 : 0.96);
  state.map.setPaintProperty('rs-node-core', 'circle-stroke-width', 1.4);
}

/* ── Data Loading & Real-API Country Reverse-Geocoding ──── */
async function loadSnapshot() {
  try {
    const res = await fetch(API_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (!Array.isArray(payload.nodes)) throw new Error('Missing nodes');
    state.snapshotUnavailable = false;
    state.lastSnapshotFetchAt = Date.now();
    return payload;
  } catch (err) {
    state.snapshotUnavailable = true;
    return buildMapSnapshot(new Date());
  }
}

async function loadCountriesGeoJson() {
  const res = await fetch(COUNTRY_GEOJSON_URL, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const raw = await res.json();
  const byIso = new Map();
  const polygons = [];
  const features = [];

  for (const feature of raw.features || []) {
    const props = feature.properties || {};
    const name = normalizeCountryName(props.NAME_EN || props.ADMIN || props.NAME);
    const iso = isoForFeature(props);
    if (!name || !iso || iso === 'AQ' || !feature.geometry) continue;
    const continent = props.CONTINENT || 'Other';
    const bounds = COUNTRY_BOUNDS_OVERRIDE[iso] || computeFeatureBounds(feature.geometry);
    if (!bounds) continue;

    features.push({
      type: 'Feature',
      id: iso,
      properties: { iso, name, continent },
      geometry: feature.geometry
    });

    if (!byIso.has(iso)) {
      byIso.set(iso, {
        iso,
        name,
        continent,
        bounds,
        center: [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2]
      });
    }

    const groups = feature.geometry.type === 'Polygon'
      ? [feature.geometry.coordinates]
      : feature.geometry.type === 'MultiPolygon'
        ? feature.geometry.coordinates
        : [];
    for (const rings of groups) {
      if (Array.isArray(rings) && rings.length) {
        polygons.push({ iso, name, continent, rings, bbox: bboxForRing(rings[0]) });
      }
    }
  }

  return { geojson: { type: 'FeatureCollection', features }, byIso, polygons };
}

async function loadPlacesIndex() {
  try {
    const res = await fetch(PLACE_GAZETTEER_URL, { cache: 'force-cache' });
    if (!res.ok) return [];
    return buildPlaceIndex(await res.json());
  } catch {
    return [];
  }
}

function ingestSnapshot(snapshot) {
  const cutoff = Date.now() - NODE_MAX_AGE_MS;
  const rawNodes = (snapshot?.nodes || []).filter((n) => !nodeIsExpired(n, cutoff));
  const byName = new Map();
  for (const c of state.countriesByIso.values()) byName.set(c.name.toLowerCase(), c);

  const nodeById = new Map();
  state.nodes = rawNodes.map((node) => {
    const lat = Number(node.location?.lat);
    const lon = normalizeLongitude(node.location?.lon);
    let country = null;

    const givenName = normalizeCountryName(node.location?.country || '');
    if (givenName) country = byName.get(givenName.toLowerCase()) || null;

    if (!country && Number.isFinite(lat) && Number.isFinite(lon)) {
      country = findCountryForPoint(lat, lon);
    }

    const placeLabel = locationLabelForNode(node, state.placeIndex, []);
    const city = node.location?.city || (placeLabel && placeLabel !== country?.name ? placeLabel.split(',')[0].trim() : '');

    const normalized = {
      ...node,
      _kind: nodeKind(node),
      _status: nodeStatusGroup(node),
      _band: radioBand(node),
      _countryIso: country?.iso || '',
      _countryName: country?.name || givenName || 'Unassigned',
      _continent: country?.continent || 'Other',
      _city: city,
      _lastSeenMs: Date.parse(node.lastSeen || 0) || 0
    };
    normalized._searchBlob = nodeSearchBlob(normalized);
    nodeById.set(normalized.id, normalized);
    return normalized;
  });
  state.nodeById = nodeById;
  state.tooltipKey = '';
}

function findCountryForPoint(lat, lon) {
  for (const poly of state.countryPolygons) {
    if (lat < poly.bbox.minLat || lat > poly.bbox.maxLat || lon < poly.bbox.minLon || lon > poly.bbox.maxLon) continue;
    if (pointInRing(lon, lat, poly.rings[0])) {
      let inHole = false;
      for (let i = 1; i < poly.rings.length; i += 1) {
        if (pointInRing(lon, lat, poly.rings[i])) { inHole = true; break; }
      }
      if (!inHole) return state.countriesByIso.get(poly.iso) || null;
    }
  }
  return null;
}

function scheduleSnapshotRefresh(delayMs = SNAPSHOT_REFRESH_MS) {
  if (state.refreshTimer) window.clearTimeout(state.refreshTimer);
  state.refreshTimer = null;
  if (document.hidden) return;
  state.refreshTimer = window.setTimeout(refreshSnapshot, delayMs);
}

function handleVisibilityChange() {
  if (document.hidden) {
    scheduleSnapshotRefresh();
    return;
  }
  if (!state.snapshot || state.refreshInFlight) return;
  const elapsed = Date.now() - state.lastSnapshotFetchAt;
  if (elapsed >= VISIBILITY_REFETCH_MIN_AGE_MS) {
    void refreshSnapshot();
  } else if (!state.refreshTimer) {
    scheduleSnapshotRefresh(Math.max(1000, SNAPSHOT_REFRESH_MS - elapsed));
  }
}

async function refreshSnapshot() {
  if (state.refreshInFlight) return;
  state.refreshInFlight = true;
  try {
    state.snapshot = await loadSnapshot();
    ingestSnapshot(state.snapshot);
    if (state.selectedNodeId && !state.nodeById.has(state.selectedNodeId)) {
      state.selectedNodeId = null;
    }
    renderAll();
  } finally {
    state.refreshInFlight = false;
    scheduleSnapshotRefresh();
  }
}

/* ── Filtering & Summaries ──────────────────────────────── */
function matchesSearchAndStatus(node, q = state.query.trim().toLowerCase()) {
  if (state.statusFilter !== 'all' && node._status !== state.statusFilter) return false;
  if (!q) return true;
  return (node._searchBlob || '').includes(q);
}

function filteredNodes({ ignoreCountry = false, ignoreKind = false } = {}) {
  const q = state.query.trim().toLowerCase();
  return state.nodes.filter((n) => {
    if (!ignoreCountry && state.selectedIso && n._countryIso !== state.selectedIso) return false;
    if (!ignoreKind && state.kindFilter !== 'all' && n._kind !== state.kindFilter) return false;
    return matchesSearchAndStatus(n, q);
  });
}

function summarizeCountries(nodes) {
  const map = new Map();
  for (const n of nodes) {
    if (!n._countryIso) continue;
    let bucket = map.get(n._countryIso);
    if (!bucket) {
      const meta = state.countriesByIso.get(n._countryIso);
      bucket = {
        iso: n._countryIso,
        name: meta?.name || n._countryName,
        continent: meta?.continent || n._continent,
        bounds: meta?.bounds,
        total: 0,
        seen: 0,
        counts: Object.fromEntries(KIND_IDS.map((k) => [k, 0])),
        nodes: []
      };
      map.set(n._countryIso, bucket);
    }
    bucket.total += 1;
    if (n._status === 'available') bucket.seen += 1;
    bucket.counts[n._kind] = (bucket.counts[n._kind] || 0) + 1;
    bucket.nodes.push(n);
  }
  return map;
}

/* ── Unified Sync & Rendering ───────────────────────────── */
function renderAll() {
  const baseMatching = filteredNodes({ ignoreCountry: true, ignoreKind: true });
  const visibleGlobal = state.kindFilter === 'all'
    ? baseMatching
    : baseMatching.filter((n) => n._kind === state.kindFilter);
  state.countrySummaries = summarizeCountries(visibleGlobal);
  state.tooltipKey = '';

  els.app.dataset.visibleNodeCount = String(visibleGlobal.length);
  els.app.dataset.totalNodeCount = String(state.nodes.length);

  syncTransportDock(baseMatching);
  renderRail({ baseMatching, visibleGlobal });
  renderModeKey();
  if (state.styleReady) {
    setupMapLayers();
    syncMapData(visibleGlobal);
  }
}

function syncTransportDock(baseMatching) {
  const counts = Object.fromEntries(KIND_IDS.map((k) => [k, 0]));
  for (const n of baseMatching) counts[n._kind] = (counts[n._kind] || 0) + 1;

  const allEl = document.querySelector('[data-kind-count="all"]');
  if (allEl) allEl.textContent = String(baseMatching.length);

  els.kindPills.forEach((btn) => {
    const id = btn.dataset.kindPill;
    const active = id === state.kindFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    if (id !== 'all') {
      const c = counts[id] || 0;
      const cntEl = btn.querySelector('[data-kind-count]');
      if (cntEl) cntEl.textContent = String(c);
      btn.classList.toggle('is-empty', c === 0 && !active);
    }
  });
}

function syncMapData(visibleGlobal = filteredNodes({ ignoreCountry: true })) {
  if (!state.styleReady || !state.map || !state.map.getSource('rs-nodes')) return;

  if (state.map.getSource('rs-countries')) {
    for (const iso of state.countriesByIso.keys()) {
      const sum = state.countrySummaries.get(iso);
      const count = sum ? sum.total : 0;
      const selected = iso === state.selectedIso;
      const hover = iso === state.hoveredIso;
      const prev = state.lastCountryStates.get(iso);
      if (!prev && count === 0 && !selected && !hover) continue;
      if (!prev || prev.count !== count || prev.selected !== selected) {
        state.map.setFeatureState({ source: 'rs-countries', id: iso }, {
          count,
          selected,
          hover
        });
        state.lastCountryStates.set(iso, { count, selected });
      }
    }
  }

  const features = visibleGlobal.map((n) => ({
    type: 'Feature',
    id: n.id,
    geometry: { type: 'Point', coordinates: [n.location.lon, n.location.lat] },
    properties: {
      id: n.id,
      kind: n._kind,
      band: n._band || '',
      status: n._status,
      selected: n.id === state.selectedNodeId || n.id === state.compareFromId || n.id === state.compareToId,
      dimmed: Boolean(state.selectedIso && n._countryIso !== state.selectedIso)
    }
  }));

  state.map.getSource('rs-nodes').setData({ type: 'FeatureCollection', features });
  if (state.hoveredNodeId) {
    state.map.setFeatureState({ source: 'rs-nodes', id: state.hoveredNodeId }, { hover: true });
  }
  syncChoroFillOpacity();
  syncCompareLine();
  if (els.resetWorldBtn) {
    els.resetWorldBtn.hidden = !state.selectedIso && !state.selectedNodeId && !state.compareFromId;
  }
}

function syncCompareLine() {
  const src = state.map?.getSource('rs-compare');
  if (!src) return;
  const a = state.compareFromId ? state.nodeById.get(state.compareFromId) : null;
  const b = state.compareToId ? state.nodeById.get(state.compareToId) : null;
  if (!a || !b) {
    if (state.compareLineActive) {
      src.setData({ type: 'FeatureCollection', features: [] });
      state.compareLineActive = false;
    }
    els.compareCard.hidden = true;
    return;
  }
  const coords = greatCircleArc(a.location.lon, a.location.lat, b.location.lon, b.location.lat);
  src.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords } }] });
  state.compareLineActive = true;
  const km = haversineKm(a.location.lat, a.location.lon, b.location.lat, b.location.lon);
  const samePreset = Boolean(radioPresetKey(a) && radioPresetKey(a) === radioPresetKey(b));
  const bothRadio = Boolean(a.reticulum?.radio && b.reticulum?.radio);

  els.compareCard.innerHTML = `
    <div class="compare-card__head">
      <span>${escapeHtml(nodeDisplayName(a))} ↔ ${escapeHtml(nodeDisplayName(b))}</span>
      <button type="button" class="icon-close" id="clearCompareBtn" aria-label="Clear measurement">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M14 6 6 14M6 6l8 8"/></svg>
      </button>
    </div>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <span class="compare-card__dist">${escapeHtml(formatDistance(km))}</span>
      ${bothRadio ? `<span class="tag ${samePreset ? 'tag--match' : ''}">${samePreset ? 'Same LoRa preset' : 'Different LoRa preset'}</span>` : ''}
    </div>
    <p class="compare-card__note">Straight-line distance only. Terrain and buildings are not modeled.</p>
  `;
  els.compareCard.hidden = false;
  els.compareCard.querySelector('#clearCompareBtn')?.addEventListener('click', () => {
    state.compareFromId = null;
    state.compareToId = null;
    syncMapData();
  });
}

function updatePickBanner() {
  if (state.compareFromId && !state.compareToId) {
    const from = state.nodeById.get(state.compareFromId);
    els.pickBannerText.textContent = `Click a second node on the map to measure from ${from ? nodeDisplayName(from) : 'node'}.`;
    els.pickBanner.hidden = false;
    els.map.classList.add('is-pick');
  } else {
    els.pickBanner.hidden = true;
    els.map.classList.remove('is-pick');
  }
}

function renderModeKey() {
  if (state.mapMode === 'choropleth') {
    const maxCount = choroMaxCount();
    els.modeKey.innerHTML = `<span>Nodes per country</span><strong>1</strong><span class="choro-ramp" aria-hidden="true"></span><strong>${maxCount}</strong>`;
    els.modeKey.hidden = false;
  } else if (state.mapMode === 'bands') {
    const dark = currentTheme() === 'dark';
    const items = [
      ['868 MHz', dark ? '#5fe0a1' : '#0b8a52'],
      ['915 MHz', dark ? '#edff9c' : '#1838ed'],
      ['920 MHz', dark ? '#5cc8ff' : '#0a7cc4'],
      ['433 MHz', dark ? '#ff9a5c' : '#d9541e'],
      ['2.4 GHz', dark ? '#ff9ec8' : '#c8407f']
    ];
    els.modeKey.innerHTML = items.map(([label, col]) =>
      `<span style="display:inline-flex;align-items:center;gap:6px"><span class="pin-dot" style="--dot:${col}"></span>${label}</span>`
    ).join('');
    els.modeKey.hidden = false;
  } else {
    els.modeKey.hidden = true;
  }
}

/* ── Map Pointer Interactions (Hover & Click) ───────────── */
function cancelPendingMouseMove() {
  if (state.mouseMoveRaf) {
    window.cancelAnimationFrame(state.mouseMoveRaf);
    state.mouseMoveRaf = 0;
  }
  state.pendingMousePoint = null;
}

function handleMapMouseMove(event) {
  state.pendingMousePoint = { x: event.point.x, y: event.point.y };
  if (state.mouseMoveRaf) return;
  state.mouseMoveRaf = window.requestAnimationFrame(() => {
    state.mouseMoveRaf = 0;
    const pt = state.pendingMousePoint;
    state.pendingMousePoint = null;
    if (pt) processMapMouseMove(pt);
  });
}

function processMapMouseMove(point) {
  if (!state.map || !state.styleReady) return;
  if (state.compareFromId && !state.compareToId) {
    hideTooltip();
    return;
  }
  const pad = 9;
  const nodeHits = state.map.getLayer('rs-node-core')
    ? state.map.queryRenderedFeatures([[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]], { layers: ['rs-node-core'] })
    : [];

  if (nodeHits.length) {
    const id = nodeHits[0].properties.id;
    const node = state.nodeById.get(id);
    if (node) {
      setHoveredCountry(null);
      setHoveredNode(id);
      els.map.classList.add('is-pointer');
      showNodeTooltip(node, point);
      return;
    }
  }

  setHoveredNode(null);
  const countryHits = state.map.getLayer('rs-country-fill')
    ? state.map.queryRenderedFeatures([point.x, point.y], { layers: ['rs-country-fill'] })
    : [];

  if (countryHits.length) {
    const iso = countryHits[0].properties.iso;
    const meta = state.countriesByIso.get(iso);
    const sum = state.countrySummaries.get(iso);
    setHoveredCountry(iso);
    els.map.classList.add('is-pointer');
    const sub = sum
      ? `${sum.total} ${sum.total === 1 ? 'node' : 'nodes'}${sum.counts['client-auto'] ? ` · ${sum.counts['client-auto']} radio` : ''}`
      : 'No opt-in nodes yet';
    showPlainTooltip(meta?.name || iso, sub, point, `c:${iso}:${sub}`);
    return;
  }

  clearMapHover();
}

function hideTooltip() {
  if (!els.tooltip.hidden) {
    els.tooltip.hidden = true;
    els.tooltip.setAttribute('aria-hidden', 'true');
  }
}

function clearMapHover() {
  cancelPendingMouseMove();
  setHoveredCountry(null);
  setHoveredNode(null);
  els.map.classList.remove('is-pointer');
  hideTooltip();
}

function setHoveredCountry(iso) {
  if (state.hoveredIso === iso) return;
  if (state.hoveredIso && state.styleReady && state.map.getSource('rs-countries')) {
    state.map.setFeatureState({ source: 'rs-countries', id: state.hoveredIso }, { hover: false });
  }
  state.hoveredIso = iso;
  if (iso && state.styleReady && state.map.getSource('rs-countries')) {
    state.map.setFeatureState({ source: 'rs-countries', id: iso }, { hover: true });
  }
}

function setHoveredNode(id) {
  if (state.hoveredNodeId === id) return;
  const prevId = state.hoveredNodeId;
  state.hoveredNodeId = id;
  if (state.styleReady && state.map?.getSource('rs-nodes')) {
    if (prevId) state.map.setFeatureState({ source: 'rs-nodes', id: prevId }, { hover: false });
    if (id) state.map.setFeatureState({ source: 'rs-nodes', id }, { hover: true });
  }
  syncHoveredRailItem(id);
}

function syncHoveredRailItem(id) {
  if (state.hoveredRailEl) {
    state.hoveredRailEl.classList.remove('is-hovered');
    state.hoveredRailEl = null;
  }
  if (!id || !els.railBody) return;
  const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(id)
    : String(id).replace(/["\\]/g, '\\$&');
  const el = els.railBody.querySelector(`[data-node="${escaped}"]`);
  if (el) {
    el.classList.add('is-hovered');
    state.hoveredRailEl = el;
  }
}

function showNodeTooltip(node, point) {
  const key = `n:${node.id}`;
  if (state.tooltipKey !== key) {
    state.tooltipKey = key;
    const kind = KIND_META[node._kind] || KIND_META['client-manual'];
    const loc = formatLocation(node);
    els.tooltip.innerHTML = `
      <div class="map-tooltip__row">
        <span class="map-tooltip__dot" style="--dot: var(${kind.cssVar})"></span>
        <span class="map-tooltip__name">${escapeHtml(nodeDisplayName(node))}</span>
        <span class="map-tooltip__kind">${escapeHtml(kind.label)}</span>
      </div>
      ${loc ? `<span class="map-tooltip__sub">${escapeHtml(loc)}</span>` : ''}
    `;
  }
  positionTooltip(point);
}

function showPlainTooltip(title, sub, point, key) {
  const nextKey = key || `p:${title}\0${sub}`;
  if (state.tooltipKey !== nextKey) {
    state.tooltipKey = nextKey;
    els.tooltip.innerHTML = `
      <div class="map-tooltip__row"><span class="map-tooltip__name">${escapeHtml(title)}</span></div>
      <span class="map-tooltip__sub">${escapeHtml(sub)}</span>
    `;
  }
  positionTooltip(point);
}

function positionTooltip(point) {
  const rect = getMapRect();
  const x = Math.round(Math.max(96, Math.min(rect.width - 96, point.x)));
  const y = Math.round(Math.max(54, point.y));
  els.tooltip.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, calc(-100% - 14px))`;
  if (els.tooltip.hidden) {
    els.tooltip.hidden = false;
    els.tooltip.setAttribute('aria-hidden', 'false');
  }
}

function handleMapClick(event) {
  const pad = 11;
  const nodeHits = state.map.getLayer('rs-node-core')
    ? state.map.queryRenderedFeatures([[event.point.x - pad, event.point.y - pad], [event.point.x + pad, event.point.y + pad]], { layers: ['rs-node-core'] })
    : [];

  if (state.compareFromId && !state.compareToId) {
    if (nodeHits.length && nodeHits[0].properties.id !== state.compareFromId) {
      state.compareToId = nodeHits[0].properties.id;
      updatePickBanner();
      syncMapData();
    }
    return;
  }

  if (nodeHits.length) {
    selectNode(nodeHits[0].properties.id, { fly: false });
    return;
  }

  const countryHits = state.map.getLayer('rs-country-fill')
    ? state.map.queryRenderedFeatures(event.point, { layers: ['rs-country-fill'] })
    : [];
  const hitIso = countryHits.length ? countryHits[0].properties.iso : null;

  if (hitIso) {
    if (hitIso !== state.selectedIso) {
      selectCountry(hitIso, { fit: true });
    } else if (state.selectedNodeId) {
      state.selectedNodeId = null;
      syncUrl();
      renderAll();
    }
    return;
  }

  if (state.selectedIso || state.selectedNodeId) {
    resetWorld();
  }
}

/* ── Navigation Actions (World / Country / Node) ────────── */
function selectCountry(iso, { fit = true } = {}) {
  setHoveredCountry(null);
  setHoveredNode(null);
  state.selectedIso = iso;
  state.selectedNodeId = null;
  state.showCoordInfo = false;
  syncUrl();
  if (fit) {
    const meta = state.countriesByIso.get(iso);
    if (meta?.bounds) {
      state.map?.fitBounds(meta.bounds, { padding: { top: 64, right: 56, bottom: 72, left: 56 }, maxZoom: 6.2, duration: 520 });
    }
  }
  renderAll();
  els.railBody.scrollTop = 0;
}

function selectNode(id, { fly = true } = {}) {
  const node = state.nodeById.get(id);
  if (!node) return;
  cancelPendingMouseMove();
  setHoveredNode(null);
  state.selectedNodeId = id;
  state.selectedIso = node._countryIso || state.selectedIso;
  state.showCoordInfo = false;
  hideTooltip();
  syncUrl();
  if (fly && state.map) {
    state.map.flyTo({ center: [node.location.lon, node.location.lat], zoom: Math.max(state.map.getZoom(), 5.6), duration: 480 });
  }
  renderAll();
  els.railBody.scrollTop = 0;
}

function resetWorld() {
  clearMapHover();
  state.selectedIso = null;
  state.selectedNodeId = null;
  state.compareFromId = null;
  state.compareToId = null;
  state.showCoordInfo = false;
  updatePickBanner();
  syncUrl();
  state.map?.flyTo({ center: initialWorldCenter(), zoom: initialWorldZoom(), duration: 500 });
  renderAll();
  els.railBody.scrollTop = 0;
}

function applyUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const nodeId = params.get('node');
  const iso = (params.get('country') || '').toUpperCase();
  if (nodeId) {
    const node = state.nodeById.get(nodeId);
    if (node) {
      state.selectedNodeId = node.id;
      state.selectedIso = node._countryIso || null;
      return;
    }
  }
  if (iso && state.countriesByIso.has(iso)) state.selectedIso = iso;
}

function syncUrl() {
  const url = new URL(window.location.href);
  if (state.selectedIso) url.searchParams.set('country', state.selectedIso);
  else url.searchParams.delete('country');
  if (state.selectedNodeId) url.searchParams.set('node', state.selectedNodeId);
  else url.searchParams.delete('node');
  history.replaceState(null, '', url.pathname + url.search);
}

/* ── Left Rail Rendering (World / Country / Node Inspector) ─ */
function renderRail(ctx) {
  if (state.selectedNodeId) {
    const node = state.nodeById.get(state.selectedNodeId);
    if (node) {
      renderNodeView(node);
      return;
    }
  }
  if (state.selectedIso) {
    renderCountryView(state.selectedIso);
    return;
  }
  renderWorldView(ctx);
}

function ensureWorldShell() {
  if (els.railBody.dataset.view === 'world' && els.railBody.querySelector('#railSearch')) return;
  els.railBody.dataset.view = 'world';
  els.railBody.classList.add('is-list-mode');
  els.railBody.innerHTML = `
    <div class="ov-head">
      <div class="ov-hero">
        <span class="ov-count" id="mapLiveCount"></span>
        <span class="ov-word" id="mapLiveWord"></span>
        <span class="ov-info">
          <button type="button" class="ov-info__btn" aria-label="About shown nodes" aria-describedby="ovNodesTip">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 9.2v4.3M10 6.5h.01"/></svg>
          </button>
          <span class="ov-info__tip" id="ovNodesTip" role="tooltip">Only shows nodes that optionally share their location details.</span>
        </span>
      </div>
      <span class="ov-transport" id="worldOvTransport" hidden></span>
    </div>

    <div class="mix-bar" id="worldMixBar" role="presentation"></div>

    <div class="rail-search">
      <svg class="rail-search__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
      <input class="rail-search__input" id="railSearch" type="search" autocomplete="off" spellcheck="false" placeholder="Search nodes, countries, cities…" aria-label="Search nodes and countries">
      <button type="button" class="rail-search__clear" id="railSearchClear" aria-label="Clear search" hidden><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 6 6 14M6 6l8 8"/></svg></button>
      <kbd class="rail-search__kbd" id="railSearchKbd" aria-hidden="true">/</kbd>
    </div>

    <div class="rail-results" id="worldResults"></div>

    <div class="rail-foot" id="worldRailFoot"></div>
  `;
  bindWorldSearchEvents();
}

function bindWorldSearchEvents() {
  const input = els.railBody.querySelector('#railSearch');
  const clearBtn = els.railBody.querySelector('#railSearchClear');
  const kbd = els.railBody.querySelector('#railSearchKbd');

  const syncSearchAffordance = (val) => {
    const hasVal = Boolean(val);
    if (clearBtn) clearBtn.hidden = !hasVal;
    if (kbd) kbd.hidden = hasVal;
  };

  const commitSearch = (value, { immediate = false } = {}) => {
    if (state.searchTimer) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    const apply = () => {
      state.searchTimer = null;
      if (state.query === value) return;
      state.query = value;
      renderAll();
    };
    if (immediate || !value) apply();
    else state.searchTimer = window.setTimeout(apply, SEARCH_DEBOUNCE_MS);
  };

  input?.addEventListener('compositionstart', () => {
    state.isComposingSearch = true;
  });
  input?.addEventListener('compositionend', (e) => {
    state.isComposingSearch = false;
    syncSearchAffordance(e.target.value);
    commitSearch(e.target.value, { immediate: true });
  });
  input?.addEventListener('input', (e) => {
    syncSearchAffordance(e.target.value);
    if (state.isComposingSearch || e.isComposing) return;
    commitSearch(e.target.value);
  });
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (state.searchTimer) {
        window.clearTimeout(state.searchTimer);
        state.searchTimer = null;
        state.query = e.target.value;
        renderAll();
      }
      const list = filteredNodes({ ignoreCountry: true });
      if (list.length) {
        e.preventDefault();
        selectNode(list[0].id, { fly: true });
      }
    } else if (e.key === 'Escape' && (state.query || e.target.value)) {
      e.stopPropagation();
      e.target.value = '';
      syncSearchAffordance('');
      commitSearch('', { immediate: true });
    }
  });
  clearBtn?.addEventListener('click', () => {
    if (input) input.value = '';
    syncSearchAffordance('');
    commitSearch('', { immediate: true });
    input?.focus();
  });
}

function renderWorldView(ctx) {
  const baseMatching = ctx?.baseMatching || filteredNodes({ ignoreCountry: true, ignoreKind: true });
  const visibleGlobal = ctx?.visibleGlobal || (state.kindFilter === 'all' ? baseMatching : baseMatching.filter((n) => n._kind === state.kindFilter));
  const counts = Object.fromEntries(KIND_IDS.map((k) => [k, 0]));
  for (const n of baseMatching) counts[n._kind] = (counts[n._kind] || 0) + 1;

  const activeCountries = [...state.countrySummaries.values()]
    .filter((c) => {
      if (state.regionFilter === 'all') return true;
      if (state.regionFilter === 'Americas') return c.continent === 'North America' || c.continent === 'South America';
      return c.continent === state.regionFilter;
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const q = state.query.trim().toLowerCase();
  let listHtml = '';

  if (q) {
    const matchedCountries = [...state.countriesByIso.values()]
      .filter((c) => c.name.toLowerCase().includes(q) || c.iso.toLowerCase() === q)
      .sort((a, b) => (state.countrySummaries.get(b.iso)?.total || 0) - (state.countrySummaries.get(a.iso)?.total || 0))
      .slice(0, 3);
    const matchedNodes = sortNodes(visibleGlobal, 'recent');

    listHtml = `
      <div class="rail-sec-head"><h2>Matching nodes (${matchedNodes.length})</h2></div>
      <div class="rail-list-frame">
        <div class="rail-list-scroll rail-list-scroll--nodes">
          ${matchedCountries.length ? `
            <div class="country-list" style="margin-bottom:10px">
              ${matchedCountries.map((c) => renderCountryRow(state.countrySummaries.get(c.iso) || { iso: c.iso, name: c.name, total: 0, counts: {} })).join('')}
            </div>
          ` : ''}
          ${matchedNodes.length
            ? `<div class="node-list">${matchedNodes.map(renderNodeCard).join('')}</div>`
            : `<div class="rail-empty"><p>No nodes match <strong>${escapeHtml(state.query)}</strong>.</p><button type="button" class="ghost-btn" id="clearFiltersBtn">Reset filters</button></div>`
          }
        </div>
      </div>
    `;
  } else {
    listHtml = `
      <div class="region-row" role="group" aria-label="Filter by region">
        ${REGION_GROUPS.map((r) => `<button type="button" class="region-pill${state.regionFilter === r.id ? ' is-active' : ''}" data-region="${r.id}">${r.label}</button>`).join('')}
      </div>
      <div class="rail-sec-head">
        <h2>Countries (${activeCountries.length})</h2>
      </div>
      ${activeCountries.length
        ? `<div class="rail-list-frame"><div class="rail-list-scroll"><div class="country-list">${activeCountries.map(renderCountryRow).join('')}</div></div></div>`
        : `<div class="rail-empty"><p>No nodes match these filters in this region.</p><button type="button" class="ghost-btn" id="clearFiltersBtn">Reset filters</button></div>`
      }
    `;
  }

  ensureWorldShell();

  const countEl = els.railBody.querySelector('#mapLiveCount');
  const wordEl = els.railBody.querySelector('#mapLiveWord');
  const transportEl = els.railBody.querySelector('#worldOvTransport');
  const mixBarEl = els.railBody.querySelector('#worldMixBar');
  const input = els.railBody.querySelector('#railSearch');
  const clearBtn = els.railBody.querySelector('#railSearchClear');
  const kbd = els.railBody.querySelector('#railSearchKbd');
  const resultsEl = els.railBody.querySelector('#worldResults');
  const footEl = els.railBody.querySelector('#worldRailFoot');

  if (countEl) countEl.textContent = String(visibleGlobal.length);
  if (wordEl) wordEl.textContent = visibleGlobal.length === 1 ? 'node.' : 'nodes.';
  if (transportEl) {
    if (state.kindFilter !== 'all') {
      transportEl.textContent = KIND_META[state.kindFilter]?.label || '';
      transportEl.hidden = false;
    } else {
      transportEl.hidden = true;
    }
  }
  if (mixBarEl) {
    if (!baseMatching.length) {
      mixBarEl.innerHTML = '';
      mixBarEl.setAttribute('aria-hidden', 'true');
    } else {
      mixBarEl.removeAttribute('aria-hidden');
      mixBarEl.innerHTML = renderMixSegments(counts, baseMatching.length, { interactive: true, activeKind: state.kindFilter });
    }
    bindMixEvents(mixBarEl);
  }
  if (input && !state.searchTimer && !state.isComposingSearch && input.value !== state.query) {
    input.value = state.query;
  }
  const hasVal = Boolean(input ? input.value : state.query);
  if (clearBtn) clearBtn.hidden = !hasVal;
  if (kbd) kbd.hidden = hasVal;

  if (resultsEl) {
    resultsEl.innerHTML = listHtml;
    bindWorldResultsEvents(resultsEl);
  }
  if (footEl) footEl.textContent = `${snapshotLabel()} · Opt-in locations only.`;
  if (state.hoveredNodeId) syncHoveredRailItem(state.hoveredNodeId);
}

function renderCountryRow(summary) {
  return `
    <button type="button" class="country-row" data-country="${escapeHtml(summary.iso)}">
      <span class="country-iso">${escapeHtml(summary.iso)}</span>
      <span class="country-mid">
        <span class="country-top">
          <span class="country-name">${escapeHtml(summary.name)}</span>
        </span>
        ${renderMixBar(summary.counts || {}, summary.total, { small: true })}
      </span>
      <span class="country-count">${summary.total}</span>
    </button>
  `;
}

function renderCountryView(iso) {
  if (state.searchTimer) {
    window.clearTimeout(state.searchTimer);
    state.searchTimer = null;
  }
  const meta = state.countriesByIso.get(iso);
  const name = meta?.name || iso;
  const q = state.query.trim().toLowerCase();
  const countryBase = state.nodes.filter((n) => n._countryIso === iso && matchesSearchAndStatus(n, q));
  const counts = Object.fromEntries(KIND_IDS.map((k) => [k, 0]));
  for (const n of countryBase) counts[n._kind] = (counts[n._kind] || 0) + 1;
  const seen = countryBase.filter((n) => n._status === 'available').length;
  const radios = counts['client-auto'] || 0;
  const list = sortNodes(
    state.kindFilter === 'all' ? countryBase : countryBase.filter((n) => n._kind === state.kindFilter),
    state.sortBy
  );

  els.railBody.dataset.view = 'country';
  els.railBody.classList.toggle('is-list-mode', list.length > 0);
  els.railBody.innerHTML = `
    <div class="crumb-row">
      <button type="button" class="crumb-back" id="backWorld">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.5 5-5 5 5 5"/></svg>
        <span>All countries</span>
      </button>
      <button type="button" class="ghost-btn" id="fitCountryBtn">Fit bounds</button>
    </div>

    <div>
      <h2 class="drill-title">${escapeHtml(name)}</h2>
      <p class="drill-sub">${escapeHtml(meta?.continent || '')} · ${escapeHtml(iso)}</p>
    </div>

    ${countryBase.length === 0 ? `
      <div class="rail-empty">
        <p><strong>No opt-in nodes in ${escapeHtml(name)} yet.</strong> Nodes appear automatically when an interface broadcasts an opt-in location announce.</p>
      </div>
    ` : `
      <div class="kpi-strip">
        <div class="kpi-cell"><strong>${countryBase.length}</strong><span>Total nodes</span></div>
        <div class="kpi-cell"><strong>${seen}</strong><span>Seen &lt;24h</span></div>
        <div class="kpi-cell"><strong>${radios}</strong><span>LoRa radios</span></div>
      </div>

      ${renderMixBar(counts, countryBase.length, { interactive: true, activeKind: state.kindFilter })}

      <div class="rail-sec-head">
        <h2>Nodes (${list.length})</h2>
        <div class="sort-pills" role="group" aria-label="Sort nodes">
          <button type="button" class="sort-pill${state.sortBy === 'recent' ? ' is-active' : ''}" data-sort="recent">Recent</button>
          <button type="button" class="sort-pill${state.sortBy === 'name' ? ' is-active' : ''}" data-sort="name">A–Z</button>
        </div>
      </div>

      ${list.length
        ? `<div class="rail-list-frame"><div class="rail-list-scroll rail-list-scroll--nodes"><div class="node-list">${list.map(renderNodeCard).join('')}</div></div></div>`
        : `<div class="rail-empty"><p>No nodes in ${escapeHtml(name)} match the active transport filter.</p><button type="button" class="ghost-btn" id="clearFiltersBtn">Show all in ${escapeHtml(name)}</button></div>`
      }
    `}

    <div class="rail-foot">
      ${escapeHtml(snapshotLabel())} · Opt-in locations only.
    </div>
  `;

  els.railBody.querySelector('#backWorld')?.addEventListener('click', resetWorld);
  els.railBody.querySelector('#fitCountryBtn')?.addEventListener('click', () => selectCountry(iso, { fit: true }));
  els.railBody.querySelectorAll('[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sortBy = btn.dataset.sort;
      renderRail();
    });
  });
  bindSharedRailEvents(els.railBody);
  if (state.hoveredNodeId) syncHoveredRailItem(state.hoveredNodeId);
}

function renderNodeCard(node) {
  const kind = KIND_META[node._kind] || KIND_META['client-manual'];
  const tech = node._kind === 'client-auto' || node._kind === 'client-manual'
    ? (radioShort(node) || node.reticulum?.interfaceType || '')
    : (formatEndpointShort(node) || node.reticulum?.interfaceType || '');
  const loc = state.selectedIso ? (node._city || node._countryName) : formatLocation(node);
  return `
    <button type="button" class="node-card${node.id === state.selectedNodeId ? ' is-selected' : ''}" data-node="${escapeHtml(node.id)}">
      <span class="node-card__top">
        <span class="node-card__name">
          <span class="pin-dot" style="--dot: var(${kind.cssVar})"></span>
          <span>${escapeHtml(nodeDisplayName(node))}</span>
        </span>
        <span class="tag tag--type" style="--type-color: var(${kind.cssVar})">${escapeHtml(kind.label)}</span>
      </span>
      <span class="node-card__meta">
        <span>${escapeHtml(loc)}</span>
        <span style="display:inline-flex;align-items:center;gap:5px">
          <span class="status-dot status-dot--${node._status}"></span>${escapeHtml(lastSeenLabel(node))}
        </span>
      </span>
      ${tech ? `<span class="node-card__tech">${escapeHtml(tech)}</span>` : ''}
    </button>
  `;
}

function renderNodeView(node) {
  const kind = KIND_META[node._kind] || KIND_META['client-manual'];
  const ep = nodeEndpoint(node);
  const r = node.reticulum || {};
  const radio = radioSummary(node);
  const nearby = nearestNodes(node, state.nodes, 3);
  const backLabel = state.countriesByIso.get(node._countryIso)?.name || 'All countries';
  const coord = `${formatCoord(node.location?.lat, 'lat')}, ${formatCoord(node.location?.lon, 'lon')}`;

  if (state.searchTimer) {
    window.clearTimeout(state.searchTimer);
    state.searchTimer = null;
  }
  els.railBody.dataset.view = 'node';
  els.railBody.classList.remove('is-list-mode');
  els.railBody.innerHTML = `
    <div class="crumb-row">
      <button type="button" class="crumb-back" id="backCountry">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.5 5-5 5 5 5"/></svg>
        <span>${escapeHtml(backLabel)}</span>
      </button>
      <button type="button" class="ghost-btn" id="centerNodeBtn">Center</button>
    </div>

    <div>
      <h2 class="drill-title">${escapeHtml(nodeDisplayName(node))}</h2>
      <div class="nd-badges">
        <span class="tag tag--type" style="--type-color: var(${kind.cssVar})"><span class="pin-dot" style="--dot: var(${kind.cssVar})"></span>${escapeHtml(kind.label)}</span>
        <span class="tag"><span class="status-dot status-dot--${node._status}"></span>${escapeHtml(FRESHNESS_LABEL[node._status] || 'Seen')} · ${escapeHtml(lastSeenLabel(node))}</span>
      </div>
    </div>

    <div class="nd-actions">
      <button type="button" class="nd-btn nd-btn--primary" id="copyConfigBtn">Copy config</button>
      <button type="button" class="nd-btn" id="copyLinkBtn">Copy link</button>
      <button type="button" class="nd-btn" id="measureBtn">Measure</button>
    </div>

    <dl class="detail-list">
      <div class="detail-row"><dt class="detail-label">Location</dt><dd class="detail-value">${escapeHtml(formatLocation(node))}</dd></div>
      <div class="detail-row">
        <dt class="detail-label detail-label--with-info">
          <span>Coordinates</span>
          <button type="button" class="detail-info" id="coordInfoBtn" aria-expanded="${state.showCoordInfo}" aria-label="About coordinate accuracy">i</button>
        </dt>
        <dd class="detail-value detail-value--code">
          <button type="button" class="detail-copy-btn" data-copy-value="${escapeHtml(coord)}" title="Click to copy coordinates" aria-label="Copy coordinates">
            <span class="detail-copy-btn__val">${escapeHtml(coord)}</span>
            <span class="detail-copy-btn__ico">${COPY_ICON_SVG}</span>
          </button>
        </dd>
        ${state.showCoordInfo ? `<div class="detail-info-tip">${escapeHtml(COORDINATE_ACCURACY_NOTE)}</div>` : ''}
      </div>
      ${r.interfaceType ? `<div class="detail-row"><dt class="detail-label">Interface</dt><dd class="detail-value detail-value--code">${escapeHtml(r.interfaceType)}</dd></div>` : ''}
      ${ep.address ? `
        <div class="detail-row">
          <dt class="detail-label">${escapeHtml(ep.label)}</dt>
          <dd class="detail-value detail-value--code">
            <button type="button" class="detail-copy-btn" data-copy-value="${escapeHtml(ep.port != null && node._kind !== 'i2p' ? `${ep.address}:${ep.port}` : ep.address)}" title="Click to copy address" aria-label="Copy address">
              <span class="detail-copy-btn__val">${escapeHtml(ep.address)}${ep.port != null && node._kind !== 'i2p' ? `:${ep.port}` : ''}</span>
              <span class="detail-copy-btn__ico">${COPY_ICON_SVG}</span>
            </button>
          </dd>
        </div>
      ` : ''}
      ${radio ? `<div class="detail-row"><dt class="detail-label">Radio</dt><dd class="detail-value detail-value--code">${escapeHtml(radio)}</dd></div>` : ''}
      <div class="detail-row">
        <dt class="detail-label">Services</dt>
        <dd class="detail-value"><span class="service-list">${(node.services || []).map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join('') || 'None listed'}</span></dd>
      </div>
    </dl>

    ${nearby.length ? `
      <div>
        <div class="rail-sec-head" style="margin-bottom:8px"><h2>Nearest nodes</h2></div>
        <div class="nearby-list">
          ${nearby.map(({ node: other, km, samePreset }) => {
            const ok = KIND_META[other._kind] || KIND_META['client-manual'];
            return `
              <button type="button" class="nearby-row" data-node="${escapeHtml(other.id)}">
                <span class="nearby-left">
                  <strong><span class="pin-dot" style="--dot: var(${ok.cssVar})"></span>${escapeHtml(nodeDisplayName(other))}</strong>
                  <span>${escapeHtml(formatLocation(other))} · ${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString()} km</span>
                </span>
                ${samePreset ? '<span class="tag tag--match">Same preset</span>' : `<span class="tag">${escapeHtml(ok.label)}</span>`}
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : ''}

    <div class="rail-foot">
      ${escapeHtml(snapshotLabel())} · Opt-in locations only.
    </div>
  `;

  els.railBody.querySelector('#backCountry')?.addEventListener('click', () => {
    state.selectedNodeId = null;
    syncUrl();
    if (node._countryIso) selectCountry(node._countryIso, { fit: false });
    else resetWorld();
  });
  els.railBody.querySelector('#centerNodeBtn')?.addEventListener('click', () => selectNode(node.id, { fly: true }));
  els.railBody.querySelector('#coordInfoBtn')?.addEventListener('click', () => {
    state.showCoordInfo = !state.showCoordInfo;
    renderRail();
  });
  els.railBody.querySelector('#copyConfigBtn')?.addEventListener('click', async () => {
    await copyText(generateClientConfig(node));
    showToast('Reticulum client config copied');
  });
  els.railBody.querySelector('#copyLinkBtn')?.addEventListener('click', async () => {
    await copyText(window.location.href);
    showToast('Node link copied');
  });
  els.railBody.querySelector('#measureBtn')?.addEventListener('click', () => {
    state.compareFromId = node.id;
    state.compareToId = null;
    updatePickBanner();
    syncMapData();
    if (isMobileLayout()) els.map.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  els.railBody.querySelectorAll('.detail-copy-btn').forEach((btn) => {
    btn.addEventListener('click', () => void copyInlineField(btn));
  });
  bindSharedRailEvents(els.railBody);
  if (state.hoveredNodeId) syncHoveredRailItem(state.hoveredNodeId);
}

function bindMixEvents(root = els.railBody) {
  root.querySelectorAll('[data-mix-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.mixKind;
      state.kindFilter = state.kindFilter === k ? 'all' : k;
      renderAll();
    });
  });
}

function bindWorldResultsEvents(root) {
  root.querySelectorAll('[data-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.status || 'all';
      renderAll();
    });
  });
  root.querySelectorAll('[data-region]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.regionFilter = btn.dataset.region || 'all';
      renderRail();
    });
  });
  bindSharedRailEvents(root);
}

function bindSharedRailEvents(root = els.railBody) {
  bindScrollHints(root);
  bindMixEvents(root);
  root.querySelectorAll('[data-country]').forEach((btn) => {
    const iso = btn.dataset.country;
    btn.addEventListener('mouseenter', () => setHoveredCountry(iso));
    btn.addEventListener('mouseleave', () => setHoveredCountry(null));
    btn.addEventListener('click', () => selectCountry(iso, { fit: true }));
  });
  root.querySelectorAll('[data-node]').forEach((btn) => {
    const id = btn.dataset.node;
    btn.addEventListener('mouseenter', () => setHoveredNode(id));
    btn.addEventListener('mouseleave', () => setHoveredNode(null));
    btn.addEventListener('click', () => selectNode(id, { fly: true }));
  });
  root.querySelector('#clearFiltersBtn')?.addEventListener('click', () => {
    if (state.searchTimer) {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    state.kindFilter = 'all';
    state.statusFilter = 'all';
    state.regionFilter = 'all';
    state.query = '';
    renderAll();
  });
}

function syncScrollHint(scrollEl) {
  const frame = scrollEl?.closest('.rail-list-frame');
  if (!frame) return;
  const hasMore = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight > 6;
  frame.classList.toggle('has-more', hasMore);
}

function syncAllScrollHints() {
  els.railBody?.querySelectorAll('.rail-list-scroll').forEach(syncScrollHint);
}

function bindScrollHints(root = els.railBody) {
  root?.querySelectorAll('.rail-list-scroll').forEach((el) => {
    el.addEventListener('scroll', () => syncScrollHint(el), { passive: true });
    window.requestAnimationFrame(() => syncScrollHint(el));
  });
}

function renderMixSegments(counts, total, { interactive = false, activeKind = 'all' } = {}) {
  if (!total) return '';
  return KIND_IDS
    .filter((k) => (counts[k] || 0) > 0)
    .map((k) => {
      const meta = KIND_META[k];
      const pct = ((counts[k] / total) * 100).toFixed(2);
      const dim = activeKind !== 'all' && activeKind !== k ? ' is-dim' : '';
      return interactive
        ? `<button type="button" class="mix-seg${dim}" data-mix-kind="${k}" style="width:${pct}%;background:var(${meta.cssVar})" title="${meta.label}: ${counts[k]}" aria-label="Filter by ${meta.label} (${counts[k]})"></button>`
        : `<span class="mix-seg" style="width:${pct}%;background:var(${meta.cssVar})" title="${meta.label}: ${counts[k]}"></span>`;
    })
    .join('');
}

function renderMixBar(counts, total, { interactive = false, activeKind = 'all', small = false } = {}) {
  if (!total) return `<div class="mix-bar${small ? ' mix-bar--sm' : ''}" aria-hidden="true"></div>`;
  const segs = renderMixSegments(counts, total, { interactive, activeKind });
  return `<div class="mix-bar${small ? ' mix-bar--sm' : ''}" role="presentation">${segs}</div>`;
}

/* ── Copy & Toast Helpers ───────────────────────────────── */
async function copyInlineField(btn) {
  const val = btn.getAttribute('data-copy-value') || '';
  if (!val) return;
  await copyText(val);
  const ico = btn.querySelector('.detail-copy-btn__ico');
  btn.classList.add('is-copied');
  if (ico) ico.innerHTML = CHECK_ICON_SVG;
  window.setTimeout(() => {
    btn.classList.remove('is-copied');
    if (ico) ico.innerHTML = COPY_ICON_SVG;
  }, 1400);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
}

function showToast(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.hidden = false;
  if (state.toastTimer) window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => { els.toast.hidden = true; }, 1900);
}

/* ── Pure Domain, Palette & Geometry Helpers ────────────── */
function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}
function mapLibreSupported() {
  const c = document.createElement('canvas');
  try {
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
function nodePalette() {
  const css = getComputedStyle(document.documentElement);
  const g = (v) => css.getPropertyValue(v).trim();
  return {
    'server-ipv4': g('--map-blue'),
    'server-ipv6': g('--map-blue-dark'),
    'client-auto': g('--map-green'),
    'client-manual': g('--map-yellow'),
    i2p: g('--map-i2p'),
    yggdrasil: g('--map-yggdrasil'),
    accent: g('--map-pin-selected'),
    edge: g('--map-pin-edge')
  };
}
function nodeColorExpression(p) {
  return ['match', ['get', 'kind'], 'server-ipv4', p['server-ipv4'], 'server-ipv6', p['server-ipv6'], 'client-auto', p['client-auto'], 'client-manual', p['client-manual'], 'i2p', p.i2p, 'yggdrasil', p.yggdrasil, p['client-manual']];
}
function bandColorExpression(dark) {
  return ['match', ['get', 'band'], '868', dark ? '#5fe0a1' : '#0b8a52', '915', dark ? '#edff9c' : '#1838ed', '920', dark ? '#5cc8ff' : '#0a7cc4', '433', dark ? '#ff9a5c' : '#d9541e', '2400', dark ? '#ff9ec8' : '#c8407f', dark ? 'rgba(169,184,255,0.22)' : 'rgba(21,32,74,0.16)'];
}
function nodeDisplayName(n) { return (n.label || n.name || '').trim() || 'Unnamed node'; }
function formatLocation(n) { return n._city && n._countryName ? `${n._city}, ${n._countryName}` : (n._countryName || 'Unknown'); }
function snapshotLabel() {
  const ts = Date.parse(state.snapshot?.generatedAt || '');
  return Number.isFinite(ts)
    ? `Snapshot ${new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' })} UTC`
    : 'Live snapshot';
}
function nodeAddress(n) {
  const ep = n.endpoint || {};
  const r = n.reticulum || {};
  return String(ep.ip || ep.host || ep.address || r.reachableOn || '').trim();
}
function nodeKind(n) {
  const r = n.reticulum || {};
  const addr = nodeAddress(n);
  if (n.kind === 'i2p' || r.interfaceType === 'I2PInterface' || (n.services || []).some((s) => String(s).toLowerCase().includes('i2p'))) return 'i2p';
  if (n.kind === 'yggdrasil' || isYggdrasilAddress(addr) || textMentionsYggdrasil(n.label, r.interfaceType, addr, ...(n.services || []))) return 'yggdrasil';
  if (n.kind === 'server') return isIpv6Address(addr) ? 'server-ipv6' : 'server-ipv4';
  return KIND_META[n.kind] ? n.kind : 'client-manual';
}
function nodeStatusGroup(n) {
  if (n.status === 'stale') return 'stale';
  if (n.status === 'unknown') return 'unknown';
  return 'available';
}
function nodeEndpoint(n) {
  const k = nodeKind(n);
  const ep = n.endpoint || {};
  const r = n.reticulum || {};
  const address = nodeAddress(n);
  const port = Number.isInteger(ep.port) ? ep.port : (Number.isInteger(r.port) ? r.port : null);
  if (k === 'i2p') return { label: 'I2P', address, port };
  if (k === 'yggdrasil') return { label: 'Yggdrasil', address, port };
  if (k === 'server-ipv4' || k === 'server-ipv6') return { label: k === 'server-ipv6' ? 'IPv6' : 'IP', address, port };
  return { label: '', address: '', port: null };
}
function formatEndpointShort(n) {
  const ep = nodeEndpoint(n);
  if (!ep.address) return '';
  if (n._kind === 'i2p') return `${ep.address.slice(0, 14)}…b32.i2p`;
  return ep.port != null ? `${ep.address}:${ep.port}` : ep.address;
}
function radioBand(n) {
  const freq = Number(n.reticulum?.radio?.frequency);
  if (!Number.isFinite(freq)) return '';
  if (freq >= 2_400_000_000) return '2400';
  if (freq >= 919_000_000) return '920';
  if (freq >= 900_000_000) return '915';
  if (freq >= 860_000_000) return '868';
  if (freq >= 420_000_000 && freq <= 450_000_000) return '433';
  return '';
}
function radioPresetKey(n) {
  const r = n.reticulum?.radio;
  if (!r || !Number.isFinite(Number(r.frequency))) return '';
  return [Math.round(Number(r.frequency)), Math.round(Number(r.bandwidth || 0)), Number(r.spreadingFactor ?? r.sf ?? 0), Number(r.codingRate ?? r.cr ?? 0)].join(':');
}
function radioSummary(n) {
  const r = n.reticulum?.radio;
  if (!r) return '';
  const parts = [];
  if (Number.isFinite(Number(r.frequency))) parts.push(formatFreq(Number(r.frequency)));
  if (Number.isFinite(Number(r.bandwidth))) parts.push(`BW ${formatFreq(Number(r.bandwidth))}`);
  const sf = r.spreadingFactor ?? r.sf;
  if (sf != null) parts.push(`SF${sf}`);
  const cr = r.codingRate ?? r.cr;
  if (cr != null) parts.push(`CR ${cr >= 5 && cr <= 8 ? `4/${cr}` : cr}`);
  const tx = r.txPowerDbm ?? r.txPower;
  if (tx != null) parts.push(`TX ${tx} dBm`);
  return parts.join(', ');
}
function radioShort(n) {
  const r = n.reticulum?.radio;
  if (!r || !Number.isFinite(Number(r.frequency))) return '';
  const freq = formatFreq(Number(r.frequency));
  const sf = r.spreadingFactor ?? r.sf;
  return sf != null ? `${freq} · SF${sf}` : freq;
}
function formatFreq(hz) {
  const trim = (v, d = 3) => Number(v).toFixed(d).replace(/\.?0+$/, '');
  if (hz >= 1e9) return `${trim(hz / 1e9)} GHz`;
  if (hz >= 1e6) return `${trim(hz / 1e6)} MHz`;
  if (hz >= 1e3) return `${trim(hz / 1e3, 1)} kHz`;
  return `${Math.round(hz)} Hz`;
}
function lastSeenLabel(n) {
  if (!n.lastSeen) return 'Manual';
  const delta = Date.now() - Date.parse(n.lastSeen);
  if (!Number.isFinite(delta)) return 'Unknown';
  const sec = Math.max(1, Math.round(Math.abs(delta) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  return hr < 48 ? `${hr}h ago` : `${Math.round(hr / 24)}d ago`;
}
function nodeIsExpired(n, cutoff) {
  if (!n.lastSeen) return false;
  const ts = Date.parse(n.lastSeen);
  return Number.isFinite(ts) && ts < cutoff;
}
function formatCoord(v, axis) {
  if (!Number.isFinite(Number(v))) return 'Unknown';
  const n = Number(v);
  return `${Math.abs(n).toFixed(3)} ${axis === 'lat' ? (n >= 0 ? 'N' : 'S') : (n >= 0 ? 'E' : 'W')}`;
}
function nodeSearchBlob(n) {
  const ep = nodeEndpoint(n);
  return [
    nodeDisplayName(n), n._kind, KIND_META[n._kind]?.label, n._status,
    n._city, n._countryName, n._countryIso, n._continent,
    n.reticulum?.interfaceType, ep.address, radioSummary(n), ...(n.services || [])
  ].filter(Boolean).join(' ').toLowerCase();
}
function sortNodes(list, by) {
  const copy = [...list];
  if (by === 'name') copy.sort((a, b) => nodeDisplayName(a).localeCompare(nodeDisplayName(b)));
  else copy.sort((a, b) => (b._lastSeenMs ?? (Date.parse(b.lastSeen || 0) || 0)) - (a._lastSeenMs ?? (Date.parse(a.lastSeen || 0) || 0)) || nodeDisplayName(a).localeCompare(nodeDisplayName(b)));
  return copy;
}
function generateClientConfig(node) {
  const name = nodeDisplayName(node).replace(/[\[\]\r\n]/g, '');
  const ep = nodeEndpoint(node);
  const r = node.reticulum || {};
  if (node._kind === 'client-auto' || node._kind === 'client-manual') {
    const radio = r.radio || {};
    return [
      `[[${name}]]`, '  type = RNodeInterface', '  enabled = yes', '  port = /dev/ttyUSB0',
      `  frequency = ${radio.frequency ?? 915000000}`, `  bandwidth = ${radio.bandwidth ?? 125000}`,
      `  txpower = ${radio.txPowerDbm ?? 17}`, `  spreadingfactor = ${radio.spreadingFactor ?? 8}`, `  codingrate = ${radio.codingRate ?? 5}`
    ].join('\n');
  }
  if (node._kind === 'i2p') {
    return [`[[${name}]]`, '  type = I2PInterface', '  enabled = yes', `  peers = ${ep.address || '<b32.i2p>'}`].join('\n');
  }
  return [`[[${name}]]`, '  type = TCPClientInterface', '  enabled = yes', `  target_host = ${ep.address || '<host>'}`, `  target_port = ${ep.port ?? 4242}`].join('\n');
}
function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function formatDistance(km) {
  const mi = km * 0.621371;
  return km < 100 ? `${km.toFixed(1)} km · ${mi.toFixed(1)} mi` : `${Math.round(km).toLocaleString()} km · ${Math.round(mi).toLocaleString()} mi`;
}
function greatCircleArc(lon1, lat1, lon2, lat2, steps = 40) {
  const rad = (d) => (d * Math.PI) / 180;
  const deg = (r) => (r * 180) / Math.PI;
  const p1 = rad(lat1), l1 = rad(lon1), p2 = rad(lat2), l2 = rad(lon2);
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d < 1e-6) return [[lon1, lat1], [lon2, lat2]];
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
    const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
    const z = A * Math.sin(p1) + B * Math.sin(p2);
    pts.push([deg(Math.atan2(y, x)), deg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  return pts;
}
function nearestNodes(target, all, limit = 3) {
  const lat = Number(target.location?.lat), lon = Number(target.location?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const best = [];
  let maxDegLat = Infinity;
  for (const n of all) {
    if (n.id === target.id) continue;
    const nLat = Number(n.location?.lat), nLon = Number(n.location?.lon);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLon)) continue;
    if (best.length === limit && Math.abs(nLat - lat) > maxDegLat) continue;
    const km = haversineKm(lat, lon, nLat, nLon);
    if (best.length < limit || km < best[limit - 1].km) {
      let idx = best.length;
      while (idx > 0 && km < best[idx - 1].km) idx -= 1;
      best.splice(idx, 0, { node: n, km });
      if (best.length > limit) best.length = limit;
      if (best.length === limit) maxDegLat = best[limit - 1].km / KM_PER_DEG_LAT;
    }
  }
  const key = radioPresetKey(target);
  return best.map(({ node, km }) => ({
    node,
    km,
    samePreset: Boolean(key && key === radioPresetKey(node))
  }));
}
function normalizeCountryName(name) {
  const t = String(name || '').trim();
  return COUNTRY_NAME_ALIASES.get(t) || t;
}
function isoForFeature(props = {}) {
  for (const c of [props.ISO_A2_EH, props.ISO_A2, props.WB_A2, props.POSTAL]) {
    if (typeof c === 'string' && /^[A-Z]{2}$/.test(c.trim()) && c !== '-99') return c.trim();
  }
  return props.ADM0_A3?.length >= 2 ? props.ADM0_A3.slice(0, 2).toUpperCase() : '';
}
function computeFeatureBounds(geom) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  const groups = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  for (const rings of groups) {
    for (const pt of rings[0] || []) {
      const lon = Number(pt[0]), lat = Number(pt[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
  }
  return Number.isFinite(minLon) ? [[minLon, Math.max(-80, minLat)], [maxLon, Math.min(82, maxLat)]] : null;
}
function normalizeLongitude(v) {
  const n = Number(v);
  return Number.isFinite(n) ? ((((n + 180) % 360) + 360) % 360) - 180 : null;
}
function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = Number(ring[i][0]), yi = Number(ring[i][1]), xj = Number(ring[j][0]), yj = Number(ring[j][1]);
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || Number.EPSILON) + xi)) inside = !inside;
  }
  return inside;
}
function bboxForRing(ring) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const pt of ring) {
    const lon = Number(pt[0]), lat = Number(pt[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
  }
  return { minLat, maxLat, minLon, maxLon };
}
function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
