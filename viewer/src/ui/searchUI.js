/**
 * NammaSpace 3D Digital Twin — Multi-Field Indoor Search & Navigation Route HUD
 * Challenge: IIT Bombay Techfest 2026–27 | Team Identifier: TM-F5DDFC6439C
 *
 * Implements:
 * - Multi-field token scoring across titles, room names, booth designations, search tags, and equipment
 * - Global keyboard shortcuts: "/" to focus search; "Escape" to dismiss search and active modals
 * - Dynamic 3D pin marker and 2D waypoint card filtering
 * - Active route HUD tracker banner (#active-route-banner, #route-target-name, #route-metrics, #btn-clear-route)
 * - Standardized walking duration telemetry (1.3 m/s human walking speed)
 */

import { calculateWalkMetrics } from '../navigation/pathfinder.js';

/**
 * Score a single POI against a search query using multi-field token ranking
 * @param {Object} poi
 * @param {string} query
 * @returns {number} Non-negative match score
 */
export function scorePoi(poi, query) {
  if (!query || typeof query !== 'string' || !query.trim()) return 0;
  const q = query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);

  let score = 0;
  const title = (poi.title || '').toLowerCase();
  const booth = (poi.boothId || '').toLowerCase();
  const category = (poi.category || '').toLowerCase();
  const room = (poi.roomName || '').toLowerCase();
  const desc = (poi.desc || '').toLowerCase();
  const tags = Array.isArray(poi.searchTags) ? poi.searchTags.map(t => String(t).toLowerCase()) : [];
  const equip = Array.isArray(poi.keyEquipment) ? poi.keyEquipment.map(e => String(e).toLowerCase()) : [];

  // Exact phrase bonuses
  if (title === q) score += 100;
  else if (title.includes(q)) score += 50;

  if (booth && booth === q) score += 80;
  else if (booth && booth.includes(q)) score += 40;

  // Multi-field token bonuses
  for (const tok of tokens) {
    if (title.includes(tok)) score += 20;
    if (booth && booth.includes(tok)) score += 15;
    if (room.includes(tok)) score += 10;
    if (category.includes(tok)) score += 10;
    if (tags.some(t => t.includes(tok))) score += 15;
    if (equip.some(e => e.includes(tok))) score += 12;
    if (desc.includes(tok)) score += 5;
  }

  return score;
}

/**
 * Search and rank POIs across multi-field inverted index
 * @param {string} query
 * @param {Array} poisList
 * @returns {Array} Matching POIs sorted by score descending
 */
