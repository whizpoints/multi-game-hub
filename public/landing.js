// ── VECTOR SVG ICON ENGINE (REPLACES ALL EMOJIS FOR AAA ESPORTS AESTHETIC) ────────
const UI_ICONS = {
  swords: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/><path d="M14.5 6.5L18 3h3v3l-3.5 3.5"/><path d="M5 19l4-4"/></svg>`,
  trophy: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`,
  trophyLg: `<svg class="ui-icon-lg" viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`,
  crown: `<svg class="ui-icon-sm" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><circle cx="12" cy="19" r="1.5"/></svg>`,
  dice: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.5" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.5" fill="currentColor"/></svg>`,
  building: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M6 21V7l8-4v18"/><path d="M14 11h4v10"/></svg>`,
  flame: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  target: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
  shield: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  search: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  dossier: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
  star: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  diamond: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 18 3 22 9 12 22 2 9 6 3"/></svg>`,
  check: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  lightning: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  bot: `<svg class="ui-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16.01"/><line x1="16" y1="16" x2="16" y2="16.01"/></svg>`
};

function getTierSvg(tierName, isLarge = false) {
  const norm = String(tierName || '').toUpperCase();
  const cls = isLarge ? 'ui-tier-icon-lg' : 'ui-tier-icon';
  if (norm.includes('CONQUEROR')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/><circle cx="12" cy="12" r="3" fill="#ef4444"/></svg>`;
  }
  if (norm.includes('ACE')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="#f59e0b" stroke="#d97706" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  }
  if (norm.includes('CROWN')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="#a855f7" stroke="#7e22ce" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/><circle cx="12" cy="19" r="1.5"/></svg>`;
  }
  if (norm.includes('DIAMOND')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 18 3 22 9 12 22 2 9 6 3"/></svg>`;
  }
  if (norm.includes('PLATINUM')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
  }
  if (norm.includes('GOLD')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="#eab308" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`;
  }
  if (norm.includes('SILVER')) {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>`;
  }
  // Bronze Cadet
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="#b45309" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '&quot;');
}

let globalChampions = { ludoTop: [], monopolyTop: [] };
let activeWallTab = 'ludo';
let winratesChart = null;
let tiersChart = null;

document.addEventListener('DOMContentLoaded', () => {
  loadNetworkInfo();
  loadTopChampions();
  loadAnalytics();
  loadRecentMatches();
  handleHashScroll();
function handleHashScroll() {
  if (window.location.hash) {
    const el = document.querySelector(window.location.hash);
    if (el) {
      setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  }
}
window.addEventListener('hashchange', handleHashScroll);

  initAudioModal();

  document.addEventListener('click', (e) => {
    const clickable = e.target.closest('.nav-link, .modal-tab-btn, .modal-close-btn, .arena-card-btn, .copy-mini-btn, .filter-chip, .tab-btn');
    if (clickable && window.SoundFX && window.SoundFX.navClick) {
      window.SoundFX.navClick();
    }
  });
});

// ── LAN / WI-FI IP CARD ──────────────────────────────────────────
async function loadNetworkInfo() {
  const display = document.getElementById('hub-ip-display');
  const copyBtn = document.getElementById('copy-hub-ip-btn');
  if (!display) return;

  let hubUrl = window.location.origin;
  try {
    const res = await fetch('/api/server-info');
    if (res.ok) {
      const data = await res.json();
      if (data.primaryIp) {
        hubUrl = `http://${data.primaryIp}:${data.port || 3000}`;
      }
    }
  } catch (e) {
    console.warn('Could not fetch server-info', e);
  }

  display.textContent = hubUrl;

  if (copyBtn) {
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(hubUrl).then(() => {
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = orig; }, 2000);
      }).catch(() => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
      });
    };
  }
}

// ── WALL OF FAME (TOP 5 CHAMPIONS) ───────────────────────────────
async function loadTopChampions() {
  try {
    const res = await fetch('/api/top-champions');
    if (res.ok) {
      globalChampions = await res.json();
      renderWallOfFame();
    }
  } catch (err) {
    console.error('Failed to load champions:', err);
  }
}

