(() => {
    const BASE_PUBLIC_URL = 'https://shreyash333.github.io';
    const THEME_KEY = 'shreyash_hub_theme_v1';

    const APPS = [
        {
            folder: 'Mum_result',
            title: 'MU Result Explorer',
            icon: '🎓',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#059669',
            desc: 'Upload Mumbai University Gazette PDFs, cache locally in IndexedDB, search by seat or name, inspect toppers, and print A4 marksheets.'
        },
        {
            folder: 'Download_video',
            title: 'StreamFetch — Video & Audio',
            icon: '🎬',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#0d9488',
            desc: 'Stream & download HLS (.m3u8) and direct video/audio links, extract local WAV audio in-browser, or copy yt-dlp commands.'
        },
        {
            folder: 'Merge_pdf',
            title: 'MergePDF Studio',
            icon: '📄',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#f97316',
            desc: 'Merge multiple PDFs offline in your browser, reorder files, rotate pages, and extract custom page ranges.'
        },
        {
            folder: 'Remove_bg',
            title: 'CleanCut — BG Remover',
            icon: '✂️',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#ec4899',
            desc: 'Remove image backgrounds in-browser with Smart Auto-Remove, Eyedropper, AI Subject Cutout, and Erase/Restore brushes.'
        },
        {
            folder: 'Image_converter',
            title: 'PixelLite — Image Converter',
            icon: '🖼️',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#14b8a6',
            desc: 'Compress, resize, and batch convert images between JPG, PNG, and WebP offline in your browser.'
        },
        {
            folder: 'Pdf_image',
            title: 'SnapPDF — Images ↔ PDF',
            icon: '📑',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#6366f1',
            desc: 'Combine images into an A4/custom PDF or export every page of any PDF as HD PNG/JPG images.'
        },
        {
            folder: 'Qr_studio',
            title: 'QR Studio — Gen & Scan',
            icon: '📱',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#0ea5e9',
            desc: 'Generate custom QR codes for URLs, Wi-Fi, or UPI, and decode QR images offline.'
        },
        {
            folder: 'Dev_formatter',
            title: 'DevKit — JSON / SQL / Diff',
            icon: '🧰',
            category: 'utilities',
            categoryLabel: 'Dev Tool',
            tagClass: 'tag-sky',
            accent: '#10b981',
            desc: 'Format JSON and SQL, parse CSV into tables/JSON, and compare text diffs client-side.'
        },
        {
            folder: 'Doc_builder',
            title: 'DocForge — Resume & Invoice',
            icon: '📝',
            category: 'utilities',
            categoryLabel: 'Utility',
            tagClass: 'tag-emerald',
            accent: '#3b82f6',
            desc: 'Create ATS-friendly resumes and itemized invoices with live A4 preview and Print-to-PDF export.'
        },
        {
            folder: 'databrick_mock_test',
            title: 'Databricks Mock Test',
            icon: '📘',
            category: 'learning',
            categoryLabel: 'Learning',
            tagClass: 'tag-sky',
            accent: '#0284c7',
            desc: 'Interactive certification mock tests and practice questions for Databricks.'
        },
        {
            folder: 'chess_game',
            title: 'Chess — Premium Edition',
            icon: '♟️',
            category: 'games',
            categoryLabel: 'Game',
            tagClass: 'tag-rose',
            accent: '#e11d48',
            desc: 'Play chess directly in the browser with full legal move validation and polished UI.'
        },
        {
            folder: 'snakes_and_ladders',
            title: 'Snakes & Ladders',
            icon: '🎲',
            category: 'games',
            categoryLabel: 'Game',
            tagClass: 'tag-amber',
            accent: '#d97706',
            desc: 'Multiplayer (2–4 players) board game with dynamic SVG board, step animations, and procedural Web Audio sound effects.'
        },
        {
            folder: 'wedding_invitation',
            title: 'Indian Destination Wedding',
            icon: '💌',
            category: 'other',
            categoryLabel: 'Event',
            tagClass: 'tag-teal',
            accent: '#0d9488',
            desc: 'Interactive digital wedding invitation webpage with event schedule and animations.'
        },
        {
            folder: 'old_portfolio',
            title: 'Old Portfolio (Archive)',
            icon: '🗂️',
            category: 'other',
            categoryLabel: 'Archive',
            tagClass: 'tag-amber',
            accent: '#78716c',
            desc: 'Archived previous version of my personal portfolio site.'
        }
    ];

    const grid = document.getElementById('appsGrid');
    const emptyEl = document.getElementById('emptyApps');
    const searchInput = document.getElementById('appSearchInput');
    const categoryPills = document.getElementById('categoryPills');
    const countAll = document.getElementById('countAll');
    const footerCount = document.getElementById('footerCount');
    const themeToggleBtn = document.getElementById('themeToggleBtn');
    const themeIcon = document.getElementById('themeIcon');
    const themeLabel = document.getElementById('themeLabel');

    let activeCat = 'all';

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        try { localStorage.setItem(THEME_KEY, theme); } catch {}
        if (theme === 'dark') {
            themeIcon.textContent = '☀️';
            themeLabel.textContent = 'Light Mode';
        } else {
            themeIcon.textContent = '🌙';
            themeLabel.textContent = 'Dark Mode';
        }
    }

    function renderApps() {
        const q = searchInput.value.trim().toLowerCase();
        const filtered = APPS.filter((app) => {
            if (activeCat !== 'all' && app.category !== activeCat) return false;
            if (!q) return true;
            return `${app.title} ${app.folder} ${app.desc} ${app.categoryLabel}`.toLowerCase().includes(q);
        });

        countAll.textContent = `(${APPS.length})`;
        footerCount.textContent = `Showing ${filtered.length} of ${APPS.length} apps (+ Portfolio)`;
        emptyEl.classList.toggle('hidden', filtered.length > 0);

        grid.innerHTML = filtered.map((app) => {
            const href = `../${app.folder}/index.html`;
            const liveUrl = `${BASE_PUBLIC_URL}/${app.folder}/`;
            return `
            <article class="app-card" style="--card-accent:${app.accent}">
                <div>
                    <div class="card-top">
                        <div class="card-emoji">${app.icon}</div>
                        <span class="tag ${app.tagClass}">${escapeHtml(app.categoryLabel)}</span>
                    </div>
                    <h2>${escapeHtml(app.title)}</h2>
                    <p class="app-desc">${escapeHtml(app.desc)}</p>
                </div>
                <div class="card-bottom">
                    <div class="url-chip mono">${escapeHtml(liveUrl)}</div>
                    <div class="card-actions">
                        <a href="${escapeHtml(href)}" class="btn btn-solid btn-sm">Open App →</a>
                        <button type="button" class="btn btn-outline btn-sm copy-url-btn" data-copy="${escapeHtml(liveUrl)}">Copy URL</button>
                    </div>
                </div>
            </article>`;
        }).join('');
    }

    document.addEventListener('click', async (e) => {
        const btn = e.target.closest('.copy-url-btn');
        if (!btn) return;
        try {
            await navigator.clipboard.writeText(btn.dataset.copy);
            const orig = btn.textContent;
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = orig; }, 1400);
        } catch {}
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === '/' && document.activeElement !== searchInput) {
            e.preventDefault();
            searchInput.focus();
        }
    });

    searchInput.addEventListener('input', renderApps);
    categoryPills.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-cat]');
        if (!tab) return;
        activeCat = tab.dataset.cat;
        categoryPills.querySelectorAll('.cat-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderApps();
    });

    themeToggleBtn.addEventListener('click', () => {
        const curr = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(curr === 'dark' ? 'light' : 'dark');
    });

    document.addEventListener('DOMContentLoaded', () => {
        let savedTheme = 'light';
        try { savedTheme = localStorage.getItem(THEME_KEY) || 'light'; } catch {}
        applyTheme(savedTheme);
        renderApps();
    });
})();