export function searchPOIs(query, poisList = []) {
  if (!query || typeof query !== 'string' || !query.trim()) return [];
  const scored = [];

  for (const poi of poisList) {
    const s = scorePoi(poi, query);
    if (s > 0) {
      scored.push({ poi, score: s });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map(item => item.poi);
}

/**
 * Filter 2D dock waypoint cards and 3D scene pin markers based on search query
 * @param {string} query
 * @param {Array} poisList - Active environment POIs
 * @param {Array} [sceneGroups=[]] - 3D scene pin groups
 * @param {Object} [activeTargetPoi=null] - Currently routed POI
 * @param {boolean} [pinsVisible=true] - Base pins visibility toggle
 * @returns {string|null} ID of first matched POI, or null
 */
export function filterWaypoints(query, poisList = [], sceneGroups = [], activeTargetPoi = null, pinsVisible = true) {
  const q = (query || '').trim().toLowerCase();
  const btnClearSearch = document.getElementById('btn-clear-search');
  if (btnClearSearch) {
    btnClearSearch.style.display = q ? 'block' : 'none';
  }

  let firstMatchId = null;

  // Filter 2D Waypoint Cards in left dock
  document.querySelectorAll('.waypoint-card').forEach((card) => {
    const title = (card.querySelector('.wp-title')?.textContent || '').toLowerCase();
    const tag = (card.querySelector('.wp-tag')?.textContent || '').toLowerCase();
    const poiId = card.getAttribute('data-poi') || '';

    // Test title, tag, or full POI metadata match
    let match = !q || title.includes(q) || tag.includes(q) || poiId.toLowerCase().includes(q);
    if (!match && poisList.length > 0) {
      const poi = poisList.find(p => p.id === poiId);
      if (poi && scorePoi(poi, q) > 0) {
        match = true;
      }
    }

    card.classList.toggle('search-hidden', !match);
    if (match && !firstMatchId) {
      firstMatchId = poiId;
    }
  });

  // Filter 3D Pin Billboard Sprites in Three.js scene
  if (Array.isArray(sceneGroups)) {
    sceneGroups.forEach((g) => {
      const poi = g.userData?.poi;
      if (!poi) return;

      const title = (poi.title || '').toLowerCase();
      const badge = (poi.badge || '').toLowerCase();
      const category = (poi.category || '').toLowerCase();
      const room = (poi.roomName || '').toLowerCase();
      const booth = (poi.boothId || '').toLowerCase();
      const equip = (poi.keyEquipment || []).join(' ').toLowerCase();
      const tags = (poi.searchTags || []).join(' ').toLowerCase();

      const match = !q ||
        title.includes(q) ||
        badge.includes(q) ||
        poi.id.toLowerCase().includes(q) ||
        category.includes(q) ||
        room.includes(q) ||
        booth.includes(q) ||
        equip.includes(q) ||
        tags.includes(q);

      if (activeTargetPoi && poi.id === activeTargetPoi.id) {
        g.visible = true;
      } else if (q) {
        g.visible = match;
      } else {
        g.visible = pinsVisible;
      }
    });
  }

  return firstMatchId;
}

/**
 * Update the active walking route HUD banner with target name and distance/time metrics
 * @param {number|Array} distanceOrPoints
 * @param {string} [targetTitle='Target']
 * @param {number} [speed=1.3]
 */
export function updateRouteMetricsHUD(distanceOrPoints, targetTitle = 'Target', speed = 1.3) {
  const banner = document.getElementById('active-route-banner');
  const nameEl = document.getElementById('route-target-name');
  const metricsEl = document.getElementById('route-metrics');

  const metrics = calculateWalkMetrics(distanceOrPoints, speed);

  if (banner) {
    banner.style.display = 'flex';
  }
  if (nameEl && targetTitle) {
    nameEl.textContent = targetTitle;
  }
  if (metricsEl) {
    metricsEl.textContent = metrics.metricString;
  }
}

/**
 * Hide the active walking route HUD banner
 */
export function hideRouteBanner() {
  const banner = document.getElementById('active-route-banner');
  if (banner) {
    banner.style.display = 'none';
  }
}

/**
 * Initialize indoor search UI listeners, keyboard shortcuts, and HUD controls
 * @param {Object} config
 * @returns {{destroy: Function}}
 */
export function initSearchUI(config = {}) {
  const searchInput = document.getElementById('maps-search-input');
  const btnClearSearch = document.getElementById('btn-clear-search');
  const btnClearRoute = document.getElementById('btn-clear-route');

  function handleInput(e) {
    const val = e.target.value;
    const activePois = config.getActivePois ? config.getActivePois() : [];
    const sceneGroups = config.getSceneGroups ? config.getSceneGroups() : [];
    const activeTarget = config.getActiveTargetPoi ? config.getActiveTargetPoi() : null;
    const pinsVis = config.getPinsVisible ? config.getPinsVisible() : true;

    filterWaypoints(val, activePois, sceneGroups, activeTarget, pinsVis);
  }

  function handleSearchKeyDown(e) {
    if (e.key === 'Enter') {
      const activePois = config.getActivePois ? config.getActivePois() : [];
      const sceneGroups = config.getSceneGroups ? config.getSceneGroups() : [];
      const activeTarget = config.getActiveTargetPoi ? config.getActiveTargetPoi() : null;
      const pinsVis = config.getPinsVisible ? config.getPinsVisible() : true;

      const firstId = filterWaypoints(searchInput.value, activePois, sceneGroups, activeTarget, pinsVis);
      if (firstId && typeof config.onSelectPoi === 'function') {
        config.onSelectPoi(firstId);
        searchInput.blur();
      }
    } else if (e.key === 'Escape') {
      searchInput.value = '';
      handleInput({ target: { value: '' } });
      searchInput.blur();
    }
  }

  function handleClearSearch(e) {
    if (e) e.stopPropagation();
    if (searchInput) {
      searchInput.value = '';
      handleInput({ target: { value: '' } });
      searchInput.focus();
    }
  }

  function handleClearRoute(e) {
    if (e) e.stopPropagation();
    hideRouteBanner();
    if (typeof config.onClearRoute === 'function') {
      config.onClearRoute();
    }
  }

  function handleGlobalKeyDown(e) {
    // Focus search with '/' shortcut when not already editing input/textarea
    if (e.key === '/') {
      const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
      if (activeTag !== 'input' && activeTag !== 'textarea') {
        e.preventDefault();
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      }
    } else if (e.key === 'Escape') {
      if (searchInput && document.activeElement === searchInput) {
        searchInput.value = '';
        handleInput({ target: { value: '' } });
        searchInput.blur();
      }
      if (typeof config.onDismissModal === 'function') {
        config.onDismissModal();
      }
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', handleInput);
    searchInput.addEventListener('keydown', handleSearchKeyDown);
  }

  if (btnClearSearch) {
    btnClearSearch.addEventListener('click', handleClearSearch);
  }

  if (btnClearRoute) {
    btnClearRoute.addEventListener('click', handleClearRoute);
  }

  window.addEventListener('keydown', handleGlobalKeyDown);

  return {
    destroy() {
      if (searchInput) {
        searchInput.removeEventListener('input', handleInput);
        searchInput.removeEventListener('keydown', handleSearchKeyDown);
      }
      if (btnClearSearch) {
        btnClearSearch.removeEventListener('click', handleClearSearch);
      }
      if (btnClearRoute) {
        btnClearRoute.removeEventListener('click', handleClearRoute);
      }
      window.removeEventListener('keydown', handleGlobalKeyDown);
    }
  };
}
