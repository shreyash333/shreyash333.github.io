(() => {
    const $ = (id) => document.getElementById(id);
    const els = {
        qrType: $('qrType'), textInputs: $('textInputs'), wifiInputs: $('wifiInputs'), upiInputs: $('upiInputs'),
        qrText: $('qrText'), wifiSsid: $('wifiSsid'), wifiPass: $('wifiPass'), wifiEnc: $('wifiEnc'),
        upiId: $('upiId'), upiName: $('upiName'), upiAmt: $('upiAmt'),
        qrFg: $('qrFg'), qrBg: $('qrBg'), qrCanvasWrap: $('qrCanvasWrap'), downloadQrBtn: $('downloadQrBtn'),
        scanDrop: $('scanDrop'), scanInput: $('scanInput'), scanBrowseBtn: $('scanBrowseBtn'),
        scanResultBox: $('scanResultBox'), scanResultText: $('scanResultText'),
        copyScanBtn: $('copyScanBtn'), openScanLink: $('openScanLink')
    };

    function getPayload() {
        const t = els.qrType.value;
        if (t === 'wifi') {
            return `WIFI:T:${els.wifiEnc.value};S:${els.wifiSsid.value};P:${els.wifiPass.value};;`;
        }
        if (t === 'upi') {
            const amt = els.upiAmt.value ? `&am=${encodeURIComponent(els.upiAmt.value)}` : '';
            return `upi://pay?pa=${encodeURIComponent(els.upiId.value)}&pn=${encodeURIComponent(els.upiName.value)}${amt}&cu=INR`;
        }
        return els.qrText.value || 'https://shreyash333.github.io/shreyash_app/';
    }

    function renderQr() {
        els.qrCanvasWrap.innerHTML = '';
        new QRCode(els.qrCanvasWrap, {
            text: getPayload(),
            width: 220,
            height: 220,
            colorDark: els.qrFg.value,
            colorLight: els.qrBg.value,
            correctLevel: QRCode.CorrectLevel.M
        });
    }

    els.qrType.addEventListener('change', () => {
        const t = els.qrType.value;
        els.textInputs.classList.toggle('hidden', t !== 'text');
        els.wifiInputs.classList.toggle('hidden', t !== 'wifi');
        els.upiInputs.classList.toggle('hidden', t !== 'upi');
        renderQr();
    });

    [els.qrText, els.wifiSsid, els.wifiPass, els.wifiEnc, els.upiId, els.upiName, els.upiAmt, els.qrFg, els.qrBg]
        .forEach((el) => el.addEventListener('input', renderQr));

    els.downloadQrBtn.addEventListener('click', () => {
        const canvas = els.qrCanvasWrap.querySelector('canvas');
        const img = els.qrCanvasWrap.querySelector('img');
        const dataUrl = canvas ? canvas.toDataURL('image/png') : (img ? img.src : '');
        if (!dataUrl) return;
        const a = document.createElement('a');
        a.href = dataUrl; a.download = 'qr-code.png';
        document.body.appendChild(a); a.click(); a.remove();
    });

    function decodeImage(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                const c = document.createElement('canvas');
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                const cx = c.getContext('2d');
                cx.drawImage(img, 0, 0);
                const imgData = cx.getImageData(0, 0, c.width, c.height);
                const code = jsQR(imgData.data, c.width, c.height);
                els.scanResultBox.classList.remove('hidden');
                if (code) {
                    els.scanResultText.textContent = code.data;
                    const isUrl = /^https?:\/\//i.test(code.data.trim());
                    els.openScanLink.classList.toggle('hidden', !isUrl);
                    if (isUrl) els.openScanLink.href = code.data.trim();
                } else {
                    els.scanResultText.textContent = 'No QR code detected in this image.';
                    els.openScanLink.classList.add('hidden');
                }
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }

    els.scanBrowseBtn.addEventListener('click', (e) => { e.stopPropagation(); els.scanInput.click(); });
    els.scanDrop.addEventListener('click', () => els.scanInput.click());
    els.scanInput.addEventListener('change', (e) => { if (e.target.files[0]) decodeImage(e.target.files[0]); e.target.value = ''; });
    els.copyScanBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(els.scanResultText.textContent);
            els.copyScanBtn.textContent = 'Copied!';
            setTimeout(() => { els.copyScanBtn.textContent = 'Copy'; }, 1200);
        } catch {}
    });

    renderQr();
})();
