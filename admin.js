/* VERITY — Panel Administratora (/admin/): zgłoszenia, tester AutoModa, użytkownicy, treści, dziennik */
(() => {
  'use strict';

  const SESSION_KEY = 'verity_session_token';
  const ADMIN_TOK_KEY = 'verity_admin_token';

  const st = {
    activeTab: 'reports',
    overview: null,
    reports: [],
    reportFilter: 'PENDING',
    users: [],
    userQuery: '',
    content: { comments: [], posts: [], chat: [] },
    log: [],
    adminToken: '',
    sessionToken: '',
  };

  function rootBase() {
    return typeof window.VERITY_BASE === 'string' ? window.VERITY_BASE : '../';
  }
  function apiUrl(rel) {
    return rootBase() + String(rel || '').replace(/^\/+/, '');
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('pl-PL', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return String(iso).slice(0, 16).replace('T', ' ');
    }
  }
  function headers(isJson = false) {
    const h = {};
    if (isJson) h['Content-Type'] = 'application/json';
    const tok = st.sessionToken || (typeof localStorage !== 'undefined' ? (localStorage.getItem(SESSION_KEY) || '') : '');
    const atok = st.adminToken || (typeof localStorage !== 'undefined' ? (localStorage.getItem(ADMIN_TOK_KEY) || '') : '');
    if (tok) h['X-Session-Token'] = tok;
    if (atok) h['X-Admin-Token'] = atok;
    return h;
  }

  async function req(ep, opts = {}) {
    if (location.protocol === 'file:') return { ok: false, status: 0, offline: true };
    try {
      const r = await fetch(apiUrl(ep), {
        method: opts.method || 'GET',
        cache: 'no-store',
        headers: headers(Boolean(opts.body)),
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      const data = ct.includes('application/json') ? await r.json().catch(() => null) : null;
      if (!data) return { ok: false, status: r.status, offline: true };
      return { ...data, status: r.status };
    } catch {
      return { ok: false, status: 0, offline: true };
    }
  }

  function showToast(msg, isError = false) {
    const el = document.getElementById('adminToast');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isError ? 'var(--danger)' : 'var(--success)';
  }

  function renderOffline() {
    const root = document.getElementById('adminAppRoot');
    if (!root) return;
    root.innerHTML = `
      <div class="mod-card">
        <h2 class="mod-section-title">Panel działa z aktywnym serwerem VERITY</h2>
        <p class="mod-desc">Przeglądasz statyczną wersję portalu (np. GitHub Pages). Aby zarządzać kontami, rolami, zgłoszeniami AutoModa i treściami społeczności, uruchom lokalnie lub na VPS:</p>
        <pre class="admin-code-box">VERITY_ADMIN_PASSWORD="silne-haslo-admina" python3 server.py --port 8000</pre>
        <p class="mod-desc">Następnie otwórz <code>http://localhost:8000/admin/</code> i zaloguj się jako <code>@Admin</code>.</p>
      </div>
    `;
  }

  function renderAuthGate(errMsg = '') {
    const root = document.getElementById('adminAppRoot');
    if (!root) return;
    root.innerHTML = `
      <div class="mod-card admin-auth-card">
        <h2 class="mod-section-title">Logowanie do Panelu Administratora</h2>
        <p class="mod-desc" style="margin-bottom:0.85rem">Dostęp wymaga konta z rolą <strong>ADMIN</strong> lub <strong>MODERATOR</strong> (albo klucza <code>X-Admin-Token</code>).</p>
        <form id="adminLoginForm" class="auth-form-stack">
          <label class="queue-label" for="admHandle">Nick administratora</label>
          <input id="admHandle" type="text" class="text-input" placeholder="@Admin" value="@Admin" required />
          <label class="queue-label" for="admPassword">Hasło</label>
          <input id="admPassword" type="password" class="text-input" placeholder="Hasło konta" />
          <label class="queue-label" for="admToken">lub opcjonalny X-Admin-Token</label>
          <input id="admToken" type="password" class="text-input" placeholder="Opcjonalny token serwera" />
          <div id="admLoginErr" class="corr-msg" style="color:var(--danger)">${esc(errMsg)}</div>
          <div style="display:flex;justify-content:flex-end;margin-top:0.35rem">
            <button type="submit" class="btn-primary">Zaloguj do panelu</button>
          </div>
        </form>
      </div>
    `;
    document.getElementById('adminLoginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const handle = (document.getElementById('admHandle')?.value || '').trim();
      const password = (document.getElementById('admPassword')?.value || '').trim();
      const token = (document.getElementById('admToken')?.value || '').trim();
      if (token) {
        st.adminToken = token;
        try { localStorage.setItem(ADMIN_TOK_KEY, token); } catch {}
      }
      if (handle && password) {
        const res = await req('api/auth/login', { method: 'POST', body: { handle, password } });
        if (!res.ok) {
          const err = document.getElementById('admLoginErr');
          if (err) err.textContent = res.error || 'Błąd logowania.';
          return;
        }
        st.sessionToken = res.token || '';
        try { localStorage.setItem(SESSION_KEY, st.sessionToken); } catch {}
      }
      await loadAndRender();
    });
  }

  function renderKpis() {
    const ov = st.overview || {};
    return `
      <div class="kpi-grid admin-kpi-grid">
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-name">Zgłoszenia oczekujące</span><span class="kpi-tag">AutoMod: ${Number(ov.reports_automod || 0)}</span></div>
          <div class="kpi-val">${Number(ov.reports_pending || 0)}</div>
          <div class="kpi-foot"><span class="kpi-sub">Do ręcznej decyzji w kolejce</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-name">Konta użytkowników</span><span class="kpi-tag">Moderacja</span></div>
          <div class="kpi-val">${Number(ov.users_total || 0)}</div>
          <div class="kpi-foot"><span class="kpi-sub">Wyciszeni: ${Number(ov.users_muted || 0)} · Zbanowani: ${Number(ov.users_banned || 0)}</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><span class="kpi-name">Aktywność społeczności</span><span class="kpi-tag">Na żywo</span></div>
          <div class="kpi-val">${Number(ov.comments_total || 0) + Number(ov.posts_total || 0)}</div>
          <div class="kpi-foot"><span class="kpi-sub">Komentarze: ${Number(ov.comments_total || 0)} · Wpisy: ${Number(ov.posts_total || 0)} · Czat: ${Number(ov.chat_total || 0)}</span></div>
        </div>
      </div>
    `;
  }

  function renderReportsTab() {
    const listHtml = st.reports.length
      ? st.reports.map(r => `
        <div class="article-card queue-card" style="margin-bottom:0.65rem">
          <div class="queue-card-top">
            <span class="queue-status">${esc(r.tariff_code)} · ${esc(r.target_type)} · ${esc(r.reporter_handle || 'Czytelnik')}</span>
            <span class="queue-path">${esc(r.target_author)} · ${esc(fmtDate(r.created_at))}</span>
          </div>
          <p class="section-paragraph" style="margin:0.35rem 0">„${esc(r.target_excerpt)}”</p>
          ${r.reason ? `<p class="mod-desc" style="margin-bottom:0.5rem"><strong>Powód:</strong> ${esc(r.reason)}</p>` : ''}
          ${r.status === 'PENDING' ? `
            <div class="queue-actions">
              <button type="button" class="btn-primary" data-rep-act="PUNISHED" data-rep-id="${r.id}">Nalicz ${esc(r.tariff_code)} i ukryj</button>
              <button type="button" class="btn-outline" data-rep-act="REJECTED" data-rep-id="${r.id}">Odrzuć (0 pkt — zostaje)</button>
            </div>
          ` : `<div class="mod-desc"><strong>Rozstrzygnięto:</strong> ${esc(r.decision || r.status)}</div>`}
        </div>
      `).join('')
      : `<div class="empty-state success">Brak zgłoszeń w widoku <strong>${esc(st.reportFilter)}</strong>.</div>`;

    return `
      <div class="mod-card">
        <div class="panel-head-row" style="margin-bottom:0.75rem">
          <h2 class="mod-section-title" style="margin:0">Kolejka zgłoszeń i AutoMod</h2>
          <div class="rank-sort-group">
            <button type="button" class="jump-pill${st.reportFilter === 'PENDING' ? ' active' : ''}" data-rep-filter="PENDING">Oczekujące</button>
            <button type="button" class="jump-pill${st.reportFilter === 'ALL' ? ' active' : ''}" data-rep-filter="ALL">Wszystkie</button>
          </div>
        </div>
        ${listHtml}
      </div>

      <div class="mod-card">
        <h2 class="mod-section-title">Tester silnika AutoMod VERITY</h2>
        <p class="mod-desc" style="margin-bottom:0.65rem">Wpisz dowolny tekst, aby sprawdzić, czy zostanie przepuszczony (<code>ALLOW</code>), oflagowany dla człowieka (<code>FLAG_REVIEW</code>) czy natychmiast zablokowany (<code>AUTO_BLOCK</code>).</p>
        <form id="automodTestForm" style="display:flex;gap:0.5rem;flex-wrap:wrap">
          <input id="automodTestInput" type="text" class="text-input" style="flex:1 1 280px" placeholder="Wpisz testową wiadomość..." />
          <button type="submit" class="btn-primary">Sprawdź</button>
        </form>
        <div id="automodTestResult" style="margin-top:0.65rem"></div>
      </div>
    `;
  }

  function renderUsersTab() {
    const rows = st.users.map(u => {
      const role = (u.role || 'USER').toUpperCase();
      const status = (u.status || 'ACTIVE').toUpperCase();
      const statusCls = status === 'BANNED' ? 'low' : (status === 'MUTED' ? 'mid' : 'ok');
      return `
        <tr>
          <td>
            <strong>${esc(u.handle)}</strong>
            ${u.is_trusted ? '<span class="admin-badge ok">Zaufany</span>' : ''}
            ${u.email ? `<div class="mod-desc">${esc(u.email)}</div>` : ''}
          </td>
          <td>
            <select class="admin-role-select" data-user-role="${esc(u.handle)}" aria-label="Rola ${esc(u.handle)}">
              <option value="USER"${role === 'USER' ? ' selected' : ''}>USER</option>
              <option value="MODERATOR"${role === 'MODERATOR' ? ' selected' : ''}>MODERATOR</option>
              <option value="ADMIN"${role === 'ADMIN' ? ' selected' : ''}>ADMIN</option>
            </select>
          </td>
          <td><span class="mod-tier-badge ${statusCls}">${esc(status)}</span></td>
          <td class="num"><strong>${Number(u.penalty_points || 0)}</strong> / 10</td>
          <td>${Number(u.age_days || 0)} dni</td>
          <td>
            <div class="admin-btn-row">
              ${status !== 'ACTIVE'
                ? `<button type="button" class="admin-mini-btn" data-user-act="activate" data-handle="${esc(u.handle)}">Aktywuj</button>`
                : `<button type="button" class="admin-mini-btn" data-user-act="mute" data-handle="${esc(u.handle)}">Wycisz 24h</button>
                   <button type="button" class="admin-mini-btn is-danger" data-user-act="ban" data-handle="${esc(u.handle)}">Banuj</button>`}
              ${Number(u.penalty_points || 0) > 0 ? `<button type="button" class="admin-mini-btn" data-user-act="reset_pts" data-handle="${esc(u.handle)}">0 pkt</button>` : ''}
              <button type="button" class="admin-mini-btn" data-user-act="toggle_trust" data-trusted="${u.is_trusted ? '1' : '0'}" data-handle="${esc(u.handle)}">${u.is_trusted ? 'Usuń ★' : 'Zaufany ★'}</button>
            </div>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="6">Brak kont spełniających kryteria.</td></tr>';

    return `
      <div class="mod-card">
        <div class="panel-head-row" style="margin-bottom:0.75rem">
          <h2 class="mod-section-title" style="margin:0">Użytkownicy i role (${st.users.length})</h2>
          <form id="adminUserSearchForm" style="display:flex;gap:0.4rem">
            <input id="adminUserSearchInput" type="search" class="rank-search-input" value="${esc(st.userQuery)}" placeholder="Szukaj @Nick lub e-mail..." />
            <button type="submit" class="btn-outline">Szukaj</button>
          </form>
        </div>
        <div class="mod-table-wrap">
          <table class="mod-table">
            <thead>
              <tr><th>Konto</th><th>Rola</th><th>Status</th><th class="num">Punkty</th><th>Staż</th><th>Akcje</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderContentTab() {
    const renderList = (title, type, items) => {
      const rows = (items || []).map(it => {
        const hidden = Boolean(it.is_hidden);
        return `
          <tr class="${hidden ? 'is-hidden-row' : ''}">
            <td><strong>${esc(it.author_handle)}</strong><div class="mod-desc">${esc(fmtDate(it.created_at))}</div></td>
            <td>${esc(it.text)}${hidden ? ' <span class="mod-tier-badge low">UKRYTE</span>' : ''}</td>
            <td class="num">
              <button type="button" class="admin-mini-btn${hidden ? '' : ' is-danger'}" data-toggle-type="${type}" data-toggle-id="${it.id}" data-next-hidden="${hidden ? '0' : '1'}">${hidden ? 'Przywróć' : 'Ukryj'}</button>
            </td>
          </tr>
        `;
      }).join('') || '<tr><td colspan="3">Brak wpisów.</td></tr>';
      return `
        <div class="mod-card">
          <h2 class="mod-section-title">${esc(title)}</h2>
          <div class="mod-table-wrap">
            <table class="mod-table">
              <thead><tr><th>Autor</th><th>Treść</th><th class="num">Akcja</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    };
    return (
      renderList('Ostatnie komentarze pod artykułami', 'comment', st.content.comments) +
      renderList('Wpisy w 2. kolumnie społeczności', 'post', st.content.posts) +
      renderList('Wiadomości na czacie live', 'chat', st.content.chat)
    );
  }

  function renderLogTab() {
    const rows = st.log.map(row => `
      <tr>
        <td>${esc(fmtDate(row.created_at))}</td>
        <td><strong>${esc(row.account_handle)}</strong></td>
        <td><code>${esc(row.tariff_code)}</code> ${esc((row.tariff_label || '').replace(row.tariff_code || '', '').trim())}</td>
        <td>${esc(row.content_excerpt)}</td>
        <td class="mod-decision ${row.outcome === 'REJECTED' ? 'ok' : 'warn'}">${esc(row.decision)}</td>
      </tr>
    `).join('') || '<tr><td colspan="5">Brak wpisów w dzienniku.</td></tr>';
    return `
      <div class="mod-card">
        <h2 class="mod-section-title">Pełny dziennik moderacji (${st.log.length})</h2>
        <div class="mod-table-wrap">
          <table class="mod-table">
            <thead><tr><th>Czas</th><th>Konto</th><th>Paragraf</th><th>Kontekst</th><th>Decyzja</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderDashboard() {
    const root = document.getElementById('adminAppRoot');
    if (!root) return;
    let bodyHtml = '';
    if (st.activeTab === 'reports') bodyHtml = renderReportsTab();
    else if (st.activeTab === 'users') bodyHtml = renderUsersTab();
    else if (st.activeTab === 'content') bodyHtml = renderContentTab();
    else bodyHtml = renderLogTab();

    root.innerHTML = `
      ${renderKpis()}
      <div class="admin-tabs-bar" role="tablist">
        <button type="button" class="jump-pill${st.activeTab === 'reports' ? ' active' : ''}" data-adm-tab="reports">Zgłoszenia i AutoMod (${Number((st.overview || {}).reports_pending || 0)})</button>
        <button type="button" class="jump-pill${st.activeTab === 'users' ? ' active' : ''}" data-adm-tab="users">Użytkownicy (${Number((st.overview || {}).users_total || 0)})</button>
        <button type="button" class="jump-pill${st.activeTab === 'content' ? ' active' : ''}" data-adm-tab="content">Treści społeczności</button>
        <button type="button" class="jump-pill${st.activeTab === 'log' ? ' active' : ''}" data-adm-tab="log">Dziennik moderacji</button>
        <span id="adminToast" class="corr-msg" style="margin-left:auto"></span>
      </div>
      <div class="admin-tab-body">${bodyHtml}</div>
    `;
    bindDashboardEvents();
  }

  function bindDashboardEvents() {
    document.querySelectorAll('[data-adm-tab]').forEach(btn => {
      btn.addEventListener('click', async () => {
        st.activeTab = btn.getAttribute('data-adm-tab');
        await loadActiveTabData();
        renderDashboard();
      });
    });

    document.querySelectorAll('[data-rep-filter]').forEach(btn => {
      btn.addEventListener('click', async () => {
        st.reportFilter = btn.getAttribute('data-rep-filter');
        await loadActiveTabData();
        renderDashboard();
      });
    });

    document.querySelectorAll('[data-rep-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const repId = Number(btn.getAttribute('data-rep-id'));
        const outcome = btn.getAttribute('data-rep-act');
        const rep = st.reports.find(r => Number(r.id) === repId);
        if (!rep) return;
        const res = await req('api/admin/moderation/punish', {
          method: 'POST',
          body: {
            report_id: rep.id,
            account_handle: rep.target_author,
            content_excerpt: rep.target_excerpt,
            tariff_code: rep.tariff_code,
            target_type: rep.target_type,
            target_id: rep.target_id,
            outcome,
            hide_content: outcome === 'PUNISHED',
          },
        });
        if (res.ok) {
          await loadAndRender();
          showToast(outcome === 'PUNISHED' ? 'Naliczono karę i ukryto treść.' : 'Zgłoszenie odrzucone (0 pkt).');
        } else {
          showToast(res.error || 'Błąd operacji.', true);
        }
      });
    });

    document.getElementById('automodTestForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const txt = (document.getElementById('automodTestInput')?.value || '').trim();
      const box = document.getElementById('automodTestResult');
      if (!txt || !box) return;
      const res = await req('api/moderation/check', { method: 'POST', body: { text: txt } });
      if (!res.ok || !res.verdict) {
        box.innerHTML = `<span style="color:var(--danger)">Błąd sprawdzania.</span>`;
        return;
      }
      const v = res.verdict;
      const cls = v.action === 'AUTO_BLOCK' ? 'low' : (v.action === 'FLAG_REVIEW' ? 'mid' : 'ok');
      box.innerHTML = `
        <div class="mod-tier">
          <span class="mod-tier-badge ${cls}">${esc(v.action)}${v.tariff_code ? ' · ' + esc(v.tariff_code) : ''}</span>
          <strong>${esc(v.reason || 'Treść dozwolona (brak naruszenia)')}</strong>
          <div class="mod-desc">Podgląd w rejestrze: „${esc(v.redacted_excerpt)}”</div>
        </div>
      `;
    });

    document.getElementById('adminUserSearchForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      st.userQuery = (document.getElementById('adminUserSearchInput')?.value || '').trim();
      await loadActiveTabData();
      renderDashboard();
    });

    document.querySelectorAll('[data-user-role]').forEach(sel => {
      sel.addEventListener('change', async () => {
        const handle = sel.getAttribute('data-user-role');
        const res = await req('api/admin/users/update', {
          method: 'POST',
          body: { account_handle: handle, role: sel.value },
        });
        if (res.ok) {
          await loadActiveTabData();
          renderDashboard();
          showToast(`Zmieniono rolę ${handle} na ${sel.value}.`);
        } else {
          showToast(res.error || 'Błąd zmiany roli.', true);
        }
      });
    });

    document.querySelectorAll('[data-user-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const handle = btn.getAttribute('data-handle');
        const act = btn.getAttribute('data-user-act');
        const body = { account_handle: handle };
        if (act === 'activate') body.status = 'ACTIVE';
        else if (act === 'mute') { body.status = 'MUTED'; body.mute_hours = 24; }
        else if (act === 'ban') body.status = 'BANNED';
        else if (act === 'reset_pts') body.reset_points = true;
        else if (act === 'toggle_trust') body.is_trusted = btn.getAttribute('data-trusted') !== '1';
        const res = await req('api/admin/users/update', { method: 'POST', body });
        if (res.ok) {
          await loadAndRender();
          showToast(`Zaktualizowano konto ${handle}.`);
        } else {
          showToast(res.error || 'Błąd aktualizacji konta.', true);
        }
      });
    });

    document.querySelectorAll('[data-toggle-type]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target_type = btn.getAttribute('data-toggle-type');
        const target_id = Number(btn.getAttribute('data-toggle-id'));
        const is_hidden = btn.getAttribute('data-next-hidden') === '1';
        const res = await req('api/admin/content/toggle-hide', {
          method: 'POST',
          body: { target_type, target_id, is_hidden },
        });
        if (res.ok) {
          await loadAndRender();
          showToast(is_hidden ? 'Ukryto treść.' : 'Przywrócono treść.');
        } else {
          showToast(res.error || 'Błąd operacji.', true);
        }
      });
    });
  }

  async function loadActiveTabData() {
    if (st.activeTab === 'reports') {
      const r = await req(`api/admin/reports?status=${encodeURIComponent(st.reportFilter)}`);
      if (r.ok) st.reports = r.reports || [];
    } else if (st.activeTab === 'users') {
      const u = await req(`api/admin/users?q=${encodeURIComponent(st.userQuery)}`);
      if (u.ok) st.users = u.users || [];
    } else if (st.activeTab === 'content') {
      const c = await req('api/admin/content');
      if (c.ok && c.content) st.content = c.content;
    } else if (st.activeTab === 'log') {
      const l = await req('api/moderation/log');
      if (l.ok) st.log = l.log || [];
    }
  }

  async function loadAndRender() {
    const ov = await req('api/admin/overview');
    if (ov.offline) {
      renderOffline();
      return;
    }
    if (ov.status === 401 || ov.status === 403 || !ov.ok) {
      renderAuthGate(ov.error || '');
      return;
    }
    st.overview = ov.overview || {};
    await loadActiveTabData();
    renderDashboard();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadAndRender);
  } else {
    loadAndRender();
  }
})();
