(() => {
    const BASE_PUBLIC_URL = 'https://shreyash333.github.io';

    const APPS = [
        {
            folder: 'Mum_result',
            title: 'MU Result Explorer',
            icon: '🎓',
            category: 'utilities',
            categoryLabel: 'Utility',
            desc: 'Upload Mumbai University Gazette PDFs, cache locally in IndexedDB, search by seat/name, view University & Subject Toppers, and print A4 marksheets.'
        },
        {
            folder: 'Download_video',
            title: 'StreamFetch — Video & Audio',
            icon: '🎬',
            category: 'utilities',
            categoryLabel: 'Utility',
            desc: 'Stream & download HLS (.m3u8) and direct video/audio URLs in browser JS, extract local WAV audio, or copy yt-dlp commands for CORS-restricted sites.'
        },
        {
            folder: 'databrick_mock_test',
            title: 'Databricks Mock Test',
            icon: '📘',
            category: 'learning',
            categoryLabel: 'Learning',
            desc: 'Interactive practice mock tests and certification preparation quizzes for Databricks.'
        },
        {
            folder: 'chess_game',
            title: 'Chess — Premium Edition',
            icon: '♟️',
            category: 'games',
            categoryLabel: 'Game',
            desc: 'Play chess in the browser with full legal move validation and modern UI/UX.'
        },
        {
            folder: 'snakes_and_ladders',
            title: 'Snakes & Ladders',
            icon: '🎲',
            category: 'games',
            categoryLabel: 'Game',
            desc: 'Multiplayer (2–4 players) board game with dynamic SVG board, step animations, and procedural Web Audio sound effects.'
        },
        {
            folder: 'wedding_invitation',
            title: 'Indian Destination Wedding',
            icon: '💌',
            category: 'other',
            categoryLabel: 'Event',
            desc: 'Interactive digital wedding invitation webpage with event details and animations.'
        },
        {
            folder: 'old_portfolio',
            title: 'Old Portfolio (Archive)',
            icon: '🗂️',
            category: 'other',
            categoryLabel: 'Archive',
            desc: 'Previous archived version of the personal portfolio website.'
        }
    ];

    const grid = document.getElementById('appsGrid');
    const emptyEl = document.getElementById('emptyApps');
    const searchInput = document.getElementById('appSearchInput');
    const categoryPills = document.getElementById('categoryPills');

    let activeCat = 'all';

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderApps() {
        const q = searchInput.value.trim().toLowerCase();
        const filtered = APPS.filter((app) => {
            if (activeCat !== 'all' && app.category !== activeCat) return false;
            if (!q) return true;
            return `${app.title} ${app.folder} ${app.desc} ${app.categoryLabel}`.toLowerCase().includes(q);
        });

        emptyEl.classList.toggle('hidden', filtered.length > 0);
        grid.innerHTML = filtered.map((app) => {
            const href = `../${app.folder}/index.html`;
            const liveUrl = `${BASE_PUBLIC_URL}/${app.folder}/`;
            return `
            <article class="app-card">
                <div>
                    <div class="app-card-top">
                        <div class="app-icon">${app.icon}</div>
                        <span class="pill pill-accent">${escapeHtml(app.categoryLabel)}</span>
                    </div>
                    <h2>${escapeHtml(app.title)}</h2>
                    <p class="app-desc">${escapeHtml(app.desc)}</p>
                </div>
                <div style="display:flex;flex-direction:column;gap:0.65rem">
                    <div class="app-url mono">${escapeHtml(liveUrl)}</div>
                    <div class="app-actions">
                        <a href="${escapeHtml(href)}" class="btn btn-primary btn-sm">Open App →</a>
                        <button type="button" class="btn btn-ghost btn-sm copy-url-btn" data-copy="${escapeHtml(liveUrl)}">Copy Link</button>
                    </div>
                </div>
            </article>`;
        }).join('');
    }

    document.addEventListener('click', async (e) => {
        const btn = e.target.closest('.copy-url-btn');
        if (!btn) return;
        const url = btn.dataset.copy;
        try {
            await navigator.clipboard.writeText(url);
            const orig = btn.textContent;
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = orig; }, 1400);
        } catch {}
    });

    searchInput.addEventListener('input', renderApps);
    categoryPills.addEventListener('click', (e) => {
        const pill = e.target.closest('[data-cat]');
        if (!pill) return;
        activeCat = pill.dataset.cat;
        categoryPills.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
        renderApps();
    });

    document.addEventListener('DOMContentLoaded', renderApps);
})();
