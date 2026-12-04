/* LogicLab HDL engine — Verilog + VHDL subset (2-state, <=32-bit) */
(function (G) {
'use strict';
const E_ = (m, l) => { const e = new Error(m); e.line = l || 0; e.hdl = 1; throw e; };
const P2 = Math.pow;
const MASK = w => (w >= 32 || w <= 0) ? 4294967295 : P2(2, w) - 1;
const sgn = (v, w) => { w = w || 32; return w >= 32 ? (v | 0) : (v >= P2(2, w - 1) ? v - P2(2, w) : v); };
const clog2 = v => { let n = 0; v = Math.max(0, v - 1); while (v > 0) { n++; v = Math.floor(v / 2); } return n; };

/* ------------------------------------------------------------ lexer */
const VOPS = ['<<<', '>>>', '===', '!==', '~&', '~|', '~^', '^~', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '**', '+:', '-:'];
const HOPS = ['<=', '>=', '=>', ':=', '/=', '**', '<>'];
function lex(src, vh) {
    const T = [], n = src.length; let i = 0, ln = 1;
    const push = (t, v) => T.push({ t, v, l: ln });
    while (i < n) {
        const c = src[i];
        if (c === '\n') { ln++; i++; continue; }
        if (c <= ' ') { i++; continue; }
        if (vh ? (c === '-' && src[i + 1] === '-') : (c === '/' && src[i + 1] === '/')) { while (i < n && src[i] !== '\n') i++; continue; }
        if (!vh && c === '/' && src[i + 1] === '*') { let j = src.indexOf('*/', i + 2); if (j < 0) j = n; for (let k = i; k < j; k++) if (src[k] === '\n') ln++; i = j + 2; continue; }
        if (!vh && c === '`') { while (i < n && src[i] !== '\n') i++; continue; }
        if (c === '"') { let j = i + 1; while (j < n && src[j] !== '"' && src[j] !== '\n') j++; push('s', src.slice(i + 1, j)); i = j + 1; continue; }
        if (vh && c === "'" && src[i + 2] === "'") { push('c', src[i + 1]); i += 3; continue; }
        if (/[0-9]/.test(c) || (!vh && c === "'" && /[sSbBoOdDhH]/.test(src[i + 1]))) {
            const rest = src.slice(i, i + 80);
            if (vh) {
                let m = /^(\d+)#([0-9a-fA-F_]+)#/.exec(rest);
                if (m) { push('n', { v: parseInt(m[2].replace(/_/g, ''), +m[1]), w: 0 }); i += m[0].length; continue; }
                m = /^\d[\d_]*/.exec(rest); push('n', { v: +m[0].replace(/_/g, ''), w: 0 }); i += m[0].length; continue;
            }
            let m = /^(\d[\d_]*)?\s*'([sS])?([bBoOdDhH])([0-9a-fA-FxXzZ?_]+)/.exec(rest);
            if (m) {
                const w = m[1] ? +m[1].replace(/_/g, '') : 0, b = m[3].toLowerCase(), k = { b: 1, o: 3, h: 4, d: 0 }[b];
                let v = 0, wm = 0; const ds = m[4].replace(/_/g, '');
                if (b === 'd') v = parseInt(ds, 10) || 0;
                else for (let q = 0; q < ds.length; q++) { const ch = ds[q]; const bitPos = (ds.length - 1 - q) * k; let d = 0; if (/[xXzZ?]/.test(ch)) wm += (P2(2, k) - 1) * P2(2, bitPos); else d = parseInt(ch, 16); v = v * P2(2, k) + d; }
                const W = w > 32 ? 32 : w; if (W) { v = v % P2(2, W); wm = wm % P2(2, W); } else { v = v % 4294967296; wm = wm % 4294967296; }
                push('n', { v, w: W, s: !!m[2], wm }); i += m[0].length; continue;
            }
            m = /^\d[\d_]*/.exec(rest); push('n', { v: +m[0].replace(/_/g, ''), w: 0, s: true }); i += m[0].length; continue;
        }
        if (/[A-Za-z_$]/.test(c)) {
            let j = i + 1; while (j < n && /[\w$]/.test(src[j])) j++;
            let id = src.slice(i, j);
            if (vh && /^[xXoObB]$/.test(id) && src[j] === '"') { let k = j + 1; while (k < n && src[k] !== '"') k++; push('b', { base: id.toLowerCase(), s: src.slice(j + 1, k).replace(/_/g, '') }); i = k + 1; continue; }
            push('i', vh ? id.toLowerCase() : id); i = j; continue;
        }
        const ops = vh ? HOPS : VOPS; let o = null;
        for (const x of ops) if (src.startsWith(x, i)) { o = x; break; }
        if (!o) o = c;
        push('o', o); i += o.length;
    }
    return T;
}
function mkP(T) {
    let p = 0; const eof = { t: 'e', v: '<end of file>', l: T.length ? T[T.length - 1].l : 1 };
    const H = {
        pk: (k = 0) => T[p + k] || eof, nx: () => T[p++] || eof,
        isO: (v, k = 0) => { const t = T[p + k]; return !!t && t.t === 'o' && t.v === v; },
        isK: (v, k = 0) => { const t = T[p + k]; return !!t && t.t === 'i' && t.v === v; },
        get p() { return p; }, set p(v) { p = v; }
    };
    H.eatO = v => H.isO(v) ? (p++, true) : false;
    H.eatK = v => H.isK(v) ? (p++, true) : false;
    H.exO = v => { if (!H.eatO(v)) E_(`expected '${v}' but found '${H.pk().v}'`, H.pk().l); };
    H.exK = v => { if (!H.eatK(v)) E_(`expected '${v}' but found '${H.pk().v}'`, H.pk().l); };
    H.id = () => { const t = H.nx(); if (t.t !== 'i') E_(`expected a name but found '${t.v}'`, t.l); return t.v; };
    return H;
}

/* ------------------------------------------------------------ Verilog parser */
const V_KW = new Set(['module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'assign', 'always', 'initial', 'begin', 'end', 'if', 'else', 'case', 'casez', 'casex', 'endcase', 'for', 'while', 'repeat', 'forever', 'parameter', 'localparam', 'integer', 'genvar', 'generate', 'endgenerate', 'function', 'task', 'posedge', 'negedge', 'default', 'wait']);
const V_PRIM = new Set(['and', 'or', 'nand', 'nor', 'xor', 'xnor', 'not', 'buf']);
function parseV(src) {
    const T = lex(src, false), h = mkP(T), { pk, nx, isO, isK, eatO, eatK, exO, exK, id } = h;
    const mods = [];
    const VP = [['||'], ['&&'], ['|'], ['^', '~^', '^~'], ['&'], ['==', '!=', '===', '!=='], ['<', '<=', '>', '>='], ['<<', '>>', '<<<', '>>>'], ['+', '-'], ['*', '/', '%'], ['**']];
    const ex = () => tern();
    function tern() { const c = bin(0); if (isO('?')) { const l = nx().l; const a = tern(); exO(':'); const b = tern(); return { k: 't', c, a, b, l }; } return c; }
    function bin(lv) {
        if (lv >= VP.length) return un();
        let l = bin(lv + 1);
        while (pk().t === 'o' && VP[lv].includes(pk().v)) { const t = nx(); l = { k: 'b', op: t.v, a: l, b: bin(lv + 1), l: t.l }; }
        return l;
    }
    function un() {
        const t = pk();
        if (t.t === 'o' && ['+', '-', '!', '~', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(t.v)) { nx(); return { k: 'u', op: t.v, a: un(), l: t.l }; }
        return prim();
    }
    function sel(b) {
        while (isO('[')) {
            const l = nx().l; const i = ex();
            if (eatO(':')) { const lo = ex(); exO(']'); b = { k: 's', b, hi: i, lo, l }; }
            else if (isO('+:') || isO('-:')) { const d = nx().v; const w = ex(); exO(']'); b = { k: 'ps', b, i, w, d, l }; }
            else { exO(']'); b = { k: 'x', b, i, l }; }
        }
        return b;
    }
    function args() { const a = []; if (eatO('(')) { if (!eatO(')')) { do a.push(ex()); while (eatO(',')); exO(')'); } } return a; }
    function prim() {
        const t = pk();
        if (t.t === 'n') { nx(); return { k: 'n', v: t.v.v, w: t.v.w, s: t.v.s, wm: t.v.wm, l: t.l }; }
        if (t.t === 's') { nx(); return { k: 'str', v: t.v, l: t.l }; }
        if (isO('(')) { nx(); const e = ex(); exO(')'); return e; }
        if (isO('{')) {
            nx(); const f = ex();
            if (isO('{')) { nx(); const p = []; do p.push(ex()); while (eatO(',')); exO('}'); exO('}'); return { k: 'r', n: f, p, l: t.l }; }
            const p = [f]; while (eatO(',')) p.push(ex()); exO('}'); return { k: 'c', p, l: t.l };
        }
        if (t.t === 'i') { nx(); if (isO('(')) return { k: 'f', n: t.v, a: args(), l: t.l }; if (t.v[0] === '$') return { k: 'f', n: t.v, a: [], l: t.l }; return sel({ k: 'i', n: t.v, l: t.l }); }
        E_(`unexpected '${t.v}' in expression`, t.l);
    }
    function lv() {
        if (isO('{')) { const l = nx().l; const p = []; do p.push(lv()); while (eatO(',')); exO('}'); return { k: 'c', p, l }; }
        const t = nx(); if (t.t !== 'i') E_(`expected a signal name but found '${t.v}'`, t.l);
        return sel({ k: 'i', n: t.v, l: t.l });
    }
    function evlist() {
        // after '@'
        if (eatO('*')) return 'star';
        exO('(');
        if (eatO('*')) { exO(')'); return 'star'; }
        const L = [];
        do {
            let e = 'a'; if (eatK('posedge')) e = 'p'; else if (eatK('negedge')) e = 'n';
            L.push({ e, x: tern() });
        } while (eatK('or') || eatO(','));
        exO(')'); return L;
    }
    function delayExpr() { if (eatO('(')) { const e = ex(); exO(')'); return e; } const t = pk(); if (t.t === 'n') { nx(); return { k: 'n', v: t.v.v, w: 0, l: t.l }; } return { k: 'i', n: id(), l: t.l }; }
    function stmt() {
        const t = pk();
        if (eatO(';')) return { k: 'blk', s: [], l: t.l };
        if (eatK('begin')) { if (eatO(':')) id(); const s = []; while (!isK('end')) { if (pk().t === 'e') E_("missing 'end'", t.l); s.push(stmt()); } nx(); return { k: 'blk', s, l: t.l }; }
        if (eatK('if')) { exO('('); const c = ex(); exO(')'); const a = stmt(); const e = eatK('else') ? stmt() : null; return { k: 'if', c, t: a, e, l: t.l }; }
        if (isK('case') || isK('casez') || isK('casex')) {
            nx(); exO('('); const e = ex(); exO(')'); const items = [];
            while (!isK('endcase')) {
                if (pk().t === 'e') E_("missing 'endcase'", t.l);
                if (eatK('default')) { eatO(':'); items.push({ m: null, s: stmt() }); continue; }
                const m = []; do m.push(ex()); while (eatO(',')); exO(':'); items.push({ m, s: stmt() });
            }
            nx(); return { k: 'case', e, items, z: t.v !== 'case', l: t.l };
        }
        if (eatK('for')) { exO('('); const init = asg(); exO(';'); const c = ex(); exO(';'); const step = asg(); exO(')'); return { k: 'for', init, c, step, b: stmt(), l: t.l }; }
        if (eatK('while')) { exO('('); const c = ex(); exO(')'); return { k: 'while', c, b: stmt(), l: t.l }; }
        if (eatK('repeat')) { exO('('); const n = ex(); exO(')'); return { k: 'rep', n, b: stmt(), l: t.l }; }
        if (eatK('forever')) return { k: 'fv', b: stmt(), l: t.l };
        if (eatO('#')) { const d = delayExpr(); return { k: 'dly', d, s: stmt(), l: t.l }; }
        if (eatO('@')) { const ev = evlist(); return { k: 'ev', ev, s: stmt(), l: t.l }; }
        if (eatK('wait')) { exO('('); const c = ex(); exO(')'); return { k: 'wait', c, s: stmt(), l: t.l }; }
        if (t.t === 'i' && t.v[0] === '$') { nx(); const a = args(); exO(';'); return { k: 'sys', n: t.v, a, l: t.l }; }
        if (t.t === 'i' && (t.v === 'function' || t.v === 'task')) E_('functions/tasks are not supported', t.l);
        const s = asg(); exO(';'); return s;
    }
    function asg() {
        const l = lv(), t = nx();
        if (!(t.t === 'o' && (t.v === '=' || t.v === '<='))) E_(`expected '=' or '<=' but found '${t.v}'`, t.l);
        if (eatO('#')) delayExpr();
        return { k: 'as', l, r: ex(), nb: t.v === '<=', ln: t.l };
    }
    function rng() { if (!isO('[')) return null; nx(); const hi = ex(); exO(':'); const lo = ex(); exO(']'); return { hi, lo }; }
    function params(M) {
        // after '#(' : parameter A = 1, B = 2
        do { eatK('parameter'); eatK('integer'); rng(); const n = id(); exO('='); M.params.push({ n, e: ex() }); } while (eatO(','));
        exO(')');
    }
    function portsANSI(M) {
        let dir = 'input', reg = false, s = false, r = null;
        do {
            if (isK('input') || isK('output') || isK('inout')) { dir = nx().v; reg = false; s = false; r = null; if (eatK('wire') || eatK('logic')) { } else if (eatK('reg')) reg = true; if (eatK('signed')) s = true; r = rng(); }
            const t = pk(); const n = id(); M.ports.push({ n, dir, rng: r, s, reg, l: t.l });
        } while (eatO(','));
        exO(')');
    }
    function declNames(kind, M, items, genOK) {
        const reg = kind === 'reg' || kind === 'integer'; let s = kind === 'integer'; if (eatK('signed')) s = true;
        const r = kind === 'integer' ? { hi: { k: 'n', v: 31, w: 0 }, lo: { k: 'n', v: 0, w: 0 } } : rng();
        do {
            const t = pk(); const n = id(); let mem = null;
            if (isO('[')) { nx(); const a = ex(); exO(':'); const b = ex(); exO(']'); mem = { a, b }; }
            let init = null; if (eatO('=')) init = ex();
            items.push({ k: 'net', n, rng: r, s, mem, init, reg, l: t.l });
        } while (eatO(','));
        exO(';');
    }
    function conns(M) { const L = []; exO('('); if (!eatO(')')) { do { if (eatO('.')) { const n = id(); exO('('); const e = isO(')') ? null : ex(); exO(')'); L.push({ n, e }); } else L.push({ e: ex() }); } while (eatO(',')); exO(')'); } return L; }
    function item(M, items) {
        const t = pk();
        if (t.t !== 'i') E_(`unexpected '${t.v}'`, t.l);
        const w = t.v;
        if (w === 'input' || w === 'output' || w === 'inout') {
            nx(); let reg = false, s = false; if (eatK('wire') || eatK('logic')) { } else if (eatK('reg')) reg = true; if (eatK('signed')) s = true; const r = rng();
            do { const n = id(); let p = M.ports.find(x => x.n === n); if (!p) { p = { n, l: t.l }; M.ports.push(p); } Object.assign(p, { dir: w, rng: r, s, reg }); } while (eatO(',')); exO(';'); return;
        }
        if (w === 'wire' || w === 'reg' || w === 'integer' || w === 'logic' || w === 'tri') {
            nx(); const tmp = []; declNames(w === 'logic' || w === 'tri' ? 'wire' : w, M, tmp);
            for (const d of tmp) {
                const pt = M.ports.find(x => x.n === d.n);
                if (pt && !pt.rng && d.rng) { pt.rng = d.rng; pt.s = d.s; pt.reg = pt.reg || d.reg; continue; }
                if (pt) { pt.reg = pt.reg || d.reg; continue; }
                items.push(d);
                if (w === 'wire' && d.init) { items.push({ k: 'assign', l: { k: 'i', n: d.n, l: d.l }, r: d.init, ln: d.l }); d.init = null; }
            }
            return;
        }
        if (w === 'parameter' || w === 'localparam') { nx(); eatK('integer'); rng(); do { const n = id(); exO('='); items.push({ k: 'param', n, e: ex(), loc: w === 'localparam', l: t.l }); } while (eatO(',')); exO(';'); return; }
        if (w === 'genvar') { nx(); do id(); while (eatO(',')); exO(';'); return; }
        if (w === 'generate' || w === 'endgenerate') { nx(); return; }
        if (w === 'assign') { nx(); if (eatO('#')) delayExpr(); do { const l = lv(); exO('='); items.push({ k: 'assign', l, r: ex(), ln: t.l }); } while (eatO(',')); exO(';'); return; }
        if (w === 'always') { nx(); let ev = null; if (isO('@')) { nx(); ev = evlist(); } items.push({ k: 'always', ev, body: stmt(), l: t.l }); return; }
        if (w === 'initial') { nx(); items.push({ k: 'init', body: stmt(), l: t.l }); return; }
        if (w === 'for') {
            nx(); exO('('); eatK('genvar'); const init = asg(); exO(';'); const c = ex(); exO(';'); const step = asg(); exO(')');
            const sub = []; blockItems(M, sub); items.push({ k: 'gfor', init, c, step, items: sub, l: t.l }); return;
        }
        if (w === 'if') { nx(); exO('('); const c = ex(); exO(')'); const a = []; blockItems(M, a); let b = []; if (eatK('else')) blockItems(M, b); items.push({ k: 'gif', c, t: a, e: b, l: t.l }); return; }
        if (w === 'function' || w === 'task') E_('functions/tasks are not supported', t.l);
        if (V_PRIM.has(w)) {
            nx(); if (eatO('#')) delayExpr(); if (pk().t === 'i') nx(); exO('('); const a = []; do a.push(ex()); while (eatO(',')); exO(')'); exO(';');
            items.push({ k: 'prim', op: w, a, l: t.l }); return;
        }
        if (V_KW.has(w)) E_(`unexpected keyword '${w}'`, t.l);
        // module instance
        nx(); const prm = [];
        if (eatO('#')) { exO('('); if (!eatO(')')) { do { if (eatO('.')) { const n = id(); exO('('); const e = ex(); exO(')'); prm.push({ n, e }); } else prm.push({ e: ex() }); } while (eatO(',')); exO(')'); } }
        do { const nm = id(); if (isO('[')) E_('instance arrays are not supported', pk().l); items.push({ k: 'inst', m: w, params: prm, name: nm, conns: conns(M), l: t.l }); } while (eatO(','));
        exO(';');
    }
    function blockItems(M, out) { if (eatK('begin')) { if (eatO(':')) id(); while (!isK('end')) { if (pk().t === 'e') E_("missing 'end'", pk().l); item(M, out); } nx(); } else item(M, out); }
    while (pk().t !== 'e') {
        const t = pk(); exK('module');
        const M = { name: id(), params: [], ports: [], items: [], lang: 'v', l: t.l };
        if (eatO('#')) { exO('('); params(M); }
        if (eatO('(')) { if (!eatO(')')) { if (isK('input') || isK('output') || isK('inout')) portsANSI(M); else { do M.ports.push({ n: id(), dir: null, l: pk().l }); while (eatO(',')); exO(')'); } } }
        exO(';');
        while (!isK('endmodule')) { if (pk().t === 'e') E_("missing 'endmodule'", t.l); item(M, M.items); }
        nx();
        for (const pt of M.ports) if (!pt.dir) E_(`port '${pt.n}' has no direction`, pt.l);
        mods.push(M);
    }
    if (!mods.length) E_('no module found', 1);
    return mods;
}
G.__hdl = { E_, P2, MASK, sgn, clog2, lex, mkP, parseV };
})(typeof window !== 'undefined' ? window : globalThis);
