/**
 * CleanCut — 100% Client-Side Background Remover
 * Features:
 *  - Instant offline Smart Border Flood-Fill & Global Color-Key removal with feathering
 *  - Interactive Eyedropper + Erase / Restore manual brush
 *  - Optional AI Subject Cutout via MediaPipe Selfie Segmenter when online (HTTP/HTTPS)
 *  - Background color preview & transparent PNG export
 */
(() => {
    const $ = (id) => document.getElementById(id);

    const els = {
        uploadCard: $('uploadCard'),
        dropZone: $('dropZone'),
        imageInput: $('imageInput'),
        browseBtn: $('browseBtn'),
        editorSection: $('editorSection'),
        imgDimsPill: $('imgDimsPill'),
        modeStatusPill: $('modeStatusPill'),
        newImageBtn: $('newImageBtn'),
        resetBtn: $('resetBtn'),
        canvasStage: $('canvasStage'),
        previewCanvas: $('previewCanvas'),
        autoFloodBtn: $('autoFloodBtn'),
        aiPortraitBtn: $('aiPortraitBtn'),
        aiNotice: $('aiNotice'),
        globalColorCheck: $('globalColorCheck'),
        toleranceSlider: $('toleranceSlider'),
        toleranceVal: $('toleranceVal'),
        featherSlider: $('featherSlider'),
        featherVal: $('featherVal'),
        brushSizeSlider: $('brushSizeSlider'),
        brushSizeVal: $('brushSizeVal'),
        customBgColor: $('customBgColor'),
        downloadPngBtn: $('downloadPngBtn'),
        downloadBgBtn: $('downloadBgBtn')
    };

    const ctx = els.previewCanvas.getContext('2d', { willReadFrequently: true });

    const state = {
        fileName: 'cutout',
        width: 0,
        height: 0,
        origData: null,     // Uint8ClampedArray (original RGBA)
        alphaMask: null,    // Uint8ClampedArray (0..255 per pixel)
        targetRgb: null,    // [r, g, b]
        tool: 'eyedropper', // 'eyedropper' | 'erase' | 'restore'
        previewBg: 'transparent',
        isPainting: false,
        segmenter: null
    };

    function colorDist(r1, g1, b1, r2, g2, b2) {
        const dr = r1 - r2;
        const dg = g1 - g2;
        const db = b1 - b2;
        // Perceptual weighted Euclidean distance
        return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
    }

    function detectBorderColor(data, w, h) {
        // Sample pixels along all 4 edges and pick the most frequent quantized bucket
        const buckets = new Map();
        const addPixel = (x, y) => {
            const idx = (y * w + x) * 4;
            const r = data[idx], g = data[idx + 1], b = data[idx + 2];
            const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
            let entry = buckets.get(key);
            if (!entry) {
                entry = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
                buckets.set(key, entry);
            }
            entry.count++;
            entry.rSum += r;
            entry.gSum += g;
            entry.bSum += b;
        };

        const stepX = Math.max(1, Math.floor(w / 80));
        const stepY = Math.max(1, Math.floor(h / 80));
        for (let x = 0; x < w; x += stepX) { addPixel(x, 0); addPixel(x, h - 1); }
        for (let y = 0; y < h; y += stepY) { addPixel(0, y); addPixel(w - 1, y); }

        let best = null;
        for (const b of buckets.values()) {
            if (!best || b.count > best.count) best = b;
        }
        return best
            ? [Math.round(best.rSum / best.count), Math.round(best.gSum / best.count), Math.round(best.bSum / best.count)]
            : [255, 255, 255];
    }

    function applyColorRemoval() {
        if (!state.origData) return;
        const w = state.width;
        const h = state.height;
        const total = w * h;
        const data = state.origData;
        const [tr, tg, tb] = state.targetRgb || detectBorderColor(data, w, h);
        state.targetRgb = [tr, tg, tb];

        const tol = parseInt(els.toleranceSlider.value, 10);
        const feather = parseInt(els.featherSlider.value, 10);
        const maxDist = tol + feather;
        const globalMode = els.globalColorCheck.checked;

        const mask = new Uint8ClampedArray(total);
        mask.fill(255);

        if (globalMode) {
            for (let i = 0; i < total; i++) {
                const p = i * 4;
                if (data[p + 3] === 0) { mask[i] = 0; continue; }
                const d = colorDist(data[p], data[p + 1], data[p + 2], tr, tg, tb);
                if (d <= tol) {
                    mask[i] = 0;
                } else if (feather > 0 && d < maxDist) {
                    mask[i] = Math.round(((d - tol) / feather) * 255);
                }
            }
            els.modeStatusPill.textContent = 'Global Color Key';
        } else {
            // Border-seeded BFS flood fill so interior pixels of same color stay intact
            const visited = new Uint8Array(total);
            const queue = new Int32Array(total);
            let head = 0, tail = 0;

            const trySeed = (x, y) => {
                const idx = y * w + x;
                if (visited[idx]) return;
                const p = idx * 4;
                const d = colorDist(data[p], data[p + 1], data[p + 2], tr, tg, tb);
                if (data[p + 3] === 0 || d <= maxDist) {
                    visited[idx] = 1;
                    queue[tail++] = idx;
                }
            };

            for (let x = 0; x < w; x++) { trySeed(x, 0); trySeed(x, h - 1); }
            for (let y = 0; y < h; y++) { trySeed(0, y); trySeed(w - 1, y); }

            while (head < tail) {
                const idx = queue[head++];
                const p = idx * 4;
                const d = colorDist(data[p], data[p + 1], data[p + 2], tr, tg, tb);
                if (data[p + 3] === 0 || d <= tol) {
                    mask[idx] = 0;
                } else if (feather > 0 && d < maxDist) {
                    mask[idx] = Math.round(((d - tol) / feather) * 255);
                }

                // Propagate further only from pixels within tolerance (or mild feather)
                if (d <= tol + feather * 0.45 || data[p + 3] === 0) {
                    const x = idx % w;
                    const y = (idx - x) / w;
                    if (x > 0) tryPush(idx - 1);
                    if (x + 1 < w) tryPush(idx + 1);
                    if (y > 0) tryPush(idx - w);
                    if (y + 1 < h) tryPush(idx + w);
                }
            }

            function tryPush(nIdx) {
                if (visited[nIdx]) return;
                const p = nIdx * 4;
                const d = colorDist(data[p], data[p + 1], data[p + 2], tr, tg, tb);
                if (data[p + 3] === 0 || d <= maxDist) {
                    visited[nIdx] = 1;
                    queue[tail++] = nIdx;
                }
            }
            els.modeStatusPill.textContent = 'Auto Edge Flood';
        }

        state.alphaMask = mask;
        renderComposite();
    }

    async function runAiPortraitCutout() {
        els.aiNotice.classList.add('hidden');
        if (window.location.protocol === 'file:') {
            els.aiNotice.textContent = 'AI model download requires HTTP/HTTPS (GitHub Pages). Using offline Smart Auto-Remove instead.';
            els.aiNotice.classList.remove('hidden');
            applyColorRemoval();
            return;
        }

        els.aiPortraitBtn.disabled = true;
        els.aiPortraitBtn.textContent = 'Loading AI Model...';
        try {
            if (!state.segmenter) {
                const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
                const fileset = await vision.FilesetResolver.forVisionTasks(
                    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
                );
                state.segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
                    baseOptions: {
                        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
                        delegate: 'GPU'
                    },
                    runningMode: 'IMAGE',
                    outputCategoryMask: false,
                    outputConfidenceMasks: true
                });
            }

            // Draw original image to offscreen canvas for clean segmentation input
            const off = document.createElement('canvas');
            off.width = state.width;
            off.height = state.height;
            const octx = off.getContext('2d');
            const imgData = new ImageData(new Uint8ClampedArray(state.origData), state.width, state.height);
            octx.putImageData(imgData, 0, 0);

            const result = state.segmenter.segment(off);
            const conf = result.confidenceMasks[0].getAsFloat32Array();
            const mask = new Uint8ClampedArray(state.width * state.height);

            // MediaPipe selfie_segmenter confidence mask gives background or foreground depending on index;
            // category 0 in confidenceMasks is foreground confidence (or background if inverted). Check corners:
            const w = state.width, h = state.height;
            const cornerAvg = (conf[0] + conf[w - 1] + conf[(h - 1) * w] + conf[h * w - 1]) / 4;
            const invert = cornerAvg > 0.5;

            for (let i = 0; i < mask.length; i++) {
                const fg = invert ? (1 - conf[i]) : conf[i];
                // Soft threshold around 0.45..0.65 for clean anti-aliased edges
                const alpha = Math.max(0, Math.min(1, (fg - 0.35) / 0.35));
                mask[i] = Math.round(alpha * 255);
            }

            state.alphaMask = mask;
            els.modeStatusPill.textContent = 'AI Subject Cutout';
            renderComposite();
        } catch (err) {
            els.aiNotice.textContent = `AI model unavailable (${err.message}). Switched to Smart Auto-Remove.`;
            els.aiNotice.classList.remove('hidden');
            applyColorRemoval();
        } finally {
            els.aiPortraitBtn.disabled = false;
            els.aiPortraitBtn.textContent = '🤖 AI Subject Cutout';
        }
    }

    function renderComposite() {
        if (!state.origData || !state.alphaMask) return;
        const w = state.width;
        const h = state.height;
        const out = ctx.createImageData(w, h);
        const od = out.data;
        const orig = state.origData;
        const mask = state.alphaMask;

        for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
            od[p] = orig[p];
            od[p + 1] = orig[p + 1];
            od[p + 2] = orig[p + 2];
            od[p + 3] = Math.min(orig[p + 3], mask[i]);
        }
        ctx.putImageData(out, 0, 0);
    }

    function loadImageFile(file) {
        if (!file || !file.type.startsWith('image/')) return;
        state.fileName = file.name.replace(/\.[^.]+$/, '') || 'cutout';

        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                // Scale down extreme >2400px images slightly for instant client-side processing
                const MAX_DIM = 2200;
                let w = img.naturalWidth;
                let h = img.naturalHeight;
                if (w > MAX_DIM || h > MAX_DIM) {
                    const scale = MAX_DIM / Math.max(w, h);
                    w = Math.round(w * scale);
                    h = Math.round(h * scale);
                }

                els.previewCanvas.width = w;
                els.previewCanvas.height = h;
                ctx.clearRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);

                const imgData = ctx.getImageData(0, 0, w, h);
                state.width = w;
                state.height = h;
                state.origData = new Uint8ClampedArray(imgData.data);
                state.targetRgb = detectBorderColor(state.origData, w, h);

                els.imgDimsPill.textContent = `${w} × ${h} px`;
                els.uploadCard.classList.add('hidden');
                els.editorSection.classList.remove('hidden');
                els.aiNotice.classList.add('hidden');

                applyColorRemoval();
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }

    function getCanvasCoords(clientX, clientY) {
        const rect = els.previewCanvas.getBoundingClientRect();
        const x = Math.floor(((clientX - rect.left) / rect.width) * state.width);
        const y = Math.floor(((clientY - rect.top) / rect.height) * state.height);
        return {
            x: Math.max(0, Math.min(state.width - 1, x)),
            y: Math.max(0, Math.min(state.height - 1, y))
        };
    }

    function applyBrushAt(cx, cy) {
        if (!state.alphaMask) return;
        const radius = Math.max(2, Math.round((parseInt(els.brushSizeSlider.value, 10) * state.width) / 700));
        const r2 = radius * radius;
        const targetVal = state.tool === 'erase' ? 0 : 255;

        const minX = Math.max(0, cx - radius);
        const maxX = Math.min(state.width - 1, cx + radius);
        const minY = Math.max(0, cy - radius);
        const maxY = Math.min(state.height - 1, cy + radius);

        for (let y = minY; y <= maxY; y++) {
            const dy = y - cy;
            for (let x = minX; x <= maxX; x++) {
                const dx = x - cx;
                if (dx * dx + dy * dy <= r2) {
                    state.alphaMask[y * state.width + x] = targetVal;
                }
            }
        }
        renderComposite();
    }

    function downloadOutput(withBg) {
        if (!state.origData || !state.alphaMask) return;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = state.width;
        outCanvas.height = state.height;
        const octx = outCanvas.getContext('2d');

        if (withBg && state.previewBg !== 'transparent') {
            octx.fillStyle = state.previewBg;
            octx.fillRect(0, 0, state.width, state.height);
        }
        octx.drawImage(els.previewCanvas, 0, 0);

        outCanvas.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${state.fileName}-nobg.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        }, 'image/png');
    }

    function bindEvents() {
        els.browseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.imageInput.click(); });
        els.dropZone.addEventListener('click', () => els.imageInput.click());
        els.imageInput.addEventListener('change', (e) => {
            if (e.target.files[0]) loadImageFile(e.target.files[0]);
            e.target.value = '';
        });

        ['dragenter', 'dragover'].forEach((evt) => {
            els.dropZone.addEventListener(evt, (e) => { e.preventDefault(); els.dropZone.classList.add('dragover'); });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            els.dropZone.addEventListener(evt, (e) => { e.preventDefault(); els.dropZone.classList.remove('dragover'); });
        });
        els.dropZone.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
        });

        els.newImageBtn.addEventListener('click', () => els.imageInput.click());
        els.resetBtn.addEventListener('click', () => {
            if (!state.origData) return;
            state.targetRgb = detectBorderColor(state.origData, state.width, state.height);
            applyColorRemoval();
        });

        els.autoFloodBtn.addEventListener('click', () => {
            if (!state.origData) return;
            state.targetRgb = detectBorderColor(state.origData, state.width, state.height);
            applyColorRemoval();
        });
        els.aiPortraitBtn.addEventListener('click', runAiPortraitCutout);

        els.globalColorCheck.addEventListener('change', applyColorRemoval);
        els.toleranceSlider.addEventListener('input', () => {
            els.toleranceVal.textContent = els.toleranceSlider.value;
            applyColorRemoval();
        });
        els.featherSlider.addEventListener('input', () => {
            els.featherVal.textContent = els.featherSlider.value;
            applyColorRemoval();
        });
        els.brushSizeSlider.addEventListener('input', () => {
            els.brushSizeVal.textContent = `${els.brushSizeSlider.value} px`;
        });

        document.querySelectorAll('.tool-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active'));
                btn.classList.add('active');
                state.tool = btn.dataset.tool;
            });
        });

        els.previewCanvas.addEventListener('pointerdown', (e) => {
            const { x, y } = getCanvasCoords(e.clientX, e.clientY);
            if (state.tool === 'eyedropper') {
                const p = (y * state.width + x) * 4;
                state.targetRgb = [state.origData[p], state.origData[p + 1], state.origData[p + 2]];
                applyColorRemoval();
            } else {
                state.isPainting = true;
                els.previewCanvas.setPointerCapture(e.pointerId);
                applyBrushAt(x, y);
            }
        });
        els.previewCanvas.addEventListener('pointermove', (e) => {
            if (!state.isPainting) return;
            const { x, y } = getCanvasCoords(e.clientX, e.clientY);
            applyBrushAt(x, y);
        });
        els.previewCanvas.addEventListener('pointerup', () => { state.isPainting = false; });
        els.previewCanvas.addEventListener('pointercancel', () => { state.isPainting = false; });

        document.querySelectorAll('.swatch').forEach((sw) => {
            sw.addEventListener('click', () => {
                document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
                sw.classList.add('active');
                state.previewBg = sw.dataset.bg;
                if (state.previewBg === 'transparent') {
                    els.canvasStage.classList.add('bg-checker');
                    els.canvasStage.style.backgroundColor = '';
                } else {
                    els.canvasStage.classList.remove('bg-checker');
                    els.canvasStage.style.backgroundColor = state.previewBg;
                }
            });
        });

        els.customBgColor.addEventListener('input', () => {
            document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
            state.previewBg = els.customBgColor.value;
            els.canvasStage.classList.remove('bg-checker');
            els.canvasStage.style.backgroundColor = state.previewBg;
        });

        els.downloadPngBtn.addEventListener('click', () => downloadOutput(false));
        els.downloadBgBtn.addEventListener('click', () => downloadOutput(true));
    }

    document.addEventListener('DOMContentLoaded', bindEvents);
})();
