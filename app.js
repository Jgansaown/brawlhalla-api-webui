/* ==========================================================================
   Brawlhalla API v1 WebUI — Application Controller & Safe DOM Renderer (app.js)
   ========================================================================== */
(function () {
  'use strict';

  const { BrawlhallaApiClient, BrawlhallaApiError, calcWinrate } = window.BrawlhallaAPI;
  const api = new BrawlhallaApiClient();

  const THEME_STORAGE_KEY = 'bh_webui_theme_v1';
  const SAVED_STORAGE_KEY = 'bh_webui_saved_items_v1';
  const RECENT_STORAGE_KEY = 'bh_webui_recent_items_v1';
  const MAX_RECENT_ITEMS = 8;

  const numFmt = new Intl.NumberFormat();
  const dateFmt = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });

  // Application state
  const state = {
    activeView: 'rankings',
    rankingsQueryKey: '',
    rankingsParams: {
      game_mode: '1v1',
      region: 'ALL',
      order_by: 'rating',
      search: '',
      page: 1
    },
    rankingsTotalPages: 1,
    rankingsAbort: null,

    playerId: null,
    playerMode: 'all',
    playerStats: null,
    playerTeams: [],
    playerGuild: null,
    legendsMap: api.getFallbackLegendsMap(),
    enrichedLegends: [],
    playerAbort: null,

    guildId: null,
    guildInfo: null,
    guildMembers: [],
    guildAbort: null,

    sorts: {
      legends: { key: 'games', dir: 'desc', label: 'Games' },
      teams: { key: 'rating', dir: 'desc', label: 'Rating' },
      guildMembers: { key: 'xp', dir: 'desc', label: 'Guild XP' }
    },

    savedItems: loadJsonStorage(SAVED_STORAGE_KEY, []),
    recentItems: loadJsonStorage(RECENT_STORAGE_KEY, [])
  };

  /* ------------------------------------------------------------------------
     Utility & Safe DOM Builders
     ------------------------------------------------------------------------ */

  function $(id) {
    return document.getElementById(id);
  }

  function loadJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function saveJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {
      // Ignore quota errors
    }
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') {
        node.className = v;
      } else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v === true) {
        node.setAttribute(k, '');
      } else {
        node.setAttribute(k, String(v));
      }
    }

    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === null || child === undefined || child === false) continue;
      if (child instanceof Node) {
        node.appendChild(child);
      } else {
        node.appendChild(document.createTextNode(String(child)));
      }
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function formatNum(val) {
    const n = Number(val);
    return Number.isFinite(n) ? numFmt.format(n) : '—';
  }

  function formatPct(val) {
    const n = Number(val);
    return Number.isFinite(n) ? `${n.toFixed(1)}%` : '0.0%';
  }

  function formatDuration(totalSeconds) {
    const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    if (sec === 0) return '0m';
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (hours > 0) return `${numFmt.format(hours)}h ${mins}m`;
    const remSec = sec % 60;
    return mins > 0 ? `${mins}m ${remSec}s` : `${remSec}s`;
  }

  function formatUnixDate(unixSec) {
    const ts = Number(unixSec);
    if (!ts || ts <= 0) return '—';
    const ms = ts > 1e12 ? ts : ts * 1000;
    try {
      return dateFmt.format(new Date(ms));
    } catch (_err) {
      return '—';
    }
  }

  function getTierClass(tierText) {
    const t = String(tierText || '').toLowerCase();
    if (t.includes('valhallan')) return 'tier-valhallan';
    if (t.includes('diamond')) return 'tier-diamond';
    if (t.includes('platinum')) return 'tier-platinum';
    if (t.includes('gold')) return 'tier-gold';
    if (t.includes('silver')) return 'tier-silver';
    if (t.includes('bronze')) return 'tier-bronze';
    if (t.includes('tin')) return 'tier-tin';
    return '';
  }

  function createTierBadge(tierText) {
    const label = tierText || 'Unranked';
    const cls = getTierClass(label);
    return el('span', { className: `tier-badge ${cls}`.trim() }, label);
  }

  function showToast(message) {
    const region = $('toast-region');
    if (!region) return;
    const toast = el('div', { className: 'toast-item' }, message);
    region.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 2400);
  }

  async function copyText(value, label = 'Copied') {
    const str = String(value);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(str);
      } else {
        const area = el('textarea', { value: str, style: 'position:fixed;opacity:0;' });
        document.body.appendChild(area);
        area.value = str;
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      showToast(`${label}: ${str}`);
    } catch (_err) {
      showToast(`Could not copy automatically (${str})`);
    }
  }

  /* ------------------------------------------------------------------------
     Theme & Connection Indicator
     ------------------------------------------------------------------------ */

  const THEME_CYCLE = ['system', 'dark', 'light'];
  const THEME_META = {
    system: { icon: '🌓', label: 'Auto' },
    dark: { icon: '🌙', label: 'Dark' },
    light: { icon: '☀️', label: 'Light' }
  };

  function applyTheme(mode) {
    const valid = THEME_CYCLE.includes(mode) ? mode : 'system';
    document.documentElement.dataset.theme = valid;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, valid);
    } catch (_err) {
      // Ignore storage error
    }
    $('theme-icon').textContent = THEME_META[valid].icon;
    $('theme-label').textContent = THEME_META[valid].label;
  }

  function initTheme() {
    let saved = 'system';
    try {
      saved = localStorage.getItem(THEME_STORAGE_KEY) || 'system';
    } catch (_err) {
      saved = 'system';
    }
    applyTheme(saved);

    $('theme-toggle-btn').addEventListener('click', () => {
      const current = document.documentElement.dataset.theme || 'system';
      const next = THEME_CYCLE[(THEME_CYCLE.indexOf(current) + 1) % THEME_CYCLE.length];
      applyTheme(next);
    });
  }

  function updateConnectionIndicator() {
    const dot = $('connection-dot');
    const usingProxy = api.isUsingProxy();
    dot.classList.toggle('is-proxy', usingProxy);
    dot.classList.toggle('is-direct', !usingProxy);
    $('open-settings-btn').title = usingProxy
      ? `Using CORS Proxy (${api.settings.proxyMode})`
      : 'Direct connection to api.brawlhalla.com/v1';
  }

  /* ------------------------------------------------------------------------
     Saved Bookmarks & Recent History
     ------------------------------------------------------------------------ */

  function isBookmarked(type, id) {
    const strId = String(id);
    return state.savedItems.some((item) => item.type === type && String(item.id) === strId);
  }

  function toggleBookmark(type, id, name) {
    const strId = String(id);
    const idx = state.savedItems.findIndex((item) => item.type === type && String(item.id) === strId);
    if (idx >= 0) {
      state.savedItems.splice(idx, 1);
      showToast(`Removed ${name || strId} from saved items`);
    } else {
      state.savedItems.unshift({ type, id: strId, name: name || `#${strId}` });
      showToast(`Saved ${name || strId}`);
    }
    saveJsonStorage(SAVED_STORAGE_KEY, state.savedItems);
    renderHistoryBar();
    updateBookmarkButtons();
  }

  function recordRecentItem(type, id, name) {
    if (!id) return;
    const strId = String(id);
    const cleanName = (name || '').trim() || `${type === 'guild' ? 'Guild' : 'Player'} #${strId}`;

    // Also keep saved item display name fresh if already bookmarked
    const savedMatch = state.savedItems.find((item) => item.type === type && String(item.id) === strId);
    if (savedMatch && name) {
      savedMatch.name = cleanName;
      saveJsonStorage(SAVED_STORAGE_KEY, state.savedItems);
    }

    state.recentItems = state.recentItems.filter(
      (item) => !(item.type === type && String(item.id) === strId)
    );
    state.recentItems.unshift({ type, id: strId, name: cleanName });
    if (state.recentItems.length > MAX_RECENT_ITEMS) {
      state.recentItems.length = MAX_RECENT_ITEMS;
    }
    saveJsonStorage(RECENT_STORAGE_KEY, state.recentItems);
    renderHistoryBar();
  }

  function updateBookmarkButtons() {
    if (state.playerId) {
      const saved = isBookmarked('player', state.playerId);
      const btn = $('player-bookmark-btn');
      btn.setAttribute('aria-pressed', String(saved));
      btn.textContent = saved ? '★ Saved' : '☆ Save Player';
    }
    if (state.guildId) {
      const saved = isBookmarked('guild', state.guildId);
      const btn = $('guild-bookmark-btn');
      btn.setAttribute('aria-pressed', String(saved));
      btn.textContent = saved ? '★ Saved' : '☆ Save Guild';
    }
  }

  function renderHistoryBar() {
    const bar = $('saved-recent-bar');
    const savedGroup = $('saved-group');
    const recentGroup = $('recent-group');
    const savedChips = $('saved-chips');
    const recentChips = $('recent-chips');

    clearNode(savedChips);
    clearNode(recentChips);

    for (const item of state.savedItems) {
      const href = item.type === 'guild' ? `#guild=${item.id}` : `#player=${item.id}`;
      const prefix = item.type === 'guild' ? '🛡️ ' : '';
      savedChips.appendChild(
        el('a', { href, className: 'history-chip is-saved', title: `${item.type} ID: ${item.id}` }, [
          `${prefix}${item.name}`,
          el('span', { className: 'muted' }, `#${item.id}`)
        ])
      );
    }

    const nonSavedRecent = state.recentItems.filter(
      (r) => !isBookmarked(r.type, r.id)
    );
    for (const item of nonSavedRecent) {
      const href = item.type === 'guild' ? `#guild=${item.id}` : `#player=${item.id}`;
      const prefix = item.type === 'guild' ? '🛡️ ' : '';
      recentChips.appendChild(
        el('a', { href, className: 'history-chip', title: `${item.type} ID: ${item.id}` }, [
          `${prefix}${item.name}`,
          el('span', { className: 'muted' }, `#${item.id}`)
        ])
      );
    }

    savedGroup.hidden = state.savedItems.length === 0;
    recentGroup.hidden = nonSavedRecent.length === 0;
    bar.hidden = savedGroup.hidden && recentGroup.hidden;
  }

  /* ------------------------------------------------------------------------
     Global Alert Banner
     ------------------------------------------------------------------------ */

  function showGlobalError(err) {
    const box = $('global-alert');
    const title = $('global-alert-title');
    const text = $('global-alert-text');
    const cfgBtn = $('global-alert-settings-btn');

    if (err instanceof BrawlhallaApiError && err.kind === 'cors_or_network') {
      title.textContent = 'Browser Request Blocked (CORS) or Network Unreachable';
      text.textContent = api.isUsingProxy()
        ? 'The configured CORS proxy could not reach api.brawlhalla.com/v1. Try switching proxy presets or testing your connection in API / CORS Settings.'
        : 'Direct cross-origin requests from your browser to api.brawlhalla.com/v1 failed. Click "Configure CORS Proxy" to route browser requests through a CORS proxy.';
      cfgBtn.hidden = false;
      box.hidden = false;
      return;
    }

    if (err instanceof BrawlhallaApiError && err.kind === 'rate_limit') {
      title.textContent = 'Rate Limit Reached (HTTP 429)';
      text.textContent = 'Brawlhalla API v1 allows 2,000 requests per 5 minutes. Wait a moment and click Retry.';
      cfgBtn.hidden = true;
      box.hidden = false;
      return;
    }
  }

  function hideGlobalError() {
    $('global-alert').hidden = true;
  }

  /* ------------------------------------------------------------------------
     Hash Router
     ------------------------------------------------------------------------ */

  function parseRouteFromHash() {
    const raw = (window.location.hash || '').replace(/^#/, '').trim();
    if (!raw || raw === 'rankings') {
      return { view: 'rankings', params: new URLSearchParams() };
    }

    if (raw.startsWith('rankings?')) {
      return { view: 'rankings', params: new URLSearchParams(raw.slice('rankings?'.length)) };
    }

    if (raw === 'player') {
      return { view: 'player', id: null, mode: 'all' };
    }

    if (raw.startsWith('player=')) {
      const sp = new URLSearchParams(raw);
      return {
        view: 'player',
        id: sp.get('player'),
        mode: sp.get('mode') || 'all'
      };
    }

    if (raw.startsWith('player?')) {
      const sp = new URLSearchParams(raw.slice('player?'.length));
      return {
        view: 'player',
        id: sp.get('id') || sp.get('brawlhalla_id'),
        mode: sp.get('mode') || 'all'
      };
    }

    if (raw === 'guild') {
      return { view: 'guild', id: null };
    }

    if (raw.startsWith('guild=')) {
      const sp = new URLSearchParams(raw);
      return { view: 'guild', id: sp.get('guild') };
    }

    if (raw.startsWith('guild?')) {
      const sp = new URLSearchParams(raw.slice('guild?'.length));
      return { view: 'guild', id: sp.get('id') || sp.get('guild_id') };
    }

    return { view: 'rankings', params: new URLSearchParams() };
  }

  function setActiveViewTab(view) {
    state.activeView = view;
    const mapping = [
      ['rankings', 'view-rankings', 'nav-rankings'],
      ['player', 'view-player', 'nav-player'],
      ['guild', 'view-guild', 'nav-guild']
    ];
    for (const [key, sectionId, navId] of mapping) {
      const active = key === view;
      $(sectionId).hidden = !active;
      const tab = $(navId);
      tab.classList.toggle('is-active', active);
      if (active) {
        tab.setAttribute('aria-current', 'page');
      } else {
        tab.removeAttribute('aria-current');
      }
    }
  }

  function buildRankingsHash(params) {
    const sp = new URLSearchParams();
    sp.set('game_mode', params.game_mode || '1v1');
    sp.set('region', params.region || 'ALL');
    if (params.order_by && params.order_by !== 'rating') {
      sp.set('order_by', params.order_by);
    }
    if (params.search && params.search.trim()) {
      sp.set('search', params.search.trim());
    }
    if (Number(params.page) > 1) {
      sp.set('page', String(params.page));
    }
    return `#rankings?${sp.toString()}`;
  }

  function handleRouteChange(forceReload = false) {
    const route = parseRouteFromHash();
    setActiveViewTab(route.view);

    if (route.view === 'rankings') {
      const nextParams = {
        game_mode: route.params.get('game_mode') || '1v1',
        region: route.params.get('region') || 'ALL',
        order_by: route.params.get('order_by') || 'rating',
        search: route.params.get('search') || '',
        page: Math.max(1, Number(route.params.get('page')) || 1)
      };
      syncRankingsFormInputs(nextParams);
      loadRankings(nextParams, forceReload);
      return;
    }

    if (route.view === 'player') {
      const id = route.id && /^\d+$/.test(route.id.trim()) ? route.id.trim() : null;
      const validModes = ['all', 'ranked_1v1', 'ranked_3v3'];
      const mode = validModes.includes(route.mode) ? route.mode : 'all';

      if (!id) {
        if (state.playerId && !forceReload) {
          $('player-lookup-empty').hidden = true;
          $('player-content').hidden = false;
        } else {
          $('player-lookup-empty').hidden = false;
          $('player-content').hidden = true;
        }
        return;
      }

      $('nav-player').href = `#player=${id}&mode=${mode}`;
      loadPlayerProfile(id, mode, forceReload);
      return;
    }

    if (route.view === 'guild') {
      const id = route.id && /^\d+$/.test(route.id.trim()) ? route.id.trim() : null;
      if (!id) {
        if (state.guildId && !forceReload) {
          $('guild-empty').hidden = true;
          $('guild-content').hidden = false;
        } else {
          $('guild-empty').hidden = false;
          $('guild-content').hidden = true;
        }
        return;
      }

      $('nav-guild').href = `#guild=${id}`;
      $('guild-lookup-input').value = id;
      loadGuildView(id, forceReload);
    }
  }

  /* ------------------------------------------------------------------------
     VIEW 1: Leaderboard Search (/v1/leaderboard/ranked)
     ------------------------------------------------------------------------ */

  function syncRankingsFormInputs(params) {
    $('rankings-mode').value = params.game_mode;
    $('rankings-region').value = params.region;
    $('rankings-orderby').value = params.order_by;
    $('rankings-search').value = params.search;
    $('rankings-page-input').value = String(params.page);
  }

  async function loadRankings(params, forceReload = false) {
    const queryKey = JSON.stringify(params);
    if (!forceReload && state.rankingsQueryKey === queryKey) {
      return;
    }
    state.rankingsParams = { ...params };
    state.rankingsQueryKey = queryKey;

    if (state.rankingsAbort) {
      state.rankingsAbort.abort();
    }
    const controller = new AbortController();
    state.rankingsAbort = controller;

    const statusEl = $('rankings-status');
    const tbody = $('rankings-tbody');
    const emptyEl = $('rankings-empty');
    const tableWrap = $('rankings-table-wrap');

    statusEl.textContent = params.search
      ? `Searching ${params.game_mode} (${params.region}) rankings for "${params.search}"…`
      : `Loading ${params.game_mode} (${params.region}) rankings — Page ${params.page}…`;

    $('rankings-submit-btn').disabled = true;

    try {
      const result = await api.getRankings(params, controller.signal);
      hideGlobalError();

      state.rankingsTotalPages = Math.max(1, Number(result.total_pages) || 1);
      renderRankingsRows(result.rankings, params);
      updateRankingsPagination(params.page, state.rankingsTotalPages, result.rankings.length);

      const hasRows = result.rankings.length > 0;
      tableWrap.hidden = !hasRows;
      emptyEl.hidden = hasRows;
      $('rankings-pagination-bottom').hidden = !hasRows;

      if (!hasRows) {
        $('rankings-empty-text').textContent = params.search
          ? `No ranked ${params.game_mode} players in ${params.region} matched "${params.search}". Try switching region to ALL or checking another game mode.`
          : 'No leaderboard entries returned for this page.';
      }

      statusEl.textContent = hasRows
        ? `Showing ${result.rankings.length} ranked ${params.game_mode === '1v1' ? 'players' : 'teams'} (${params.region}) • Page ${params.page} of ${formatNum(state.rankingsTotalPages)}`
        : '0 matches found.';
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      state.rankingsQueryKey = ''; // allow immediate retry
      clearNode(tbody);
      tableWrap.hidden = true;
      emptyEl.hidden = false;
      $('rankings-pagination-bottom').hidden = true;
      $('rankings-empty-text').textContent = err.message || 'Failed to load leaderboard rankings.';
      statusEl.textContent = 'Error loading rankings.';
      showGlobalError(err);
    } finally {
      if (state.rankingsAbort === controller) {
        $('rankings-submit-btn').disabled = false;
      }
    }
  }

  function updateRankingsPagination(page, totalPages, rowCount) {
    const canPrev = page > 1;
    const canNext = page < totalPages && rowCount > 0;

    $('rankings-page-input').value = String(page);
    $('rankings-page-input').max = String(Math.max(1, totalPages));
    $('rankings-total-pages').textContent = `of ${formatNum(totalPages)}`;
    $('rankings-prev-btn').disabled = !canPrev;
    $('rankings-next-btn').disabled = !canNext;

    $('rankings-page-label-bottom').textContent = `Page ${formatNum(page)} of ${formatNum(totalPages)}`;
    $('rankings-prev-btn-bottom').disabled = !canPrev;
    $('rankings-next-btn-bottom').disabled = !canNext;
  }

  function renderRankingsRows(rows) {
    const tbody = $('rankings-tbody');
    clearNode(tbody);
    const frag = document.createDocumentFragment();

    for (const row of rows) {
      const rankNum = Number(row.rank) || 0;
      const rankCls = rankNum >= 1 && rankNum <= 3 ? `rank-cell rank-top-${rankNum}` : 'rank-cell';
      const rankNodes = [el('span', {}, `#${formatNum(rankNum)}`)];
      if (row.global_rank && Number(row.global_rank) !== rankNum) {
        rankNodes.push(el('div', { className: 'winrate-sub' }, `Global #${formatNum(row.global_rank)}`));
      }

      // Player / Team names column
      const playerStack = el('div', { className: 'player-stack' });
      if (row.teamname && row.players.length > 1) {
        playerStack.appendChild(el('span', { className: 'team-label' }, row.teamname));
      }
      if (row.players.length > 0) {
        for (const p of row.players) {
          if (p.brawlhalla_id) {
            playerStack.appendChild(
              el('a', {
                href: `#player=${p.brawlhalla_id}`,
                className: 'player-row-link'
              }, p.name)
            );
          } else {
            playerStack.appendChild(el('span', {}, p.name));
          }
        }
      } else {
        playerStack.appendChild(el('span', {}, row.display_name));
      }

      // Brawlhalla IDs + Copy buttons column
      const idStack = el('div', { className: 'id-stack' });
      const actionStack = el('div', { className: 'id-stack', style: 'align-items:flex-end;' });

      for (const p of row.players) {
        if (!p.brawlhalla_id) continue;
        idStack.appendChild(
          el('div', { className: 'id-chip-row' }, [
            el('code', {}, String(p.brawlhalla_id)),
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-xs',
              title: `Copy ${p.name}'s Brawlhalla ID`,
              onClick: () => copyText(p.brawlhalla_id, `Copied ${p.name}'s ID`)
            }, 'Copy')
          ])
        );

        actionStack.appendChild(
          el('a', {
            href: `#player=${p.brawlhalla_id}`,
            className: 'btn btn-outline btn-xs'
          }, row.players.length > 1 ? `Stats (${p.name.slice(0, 12)})` : 'View Stats →')
        );
      }

      const tr = el('tr', {}, [
        el('td', { className: rankCls }, rankNodes),
        el('td', {}, playerStack),
        el('td', {}, idStack),
        el('td', {}, el('span', { className: 'region-pill' }, row.region)),
        el('td', {}, createTierBadge(row.tier)),
        el('td', { className: 'num' }, el('strong', {}, formatNum(row.rating))),
        el('td', { className: 'num muted' }, row.peak_rating ? formatNum(row.peak_rating) : '—'),
        el('td', { className: 'num' }, el('div', { className: 'winrate-bar-wrap' }, [
          el('span', { className: 'winrate-pct' }, formatPct(row.winrate)),
          el('span', { className: 'winrate-sub' }, `${formatNum(row.wins)}W - ${formatNum(row.losses)}L`)
        ])),
        el('td', { className: 'actions-col' }, actionStack)
      ]);

      frag.appendChild(tr);
    }

    tbody.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     VIEW 2: Player Profile (/v1/player/stats, /teams, /guild, /legends)
     ------------------------------------------------------------------------ */

  async function loadPlayerProfile(brawlhallaId, mode = 'all', forceReload = false) {
    const samePlayer = !forceReload && state.playerId === brawlhallaId && state.playerStats !== null;
    if (samePlayer && state.playerMode === mode) {
      $('player-lookup-empty').hidden = true;
      $('player-content').hidden = false;
      return;
    }

    if (state.playerAbort) {
      state.playerAbort.abort();
    }
    const controller = new AbortController();
    state.playerAbort = controller;

    $('player-lookup-empty').hidden = true;
    $('player-content').hidden = false;
    updateModeSegmentedUI(mode);

    const statusEl = $('player-status');
    statusEl.textContent = `Loading Player #${brawlhallaId} (${mode})…`;

    try {
      if (samePlayer) {
        // Only mode changed — fetch /player/stats for the new mode
        const stats = await api.getPlayerStats({ brawlhalla_id: brawlhallaId, mode }, controller.signal);
        hideGlobalError();
        state.playerMode = mode;
        state.playerStats = stats;
      } else {
        const [statsRes, teamsRes, guildRes, legendsRes] = await Promise.allSettled([
          api.getPlayerStats({ brawlhalla_id: brawlhallaId, mode }, controller.signal),
          api.getPlayerTeams({ brawlhalla_id: brawlhallaId }, controller.signal),
          api.getPlayerGuild({ brawlhalla_id: brawlhallaId }, controller.signal),
          api.getLegendsMap(controller.signal)
        ]);

        if (controller.signal.aborted) return;

        if (statsRes.status === 'rejected') {
          throw statsRes.reason;
        }

        hideGlobalError();
        state.playerId = brawlhallaId;
        state.playerMode = mode;
        state.playerStats = statsRes.value;
        state.playerTeams = teamsRes.status === 'fulfilled' ? teamsRes.value : [];
        state.playerGuild = guildRes.status === 'fulfilled' ? guildRes.value : null;
        if (legendsRes.status === 'fulfilled' && legendsRes.value) {
          state.legendsMap = legendsRes.value;
        }

        recordRecentItem('player', brawlhallaId, state.playerStats.name);
      }

      renderPlayerProfile();
      statusEl.textContent = `Loaded Player #${brawlhallaId} • Mode: ${mode}`;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      statusEl.textContent = err instanceof BrawlhallaApiError && err.kind === 'not_found'
        ? `Player ID ${brawlhallaId} was not found.`
        : `Failed to load player #${brawlhallaId}: ${err.message || 'Unknown error'}`;
      showGlobalError(err);
    }
  }

  function updateModeSegmentedUI(activeMode) {
    const buttons = $('player-mode-switcher').querySelectorAll('.seg-btn');
    for (const btn of buttons) {
      const isMatch = btn.dataset.mode === activeMode;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', String(isMatch));
    }
  }

  function renderPlayerProfile() {
    const stats = state.playerStats;
    if (!stats) return;

    const id = String(stats.brawlhalla_id || state.playerId);
    $('player-name').textContent = stats.name || `Player #${id}`;
    $('player-id-badge').textContent = id;

    const tierBadge = $('player-tier-badge');
    if (stats.tier) {
      tierBadge.textContent = stats.tier;
      tierBadge.className = `tier-badge ${getTierClass(stats.tier)}`.trim();
      tierBadge.hidden = false;
    } else {
      tierBadge.hidden = true;
    }

    const regionContainer = $('player-region-badges');
    clearNode(regionContainer);
    if (stats.region) {
      regionContainer.appendChild(el('span', { className: 'region-pill' }, stats.region));
    }
    if (Array.isArray(stats.region_ranks)) {
      for (const rr of stats.region_ranks) {
        if (rr && rr.region) {
          regionContainer.appendChild(
            el('span', { className: 'region-pill' }, `${rr.region} #${formatNum(rr.rank)}`)
          );
        }
      }
    }

    updateBookmarkButtons();
    renderPlayerOverviewCards(stats);
    renderPlayerGuildCard(state.playerGuild);
    renderPlayerCombatMetrics(stats);
    prepareAndRenderLegends(stats.legends || []);
    renderPlayerTeamsTable();
  }

  function renderPlayerOverviewCards(stats) {
    const grid = $('player-overview-cards');
    clearNode(grid);

    const games = Number(stats.games) || 0;
    const wins = Number(stats.wins) || 0;
    const losses = Math.max(0, games - wins);
    const winrate = calcWinrate(wins, games);

    const legends = Array.isArray(stats.legends) ? stats.legends : [];
    let totalKos = 0;
    let totalFalls = 0;
    let totalDmgDealt = 0;
    let totalMatchTime = 0;

    for (const leg of legends) {
      totalKos += Number(leg.kos) || 0;
      totalFalls += Number(leg.falls) || 0;
      totalDmgDealt += Number(leg.damage_dealt) || 0;
      totalMatchTime += Number(leg.match_time) || 0;
    }

    // Card 1: Winrate & Record
    grid.appendChild(
      el('div', { className: 'metric-card' }, [
        el('div', { className: 'metric-label' }, 'Winrate & Matches'),
        el('div', { className: 'metric-value' }, formatPct(winrate)),
        el('div', { className: 'metric-sub' }, `${formatNum(wins)}W - ${formatNum(losses)}L (${formatNum(games)} games)`)
      ])
    );

    // Card 2: Rating / Peak Rating (when ranked fields are present)
    if (stats.rating != null || stats.peak_rating != null) {
      const rankSub = stats.global_rank
        ? `Peak: ${formatNum(stats.peak_rating)} • Global #${formatNum(stats.global_rank)}`
        : `Peak Elo: ${formatNum(stats.peak_rating)}`;
      grid.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Elo Rating'),
          el('div', { className: 'metric-value' }, formatNum(stats.rating)),
          el('div', { className: 'metric-sub' }, rankSub)
        ])
      );
    }

    // Card 3: Account Level & XP (when lifetime fields are present)
    if (stats.level != null || stats.xp != null) {
      const xpPct = Math.min(100, Math.max(0, (Number(stats.xp_percentage) || 0) * 100));
      grid.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Account Level'),
          el('div', { className: 'metric-value' }, `Lv. ${formatNum(stats.level)}`),
          el('div', { className: 'metric-sub' }, `${formatNum(stats.xp)} Total XP (${xpPct.toFixed(0)}% to next)`),
          el('div', { className: 'progress-track' }, [
            el('div', { className: 'progress-fill', style: `width:${xpPct.toFixed(1)}%` })
          ])
        ])
      );
    }

    // Card 4: KOs & K/D Ratio
    if (totalKos > 0 || totalFalls > 0) {
      const kd = totalFalls > 0 ? (totalKos / totalFalls).toFixed(2) : String(totalKos);
      grid.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Total KOs'),
          el('div', { className: 'metric-value' }, formatNum(totalKos)),
          el('div', { className: 'metric-sub' }, `${formatNum(totalFalls)} Falls • ${kd} KO/Fall ratio`)
        ])
      );
    }

    // Card 5: Total Damage / Match Time
    if (totalMatchTime > 0 || totalDmgDealt > 0) {
      grid.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Legend Playtime'),
          el('div', { className: 'metric-value' }, formatDuration(totalMatchTime)),
          el('div', { className: 'metric-sub' }, `${formatNum(totalDmgDealt)} total damage dealt`)
        ])
      );
    }
  }

  function renderPlayerGuildCard(guild) {
    const body = $('player-guild-body');
    clearNode(body);

    if (!guild || !guild.guild_id) {
      body.appendChild(el('p', { className: 'muted', style: 'margin-top:0.5rem;' }, 'Not currently in a guild (or no guild data returned).'));
      return;
    }

    body.appendChild(
      el('div', { style: 'margin-top:0.45rem;' }, [
        el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;' }, [
          el('strong', { style: 'font-size:1.05rem;' }, `🛡️ ${guild.guild_name}`),
          el('code', {}, `ID: ${guild.guild_id}`)
        ]),
        el('div', { className: 'guild-summary-grid' }, [
          el('div', { className: 'mini-stat' }, [
            el('span', { className: 'mini-stat-label' }, 'Member Rank'),
            el('span', { className: 'mini-stat-val' }, guild.rank || 'Member')
          ]),
          el('div', { className: 'mini-stat' }, [
            el('span', { className: 'mini-stat-label' }, 'Joined'),
            el('span', { className: 'mini-stat-val' }, formatUnixDate(guild.join_date))
          ]),
          el('div', { className: 'mini-stat' }, [
            el('span', { className: 'mini-stat-label' }, 'Guild XP Earned'),
            el('span', { className: 'mini-stat-val' }, guild.xp != null ? formatNum(guild.xp) : '—')
          ]),
          el('div', { className: 'mini-stat' }, [
            el('span', { className: 'mini-stat-label' }, 'Guild Points'),
            el('span', { className: 'mini-stat-val' }, guild.guild_points != null ? formatNum(guild.guild_points) : '—')
          ])
        ]),
        el('a', {
          href: `#guild=${guild.guild_id}`,
          className: 'btn btn-primary btn-sm'
        }, 'View Full Guild Roster →')
      ])
    );
  }

  function renderPlayerCombatMetrics(stats) {
    const grid = $('player-combat-grid');
    clearNode(grid);

    const legends = Array.isArray(stats.legends) ? stats.legends : [];
    let unarmedKos = 0;
    let unarmedDmg = 0;
    let thrownKos = 0;
    let thrownDmg = 0;

    for (const leg of legends) {
      unarmedKos += Number(leg.ko_unarmed) || 0;
      unarmedDmg += Number(leg.damage_unarmed) || 0;
      thrownKos += Number(leg.ko_thrown_item) || 0;
      thrownDmg += Number(leg.damage_thrown_item) || 0;
    }

    const items = [
      ['Unarmed KOs / Dmg', `${formatNum(unarmedKos)} / ${formatNum(unarmedDmg)}`],
      ['Thrown Item KOs / Dmg', `${formatNum(thrownKos)} / ${formatNum(thrownDmg)}`],
      ['Bomb KOs / Dmg', `${formatNum(stats.ko_bomb || 0)} / ${formatNum(stats.damage_bomb || 0)}`],
      ['Mine KOs / Dmg', `${formatNum(stats.ko_mine || 0)} / ${formatNum(stats.damage_mine || 0)}`],
      ['Spikeball KOs / Dmg', `${formatNum(stats.ko_spikeball || 0)} / ${formatNum(stats.damage_spikeball || 0)}`],
      ['Sidekick KOs / Dmg', `${formatNum(stats.ko_sidekick || 0)} / ${formatNum(stats.damage_sidekick || 0)}`],
      ['Snowball Hits / KOs', `${formatNum(stats.hit_snowball || 0)} / ${formatNum(stats.ko_snowball || 0)}`]
    ];

    for (const [label, val] of items) {
      grid.appendChild(
        el('div', { className: 'mini-stat' }, [
          el('span', { className: 'mini-stat-label' }, label),
          el('span', { className: 'mini-stat-val' }, val)
        ])
      );
    }
  }

  function prepareAndRenderLegends(rawLegends) {
    const weaponSet = new Set();

    state.enrichedLegends = (Array.isArray(rawLegends) ? rawLegends : []).map((leg) => {
      const id = Number(leg.legend_id);
      const meta = state.legendsMap[id] || {
        name: leg.legend_name_key || `Legend #${id}`,
        weapon_one: '',
        weapon_two: ''
      };
      if (meta.weapon_one) weaponSet.add(meta.weapon_one);
      if (meta.weapon_two) weaponSet.add(meta.weapon_two);

      const games = Number(leg.games) || 0;
      const wins = Number(leg.wins) || 0;

      return {
        legend_id: id,
        legend_name: meta.name,
        weapon_one: meta.weapon_one,
        weapon_two: meta.weapon_two,
        weapons_label: [meta.weapon_one, meta.weapon_two].filter(Boolean).join(' / ') || '—',
        games,
        wins,
        losses: Math.max(0, games - wins),
        winrate: calcWinrate(wins, games),
        rating: Number(leg.rating) || 0,
        peak_rating: Number(leg.peak_rating) || 0,
        tier: leg.tier || '',
        kos: Number(leg.kos) || 0,
        falls: Number(leg.falls) || 0,
        damage_dealt: Number(leg.damage_dealt) || 0,
        damage_taken: Number(leg.damage_taken) || 0,
        match_time: Number(leg.match_time) || 0
      };
    });

    // Populate weapon filter select while preserving current selection if still valid
    const weaponSelect = $('legends-weapon-filter');
    const prevWeapon = weaponSelect.value;
    clearNode(weaponSelect);
    weaponSelect.appendChild(el('option', { value: '' }, 'All Weapons'));
    for (const w of Array.from(weaponSet).sort()) {
      weaponSelect.appendChild(el('option', { value: w }, w));
    }
    if (prevWeapon && weaponSet.has(prevWeapon)) {
      weaponSelect.value = prevWeapon;
    }

    renderLegendsTable();
  }

  function renderLegendsTable() {
    const query = ($('legends-filter-input').value || '').trim().toLowerCase();
    const weapon = $('legends-weapon-filter').value;
    const { key, dir } = state.sorts.legends;

    const filtered = state.enrichedLegends.filter((item) => {
      if (item.games === 0 && item.rating === 0) return false;
      if (weapon && item.weapon_one !== weapon && item.weapon_two !== weapon) return false;
      if (query && !item.legend_name.toLowerCase().includes(query) && !item.weapons_label.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => compareValues(a[key], b[key], dir));

    $('legends-count-label').textContent = `${filtered.length} legends with recorded stats (enriched via /v1/legends)`;

    const tbody = $('legends-tbody');
    clearNode(tbody);
    $('legends-empty').hidden = filtered.length > 0;

    const frag = document.createDocumentFragment();
    for (const leg of filtered) {
      frag.appendChild(
        el('tr', {}, [
          el('td', {}, el('strong', {}, leg.legend_name)),
          el('td', { className: 'weapon-pair' }, leg.weapons_label),
          el('td', { className: 'num' }, formatNum(leg.games)),
          el('td', { className: 'num' }, formatNum(leg.wins)),
          el('td', { className: 'num' }, formatPct(leg.winrate)),
          el('td', { className: 'num' }, leg.rating > 0
            ? `${formatNum(leg.rating)} / ${formatNum(leg.peak_rating)}`
            : '—'),
          el('td', {}, leg.tier ? createTierBadge(leg.tier) : el('span', { className: 'muted' }, '—')),
          el('td', { className: 'num' }, leg.kos || leg.falls ? `${formatNum(leg.kos)} / ${formatNum(leg.falls)}` : '—'),
          el('td', { className: 'num' }, leg.damage_dealt ? formatNum(leg.damage_dealt) : '—'),
          el('td', { className: 'num muted' }, leg.match_time ? formatDuration(leg.match_time) : '—')
        ])
      );
    }
    tbody.appendChild(frag);
  }

  function renderPlayerTeamsTable() {
    const query = ($('teams-filter-input').value || '').trim().toLowerCase();
    const { key, dir } = state.sorts.teams;

    const filtered = state.playerTeams.filter((team) => {
      if (!query) return true;
      if (team.teamname.toLowerCase().includes(query)) return true;
      return team.members.some((m) => String(m.name).toLowerCase().includes(query) || String(m.brawlhalla_id).includes(query));
    });

    filtered.sort((a, b) => compareValues(a[key], b[key], dir));

    $('teams-count-label').textContent = `${filtered.length} ranked 2v2 teams (/v1/player/teams)`;
    const tbody = $('teams-tbody');
    clearNode(tbody);
    $('teams-empty').hidden = filtered.length > 0;

    const frag = document.createDocumentFragment();
    const currentIdStr = String(state.playerId);

    for (const team of filtered) {
      const matesNode = el('div', { className: 'player-stack' });
      const teammates = team.members.filter((m) => String(m.brawlhalla_id) !== currentIdStr);
      const displayMembers = teammates.length > 0 ? teammates : team.members;

      for (const m of displayMembers) {
        matesNode.appendChild(
          el('div', { className: 'id-chip-row' }, [
            el('a', { href: `#player=${m.brawlhalla_id}`, className: 'player-row-link' }, m.name),
            el('code', {}, String(m.brawlhalla_id)),
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-xs',
              onClick: () => copyText(m.brawlhalla_id, `Copied ${m.name}'s ID`)
            }, 'Copy')
          ])
        );
      }

      frag.appendChild(
        el('tr', {}, [
          el('td', {}, el('strong', {}, team.teamname)),
          el('td', {}, matesNode),
          el('td', {}, el('span', { className: 'region-pill' }, team.region)),
          el('td', {}, createTierBadge(team.tier)),
          el('td', { className: 'num' }, el('strong', {}, formatNum(team.rating))),
          el('td', { className: 'num muted' }, formatNum(team.peak_rating)),
          el('td', { className: 'num' }, `${formatNum(team.wins)}W / ${formatNum(team.games)}G`),
          el('td', { className: 'num' }, formatPct(team.winrate))
        ])
      );
    }

    tbody.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     VIEW 3: Guild Explorer (/v1/guild/stats & /v1/guild/members)
     ------------------------------------------------------------------------ */

  async function loadGuildView(guildId, forceReload = false) {
    if (!forceReload && state.guildId === guildId && state.guildInfo) {
      $('guild-empty').hidden = true;
      $('guild-content').hidden = false;
      return;
    }

    if (state.guildAbort) {
      state.guildAbort.abort();
    }
    const controller = new AbortController();
    state.guildAbort = controller;

    const statusEl = $('guild-status');
    statusEl.textContent = `Loading Guild #${guildId}…`;

    try {
      const [statsRes, membersRes] = await Promise.allSettled([
        api.getGuildStats({ guild_id: guildId }, controller.signal),
        api.getGuildMembers({ guild_id: guildId }, controller.signal)
      ]);

      if (controller.signal.aborted) return;

      if (statsRes.status === 'rejected' && membersRes.status === 'rejected') {
        throw statsRes.reason || membersRes.reason;
      }

      hideGlobalError();

      const statsObj = statsRes.status === 'fulfilled' && statsRes.value ? statsRes.value : {};
      const membersPayload = membersRes.status === 'fulfilled' && membersRes.value
        ? membersRes.value
        : { meta: null, members: [] };

      const meta = membersPayload.meta || {};
      state.guildId = guildId;
      state.guildInfo = {
        guild_id: statsObj.guild_id ?? meta.guild_id ?? guildId,
        guild_name: statsObj.guild_name ?? statsObj.clan_name ?? meta.guild_name ?? `Guild #${guildId}`,
        level: statsObj.guild_level ?? statsObj.level ?? meta.level ?? null,
        xp: statsObj.guild_xp ?? statsObj.xp ?? meta.xp ?? null,
        create_date: statsObj.guild_create_date ?? statsObj.clan_create_date ?? meta.guild_create_date ?? null
      };
      state.guildMembers = membersPayload.members;

      recordRecentItem('guild', guildId, state.guildInfo.guild_name);

      $('guild-empty').hidden = true;
      $('guild-content').hidden = false;
      renderGuildView();
      statusEl.textContent = `Loaded Guild "${state.guildInfo.guild_name}" (#${guildId}) • ${state.guildMembers.length} members`;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      $('guild-content').hidden = true;
      $('guild-empty').hidden = false;
      statusEl.textContent = err instanceof BrawlhallaApiError && err.kind === 'not_found'
        ? `Guild ID ${guildId} was not found.`
        : `Failed to load guild #${guildId}: ${err.message || 'Unknown error'}`;
      showGlobalError(err);
    }
  }

  function renderGuildView() {
    const info = state.guildInfo;
    if (!info) return;

    $('guild-name').textContent = `🛡️ ${info.guild_name}`;
    $('guild-id-badge').textContent = String(info.guild_id);
    updateBookmarkButtons();

    const cards = $('guild-overview-cards');
    clearNode(cards);

    cards.appendChild(
      el('div', { className: 'metric-card' }, [
        el('div', { className: 'metric-label' }, 'Members'),
        el('div', { className: 'metric-value' }, formatNum(state.guildMembers.length)),
        el('div', { className: 'metric-sub' }, 'Active guild roster')
      ])
    );

    if (info.level != null) {
      cards.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Guild Level'),
          el('div', { className: 'metric-value' }, `Lv. ${formatNum(info.level)}`),
          el('div', { className: 'metric-sub' }, 'From /v1/guild/stats')
        ])
      );
    }

    if (info.xp != null) {
      cards.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Total Guild XP'),
          el('div', { className: 'metric-value' }, formatNum(info.xp)),
          el('div', { className: 'metric-sub' }, 'Lifetime experience')
        ])
      );
    }

    if (info.create_date) {
      cards.appendChild(
        el('div', { className: 'metric-card' }, [
          el('div', { className: 'metric-label' }, 'Founded'),
          el('div', { className: 'metric-value' }, formatUnixDate(info.create_date)),
          el('div', { className: 'metric-sub' }, 'Guild creation date')
        ])
      );
    }

    renderGuildMembersTable();
  }

  function renderGuildMembersTable() {
    const query = ($('guild-member-filter').value || '').trim().toLowerCase();
    const { key, dir } = state.sorts.guildMembers;

    const filtered = state.guildMembers.filter((m) => {
      if (!query) return true;
      return (
        m.name.toLowerCase().includes(query) ||
        m.rank.toLowerCase().includes(query) ||
        String(m.brawlhalla_id).includes(query)
      );
    });

    filtered.sort((a, b) => compareValues(a[key], b[key], dir));

    $('guild-members-count').textContent = `${filtered.length} of ${state.guildMembers.length} members shown — click any player to view stats`;

    const tbody = $('guild-members-tbody');
    clearNode(tbody);
    const frag = document.createDocumentFragment();

    for (const m of filtered) {
      frag.appendChild(
        el('tr', {}, [
          el('td', {}, el('a', { href: `#player=${m.brawlhalla_id}`, className: 'player-row-link' }, m.name)),
          el('td', {}, el('div', { className: 'id-chip-row' }, [
            el('code', {}, String(m.brawlhalla_id)),
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-xs',
              onClick: () => copyText(m.brawlhalla_id, `Copied ${m.name}'s ID`)
            }, 'Copy')
          ])),
          el('td', {}, el('span', { className: 'region-pill' }, m.rank)),
          el('td', { className: 'num' }, formatNum(m.xp)),
          el('td', { className: 'num' }, formatNum(m.guild_points)),
          el('td', { className: 'num muted' }, formatUnixDate(m.join_date)),
          el('td', { className: 'actions-col' }, el('a', {
            href: `#player=${m.brawlhalla_id}`,
            className: 'btn btn-outline btn-xs'
          }, 'View Stats →'))
        ])
      );
    }

    tbody.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     Table Sorting Helper
     ------------------------------------------------------------------------ */

  function compareValues(a, b, dir) {
    const mult = dir === 'asc' ? 1 : -1;
    if (typeof a === 'string' && typeof b === 'string') {
      return a.localeCompare(b) * mult;
    }
    const na = Number(a) || 0;
    const nb = Number(b) || 0;
    return (na - nb) * mult;
  }

  function initSortButtons() {
    const buttons = document.querySelectorAll('.sort-btn[data-table][data-sort-key]');
    for (const btn of buttons) {
      if (!btn.dataset.baseLabel) {
        btn.dataset.baseLabel = btn.textContent.replace(/[↑↓]\s*$/, '').trim();
      }
      btn.addEventListener('click', () => {
        const table = btn.dataset.table;
        const key = btn.dataset.sortKey;
        const sortState = state.sorts[table];
        if (!sortState) return;

        if (sortState.key === key) {
          sortState.dir = sortState.dir === 'desc' ? 'asc' : 'desc';
        } else {
          sortState.key = key;
          sortState.dir = key === 'legend_name' ? 'asc' : 'desc';
        }

        // Update sibling headers aria-sort and arrow labels
        const tableButtons = document.querySelectorAll(`.sort-btn[data-table="${table}"]`);
        for (const peer of tableButtons) {
          const th = peer.closest('th');
          const base = peer.dataset.baseLabel || peer.textContent;
          if (peer === btn) {
            peer.classList.add('is-sorted');
            peer.textContent = `${base} ${sortState.dir === 'asc' ? '↑' : '↓'}`;
            if (th) th.setAttribute('aria-sort', sortState.dir === 'asc' ? 'ascending' : 'descending');
          } else {
            peer.classList.remove('is-sorted');
            peer.textContent = base;
            if (th) th.removeAttribute('aria-sort');
          }
        }

        if (table === 'legends') renderLegendsTable();
        else if (table === 'teams') renderPlayerTeamsTable();
        else if (table === 'guildMembers') renderGuildMembersTable();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Raw API Request & JSON Inspector
     ------------------------------------------------------------------------ */

  function renderApiInspector(logs) {
    $('inspector-count-badge').textContent = `${logs.length} ${logs.length === 1 ? 'call' : 'calls'}`;
    const container = $('inspector-entries');
    clearNode(container);

    if (logs.length === 0) {
      container.appendChild(el('p', { className: 'muted' }, 'No API requests recorded yet.'));
      return;
    }

    const frag = document.createDocumentFragment();
    for (const entry of logs) {
      const jsonString = JSON.stringify(entry.payload, null, 2);
      const statusCls = entry.ok ? 'http-pill http-ok' : 'http-pill http-err';

      frag.appendChild(
        el('details', { className: 'inspector-item' }, [
          el('summary', { className: 'inspector-item-head' }, [
            el('div', { style: 'display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;' }, [
              el('span', { className: statusCls }, `GET ${entry.status}`),
              el('span', { className: 'inspector-url' }, entry.targetUrl),
              el('span', { className: 'muted' }, `(${entry.durationMs} ms • ${entry.timestamp})`)
            ]),
            el('div', { style: 'display:inline-flex;gap:0.35rem;' }, [
              el('button', {
                type: 'button',
                className: 'btn btn-outline btn-xs',
                onClick: (e) => {
                  e.preventDefault();
                  copyText(entry.targetUrl, 'Copied API URL');
                }
              }, 'Copy URL'),
              el('button', {
                type: 'button',
                className: 'btn btn-outline btn-xs',
                onClick: (e) => {
                  e.preventDefault();
                  copyText(jsonString, 'Copied JSON payload');
                }
              }, 'Copy JSON')
            ])
          ]),
          el('pre', { className: 'inspector-json' }, el('code', {}, jsonString))
        ])
      );
    }

    container.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     Settings <dialog> Management
     ------------------------------------------------------------------------ */

  function getSelectedDialogSettings() {
    const checked = document.querySelector('input[name="proxyMode"]:checked');
    return {
      proxyMode: checked ? checked.value : 'direct',
      customUrl: $('settings-custom-url').value.trim(),
      apiKey: $('settings-api-key').value.trim()
    };
  }

  function syncDialogFromSettings(cfg) {
    const radio = document.querySelector(`input[name="proxyMode"][value="${cfg.proxyMode}"]`);
    if (radio) radio.checked = true;
    $('settings-custom-url').value = cfg.customUrl || '';
    $('settings-api-key').value = cfg.apiKey || '';
    $('custom-proxy-field').hidden = cfg.proxyMode !== 'custom';
    $('settings-test-result').textContent = '';
  }

  function openSettingsDialog() {
    syncDialogFromSettings(api.settings);
    const dialog = $('settings-dialog');
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeSettingsDialog() {
    const dialog = $('settings-dialog');
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }

  function initSettingsDialog() {
    const dialog = $('settings-dialog');

    $('open-settings-btn').addEventListener('click', openSettingsDialog);
    $('global-alert-settings-btn').addEventListener('click', openSettingsDialog);
    $('settings-close-btn').addEventListener('click', closeSettingsDialog);
    $('settings-cancel-btn').addEventListener('click', closeSettingsDialog);

    // Fallback backdrop light-dismiss for browsers without <dialog closedby="any">
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) {
        closeSettingsDialog();
      }
    });

    const radios = document.querySelectorAll('input[name="proxyMode"]');
    for (const radio of radios) {
      radio.addEventListener('change', () => {
        $('custom-proxy-field').hidden = radio.value !== 'custom' || !radio.checked;
      });
    }

    $('settings-reset-btn').addEventListener('click', () => {
      syncDialogFromSettings({ proxyMode: 'direct', customUrl: '', apiKey: '' });
    });

    $('settings-test-btn').addEventListener('click', async () => {
      const testBtn = $('settings-test-btn');
      const out = $('settings-test-result');
      const draft = getSelectedDialogSettings();

      if (draft.proxyMode === 'custom' && !draft.customUrl) {
        out.textContent = 'Enter a Custom Proxy URL first.';
        return;
      }

      testBtn.disabled = true;
      out.textContent = 'Testing /v1/leaderboard/ranked…';
      try {
        const res = await api.testConnection(draft);
        out.textContent = `✓ Connected! Loaded ${res.count} ranked entries.`;
      } catch (err) {
        out.textContent = `✕ Failed: ${err.message || 'Connection blocked'}`;
      } finally {
        testBtn.disabled = false;
      }
    });

    $('settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const next = getSelectedDialogSettings();
      api.saveSettings(next);
      updateConnectionIndicator();
      closeSettingsDialog();
      hideGlobalError();
      showToast(next.proxyMode === 'direct' ? 'Using direct Brawlhalla API' : `Saved CORS proxy (${next.proxyMode})`);
      handleRouteChange(true);
    });
  }

  /* ------------------------------------------------------------------------
     Event Wiring & Startup
     ------------------------------------------------------------------------ */

  function initEvents() {
    // Header Quick ID lookup
    $('quick-lookup-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const type = $('quick-lookup-type').value;
      const id = $('quick-lookup-id').value.trim();
      if (!/^\d+$/.test(id)) return;
      window.location.hash = type === 'guild' ? `#guild=${id}` : `#player=${id}`;
      $('quick-lookup-id').value = '';
    });

    // Clear recent lookups
    $('clear-recent-btn').addEventListener('click', () => {
      state.recentItems = [];
      saveJsonStorage(RECENT_STORAGE_KEY, []);
      renderHistoryBar();
    });

    // Global alert retry & dismiss
    $('global-alert-retry-btn').addEventListener('click', () => {
      hideGlobalError();
      handleRouteChange(true);
    });
    $('global-alert-dismiss-btn').addEventListener('click', hideGlobalError);

    // Rankings search form
    $('rankings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const next = {
        game_mode: $('rankings-mode').value,
        region: $('rankings-region').value,
        order_by: $('rankings-orderby').value,
        search: $('rankings-search').value.trim(),
        page: 1
      };
      const targetHash = buildRankingsHash(next);
      if (window.location.hash === targetHash) {
        loadRankings(next, true);
      } else {
        window.location.hash = targetHash;
      }
    });

    $('rankings-reset-btn').addEventListener('click', () => {
      const defaults = { game_mode: '1v1', region: 'ALL', order_by: 'rating', search: '', page: 1 };
      syncRankingsFormInputs(defaults);
      window.location.hash = '#rankings';
    });

    const changePage = (delta) => {
      const targetPage = Math.min(
        state.rankingsTotalPages,
        Math.max(1, state.rankingsParams.page + delta)
      );
      if (targetPage === state.rankingsParams.page) return;
      window.location.hash = buildRankingsHash({ ...state.rankingsParams, page: targetPage });
    };

    $('rankings-prev-btn').addEventListener('click', () => changePage(-1));
    $('rankings-next-btn').addEventListener('click', () => changePage(1));
    $('rankings-prev-btn-bottom').addEventListener('click', () => changePage(-1));
    $('rankings-next-btn-bottom').addEventListener('click', () => changePage(1));

    $('rankings-page-input').addEventListener('change', () => {
      const val = Math.min(
        state.rankingsTotalPages,
        Math.max(1, Number($('rankings-page-input').value) || 1)
      );
      window.location.hash = buildRankingsHash({ ...state.rankingsParams, page: val });
    });

    // Player direct lookup form (empty state)
    $('player-direct-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('player-direct-input').value.trim();
      if (/^\d+$/.test(id)) {
        window.location.hash = `#player=${id}`;
      }
    });

    // Player profile actions
    $('player-copy-id-btn').addEventListener('click', () => {
      if (state.playerId) copyText(state.playerId, 'Copied Brawlhalla ID');
    });

    $('player-bookmark-btn').addEventListener('click', () => {
      if (state.playerId) {
        toggleBookmark('player', state.playerId, state.playerStats && state.playerStats.name);
      }
    });

    $('player-mode-switcher').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn[data-mode]');
      if (!btn || !state.playerId) return;
      const nextMode = btn.dataset.mode;
      window.location.hash = `#player=${state.playerId}&mode=${nextMode}`;
    });

    $('legends-filter-input').addEventListener('input', renderLegendsTable);
    $('legends-weapon-filter').addEventListener('change', renderLegendsTable);
    $('teams-filter-input').addEventListener('input', renderPlayerTeamsTable);

    // Guild lookup & actions
    $('guild-lookup-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('guild-lookup-input').value.trim();
      if (/^\d+$/.test(id)) {
        const targetHash = `#guild=${id}`;
        if (window.location.hash === targetHash) {
          loadGuildView(id, true);
        } else {
          window.location.hash = targetHash;
        }
      }
    });

    $('guild-copy-id-btn').addEventListener('click', () => {
      if (state.guildId) copyText(state.guildId, 'Copied Guild ID');
    });

    $('guild-bookmark-btn').addEventListener('click', () => {
      if (state.guildId) {
        toggleBookmark('guild', state.guildId, state.guildInfo && state.guildInfo.guild_name);
      }
    });

    $('guild-member-filter').addEventListener('input', renderGuildMembersTable);

    // Raw API inspector
    api.onLogsChanged(renderApiInspector);
    $('inspector-clear-btn').addEventListener('click', () => api.clearLogs());

    // Hash routing listener
    window.addEventListener('hashchange', () => handleRouteChange(false));
  }

  function bootstrap() {
    initTheme();
    updateConnectionIndicator();
    renderHistoryBar();
    initSortButtons();
    initSettingsDialog();
    initEvents();
    handleRouteChange(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
