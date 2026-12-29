# Brawlhalla API v1 WebUI

A zero-build, purely static browser web application (`index.html`, `styles.css`, `api.js`, `app.js`) for exploring the **[Brawlhalla Developer API v1](https://dev.brawlhalla.com/)**.

## Features

- **Ranked Leaderboard Search (`GET /v1/leaderboard/ranked`)**:
  - Auto-loads Top Rankings (`1v1` / `ALL`, Page 1) on startup.
  - Filter by `game_mode` (`1v1`, `2v2`, `3v3`), `region` (`ALL`, `US-E`, `US-W`, `EU`, `SEA`, `BRZ`, `AUS`, `JPN`, `SA`, `ME`), `order_by` (`rating`, `best_rating`, `wl_ratio`, `wins`, `games`), and player/team `search` query with full pagination.
  - Displays every player's **Brawlhalla ID** inline with one-click **Copy** and **View Stats** actions.
- **Direct ID Lookup & Saved Bookmarks**:
  - Jump directly to any `brawlhalla_id` or `guild_id` from the top bar.
  - Bookmark favorite players/guilds and revisit recent lookups stored in `localStorage`.
- **Rich Player Profile (`GET /v1/player/stats`, `/v1/player/teams`, `/v1/player/guild`, `/v1/legends`)**:
  - Switch `mode` between `all` (Lifetime), `ranked_1v1`, and `ranked_3v3`.
  - Account overview cards (Winrate, Elo & Peak Elo, Tier badges, Account Level & XP progress, KOs/Falls, Playtime, Gadget & Unarmed combat metrics).
  - Sortable and weapon-filterable **Legend Breakdown** table enriched with static Legend names and weapon pairs from `/v1/legends`.
  - Sortable **Ranked 2v2 Teams** table with clickable teammate links.
  - **Guild Membership** card linking straight into the Guild Roster view.
- **Guild Explorer (`GET /v1/guild/stats` & `/v1/guild/members`)**:
  - Inspect guild level, total XP, founding date, and a sortable/searchable member roster where clicking any member opens their Player Profile.
- **Raw API Request & JSON Inspector + Configurable CORS Proxy**:
  - Collapsible bottom drawer displaying exact request URLs, HTTP status codes, latencies, and formatted JSON responses.
  - Built-in **API / CORS Settings** dialog to switch between direct `https://api.brawlhalla.com/v1` requests and public or custom CORS proxies if your browser blocks cross-origin calls.

## Quick Start

Because this project uses plain HTML, CSS, and classic deferred JavaScript with zero build step, you can run it in two ways:

### Option 1: Local Static HTTP Server (Recommended)

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

### Option 2: Open Directly or Host Anywhere

You can open `index.html` directly in a browser or deploy the repository as-is to GitHub Pages, Cloudflare Pages, Netlify, or any static file host.

> **Note on Browser CORS:** Version 1 of the Brawlhalla Developer API (`https://api.brawlhalla.com/v1`) does not require an API key. If your browser blocks direct cross-origin responses due to CORS headers, click **API / CORS** in the top-right corner (or **Configure CORS Proxy** in the alert banner) to select a proxy preset or enter your own proxy URL template (`https://your-proxy.example/?url={url}`).
