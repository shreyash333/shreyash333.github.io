(() => {
    const $ = (id) => document.getElementById(id);
    const els = {
        dropZone: $('dropZone'), imgInput: $('imgInput'), browseBtn: $('browseBtn'),
        controlsSection: $('controlsSection'), formatSelect: $('formatSelect'),
        qualityRange: $('qualityRange'), qualityVal: $('qualityVal'),
        maxWidthInput: $('maxWidthInput'), convertAllBtn: $('convertAllBtn'),
        clearBtn: $('clearBtn'), resultsList: $('resultsList')
    };

    const items = [];

    function fmtBytes(b) {
        if (!b) return '0 B';
        const u = ['B', 'KB', 'MB'];
        let i = 0, v = b;
        while (v >= 1024 && i < 2) { v /= 1024; i++; }
        return `${v.toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
    }

    function addFiles(fileList) {
        const imgs = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
        if (!imgs.length) return;
        for (const f of imgs) {
            items.push({ file: f, origUrl: URL.createObjectURL(f), outBlob: null, outUrl: null, w: 0, h: 0 });
        }
        els.controlsSection.classList.remove('hidden');
        convertAll();
    }

    function convertOne(item, mime, quality, maxW) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                let w = img.naturalWidth, h = img.naturalHeight;
                if (maxW && maxW > 0 && w > maxW) {
                    h = Math.round((h * maxW) / w);
                    w = maxW;
                }
                const c = document.createElement('canvas');
                c.width = w; c.height = h;
                const cx = c.getContext('2d');
                if (mime === 'image/jpeg') {
                    cx.fillStyle = '#ffffff';
                    cx.fillRect(0, 0, w, h);
                }
                cx.drawImage(img, 0, 0, w, h);
                c.toBlob((blob) => {
                    if (item.outUrl) URL.revokeObjectURL(item.outUrl);
                    item.outBlob = blob;
                    item.outUrl = blob ? URL.createObjectURL(blob) : null;
                    item.w = w; item.h = h;
                    resolve();
                }, mime, quality);
            };
            img.src = item.origUrl;
        });
    }

    async function convertAll() {
        const mime = els.formatSelect.value;
        const quality = parseInt(els.qualityRange.value, 10) / 100;
        const maxW = parseInt(els.maxWidthInput.value, 10) || 0;
        const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';

        await Promise.all(items.map((it) => convertOne(it, mime, quality, maxW)));

        els.resultsList.innerHTML = items.map((it, idx) => {
            const outSize = it.outBlob ? it.outBlob.size : 0;
            const diffPct = it.file.size ? Math.round(((it.file.size - outSize) / it.file.size) * 100) : 0;
            const outName = it.file.name.replace(/\.[^.]+$/, '') + '.' + ext;
            return `
            <article class="img-card">
                <img class="img-preview" src="${it.outUrl || it.origUrl}" alt="Preview">
                <div>
                    <div style="font-weight:700;word-break:break-all;font-size:0.9rem">${outName}</div>
                    <div class="muted mono">${it.w}×${it.h}</div>
                </div>
                <div class="stats-row mono">
                    <span>${fmtBytes(it.file.size)} → <strong>${fmtBytes(outSize)}</strong></span>
                    <span class="saved-badge">${diffPct >= 0 ? `-${diffPct}%` : `+${Math.abs(diffPct)}%`}</span>
                </div>
                <a class="btn btn-primary btn-sm" href="${it.outUrl}" download="${outName}" data-dl-idx="${idx}">⬇ Download ${ext.toUpperCase()}</a>
            </article>`;
        }).join('');
    }

    els.browseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.imgInput.click(); });
    els.dropZone.addEventListener('click', () => els.imgInput.click());
    els.imgInput.addEventListener('change', (e) => { if (e.target.files.length) addFiles(e.target.files); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => els.dropZone.addEventListener(ev, (e) => { e.preventDefault(); els.dropZone.classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach((ev) => els.dropZone.addEventListener(ev, (e) => { e.preventDefault(); els.dropZone.classList.remove('dragover'); }));
    els.dropZone.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
    els.qualityRange.addEventListener('input', () => { els.qualityVal.textContent = `${els.qualityRange.value}%`; });
    els.convertAllBtn.addEventListener('click', convertAll);
    els.formatSelect.addEventListener('change', convertAll);
    els.clearBtn.addEventListener('click', () => {
        items.forEach((it) => { URL.revokeObjectURL(it.origUrl); if (it.outUrl) URL.revokeObjectURL(it.outUrl); });
        items.length = 0;
        els.resultsList.innerHTML = '';
        els.controlsSection.classList.add('hidden');
    });
})();