function switchWallOfFameTab(tab) {
  if (window.SoundFX && window.SoundFX.navClick) window.SoundFX.navClick();
  activeWallTab = tab;
  document.getElementById('tab-ludo')?.classList.toggle('active', tab === 'ludo');
  document.getElementById('tab-monopoly')?.classList.toggle('active', tab === 'monopoly');
  renderWallOfFame();
}

function renderWallOfFame() {
  const podiumEl = document.getElementById('podium-container');
  const runnersEl = document.getElementById('runners-container');
  if (!podiumEl || !runnersEl) return;

  const list = (activeWallTab === 'ludo' ? globalChampions.ludoTop : globalChampions.monopolyTop) || [];
  
  if (list.length === 0) {
    podiumEl.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-dim); padding: 40px; font-weight: 700;">No ranked combatants yet. Enter the arena to claim rank #1!</div>';
    runnersEl.innerHTML = '';
    return;
  }

  const first = list[0];
  const second = list[1] || null;
  const third = list[2] || null;
  const fourth = list[3] || null;
  const fifth = list[4] || null;

  // Podium order: 2nd place (left), 1st place (center elevated), 3rd place (right)
  let podiumHtml = '';

  // 2nd Place
  if (second) {
    podiumHtml += createPodiumCardHtml(second, 2, 'rank-silver', 'podium-2');
  } else {
    podiumHtml += '<div class="podium-card podium-2" style="opacity: 0.45;"><div class="podium-rank-badge rank-silver">2</div><div class="podium-name">Empty Slot</div></div>';
  }

  // 1st Place (Center Grand Champion)
  if (first) {
    podiumHtml += createPodiumCardHtml(first, 1, 'rank-gold', 'podium-1');
  }

  // 3rd Place
  if (third) {
    podiumHtml += createPodiumCardHtml(third, 3, 'rank-bronze', 'podium-3');
  } else {
    podiumHtml += '<div class="podium-card podium-3" style="opacity: 0.45;"><div class="podium-rank-badge rank-bronze">3</div><div class="podium-name">Empty Slot</div></div>';
  }

  podiumEl.innerHTML = podiumHtml;

  // Runners up (4th & 5th)
  let runnersHtml = '';
  if (fourth) runnersHtml += createRunnerCardHtml(fourth, 4);
  if (fifth) runnersHtml += createRunnerCardHtml(fifth, 5);
  runnersEl.innerHTML = runnersHtml;
}

function createPodiumCardHtml(p, rank, rankClass, podiumClass) {
  const verifiedTag = p.verified ? `<span class="verified-pro-tag"><span class="verified-icon">${UI_ICONS.check}</span> VERIFIED PRO</span>` : '';
  const tierSvg = getTierSvg(p.tier || p.tierTitle);
  const tierBadge = `<span class="tier-badge ${p.tierClass}">${tierSvg} <span>${p.tier}</span></span>`;
  const safeName = escapeHtml(p.name);
  const attrName = escapeAttr(p.name);
  const crownSvg = rank === 1 ? `<span class="crown-rank-badge">${UI_ICONS.crown}</span>` : rank;
  
  return `
    <div class="podium-card ${podiumClass}">
      <div class="podium-shine-overlay"></div>
      <div class="podium-rank-badge ${rankClass}">${crownSvg}</div>
      <div class="podium-name">
        <span onclick="openPlayerProfile('${attrName}')" style="cursor: pointer; color: #0f172a; font-weight: 800; font-size: 1.35rem; text-decoration: none;">${safeName}</span>
      </div>
      <div style="display: flex; gap: 6px; justify-content: center; align-items: center; margin-bottom: 12px; flex-wrap: wrap;">
        ${tierBadge}
        ${verifiedTag}
      </div>
      <div class="podium-score">${Number(p.score).toLocaleString()} <span style="font-size: 0.75rem; color: #64748b; font-weight: 800;">RP</span></div>
      <div class="podium-stats">
        <span class="stat-podium-item">${UI_ICONS.trophy} <strong>${p.gamesWon}</strong> Wins</span>
        <span class="stat-dot">•</span>
        <span class="stat-podium-item">${UI_ICONS.target} <strong>${p.winRate}%</strong> WR</span>
        <span class="stat-dot">•</span>
        <span class="stat-podium-item">${UI_ICONS.swords} <strong>${p.kills || 0}</strong> Kills</span>
      </div>
      <button class="inspect-profile-btn" onclick="openPlayerProfile('${attrName}')">
        ${UI_ICONS.search}
        <span>Inspect Dossier</span>
      </button>
    </div>
  `;
}

