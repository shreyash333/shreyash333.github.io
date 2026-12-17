/**
 * MU Result Explorer — Application Logic
 * Handles PDF upload, IndexedDB caching, instant search, university/college toppers,
 * subject toppers, analytics, and printable A4 marksheet generation.
 */
(() => {
    const PAGE_SIZE = 40;

    const state = {
        dataset: null,
        cachedList: [],
        activeTab: 'searchTab',
        searchShown: PAGE_SIZE,
        filteredStudents: [],
        activeSubjectCode: '',
        parseAbort: null,
        selectedStudent: null
    };

    // DOM References
    const $ = (id) => document.getElementById(id);

    const els = {
        brandHome: $('brandHome'),
        datasetSwitcherWrap: $('datasetSwitcherWrap'),
        datasetSelect: $('datasetSelect'),
        navUploadBtn: $('navUploadBtn'),
        navClearCacheBtn: $('navClearCacheBtn'),

        uploadView: $('uploadView'),
        dropZone: $('dropZone'),
        pdfFileInput: $('pdfFileInput'),
        browsePdfBtn: $('browsePdfBtn'),
        parseProgressWrap: $('parseProgressWrap'),
        progressFileName: $('progressFileName'),
        progressSubtitle: $('progressSubtitle'),
        progressBar: $('progressBar'),
        progressPages: $('progressPages'),
        progressPercent: $('progressPercent'),
        progressStudents: $('progressStudents'),
        cancelParseBtn: $('cancelParseBtn'),
        uploadError: $('uploadError'),
        cachedLibraryWrap: $('cachedLibraryWrap'),
        cachedList: $('cachedList'),
        backToDashBtn: $('backToDashBtn'),

        dashboardView: $('dashboardView'),
        examSemBadge: $('examSemBadge'),
        examFileBadge: $('examFileBadge'),
        cacheStatusBadge: $('cacheStatusBadge'),
        examTitleHeading: $('examTitleHeading'),
        examSubHeading: $('examSubHeading'),
        kpiTotal: $('kpiTotal'),
        kpiPassRate: $('kpiPassRate'),
        kpiMaxSgpi: $('kpiMaxSgpi'),
        kpiAvgSgpi: $('kpiAvgSgpi'),
        kpiColleges: $('kpiColleges'),

        searchInput: $('searchInput'),
        clearSearchBtn: $('clearSearchBtn'),
        searchCollegeFilter: $('searchCollegeFilter'),
        searchStatusFilter: $('searchStatusFilter'),
        searchSort: $('searchSort'),
        searchCountText: $('searchCountText'),
        searchResultsList: $('searchResultsList'),
        searchEmpty: $('searchEmpty'),
        loadMoreWrap: $('loadMoreWrap'),
        loadMoreBtn: $('loadMoreBtn'),

        topperCollegeFilter: $('topperCollegeFilter'),
        topperMetric: $('topperMetric'),
        optRankCgpi: $('optRankCgpi'),
        optRankGrand: $('optRankGrand'),
        topperLimit: $('topperLimit'),
        topperPodium: $('topperPodium'),
        topperTableTitle: $('topperTableTitle'),
        thTopperCgpi: $('thTopperCgpi'),
        toppersTableBody: $('toppersTableBody'),

        subjectSelect: $('subjectSelect'),
        subjectCollegeFilter: $('subjectCollegeFilter'),
        subjectPills: $('subjectPills'),
        subjectStatsStrip: $('subjectStatsStrip'),
        subjectTopSpotlight: $('subjectTopSpotlight'),
        subjectTableTitle: $('subjectTableTitle'),
        thSubC1: $('thSubC1'),
        thSubC2: $('thSubC2'),
        subjectToppersBody: $('subjectToppersBody'),

        gradeDistBars: $('gradeDistBars'),
        collegesTableBody: $('collegesTableBody'),

        marksheetDialog: $('marksheetDialog'),
        modalSeatBadge: $('modalSeatBadge'),
        modalResultBadge: $('modalResultBadge'),
        modalGenderBadge: $('modalGenderBadge'),
        modalDiplomaBadge: $('modalDiplomaBadge'),
        printMarksheetBtn: $('printMarksheetBtn'),
        closeModalBtn: $('closeModalBtn'),
        modalBodyContent: $('modalBodyContent'),
        printMarksheet: $('printMarksheet')
    };

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatBytes(bytes) {
        if (!bytes) return '0 B';
        const units = ['B', 'KB', 'MB', 'GB'];
        let i = 0;
        let val = bytes;
        while (val >= 1024 && i < units.length - 1) {
            val /= 1024;
            i++;
        }
        return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
    }

    function isPassed(st) {
        return st.result === 'P' || st.result === 'P!';
    }

    function getStatusInfo(st) {
        const r = (st.result || '').toUpperCase();
        const rem = (st.remark || '').toUpperCase();
        if (r === 'P' || r === 'P!') {
            if (rem) return { label: `PASS (${rem})`, cls: 'badge-warning' };
            return { label: 'PASS', cls: 'badge-success' };
        }
        if (r === 'F') {
            return { label: rem ? `FAIL (${rem})` : 'FAIL', cls: 'badge-danger' };
        }
        if (r === 'ABS' || r === 'AB') {
            return { label: 'ABSENT', cls: 'badge-danger' };
        }
        return { label: r || 'N/A', cls: 'badge-muted' };
    }

    function explainOrdinancesAndRemarks(st) {
        const notes = [];
        const rem = (st.remark || '').toUpperCase();
        const graceAll = `${st.totalGrace || ''} ${st.sgpiGrace || ''} ${st.cgpiGrace || ''}`;

        if (st.result === 'P!') notes.push('<strong>P! (R-8566):</strong> Passed under Mumbai University regulation R-8566.');
        if (graceAll.includes('@')) notes.push('<strong>@ (O.5042 / O.5043):</strong> Grace marks awarded for passing or class improvement under Ordinance O.5042/O.5043.');
        if (graceAll.includes('#')) notes.push('<strong># (O.229):</strong> Additional grace marks awarded for NSS / NCC / Sports / Cultural participation under Ordinance O.229.');
        if (graceAll.includes('*')) notes.push('<strong>* (O.5045):</strong> Condonation / grace marks applied under Ordinance O.5045.');
        if (rem.includes('RLE')) notes.push('<strong>RLE:</strong> Result kept Reserved for Lower Examination clearance.');
        if (rem.includes('RPV')) notes.push('<strong>RPV:</strong> Result is Provisional pending verification.');
        if (rem.includes('ADC')) notes.push('<strong>ADC:</strong> Admission Cancelled / Subject to eligibility verification.');
        if (rem.includes('RCC')) notes.push('<strong>RCC (O.5050):</strong> Result reserved under Ordinance O.5050 (Unfair Means / Inquiry).');
        if (rem.includes('RR')) notes.push('<strong>RR:</strong> Result Reserved.');

        const hasExemption = st.subjects.some((s) => (s.c1 && s.c1.isExempt) || (s.c2 && s.c2.isExempt));
        if (hasExemption) {
            notes.push('<strong>E / + (Exemption):</strong> Marks carried forward from an earlier passed attempt.');
        }
        return notes;
    }

    /* =========================================================
       VIEW SWITCHING & CACHE MANAGEMENT
       ========================================================= */
    function showUploadView() {
        els.uploadView.classList.remove('hidden');
        els.dashboardView.classList.add('hidden');
        els.uploadError.classList.add('hidden');
        if (state.dataset) {
            els.backToDashBtn.classList.remove('hidden');
        } else {
            els.backToDashBtn.classList.add('hidden');
        }
        renderCachedLibrary();
    }

    function showDashboardView() {
        els.uploadView.classList.add('hidden');
        els.dashboardView.classList.remove('hidden');
    }

    async function refreshCachedList() {
        try {
            state.cachedList = await MUResultDB.listDatasets();
        } catch (err) {
            console.warn('IndexedDB unavailable:', err);
            state.cachedList = [];
        }

        const hasCached = state.cachedList.length > 0;
        els.navClearCacheBtn.classList.toggle('hidden', !hasCached);
        els.datasetSwitcherWrap.classList.toggle('hidden', !hasCached);

        if (hasCached) {
            els.datasetSelect.innerHTML = state.cachedList
                .map((d) => {
                    const label = `${d.semester || 'MU'} — ${d.fileName} (${d.studentCount.toLocaleString()} students)`;
                    const selected = state.dataset && state.dataset.id === d.id ? 'selected' : '';
                    return `<option value="${escapeHtml(d.id)}" ${selected}>${escapeHtml(label)}</option>`;
                })
                .join('');
        }
        renderCachedLibrary();
    }

    function renderCachedLibrary() {
        if (state.cachedList.length === 0) {
            els.cachedLibraryWrap.classList.add('hidden');
            return;
        }
        els.cachedLibraryWrap.classList.remove('hidden');
        els.cachedList.innerHTML = state.cachedList
            .map((d) => {
                const isActive = state.dataset && state.dataset.id === d.id;
                const dateStr = new Date(d.uploadedAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                });
                return `
                <div class="cached-item">
                    <div>
                        <div class="cached-item-title">${escapeHtml(d.fileName)} ${isActive ? '<span class="badge badge-success">Active</span>' : ''}</div>
                        <div class="cached-item-meta">${escapeHtml(d.semester || '')} ${d.branch ? '• ' + escapeHtml(d.branch) : ''}</div>
                        <div class="cached-item-meta">${d.studentCount.toLocaleString()} students • ${d.collegeCount} colleges • ${formatBytes(d.fileSize)} • Cached ${escapeHtml(dateStr)}</div>
                    </div>
                    <div class="cached-item-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-open-id="${escapeHtml(d.id)}">Open Results</button>
                        <button type="button" class="btn btn-danger-ghost btn-sm" data-del-id="${escapeHtml(d.id)}">Remove</button>
                    </div>
                </div>`;
            })
            .join('');
    }

    async function loadDatasetById(id) {
        try {
            const ds = await MUResultDB.getDataset(id);
            if (!ds) return false;
            activateDataset(ds);
            MUResultDB.setActiveId(id);
            await refreshCachedList();
            return true;
        } catch (err) {
            console.error('Failed to load cached dataset:', err);
            return false;
        }
    }

    function activateDataset(ds) {
        state.dataset = ds;
        state.searchShown = PAGE_SIZE;

        // Populate banner & KPIs
        els.examSemBadge.textContent = ds.semester || 'MU RESULT';
        els.examFileBadge.textContent = ds.fileName;
        els.examTitleHeading.textContent = ds.examTitle || ds.fileName;
        const subParts = [];
        if (ds.resultDate) subParts.push(`Result Date: ${ds.resultDate}`);
        if (ds.pageCount) subParts.push(`${ds.pageCount.toLocaleString()} PDF pages`);
        els.examSubHeading.textContent = subParts.join('  •  ');

        els.kpiTotal.textContent = ds.stats.total.toLocaleString();
        els.kpiPassRate.textContent = `${ds.stats.passRate}%`;
        els.kpiMaxSgpi.textContent = ds.stats.maxSgpi ? ds.stats.maxSgpi.toFixed(2) : '-';
        els.kpiAvgSgpi.textContent = ds.stats.avgSgpi ? ds.stats.avgSgpi.toFixed(2) : '-';
        els.kpiColleges.textContent = ds.colleges.length.toLocaleString();

        // Populate college dropdowns
        const collegeOptions = [`<option value="all">All Colleges (${ds.colleges.length})</option>`]
            .concat(ds.colleges.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`))
            .join('');
        els.searchCollegeFilter.innerHTML = collegeOptions;
        els.topperCollegeFilter.innerHTML = collegeOptions;
        els.subjectCollegeFilter.innerHTML = collegeOptions;

        // Check if CGPI / Grand Total exists in this PDF (e.g. Sem VIII)
        const hasCgpi = ds.students.some((s) => s.cgpi !== null);
        const hasGrand = ds.students.some((s) => s.grandTotal !== null);
        els.optRankCgpi.classList.toggle('hidden', !hasCgpi);
        els.optRankGrand.classList.toggle('hidden', !hasGrand);
        els.thTopperCgpi.classList.toggle('hidden', !hasCgpi);
        if (!hasCgpi && (els.topperMetric.value === 'cgpi' || els.topperMetric.value === 'grand')) {
            els.topperMetric.value = 'sgpi';
        }

        // Populate Subjects dropdown & quick pills
        els.subjectSelect.innerHTML = ds.subjects
            .map((sub) => `<option value="${escapeHtml(sub.code)}">${escapeHtml(sub.code)} — ${escapeHtml(sub.name)} (Max ${sub.maxMarks})</option>`)
            .join('');
        state.activeSubjectCode = ds.subjects[0] ? ds.subjects[0].code : '';

        els.subjectPills.innerHTML = ds.subjects
            .map((sub, idx) => `<button type="button" class="subject-pill ${idx === 0 ? 'active' : ''}" data-sub-code="${escapeHtml(sub.code)}">${escapeHtml(sub.code)}</button>`)
            .join('');

        // Reset search inputs & render all tabs
        els.searchInput.value = '';
        els.clearSearchBtn.classList.add('hidden');
        els.searchStatusFilter.value = 'all';
        els.searchSort.value = 'seat_asc';

        showDashboardView();
        switchTab('searchTab');
        applySearchFilters();
        renderToppers();
        renderSubjectToppers();
        renderAnalytics();
    }

    /* =========================================================
       PDF UPLOAD & PARSING
       ========================================================= */
    async function handleFilesUpload(fileList) {
        const files = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf');
        if (files.length === 0) {
            showUploadError('Please select a valid PDF file (.pdf).');
            return;
        }

        els.uploadError.classList.add('hidden');
        els.dropZone.classList.add('hidden');
        els.parseProgressWrap.classList.remove('hidden');

        state.parseAbort = new AbortController();
        let lastSavedDataset = null;

        try {
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const prefix = files.length > 1 ? `(${i + 1}/${files.length}) ` : '';
                els.progressFileName.textContent = `${prefix}${file.name}`;
                els.progressSubtitle.textContent = 'Reading PDF structure...';
                els.progressBar.style.width = '0%';
                els.progressPages.textContent = 'Page 0 / 0';
                els.progressPercent.textContent = '0%';
                els.progressStudents.textContent = '0 students found';

                const t0 = performance.now();
                const dataset = await MUParser.parsePDF(file, {
                    signal: state.parseAbort.signal,
                    onProgress: ({ page, totalPages, studentCount, examTitle }) => {
                        const pct = totalPages ? Math.round((page / totalPages) * 100) : 0;
                        els.progressBar.style.width = `${pct}%`;
                        els.progressPages.textContent = `Page ${page.toLocaleString()} / ${totalPages.toLocaleString()}`;
                        els.progressPercent.textContent = `${pct}%`;
                        els.progressStudents.textContent = `${studentCount.toLocaleString()} students found`;
                        if (examTitle) els.progressSubtitle.textContent = examTitle;
                    }
                });

                els.progressSubtitle.textContent = 'Saving parsed data into browser cache...';
                try {
                    await MUResultDB.saveDataset(dataset);
                } catch (cacheErr) {
                    console.warn('Cache save warning:', cacheErr);
                    // Even if IndexedDB quota is exceeded, still load into active memory!
                }

                const secs = ((performance.now() - t0) / 1000).toFixed(1);
                console.log(`Parsed ${file.name}: ${dataset.students.length} students in ${secs}s`);
                lastSavedDataset = dataset;
            }

            if (lastSavedDataset) {
                activateDataset(lastSavedDataset);
                await refreshCachedList();
            }
        } catch (err) {
            if (err.name === 'AbortError') {
                showUploadError('PDF parsing was cancelled.');
            } else {
                showUploadError(err.message || 'Could not parse this PDF. Make sure it is a valid Mumbai University Gazette PDF.');
            }
        } finally {
            state.parseAbort = null;
            els.parseProgressWrap.classList.add('hidden');
            els.dropZone.classList.remove('hidden');
            els.pdfFileInput.value = '';
        }
    }

    function showUploadError(msg) {
        els.uploadError.textContent = msg;
        els.uploadError.classList.remove('hidden');
    }

    /* =========================================================
       TAB 1: SEARCH & FILTER
       ========================================================= */
    function applySearchFilters() {
        const ds = state.dataset;
        if (!ds) return;

        const rawQuery = els.searchInput.value.trim().toLowerCase();
        const tokens = rawQuery ? rawQuery.split(/\s+/).filter(Boolean) : [];
        const college = els.searchCollegeFilter.value;
        const status = els.searchStatusFilter.value;
        const sortBy = els.searchSort.value;

        els.clearSearchBtn.classList.toggle('hidden', rawQuery.length === 0);

        const filtered = [];
        const students = ds.students;

        for (let i = 0; i < students.length; i++) {
            const st = students[i];
            if (college !== 'all' && st.college !== college) continue;

            if (status === 'pass' && !isPassed(st)) continue;
            if (status === 'fail' && isPassed(st)) continue;
            if (status === 'diploma' && !st.isDiploma) continue;
            if (status === 'remarks' && !st.remark) continue;

            if (tokens.length > 0) {
                const hay = `${st.seatNo} ${st.name}`.toLowerCase();
                let match = true;
                for (let t = 0; t < tokens.length; t++) {
                    if (!hay.includes(tokens[t])) {
                        match = false;
                        break;
                    }
                }
                if (!match) continue;
            }
            filtered.push(st);
        }

        if (sortBy === 'seat_asc') {
            filtered.sort((a, b) => a.seatNo.localeCompare(b.seatNo));
        } else if (sortBy === 'sgpi_desc') {
            filtered.sort((a, b) => (b.sgpi ?? -1) - (a.sgpi ?? -1) || (b.totalObtained ?? -1) - (a.totalObtained ?? -1));
        } else if (sortBy === 'marks_desc') {
            filtered.sort((a, b) => (b.totalObtained ?? -1) - (a.totalObtained ?? -1) || (b.sgpi ?? -1) - (a.sgpi ?? -1));
        } else if (sortBy === 'name_asc') {
            filtered.sort((a, b) => a.name.localeCompare(b.name));
        }

        state.filteredStudents = filtered;
        state.searchShown = PAGE_SIZE;
        renderSearchResults();
    }

    function renderSearchResults() {
        const total = state.filteredStudents.length;
        const limit = Math.min(total, state.searchShown);

        if (total === 0) {
            els.searchCountText.textContent = '0 matching students';
            els.searchResultsList.innerHTML = '';
            els.searchEmpty.classList.remove('hidden');
            els.loadMoreWrap.classList.add('hidden');
            return;
        }

        els.searchEmpty.classList.add('hidden');
        els.searchCountText.textContent = `Showing ${limit.toLocaleString()} of ${total.toLocaleString()} student${total === 1 ? '' : 's'}`;

        const slice = state.filteredStudents.slice(0, limit);
        els.searchResultsList.innerHTML = slice.map((st) => renderStudentCardHtml(st)).join('');
        els.loadMoreWrap.classList.toggle('hidden', limit >= total);
    }

    function renderStudentCardHtml(st) {
        const stInfo = getStatusInfo(st);
        const sgpiText = st.sgpi !== null ? st.sgpi.toFixed(2) + (st.sgpiGrace || '') : '--';
        const marksText = st.totalObtained !== null
            ? `${st.totalObtained}${st.totalGrace || ''}/${st.totalOutOf}`
            : '--';
        const pctText = st.percentage !== null ? `${st.percentage}%` : '';

        const chips = st.subjects
            .map((sub) => {
                const isFail = sub.grade === 'F' || sub.grade === '--';
                const isO = sub.grade === 'O';
                const cls = isFail ? 'chip-fail' : isO ? 'chip-o' : '';
                const val = sub.total !== null ? sub.total : '--';
                return `<span class="sub-chip ${cls}" title="${escapeHtml(sub.name)}">${escapeHtml(sub.code)}: ${val} (${escapeHtml(sub.grade)})</span>`;
            })
            .join('');

        return `
        <article class="student-card" data-seat="${escapeHtml(st.seatNo)}">
            <div class="student-card-top">
                <div class="student-identity">
                    <h3>${escapeHtml(st.name)}</h3>
                    <div class="student-tags">
                        <span class="badge badge-accent mono">Seat: ${escapeHtml(st.seatNo)}</span>
                        <span class="badge badge-muted">${escapeHtml(st.college)}</span>
                        <span class="badge ${stInfo.cls}">${escapeHtml(stInfo.label)}</span>
                        ${st.isDiploma ? '<span class="badge badge-purple">Diploma</span>' : ''}
                    </div>
                </div>
                <div class="student-metrics">
                    <div class="metric-pill">
                        <span class="metric-pill-label">SGPI</span>
                        <span class="metric-pill-val text-accent">${escapeHtml(sgpiText)}</span>
                    </div>
                    ${st.cgpi !== null ? `
                    <div class="metric-pill">
                        <span class="metric-pill-label">CGPI</span>
                        <span class="metric-pill-val">${escapeHtml(st.cgpi.toFixed(2) + (st.cgpiGrace || ''))}</span>
                    </div>` : ''}
                    <div class="metric-pill">
                        <span class="metric-pill-label">Total Marks</span>
                        <span class="metric-pill-val">${escapeHtml(marksText)}</span>
                    </div>
                    ${pctText ? `
                    <div class="metric-pill">
                        <span class="metric-pill-label">%</span>
                        <span class="metric-pill-val text-success">${escapeHtml(pctText)}</span>
                    </div>` : ''}
                </div>
            </div>
            <div class="subject-chips">${chips}</div>
        </article>`;
    }

    /* =========================================================
       TAB 2: TOPPER LIST
       ========================================================= */
    function renderToppers() {
        const ds = state.dataset;
        if (!ds) return;

        const scope = els.topperCollegeFilter.value;
        const metric = els.topperMetric.value;
        const limit = parseInt(els.topperLimit.value, 10) || 50;
        const hasCgpi = ds.students.some((s) => s.cgpi !== null);

        const metricVal = (st) => {
            if (metric === 'marks') return st.totalObtained ?? -1;
            if (metric === 'cgpi') return st.cgpi ?? -1;
            if (metric === 'grand') return st.grandTotal ?? -1;
            return st.sgpi ?? -1;
        };

        const eligible = ds.students.filter((st) => {
            if (scope !== 'all' && st.college !== scope) return false;
            if (!isPassed(st)) return false;
            return metricVal(st) > 0;
        });

        eligible.sort((a, b) => {
            const diff = metricVal(b) - metricVal(a);
            if (diff !== 0) return diff;
            const mDiff = (b.totalObtained ?? -1) - (a.totalObtained ?? -1);
            if (mDiff !== 0) return mDiff;
            const sDiff = (b.sgpi ?? -1) - (a.sgpi ?? -1);
            if (sDiff !== 0) return sDiff;
            return a.seatNo.localeCompare(b.seatNo);
        });

        // Competition ranking (ties get same rank)
        let currentRank = 0;
        let lastKey = '';
        const ranked = eligible.slice(0, limit).map((st, idx) => {
            const key = `${metricVal(st)}_${st.totalObtained}_${st.sgpi}`;
            if (key !== lastKey) {
                currentRank = idx + 1;
                lastKey = key;
            }
            return { rank: currentRank, student: st };
        });

        const scopeLabel = scope === 'all' ? 'All Colleges' : scope;
        const metricLabel = {
            sgpi: 'SGPI',
            marks: 'Semester Total Marks',
            cgpi: 'CGPI (Overall)',
            grand: 'Grand Aggregate Marks'
        }[metric];
        els.topperTableTitle.textContent = `Top ${ranked.length} — ${scopeLabel} (Ranked by ${metricLabel})`;

        // Render Top 3 Podium
        const medals = ['🥇 1st Place', '🥈 2nd Place', '🥉 3rd Place'];
        els.topperPodium.innerHTML = ranked.slice(0, 3).map((entry, idx) => {
            const st = entry.student;
            const mText = st.totalObtained !== null ? `${st.totalObtained}/${st.totalOutOf} (${st.percentage}%)` : '--';
            return `
            <div class="podium-card podium-${idx + 1}" data-seat="${escapeHtml(st.seatNo)}">
                <div class="podium-rank">
                    <span>${medals[idx]} (Rank #${entry.rank})</span>
                    <span class="badge badge-accent mono">${escapeHtml(st.seatNo)}</span>
                </div>
                <div class="podium-name">${escapeHtml(st.name)}</div>
                <div class="muted">${escapeHtml(st.college)}</div>
                <div class="podium-stats">
                    <span>SGPI: <strong class="text-accent">${st.sgpi !== null ? st.sgpi.toFixed(2) : '--'}</strong></span>
                    ${st.cgpi !== null ? `<span>CGPI: <strong>${st.cgpi.toFixed(2)}</strong></span>` : ''}
                    <span>Marks: <strong>${escapeHtml(mText)}</strong></span>
                </div>
            </div>`;
        }).join('');

        // Render Leaderboard Table
        els.toppersTableBody.innerHTML = ranked.map(({ rank, student: st }) => `
            <tr data-seat="${escapeHtml(st.seatNo)}">
                <td><strong>#${rank}</strong></td>
                <td class="mono">${escapeHtml(st.seatNo)}</td>
                <td><strong>${escapeHtml(st.name)}</strong></td>
                <td><span class="badge badge-muted">${escapeHtml(st.college)}</span></td>
                <td class="mono text-accent"><strong>${st.sgpi !== null ? st.sgpi.toFixed(2) : '--'}</strong></td>
                ${hasCgpi ? `<td class="mono">${st.cgpi !== null ? st.cgpi.toFixed(2) : '--'}</td>` : ''}
                <td class="mono">${st.totalObtained !== null ? `${st.totalObtained}/${st.totalOutOf}` : '--'}</td>
                <td class="mono text-success">${st.percentage !== null ? `${st.percentage}%` : '--'}</td>
                <td><button type="button" class="btn btn-ghost btn-sm">Marksheet</button></td>
            </tr>
        `).join('');
    }

    /* =========================================================
       TAB 3: SUBJECT TOPPERS
       ========================================================= */
    function renderSubjectToppers() {
        const ds = state.dataset;
        if (!ds || ds.subjects.length === 0) return;

        const code = state.activeSubjectCode || ds.subjects[0].code;
        els.subjectSelect.value = code;
        const scope = els.subjectCollegeFilter.value;
        const subMeta = ds.subjects.find((s) => s.code === code) || ds.subjects[0];

        // Update pill highlight
        els.subjectPills.querySelectorAll('.subject-pill').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.subCode === code);
        });

        const entries = [];
        let sum = 0;
        let validCount = 0;
        let passCount = 0;
        let oCount = 0;

        for (let i = 0; i < ds.students.length; i++) {
            const st = ds.students[i];
            if (scope !== 'all' && st.college !== scope) continue;
            const sub = st.subjects.find((x) => x.code === code);
            if (!sub) continue;

            const c1Score = sub.c1 && sub.c1.score !== null ? sub.c1.score : 0;
            const c2Score = sub.c2 && sub.c2.score !== null ? sub.c2.score : 0;
            const effTotal = sub.total !== null ? sub.total : null;

            if (sub.grade && sub.grade !== 'F' && sub.grade !== '--') passCount++;
            if (sub.grade === 'O') oCount++;

            if (effTotal !== null) {
                sum += effTotal;
                validCount++;
                entries.push({
                    student: st,
                    sub,
                    effTotal,
                    c1Score,
                    c2Score
                });
            }
        }

        entries.sort((a, b) =>
            b.effTotal - a.effTotal ||
            b.c1Score - a.c1Score ||
            (b.student.sgpi ?? -1) - (a.student.sgpi ?? -1) ||
            a.student.seatNo.localeCompare(b.student.seatNo)
        );

        const highest = entries.length ? entries[0].effTotal : 0;
        const avg = validCount ? (sum / validCount).toFixed(1) : '0';
        const appeared = ds.students.filter((st) => (scope === 'all' || st.college === scope) && st.subjects.some((x) => x.code === code)).length;
        const passPct = appeared ? ((passCount / appeared) * 100).toFixed(1) : '0';

        els.subjectStatsStrip.innerHTML = `
            <div class="stat-card">
                <div class="stat-card-label">Highest Marks</div>
                <div class="stat-card-val text-success">${highest} / ${subMeta.maxMarks}</div>
            </div>
            <div class="stat-card">
                <div class="stat-card-label">Average Marks</div>
                <div class="stat-card-val text-accent">${avg} / ${subMeta.maxMarks}</div>
            </div>
            <div class="stat-card">
                <div class="stat-card-label">Subject Pass Rate</div>
                <div class="stat-card-val">${passPct}% <span class="muted">(${passCount}/${appeared})</span></div>
            </div>
            <div class="stat-card">
                <div class="stat-card-label">'O' Grade Achievers</div>
                <div class="stat-card-val">${oCount.toLocaleString()}</div>
            </div>
        `;

        // Spotlight all tied #1 subject toppers
        const topOnes = entries.filter((e) => e.effTotal === highest).slice(0, 12);
        els.subjectTopSpotlight.innerHTML = topOnes.map((e) => `
            <div class="spotlight-card" data-seat="${escapeHtml(e.student.seatNo)}">
                <div>
                    <div class="badge badge-success" style="margin-bottom:0.4rem">🏆 Subject Topper (${escapeHtml(code)})</div>
                    <h4 style="font-size:1rem;margin-bottom:0.2rem">${escapeHtml(e.student.name)}</h4>
                    <div class="muted mono">${escapeHtml(e.student.seatNo)} • ${escapeHtml(e.student.college)}</div>
                </div>
                <div style="text-align:right">
                    <div style="font-size:1.55rem;font-weight:800" class="text-success mono">${e.effTotal}/${subMeta.maxMarks}</div>
                    <div class="muted">Grade: <strong>${escapeHtml(e.sub.grade)}</strong></div>
                </div>
            </div>
        `).join('');

        // Headers for C1 / C2
        els.thSubC1.textContent = subMeta.c1Max ? `${subMeta.c1Label || 'Head 1'} (/${subMeta.c1Max})` : 'Head 1';
        if (subMeta.c2Max > 0) {
            els.thSubC2.classList.remove('hidden');
            els.thSubC2.textContent = `${subMeta.c2Label || 'Head 2'} (/${subMeta.c2Max})`;
        } else {
            els.thSubC2.classList.add('hidden');
        }

        els.subjectTableTitle.textContent = `${subMeta.code} — ${subMeta.name} (Top 50)`;

        let rank = 0;
        let prevMarks = -1;
        els.subjectToppersBody.innerHTML = entries.slice(0, 50).map((e, idx) => {
            if (e.effTotal !== prevMarks) {
                rank = idx + 1;
                prevMarks = e.effTotal;
            }
            const c1Txt = e.sub.c1 ? e.sub.c1.raw : '--';
            const c2Txt = e.sub.c2 ? e.sub.c2.raw : '--';
            return `
            <tr data-seat="${escapeHtml(e.student.seatNo)}">
                <td><strong>#${rank}</strong></td>
                <td class="mono">${escapeHtml(e.student.seatNo)}</td>
                <td><strong>${escapeHtml(e.student.name)}</strong></td>
                <td><span class="badge badge-muted">${escapeHtml(e.student.college)}</span></td>
                <td class="mono">${escapeHtml(c1Txt)}</td>
                ${subMeta.c2Max > 0 ? `<td class="mono">${escapeHtml(c2Txt)}</td>` : ''}
                <td class="mono text-success"><strong>${e.effTotal} / ${subMeta.maxMarks}</strong></td>
                <td><span class="badge ${e.sub.grade === 'O' ? 'badge-success' : 'badge-accent'}">${escapeHtml(e.sub.grade)}</span></td>
                <td><button type="button" class="btn btn-ghost btn-sm">Marksheet</button></td>
            </tr>`;
        }).join('');
    }

    /* =========================================================
       TAB 4: ANALYTICS & COLLEGES
       ========================================================= */
    function renderAnalytics() {
        const ds = state.dataset;
        if (!ds) return;

        // Grade distribution across all subject entries
        const gradesOrder = ['O', 'A', 'B', 'C', 'D', 'E', 'P', 'P!', 'F'];
        const gradeCounts = Object.fromEntries(gradesOrder.map((g) => [g, 0]));
        let totalEntries = 0;

        const collegeAgg = new Map();

        for (let i = 0; i < ds.students.length; i++) {
            const st = ds.students[i];
            if (!collegeAgg.has(st.college)) {
                collegeAgg.set(st.college, { name: st.college, total: 0, pass: 0, sgpiSum: 0, sgpiCount: 0, maxSgpi: 0 });
            }
            const ca = collegeAgg.get(st.college);
            ca.total++;
            if (isPassed(st)) ca.pass++;
            if (st.sgpi !== null) {
                ca.sgpiSum += st.sgpi;
                ca.sgpiCount++;
                if (st.sgpi > ca.maxSgpi) ca.maxSgpi = st.sgpi;
            }

            for (let j = 0; j < st.subjects.length; j++) {
                const g = st.subjects[j].grade;
                const key = g === '--' ? 'F' : g;
                if (key in gradeCounts) {
                    gradeCounts[key]++;
                    totalEntries++;
                }
            }
        }

        const maxGradeCount = Math.max(1, ...Object.values(gradeCounts));
        els.gradeDistBars.innerHTML = gradesOrder
            .filter((g) => gradeCounts[g] > 0 || g !== 'P!')
            .map((g) => {
                const cnt = gradeCounts[g];
                const pct = totalEntries ? ((cnt / totalEntries) * 100).toFixed(1) : '0.0';
                const widthPct = ((cnt / maxGradeCount) * 100).toFixed(1);
                return `
                <div class="grade-bar-row">
                    <strong>Grade ${escapeHtml(g)}</strong>
                    <div class="grade-bar-track">
                        <div class="grade-bar-fill" style="width:${widthPct}%"></div>
                    </div>
                    <span class="mono">${cnt.toLocaleString()} (${pct}%)</span>
                </div>`;
            })
            .join('');

        const collegesArr = Array.from(collegeAgg.values()).sort((a, b) => {
            const pa = a.total ? a.pass / a.total : 0;
            const pb = b.total ? b.pass / b.total : 0;
            return pb - pa || b.maxSgpi - a.maxSgpi;
        });

        els.collegesTableBody.innerHTML = collegesArr.map((c, idx) => {
            const passPct = c.total ? ((c.pass / c.total) * 100).toFixed(1) : '0.0';
            const avgSgpi = c.sgpiCount ? (c.sgpiSum / c.sgpiCount).toFixed(2) : '-';
            return `
            <tr data-college="${escapeHtml(c.name)}">
                <td>${idx + 1}</td>
                <td><strong>${escapeHtml(c.name)}</strong></td>
                <td class="mono">${c.total.toLocaleString()}</td>
                <td class="mono">${c.pass.toLocaleString()}</td>
                <td class="mono text-success"><strong>${passPct}%</strong></td>
                <td class="mono text-accent">${c.maxSgpi ? c.maxSgpi.toFixed(2) : '-'}</td>
                <td class="mono">${avgSgpi}</td>
            </tr>`;
        }).join('');
    }

    /* =========================================================
       MARKSHEET MODAL & OFFICIAL PRINT SHEET
       ========================================================= */
    function openMarksheetBySeat(seatNo) {
        if (!state.dataset) return;
        const st = state.dataset.students.find((s) => s.seatNo === seatNo);
        if (!st) return;

        state.selectedStudent = st;
        const ds = state.dataset;
        const stInfo = getStatusInfo(st);

        els.modalSeatBadge.textContent = `Seat: ${st.seatNo}`;
        els.modalResultBadge.textContent = stInfo.label;
        els.modalResultBadge.className = `badge ${stInfo.cls}`;
        els.modalGenderBadge.classList.toggle('hidden', !st.isFemale);
        els.modalDiplomaBadge.classList.toggle('hidden', !st.isDiploma);

        const ordNotes = explainOrdinancesAndRemarks(st);
        const sgpiDisplay = st.sgpi !== null ? st.sgpi.toFixed(2) + (st.sgpiGrace || '') : '--';
        const marksDisplay = st.totalObtained !== null ? `${st.totalObtained}${st.totalGrace || ''} / ${st.totalOutOf}` : '--';

        const subjectRowsHtml = st.subjects.map((sub) => {
            const pct = sub.total !== null && sub.totalMax ? Math.min(100, Math.round((sub.total / sub.totalMax) * 100)) : 0;
            const c1Txt = sub.c1 ? `${sub.c1.raw} <span class="muted">/${sub.c1Max} (Min ${sub.c1Min})</span>` : '—';
            const c2Txt = sub.c2 && sub.c2Max > 0 ? `${sub.c2.raw} <span class="muted">/${sub.c2Max} (Min ${sub.c2Min})</span>` : '—';
            const totTxt = sub.total !== null ? `<strong>${sub.total}</strong> / ${sub.totalMax}` : '<span class="text-danger">--</span>';
            const gradeCls = sub.grade === 'F' || sub.grade === '--' ? 'badge-danger' : sub.grade === 'O' ? 'badge-success' : 'badge-accent';

            return `
            <tr>
                <td>
                    <div class="mono" style="font-weight:600">${escapeHtml(sub.code)}</div>
                    <div class="muted" style="font-size:0.8rem">${escapeHtml(sub.name)}</div>
                </td>
                <td class="mono">${c1Txt}<div class="muted" style="font-size:0.72rem">${escapeHtml(sub.c1Label || '')}</div></td>
                <td class="mono">${c2Txt}<div class="muted" style="font-size:0.72rem">${escapeHtml(sub.c2Label || '')}</div></td>
                <td class="mono">
                    ${totTxt}
                    <div class="ms-progress-track"><div class="ms-progress-fill" style="width:${pct}%"></div></div>
                </td>
                <td class="mono">${sub.credits || '-'}</td>
                <td><span class="badge ${gradeCls}">${escapeHtml(sub.grade)}</span></td>
                <td class="mono">${sub.gp !== null ? sub.gp : '--'}</td>
                <td class="mono">${sub.cgp !== null ? sub.cgp : '--'}</td>
            </tr>`;
        }).join('');

        let semHistoryHtml = '';
        if (st.semHistory) {
            const sems = Object.keys(st.semHistory);
            semHistoryHtml = `
            <div class="ms-header-card" style="margin-top:1.15rem;margin-bottom:0">
                <h4 style="margin-bottom:0.4rem">Previous Semesters Summary &amp; Cumulative Record</h4>
                <div class="sem-history-grid">
                    ${sems.map((sem) => {
                        const h = st.semHistory[sem];
                        return `
                        <div class="sem-box">
                            <strong>${escapeHtml(sem)}</strong>
                            <div>SGPI: <span class="mono text-accent">${h.sgpi !== null && h.sgpi !== undefined ? h.sgpi.toFixed(2) : '--'}</span></div>
                            <div>Marks: <span class="mono">${h.marks !== undefined ? `${h.marks}/${h.outOf}` : '--'}</span></div>
                            <div>Credits: <span class="mono">${h.credits ?? '--'}</span></div>
                        </div>`;
                    }).join('')}
                    <div class="sem-box" style="border-color:var(--accent)">
                        <strong>${escapeHtml(ds.semester || 'CURRENT')}</strong>
                        <div>SGPI: <span class="mono text-accent">${escapeHtml(sgpiDisplay)}</span></div>
                        <div>Marks: <span class="mono">${escapeHtml(marksDisplay)}</span></div>
                        <div>Credits: <span class="mono">${st.creditsEarned}</span></div>
                    </div>
                </div>
            </div>`;
        }

        els.modalBodyContent.innerHTML = `
            <div class="ms-header-card">
                <div class="ms-student-name">${escapeHtml(st.name)}</div>
                <div class="muted">${escapeHtml(ds.examTitle)}</div>
                <div class="ms-meta-grid">
                    <div><span class="muted">Seat Number:</span> <strong class="mono">${escapeHtml(st.seatNo)}</strong></div>
                    <div><span class="muted">College / Centre:</span> <strong>${escapeHtml(st.college)}</strong></div>
                    <div><span class="muted">Result Date:</span> <strong>${escapeHtml(ds.resultDate || '—')}</strong></div>
                </div>
            </div>

            <div class="ms-kpi-grid">
                <div class="stat-card">
                    <div class="stat-card-label">SGPI</div>
                    <div class="stat-card-val text-accent mono">${escapeHtml(sgpiDisplay)}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-label">Semester Total</div>
                    <div class="stat-card-val mono">${escapeHtml(marksDisplay)}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-label">Percentage</div>
                    <div class="stat-card-val text-success mono">${st.percentage !== null ? `${st.percentage}%` : '--'}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-card-label">Credits (ΣC / ΣCG)</div>
                    <div class="stat-card-val mono">${st.creditsEarned} / ${st.creditPoints}</div>
                </div>
                ${st.cgpi !== null || st.grandTotal !== null ? `
                <div class="stat-card">
                    <div class="stat-card-label">CGPI / Grand Total</div>
                    <div class="stat-card-val mono">${st.cgpi !== null ? st.cgpi.toFixed(2) + (st.cgpiGrace || '') : '--'} <span class="muted" style="font-size:0.8rem">${st.grandTotal ? `(${st.grandTotal}/${st.grandOutOf} • ${st.grandPercent}%)` : ''}</span></div>
                </div>` : ''}
            </div>

            ${ordNotes.length ? `<div class="ms-remark-box">${ordNotes.join('<br>')}</div>` : ''}

            <div class="table-card">
                <div class="table-header-bar">
                    <h3>Subject-Wise Marks &amp; Credits</h3>
                </div>
                <div class="table-scroll">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Course</th>
                                <th>Theory / Term Work</th>
                                <th>Internal / Oral / Prac</th>
                                <th>Total</th>
                                <th>C</th>
                                <th>Grade</th>
                                <th>GP</th>
                                <th>C×GP</th>
                            </tr>
                        </thead>
                        <tbody>${subjectRowsHtml}</tbody>
                    </table>
                </div>
            </div>

            ${semHistoryHtml}
        `;

        populatePrintMarksheet(st, ds);
        if (typeof els.marksheetDialog.showModal === 'function') {
            els.marksheetDialog.showModal();
        } else {
            els.marksheetDialog.setAttribute('open', '');
        }
    }

    function populatePrintMarksheet(st, ds) {
        const stInfo = getStatusInfo(st);
        const sgpiDisplay = st.sgpi !== null ? st.sgpi.toFixed(2) + (st.sgpiGrace || '') : '--';
        const marksDisplay = st.totalObtained !== null ? `${st.totalObtained}${st.totalGrace || ''} / ${st.totalOutOf}` : '--';

        const rows = st.subjects.map((sub, i) => {
            const c1 = sub.c1 ? `${sub.c1.raw} / ${sub.c1Max} (Min ${sub.c1Min})` : '—';
            const c2 = sub.c2 && sub.c2Max > 0 ? `${sub.c2.raw} / ${sub.c2Max} (Min ${sub.c2Min})` : '—';
            const tot = sub.total !== null ? `${sub.total} / ${sub.totalMax}` : `-- / ${sub.totalMax}`;
            return `
            <tr>
                <td class="num">${i + 1}</td>
                <td><strong>${escapeHtml(sub.code)}</strong></td>
                <td>${escapeHtml(sub.name)}</td>
                <td class="num">${escapeHtml(c1)}</td>
                <td class="num">${escapeHtml(c2)}</td>
                <td class="num"><strong>${escapeHtml(tot)}</strong></td>
                <td class="num">${sub.credits || '-'}</td>
                <td class="num"><strong>${escapeHtml(sub.grade)}</strong></td>
                <td class="num">${sub.gp !== null ? sub.gp : '--'}</td>
                <td class="num">${sub.cgp !== null ? sub.cgp : '--'}</td>
            </tr>`;
        }).join('');

        let semPrintHtml = '';
        if (st.semHistory) {
            const sems = Object.keys(st.semHistory);
            semPrintHtml = `
            <table class="pm-sem-table">
                <thead>
                    <tr>
                        <th>Semester</th>
                        ${sems.map((s) => `<th>${escapeHtml(s)}</th>`).join('')}
                        <th>${escapeHtml(ds.semester || 'CURR')}</th>
                        <th>CGPI</th>
                        <th>Aggregate</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td><strong>SGPI</strong></td>
                        ${sems.map((s) => `<td>${st.semHistory[s].sgpi !== null && st.semHistory[s].sgpi !== undefined ? st.semHistory[s].sgpi.toFixed(2) : '--'}</td>`).join('')}
                        <td><strong>${escapeHtml(sgpiDisplay)}</strong></td>
                        <td rowspan="2"><strong>${st.cgpi !== null ? escapeHtml(st.cgpi.toFixed(2) + (st.cgpiGrace || '')) : '--'}</strong></td>
                        <td rowspan="2"><strong>${st.grandTotal ? `${st.grandTotal}/${st.grandOutOf}<br>(${st.grandPercent}%)` : '--'}</strong></td>
                    </tr>
                    <tr>
                        <td><strong>Marks</strong></td>
                        ${sems.map((s) => `<td>${st.semHistory[s].marks !== undefined ? `${st.semHistory[s].marks}/${st.semHistory[s].outOf}` : '--'}</td>`).join('')}
                        <td><strong>${escapeHtml(marksDisplay)}</strong></td>
                    </tr>
                </tbody>
            </table>`;
        }

        els.printMarksheet.innerHTML = `
        <div class="pm-sheet">
            <div class="pm-header">
                <div class="pm-uni">University of Mumbai</div>
                <div class="pm-doc-title">Provisional Statement of Marks</div>
                <div class="pm-exam">${escapeHtml(ds.examTitle)}</div>
            </div>

            <table class="pm-info-grid">
                <tr>
                    <td class="pm-info-label">Candidate Name</td>
                    <td colspan="3"><strong>${escapeHtml(st.name)}</strong> ${st.isFemale ? '(Female)' : ''}</td>
                </tr>
                <tr>
                    <td class="pm-info-label">Seat Number</td>
                    <td><strong class="mono">${escapeHtml(st.seatNo)}</strong></td>
                    <td class="pm-info-label">College / Centre</td>
                    <td><strong>${escapeHtml(st.college)}</strong></td>
                </tr>
                <tr>
                    <td class="pm-info-label">Result Date</td>
                    <td>${escapeHtml(ds.resultDate || '—')}</td>
                    <td class="pm-info-label">Category</td>
                    <td>${st.isDiploma ? 'Diploma Lateral Entry Student' : 'Regular'}</td>
                </tr>
            </table>

            <table class="pm-marks-table">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Code</th>
                        <th style="text-align:left">Course Title</th>
                        <th>Th / TW<br>(Obt/Max/Min)</th>
                        <th>IA / Or / Pr<br>(Obt/Max/Min)</th>
                        <th>Total<br>(Obt/Max)</th>
                        <th>Cr (C)</th>
                        <th>Grade</th>
                        <th>GP</th>
                        <th>C×GP</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>

            <div class="pm-summary-box">
                <span>Total Marks: ${escapeHtml(marksDisplay)} ${st.percentage !== null ? `(${st.percentage}%)` : ''}</span>
                <span>Credits (ΣC): ${st.creditsEarned}</span>
                <span>Credit Points (ΣCG): ${st.creditPoints}</span>
                <span>SGPI: ${escapeHtml(sgpiDisplay)}</span>
                <span>Result: ${escapeHtml(stInfo.label)}</span>
            </div>

            ${semPrintHtml}

            <div class="pm-legend">
                <strong>Abbreviations &amp; Ordinances:</strong>
                E / +: Exemption (Passed earlier) • A/ABS: Absent • F: Fails • P: Passes • P!: Passed per R-8566 •
                #: O.229 (NSS/Sports/Cultural) • @: O.5042/O.5043 Grace • *: O.5045 Grace •
                RLE: Reserve for Lower Exam • RPV: Provisional • ADC: Admission Cancelled • RCC: O.5050.
            </div>

            <div class="pm-footer">
                <span>Source Gazette: ${escapeHtml(ds.fileName)}</span>
                <span>Printed on ${new Date().toLocaleDateString()} • Computer-generated from MU Gazette PDF (For Informational Use Only)</span>
            </div>
        </div>`;
    }

    /* =========================================================
       TAB SWITCHING & EVENT LISTENERS
       ========================================================= */
    function switchTab(tabId) {
        state.activeTab = tabId;
        document.querySelectorAll('.tab-btn').forEach((btn) => {
            const active = btn.dataset.tab === tabId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('.tab-panel').forEach((panel) => {
            panel.classList.toggle('hidden', panel.id !== tabId);
            panel.classList.toggle('active', panel.id === tabId);
        });
    }

    function debounce(fn, ms) {
        let timer;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), ms);
        };
    }

    function bindEvents() {
        // Navigation
        els.brandHome.addEventListener('click', () => {
            if (state.dataset) showDashboardView();
            else showUploadView();
        });
        els.navUploadBtn.addEventListener('click', showUploadView);
        els.backToDashBtn.addEventListener('click', showDashboardView);

        els.datasetSelect.addEventListener('change', (e) => {
            if (e.target.value) loadDatasetById(e.target.value);
        });

        els.navClearCacheBtn.addEventListener('click', async () => {
            if (!confirm('Remove all cached Mumbai University PDF results from your browser?')) return;
            await MUResultDB.clearAll();
            state.dataset = null;
            await refreshCachedList();
            showUploadView();
        });

        // Upload dropzone
        els.browsePdfBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            els.pdfFileInput.click();
        });
        els.dropZone.addEventListener('click', () => els.pdfFileInput.click());
        els.dropZone.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                els.pdfFileInput.click();
            }
        });
        els.pdfFileInput.addEventListener('change', (e) => {
            if (e.target.files.length) handleFilesUpload(e.target.files);
        });

        ['dragenter', 'dragover'].forEach((evt) => {
            els.dropZone.addEventListener(evt, (e) => {
                e.preventDefault();
                els.dropZone.classList.add('dragover');
            });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            els.dropZone.addEventListener(evt, (e) => {
                e.preventDefault();
                els.dropZone.classList.remove('dragover');
            });
        });
        els.dropZone.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files.length) {
                handleFilesUpload(e.dataTransfer.files);
            }
        });

        els.cancelParseBtn.addEventListener('click', () => {
            if (state.parseAbort) state.parseAbort.abort();
        });

        // Cached library actions
        els.cachedList.addEventListener('click', async (e) => {
            const openBtn = e.target.closest('[data-open-id]');
            if (openBtn) {
                await loadDatasetById(openBtn.dataset.openId);
                return;
            }
            const delBtn = e.target.closest('[data-del-id]');
            if (delBtn) {
                const id = delBtn.dataset.delId;
                await MUResultDB.deleteDataset(id);
                if (state.dataset && state.dataset.id === id) {
                    state.dataset = null;
                }
                await refreshCachedList();
                if (!state.dataset) {
                    els.backToDashBtn.classList.add('hidden');
                }
            }
        });

        // Tabs
        document.querySelectorAll('.tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => switchTab(btn.dataset.tab));
        });

        // Search & Filters
        const debouncedSearch = debounce(applySearchFilters, 130);
        els.searchInput.addEventListener('input', debouncedSearch);
        els.clearSearchBtn.addEventListener('click', () => {
            els.searchInput.value = '';
            applySearchFilters();
            els.searchInput.focus();
        });
        els.searchCollegeFilter.addEventListener('change', applySearchFilters);
        els.searchStatusFilter.addEventListener('change', applySearchFilters);
        els.searchSort.addEventListener('change', applySearchFilters);
        els.loadMoreBtn.addEventListener('click', () => {
            state.searchShown += PAGE_SIZE;
            renderSearchResults();
        });

        // Toppers
        els.topperCollegeFilter.addEventListener('change', renderToppers);
        els.topperMetric.addEventListener('change', renderToppers);
        els.topperLimit.addEventListener('change', renderToppers);

        // Subject Toppers
        els.subjectSelect.addEventListener('change', (e) => {
            state.activeSubjectCode = e.target.value;
            renderSubjectToppers();
        });
        els.subjectCollegeFilter.addEventListener('change', renderSubjectToppers);
        els.subjectPills.addEventListener('click', (e) => {
            const pill = e.target.closest('[data-sub-code]');
            if (!pill) return;
            state.activeSubjectCode = pill.dataset.subCode;
            renderSubjectToppers();
        });

        // Analytics click college -> filter Search to that college
        els.collegesTableBody.addEventListener('click', (e) => {
            const row = e.target.closest('tr[data-college]');
            if (!row) return;
            els.searchCollegeFilter.value = row.dataset.college;
            switchTab('searchTab');
            applySearchFilters();
        });

        // Open Marksheet from any card / podium / table row
        document.addEventListener('click', (e) => {
            const target = e.target.closest('[data-seat]');
            if (target && !target.closest('#marksheetDialog')) {
                openMarksheetBySeat(target.dataset.seat);
            }
        });

        // Marksheet Modal controls
        els.closeModalBtn.addEventListener('click', () => els.marksheetDialog.close());
        els.marksheetDialog.addEventListener('click', (e) => {
            if (e.target === els.marksheetDialog) {
                els.marksheetDialog.close();
            }
        });
        els.printMarksheetBtn.addEventListener('click', () => {
            window.print();
        });
    }

    async function init() {
        bindEvents();
        await refreshCachedList();

        const activeId = MUResultDB.getActiveId();
        if (activeId && state.cachedList.some((d) => d.id === activeId)) {
            const ok = await loadDatasetById(activeId);
            if (ok) return;
        }
        if (state.cachedList.length > 0) {
            const ok = await loadDatasetById(state.cachedList[0].id);
            if (ok) return;
        }
        showUploadView();
    }

    document.addEventListener('DOMContentLoaded', init);
})();
