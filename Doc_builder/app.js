(() => {
    const $ = (id) => document.getElementById(id);
    let mode = 'resume';

    function esc(s) {
        return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderResume() {
        const expLines = $('rExp').value.trim().split(/\r?\n/).filter(Boolean).map((l) => {
            const [role = '', comp = '', yrs = '', desc = ''] = l.split('|').map((x) => x.trim());
            return `<div class="doc-item"><div class="doc-item-head"><span>${esc(role)} — ${esc(comp)}</span><span>${esc(yrs)}</span></div><div>${esc(desc)}</div></div>`;
        }).join('');
        const projLines = $('rProj').value.trim().split(/\r?\n/).filter(Boolean).map((l) => {
            const [title = '', desc = ''] = l.split('|').map((x) => x.trim());
            return `<div class="doc-item"><strong>${esc(title)}:</strong> ${esc(desc)}</div>`;
        }).join('');

        $('a4Sheet').innerHTML = `
            <div class="doc-h1">${esc($('rName').value)}</div>
            <div class="doc-sub">${esc($('rTitle').value)}</div>
            <div class="doc-contact">${esc($('rContact').value)}</div>
            <div class="doc-sec"><h2>Summary</h2><p>${esc($('rSummary').value)}</p></div>
            <div class="doc-sec"><h2>Skills</h2><p>${esc($('rSkills').value)}</p></div>
            <div class="doc-sec"><h2>Experience</h2>${expLines}</div>
            <div class="doc-sec"><h2>Projects</h2>${projLines}</div>
            <div class="doc-sec"><h2>Education</h2><p>${esc($('rEdu').value)}</p></div>
        `;
    }

    function renderInvoice() {
        const cur = $('iCur').value;
        const taxPct = parseFloat($('iTax').value) || 0;
        let sub = 0;
        const rows = $('iItems').value.trim().split(/\r?\n/).filter(Boolean).map((l) => {
            const [desc = 'Item', q = '1', p = '0'] = l.split('|').map((x) => x.trim());
            const qty = parseFloat(q) || 0;
            const price = parseFloat(p) || 0;
            const total = qty * price;
            sub += total;
            return `<tr><td>${esc(desc)}</td><td>${qty}</td><td>${cur}${price.toFixed(2)}</td><td><strong>${cur}${total.toFixed(2)}</strong></td></tr>`;
        }).join('');
        const tax = sub * (taxPct / 100);
        const grand = sub + tax;

        $('a4Sheet').innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px">
                <div>
                    <div class="doc-h1">INVOICE</div>
                    <div style="color:#475569;margin-top:4px">From: <strong>${esc($('iFrom').value)}</strong></div>
                </div>
                <div style="text-align:right;font-size:9.5pt">
                    <div><strong>Invoice #:</strong> ${esc($('iNum').value)}</div>
                    <div><strong>Date:</strong> ${esc($('iDate').value)}</div>
                </div>
            </div>
            <div style="margin-top:14px"><strong>Bill To:</strong> ${esc($('iTo').value)}</div>
            <table class="inv-table">
                <thead><tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Amount</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>
            <div class="inv-totals">
                <div><span>Subtotal</span><span>${cur}${sub.toFixed(2)}</span></div>
                <div><span>Tax (${taxPct}%)</span><span>${cur}${tax.toFixed(2)}</span></div>
                <div class="inv-grand"><span>Total</span><span>${cur}${grand.toFixed(2)}</span></div>
            </div>
            <div style="margin-top:28px;font-size:9pt;color:#475569;border-top:1px solid #cbd5e1;padding-top:8px">${esc($('iNotes').value)}</div>
        `;
    }

    function render() {
        if (mode === 'resume') renderResume();
        else renderInvoice();
    }

    document.querySelectorAll('.tab').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            mode = btn.dataset.doc;
            $('resumeForm').classList.toggle('hidden', mode !== 'resume');
            $('invoiceForm').classList.toggle('hidden', mode !== 'invoice');
            render();
        });
    });

    document.querySelectorAll('input, textarea, select').forEach((el) => el.addEventListener('input', render));
    $('printDocBtn').addEventListener('click', () => window.print());
    render();
})();