function createRunnerCardHtml(p, rank) {
  const verifiedTag = p.verified ? `<span class="verified-pro-tag"><span class="verified-icon">${UI_ICONS.check}</span> VERIFIED PRO</span>` : '';
  const tierSvg = getTierSvg(p.tier || p.tierTitle);
  const tierBadge = `<span class="tier-badge ${p.tierClass}">${tierSvg} <span>${p.tier}</span></span>`;
  const safeName = escapeHtml(p.name);
  const attrName = escapeAttr(p.name);

  return `
    <div class="runner-card">
      <div class="runner-info">
        <span class="runner-rank">#${rank}</span>
        <div>
          <div style="font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 6px; font-size: 1.05rem;">
            <span onclick="openPlayerProfile('${attrName}')" style="cursor: pointer;">${safeName}</span>
            ${verifiedTag}
          </div>
          <div style="font-size: 0.75rem; color: #64748b; margin-top: 3px; font-weight: 600;">
            ${p.gamesWon} Wins • ${p.winRate}% Win Rate • ${Number(p.score).toLocaleString()} RP
          </div>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 8px;">
        ${tierBadge}
        <button class="copy-mini-btn" onclick="openPlayerProfile('${attrName}')">Intel</button>
      </div>
    </div>
  `;
}

// ── BATTLE ANALYTICS (CHART.JS) ──────────────────────────────────
async function loadAnalytics() {
  try {
    const res = await fetch('/api/analytics');
    if (!res.ok) return;
    const data = await res.json();

    renderWinratesChart(data.topRanked || []);
    renderTiersChart(data.tierCounts || {});
  } catch (err) {
    console.error('Failed to load analytics:', err);
  }
}

function renderWinratesChart(players) {
  const ctx = document.getElementById('chart-winrates');
  if (!ctx) return;

  if (winratesChart) winratesChart.destroy();

  const labels = players.map(p => p.name);
  const winrates = players.map(p => p.winRate);
  const scores = players.map(p => p.score);

  winratesChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Win Rate (%)',
          data: winrates,
          backgroundColor: 'rgba(37, 99, 235, 0.85)',
          borderColor: '#1d4ed8',
          borderWidth: 1.5,
          borderRadius: 8,
          barPercentage: 0.65
        },
        {
          label: 'Battle Score (RP / 20)',
          data: scores.map(s => Math.round(s / 20)),
          backgroundColor: 'rgba(16, 185, 129, 0.85)',
          borderColor: '#047857',
          borderWidth: 1.5,
          borderRadius: 8,
          barPercentage: 0.65
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: { color: '#0f172a', font: { family: 'Rajdhani', weight: 800, size: 12 }, padding: 16 }
        },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { family: 'Rajdhani', weight: 800, size: 13 },
          bodyFont: { family: 'Inter', size: 12 },
          padding: 10,
          cornerRadius: 8
        }
      },
      scales: {
        x: {
          ticks: { color: '#0f172a', font: { family: 'Rajdhani', weight: 800, size: 13 } },
          grid: { display: false }
        },
        y: {
          ticks: { color: '#475569', font: { family: 'Inter', size: 11 } },
          grid: { color: 'rgba(0,0,0,0.06)' }
        }
      }
    }
  });
}

