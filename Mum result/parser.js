/**
 * Client-side Mumbai University Gazette PDF Parser (uses PDF.js).
 * Dynamically supports both MU Choice-Based Gazette layouts:
 *  - Format A: Tabular multi-column layout (e.g., Sem VIII Choice-Based)
 *  - Format B: Multi-row grid layout with '|' separators (e.g., Sem VII Choice-Based)
 */
const MUParser = (() => {
    const GRADE_POINTS = { O: 10, A: 9, B: 8, C: 7, D: 6, E: 5, P: 4, F: 0 };

    function initPdfJs() {
        if (typeof pdfjsLib === 'undefined') {
            throw new Error('PDF.js library failed to load.');
        }
        if (window.location.protocol !== 'file:') {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
        }
    }

    /**
     * Reconstruct fixed-width text lines from PDF.js textContent items,
     * preserving exact horizontal spacing and column alignment.
     */
    function reconstructLines(items) {
        if (!items || items.length === 0) return [];

        // Group items by Y coordinate (PDF Y increases upward)
        const rows = [];
        let charW = 4.2;
        let charWFound = false;

        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (!charWFound && it.str && it.str.trim().length >= 6 && it.width > 0) {
                const est = it.width / it.str.length;
                if (est > 2.5 && est < 8.0) {
                    charW = est;
                    charWFound = true;
                }
            }
        }

        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const str = it.str;
            if (!str || str.trim() === '') continue; // Ignore pure-whitespace spacer items; x-gaps restore exact spaces
            const x = it.transform[4];
            const y = it.transform[5];

            // Find matching row within 2.0pt Y tolerance
            let targetRow = null;
            for (let r = rows.length - 1; r >= 0; r--) {
                if (Math.abs(rows[r].y - y) <= 2.0) {
                    targetRow = rows[r];
                    break;
                }
                if (rows[r].y - y > 20) break;
            }
            if (!targetRow) {
                targetRow = { y, items: [] };
                rows.push(targetRow);
            }
            targetRow.items.push({ x, width: it.width || 0, str });
        }

        if (rows.length === 0) return [];

        // Sort top-to-bottom (descending Y)
        rows.sort((a, b) => b.y - a.y);

        // Determine page left margin X from actual non-whitespace items
        let baseX = Infinity;
        for (let r = 0; r < rows.length; r++) {
            for (let j = 0; j < rows[r].items.length; j++) {
                const ix = rows[r].items[j].x;
                if (ix >= 0 && ix < baseX) baseX = ix;
            }
        }
        if (!isFinite(baseX)) baseX = 36.0;

        const lines = new Array(rows.length);
        for (let r = 0; r < rows.length; r++) {
            const rowItems = rows[r].items;
            rowItems.sort((a, b) => a.x - b.x);
            let line = '';
            let cursorX = baseX;
            for (let j = 0; j < rowItems.length; j++) {
                const it = rowItems[j];
                const gap = it.x - cursorX;
                if (gap > charW * 0.55) {
                    const spaces = Math.round(gap / charW);
                    if (spaces > 0) line += ' '.repeat(spaces);
                }
                line += it.str;
                const w = it.width > 0 ? it.width : it.str.length * charW;
                cursorX = Math.max(cursorX, it.x + w);
            }
            lines[r] = line;
        }
        return lines;
    }

    function parsePageHeader(lines) {
        let examTitle = '';
        let semester = '';
        let branch = '';
        let examSession = '';
        let college = '';
        let resultDate = '';

        for (let i = 0; i < Math.min(lines.length, 20); i++) {
            const line = lines[i];
            if (!examTitle && line.includes('OFFICE REGISTER')) {
                const m = line.match(/OFFICE REGISTER FOR THE\s+(.+)/i);
                if (m) {
                    examTitle = m[1].trim();
                    const semM = examTitle.match(/\(SEM\s*[-:]?\s*([IVX\d]+)\)/i);
                    if (semM) semester = 'SEM ' + semM[1].toUpperCase();
                    const brM = examTitle.match(/^(.+?)\s*\(SEM/i);
                    if (brM) branch = brM[1].trim();
                    const sesM = examTitle.match(/HELD IN\s+(.+)$/i);
                    if (sesM) examSession = sesM[1].trim();
                }
            }
            if (!college && line.includes('COLLEGE/CENTRE')) {
                const cm = line.match(/COLLEGE\/CENTRE\s+NAME\s*:?\s*(.+?)(?:\s{2,}RESULT DATE|$)/i);
                if (cm) {
                    college = cm[1].replace(/^:+/, '').trim();
                }
            }
            if (!resultDate && line.includes('RESULT DATE')) {
                const rm = line.match(/RESULT DATE\s*:-\s*(.+)$/i);
                if (rm) resultDate = rm[1].trim();
            }
        }
        return { examTitle, semester, branch, examSession, college, resultDate };
    }

    function parseMarkToken(rawToken) {
        const t = (rawToken || '').trim();
        if (!t || t === '--' || t === '-') {
            return { raw: t || '--', score: null, flag: '', isAbsent: false, isExempt: false, isFail: false };
        }
        if (/^(A|AB|ABS)$/i.test(t)) {
            return { raw: t, score: 0, flag: 'ABS', isAbsent: true, isExempt: false, isFail: true };
        }
        const m = t.match(/^(\d+)([A-Z+\-*#@!]*)$/i);
        if (m) {
            const score = parseInt(m[1], 10);
            const flag = (m[2] || '').toUpperCase();
            return {
                raw: t,
                score,
                flag,
                isAbsent: false,
                isExempt: flag.includes('E') || flag.includes('+'),
                isFail: flag.includes('F')
            };
        }
        return { raw: t, score: null, flag: '', isAbsent: false, isExempt: false, isFail: false };
    }

    function cleanStudentName(rawName) {
        let name = rawName.trim().replace(/\s{2,}/g, ' ');
        let isFemale = false;
        if (name.startsWith('/')) {
            isFemale = true;
            name = name.slice(1).trim();
        }
        return { name, isFemale };
    }

    function parseFormatA_Page(lines, headerMeta) {
        // Locate <Course-I> ... header
        let hdrIdx = -1;
        for (let i = 0; i < Math.min(lines.length, 30); i++) {
            if (/<\s*Course-I\s*>/i.test(lines[i])) {
                hdrIdx = i;
                break;
            }
        }
        if (hdrIdx === -1) return [];

        const hdrLine = lines[hdrIdx];
        const colMatches = [...hdrLine.matchAll(/<\s*Course-[IVX\d]+\s*>/gi)];
        if (colMatches.length === 0) return [];

        const bounds = colMatches.map((m, idx) => {
            const start = m.index;
            const end = start + m[0].length;
            const bStart = idx === 0 ? Math.max(0, start - 2) : Math.floor((colMatches[idx - 1].index + colMatches[idx - 1][0].length + start) / 2);
            const bEnd = idx + 1 < colMatches.length ? Math.floor((end + colMatches[idx + 1].index) / 2) : end + 3;
            return [bStart, bEnd];
        });
        const tailStart = bounds[bounds.length - 1][1];

        // Parse component labels & max/min from the next 2 lines
        const comp1Line = lines[hdrIdx + 1] || '';
        const comp2Line = lines[hdrIdx + 2] || '';
        const outOfM = comp2Line.match(/OUT OF\s+(\d+)/i);
        const pageOutOf = outOfM ? parseInt(outOfM[1], 10) : 750;

        const colConfigs = bounds.map(([bs, be]) => {
            const s1 = comp1Line.slice(bs, be).trim();
            const s2 = comp2Line.slice(bs, be).trim();
            const m1 = s1.match(/([A-Za-z\/]+)\((\d+)\/(\d+)\)/);
            const m2 = s2.match(/([A-Za-z\/]+)\((\d+)\/(\d+)\)/);
            const c1Max = m1 ? parseInt(m1[2], 10) : 0;
            const c1Min = m1 ? parseInt(m1[3], 10) : 0;
            const c2Max = m2 ? parseInt(m2[2], 10) : 0;
            const c2Min = m2 ? parseInt(m2[3], 10) : 0;
            return {
                c1Label: m1 ? m1[1] : 'Th',
                c1Max,
                c1Min,
                c2Label: m2 ? m2[1] : 'In',
                c2Max,
                c2Min,
                totalMax: c1Max + c2Max
            };
        });

        // Parse course codes and names between dashed lines below header
        let courseEndIdx = hdrIdx + 4;
        const pageCourses = [];
        let seenDash = false;
        for (let i = hdrIdx + 3; i < Math.min(lines.length, hdrIdx + 20); i++) {
            const l = lines[i];
            if (/^\s*-{40,}/.test(l)) {
                if (!seenDash) {
                    seenDash = true;
                    continue;
                } else {
                    courseEndIdx = i;
                    break;
                }
            }
            if (seenDash) {
                const matches = [...l.matchAll(/(\d{2})\.\s+([A-Z0-9]+)\s+(.+?)(?=\s{2,}\d{2}\.|$)/g)];
                for (const cm of matches) {
                    pageCourses.push({
                        slot: cm[1],
                        code: cm[2].trim(),
                        name: cm[3].trim()
                    });
                }
            }
        }

        // Split remaining lines into student blocks by dashed lines
        const students = [];
        let block = [];
        const flushBlock = () => {
            if (block.length === 0) return;
            const seatIdx = block.findIndex((l) => /^\s*\d{7}\s+[/A-Z]/.test(l));
            if (seatIdx === -1) {
                block = [];
                return;
            }
            const seatM = block[seatIdx].match(/^\s*(\d{7})\s+(.+)/);
            const seatNo = seatM[1];
            const { name, isFemale } = cleanStudentName(seatM[2]);

            const dlines = [];
            let footerStartIdx = block.length;
            for (let i = seatIdx + 1; i < block.length; i++) {
                const l = block[i];
                if (/SGPI:|CREDITS:|MARKS:|DIPLOMA STUDENT|\/-\s*FEMALE|G:Grade/i.test(l)) {
                    footerStartIdx = i;
                    break;
                }
                if (l.trim() !== '') {
                    dlines.push(l);
                }
            }

            if (dlines.length >= 4) {
                let r1 = dlines[0];
                let r2 = dlines[1];
                let r2Wrap = '';
                let r3, r4;
                if (dlines.length >= 5 && dlines[2].slice(0, tailStart).trim() === '') {
                    r2Wrap = dlines[2];
                    r3 = dlines[3];
                    r4 = dlines[4];
                } else {
                    r3 = dlines[2];
                    r4 = dlines[3];
                }

                const subjects = [];
                for (let ci = 0; ci < bounds.length; ci++) {
                    const [bs, be] = bounds[ci];
                    const cfg = colConfigs[ci];
                    const courseMeta = pageCourses[ci] || { code: `COURSE-${ci + 1}`, name: `Course ${ci + 1}` };
                    const c1 = parseMarkToken(r1.slice(bs, be));
                    const c2 = parseMarkToken(r2.slice(bs, be));
                    const totStr = r3.slice(bs, be).trim();
                    const total = /^\d+$/.test(totStr) ? parseInt(totStr, 10) : null;

                    const gSeg = r4.slice(bs, be).trim();
                    const gm = gSeg.match(/^(\d+|-)\s+([A-Z+\-!]+|-)\s+(\d+|--)\s+(\d+|--)$/);
                    const credits = gm && gm[1] !== '-' ? parseInt(gm[1], 10) : 0;
                    const grade = gm ? gm[2] : '--';
                    const gp = gm && gm[3] !== '--' ? parseInt(gm[3], 10) : null;
                    const cgp = gm && gm[4] !== '--' ? parseInt(gm[4], 10) : null;

                    subjects.push({
                        code: courseMeta.code,
                        name: courseMeta.name,
                        c1Label: cfg.c1Label,
                        c1Max: cfg.c1Max,
                        c1Min: cfg.c1Min,
                        c1,
                        c2Label: cfg.c2Label,
                        c2Max: cfg.c2Max,
                        c2Min: cfg.c2Min,
                        c2,
                        total,
                        totalMax: cfg.totalMax,
                        credits,
                        grade,
                        gp,
                        cgp
                    });
                }

                // Parse right-tail of r2 (+ r2Wrap)
                const tail2 = (r2.slice(tailStart) + ' ' + r2Wrap.slice(tailStart)).trim();
                let result = 'N/A';
                let remark = '';
                let totalObtained = null;
                let totalGrace = '';

                const t2m = tail2.match(/^(P!|P|F|ABS|AB|NULL)\b\s*(.*)$/i);
                if (t2m) {
                    result = t2m[1].toUpperCase();
                    let rest = (t2m[2] || '').trim();
                    const totM = rest.match(/(\d+|--)\s*([#@*]\d+)?\s*$/);
                    if (totM) {
                        if (totM[1] !== '--') totalObtained = parseInt(totM[1], 10);
                        totalGrace = totM[2] || '';
                        remark = rest.slice(0, totM.index).trim();
                    } else {
                        remark = rest;
                    }
                }

                // Parse right-tail of r4 (äC, äCG, SGPI)
                const tail4 = r4.slice(tailStart).trim();
                const t4m = tail4.match(/^(\d+|--)\s+(\d+|--)\s+([\d.]+|--)\s*([#@*][\d.]*)?/);
                const creditsEarned = t4m && t4m[1] !== '--' ? parseInt(t4m[1], 10) : 0;
                const creditPoints = t4m && t4m[2] !== '--' ? parseInt(t4m[2], 10) : 0;
                const sgpi = t4m && t4m[3] !== '--' ? parseFloat(t4m[3]) : null;
                const sgpiGrace = t4m && t4m[4] ? t4m[4] : '';

                // Parse footer (Diploma, Sem I-VII history, CGPI, Grand Total)
                const footerText = block.slice(footerStartIdx).join('\n');
                const isDiploma = /DIPLOMA STUDENT/i.test(footerText);

                const semHistory = {};
                const sgpiLineM = footerText.match(/SGPI:\s*(.+)/);
                if (sgpiLineM) {
                    for (const sm of sgpiLineM[1].matchAll(/(SEM-[IVX]+):\s*([\d.]+|--)/g)) {
                        semHistory[sm[1]] = semHistory[sm[1]] || {};
                        semHistory[sm[1]].sgpi = sm[2] !== '--' ? parseFloat(sm[2]) : null;
                    }
                }
                const credLineM = footerText.match(/CREDITS:\s*(.+)/);
                if (credLineM) {
                    for (const cm of credLineM[1].matchAll(/(SEM-[IVX]+):\s*(\d+|--)/g)) {
                        semHistory[cm[1]] = semHistory[cm[1]] || {};
                        semHistory[cm[1]].credits = cm[2] !== '--' ? parseInt(cm[2], 10) : null;
                    }
                }
                const marksLineM = footerText.match(/MARKS:\s*(.+)/);
                if (marksLineM) {
                    for (const mm of marksLineM[1].matchAll(/(SEM-[IVX]+):\s*(\d+)\/(\d+)/g)) {
                        semHistory[mm[1]] = semHistory[mm[1]] || {};
                        semHistory[mm[1]].marks = parseInt(mm[2], 10);
                        semHistory[mm[1]].outOf = parseInt(mm[3], 10);
                    }
                }

                const cgpiM = footerText.match(/CGPI:\s*([\d.]+|--)(?:\s*([#@*][\d.]*))?/);
                const cgpi = cgpiM && cgpiM[1] !== '--' ? parseFloat(cgpiM[1]) : null;
                const cgpiGrace = cgpiM && cgpiM[2] ? cgpiM[2] : '';

                const grandM = footerText.match(/TOTAL:\s*(\d+)\/(\d+)\s*\(([\d.]+)%\)/);
                const grandTotal = grandM ? parseInt(grandM[1], 10) : null;
                const grandOutOf = grandM ? parseInt(grandM[2], 10) : null;
                const grandPercent = grandM ? parseFloat(grandM[3]) : null;

                students.push({
                    seatNo,
                    name,
                    isFemale,
                    isDiploma,
                    college: headerMeta.college || 'Unknown',
                    result,
                    remark,
                    totalObtained,
                    totalOutOf: pageOutOf,
                    totalGrace,
                    percentage: totalObtained !== null && pageOutOf ? +((totalObtained / pageOutOf) * 100).toFixed(2) : null,
                    creditsEarned,
                    creditPoints,
                    sgpi,
                    sgpiGrace,
                    cgpi,
                    cgpiGrace,
                    grandTotal,
                    grandOutOf,
                    grandPercent,
                    semHistory: Object.keys(semHistory).length ? semHistory : null,
                    subjects
                });
            }
            block = [];
        };

        for (let i = courseEndIdx + 1; i < lines.length; i++) {
            const l = lines[i];
            if (/^\s*-{40,}/.test(l)) {
                flushBlock();
            } else {
                block.push(l);
            }
        }
        flushBlock();

        return students;
    }

    function parseFormatB_Page(lines, headerMeta) {
        // Parse 1..8 course definitions and header max/min layout
        const baseCourses = {};
        let courseEndIdx = -1;
        const headerSpecLines = [];
        let inHeaderGrid = false;
        let inCoursesList = false;

        for (let i = 0; i < Math.min(lines.length, 32); i++) {
            const l = lines[i];
            if (/SEAT_NO\s+NAME/i.test(l)) {
                inHeaderGrid = true;
                continue;
            }
            if (inHeaderGrid && /^\s*-{40,}/.test(l)) {
                inHeaderGrid = false;
                inCoursesList = true;
                continue;
            }
            if (inHeaderGrid) {
                if (/^\s*\d+\/\d+/.test(l)) {
                    headerSpecLines.push(l);
                }
                continue;
            }
            if (inCoursesList) {
                if (/^\s*-{40,}/.test(l)) {
                    courseEndIdx = i;
                    break;
                }
                const matches = [...l.matchAll(/(\d+)\.\s*([A-Z0-9]+)\s*:?\s*(.+?)(?=\s{2,}\d+\.|$)/g)];
                for (const cm of matches) {
                    baseCourses[cm[1]] = {
                        code: cm[2].trim(),
                        name: cm[3].replace(/:$/, '').trim()
                    };
                }
            }
        }

        if (courseEndIdx === -1) return [];

        // Cell regexes for Format B (handles E, F, +, *, #, @, !, Z flags)
        const cell2Re = /^\s*([A\d]+|--)([EF\*#@!+Z]*)\s*\(([^)]+)\)\s*([A\d]+|--)([EF\*#@!+Z]*)\s*\(([^)]+)\)\s*(\d+|--)\s+(\d+|--)\s+([A-Z+\-!]+|--)\s+(\d+|--)\s+(\d+|--)/i;
        const cell1Re = /^\s*([A\d]+|--)([EF\*#@!+Z]*)\s*\(([^)]+)\)\s+(\d+|--)\s+([A-Z+\-!]+|--)\s+(\d+|--)\s+(\d+|--)/i;

        function parseCell2(seg, meta, cfg) {
            const m = (seg || '').match(cell2Re);
            if (!m) return null;
            const c1 = parseMarkToken(m[1] + m[2]);
            const c2 = parseMarkToken(m[4] + m[5]);
            return {
                code: meta.code,
                name: meta.name,
                c1Label: cfg.c1Label,
                c1Max: cfg.c1Max,
                c1Min: cfg.c1Min,
                c1,
                c2Label: cfg.c2Label,
                c2Max: cfg.c2Max,
                c2Min: cfg.c2Min,
                c2,
                total: m[7] !== '--' ? parseInt(m[7], 10) : null,
                totalMax: cfg.totalMax,
                credits: m[8] !== '--' ? parseInt(m[8], 10) : 0,
                grade: m[9],
                gp: m[10] !== '--' ? parseInt(m[10], 10) : null,
                cgp: m[11] !== '--' ? parseInt(m[11], 10) : null
            };
        }

        function parseCell1(seg, meta, cfg) {
            const m = (seg || '').match(cell1Re);
            if (!m) return null;
            const c1 = parseMarkToken(m[1] + m[2]);
            return {
                code: meta.code,
                name: meta.name,
                c1Label: cfg.c1Label,
                c1Max: cfg.c1Max,
                c1Min: cfg.c1Min,
                c1,
                c2Label: '',
                c2Max: 0,
                c2Min: 0,
                c2: null,
                total: c1.score,
                totalMax: cfg.c1Max,
                credits: m[4] !== '--' ? parseInt(m[4], 10) : 0,
                grade: m[5],
                gp: m[6] !== '--' ? parseInt(m[6], 10) : null,
                cgp: m[7] !== '--' ? parseInt(m[7], 10) : null
            };
        }

        // Derive slot configs dynamically from headerSpecLines when present, fallback to standard MU Sem VII specs
        const slotDefaults = [
            { c1Label: 'Th', c1Max: 80, c1Min: 32, c2Label: 'In', c2Max: 20, c2Min: 8, totalMax: 100 },
            { c1Label: 'Tw', c1Max: 25, c1Min: 10, c2Label: '', c2Max: 0, c2Min: 0, totalMax: 25 },
            { c1Label: 'Th', c1Max: 80, c1Min: 32, c2Label: 'In', c2Max: 20, c2Min: 8, totalMax: 100 },
            { c1Label: 'Th', c1Max: 80, c1Min: 32, c2Label: 'In', c2Max: 20, c2Min: 8, totalMax: 100 },
            { c1Label: 'Tw', c1Max: 25, c1Min: 10, c2Label: 'Or/Pr', c2Max: 25, c2Min: 10, totalMax: 50 },
            { c1Label: 'Th', c1Max: 80, c1Min: 32, c2Label: 'In', c2Max: 20, c2Min: 8, totalMax: 100 },
            { c1Label: 'Th', c1Max: 80, c1Min: 32, c2Label: 'In', c2Max: 20, c2Min: 8, totalMax: 100 },
            { c1Label: 'Tw', c1Max: 25, c1Min: 10, c2Label: 'Or/Pr', c2Max: 25, c2Min: 10, totalMax: 50 },
            { c1Label: 'Tw', c1Max: 25, c1Min: 10, c2Label: 'Or/Pr', c2Max: 25, c2Min: 10, totalMax: 50 },
            { c1Label: 'Tw', c1Max: 50, c1Min: 20, c2Label: 'Or', c2Max: 25, c2Min: 10, totalMax: 75 }
        ];

        const students = [];
        let block = [];
        const flushBlock = () => {
            if (block.length === 0) return;
            const seatIdx = block.findIndex((l) => /^\s*\d{7}\s+[/A-Z]/.test(l));
            if (seatIdx === -1) {
                block = [];
                return;
            }
            const blockHead = block.slice(0, seatIdx).join(' ');
            const deptM = blockHead.match(/\(DEPT\.ELEC\.\s*:\s*\d+\s*:\s*([A-Z0-9]+)\s*:\s*([^)]+)\)/i);
            const instM = blockHead.match(/\(INST\.ELEC\.\s*:\s*\d+\s*:\s*([A-Z0-9]+)\s*:\s*([^)]+)\)/i);

            const seatM = block[seatIdx].match(/^\s*(\d{7})\s+(.+)/);
            const seatNo = seatM[1];
            const { name, isFemale } = cleanStudentName(seatM[2]);

            const markRows = [];
            let totalObtained = null;
            let totalOutOf = 750;
            let totalGrace = '';
            let creditsEarned = 0;
            let creditPoints = 0;
            let sgpi = null;
            let remark = '';
            let hasStarGrace = false;

            for (let i = seatIdx + 1; i < block.length; i++) {
                const l = block[i];
                const st = l.trim();
                if (!st) continue;
                if (/\/-\s*FEMALE|G:grade|MARKS\s*:/i.test(l)) break;

                const totM = l.match(/Total Marks obtained\s+(\d+|--)\s*([#@*]\d+)?\s*\/\s*(\d+)/i);
                if (totM) {
                    if (totM[1] !== '--') totalObtained = parseInt(totM[1], 10);
                    totalGrace = totM[2] || '';
                    totalOutOf = parseInt(totM[3], 10);
                    continue;
                }
                if (/^[@#*][\d\s@#*]*$/.test(st)) {
                    if (st.includes('*')) hasStarGrace = true;
                    continue;
                }
                if (l.includes('|') || /\([OABCDEFP!]{1,2}\)/.test(l)) {
                    markRows.push(l);
                    continue;
                }
                if (/^(RPV|ADC|RLE|RR|NULL)$/i.test(st)) {
                    remark = st.toUpperCase();
                    continue;
                }
                const gpaM = st.match(/^(\d+)\s+(\d+)\s+([\d.]+|--)$/);
                if (gpaM) {
                    creditsEarned = parseInt(gpaM[1], 10);
                    creditPoints = parseInt(gpaM[2], 10);
                    sgpi = gpaM[3] !== '--' ? parseFloat(gpaM[3]) : null;
                }
            }

            if (markRows.length === 4) {
                const p0 = markRows[0].split('|');
                const p1 = markRows[1].split('|');
                const p2 = markRows[2].split('|');
                const p3 = markRows[3].split('|');

                const c1Meta = baseCourses['1'] || { code: 'COURSE-1', name: 'Course I' };
                const c2Meta = baseCourses['2'] || { code: 'COURSE-2', name: 'Course II' };
                const c3Meta = baseCourses['3'] || { code: 'COURSE-3', name: 'Course III' };
                const c4Meta = deptM ? { code: deptM[1].trim(), name: deptM[2].trim() } : (baseCourses['4'] || { code: 'DEPT-ELEC', name: 'Department Elective' });
                const c5Meta = instM ? { code: instM[1].trim(), name: instM[2].trim() } : (baseCourses['5'] || { code: 'INST-ELEC', name: 'Institute Elective' });
                const c6Meta = baseCourses['6'] || { code: 'COURSE-6', name: 'Course VI' };
                const c7Meta = baseCourses['7'] || { code: 'COURSE-7', name: 'Course VII' };
                const c8Meta = baseCourses['8'] || { code: 'COURSE-8', name: 'Course VIII' };

                const c1TwMeta = { code: `${c1Meta.code}-TW`, name: `${c1Meta.name} (Term Work)` };
                const c3LabMeta = { code: `${c3Meta.code}-LAB`, name: `${c3Meta.name} (Lab / TW+Pr)` };

                const subjects = [
                    parseCell2(p0[0], c1Meta, slotDefaults[0]),
                    parseCell1(p0[1], c1TwMeta, slotDefaults[1]),
                    parseCell2(p0[2], c2Meta, slotDefaults[2]),
                    parseCell2(p1[0], c3Meta, slotDefaults[3]),
                    parseCell2(p1[1], c3LabMeta, slotDefaults[4]),
                    parseCell2(p1[2], c4Meta, slotDefaults[5]),
                    parseCell2(p2[0], c5Meta, slotDefaults[6]),
                    parseCell2(p2[2], c6Meta, slotDefaults[7]),
                    parseCell2(p3[0], c7Meta, slotDefaults[8]),
                    parseCell2(p3[1], c8Meta, slotDefaults[9])
                ].filter(Boolean);

                let result = (p0[3] || '').trim().toUpperCase() || 'N/A';
                if (!remark && p1[3] && p1[3].trim()) {
                    remark = p1[3].trim().toUpperCase();
                }
                if (hasStarGrace && !totalGrace) totalGrace = '*';

                students.push({
                    seatNo,
                    name,
                    isFemale,
                    isDiploma: false,
                    college: headerMeta.college || 'Unknown',
                    result,
                    remark,
                    totalObtained,
                    totalOutOf,
                    totalGrace,
                    percentage: totalObtained !== null && totalOutOf ? +((totalObtained / totalOutOf) * 100).toFixed(2) : null,
                    creditsEarned,
                    creditPoints,
                    sgpi,
                    sgpiGrace: '',
                    cgpi: null,
                    cgpiGrace: '',
                    grandTotal: null,
                    grandOutOf: null,
                    grandPercent: null,
                    semHistory: null,
                    subjects
                });
            }
            block = [];
        };

        for (let i = courseEndIdx + 1; i < lines.length; i++) {
            const l = lines[i];
            if (/^\s*-{40,}/.test(l)) {
                flushBlock();
            } else {
                block.push(l);
            }
        }
        flushBlock();

        return students;
    }

    function detectFormat(lines) {
        const joined = lines.slice(0, 22).join('\n');
        if (/<\s*Course-[IVX\d]+\s*>/i.test(joined)) return 'FORMAT_A';
        if (/Course\s+I\s*-+>/i.test(joined) || /\d+\/\d+\s+\d+\/\d+\s+\d+/.test(joined)) return 'FORMAT_B';
        return null;
    }

    async function parsePDF(file, { onProgress, signal } = {}) {
        initPdfJs();
        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({
            data: arrayBuffer,
            disableWorker: window.location.protocol === 'file:',
            verbosity: 0
        });

        const pdf = await loadingTask.promise;
        const pageCount = pdf.numPages;

        const allStudents = [];
        const collegeSet = new Set();
        const subjectMap = new Map();
        let meta = {
            examTitle: '',
            semester: '',
            branch: '',
            examSession: '',
            resultDate: '',
            format: ''
        };

        const BATCH_SIZE = 16;
        let processed = 0;

        for (let start = 1; start <= pageCount; start += BATCH_SIZE) {
            if (signal && signal.aborted) {
                try { await pdf.destroy(); } catch {}
                throw new DOMException('Parsing cancelled', 'AbortError');
            }

            const end = Math.min(pageCount, start + BATCH_SIZE - 1);
            const pagePromises = [];
            for (let p = start; p <= end; p++) {
                pagePromises.push(
                    pdf.getPage(p).then(async (page) => {
                        const tc = await page.getTextContent({ normalizeWhitespace: false });
                        page.cleanup();
                        return reconstructLines(tc.items);
                    })
                );
            }

            const batchLines = await Promise.all(pagePromises);

            for (let b = 0; b < batchLines.length; b++) {
                const lines = batchLines[b];
                if (lines.length === 0) continue;

                const headerMeta = parsePageHeader(lines);
                if (!meta.examTitle && headerMeta.examTitle) {
                    meta.examTitle = headerMeta.examTitle;
                    meta.semester = headerMeta.semester;
                    meta.branch = headerMeta.branch;
                    meta.examSession = headerMeta.examSession;
                }
                if (!meta.resultDate && headerMeta.resultDate) {
                    meta.resultDate = headerMeta.resultDate;
                }

                const fmt = detectFormat(lines);
                if (!fmt) continue;
                if (!meta.format) meta.format = fmt;

                const pageStudents = fmt === 'FORMAT_A'
                    ? parseFormatA_Page(lines, headerMeta)
                    : parseFormatB_Page(lines, headerMeta);

                for (let s = 0; s < pageStudents.length; s++) {
                    const st = pageStudents[s];
                    allStudents.push(st);
                    if (st.college) collegeSet.add(st.college);
                    for (let j = 0; j < st.subjects.length; j++) {
                        const sub = st.subjects[j];
                        if (!subjectMap.has(sub.code)) {
                            subjectMap.set(sub.code, {
                                code: sub.code,
                                name: sub.name,
                                maxMarks: sub.totalMax,
                                c1Label: sub.c1Label,
                                c1Max: sub.c1Max,
                                c2Label: sub.c2Label,
                                c2Max: sub.c2Max
                            });
                        }
                    }
                }
            }

            processed = end;
            if (onProgress) {
                onProgress({
                    page: processed,
                    totalPages: pageCount,
                    studentCount: allStudents.length,
                    examTitle: meta.examTitle
                });
            }

            // Yield to keep UI responsive
            await new Promise((r) => setTimeout(r, 0));
        }

        try { await pdf.destroy(); } catch {}

        if (allStudents.length === 0) {
            throw new Error('No Mumbai University student result records were detected in this PDF. Please verify this is an official MU Choice-Based Office Register PDF.');
        }

        // Sort colleges naturally by numeric code if present (e.g. 10:MHSSCE before 116:CSM INST)
        const colleges = Array.from(collegeSet).sort((a, b) => {
            const na = parseInt(a, 10);
            const nb = parseInt(b, 10);
            if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
            return a.localeCompare(b);
        });

        const subjects = Array.from(subjectMap.values());

        let passCount = 0;
        let failCount = 0;
        let sgpiSum = 0;
        let sgpiCount = 0;
        let maxSgpi = 0;

        for (let i = 0; i < allStudents.length; i++) {
            const st = allStudents[i];
            if (st.result === 'P' || st.result === 'P!') passCount++;
            else failCount++;
            if (st.sgpi !== null) {
                sgpiSum += st.sgpi;
                sgpiCount++;
                if (st.sgpi > maxSgpi) maxSgpi = st.sgpi;
            }
        }

        return {
            id: `${file.name}__${file.size}__${file.lastModified}`,
            fileName: file.name,
            fileSize: file.size,
            pageCount,
            uploadedAt: Date.now(),
            examTitle: meta.examTitle || file.name,
            semester: meta.semester || 'MU Result',
            branch: meta.branch || '',
            examSession: meta.examSession || '',
            resultDate: meta.resultDate || '',
            format: meta.format,
            colleges,
            subjects,
            stats: {
                total: allStudents.length,
                passCount,
                failCount,
                passRate: +((passCount / allStudents.length) * 100).toFixed(1),
                avgSgpi: sgpiCount ? +(sgpiSum / sgpiCount).toFixed(2) : 0,
                maxSgpi
            },
            students: allStudents
        };
    }

    return {
        parsePDF,
        GRADE_POINTS
    };
})();
