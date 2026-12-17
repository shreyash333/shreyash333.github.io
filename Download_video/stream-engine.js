/**
 * StreamEngine — 100% Client-Side Stream Analyzer, HLS Segment Downloader,
 * Direct Media Stream Fetcher, In-Browser Audio Extractor, & yt-dlp Command Builder.
 * Zero server dependencies. Works on file:// and static hosting (GitHub Pages).
 */
const StreamEngine = (() => {
    const VIDEO_EXTS = /\.(mp4|webm|mov|m4v|ogv|mkv|ts)(\?|#|$)/i;
    const AUDIO_EXTS = /\.(mp3|m4a|aac|ogg|opus|wav|flac)(\?|#|$)/i;
    const HLS_EXTS = /\.m3u8(\?|#|$)/i;

    const PLATFORM_PATTERNS = [
        { name: 'YouTube', re: /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i },
        { name: 'Instagram', re: /instagram\.com/i },
        { name: 'TikTok', re: /tiktok\.com/i },
        { name: 'X / Twitter', re: /(?:twitter\.com|x\.com)/i },
        { name: 'Facebook', re: /(?:facebook\.com|fb\.watch)/i },
        { name: 'Vimeo', re: /vimeo\.com/i },
        { name: 'Reddit', re: /reddit\.com|v\.redd\.it/i },
        { name: 'Twitch', re: /twitch\.tv/i },
        { name: 'Dailymotion', re: /dailymotion\.com|dai\.ly/i }
    ];

    const STORAGE_RELAY_KEY = 'streamfetch_relay_url_v1';

    function getRelayUrl() {
        try {
            return (localStorage.getItem(STORAGE_RELAY_KEY) || '').trim();
        } catch {
            return '';
        }
    }

    function setRelayUrl(url) {
        try {
            const clean = (url || '').trim();
            if (clean) localStorage.setItem(STORAGE_RELAY_KEY, clean);
            else localStorage.removeItem(STORAGE_RELAY_KEY);
        } catch {}
    }

    function buildFetchUrl(targetUrl, useRelay = false) {
        if (!useRelay) return targetUrl;
        const relay = getRelayUrl();
        if (!relay) return targetUrl;
        if (relay.includes('{url}')) {
            return relay.replace('{url}', encodeURIComponent(targetUrl));
        }
        const sep = relay.includes('?') ? '&' : '?';
        return `${relay}${sep}url=${encodeURIComponent(targetUrl)}`;
    }

    async function fetchWithOptionalRelay(targetUrl, opts = {}) {
        try {
            const res = await fetch(targetUrl, opts);
            if (res.ok) return { res, viaRelay: false };
            if (!getRelayUrl()) return { res, viaRelay: false };
        } catch (err) {
            if (!getRelayUrl()) throw err;
        }
        const relayTarget = buildFetchUrl(targetUrl, true);
        const res = await fetch(relayTarget, opts);
        return { res, viaRelay: true };
    }

    function detectPlatform(url) {
        for (const p of PLATFORM_PATTERNS) {
            if (p.re.test(url)) return p.name;
        }
        return null;
    }

    function extractYouTubeId(url) {
        try {
            const u = new URL(url);
            if (u.hostname.includes('youtu.be')) {
                return u.pathname.split('/').filter(Boolean)[0] || null;
            }
            if (u.searchParams.has('v')) return u.searchParams.get('v');
            const m = u.pathname.match(/\/(?:shorts|embed|live)\/([^/?#]+)/);
            return m ? m[1] : null;
        } catch {
            return null;
        }
    }

    function guessFileName(url, fallbackExt = 'mp4') {
        try {
            const u = new URL(url);
            const seg = u.pathname.split('/').filter(Boolean).pop() || 'media';
            const clean = decodeURIComponent(seg).replace(/[^a-zA-Z0-9._-]/g, '_');
            if (/\.[a-z0-9]{2,5}$/i.test(clean) && !/\.m3u8$/i.test(clean)) {
                return clean;
            }
            const stem = clean.replace(/\.m3u8$/i, '') || 'stream';
            return `${stem}.${fallbackExt}`;
        } catch {
            return `download.${fallbackExt}`;
        }
    }

    function parseAttributes(attrStr) {
        const attrs = {};
        const re = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/g;
        let m;
        while ((m = re.exec(attrStr)) !== null) {
            attrs[m[1]] = m[3] !== undefined ? m[3] : m[4];
        }
        return attrs;
    }

    function parseM3U8(text, baseUrl) {
        const lines = text.split(/\r?\n/).map((l) => l.trim());
        const isMaster = lines.some((l) => l.startsWith('#EXT-X-STREAM-INF'));

        if (isMaster) {
            const variants = [];
            const audioTracks = [];
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                if (line.startsWith('#EXT-X-MEDIA:')) {
                    const attrs = parseAttributes(line.slice(13));
                    if (attrs.TYPE === 'AUDIO' && attrs.URI) {
                        audioTracks.push({
                            name: attrs.NAME || attrs.LANGUAGE || 'Audio Track',
                            language: attrs.LANGUAGE || '',
                            groupId: attrs['GROUP-ID'] || '',
                            url: new URL(attrs.URI, baseUrl).href
                        });
                    }
                } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
                    const attrs = parseAttributes(line.slice(18));
                    let nextUrl = '';
                    for (let j = i + 1; j < lines.length; j++) {
                        if (lines[j] && !lines[j].startsWith('#')) {
                            nextUrl = lines[j];
                            i = j;
                            break;
                        }
                    }
                    if (nextUrl) {
                        const bw = parseInt(attrs.BANDWIDTH || '0', 10);
                        const res = attrs.RESOLUTION || '';
                        const height = res.includes('x') ? parseInt(res.split('x')[1], 10) : 0;
                        variants.push({
                            label: res ? `${res} (${height}p)` : (bw ? `${Math.round(bw / 1000)} kbps` : 'Stream'),
                            resolution: res,
                            height,
                            bandwidth: bw,
                            codecs: attrs.CODECS || '',
                            audioGroup: attrs.AUDIO || '',
                            url: new URL(nextUrl, baseUrl).href
                        });
                    }
                }
            }
            variants.sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth));
            return { type: 'master', variants, audioTracks };
        }

        // Media playlist
        const segments = [];
        let initUrl = null;
        let totalDuration = 0;
        let hasEncryption = false;
        let encMethod = '';
        let nextDur = 0;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (!line) continue;
            if (line.startsWith('#EXT-X-KEY:')) {
                const attrs = parseAttributes(line.slice(11));
                if (attrs.METHOD && attrs.METHOD !== 'NONE') {
                    hasEncryption = true;
                    encMethod = attrs.METHOD;
                }
            } else if (line.startsWith('#EXT-X-MAP:')) {
                const attrs = parseAttributes(line.slice(11));
                if (attrs.URI) initUrl = new URL(attrs.URI, baseUrl).href;
            } else if (line.startsWith('#EXTINF:')) {
                const d = parseFloat(line.slice(8).split(',')[0]);
                if (!isNaN(d)) {
                    nextDur = d;
                    totalDuration += d;
                }
            } else if (!line.startsWith('#')) {
                segments.push({
                    url: new URL(line, baseUrl).href,
                    duration: nextDur
                });
                nextDur = 0;
            }
        }

        const isFmp4 = Boolean(initUrl) || (segments[0] && /\.m4s(\?|$)/i.test(segments[0].url));
        return {
            type: 'media',
            segments,
            initUrl,
            totalDuration,
            hasEncryption,
            encMethod,
            ext: isFmp4 ? 'mp4' : 'ts'
        };
    }

    async function analyzeUrl(rawUrl) {
        let url;
        try {
            url = new URL(rawUrl.trim()).href;
        } catch {
            throw new Error('Please enter a valid http:// or https:// URL.');
        }

        const platform = detectPlatform(url);
        const ytId = platform === 'YouTube' ? extractYouTubeId(url) : null;

        // 1. HLS playlist URL
        if (HLS_EXTS.test(url)) {
            return await inspectHls(url, platform);
        }

        // 2. Direct Video / Audio extension
        if (VIDEO_EXTS.test(url) || AUDIO_EXTS.test(url)) {
            const kind = AUDIO_EXTS.test(url) ? 'direct_audio' : 'direct_video';
            const probe = await probeCorsAndSize(url);
            return {
                url,
                kind,
                platform,
                ytId,
                corsAllowed: probe.corsAllowed,
                viaRelay: probe.viaRelay,
                contentType: probe.contentType,
                contentLength: probe.contentLength,
                fileName: guessFileName(url, kind === 'direct_audio' ? 'mp3' : 'mp4')
            };
        }

        // 3. Platform webpage (YouTube, Instagram, etc.)
        if (platform) {
            return {
                url,
                kind: 'platform',
                platform,
                ytId,
                corsAllowed: false,
                fileName: 'video.mp4'
            };
        }

        // 4. Unknown URL — try probing headers / content-type if CORS allows
        const probe = await probeCorsAndSize(url);
        if (probe.corsAllowed) {
            const ct = (probe.contentType || '').toLowerCase();
            if (ct.includes('mpegurl') || ct.includes('m3u8')) {
                return await inspectHls(url, null);
            }
            if (ct.startsWith('video/')) {
                return {
                    url,
                    kind: 'direct_video',
                    platform: null,
                    ytId: null,
                    corsAllowed: true,
                    viaRelay: probe.viaRelay,
                    contentType: probe.contentType,
                    contentLength: probe.contentLength,
                    fileName: guessFileName(url, 'mp4')
                };
            }
            if (ct.startsWith('audio/')) {
                return {
                    url,
                    kind: 'direct_audio',
                    platform: null,
                    ytId: null,
                    corsAllowed: true,
                    viaRelay: probe.viaRelay,
                    contentType: probe.contentType,
                    contentLength: probe.contentLength,
                    fileName: guessFileName(url, 'mp3')
                };
            }
        }

        return {
            url,
            kind: 'unknown',
            platform: null,
            ytId: null,
            corsAllowed: probe.corsAllowed,
            contentType: probe.contentType,
            contentLength: probe.contentLength,
            fileName: guessFileName(url, 'mp4')
        };
    }

    async function inspectHls(url, platform) {
        try {
            const { res, viaRelay } = await fetchWithOptionalRelay(url, { credentials: 'omit' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const text = await res.text();
            const parsed = parseM3U8(text, url);
            return {
                url,
                kind: 'hls',
                platform,
                corsAllowed: true,
                viaRelay,
                hls: parsed,
                fileName: guessFileName(url, parsed.ext || 'ts')
            };
        } catch (err) {
            return {
                url,
                kind: 'hls',
                platform,
                corsAllowed: false,
                viaRelay: false,
                hlsError: err.message || 'CORS blocked reading playlist from browser',
                fileName: guessFileName(url, 'ts')
            };
        }
    }

    async function probeCorsAndSize(url) {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 6000);
            const { res, viaRelay } = await fetchWithOptionalRelay(url, { method: 'HEAD', signal: ctrl.signal, credentials: 'omit' });
            clearTimeout(timer);
            const lenStr = res.headers.get('content-length');
            return {
                corsAllowed: res.ok,
                viaRelay,
                contentType: res.headers.get('content-type') || '',
                contentLength: lenStr ? parseInt(lenStr, 10) : null
            };
        } catch {
            return { corsAllowed: false, viaRelay: false, contentType: '', contentLength: null };
        }
    }

    /**
     * Streams a direct CORS-enabled media URL via ReadableStream with live progress.
     */
    async function downloadDirectMedia(url, { onProgress, signal } = {}) {
        const { res } = await fetchWithOptionalRelay(url, { signal, credentials: 'omit' });
        if (!res.ok) {
            throw new Error(`Server returned HTTP ${res.status}`);
        }
        const totalBytes = parseInt(res.headers.get('content-length') || '0', 10) || 0;
        const contentType = res.headers.get('content-type') || 'application/octet-stream';

        if (!res.body || !res.body.getReader) {
            const blob = await res.blob();
            if (onProgress) onProgress({ loaded: blob.size, total: blob.size, percent: 100, speedBps: 0 });
            return { blob, contentType };
        }

        const reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        const startTime = performance.now();

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            loaded += value.byteLength;
            const elapsed = Math.max(0.05, (performance.now() - startTime) / 1000);
            if (onProgress) {
                onProgress({
                    loaded,
                    total: totalBytes,
                    percent: totalBytes ? Math.min(100, Math.round((loaded / totalBytes) * 100)) : null,
                    speedBps: loaded / elapsed
                });
            }
        }

        const blob = new Blob(chunks, { type: contentType });
        return { blob, contentType };
    }

    /**
     * Fetches an HLS media playlist (resolving master->variant if needed),
     * downloads all segments concurrently in batches, and merges into a Blob.
     */
    async function downloadHlsStream(playlistUrl, { isAudio = false, onProgress, signal } = {}) {
        const { res } = await fetchWithOptionalRelay(playlistUrl, { signal, credentials: 'omit' });
        if (!res.ok) throw new Error(`Playlist fetch failed (HTTP ${res.status})`);
        const text = await res.text();
        let parsed = parseM3U8(text, playlistUrl);

        if (parsed.type === 'master') {
            if (isAudio && parsed.audioTracks.length > 0) {
                return downloadHlsStream(parsed.audioTracks[0].url, { isAudio: true, onProgress, signal });
            }
            if (parsed.variants.length > 0) {
                return downloadHlsStream(parsed.variants[0].url, { isAudio, onProgress, signal });
            }
            throw new Error('Master playlist contains no playable variants.');
        }

        if (parsed.hasEncryption) {
            throw new Error(`Stream uses encryption (${parsed.encMethod}). Encrypted HLS streams cannot be decrypted into raw MP4/TS in pure browser JS.`);
        }
        if (parsed.segments.length === 0) {
            throw new Error('No media segments found in this HLS playlist.');
        }

        const buffers = [];
        let downloadedBytes = 0;
        const startTime = performance.now();

        if (parsed.initUrl) {
            const { res: initRes } = await fetchWithOptionalRelay(parsed.initUrl, { signal, credentials: 'omit' });
            if (!initRes.ok) throw new Error(`Init segment failed (HTTP ${initRes.status})`);
            const initBuf = new Uint8Array(await initRes.arrayBuffer());
            buffers.push(initBuf);
            downloadedBytes += initBuf.byteLength;
        }

        const totalSegs = parsed.segments.length;
        const segBuffers = new Array(totalSegs);
        const CONCURRENCY = 4;
        let completed = 0;

        for (let i = 0; i < totalSegs; i += CONCURRENCY) {
            if (signal && signal.aborted) {
                throw new DOMException('Download cancelled', 'AbortError');
            }
            const batch = parsed.segments.slice(i, i + CONCURRENCY);
            await Promise.all(
                batch.map(async (seg, offset) => {
                    const { res: segRes } = await fetchWithOptionalRelay(seg.url, { signal, credentials: 'omit' });
                    if (!segRes.ok) throw new Error(`Segment ${i + offset + 1} failed (HTTP ${segRes.status})`);
                    const arr = new Uint8Array(await segRes.arrayBuffer());
                    segBuffers[i + offset] = arr;
                    downloadedBytes += arr.byteLength;
                    completed++;
                    const elapsed = Math.max(0.05, (performance.now() - startTime) / 1000);
                    if (onProgress) {
                        onProgress({
                            completed,
                            total: totalSegs,
                            loaded: downloadedBytes,
                            percent: Math.round((completed / totalSegs) * 100),
                            speedBps: downloadedBytes / elapsed
                        });
                    }
                })
            );
        }

        const ext = isAudio ? (parsed.ext === 'mp4' ? 'm4a' : 'aac') : parsed.ext;
        const mime = ext === 'mp4' ? 'video/mp4' : ext === 'm4a' ? 'audio/mp4' : ext === 'aac' ? 'audio/aac' : 'video/mp2t';
        const allParts = parsed.initUrl ? [buffers[0], ...segBuffers] : segBuffers;
        const blob = new Blob(allParts, { type: mime });
        return { blob, ext, totalSegments: totalSegs };
    }

    /**
     * Client-side Audio Extractor: Decodes any browser-supported video/audio Blob/File
     * via Web Audio API and encodes a crisp 16-bit PCM WAV file in pure JS.
     */
    async function extractAudioToWav(fileOrBlob, onStatus) {
        if (onStatus) onStatus('Reading media bytes...');
        const arrayBuf = await fileOrBlob.arrayBuffer();
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) throw new Error('Web Audio API is not supported in this browser.');

        if (onStatus) onStatus('Decoding audio track in browser...');
        const ctx = new AudioCtx();
        let audioBuffer;
        try {
            audioBuffer = await ctx.decodeAudioData(arrayBuf);
        } finally {
            try { await ctx.close(); } catch {}
        }

        if (onStatus) onStatus('Encoding WAV audio file...');
        const numCh = audioBuffer.numberOfChannels;
        const sampleRate = audioBuffer.sampleRate;
        const len = audioBuffer.length;
        const dataBytes = len * numCh * 2;
        const wavBuf = new ArrayBuffer(44 + dataBytes);
        const view = new DataView(wavBuf);

        const writeStr = (off, str) => {
            for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
        };

        writeStr(0, 'RIFF');
        view.setUint32(4, 36 + dataBytes, true);
        writeStr(8, 'WAVE');
        writeStr(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true); // PCM
        view.setUint16(22, numCh, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * numCh * 2, true);
        view.setUint16(32, numCh * 2, true);
        view.setUint16(34, 16, true);
        writeStr(36, 'data');
        view.setUint32(40, dataBytes, true);

        const channels = [];
        for (let ch = 0; ch < numCh; ch++) channels.push(audioBuffer.getChannelData(ch));

        let offset = 44;
        for (let i = 0; i < len; i++) {
            for (let ch = 0; ch < numCh; ch++) {
                let s = channels[ch][i];
                if (s > 1) s = 1;
                else if (s < -1) s = -1;
                view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
                offset += 2;
            }
        }

        return new Blob([wavBuf], { type: 'audio/wav' });
    }

    function buildCliCommands(url) {
        const safeUrl = url.replace(/"/g, '\\"');
        return [
            {
                title: 'Best Video + Audio (MP4)',
                desc: 'Downloads highest quality video & audio merged into MP4',
                cmd: `yt-dlp -f "bv*+ba/b" --merge-output-format mp4 "${safeUrl}"`
            },
            {
                title: '1080p Full HD (MP4)',
                desc: 'Caps video at 1080p with best audio',
                cmd: `yt-dlp -f "bv*[height<=1080]+ba/b[height<=1080]" --merge-output-format mp4 "${safeUrl}"`
            },
            {
                title: 'Audio Only — MP3 (Best Quality)',
                desc: 'Extracts and converts audio directly to MP3',
                cmd: `yt-dlp -x --audio-format mp3 --audio-quality 0 "${safeUrl}"`
            },
            {
                title: 'Audio Only — M4A / AAC',
                desc: 'Extracts native M4A audio without re-encoding loss',
                cmd: `yt-dlp -f "ba" -x --audio-format m4a "${safeUrl}"`
            }
        ];
    }

    return {
        analyzeUrl,
        inspectHls,
        downloadDirectMedia,
        downloadHlsStream,
        extractAudioToWav,
        buildCliCommands,
        guessFileName,
        getRelayUrl,
        setRelayUrl,
        buildFetchUrl
    };
})();