function renderTiersChart(tierCounts) {
  const ctx = document.getElementById('chart-tiers');
  if (!ctx) return;

  if (tiersChart) tiersChart.destroy();

  const labels = ['Conqueror', 'Ace', 'Crown', 'Diamond', 'Platinum', 'Gold', 'Silver', 'Bronze'];
  const values = [
    tierCounts.CONQUEROR || 0,
    tierCounts.ACE || 0,
    tierCounts.CROWN || 0,
    tierCounts.DIAMOND || 0,
    tierCounts.PLATINUM || 0,
    tierCounts.GOLD || 0,
    tierCounts.SILVER || 0,
    tierCounts.BRONZE || 0
  ];

  tiersChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: values,
        backgroundColor: [
          '#ef4444',
          '#f59e0b',
          '#a855f7',
          '#0284c7',
          '#10b981',
          '#eab308',
          '#64748b',
          '#b45309'
        ],
        borderWidth: 3,
        borderColor: '#ffffff',
        hoverOffset: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'right',
          labels: { color: '#0f172a', font: { family: 'Rajdhani', weight: 800, size: 12 }, padding: 10 }
        },
        tooltip: {
          backgroundColor: '#0f172a',
          titleFont: { family: 'Rajdhani', weight: 800, size: 13 },
          bodyFont: { family: 'Inter', size: 12 },
          padding: 10,
          cornerRadius: 8
        }
      }
    }
  });
}

// ── RECENT MATCHES ───────────────────────────────────────────────
async function loadRecentMatches() {
  const container = document.getElementById('matches-list');
  if (!container) return;

  try {
    const res = await fetch('/api/matches');
    if (!res.ok) return;
    const matches = await res.json();

    if (matches.length === 0) {
      container.innerHTML = '<div style="text-align: center; color: var(--text-dim); padding: 40px; font-weight: 700;">No recorded battles yet. Start a match above!</div>';
      return;
    }

    container.innerHTML = '';
    matches.forEach(m => {
      const d = new Date(m.date);
      const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const isMonopoly = (m.gameType && m.gameType.toLowerCase() === 'monopoly');
      const gameSvg = isMonopoly ? UI_ICONS.building : UI_ICONS.dice;
      const gameLabel = isMonopoly ? 'Megacity Monopoly' : 'Ludo Royale';

      const streakBadge = (m.streak && m.streak > 1) 
        ? `<span class="streak-tag">${UI_ICONS.flame} ${m.streak} Streak</span>` 
        : '';

      const playerChips = (m.players || []).map(p => {
        const isWin = (p.name && m.winner_name && p.name.toLowerCase() === m.winner_name.toLowerCase());
        const winnerCrown = isWin ? `<span class="chip-crown">${UI_ICONS.crown}</span>` : '';
        return `<span class="player-chip ${isWin ? 'is-winner' : ''}">${winnerCrown}${escapeHtml(p.name || 'Player')}</span>`;
      }).join('');

      const item = document.createElement('div');
      item.className = 'match-item-card';
      item.innerHTML = `
        <div class="match-primary">
          <div class="match-type-icon" title="${gameLabel}">${gameSvg}</div>
          <div>
            <div class="match-winner-name">
              <span>Winner:</span>
              <span style="color: var(--cyan); cursor: pointer; font-weight: 800;" onclick="openPlayerProfile('${escapeAttr(m.winner_name || '')}')">${escapeHtml(m.winner_name || 'Draw')}</span>
              ${streakBadge}
            </div>
            <div style="font-size: 0.75rem; color: var(--text-dim); margin-top: 3px; font-weight: 600;">
              ${gameLabel} • ${dateStr}
            </div>
          </div>
        </div>
        <div class="match-roster">${playerChips}</div>
        <div>
          <button class="match-intel-btn" onclick="openMatchDetails(${m.id})">
            ${UI_ICONS.dossier}
            <span>View Intel</span>
          </button>
        </div>
      `;
      container.appendChild(item);
    });
  } catch (err) {
    console.error('Failed to load matches:', err);
    container.innerHTML = '<div style="text-align: center; color: #ef4444; padding: 30px;">Error loading battle history.</div>';
  }
}

