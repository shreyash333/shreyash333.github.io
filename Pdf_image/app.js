(() => {
    const $ = (id) => document.getElementById(id);
    if (typeof pdfjsLib !== 'undefined' && window.location.protocol !== 'file:') {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    }

    const els = {
        img2pdfPanel: $('img2pdfPanel'), pdf2imgPanel: $('pdf2imgPanel'),
        imgDrop: $('imgDrop'), imgFilesInput: $('imgFilesInput'), imgBrowseBtn: $('imgBrowseBtn'),
        imgWork: $('imgWork'), pageSizeSelect: $('pageSizeSelect'), clearImgsBtn: $('clearImgsBtn'),
        buildPdfBtn: $('buildPdfBtn'), imgThumbList: $('imgThumbList'),
        pdfDrop: $('pdfDrop'), pdfFileInput: $('pdfFileInput'), pdfBrowseBtn: $('pdfBrowseBtn'),
        exportImgFmt: $('exportImgFmt'), exportScale: $('exportScale'), pdfPagesGrid: $('pdfPagesGrid')
    };

    const images = [];

    document.querySelectorAll('.tab').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            const m = btn.dataset.mode;
            els.img2pdfPanel.classList.toggle('hidden', m !== 'img2pdf');
            els.pdf2imgPanel.classList.toggle('hidden', m !== 'pdf2img');
        });
    });

    function addImages(list) {
        const valid = Array.from(list).filter((f) => f.type.startsWith('image/'));
        for (const f of valid) images.push({ file: f, url: URL.createObjectURL(f) });
        renderImages();
    }

    function renderImages() {
        els.imgWork.classList.toggle('hidden', images.length === 0);
        els.imgThumbList.innerHTML = images.map((it, idx) => `
            <div class="thumb-card">
                <img src="${it.url}" alt="Image">
                <div class="muted" style="word-break:break-all">${idx + 1}. ${it.file.name}</div>
                <div class="row">
                    <button type="button" class="btn btn-ghost btn-sm" data-up="${idx}" ${idx === 0 ? 'disabled' : ''}>←</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-dn="${idx}" ${idx === images.length - 1 ? 'disabled' : ''}>→</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-rm="${idx}">✕</button>
                </div>
            </div>
        `).join('');
    }

    async function imageToPngBytes(fileUrl) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                c.getContext('2d').drawImage(img, 0, 0);
                c.toBlob(async (b) => resolve({ bytes: await b.arrayBuffer(), w: c.width, h: c.height }), 'image/png');
            };
            img.src = fileUrl;
        });
    }

    async function buildPdf() {
        if (!images.length) return;
        els.buildPdfBtn.disabled = true;
        els.buildPdfBtn.textContent = 'Building PDF...';
        try {
            const doc = await PDFLib.PDFDocument.create();
            const mode = els.pageSizeSelect.value;

            for (const it of images) {
                let embedded;
                if (it.file.type === 'image/jpeg') {
                    embedded = await doc.embedJpg(await it.file.arrayBuffer());
                } else if (it.file.type === 'image/png') {
                    embedded = await doc.embedPng(await it.file.arrayBuffer());
                } else {
                    const png = await imageToPngBytes(it.url);
                    embedded = await doc.embedPng(png.bytes);
                }

                const { width, height } = embedded.scale(1);
                if (mode === 'fit') {
                    const p = doc.addPage([width, height]);
                    p.drawImage(embedded, { x: 0, y: 0, width, height });
                } else {
                    const A4_W = 595.28, A4_H = 841.89, PAD = 28;
                    const p = doc.addPage([A4_W, A4_H]);
                    const scale = Math.min((A4_W - PAD * 2) / width, (A4_H - PAD * 2) / height, 1);
                    const dw = width * scale, dh = height * scale;
                    p.drawImage(embedded, { x: (A4_W - dw) / 2, y: (A4_H - dh) / 2, width: dw, height: dh });
                }
            }

            const outBytes = await doc.save();
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'images-merged.pdf';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } finally {
            els.buildPdfBtn.disabled = false;
            els.buildPdfBtn.textContent = 'Create & Download PDF';
        }
    }

    async function convertPdfToImages(file) {
        if (!file) return;
        els.pdfPagesGrid.innerHTML = '<div class="muted">Rendering PDF pages...</div>';
        const buf = await file.arrayBuffer();
        const doc = await pdfjsLib.getDocument({
            data: buf,
            disableWorker: window.location.protocol === 'file:',
            verbosity: 0
        }).promise;
        const mime = els.exportImgFmt.value;
        const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
        const scale = parseFloat(els.exportScale.value) || 2;
        const baseName = file.name.replace(/\.pdf$/i, '');

        els.pdfPagesGrid.innerHTML = '';
        for (let p = 1; p <= doc.numPages; p++) {
            const page = await doc.getPage(p);
            const vp = page.getViewport({ scale });
            const canvas = document.createElement('canvas');
            canvas.width = vp.width; canvas.height = vp.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            const dataUrl = canvas.toDataURL(mime, 0.92);
            const outName = `${baseName}-page-${p}.${ext}`;

            const card = document.createElement('div');
            card.className = 'page-card';
            card.innerHTML = `
                <img src="${dataUrl}" alt="Page ${p}">
                <div class="muted">Page ${p} / ${doc.numPages}</div>
                <a class="btn btn-primary btn-sm" href="${dataUrl}" download="${outName}">⬇ Download Page ${p}</a>
            `;
            els.pdfPagesGrid.appendChild(card);
        }
        try { await doc.destroy(); } catch {}
    }

    els.imgBrowseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.imgFilesInput.click(); });
    els.imgDrop.addEventListener('click', () => els.imgFilesInput.click());
    els.imgFilesInput.addEventListener('change', (e) => { if (e.target.files.length) addImages(e.target.files); e.target.value = ''; });
    els.clearImgsBtn.addEventListener('click', () => {
        images.forEach((x) => URL.revokeObjectURL(x.url));
        images.length = 0; renderImages();
    });
    els.imgThumbList.addEventListener('click', (e) => {
        const up = e.target.closest('[data-up]');
        if (up) { const i = +up.dataset.up; [images[i - 1], images[i]] = [images[i], images[i - 1]]; renderImages(); return; }
        const dn = e.target.closest('[data-dn]');
        if (dn) { const i = +dn.dataset.dn; [images[i + 1], images[i]] = [images[i], images[i + 1]]; renderImages(); return; }
        const rm = e.target.closest('[data-rm]');
        if (rm) { images.splice(+rm.dataset.rm, 1); renderImages(); }
    });
    els.buildPdfBtn.addEventListener('click', buildPdf);

    els.pdfBrowseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.pdfFileInput.click(); });
    els.pdfDrop.addEventListener('click', () => els.pdfFileInput.click());
    els.pdfFileInput.addEventListener('change', (e) => { if (e.target.files[0]) convertPdfToImages(e.target.files[0]); e.target.value = ''; });
})();
