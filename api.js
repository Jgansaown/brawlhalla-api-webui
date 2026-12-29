/* ==========================================================================
   Brawlhalla API v1 Client & Schema Normalizer (api.js)
   Zero-dependency browser client for https://api.brawlhalla.com/v1
   ========================================================================== */
(function (global) {
  'use strict';

  const BASE_API_URL = 'https://api.brawlhalla.com/v1';
  const SETTINGS_STORAGE_KEY = 'bh_webui_api_settings_v1';
  const LEGENDS_CACHE_KEY = 'bh_webui_legends_cache_v1';
  const MAX_LOG_ENTRIES = 20;

  const PROXY_PRESETS = {
    direct: '',
    corsproxy: 'https://corsproxy.io/?url={url}',
    allorigins: 'https://api.allorigins.win/raw?url={url}'
  };

  // Built-in legend fallback dictionary so legend_id -> name/weapons works
  // immediately even if /v1/legends is rate-limited or still loading.
  const FALLBACK_LEGENDS = {
    3: { name: 'Bödvar', weapon_one: 'Hammer', weapon_two: 'Sword' },
    4: { name: 'Cassidy', weapon_one: 'Blasters', weapon_two: 'Hammer' },
    5: { name: 'Orion', weapon_one: 'Rocket Lance', weapon_two: 'Spear' },
    6: { name: 'Lord Vraxx', weapon_one: 'Rocket Lance', weapon_two: 'Blasters' },
    7: { name: 'Gnash', weapon_one: 'Hammer', weapon_two: 'Spear' },
    8: { name: 'Queen Nai', weapon_one: 'Spear', weapon_two: 'Katars' },
    9: { name: 'Hattori', weapon_one: 'Sword', weapon_two: 'Spear' },
    10: { name: 'Sir Roland', weapon_one: 'Rocket Lance', weapon_two: 'Sword' },
    11: { name: 'Scarlet', weapon_one: 'Hammer', weapon_two: 'Rocket Lance' },
    12: { name: 'Thatch', weapon_one: 'Sword', weapon_two: 'Blasters' },
    13: { name: 'Ada', weapon_one: 'Blasters', weapon_two: 'Spear' },
    14: { name: 'Sentinel', weapon_one: 'Hammer', weapon_two: 'Katars' },
    15: { name: 'Lucien', weapon_one: 'Katars', weapon_two: 'Blasters' },
    16: { name: 'Teros', weapon_one: 'Axe', weapon_two: 'Hammer' },
    18: { name: 'Brynn', weapon_one: 'Axe', weapon_two: 'Spear' },
    19: { name: 'Asuri', weapon_one: 'Katars', weapon_two: 'Sword' },
    20: { name: 'Barraza', weapon_one: 'Axe', weapon_two: 'Blasters' },
    21: { name: 'Ember', weapon_one: 'Bow', weapon_two: 'Katars' },
    22: { name: 'Azoth', weapon_one: 'Bow', weapon_two: 'Axe' },
    23: { name: 'Koji', weapon_one: 'Bow', weapon_two: 'Sword' },
    24: { name: 'Ulgrim', weapon_one: 'Axe', weapon_two: 'Rocket Lance' },
    25: { name: 'Diana', weapon_one: 'Bow', weapon_two: 'Blasters' },
    26: { name: 'Jhala', weapon_one: 'Axe', weapon_two: 'Sword' },
    28: { name: 'Kor', weapon_one: 'Gauntlets', weapon_two: 'Hammer' },
    29: { name: 'Wu Shang', weapon_one: 'Gauntlets', weapon_two: 'Spear' },
    30: { name: 'Val', weapon_one: 'Gauntlets', weapon_two: 'Sword' },
    31: { name: 'Ragnir', weapon_one: 'Katars', weapon_two: 'Axe' },
    32: { name: 'Cross', weapon_one: 'Blasters', weapon_two: 'Gauntlets' },
    33: { name: 'Mirage', weapon_one: 'Scythe', weapon_two: 'Spear' },
    34: { name: 'Nix', weapon_one: 'Scythe', weapon_two: 'Blasters' },
    35: { name: 'Mordex', weapon_one: 'Scythe', weapon_two: 'Gauntlets' },
    36: { name: 'Yumiko', weapon_one: 'Bow', weapon_two: 'Hammer' },
    37: { name: 'Artemis', weapon_one: 'Rocket Lance', weapon_two: 'Scythe' },
    38: { name: 'Caspian', weapon_one: 'Gauntlets', weapon_two: 'Katars' },
    39: { name: 'Sidra', weapon_one: 'Cannon', weapon_two: 'Sword' },
    40: { name: 'Xull', weapon_one: 'Cannon', weapon_two: 'Axe' },
    41: { name: 'Kaya', weapon_one: 'Spear', weapon_two: 'Bow' },
    42: { name: 'Isaiah', weapon_one: 'Cannon', weapon_two: 'Blasters' },
    43: { name: 'Jiro', weapon_one: 'Sword', weapon_two: 'Scythe' },
    44: { name: 'Lin Fei', weapon_one: 'Katars', weapon_two: 'Cannon' },
    45: { name: 'Zariel', weapon_one: 'Gauntlets', weapon_two: 'Bow' },
    46: { name: 'Rayman', weapon_one: 'Gauntlets', weapon_two: 'Axe' },
    47: { name: 'Dusk', weapon_one: 'Spear', weapon_two: 'Orb' },
    48: { name: 'Fait', weapon_one: 'Scythe', weapon_two: 'Orb' },
    49: { name: 'Thor', weapon_one: 'Hammer', weapon_two: 'Orb' },
    50: { name: 'Petra', weapon_one: 'Gauntlets', weapon_two: 'Orb' },
    51: { name: 'Vector', weapon_one: 'Rocket Lance', weapon_two: 'Bow' },
    52: { name: 'Volkov', weapon_one: 'Axe', weapon_two: 'Scythe' },
    53: { name: 'Onyx', weapon_one: 'Gauntlets', weapon_two: 'Cannon' },
    54: { name: 'Jaeyun', weapon_one: 'Sword', weapon_two: 'Greatsword' },
    55: { name: 'Mako', weapon_one: 'Katars', weapon_two: 'Greatsword' },
    56: { name: 'Magyar', weapon_one: 'Hammer', weapon_two: 'Greatsword' },
    57: { name: 'Reno', weapon_one: 'Blasters', weapon_two: 'Orb' },
    58: { name: 'Munin', weapon_one: 'Bow', weapon_two: 'Scythe' },
    59: { name: 'Arcadia', weapon_one: 'Spear', weapon_two: 'Greatsword' },
    60: { name: 'Ezio', weapon_one: 'Sword', weapon_two: 'Orb' },
    61: { name: 'Tezca', weapon_one: 'Battle Boots', weapon_two: 'Gauntlets' },
    62: { name: 'Thea', weapon_one: 'Battle Boots', weapon_two: 'Rocket Lance' },
    63: { name: 'Red Raptor', weapon_one: 'Battle Boots', weapon_two: 'Orb' },
    64: { name: 'Loki', weapon_one: 'Katars', weapon_two: 'Scythe' },
    65: { name: 'Seven', weapon_one: 'Spear', weapon_two: 'Cannon' },
    66: { name: 'Vivi', weapon_one: 'Battle Boots', weapon_two: 'Blasters' },
    67: { name: 'Imugi', weapon_one: 'Axe', weapon_two: 'Greatsword' },
    68: { name: 'King Zuva', weapon_one: 'Hammer', weapon_two: 'Battle Boots' },
    69: { name: 'Priya', weapon_one: 'Chakram', weapon_two: 'Sword' },
    70: { name: 'Ransom', weapon_one: 'Chakram', weapon_two: 'Bow' },
    71: { name: 'Lady Vera', weapon_one: 'Chakram', weapon_two: 'Scythe' },
    72: { name: 'Rupture', weapon_one: 'Katars', weapon_two: 'Rocket Lance' },
    73: { name: 'Aurus', weapon_one: 'Chakram', weapon_two: 'Spear' },
    74: { name: 'Qinghua & Baobao', weapon_one: 'Cannon', weapon_two: 'Orb' },
    75: { name: 'Morgwyn', weapon_one: 'Greatsword', weapon_two: 'Gauntlets' }
  };

  class BrawlhallaApiError extends Error {
    constructor(message, options = {}) {
      super(message);
      this.name = 'BrawlhallaApiError';
      this.kind = options.kind || 'unknown';
      this.status = options.status || 0;
      this.targetUrl = options.targetUrl || '';
      this.fetchUrl = options.fetchUrl || '';
      this.details = options.details || null;
    }
  }

  function toTitleWeapon(raw) {
    if (!raw) return '';
    const map = {
      pistol: 'Blasters',
      rocketlance: 'Rocket Lance',
      lance: 'Rocket Lance',
      fist: 'Gauntlets',
      katar: 'Katars',
      greatsword: 'Greatsword',
      boots: 'Battle Boots',
      battleboots: 'Battle Boots'
    };
    const key = String(raw).toLowerCase().replace(/[\s_-]+/g, '');
    if (map[key]) return map[key];
    return String(raw)
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  function calcWinrate(wins, games) {
    const g = Number(games) || 0;
    const w = Number(wins) || 0;
    return g > 0 ? (w / g) * 100 : 0;
  }

  function extractPlayersFromEntry(row) {
    const list = [];

    if (Array.isArray(row.players) && row.players.length > 0) {
      for (const p of row.players) {
        if (!p) continue;
        const pid = p.brawlhalla_id ?? p.id ?? null;
        list.push({
          brawlhalla_id: pid,
          name: p.username ?? p.name ?? p.player_name ?? `Player #${pid || '?'}`
        });
      }
      return list;
    }

    if (Array.isArray(row.team_members) && row.team_members.length > 0) {
      for (const p of row.team_members) {
        if (!p) continue;
        const pid = p.brawlhalla_id ?? p.id ?? null;
        list.push({
          brawlhalla_id: pid,
          name: p.username ?? p.name ?? p.player_name ?? `Player #${pid || '?'}`
        });
      }
      return list;
    }

    const splitNames = typeof row.teamname === 'string' && row.teamname.includes('+')
      ? row.teamname.split('+').map((s) => s.trim())
      : [];

    const slots = [
      ['brawlhalla_id_one', 'username_one', 'name_one', 0],
      ['brawlhalla_id_two', 'username_two', 'name_two', 1],
      ['brawlhalla_id_three', 'username_three', 'name_three', 2]
    ];

    let matchedTeamSlot = false;
    for (const [idKey, usernameKey, nameKey, idx] of slots) {
      if (row[idKey] != null && row[idKey] !== 0) {
        matchedTeamSlot = true;
        list.push({
          brawlhalla_id: row[idKey],
          name: row[usernameKey] || row[nameKey] || splitNames[idx] || `Player #${row[idKey]}`
        });
      }
    }
    if (matchedTeamSlot) return list;

    const singleId = row.brawlhalla_id ?? row.id ?? null;
    if (singleId != null) {
      list.push({
        brawlhalla_id: singleId,
        name: row.username || row.name || row.teamname || `Player #${singleId}`
      });
    }

    return list;
  }

  function normalizeRankings(raw, gameMode) {
    const rawList = Array.isArray(raw)
      ? raw
      : Array.isArray(raw && raw.rankings)
        ? raw.rankings
        : Array.isArray(raw && raw.data)
          ? raw.data
          : [];

    const totalPages = (raw && Number(raw.total_pages))
      ? Number(raw.total_pages)
      : (rawList.length > 0 ? 1000 : 1);

    const rankings = rawList.map((row, index) => {
      const wins = Number(row.wins) || 0;
      const hasLosses = row.losses !== undefined && row.losses !== null;
      const losses = hasLosses
        ? Math.max(0, Number(row.losses) || 0)
        : Math.max(0, (Number(row.games) || 0) - wins);
      const games = Number(row.games) || (wins + losses);
      const players = extractPlayersFromEntry(row);

      return {
        rank: row.rank ?? row.global_rank ?? index + 1,
        global_rank: row.global_rank ?? null,
        region_rank: row.region_rank ?? null,
        teamname: row.teamname || null,
        display_name: row.teamname || row.username || row.name || (players.length > 0 ? players.map((p) => p.name).join(' + ') : 'Unknown'),
        players,
        region: row.region || '—',
        tier: row.tier || 'Unranked',
        rating: Number(row.rating) || 0,
        peak_rating: Number(row.peak_rating ?? row.best_rating) || 0,
        games,
        wins,
        losses,
        winrate: calcWinrate(wins, games),
        game_mode: gameMode
      };
    });

    return { rankings, total_pages: totalPages };
  }

  function normalizePlayerTeams(raw) {
    let items = [];
    if (Array.isArray(raw)) {
      items = raw;
    } else if (raw && Array.isArray(raw.teams)) {
      items = raw.teams;
    } else if (raw && raw.teams && typeof raw.teams === 'object') {
      for (const list of Object.values(raw.teams)) {
        if (Array.isArray(list)) {
          items.push(...list);
        }
      }
    } else if (raw && typeof raw === 'object' && (raw.teamname || raw.brawlhalla_id_one || raw.team_members)) {
      items = [raw];
    }

    return items.map((team) => {
      const wins = Number(team.wins) || 0;
      const hasLosses = team.losses !== undefined && team.losses !== null;
      const losses = hasLosses
        ? Math.max(0, Number(team.losses) || 0)
        : Math.max(0, (Number(team.games) || 0) - wins);
      const games = Number(team.games) || (wins + losses);
      const members = extractPlayersFromEntry(team);
      return {
        teamname: team.teamname || members.map((m) => m.name).join(' + ') || 'Unnamed Team',
        members,
        region: team.region || '—',
        global_rank: team.global_rank ?? null,
        tier: team.tier || 'Unranked',
        rating: Number(team.rating) || 0,
        peak_rating: Number(team.peak_rating ?? team.best_rating) || 0,
        games,
        wins,
        losses,
        winrate: calcWinrate(wins, games)
      };
    });
  }

  function normalizePlayerGuild(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const g = raw.guild && typeof raw.guild === 'object' ? raw.guild : raw;
    const guildId = g.guild_id ?? g.clan_id ?? raw.guild_id ?? raw.clan_id;
    if (!guildId) return null;

    const memberInfo = g.guild_member && typeof g.guild_member === 'object'
      ? g.guild_member
      : (raw.guild_member && typeof raw.guild_member === 'object' ? raw.guild_member : g);

    const rawXp = memberInfo.personal_xp ?? memberInfo.xp ?? g.personal_xp ?? g.guild_xp;
    const rawPts = memberInfo.personal_points ?? memberInfo.guild_points ?? memberInfo.points ?? g.personal_points;

    return {
      guild_id: guildId,
      guild_name: g.guild_name ?? g.clan_name ?? raw.guild_name ?? `Guild #${guildId}`,
      guild_lfg: Boolean(g.guild_lfg ?? raw.guild_lfg),
      rank: memberInfo.rank || g.rank || null,
      join_date: memberInfo.join_date ? Number(memberInfo.join_date) : null,
      xp: rawXp != null ? Number(rawXp) : null,
      xp_this_week: memberInfo.personal_xp_this_week != null ? Number(memberInfo.personal_xp_this_week) : null,
      guild_points: rawPts != null ? Number(rawPts) : null
    };
  }

  function normalizeGuildMembers(raw) {
    const container = raw && raw.guild && typeof raw.guild === 'object' ? raw.guild : raw;
    const rawList = Array.isArray(container)
      ? container
      : Array.isArray(container && container.guild_members)
        ? container.guild_members
        : Array.isArray(container && container.members)
          ? container.members
          : Array.isArray(container && container.member)
            ? container.member
            : Array.isArray(container && container.clan)
              ? container.clan
              : [];

    const meta = (!Array.isArray(container) && container && typeof container === 'object')
      ? {
          guild_id: container.guild_id ?? container.clan_id ?? null,
          guild_name: container.guild_name ?? container.clan_name ?? null,
          guild_create_date: container.guild_create_date ?? container.clan_create_date ?? null,
          xp: container.xp ?? container.guild_xp ?? container.clan_xp ?? null,
          level: container.level ?? container.guild_level ?? null
        }
      : null;

    const members = rawList.map((m) => ({
      brawlhalla_id: m.brawlhalla_id ?? m.id,
      name: m.username || m.name || `Player #${m.brawlhalla_id ?? m.id}`,
      rank: m.rank || 'Member',
      join_date: m.join_date ? Number(m.join_date) : 0,
      xp: Number(m.personal_xp ?? m.xp) || 0,
      guild_points: Number(m.personal_points ?? m.guild_points ?? m.points) || 0
    }));

    return { meta, members };
  }

  function buildLegendMap(rawArray) {
    const map = {};
    for (const [idStr, info] of Object.entries(FALLBACK_LEGENDS)) {
      const id = Number(idStr);
      map[id] = {
        legend_id: id,
        name: info.name,
        aka: '',
        weapon_one: info.weapon_one,
        weapon_two: info.weapon_two
      };
    }

    const list = Array.isArray(rawArray)
      ? rawArray
      : Array.isArray(rawArray && rawArray.legends)
        ? rawArray.legends
        : [];

    for (const item of list) {
      if (!item || item.legend_id == null) continue;
      const id = Number(item.legend_id);
      const fallback = map[id] || {};
      map[id] = {
        legend_id: id,
        name: item.bio_name || item.biography_name || item.legend_name_key || fallback.name || `Legend #${id}`,
        aka: item.bio_aka || item.biography_aka || '',
        weapon_one: toTitleWeapon(item.weapon_one) || fallback.weapon_one || '',
        weapon_two: toTitleWeapon(item.weapon_two) || fallback.weapon_two || '',
        strength: item.strength ?? null,
        dexterity: item.dexterity ?? null,
        defense: item.defense ?? null,
        speed: item.speed ?? null
      };
    }

    return map;
  }

  class BrawlhallaApiClient {
    constructor() {
      this.settings = this.loadSettings();
      this.logs = [];
      this.logListeners = [];
      this.legendsMapCache = null;
      this.legendsInFlight = null;
    }

    loadSettings() {
      const defaults = {
        proxyMode: 'direct',
        customUrl: '',
        apiKey: ''
      };
      try {
        const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (!stored) return defaults;
        const parsed = JSON.parse(stored);
        return {
          proxyMode: ['direct', 'corsproxy', 'allorigins', 'custom'].includes(parsed.proxyMode)
            ? parsed.proxyMode
            : 'direct',
          customUrl: typeof parsed.customUrl === 'string' ? parsed.customUrl.trim() : '',
          apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : ''
        };
      } catch (_err) {
        return defaults;
      }
    }

    saveSettings(nextSettings) {
      this.settings = {
        proxyMode: nextSettings.proxyMode || 'direct',
        customUrl: (nextSettings.customUrl || '').trim(),
        apiKey: (nextSettings.apiKey || '').trim()
      };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
      } catch (_err) {
        // Ignore storage quota errors in private browsing
      }
      return this.settings;
    }

    isUsingProxy() {
      return this.settings.proxyMode !== 'direct';
    }

    onLogsChanged(listener) {
      this.logListeners.push(listener);
    }

    notifyLogs() {
      for (const fn of this.logListeners) {
        try {
          fn(this.logs);
        } catch (_err) {
          // Ignore listener errors
        }
      }
    }

    clearLogs() {
      this.logs = [];
      this.notifyLogs();
    }

    recordLog(entry) {
      this.logs.unshift(entry);
      if (this.logs.length > MAX_LOG_ENTRIES) {
        this.logs.length = MAX_LOG_ENTRIES;
      }
      this.notifyLogs();
    }

    buildUrls(path, params = {}, overrideSettings = null) {
      const cfg = overrideSettings || this.settings;
      const cleanPath = path.startsWith('/') ? path : `/${path}`;
      const url = new URL(`${BASE_API_URL}${cleanPath}`);

      for (const [key, val] of Object.entries(params)) {
        if (val !== undefined && val !== null && String(val) !== '') {
          url.searchParams.set(key, String(val));
        }
      }

      if (cfg.apiKey) {
        url.searchParams.set('api_key', cfg.apiKey);
      }

      const targetUrl = url.toString();
      let fetchUrl = targetUrl;

      if (cfg.proxyMode === 'corsproxy' || cfg.proxyMode === 'allorigins') {
        fetchUrl = PROXY_PRESETS[cfg.proxyMode].replace('{url}', encodeURIComponent(targetUrl));
      } else if (cfg.proxyMode === 'custom' && cfg.customUrl) {
        const tmpl = cfg.customUrl;
        if (tmpl.includes('{url}')) {
          fetchUrl = tmpl.replace('{url}', encodeURIComponent(targetUrl));
        } else if (tmpl.endsWith('?') || tmpl.endsWith('=')) {
          fetchUrl = `${tmpl}${encodeURIComponent(targetUrl)}`;
        } else {
          const base = tmpl.replace(/\/+$/, '');
          fetchUrl = targetUrl.replace(BASE_API_URL, base);
        }
      }

      return { targetUrl, fetchUrl };
    }

    async request(path, params = {}, options = {}) {
      const { signal, overrideSettings } = options;
      const { targetUrl, fetchUrl } = this.buildUrls(path, params, overrideSettings);
      const startedAt = performance.now();

      let response;
      try {
        response = await fetch(fetchUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal
        });
      } catch (err) {
        if (err && err.name === 'AbortError') {
          throw err;
        }
        const durationMs = Math.round(performance.now() - startedAt);
        const apiErr = new BrawlhallaApiError(
          'Browser request was blocked (likely CORS) or network is unreachable.',
          {
            kind: 'cors_or_network',
            status: 0,
            targetUrl,
            fetchUrl
          }
        );
        this.recordLog({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          endpoint: path,
          targetUrl,
          fetchUrl,
          ok: false,
          status: 'CORS / NET',
          durationMs,
          timestamp: new Date().toLocaleTimeString(),
          payload: { error: apiErr.message, hint: 'Open API / CORS settings to enable a CORS proxy if direct browser requests are blocked.' }
        });
        throw apiErr;
      }

      const durationMs = Math.round(performance.now() - startedAt);
      const rawText = await response.text();
      let parsed = null;

      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch (_parseErr) {
          if (response.ok) {
            const err = new BrawlhallaApiError('Received non-JSON response from endpoint or proxy.', {
              kind: 'parse_error',
              status: response.status,
              targetUrl,
              fetchUrl
            });
            this.recordLog({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              endpoint: path,
              targetUrl,
              fetchUrl,
              ok: false,
              status: response.status,
              durationMs,
              timestamp: new Date().toLocaleTimeString(),
              payload: { rawSnippet: rawText.slice(0, 500) }
            });
            throw err;
          }
        }
      }

      this.recordLog({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        endpoint: path,
        targetUrl,
        fetchUrl,
        ok: response.ok,
        status: response.status,
        durationMs,
        timestamp: new Date().toLocaleTimeString(),
        payload: parsed ?? { statusText: response.statusText }
      });

      if (!response.ok) {
        const apiMsg = (parsed && (parsed.error && (parsed.error.message || parsed.error))) ||
          (parsed && parsed.message) ||
          `HTTP ${response.status} ${response.statusText || ''}`.trim();

        let kind = 'http_error';
        if (response.status === 404) kind = 'not_found';
        else if (response.status === 429) kind = 'rate_limit';

        throw new BrawlhallaApiError(String(apiMsg), {
          kind,
          status: response.status,
          targetUrl,
          fetchUrl,
          details: parsed
        });
      }

      // Handle API-level error payloads returned with HTTP 200
      if (parsed && parsed.error && !Array.isArray(parsed)) {
        const msg = parsed.error.message || String(parsed.error);
        const code = Number(parsed.error.code) || 400;
        throw new BrawlhallaApiError(msg, {
          kind: code === 404 ? 'not_found' : 'http_error',
          status: code,
          targetUrl,
          fetchUrl,
          details: parsed
        });
      }

      return parsed;
    }

    async getRankings({ game_mode = '1v1', region = 'ALL', page = 1, search = '', order_by = 'rating' } = {}, signal) {
      const params = {
        game_mode,
        region,
        page: Math.max(1, Number(page) || 1),
        order_by
      };
      if (search && search.trim()) {
        params.search = search.trim();
      }
      const raw = await this.request('/leaderboard/ranked', params, { signal });
      return normalizeRankings(raw, game_mode);
    }

    async getPlayerStats({ brawlhalla_id, mode = 'all' }, signal) {
      return this.request('/player/stats', { brawlhalla_id, mode }, { signal });
    }

    async getPlayerTeams({ brawlhalla_id }, signal) {
      const raw = await this.request('/player/teams', { brawlhalla_id }, { signal });
      return normalizePlayerTeams(raw);
    }

    async getPlayerGuild({ brawlhalla_id }, signal) {
      const raw = await this.request('/player/guild', { brawlhalla_id }, { signal });
      return normalizePlayerGuild(raw);
    }

    async getGuildStats({ guild_id }, signal) {
      return this.request('/guild/stats', { guild_id }, { signal });
    }

    async getGuildMembers({ guild_id }, signal) {
      const raw = await this.request('/guild/members', { guild_id }, { signal });
      return normalizeGuildMembers(raw);
    }

    getFallbackLegendsMap() {
      return buildLegendMap([]);
    }

    async getLegendsMap(signal) {
      if (this.legendsMapCache) {
        return this.legendsMapCache;
      }

      try {
        const cached = sessionStorage.getItem(LEGENDS_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          this.legendsMapCache = buildLegendMap(parsed);
          return this.legendsMapCache;
        }
      } catch (_err) {
        // Ignore sessionStorage errors
      }

      if (!this.legendsInFlight) {
        this.legendsInFlight = this.request('/legends', {}, { signal })
          .then((raw) => {
            try {
              sessionStorage.setItem(LEGENDS_CACHE_KEY, JSON.stringify(raw));
            } catch (_err) {
              // Ignore quota errors
            }
            this.legendsMapCache = buildLegendMap(raw);
            return this.legendsMapCache;
          })
          .catch(() => {
            this.legendsMapCache = this.getFallbackLegendsMap();
            return this.legendsMapCache;
          })
          .finally(() => {
            this.legendsInFlight = null;
          });
      }

      return this.legendsInFlight;
    }

    async testConnection(draftSettings) {
      const raw = await this.request(
        '/leaderboard/ranked',
        { game_mode: '1v1', region: 'ALL', page: 1 },
        { overrideSettings: draftSettings }
      );
      const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.rankings) ? raw.rankings : []);
      return { ok: true, count: list.length };
    }
  }

  global.BrawlhallaAPI = {
    BrawlhallaApiClient,
    BrawlhallaApiError,
    calcWinrate
  };
})(window);