// ── MATCH INTEL DOSSIER MODAL ────────────────────────────────────
async function openMatchDetails(matchId) {
  const modal = document.getElementById('match-modal');
  const content = document.getElementById('match-modal-content');
  if (!modal || !content) return;

  content.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--text-dim); font-weight: 700;">Loading match telemetry...</div>';
  modal.classList.add('active');

  try {
    const res = await fetch(`/api/matches/${matchId}`);
    if (!res.ok) throw new Error('Match not found');
    const m = await res.json();

    const d = new Date(m.date);
    const dateFormatted = d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const isMonopoly = (m.gameType && m.gameType.toLowerCase() === 'monopoly');
    const gameSvg = isMonopoly ? UI_ICONS.building : UI_ICONS.dice;

    const participantsList = (m.players || []).map((p, idx) => {
      const isWinner = (p.name && m.winner_name && p.name.toLowerCase() === m.winner_name.toLowerCase());
      return `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: ${isWinner ? 'rgba(245, 158, 11, 0.12)' : 'rgba(241, 245, 249, 0.85)'}; border: 1px solid ${isWinner ? 'rgba(245, 158, 11, 0.4)' : 'rgba(203, 213, 225, 0.8)'}; border-radius: 10px; margin-bottom: 8px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-weight: 900; color: ${isWinner ? '#b45309' : '#64748b'};">#${idx + 1}</span>
            <span style="font-weight: 800; color: #0f172a; cursor: pointer;" onclick="openPlayerProfile('${escapeAttr(p.name)}')">${escapeHtml(p.name)}</span>
            ${p.isBot ? '<span style="font-size: 0.65rem; background: rgba(168,85,247,0.15); color: #7c3aed; font-weight: 800; padding: 2px 6px; border-radius: 4px;">AI BOT</span>' : ''}
          </div>
          <span style="font-size: 0.8rem; font-weight: 800; color: ${isWinner ? '#b45309' : '#64748b'}; display: flex; align-items: center; gap: 4px;">
            ${isWinner ? `${UI_ICONS.crown} CROWNED WINNER` : 'DEFEATED'}
          </span>
        </div>
      `;
    }).join('');

    content.innerHTML = `
      <div style="border-bottom: 1px solid var(--border-subtle); padding-bottom: 16px; margin-bottom: 20px;">
        <span style="font-size: 0.72rem; letter-spacing: 2px; text-transform: uppercase; color: var(--blue); font-weight: 800;">OFFICIAL BATTLE REPORT • #${m.id}</span>
        <h2 style="font-family: var(--font-heading); font-size: 1.8rem; color: #0f172a; font-weight: 900; margin-top: 4px; display: flex; align-items: center; gap: 8px;">
          ${gameSvg}
          <span>${isMonopoly ? 'MEGACITY MONOPOLY MATCH' : 'LUDO ROYALE ENGAGEMENT'}</span>
        </h2>
        <div style="font-size: 0.82rem; color: #64748b; margin-top: 4px;">${dateFormatted}</div>
      </div>

      <div style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(254, 243, 199, 0.85)); border: 1.5px solid rgba(245, 158, 11, 0.5); border-radius: 14px; padding: 18px; margin-bottom: 24px; display: flex; align-items: center; gap: 16px;">
        <div style="display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 12px; background: rgba(245, 158, 11, 0.2);">${UI_ICONS.trophyLg}</div>
        <div>
          <div style="font-size: 0.75rem; letter-spacing: 1.5px; text-transform: uppercase; color: #b45309; font-weight: 800;">VICTORY DECREE</div>
          <div style="font-family: var(--font-heading); font-size: 1.6rem; font-weight: 900; color: #0f172a;">${escapeHtml(m.winner_name || 'Draw')}</div>
          <div style="font-size: 0.82rem; color: #475569; font-weight: 600;">Emerged victorious over ${(m.players || []).length} participating combatants.</div>
        </div>
      </div>

      <div style="margin-bottom: 20px;">
        <h3 style="font-family: var(--font-heading); font-size: 1.1rem; color: #0f172a; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 12px;">Participant Roster Breakdown</h3>
        ${participantsList}
      </div>

      <div style="text-align: right; margin-top: 24px;">
        <button class="inspect-profile-btn" style="width: auto; padding: 10px 24px;" onclick="closeMatchModal()">Close Dossier</button>
      </div>
    `;
  } catch (err) {
    content.innerHTML = '<div style="color: #ef4444; padding: 30px; text-align: center;">Could not load match dossier.</div>';
  }
}

