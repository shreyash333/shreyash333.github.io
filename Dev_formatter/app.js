(() => {
    const $ = (id) => document.getElementById(id);

    document.querySelectorAll('.tab').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('hidden', p.id !== btn.dataset.tab));
        });
    });

    // JSON
    $('jsonPrettyBtn').addEventListener('click', () => {
        try {
            const obj = JSON.parse($('jsonIn').value);
            $('jsonOut').value = JSON.stringify(obj, null, 2);
            $('jsonStatus').textContent = 'Valid JSON ✓';
        } catch (err) {
            $('jsonStatus').textContent = `Error: ${err.message}`;
        }
    });
    $('jsonMinBtn').addEventListener('click', () => {
        try {
            const obj = JSON.parse($('jsonIn').value);
            $('jsonOut').value = JSON.stringify(obj);
            $('jsonStatus').textContent = 'Minified ✓';
        } catch (err) {
            $('jsonStatus').textContent = `Error: ${err.message}`;
        }
    });
    $('jsonCopyBtn').addEventListener('click', () => navigator.clipboard?.writeText($('jsonOut').value));

    // SQL Formatter
    const SQL_KW = ['SELECT', 'FROM', 'WHERE', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN', 'FULL JOIN', 'JOIN', 'ON', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET', 'UNION ALL', 'UNION', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'CREATE TABLE', 'AND', 'OR'];
    function formatSql(sql) {
        let out = sql.replace(/\s+/g, ' ').trim();
        for (const kw of SQL_KW) {
            const re = new RegExp(`\\b${kw}\\b`, 'gi');
            out = out.replace(re, `\n${kw}`);
        }
        return out.replace(/,\s*/g, ',\n  ').trim();
    }
    $('sqlFormatBtn').addEventListener('click', () => { $('sqlOut').value = formatSql($('sqlIn').value); });
    $('sqlCopyBtn').addEventListener('click', () => navigator.clipboard?.writeText($('sqlOut').value));

    // CSV Parser
    function parseCsv(text) {
        return text.trim().split(/\r?\n/).map((line) => {
            const cols = [];
            let cur = '', inQ = false;
            for (let i = 0; i < line.length; i++) {
                const ch = line[i];
                if (ch === '"') { inQ = !inQ; }
                else if (ch === ',' && !inQ) { cols.push(cur.trim()); cur = ''; }
                else cur += ch;
            }
            cols.push(cur.trim());
            return cols;
        });
    }
    function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    $('csvParseBtn').addEventListener('click', () => {
        const rows = parseCsv($('csvIn').value);
        if (!rows.length) return;
        const hdr = rows[0];
        const body = rows.slice(1);
        $('csvTable').innerHTML = `<thead><tr>${hdr.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>`;
    });
    $('csvToJsonBtn').addEventListener('click', () => {
        const rows = parseCsv($('csvIn').value);
        if (rows.length < 2) return;
        const hdr = rows[0];
        const json = rows.slice(1).map((r) => Object.fromEntries(hdr.map((h, i) => [h, r[i] ?? ''])));
        navigator.clipboard?.writeText(JSON.stringify(json, null, 2));
    });

    // Line Diff
    $('runDiffBtn').addEventListener('click', () => {
        const a = $('diffA').value.split(/\r?\n/);
        const b = $('diffB').value.split(/\r?\n/);
        const max = Math.max(a.length, b.length);
        const lines = [];
        for (let i = 0; i < max; i++) {
            const la = a[i], lb = b[i];
            if (la === lb) {
                lines.push(`<div class="diff-same">  ${esc(la ?? '')}</div>`);
            } else {
                if (la !== undefined) lines.push(`<div class="diff-del">- ${esc(la)}</div>`);
                if (lb !== undefined) lines.push(`<div class="diff-add">+ ${esc(lb)}</div>`);
            }
        }
        $('diffOut').innerHTML = lines.join('');
    });
})();
