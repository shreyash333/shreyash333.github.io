/**
 * MergePDF Studio — 100% Client-Side PDF Merger, Reorderer & Page Extractor
 * Uses pdf-lib for lossless client-side merging and PDF.js for first-page thumbnails.
 */
(() => {
    const $ = (id) => document.getElementById(id);

    const els = {
        dropZone: $('dropZone'),
        pdfInput: $('pdfInput'),
        browseBtn: $('browseBtn'),
        errorBox: $('errorBox'),
        workspace: $('workspace'),
        filesCountPill: $('filesCountPill'),
        pagesCountPill: $('pagesCountPill'),
        outputName: $('outputName'),
        addMoreBtn: $('addMoreBtn'),
        clearAllBtn: $('clearAllBtn'),
        mergeBtn: $('mergeBtn'),
        pdfList: $('pdfList'),
        mergeStatus: $('mergeStatus')
    };

    const items = []; // { id, file, name, size, bytes, pageCount, range, rotation, thumbUrl }
    let nextId = 1;

    if (typeof pdfjsLib !== 'undefined' && window.location.protocol !== 'file:') {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatBytes(bytes) {
        if (!bytes) return '0 B';
        const u = ['B', 'KB', 'MB', 'GB'];
        let i = 0, v = bytes;
        while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
        return `${v.toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
    }

    function parsePageRange(rangeStr, totalPages) {
        const clean = (rangeStr || '').trim().toLowerCase();
        if (!clean || clean === 'all') {
            return Array.from({ length: totalPages }, (_, i) => i);
        }
        const indices = [];
        const seen = new Set();
        const parts = clean.split(',');
        for (const rawPart of parts) {
            const part = rawPart.trim();
            if (!part) continue;
            const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
            if (m) {
                let a = parseInt(m[1], 10);
                let b = parseInt(m[2], 10);
                const step = a <= b ? 1 : -1;
                for (let p = a; step > 0 ? p <= b : p >= b; p += step) {
                    if (p >= 1 && p <= totalPages && !seen.has(p - 1)) {
                        seen.add(p - 1);
                        indices.push(p - 1);
                    }
                }
            } else if (/^\d+$/.test(part)) {
                const p = parseInt(part, 10);
                if (p >= 1 && p <= totalPages && !seen.has(p - 1)) {
                    seen.add(p - 1);
                    indices.push(p - 1);
                }
            }
        }
        return indices;
    }

    async function generateThumbnail(bytes) {
        if (typeof pdfjsLib === 'undefined') return null;
        try {
            const doc = await pdfjsLib.getDocument({
                data: bytes.slice(0),
                disableWorker: window.location.protocol === 'file:',
                verbosity: 0
            }).promise;
            const page = await doc.getPage(1);
            const vp = page.getViewport({ scale: 0.35 });
            const canvas = document.createElement('canvas');
            canvas.width = vp.width;
            canvas.height = vp.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            const dataUrl = canvas.toDataURL('image/png');
            try { await doc.destroy(); } catch {}
            return dataUrl;
        } catch {
            return null;
        }
    }

    async function addFiles(fileList) {
        els.errorBox.classList.add('hidden');
        els.mergeStatus.classList.add('hidden');
        const pdfFiles = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf');
        if (pdfFiles.length === 0) {
            els.errorBox.textContent = 'Please select valid PDF files (.pdf).';
            els.errorBox.classList.remove('hidden');
            return;
        }

        for (const file of pdfFiles) {
            try {
                const buf = await file.arrayBuffer();
                const bytes = new Uint8Array(buf);
                const pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: false });
                const pageCount = pdfDoc.getPageCount();
                const thumbUrl = await generateThumbnail(bytes);
                items.push({
                    id: nextId++,
                    name: file.name,
                    size: file.size,
                    bytes,
                    pageCount,
                    range: 'all',
                    rotation: 0,
                    thumbUrl
                });
            } catch (err) {
                els.errorBox.textContent = `Could not load "${file.name}": ${err.message || 'Encrypted or invalid PDF.'}`;
                els.errorBox.classList.remove('hidden');
            }
        }
        renderList();
    }

    function updateSummary() {
        let totalOutPages = 0;
        for (const it of items) {
            totalOutPages += parsePageRange(it.range, it.pageCount).length;
        }
        els.filesCountPill.textContent = `${items.length} file${items.length === 1 ? '' : 's'}`;
        els.pagesCountPill.textContent = `${totalOutPages} output page${totalOutPages === 1 ? '' : 's'}`;
        els.mergeBtn.disabled = items.length === 0 || totalOutPages === 0;
    }

    function renderList() {
        els.workspace.classList.toggle('hidden', items.length === 0);
        if (items.length === 0) return;

        els.pdfList.innerHTML = items.map((it, idx) => `
            <div class="pdf-item" data-id="${it.id}">
                <div class="thumb-box">
                    ${it.thumbUrl ? `<img src="${it.thumbUrl}" alt="Page 1 preview" style="width:100%;height:100%;object-fit:cover">` : `<span>#${idx + 1}</span>`}
                </div>
                <div class="pdf-info">
                    <h3>${idx + 1}. ${escapeHtml(it.name)}</h3>
                    <div class="muted">${it.pageCount} page${it.pageCount === 1 ? '' : 's'} • ${formatBytes(it.size)}</div>
                    <div class="pdf-controls-row">
                        <label class="mini-field">
                            <span>Pages:</span>
                            <input type="text" data-range-id="${it.id}" value="${escapeHtml(it.range)}" placeholder="all or 1-3,5" title="e.g. all or 1-3, 5">
                        </label>
                        <label class="mini-field">
                            <span>Rotate:</span>
                            <select data-rot-id="${it.id}">
                                <option value="0" ${it.rotation === 0 ? 'selected' : ''}>0°</option>
                                <option value="90" ${it.rotation === 90 ? 'selected' : ''}>90° CW</option>
                                <option value="180" ${it.rotation === 180 ? 'selected' : ''}>180°</option>
                                <option value="270" ${it.rotation === 270 ? 'selected' : ''}>270° CW</option>
                            </select>
                        </label>
                    </div>
                </div>
                <div class="pdf-item-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-move-down="${idx}" ${idx === items.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
                    <button type="button" class="btn btn-danger-ghost btn-sm" data-remove="${idx}" title="Remove">✕</button>
                </div>
            </div>
        `).join('');

        updateSummary();
    }

    async function mergeAndDownload() {
        if (items.length === 0) return;
        els.mergeBtn.disabled = true;
        els.mergeBtn.textContent = 'Merging...';
        els.mergeStatus.classList.add('hidden');
        els.errorBox.classList.add('hidden');

        try {
            const outPdf = await PDFLib.PDFDocument.create();
            let totalCopied = 0;

            for (const it of items) {
                const indices = parsePageRange(it.range, it.pageCount);
                if (indices.length === 0) continue;

                const srcPdf = await PDFLib.PDFDocument.load(it.bytes);
                const copiedPages = await outPdf.copyPages(srcPdf, indices);
                for (const page of copiedPages) {
                    if (it.rotation !== 0) {
                        const curRot = page.getRotation().angle || 0;
                        page.setRotation(PDFLib.degrees((curRot + it.rotation) % 360));
                    }
                    outPdf.addPage(page);
                    totalCopied++;
                }
            }

            if (totalCopied === 0) {
                throw new Error('No valid pages selected in the page range inputs.');
            }

            const outBytes = await outPdf.save();
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            let outFileName = (els.outputName.value || 'merged-document.pdf').trim();
            if (!outFileName.toLowerCase().endsWith('.pdf')) outFileName += '.pdf';

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = outFileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);

            els.mergeStatus.textContent = `Merged ${totalCopied} pages into "${outFileName}" (${formatBytes(blob.size)})!`;
            els.mergeStatus.classList.remove('hidden');
        } catch (err) {
            els.errorBox.textContent = err.message || 'Failed to merge PDFs.';
            els.errorBox.classList.remove('hidden');
        } finally {
            els.mergeBtn.textContent = 'Merge & Download PDF';
            updateSummary();
        }
    }

    function bindEvents() {
        els.browseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.pdfInput.click(); });
        els.addMoreBtn.addEventListener('click', () => els.pdfInput.click());
        els.dropZone.addEventListener('click', () => els.pdfInput.click());
        els.pdfInput.addEventListener('change', (e) => {
            if (e.target.files.length) addFiles(e.target.files);
            e.target.value = '';
        });

        ['dragenter', 'dragover'].forEach((evt) => {
            els.dropZone.addEventListener(evt, (e) => { e.preventDefault(); els.dropZone.classList.add('dragover'); });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            els.dropZone.addEventListener(evt, (e) => { e.preventDefault(); els.dropZone.classList.remove('dragover'); });
        });
        els.dropZone.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        });

        els.clearAllBtn.addEventListener('click', () => {
            items.length = 0;
            els.mergeStatus.classList.add('hidden');
            renderList();
        });

        els.pdfList.addEventListener('input', (e) => {
            const inp = e.target.closest('[data-range-id]');
            if (!inp) return;
            const id = parseInt(inp.dataset.rangeId, 10);
            const it = items.find((x) => x.id === id);
            if (it) {
                it.range = inp.value;
                updateSummary();
            }
        });

        els.pdfList.addEventListener('change', (e) => {
            const sel = e.target.closest('[data-rot-id]');
            if (!sel) return;
            const id = parseInt(sel.dataset.rotId, 10);
            const it = items.find((x) => x.id === id);
            if (it) it.rotation = parseInt(sel.value, 10) || 0;
        });

        els.pdfList.addEventListener('click', (e) => {
            const up = e.target.closest('[data-move-up]');
            if (up) {
                const i = parseInt(up.dataset.moveUp, 10);
                if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; renderList(); }
                return;
            }
            const down = e.target.closest('[data-move-down]');
            if (down) {
                const i = parseInt(down.dataset.moveDown, 10);
                if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; renderList(); }
                return;
            }
            const rem = e.target.closest('[data-remove]');
            if (rem) {
                const i = parseInt(rem.dataset.remove, 10);
                items.splice(i, 1);
                renderList();
            }
        });

        els.mergeBtn.addEventListener('click', mergeAndDownload);
    }

    document.addEventListener('DOMContentLoaded', bindEvents);
})();