function closeMatchModal() {
  document.getElementById('match-modal')?.classList.remove('active');
}

// ── PLAYER PROFILE DOSSIER MODAL ─────────────────────────────────
async function openPlayerProfile(playerName) {
  if (!playerName || playerName === 'Draw') return;
  const modal = document.getElementById('player-modal');
  const content = document.getElementById('player-modal-content');
  if (!modal || !content) return;

  content.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--text-dim); font-weight: 700;">Loading player dossier...</div>';
  modal.classList.add('active');

  try {
    const res = await fetch(`/api/player/${encodeURIComponent(playerName)}`);
    if (!res.ok) throw new Error('Player not found');
    const p = await res.json();

    const verifiedTag = p.verified ? `<span class="verified-pro-tag"><span class="verified-icon">${UI_ICONS.check}</span> VERIFIED PRO</span>` : '';
    const tierSvg = getTierSvg(p.tier || p.tierTitle);
    const tierBadge = `<span class="tier-badge ${p.tierClass}">${tierSvg} <span>${p.tierTitle}</span></span>`;

    const getBadgeSvg = (bId) => {
      if (bId === 'verified') return UI_ICONS.check;
      if (bId === 'mvp') return UI_ICONS.crown;
      if (bId === 'sniper') return UI_ICONS.target;
      if (bId === 'striker') return UI_ICONS.lightning;
      if (bId === 'veteran') return UI_ICONS.star;
      if (bId === 'ai') return UI_ICONS.bot;
      return UI_ICONS.shield;
    };

    const badgesList = (p.badges || []).map(b => `
      <span style="display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 8px; font-size: 0.72rem; font-weight: 800; background: ${b.color}1a; color: ${b.color}; border: 1.5px solid ${b.color}44;">
        <span>${getBadgeSvg(b.id)}</span>
        <span>${escapeHtml(b.label.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|\p{Extended_Pictographic}/gu, ''))}</span>
      </span>
    `).join('') || '<span style="color: var(--text-dim); font-size: 0.8rem;">No badges earned yet.</span>';

    const recentMatchesRows = (p.recentMatches || []).map(m => {
      const isWinner = m.winner_name && m.winner_name.toLowerCase() === p.name.toLowerCase();
      const isMonopoly = (m.gameType === 'Monopoly');
      const gameSvg = isMonopoly ? UI_ICONS.building : UI_ICONS.dice;

      return `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: rgba(241, 245, 249, 0.85); border: 1px solid rgba(226, 232, 240, 0.9); border-radius: 8px; margin-bottom: 6px; font-size: 0.82rem;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span>${gameSvg}</span>
            <span style="font-weight: 700; color: #0f172a;">${m.gameType || 'Ludo'}</span>
            <span style="color: #64748b;">#${m.id}</span>
          </div>
          <span style="font-weight: 800; color: ${isWinner ? '#b45309' : '#64748b'}; display: flex; align-items: center; gap: 4px;">
            ${isWinner ? `${UI_ICONS.crown} VICTORY` : 'PARTICIPANT'}
          </span>
        </div>
      `;
    }).join('') || '<div style="color: var(--text-dim); font-size: 0.8rem;">No recent matches logged yet.</div>';

    content.innerHTML = `
      <div class="dossier-header">
        <div class="dossier-avatar-ring" style="border-color: ${p.tierColor};">
          ${getTierSvg(p.tier || p.tierTitle, true)}
        </div>
        <div>
          <div class="dossier-name">
            <span>${escapeHtml(p.name)}</span>
            ${verifiedTag}
          </div>
          <div style="display: flex; gap: 8px; align-items: center; margin-top: 6px; flex-wrap: wrap;">
            ${tierBadge}
            <span style="font-size: 0.75rem; color: var(--text-dim); font-weight: 700;">Combatant ID #${p.playerId || p.id}</span>
          </div>
        </div>
      </div>

      <div class="dossier-stats-grid">
        <div class="dossier-stat-box">
          <div class="stat-label">Battle Rating</div>
          <div class="stat-num" style="color: var(--cyan);">${Number(p.score).toLocaleString()}</div>
        </div>
        <div class="dossier-stat-box">
          <div class="stat-label">Win Rate</div>
          <div class="stat-num" style="color: #10b981;">${p.winRate}%</div>
        </div>
        <div class="dossier-stat-box">
          <div class="stat-label">Victories</div>
          <div class="stat-num" style="color: #f59e0b;">${p.gamesWon}</div>
        </div>
        <div class="dossier-stat-box">
          <div class="stat-label">Matches</div>
          <div class="stat-num">${p.gamesPlayed}</div>
        </div>
      </div>

      <div style="margin-bottom: 24px;">
        <div class="stat-label" style="margin-bottom: 8px;">Earned Combat Badges</div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          ${badgesList}
        </div>
      </div>

      <div style="margin-bottom: 20px;">
        <div class="stat-label" style="margin-bottom: 8px;">Recent Engagements</div>
        ${recentMatchesRows}
      </div>

      <div style="text-align: right; margin-top: 24px;">
        <button class="inspect-profile-btn" style="width: auto; padding: 10px 24px;" onclick="closePlayerModal()">Close Profile</button>
      </div>
    `;
  } catch (err) {
    content.innerHTML = '<div style="color: #ef4444; padding: 30px; text-align: center;">Could not load player dossier.</div>';
  }
}

