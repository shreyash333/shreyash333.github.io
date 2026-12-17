/**
 * StreamFetch UI Controller
 */
(() => {
    const HISTORY_KEY = 'streamfetch_recent_urls_v1';
    const $ = (id) => document.getElementById(id);

    const els = {
        analyzeForm: $('analyzeForm'),
        urlInput: $('urlInput'),
        pasteBtn: $('pasteBtn'),
        analyzeBtn: $('analyzeBtn'),
        statusError: $('statusError'),

        workspaceSection: $('workspaceSection'),
        streamTypeBadge: $('streamTypeBadge'),
        corsBadge: $('corsBadge'),
        openNewTabLink: $('openNewTabLink'),

        videoPlayerWrap: $('videoPlayerWrap'),
        videoPlayer: $('videoPlayer'),
        audioPlayerWrap: $('audioPlayerWrap'),
        audioPlayer: $('audioPlayer'),
        embedPlayerWrap: $('embedPlayerWrap'),
        embedFrame: $('embedFrame'),
        platformFallbackBox: $('platformFallbackBox'),
        platformFallbackTitle: $('platformFallbackTitle'),
        platformFallbackDesc: $('platformFallbackDesc'),

        copyUrlBtn: $('copyUrlBtn'),
        streamDetails: $('streamDetails'),
        hlsOptionsWrap: $('hlsOptionsWrap'),
        hlsVariantGroup: $('hlsVariantGroup'),
        hlsVariantSelect: $('hlsVariantSelect'),
        hlsAudioGroup: $('hlsAudioGroup'),
        hlsAudioSelect: $('hlsAudioSelect'),

        dlVideoBtn: $('dlVideoBtn'),
        dlAudioBtn: $('dlAudioBtn'),
        nativeSaveLink: $('nativeSaveLink'),
        dlProgressWrap: $('dlProgressWrap'),
        dlProgressLabel: $('dlProgressLabel'),
        cancelDlBtn: $('cancelDlBtn'),
        dlProgressBar: $('dlProgressBar'),
        dlProgressDetail: $('dlProgressDetail'),
        dlProgressSpeed: $('dlProgressSpeed'),
        dlNotice: $('dlNotice'),

        cliPanel: $('cliPanel'),
        cliList: $('cliList'),

        audioDropZone: $('audioDropZone'),
        localMediaInput: $('localMediaInput'),
        audioExtractStatus: $('audioExtractStatus'),

        relayStatusPill: $('relayStatusPill'),
        relayUrlInput: $('relayUrlInput'),
        saveRelayBtn: $('saveRelayBtn'),
        clearRelayBtn: $('clearRelayBtn'),
        workerCodePre: $('workerCodePre'),
        copyWorkerBtn: $('copyWorkerBtn'),

        historySection: $('historySection'),
        historyList: $('historyList'),
        clearHistoryBtn: $('clearHistoryBtn')
    };

    const state = {
        current: null,
        hlsInstance: null,
        dlAbort: null
    };

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatBytes(bytes) {
        if (!bytes) return '0 B';
        const u = ['B', 'KB', 'MB', 'GB'];
        let i = 0;
        let v = bytes;
        while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
        return `${v.toFixed(i === 0 ? 0 : 2)} ${u[i]}`;
    }

    function triggerBlobDownload(blob, filename) {
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }

    function resetPlayers() {
        if (state.hlsInstance) {
            state.hlsInstance.destroy();
            state.hlsInstance = null;
        }
        els.videoPlayer.pause();
        els.videoPlayer.removeAttribute('src');
        els.videoPlayer.load();
        els.audioPlayer.pause();
        els.audioPlayer.removeAttribute('src');
        els.audioPlayer.load();
        els.embedFrame.src = 'about:blank';

        els.videoPlayerWrap.classList.add('hidden');
        els.audioPlayerWrap.classList.add('hidden');
        els.embedPlayerWrap.classList.add('hidden');
        els.platformFallbackBox.classList.add('hidden');
    }

    function showNotice(msg) {
        els.dlNotice.textContent = msg;
        els.dlNotice.classList.remove('hidden');
    }

    function hideNotice() {
        els.dlNotice.classList.add('hidden');
    }

    function attachHlsToPlayer(url, viaRelay = false) {
        els.videoPlayerWrap.classList.remove('hidden');
        if (typeof Hls !== 'undefined' && Hls.isSupported()) {
            const hlsCfg = { enableWorker: true };
            if (viaRelay && StreamEngine.getRelayUrl()) {
                hlsCfg.xhrSetup = (xhr, reqUrl) => {
                    xhr.open('GET', StreamEngine.buildFetchUrl(reqUrl, true), true);
                };
            }
            const hls = new Hls(hlsCfg);
            hls.loadSource(url);
            hls.attachMedia(els.videoPlayer);
            state.hlsInstance = hls;
        } else if (els.videoPlayer.canPlayType('application/vnd.apple.mpegurl')) {
            els.videoPlayer.src = url;
        } else {
            showNotice('Your browser does not support HLS playback.');
        }
    }

    function saveHistory(url, kind) {
        try {
            const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
            const filtered = list.filter((item) => item.url !== url);
            filtered.unshift({ url, kind, at: Date.now() });
            localStorage.setItem(HISTORY_KEY, JSON.stringify(filtered.slice(0, 10)));
            renderHistory();
        } catch {}
    }

    function renderHistory() {
        try {
            const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
            if (list.length === 0) {
                els.historySection.classList.add('hidden');
                return;
            }
            els.historySection.classList.remove('hidden');
            els.historyList.innerHTML = list.map((item) => `
                <div class="history-item">
                    <span class="mono" style="word-break:break-all">${escapeHtml(item.url)}</span>
                    <button type="button" class="btn btn-ghost btn-sm" data-hist-url="${escapeHtml(item.url)}">Load</button>
                </div>
            `).join('');
        } catch {}
    }

    function renderCliPanel(url) {
        const cmds = StreamEngine.buildCliCommands(url);
        els.cliPanel.classList.remove('hidden');
        els.cliList.innerHTML = cmds.map((c, idx) => `
            <div class="cli-item">
                <div>
                    <strong>${escapeHtml(c.title)}</strong>
                    <div class="muted">${escapeHtml(c.desc)}</div>
                </div>
                <div class="cli-code">${escapeHtml(c.cmd)}</div>
                <button type="button" class="btn btn-ghost btn-sm" data-copy-cmd="${idx}">Copy Command</button>
            </div>
        `).join('');
        els.cliList._cmds = cmds;
    }

    async function handleAnalyze(rawUrl) {
        els.statusError.classList.add('hidden');
        hideNotice();
        els.analyzeBtn.disabled = true;
        els.analyzeBtn.textContent = 'Analyzing...';

        try {
            const info = await StreamEngine.analyzeUrl(rawUrl);
            state.current = info;
            resetPlayers();

            els.workspaceSection.classList.remove('hidden');
            els.openNewTabLink.href = info.url;
            els.nativeSaveLink.href = info.url;
            els.nativeSaveLink.classList.add('hidden');
            els.hlsOptionsWrap.classList.add('hidden');
            els.cliPanel.classList.add('hidden');

            const kindLabels = {
                hls: 'HLS STREAM (.m3u8)',
                direct_video: 'DIRECT VIDEO',
                direct_audio: 'DIRECT AUDIO',
                platform: info.platform ? `${info.platform.toUpperCase()} PAGE` : 'PLATFORM',
                unknown: 'MEDIA / URL'
            };
            els.streamTypeBadge.textContent = kindLabels[info.kind] || 'MEDIA';

            if (info.corsAllowed) {
                els.corsBadge.textContent = info.viaRelay ? 'Via Self-Hosted Relay (Download Ready)' : 'CORS Allowed (Full JS Download Ready)';
                els.corsBadge.className = 'pill pill-success';
            } else {
                els.corsBadge.textContent = 'CORS Restricted';
                els.corsBadge.className = 'pill pill-warning';
            }

            // Details Box
            const rows = [`<div><strong>URL:</strong> <span class="mono">${escapeHtml(info.url)}</span></div>`];
            if (info.contentType) rows.push(`<div><strong>Content-Type:</strong> <span class="mono">${escapeHtml(info.contentType)}</span></div>`);
            if (info.contentLength) rows.push(`<div><strong>File Size:</strong> <span class="mono">${formatBytes(info.contentLength)}</span></div>`);
            els.streamDetails.innerHTML = rows.join('');

            // Configure player & download buttons per kind
            if (info.kind === 'hls') {
                attachHlsToPlayer(info.url, info.viaRelay);
                if (info.corsAllowed && info.hls) {
                    if (info.hls.type === 'master') {
                        els.hlsOptionsWrap.classList.remove('hidden');
                        els.hlsVariantGroup.classList.remove('hidden');
                        els.hlsVariantSelect.innerHTML = info.hls.variants.map((v) =>
                            `<option value="${escapeHtml(v.url)}">${escapeHtml(v.label)}</option>`
                        ).join('');
                        if (info.hls.audioTracks.length > 0) {
                            els.hlsAudioGroup.classList.remove('hidden');
                            els.hlsAudioSelect.innerHTML = info.hls.audioTracks.map((a) =>
                                `<option value="${escapeHtml(a.url)}">${escapeHtml(a.name)}</option>`
                            ).join('');
                        } else {
                            els.hlsAudioGroup.classList.add('hidden');
                        }
                    } else {
                        const mins = Math.round(info.hls.totalDuration / 60);
                        els.streamDetails.innerHTML += `<div><strong>Segments:</strong> ${info.hls.segments.length} (~${mins} min) • Format: <code>.${info.hls.ext}</code></div>`;
                    }
                    els.dlVideoBtn.disabled = false;
                    els.dlAudioBtn.disabled = false;
                    els.dlVideoBtn.innerHTML = '<span>⬇ Stream &amp; Download Entire Video</span>';
                    els.dlAudioBtn.innerHTML = info.hls.audioTracks && info.hls.audioTracks.length
                        ? '<span>🎵 Download Audio Track</span>'
                        : '<span>🎵 Extract &amp; Download Audio (.wav)</span>';
                } else {
                    els.dlVideoBtn.disabled = true;
                    els.dlAudioBtn.disabled = true;
                    showNotice('Playback may work via the player, but this server blocks browser JS from fetching playlist segments (CORS). Use the yt-dlp commands below.');
                    renderCliPanel(info.url);
                }
            } else if (info.kind === 'direct_video') {
                els.videoPlayerWrap.classList.remove('hidden');
                els.videoPlayer.src = info.url;
                if (info.corsAllowed) {
                    els.dlVideoBtn.disabled = false;
                    els.dlAudioBtn.disabled = false;
                    els.dlVideoBtn.innerHTML = '<span>⬇ Download Entire Video</span>';
                    els.dlAudioBtn.innerHTML = '<span>🎵 Extract &amp; Download Audio (.wav)</span>';
                } else {
                    els.dlVideoBtn.disabled = true;
                    els.dlAudioBtn.disabled = true;
                    els.nativeSaveLink.classList.remove('hidden');
                    showNotice('Video streams in the player, while JS chunked fetch is blocked by remote CORS. Use "Open / Save Directly via Browser", configure your own CORS Relay below, or use yt-dlp.');
                    renderCliPanel(info.url);
                }
            } else if (info.kind === 'direct_audio') {
                els.audioPlayerWrap.classList.remove('hidden');
                els.audioPlayer.src = info.url;
                els.dlVideoBtn.disabled = true;
                els.dlVideoBtn.innerHTML = '<span>Video Not Present (Audio URL)</span>';
                if (info.corsAllowed) {
                    els.dlAudioBtn.disabled = false;
                    els.dlAudioBtn.innerHTML = '<span>🎵 Download Full Audio</span>';
                } else {
                    els.dlAudioBtn.disabled = true;
                    els.nativeSaveLink.classList.remove('hidden');
                    showNotice('Audio streams in the player, while JS fetch is blocked by CORS. Click "Open / Save Directly via Browser" or configure a CORS Relay below.');
                    renderCliPanel(info.url);
                }
            } else if (info.kind === 'platform') {
                if (info.ytId) {
                    els.embedPlayerWrap.classList.remove('hidden');
                    els.embedFrame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(info.ytId)}`;
                } else {
                    els.platformFallbackBox.classList.remove('hidden');
                    els.platformFallbackTitle.textContent = `${info.platform} Blocks Direct Browser Extraction`;
                    els.platformFallbackDesc.textContent = `A purely static HTML/JS webpage cannot bypass ${info.platform}'s CORS policy or decipher protected streams. Use the ready-to-run commands below to download full video or audio.`;
                }
                els.dlVideoBtn.disabled = true;
                els.dlAudioBtn.disabled = true;
                els.dlVideoBtn.innerHTML = '<span>⬇ Browser Download Blocked by Platform CORS</span>';
                els.dlAudioBtn.innerHTML = '<span>🎵 Use yt-dlp Audio Command Below</span>';
                renderCliPanel(info.url);
            } else {
                // Unknown URL: try HTML5 video element + show CLI fallback
                els.videoPlayerWrap.classList.remove('hidden');
                els.videoPlayer.src = info.url;
                els.dlVideoBtn.disabled = !info.corsAllowed;
                els.dlAudioBtn.disabled = !info.corsAllowed;
                if (!info.corsAllowed) {
                    showNotice('This URL did not allow CORS inspection. If it is a direct video it may still play; otherwise use the yt-dlp commands below.');
                    renderCliPanel(info.url);
                }
            }

            saveHistory(info.url, info.kind);
        } catch (err) {
            els.statusError.textContent = err.message || 'Could not analyze URL.';
            els.statusError.classList.remove('hidden');
        } finally {
            els.analyzeBtn.disabled = false;
            els.analyzeBtn.textContent = 'Load & Stream';
        }
    }

    async function startDownload(mode) {
        const info = state.current;
        if (!info) return;

        hideNotice();
        els.dlProgressWrap.classList.remove('hidden');
        els.dlProgressBar.style.width = '0%';
        els.dlProgressDetail.textContent = 'Starting...';
        els.dlProgressSpeed.textContent = '—';
        els.dlVideoBtn.disabled = true;
        els.dlAudioBtn.disabled = true;

        state.dlAbort = new AbortController();

        try {
            if (info.kind === 'hls') {
                const isSeparateAudio = mode === 'audio' && info.hls && info.hls.audioTracks && info.hls.audioTracks.length > 0;
                const targetUrl = isSeparateAudio
                    ? els.hlsAudioSelect.value
                    : (info.hls && info.hls.type === 'master' ? els.hlsVariantSelect.value : info.url);

                els.dlProgressLabel.textContent = mode === 'audio' ? 'Downloading stream for audio...' : 'Downloading HLS segments...';
                const result = await StreamEngine.downloadHlsStream(targetUrl, {
                    isAudio: isSeparateAudio,
                    signal: state.dlAbort.signal,
                    onProgress: ({ completed, total, loaded, percent, speedBps }) => {
                        els.dlProgressBar.style.width = `${percent}%`;
                        els.dlProgressDetail.textContent = `Segment ${completed}/${total} (${formatBytes(loaded)})`;
                        els.dlProgressSpeed.textContent = `${formatBytes(speedBps)}/s`;
                    }
                });

                if (mode === 'audio' && !isSeparateAudio) {
                    els.dlProgressLabel.textContent = 'Extracting audio track (.wav)...';
                    const wavBlob = await StreamEngine.extractAudioToWav(result.blob, (msg) => {
                        els.dlProgressDetail.textContent = msg;
                    });
                    const outName = info.fileName.replace(/\.[^.]+$/, '') + '.wav';
                    triggerBlobDownload(wavBlob, outName);
                    showNotice(`Audio extracted & saved (${formatBytes(wavBlob.size)}).`);
                } else {
                    const outName = info.fileName.replace(/\.[^.]+$/, '') + '.' + result.ext;
                    triggerBlobDownload(result.blob, outName);
                    showNotice(`Saved ${outName} (${formatBytes(result.blob.size)} across ${result.totalSegments} segments).`);
                }
            } else {
                // Direct video / audio
                els.dlProgressLabel.textContent = 'Streaming file from server...';
                const { blob } = await StreamEngine.downloadDirectMedia(info.url, {
                    signal: state.dlAbort.signal,
                    onProgress: ({ loaded, total, percent, speedBps }) => {
                        if (percent !== null) els.dlProgressBar.style.width = `${percent}%`;
                        els.dlProgressDetail.textContent = total ? `${formatBytes(loaded)} / ${formatBytes(total)} (${percent}%)` : formatBytes(loaded);
                        els.dlProgressSpeed.textContent = `${formatBytes(speedBps)}/s`;
                    }
                });

                if (mode === 'audio' && info.kind === 'direct_video') {
                    els.dlProgressLabel.textContent = 'Extracting audio track (.wav)...';
                    const wavBlob = await StreamEngine.extractAudioToWav(blob, (msg) => {
                        els.dlProgressDetail.textContent = msg;
                    });
                    const outName = info.fileName.replace(/\.[^.]+$/, '') + '.wav';
                    triggerBlobDownload(wavBlob, outName);
                    showNotice(`Audio extracted & saved (${formatBytes(wavBlob.size)}).`);
                } else {
                    triggerBlobDownload(blob, info.fileName);
                    showNotice(`Saved ${info.fileName} (${formatBytes(blob.size)}).`);
                }
            }
        } catch (err) {
            if (err.name === 'AbortError') {
                showNotice('Download cancelled.');
            } else {
                showNotice(`Download error: ${err.message}`);
            }
        } finally {
            state.dlAbort = null;
            els.dlProgressWrap.classList.add('hidden');
            els.dlVideoBtn.disabled = !info.corsAllowed || info.kind === 'direct_audio';
            els.dlAudioBtn.disabled = !info.corsAllowed;
        }
    }

    async function handleLocalAudioExtract(file) {
        if (!file) return;
        els.audioExtractStatus.textContent = `Processing ${file.name}...`;
        try {
            const wav = await StreamEngine.extractAudioToWav(file, (msg) => {
                els.audioExtractStatus.textContent = msg;
            });
            const outName = file.name.replace(/\.[^.]+$/, '') + '.wav';
            triggerBlobDownload(wav, outName);
            els.audioExtractStatus.textContent = `Done! Downloaded ${outName} (${formatBytes(wav.size)}).`;
        } catch (err) {
            els.audioExtractStatus.textContent = `Error: ${err.message}. Note: some container codecs (like raw .ts) may need .mp4/.webm/.mp3.`;
        }
    }

    function bindEvents() {
        els.analyzeForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (els.urlInput.value.trim()) handleAnalyze(els.urlInput.value);
        });

        els.pasteBtn.addEventListener('click', async () => {
            try {
                const txt = await navigator.clipboard.readText();
                if (txt) {
                    els.urlInput.value = txt.trim();
                    handleAnalyze(txt);
                }
            } catch {
                els.urlInput.focus();
            }
        });

        document.querySelectorAll('[data-sample]').forEach((btn) => {
            btn.addEventListener('click', () => {
                els.urlInput.value = btn.dataset.sample;
                handleAnalyze(btn.dataset.sample);
            });
        });

        els.hlsVariantSelect.addEventListener('change', () => {
            if (state.hlsInstance && els.hlsVariantSelect.selectedIndex >= 0) {
                // Switch preview stream level if needed
                state.hlsInstance.currentLevel = els.hlsVariantSelect.selectedIndex;
            }
        });

        els.dlVideoBtn.addEventListener('click', () => startDownload('video'));
        els.dlAudioBtn.addEventListener('click', () => startDownload('audio'));
        els.cancelDlBtn.addEventListener('click', () => {
            if (state.dlAbort) state.dlAbort.abort();
        });

        els.copyUrlBtn.addEventListener('click', async () => {
            if (!state.current) return;
            try {
                await navigator.clipboard.writeText(state.current.url);
                els.copyUrlBtn.textContent = 'Copied!';
                setTimeout(() => { els.copyUrlBtn.textContent = 'Copy URL'; }, 1400);
            } catch {}
        });

        els.cliList.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-copy-cmd]');
            if (!btn || !els.cliList._cmds) return;
            const cmd = els.cliList._cmds[parseInt(btn.dataset.copyCmd, 10)].cmd;
            try {
                await navigator.clipboard.writeText(cmd);
                btn.textContent = 'Copied!';
                setTimeout(() => { btn.textContent = 'Copy Command'; }, 1400);
            } catch {}
        });

        // Local video -> audio extractor
        els.audioDropZone.addEventListener('click', () => els.localMediaInput.click());
        els.localMediaInput.addEventListener('change', (e) => {
            if (e.target.files[0]) handleLocalAudioExtract(e.target.files[0]);
            e.target.value = '';
        });
        ['dragenter', 'dragover'].forEach((evt) => {
            els.audioDropZone.addEventListener(evt, (e) => {
                e.preventDefault();
                els.audioDropZone.classList.add('dragover');
            });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            els.audioDropZone.addEventListener(evt, (e) => {
                e.preventDefault();
                els.audioDropZone.classList.remove('dragover');
            });
        });
        els.audioDropZone.addEventListener('drop', (e) => {
            if (e.dataTransfer && e.dataTransfer.files[0]) {
                handleLocalAudioExtract(e.dataTransfer.files[0]);
            }
        });

        // History
        els.historyList.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-hist-url]');
            if (!btn) return;
            els.urlInput.value = btn.dataset.histUrl;
            handleAnalyze(btn.dataset.histUrl);
        });
        els.clearHistoryBtn.addEventListener('click', () => {
            localStorage.removeItem(HISTORY_KEY);
            renderHistory();
        });
    }

    const WORKER_TEMPLATE = `export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': '*'
        }
      });
    }
    const target = new URL(request.url).searchParams.get('url');
    if (!target || !/^https?:\\/\\//i.test(target)) {
      return new Response('Missing valid url param', { status: 400 });
    }
    const upstream = await fetch(target, { method: request.method, redirect: 'follow' });
    const headers = new Headers(upstream.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Expose-Headers', '*');
    return new Response(upstream.body, { status: upstream.status, headers });
  }
};`;

    function syncRelayUi() {
        const current = StreamEngine.getRelayUrl();
        els.relayUrlInput.value = current;
        if (current) {
            els.relayStatusPill.textContent = 'Relay Active';
            els.relayStatusPill.className = 'pill pill-success';
        } else {
            els.relayStatusPill.textContent = 'Not Configured';
            els.relayStatusPill.className = 'pill pill-muted';
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        els.workerCodePre.textContent = WORKER_TEMPLATE;
        syncRelayUi();
        els.saveRelayBtn.addEventListener('click', () => {
            StreamEngine.setRelayUrl(els.relayUrlInput.value);
            syncRelayUi();
        });
        els.clearRelayBtn.addEventListener('click', () => {
            StreamEngine.setRelayUrl('');
            syncRelayUi();
        });
        els.copyWorkerBtn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(WORKER_TEMPLATE);
                els.copyWorkerBtn.textContent = 'Copied!';
                setTimeout(() => { els.copyWorkerBtn.textContent = 'Copy Worker Code'; }, 1400);
            } catch {}
        });

        bindEvents();
        renderHistory();
    });
})();