function closePlayerProfile() { closePlayerModal(); }
function closePlayerModal() {
  document.getElementById('player-modal')?.classList.remove('active');
}

// ── AUDIO SETTINGS MODAL ─────────────────────────────────────────
function initAudioModal() {
  const openBtn = document.getElementById('open-audio-settings-btn');
  if (openBtn) {
    openBtn.onclick = () => {
      document.getElementById('audio-modal')?.classList.add('active');
      loadAudioSettingsUI();
    };
  }
}

function closeAudioModal() {
  document.getElementById('audio-modal')?.classList.remove('active');
}

function loadAudioSettingsUI() {
  const saved = JSON.parse(localStorage.getItem('game_audio_settings') || '{"master":80,"dice":90,"fanfare":75,"muted":false}');
  
  const sm = document.getElementById('slider-master');
  const sd = document.getElementById('slider-dice');
  const sf = document.getElementById('slider-fanfare');
  const cm = document.getElementById('check-mute');

  if (sm) sm.value = saved.master ?? 80;
  if (sd) sd.value = saved.dice ?? 90;
  if (sf) sf.value = saved.fanfare ?? 75;
  if (cm) cm.checked = !!saved.muted;

  document.getElementById('val-master').textContent = (saved.master ?? 80) + '%';
  document.getElementById('val-dice').textContent = (saved.dice ?? 90) + '%';
  document.getElementById('val-fanfare').textContent = (saved.fanfare ?? 75) + '%';
}

function updateAudioSetting(key, val) {
  const saved = JSON.parse(localStorage.getItem('game_audio_settings') || '{"master":80,"dice":90,"fanfare":75,"muted":false}');
  if (key === 'muted') {
    saved.muted = !!val;
  } else {
    saved[key] = Number(val);
    document.getElementById('val-' + key).textContent = val + '%';
  }
  localStorage.setItem('game_audio_settings', JSON.stringify(saved));
  
  if (window.AudioSettings && window.AudioSettings.load) {
    window.AudioSettings.load();
  }
}

// Close modals on clicking background backdrop
window.addEventListener('click', (e) => {
  ['match-modal', 'player-modal', 'audio-modal'].forEach(id => {
    const el = document.getElementById(id);
    if (el && e.target === el) {
      el.classList.remove('active');
    }
  });
});
