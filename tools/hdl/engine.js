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
(function (G) {
'use strict';
const { E_, lex, mkP } = G.__hdl;
const UNITS = { fs: 1e-6, ps: 1e-3, ns: 1, us: 1e3, ms: 1e6, sec: 1e9 };
const H_END = new Set(['end', 'elsif', 'else', 'when']);
function parseH(src) {
    const T = lex(src, true), h = mkP(T), { pk, nx, isO, isK, eatO, eatK, exO, exK, id } = h;
    const ents = new Map(), archs = new Map(), comps = new Set();
    const bitsOf = (s, base) => { const k = { b: 1, o: 3, x: 4 }[base]; let v = 0; for (const ch of s) v = v * Math.pow(2, k) + (/[0-9a-f]/i.test(ch) ? parseInt(ch, 16) : 0); return v % 4294967296; };
    /* ---------- expressions */
    const LOG = { and: '&', or: '|', xor: '^', xnor: '~^', nand: 'nand', nor: 'nor' };
    const ex = () => logic();
    function logic() { let l = rel(); while (pk().t === 'i' && LOG[pk().v] !== undefined) { const t = nx(); l = { k: 'b', op: LOG[t.v], a: l, b: rel(), l: t.l }; } return l; }
    function rel() {
        let l = add();
        if (pk().t === 'o' && ['=', '/=', '<', '<=', '>', '>='].includes(pk().v)) { const t = nx(); l = { k: 'b', op: t.v === '=' ? '==' : t.v === '/=' ? '!=' : t.v, a: l, b: add(), l: t.l }; }
        return l;
    }
    function add() {
        let l;
        if (isO('+') || isO('-')) { const t = nx(); const a = mul(); l = t.v === '-' ? { k: 'u', op: '-', a, l: t.l } : a; } else l = mul();
        while (isO('+') || isO('-') || isO('&')) {
            const t = nx(), r = mul();
            if (t.v === '&') l = l.k === 'c' && !l.par ? { k: 'c', p: l.p.concat([r]), l: t.l } : { k: 'c', p: [l, r], l: t.l };
            else l = { k: 'b', op: t.v, a: l, b: r, l: t.l };
        }
        return l;
    }
    function mul() { let l = pw(); while (isO('*') || isO('/') || isK('mod') || isK('rem')) { const t = nx(); l = { k: 'b', op: t.v, a: l, b: pw(), l: t.l }; } return l; }
    function pw() {
        if (isK('not')) { const t = nx(); return { k: 'u', op: '~', a: pw(), l: t.l }; }
        if (isK('abs')) { const t = nx(); return { k: 'u', op: 'abs', a: pw(), l: t.l }; }
        const a = prim(); if (isO('**')) { const t = nx(); return { k: 'b', op: '**', a, b: pw(), l: t.l }; } return a;
    }
    function prim() {
        const t = pk();
        if (t.t === 'n') { nx(); return { k: 'n', v: t.v.v, w: 0, s: true, l: t.l }; }
        if (t.t === 'c') { nx(); return { k: 'n', v: t.v === '1' || t.v === 'H' ? 1 : 0, w: 1, l: t.l }; }
        if (t.t === 's') { nx(); const s = t.v; let v = 0; for (const ch of s) v = v * 2 + (ch === '1' || ch === 'H' ? 1 : 0); return { k: 'n', v: v % 4294967296, w: s.length, str: s, l: t.l }; }
        if (t.t === 'b') { nx(); const k = { b: 1, o: 3, x: 4 }[t.v.base]; return { k: 'n', v: bitsOf(t.v.s, t.v.base), w: Math.min(32, t.v.s.length * k), l: t.l }; }
        if (isO('(')) {
            nx();
            if (isK('others')) { nx(); exO('=>'); const v = ex(); exO(')'); return { k: 'o', v, l: t.l }; }
            const e = ex(); exO(')'); return { k: 'c', p: [e], par: true, l: t.l, single: true };
        }
        if (t.t === 'i') {
            nx(); let e;
            if (t.v === 'true' || t.v === 'false') return { k: 'n', v: t.v === 'true' ? 1 : 0, w: 1, l: t.l };
            if (isO('(')) e = parens({ k: 'i', n: t.v, l: t.l }, true); else e = { k: 'i', n: t.v, l: t.l };
            while (isO('(')) e = parens(e, false);
            if (isO("'") && pk(1).t === 'i') { nx(); const a = nx().v; if (isO('(') && (a === 'image' || a === 'length')) { nx(); const x = ex(); exO(')'); e = { k: 'f', n: "'" + a, a: [x], l: t.l }; } else e = { k: 'f', n: "'" + a, a: [e], l: t.l }; }
            return e;
        }
        E_(`unexpected '${t.v}' in expression`, t.l);
    }
    function parens(base, isName) {
        const l = nx().l; const a = ex();
        if (isK('downto') || isK('to')) { const rev = nx().v === 'to'; const b = ex(); exO(')'); return { k: 's', b: base, hi: rev ? b : a, lo: rev ? a : b, rev, l }; }
        const args = [a]; while (eatO(',')) args.push(ex()); exO(')');
        return isName ? { k: 'f', n: base.n, a: args, l } : { k: 'x', b: base, i: a, l };
    }
    const unwrap = e => (e.k === 'c' && e.single) ? e.p[0] : e;
    const exU = () => { const e = ex(); return e.k === 'c' && e.single ? e.p[0] : e; };
    function timeExpr() { let e = ex(); if (pk().t === 'i' && UNITS[pk().v] !== undefined) { const u = UNITS[nx().v]; e = u === 1 ? e : { k: 'b', op: '*', a: e, b: { k: 'n', v: u, w: 0, real: 1 } }; } return e; }
    /* ---------- types */
    function range() { // (hi downto lo) | (lo to hi)
        exO('('); const a = ex(); let rev = false, hi, lo;
        if (eatK('downto')) { hi = a; lo = ex(); } else { exK('to'); rev = true; lo = a; hi = ex(); }
        exO(')'); return { hi, lo, rev };
    }
    function type() {
        const t = pk(); const n = id();
        if (n === 'std_logic' || n === 'std_ulogic' || n === 'bit') return { t: 'bit' };
        if (n === 'boolean') return { t: 'bit' };
        if (['std_logic_vector', 'std_ulogic_vector', 'bit_vector', 'unsigned', 'signed'].includes(n)) { const r = isO('(') ? range() : null; return Object.assign({ t: 'vec', s: n === 'signed' }, r || { hi: { k: 'n', v: 31, w: 0 }, lo: { k: 'n', v: 0, w: 0 } }); }
        if (n === 'integer' || n === 'natural' || n === 'positive') {
            let lo = null, hi = null; if (eatK('range')) { lo = ex(); const d = nx().v; hi = ex(); if (d === 'downto') { const q = lo; lo = hi; hi = q; } } else if (n !== 'integer') lo = { k: 'n', v: n === 'positive' ? 1 : 0, w: 0 };
            return { t: 'int', lo, hi };
        }
        return { t: 'named', n, l: t.l };
    }
    function sigDecls(kind, out) {
        const names = [id()]; while (eatO(',')) names.push(id());
        exO(':'); const ty = type(); let init = null; if (eatO(':=')) init = exU(); exO(';');
        for (const n of names) out.push({ k: kind === 'constant' ? 'param' : 'net', n, ty, init, e: init, loc: true, l: pk().l });
    }
    function portList(M) {
        exO('(');
        do {
            const names = [id()]; while (eatO(',')) names.push(id()); exO(':');
            let dir = 'input'; if (isK('in')) { nx(); } else if (isK('out') || isK('buffer')) { nx(); dir = 'output'; } else if (isK('inout')) { nx(); dir = 'inout'; }
            const ty = type(); if (eatO(':=')) exU();
            for (const n of names) M.ports.push({ n, dir, ty, l: pk().l });
        } while (eatO(';'));
        exO(')'); exO(';');
    }
    function genericList(M) {
        exO('(');
        do { const names = [id()]; while (eatO(',')) names.push(id()); exO(':'); type(); let e = null; if (eatO(':=')) e = exU(); for (const n of names) M.params.push({ n, e: e || { k: 'n', v: 0, w: 0 } }); } while (eatO(';'));
        exO(')'); exO(';');
    }
    /* ---------- declarations */
    function decl(out) {
        const t = pk();
        if (isK('signal') || isK('variable') || isK('constant') || isK('shared')) { eatK('shared'); const k = nx().v; sigDecls(k, out); return true; }
        if (isK('type')) {
            nx(); const n = id(); exK('is');
            if (eatO('(')) { const L = []; do L.push(id()); while (eatO(',')); exO(')'); exO(';'); out.push({ k: 'type', n, enum: L, l: t.l }); }
            else { exK('array'); exO('('); const a = ex(); let b; if (isK('to') || isK('downto')) { const d = nx().v; b = ex(); if (d === 'downto') b = [a, a = b][0]; } else { exO('<>'); b = null; } exO(')'); exK('of'); const el = type(); exO(';'); out.push({ k: 'type', n, arr: { a, b }, elem: el, l: t.l }); }
            return true;
        }
        if (isK('subtype')) { nx(); const n = id(); exK('is'); const ty = type(); exO(';'); out.push({ k: 'type', n, sub: ty, l: t.l }); return true; }
        if (isK('component')) { nx(); id(); eatK('is'); const M = { params: [], ports: [] }; if (eatK('generic')) genericList(M); if (eatK('port')) portList(M); exK('end'); exK('component'); if (pk().t === 'i') nx(); exO(';'); return true; }
        if (isK('function') || isK('procedure')) E_('functions/procedures are not supported', t.l);
        return false;
    }
    /* ---------- sequential statements */
    function stmts() { const s = []; while (!(pk().t === 'i' && H_END.has(pk().v)) && pk().t !== 'e') s.push(stmt()); return { k: 'blk', s }; }
    function endOf(w) { exK('end'); exK(w); if (pk().t === 'i') nx(); exO(';'); }
    function stmt() {
        const t = pk();
        if (t.t === 'i') {
            if (t.v === 'if') { nx(); return ifRest(t); }
            if (t.v === 'case') {
                nx(); const e = exU(); exK('is'); const items = [];
                while (isK('when')) { nx(); let m = null; if (isK('others')) nx(); else { m = []; do m.push(ex()); while (eatO('|')); } exO('=>'); items.push({ m, s: stmts() }); }
                endOf('case'); return { k: 'case', e, items, l: t.l };
            }
            if (t.v === 'for') { nx(); const v = id(); exK('in'); const a = ex(); const down = nx().v === 'downto'; const b = ex(); exK('loop'); const body = stmts(); endOf('loop'); return { k: 'vfor', v, a, b, down, b2: body, l: t.l }; }
            if (t.v === 'while') { nx(); const c = exU(); exK('loop'); const b = stmts(); endOf('loop'); return { k: 'while', c, b, l: t.l }; }
            if (t.v === 'loop') { nx(); const b = stmts(); endOf('loop'); return { k: 'fv', b, l: t.l }; }
            if (t.v === 'wait') {
                nx();
                if (eatK('for')) { const d = timeExpr(); exO(';'); return { k: 'wf', d, l: t.l }; }
                if (eatK('until')) { const c = exU(); if (eatK('for')) timeExpr(); exO(';'); return { k: 'wu', c, l: t.l }; }
                if (eatK('on')) { const L = [ex()]; while (eatO(',')) L.push(ex()); exO(';'); return { k: 'wo', x: L, l: t.l }; }
                exO(';'); return { k: 'wt', l: t.l };
            }
            if (t.v === 'null') { nx(); exO(';'); return { k: 'blk', s: [] }; }
            if (t.v === 'report') { nx(); const m = exU(); let sev = 'note'; if (eatK('severity')) sev = id(); exO(';'); return { k: 'sys', n: '$report', a: [m], sev, l: t.l }; }
            if (t.v === 'assert') { nx(); const c = exU(); let m = { k: 'str', v: 'Assertion violation' }, sev = 'error'; if (eatK('report')) m = exU(); if (eatK('severity')) sev = id(); exO(';'); return { k: 'if', c: { k: 'u', op: '!', a: c }, t: { k: 'sys', n: '$report', a: [m], sev, l: t.l }, e: null, l: t.l }; }
            if (t.v === 'exit' || t.v === 'next') E_(`'${t.v}' is not supported`, t.l);
        }
        const l = lvH(); const op = nx();
        if (!(op.t === 'o' && (op.v === '<=' || op.v === ':='))) E_(`expected '<=' or ':=' but found '${op.v}'`, op.l);
        const r = condExpr(); exO(';');
        return { k: 'as', l, r, nb: op.v === '<=', ln: op.l };
    }
    function ifRest(t) {
        const c = exU(); exK('then'); const a = stmts(); let e = null;
        if (isK('elsif')) { const t2 = nx(); e = ifRest(t2); return { k: 'if', c, t: a, e, l: t.l }; }
        if (eatK('else')) e = stmts();
        endOf('if'); return { k: 'if', c, t: a, e, l: t.l };
    }
    function lvH() {
        const t = pk();
        if (isO('(')) { nx(); const p = [lvH()]; while (eatO(',')) p.push(lvH()); exO(')'); return { k: 'c', p, l: t.l }; }
        const n = id(); let e = { k: 'i', n, l: t.l };
        while (isO('(')) { const l = nx().l; const a = ex(); if (isK('downto') || isK('to')) { const rev = nx().v === 'to'; const b = ex(); exO(')'); e = { k: 's', b: e, hi: rev ? b : a, lo: rev ? a : b, rev, l }; } else { exO(')'); e = { k: 'x', b: e, i: a, l }; } }
        return e;
    }
    function condExpr() { // e1 [after T] [when c1 else e2 ...]
        const a = exU(); let d = null;
        if (isK('after')) { nx(); d = timeExpr(); }
        if (eatK('when')) { const c = exU(); exK('else'); const b = condExpr(); return { k: 't', c, a, b, after: d || b.after }; }
        if (d) a.after = d;
        return a;
    }
    /* ---------- concurrent statements */
    function conc(items, M) {
        const t = pk(); let label = null;
        if (t.t === 'i' && pk(1).t === 'o' && pk(1).v === ':' ) { label = nx().v; nx(); }
        const w = pk();
        if (isK('process') || (isK('postponed') && isK('process', 1))) {
            eatK('postponed'); nx(); let sens = null;
            if (eatO('(')) { sens = []; if (isK('all')) nx(); else do sens.push(ex()); while (eatO(',')); exO(')'); }
            eatK('is'); const dd = []; while (decl(dd)) { }
            exK('begin'); const body = stmts(); exK('end'); exK('process'); if (pk().t === 'i') nx(); exO(';');
            items.push({ k: 'always', vh: true, sens, decls: dd, body, l: w.l }); return;
        }
        if (isK('with')) {
            nx(); const e = exU(); exK('select'); const l = lvH(); exO('<='); const ch = [];
            do { const v = exU(); exK('when'); let m = null; if (isK('others')) nx(); else { m = []; do m.push(ex()); while (eatO('|')); } ch.push({ v, m }); } while (eatO(','));
            exO(';');
            items.push({ k: 'always', vh: true, sens: null, comb: true, decls: [], l: w.l, body: { k: 'case', e, items: ch.map(c => ({ m: c.m, s: { k: 'as', l, r: c.v, nb: false, ln: w.l } })), l: w.l } }); return;
        }
        if (isK('for') && label) {
            nx(); const v = id(); exK('in'); const a = ex(); const down = nx().v === 'downto'; const b = ex(); exK('generate');
            const sub = []; while (!isK('end')) { while (decl(sub)) { } if (isK('begin')) nx(); if (isK('end')) break; conc(sub, M); }
            exK('end'); exK('generate'); if (pk().t === 'i') nx(); exO(';');
            items.push({ k: 'gfor', v, a, b, down, items: sub, l: w.l }); return;
        }
        if (isK('if') && label) {
            nx(); const c = exU(); exK('generate'); const sub = [];
            while (!isK('end')) { if (isK('begin')) nx(); conc(sub, M); }
            exK('end'); exK('generate'); if (pk().t === 'i') nx(); exO(';');
            items.push({ k: 'gif', c, t: sub, e: [], l: w.l }); return;
        }
        if (isK('assert')) { stmt(); return; }
        // instance?
        if (label && (isK('entity') || isK('component') || (pk().t === 'i' && (isK('port', 1) || isK('generic', 1))))) {
            eatK('component'); let m; if (eatK('entity')) { m = id(); if (eatO('.')) m = id(); if (eatO('(')) { id(); exO(')'); } } else m = id();
            const prm = [], con = [];
            if (eatK('generic')) { exK('map'); exO('('); do { if (pk().t === 'i' && isO('=>', 1)) { const n = nx().v; nx(); prm.push({ n, e: exU() }); } else prm.push({ e: exU() }); } while (eatO(',')); exO(')'); }
            if (eatK('port')) { exK('map'); exO('('); do { if (pk().t === 'i' && isO('=>', 1)) { const n = nx().v; nx(); const e = isK('open') ? (nx(), null) : exU(); con.push({ n, e }); } else con.push({ e: exU() }); } while (eatO(',')); exO(')'); }
            exO(';'); items.push({ k: 'inst', m, params: prm, name: label, conns: con, l: w.l }); return;
        }
        const l = lvH(); exO('<='); const r = condExpr(); exO(';');
        items.push({ k: 'assign', l, r, ln: w.l, after: r.after });
    }
    /* ---------- design units */
    while (pk().t !== 'e') {
        const t = pk();
        if (isK('library') || isK('use')) { while (!isO(';') && pk().t !== 'e') nx(); nx(); continue; }
        if (isK('entity')) {
            nx(); const M = { name: id(), params: [], ports: [], items: [], lang: 'h', l: t.l }; exK('is');
            if (eatK('generic')) genericList(M); if (eatK('port')) portList(M);
            exK('end'); eatK('entity'); if (pk().t === 'i') nx(); exO(';'); ents.set(M.name, M); continue;
        }
        if (isK('architecture')) {
            nx(); const an = id(); exK('of'); const en = id(); exK('is'); const items = [];
            while (decl(items)) { }
            exK('begin'); while (!isK('end')) { if (pk().t === 'e') E_("missing 'end' of architecture", t.l); conc(items, null); }
            nx(); eatK('architecture'); if (pk().t === 'i') nx(); exO(';'); archs.set(en, { an, items, l: t.l }); continue;
        }
        E_(`unexpected '${t.v}' at top level (expected entity or architecture)`, t.l);
    }
    const mods = [];
    for (const [n, M] of ents) { const a = archs.get(n); if (!a) E_(`entity '${n}' has no architecture`, M.l); M.items = a.items; mods.push(M); }
    if (!mods.length) E_('no entity found', 1);
    return mods;
}
G.__hdl.parseH = parseH;
})(typeof window !== 'undefined' ? window : globalThis);
(function (G) {
'use strict';
const { E_, P2, MASK, sgn, clog2, parseV, parseH } = G.__hdl;

/* ------------------------------------------------------------ scopes */
const newScope = (ctx, par, pfx) => ({ ctx, par, pfx, vars: new Map(), types: par ? par.types : new Map(), look(n) { for (let s = this; s; s = s.par) { const v = s.vars.get(n); if (v) return v; } return null; } });
const child = sc => newScope(sc.ctx, sc, sc.pfx);
const fitF = (x, w) => {
    if (!x.w || x.w >= w) return x.f;
    const f = x.f;
    if (x.s) { const t = P2(2, x.w - 1), add = P2(2, w) - P2(2, x.w); return () => { const v = f(); return v >= t ? v + add : v; }; }
    return f;
};
const msk = w => { if (w >= 32 || w <= 0) return x => x >>> 0; const M = MASK(w); return x => (x & M) >>> 0; };
const posOf = r => r.rev ? (i => r.hi + r.lo - i) : (i => i - r.lo);
const lookSig = (n, sc) => { const r = sc.look(n); if (!r) E_(`undefined name '${n}'`, 0); return r; };

/* ------------------------------------------------------------ expressions */
function E(n, W, sc) {
    const { K, vh } = sc.ctx, V = K.V;
    const rdAdd = i => { if (sc.ctx.rd) sc.ctx.rd.add(i); };
    switch (n.k) {
        case 'n': { const v = n.v; return { f: () => v, w: n.w || (vh ? 0 : 32), s: !!n.s && !n.w, lit: true }; }
        case 'str': { const v = 0; return { f: () => v, w: 0, s: false, str: n.v }; }
        case 'i': {
            const r = sc.look(n.n); if (!r) E_(`undefined name '${n.n}'`, n.l);
            if (r.c !== undefined) { const c = r.c; return { f: () => c, w: r.w || (vh ? 0 : 32), s: true, lit: true }; }
            if (r.mem) E_(`memory '${n.n}' needs an index`, n.l);
            const i = r.sig; rdAdd(i); return { f: () => V[i], w: r.w, s: r.s, id: i, ent: r };
        }
        case 'x': {
            const ix = E(n.i, 0, sc).f;
            if (n.b.k === 'i') {
                const r = sc.look(n.b.n); if (!r) E_(`undefined name '${n.b.n}'`, n.l);
                if (r.mem) { const M = K.mem, id = r.sig, sz = r.mem; rdAdd(id); return { f: () => { const a = ix(); return a < sz ? M[id][a] : 0; }, w: r.w, s: r.s }; }
                if (r.sig !== undefined) { const id = r.sig, p = posOf(r), w = r.w; rdAdd(id); return { f: () => { const q = p(sgn(ix())); return q < 0 || q >= w ? 0 : Math.floor(V[id] / P2(2, q)) % 2; }, w: 1, s: false }; }
            }
            const B = E(n.b, 0, sc); return { f: () => { const q = ix(); return q < 0 || q >= 32 ? 0 : Math.floor(B.f() / P2(2, q)) % 2; }, w: 1, s: false };
        }
        case 'f': {
            const r = sc.look(n.n);
            if (r && (r.sig !== undefined)) return E({ k: 'x', b: { k: 'i', n: n.n, l: n.l }, i: n.a[0], l: n.l }, W, sc);
            return call(n, W, sc);
        }
        case 's': case 'ps': {
            let hi, lo, dyn = null;
            if (n.k === 's') { hi = cv(n.hi, sc); lo = cv(n.lo, sc); } else { const w = cv(n.w, sc); dyn = E(n.i, 0, sc).f; hi = w - 1; lo = 0; var dm = n.d; }
            let r = null; if (n.b.k === 'i') { r = sc.look(n.b.n); if (!r || r.sig === undefined) E_(`bad part-select on '${n.b.n}'`, n.l); }
            const B = r ? (rdAdd(r.sig), { f: () => V[r.sig] }) : E(n.b, 0, sc);
            let w, ph, pl;
            if (r && n.k === 's') { const p = posOf(r); ph = p(hi); pl = p(lo); if (ph < pl) [ph, pl] = [pl, ph]; w = ph - pl + 1; }
            else { w = Math.abs(hi - lo) + 1; pl = Math.min(hi, lo); }
            if (w > 32 || w < 1) E_('invalid slice width', n.l);
            if (n.k === 'ps') { const p0 = r ? posOf(r) : (x => x); return { f: () => { let s = p0(sgn(dyn())); if (dm === '-:') s = s - w + 1; return s < 0 || s >= 32 ? 0 : Math.floor(B.f() / P2(2, s)) % P2(2, w); }, w, s: false }; }
            if (pl < 0) E_('slice out of range', n.l);
            return { f: () => Math.floor(B.f() / P2(2, pl)) % P2(2, w), w, s: false };
        }
        case 'c': {
            if (n.single) return E(n.p[0], W, sc);
            const ps = n.p.map(p => { const x = E(p, 0, sc); if (!x.w) x.w = 1; return x; }), tot = ps.reduce((a, b) => a + b.w, 0);
            if (tot > 32) E_('concatenation wider than 32 bits is not supported', n.l);
            const fs = ps.map(p => p.f), ws = ps.map(p => P2(2, p.w));
            return { f: () => { let a = 0; for (let k = 0; k < fs.length; k++) a = a * ws[k] + fs[k](); return a; }, w: tot, s: false };
        }
        case 'r': {
            const c = cv(n.n, sc), ps = n.p.map(p => E(p, 0, sc)), pw = ps.reduce((a, b) => a + b.w, 0), tot = c * pw;
            if (tot > 32 || tot < 1) E_('replication wider than 32 bits is not supported', n.l);
            const fs = ps.map(p => p.f), ws = ps.map(p => P2(2, p.w));
            return { f: () => { let one = 0; for (let k = 0; k < fs.length; k++) one = one * ws[k] + fs[k](); let a = 0; const m = P2(2, pw); for (let q = 0; q < c; q++) a = a * m + one; return a; }, w: tot, s: false };
        }
        case 'o': { const v = E(n.v, 0, sc).f, w = W || 32, M = MASK(w); return { f: () => (v() & 1) ? M : 0, w, s: false }; }
        case 't': {
            const c = E(n.c, 0, sc).f, ctx = vh ? 0 : W, A = E(n.a, ctx, sc), B = E(n.b, ctx, sc), w = Math.max(A.w, B.w, ctx), fa = fitF(A, w), fb = fitF(B, w);
            return { f: () => c() !== 0 ? fa() : fb(), w, s: A.s && B.s };
        }
        case 'u': {
            const op = n.op;
            if (['!', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(op)) {
                const A = E(n.a, 0, sc), a = A.f, w = A.w || 32, M = MASK(w);
                switch (op) {
                    case '!': return { f: () => a() === 0 ? 1 : 0, w: 1, s: false };
                    case '&': return { f: () => a() === M ? 1 : 0, w: 1, s: false };
                    case '~&': return { f: () => a() === M ? 0 : 1, w: 1, s: false };
                    case '|': return { f: () => a() !== 0 ? 1 : 0, w: 1, s: false };
                    case '~|': return { f: () => a() !== 0 ? 0 : 1, w: 1, s: false };
                    default: { const par = () => { let v = a(), x = 0; while (v > 0) { x ^= v % 2; v = Math.floor(v / 2); } return x; }; return op === '^' ? { f: par, w: 1, s: false } : { f: () => par() ^ 1, w: 1, s: false }; }
                }
            }
            const A = E(n.a, vh ? 0 : W, sc), w = Math.max(A.w, vh ? 0 : W), a = fitF(A, w), m = msk(w);
            if (op === '~') return { f: () => m(~a()), w, s: A.s };
            if (op === '-') return { f: () => m(-a()), w, s: A.s };
            if (op === 'abs') return { f: () => m(Math.abs(sgn(a(), w))), w, s: A.s };
            return A;
        }
        case 'b': return binary(n, W, sc);
    }
    E_(`unsupported expression (${n.k})`, n.l);
}
function binary(n, W, sc) {
    const vh = sc.ctx.vh, op = n.op;
    if (['==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(op)) {
        let A = E(n.a, 0, sc), B = E(n.b, 0, sc); const w = Math.max(A.w, B.w);
        if (!vh && w) { if (A.w < w) A = E(n.a, w, sc); if (B.w < w) B = E(n.b, w, sc); }
        const fa = fitF(A, w), fb = fitF(B, w), sg = A.s && B.s, ww = w || 32;
        const g = (x, y) => sg ? [sgn(x, ww), sgn(y, ww)] : [x, y];
        switch (op) {
            case '==': case '===': return { f: () => fa() === fb() ? 1 : 0, w: 1, s: false };
            case '!=': case '!==': return { f: () => fa() !== fb() ? 1 : 0, w: 1, s: false };
            case '<': return { f: () => { const [x, y] = g(fa(), fb()); return x < y ? 1 : 0; }, w: 1, s: false };
            case '<=': return { f: () => { const [x, y] = g(fa(), fb()); return x <= y ? 1 : 0; }, w: 1, s: false };
            case '>': return { f: () => { const [x, y] = g(fa(), fb()); return x > y ? 1 : 0; }, w: 1, s: false };
            default: return { f: () => { const [x, y] = g(fa(), fb()); return x >= y ? 1 : 0; }, w: 1, s: false };
        }
    }
    if (op === '&&' || op === '||') { const a = E(n.a, 0, sc).f, b = E(n.b, 0, sc).f; return op === '&&' ? { f: () => (a() !== 0 && b() !== 0) ? 1 : 0, w: 1, s: false } : { f: () => (a() !== 0 || b() !== 0) ? 1 : 0, w: 1, s: false }; }
    if (['<<', '>>', '<<<', '>>>'].includes(op)) {
        const A = E(n.a, vh ? 0 : W, sc), B = E(n.b, 0, sc), w = Math.max(A.w, vh ? 0 : W), a = fitF(A, w), b = B.f, m = msk(w), ww = w || 32;
        if (op === '<<' || op === '<<<') return { f: () => { const c = b(); return c >= 32 ? 0 : m(a() * P2(2, c)); }, w, s: A.s };
        if (op === '>>>' && A.s) return { f: () => { const c = Math.min(b(), 31); return m(Math.floor(sgn(a(), ww) / P2(2, c))); }, w, s: true };
        return { f: () => { const c = b(); return c >= 32 ? 0 : Math.floor(a() / P2(2, c)); }, w, s: A.s };
    }
    const ctx = vh ? 0 : W, A = E(n.a, ctx, sc), B = E(n.b, ctx, sc), w = Math.max(A.w, B.w, ctx), fa = fitF(A, w), fb = fitF(B, w), m = msk(w), ww = w || 32, sg = A.s && B.s;
    const mk = f => ({ f, w, s: sg });
    switch (op) {
        case '+': return mk(() => m(fa() + fb()));
        case '-': return mk(() => m(fa() - fb()));
        case '*': return mk(() => m(Math.imul(fa(), fb())));
        case '/': return mk(() => { const y = fb(); if (!y) return 0; return sg ? m(Math.trunc(sgn(fa(), ww) / sgn(y, ww))) : Math.floor(fa() / y); });
        case '%': case 'rem': return mk(() => { const y = fb(); if (!y) return 0; return sg ? m(sgn(fa(), ww) % sgn(y, ww)) : fa() % y; });
        case 'mod': return mk(() => { const y = fb(); if (!y) return 0; if (!sg) return fa() % y; const a = sgn(fa(), ww), b = sgn(y, ww); return m(((a % b) + b) % b); });
        case '**': return mk(() => m(Math.pow(fa(), fb())));
        case '&': return mk(() => m(fa() & fb()));
        case '|': return mk(() => m(fa() | fb()));
        case '^': return mk(() => m(fa() ^ fb()));
        case '~^': case '^~': return mk(() => m(~(fa() ^ fb())));
        case 'nand': return mk(() => m(~(fa() & fb())));
        case 'nor': return mk(() => m(~(fa() | fb())));
    }
    E_(`unsupported operator '${op}'`, n.l);
}
function call(n, W, sc) {
    const { K, vh } = sc.ctx, V = K.V, nm = n.n, a = n.a;
    const arg = i => { if (!a[i]) E_(`'${nm}' needs more arguments`, n.l); return E(a[i], 0, sc); };
    const sigIdx = () => { let b = a[0]; if (b.k === 'x' || b.k === 's') b = b.b; if (b.k !== 'i') E_(`'${nm}' needs a signal`, n.l); const r = sc.look(b.n); if (!r || r.sig === undefined) E_(`undefined signal '${b.n}'`, n.l); return r.sig; };
    switch (nm) {
        case 'rising_edge': case 'falling_edge': case "'event": {
            const i = sigIdx(); sc.ctx.rd && sc.ctx.rd.add(i); sc.ctx.watch && sc.ctx.watch.add(i); sc.ctx.edge = true;
            const rise = nm === 'rising_edge';
            return { f: () => { const c = K.cur; const k = c && c.pos ? c.pos.get(i) : undefined; if (k === undefined || !c.pv) return 0; const o = c.pv[k] & 1, v = V[i] & 1; return nm === "'event" ? (c.pv[k] !== V[i] ? 1 : 0) : (rise ? (o === 0 && v === 1) : (o === 1 && v === 0)) ? 1 : 0; }, w: 1, s: false };
        }
        case 'to_unsigned': case 'to_signed': case 'conv_std_logic_vector': case 'conv_unsigned': case 'conv_signed': { const A = arg(0), w = cv(a[1], sc), m = msk(w); return { f: () => m(A.f()), w, s: nm.includes('signed') && !nm.includes('unsigned') }; }
        case 'resize': { const A = arg(0), w = cv(a[1], sc), m = msk(w); if (w > A.w && A.w) { const f = fitF(A, w); return { f: () => m(f()), w, s: A.s }; } return { f: () => m(A.f()), w, s: A.s }; }
        case 'to_integer': case 'conv_integer': { const A = arg(0); const f = A.s && A.w ? fitF(A, 32) : A.f; return { f: () => f() >>> 0, w: 32, s: true }; }
        case 'unsigned': case 'std_logic_vector': case 'std_ulogic_vector': case 'bit_vector': case 'integer': case 'natural': case 'std_logic': case 'bit': case 'boolean': case '$unsigned': { const A = arg(0); return { f: A.f, w: A.w, s: false }; }
        case 'signed': case '$signed': { const A = arg(0); return { f: A.f, w: A.w, s: true }; }
        case 'shift_left': case 'shift_right': {
            const A = arg(0), B = arg(1), w = A.w || 32, m = msk(w);
            if (nm === 'shift_left') return { f: () => { const c = B.f(); return c >= 32 ? 0 : m(A.f() * P2(2, c)); }, w, s: A.s };
            return { f: () => { const c = Math.min(B.f(), 31); return A.s ? m(Math.floor(sgn(A.f(), w) / P2(2, c))) : Math.floor(A.f() / P2(2, c)); }, w, s: A.s };
        }
        case 'rotate_left': case 'rotate_right': { const A = arg(0), B = arg(1), w = A.w || 32; return { f: () => { let c = B.f() % w; if (nm === 'rotate_right') c = (w - c) % w; const v = A.f(); return (Math.floor(v * P2(2, c)) % P2(2, w)) + Math.floor(v / P2(2, w - c)); }, w, s: A.s }; }
        case '$clog2': { const A = arg(0); return { f: () => clog2(A.f()), w: 32, s: true }; }
        case '$time': case '$stime': case 'now': return { f: () => Math.floor(K.time), w: 32, s: false };
        case '$random': case '$urandom': return { f: () => Math.floor(Math.random() * 4294967296), w: 32, s: nm === '$random' };
        case "'image": { const A = arg(0); return { f: A.f, w: 32, s: A.s, image: true }; }
        case "'length": { const A = arg(0); const w = A.w; return { f: () => w, w: 32, s: true }; }
    }
    E_(`unknown function '${nm}'`, n.l);
}
function cv(n, sc) { const sv = sc.ctx.rd; sc.ctx.rd = null; try { return E(n, 0, sc).f(); } finally { sc.ctx.rd = sv; } }

/* ------------------------------------------------------------ lvalues */
function LV(n, sc) {
    const { K } = sc.ctx, V = K.V;
    if (n.k === 'i') {
        const r = sc.look(n.n); if (!r) E_(`undefined name '${n.n}'`, n.l);
        if (r.sig === undefined || r.mem) E_(`cannot assign to '${n.n}'`, n.l);
        const id = r.sig, m = msk(r.w); return { w: r.w, set: v => { V[id] = m(v); }, id };
    }
    if (n.k === 'x') {
        const bn = n.b.k === 'i' ? n.b : null; if (!bn) E_('unsupported assignment target', n.l);
        const r = sc.look(bn.n); if (!r || r.sig === undefined) E_(`undefined name '${bn.n}'`, n.l);
        const ix = E(n.i, 0, sc).f, id = r.sig;
        if (r.mem) { const M = K.mem, sz = r.mem, m = msk(r.w); return { w: r.w, id, set: v => { const a = ix(); if (a < sz) { M[id][a] = m(v); V[id] = (V[id] + 1) >>> 0; } } }; }
        const p = posOf(r), w = r.w;
        return { w: 1, id, set: v => { const q = p(sgn(ix())); if (q < 0 || q >= w) return; const cur = Math.floor(V[id] / P2(2, q)) % 2, nv = v & 1; if (cur !== nv) V[id] += (nv - cur) * P2(2, q); } };
    }
    if (n.k === 's' || n.k === 'ps') {
        const r = n.b.k === 'i' ? sc.look(n.b.n) : null; if (!r || r.sig === undefined || r.mem) E_('unsupported assignment target', n.l);
        const id = r.sig; let w, pl, dyn = null, dm;
        if (n.k === 's') { const hi = cv(n.hi, sc), lo = cv(n.lo, sc), p = posOf(r); let ph = p(hi); pl = p(lo); if (ph < pl) [ph, pl] = [pl, ph]; w = ph - pl + 1; }
        else { w = cv(n.w, sc); dyn = E(n.i, 0, sc).f; dm = n.d; }
        if (w < 1 || w > 32 || (pl !== undefined && pl < 0)) E_('slice out of range', n.l);
        const P = P2(2, w);
        return { w, id, set: v => { let s = pl; if (dyn) { s = posOf(r)(sgn(dyn())); if (dm === '-:') s = s - w + 1; } if (s < 0 || s >= 32) return; const sh = P2(2, s), cur = Math.floor(V[id] / sh) % P, nv = v % P; V[id] += (nv - cur) * sh; } };
    }
    if (n.k === 'c') {
        const ps = n.p.map(p => LV(p, sc)), tot = ps.reduce((a, b) => a + b.w, 0);
        return { w: tot, set: v => { let off = 0; for (let k = ps.length - 1; k >= 0; k--) { ps[k].set(Math.floor(v / P2(2, off)) % P2(2, ps[k].w)); off += ps[k].w; } } };
    }
    E_('unsupported assignment target', n.l);
}

/* ------------------------------------------------------------ statements */
const TIMED = new Set(['dly', 'ev', 'wait', 'wf', 'wu', 'wo', 'wt']);
function timed(n) {
    if (!n) return false;
    if (TIMED.has(n.k)) return true;
    switch (n.k) {
        case 'blk': return n.s.some(timed);
        case 'if': return timed(n.t) || timed(n.e);
        case 'case': return n.items.some(i => timed(i.s));
        case 'for': case 'while': case 'rep': case 'fv': return timed(n.b);
        case 'vfor': return timed(n.b2);
    }
    return false;
}
function fmtStr(K, fs, vals) {
    let s = fs.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"'), k = 0;
    return s.replace(/%(-?\d*)([dDbBhHxXoOcCsStTmM%])/g, (m, wd, c) => {
        if (c === '%') return '%'; if (c === 'm' || c === 'M') return 'tb';
        const a = vals[k++]; if (!a) return '';
        const v = a.v, w = a.w || 32; let t;
        switch (c.toLowerCase()) {
            case 'd': t = String(a.s ? sgn(v, w) : v); break;
            case 'b': t = v.toString(2).padStart(w, '0'); break;
            case 'h': case 'x': t = v.toString(16).padStart(Math.ceil(w / 4), '0'); break;
            case 'o': t = v.toString(8); break;
            case 'c': t = String.fromCharCode(v); break;
            case 't': t = String(Math.floor(K.time)); break;
            default: t = a.str !== undefined ? a.str : String(v);
        }
        if (wd && wd[0] !== '0' && wd[0] !== '-') t = t.padStart(+wd, ' ');
        return t;
    });
}
function S(n, sc) {
    const { K, vh } = sc.ctx;
    const ln = n.ln || n.l;
    switch (n.k) {
        case 'blk': { const fs = n.s.map(x => S(x, sc)); return () => { for (let i = 0; i < fs.length; i++) fs[i](); }; }
        case 'as': {
            const L = LV(n.l, sc), R = E(n.r, L.w, sc), f = fitF(R, L.w);
            if (n.nb) return () => { const v = f(); K.nba.push(() => L.set(v)); };
            return () => L.set(f());
        }
        case 'if': { const c = E(n.c, 0, sc).f, t = S(n.t, sc), e = n.e ? S(n.e, sc) : null; return () => { if (c() !== 0) t(); else if (e) e(); }; }
        case 'case': {
            const sel = E(n.e, 0, sc); let w = sel.w;
            const items = n.items.map(it => ({ ms: it.m ? it.m.map(m => { const x = E(m, 0, sc); w = Math.max(w, x.w); return { x, wm: n.z && m.wm ? m.wm : 0 }; }) : null, s: S(it.s, sc) }));
            const fsel = fitF(sel, w);
            return () => {
                const v = fsel(); let dflt = null;
                for (const it of items) {
                    if (!it.ms) { dflt = it; continue; }
                    for (const m of it.ms) { const mv = fitF(m.x, w)(); if (m.wm ? ((v & ~m.wm) >>> 0) === ((mv & ~m.wm) >>> 0) : v === mv) { it.s(); return; } }
                }
                if (dflt) dflt.s();
            };
        }
        case 'for': { const i = S(n.init, sc), c = E(n.c, 0, sc).f, st = S(n.step, sc), b = S(n.b, sc); return () => { let g = 0; for (i(); c() !== 0; st()) { b(); if (++g > 100000) { K.warn('loop limit reached'); break; } } }; }
        case 'vfor': {
            const cs = child(sc), id = K.sig(sc.pfx + n.v, 32, true); cs.vars.set(n.v, { sig: id, w: 32, s: true });
            const a = E(n.a, 0, sc).f, b = E(n.b, 0, sc).f, body = S(n.b2, cs), down = n.down;
            return () => { let i = sgn(a()); const e = sgn(b()); for (let g = 0; down ? i >= e : i <= e; i += down ? -1 : 1) { K.V[id] = i >>> 0; body(); if (++g > 100000) break; } };
        }
        case 'while': { const c = E(n.c, 0, sc).f, b = S(n.b, sc); return () => { let g = 0; while (c() !== 0) { b(); if (++g > 100000) { K.warn('loop limit reached'); break; } } }; }
        case 'rep': { const c = E(n.n, 0, sc).f, b = S(n.b, sc); return () => { const k = c(); for (let i = 0; i < k && i < 100000; i++) b(); }; }
        case 'sys': return sysCall(n, sc);
        case 'fv': E_("infinite loop needs a delay or wait inside it", ln);
    }
    if (TIMED.has(n.k)) E_('timing control (#, @, wait) is only allowed in testbench code (initial / always without sensitivity)', ln);
    E_(`unsupported statement (${n.k})`, ln);
}
function textOf(n, sc) { // string-ish expression -> closure
    if (n.k === 'str') { const s = n.v; return () => s; }
    if (n.k === 'n' && n.str !== undefined) { const s = n.str; return () => s; }
    if (n.k === 'c' && !n.single) { const ps = n.p.map(p => textOf(p, sc)); return () => ps.map(p => p()).join(''); }
    if (n.k === 'c' && n.single) return textOf(n.p[0], sc);
    const x = E(n, 0, sc); return () => String(x.s ? sgn(x.f(), x.w || 32) : x.f());
}
function sysCall(n, sc) {
    const { K } = sc.ctx, nm = n.n;
    if (nm === '$finish' || nm === '$stop') return () => { K.fin = true; };
    if (nm === '$report') { const t = textOf(n.a[0], sc), sev = n.sev || 'note'; return () => { K.print(`${sev.charAt(0).toUpperCase() + sev.slice(1)}: ${t()}`); if (sev === 'failure') K.fin = true; }; }
    if (['$display', '$write', '$strobe', '$monitor', '$fdisplay'].includes(nm)) {
        const a = n.a; let fs = '', rest = a;
        if (a.length && a[0].k === 'str') { fs = a[0].v; rest = a.slice(1); } else fs = a.map(() => '%d').join(' ');
        const xs = rest.map(x => x.k === 'str' ? { str: x.v, w: 0, f: () => 0 } : E(x, 0, sc));
        const run = () => fmtStr(K, fs, xs.map(x => ({ v: x.f(), w: x.w, s: x.s, str: x.str })));
        if (nm === '$monitor') return () => { K.mons.push({ run, last: null }); };
        return () => K.print(run());
    }
    return () => { };
}
/* generator versions (testbench processes) */
function G_(n, sc) {
    if (!timed(n)) { const f = S(n, sc); return function* () { f(); }; }
    const { K } = sc.ctx;
    const evItems = (ev, sc2) => ev.map(x => { let b = x.x; while (b.k === 'x' || b.k === 's') b = b.b; const r = sc2.look(b.n); if (!r || r.sig === undefined) E_(`bad event signal '${b.n}'`, n.l); return { i: r.sig, e: x.e }; });
    switch (n.k) {
        case 'blk': { const gs = n.s.map(x => G_(x, sc)); return function* () { for (const g of gs) yield* g(); }; }
        case 'if': { const c = E(n.c, 0, sc).f, t = G_(n.t, sc), e = n.e ? G_(n.e, sc) : null; return function* () { if (c() !== 0) yield* t(); else if (e) yield* e(); }; }
        case 'case': {
            const sel = E(n.e, 0, sc); let w = sel.w;
            const items = n.items.map(it => ({ ms: it.m ? it.m.map(m => { const x = E(m, 0, sc); w = Math.max(w, x.w); return { f: fitF(x, w), wm: n.z && m.wm ? m.wm : 0 }; }) : null, s: G_(it.s, sc) })), fs = fitF(sel, w);
            return function* () { const v = fs(); let d = null; for (const it of items) { if (!it.ms) { d = it; continue; } for (const m of it.ms) { const mv = m.f(); if (m.wm ? ((v & ~m.wm) >>> 0) === ((mv & ~m.wm) >>> 0) : v === mv) { yield* it.s(); return; } } } if (d) yield* d.s(); };
        }
        case 'dly': { const d = E(n.d, 0, sc).f, s = G_(n.s, sc); return function* () { yield { t: d() }; yield* s(); }; }
        case 'wf': { const d = E(n.d, 0, sc).f; return function* () { yield { t: d() }; }; }
        case 'wt': return function* () { yield { t: Infinity }; };
        case 'ev': {
            if (n.ev === 'star') E_('@* inside testbench code is not supported', n.l);
            const it = evItems(n.ev, sc), s = G_(n.s, sc); return function* () { yield { ev: it }; yield* s(); };
        }
        case 'wait': { const rd = new Set(), sv = sc.ctx.rd; sc.ctx.rd = rd; const c = E(n.c, 0, sc).f; sc.ctx.rd = sv; const s = G_(n.s, sc); return function* () { if (c() === 0) yield { c, ev: [...rd].map(i => ({ i, e: 'a' })) }; yield* s(); }; }
        case 'wu': { const rd = new Set(), sv = sc.ctx.rd, sw = sc.ctx.watch; sc.ctx.rd = rd; sc.ctx.watch = new Set(); const c = E(n.c, 0, sc).f; sc.ctx.rd = sv; sc.ctx.watch = sw; const it = [...rd].map(i => ({ i, e: 'a' })); return function* () { yield { ev: it, cond: c }; }; }
        case 'wo': { const it = evItems(n.x.map(x => ({ x, e: 'a' })), sc); return function* () { yield { ev: it }; }; }
        case 'fv': { const b = G_(n.b, sc); return function* () { let g = 0; for (;;) { const t0 = K.time; yield* b(); if (K.time === t0 && ++g > 10000) { K.warn('zero-delay infinite loop stopped'); return; } } }; }
        case 'while': { const c = E(n.c, 0, sc).f, b = G_(n.b, sc); return function* () { let g = 0; while (c() !== 0) { yield* b(); if (++g > 1e6) return; } }; }
        case 'rep': { const c = E(n.n, 0, sc).f, b = G_(n.b, sc); return function* () { const k = c(); for (let i = 0; i < k; i++) yield* b(); }; }
        case 'for': { const i = S(n.init, sc), c = E(n.c, 0, sc).f, st = S(n.step, sc), b = G_(n.b, sc); return function* () { for (i(); c() !== 0; st()) yield* b(); }; }
        case 'vfor': {
            const cs = child(sc), id = K.sig(sc.pfx + n.v, 32, true); cs.vars.set(n.v, { sig: id, w: 32, s: true });
            const a = E(n.a, 0, sc).f, b = E(n.b, 0, sc).f, body = G_(n.b2, cs), down = n.down;
            return function* () { let i = sgn(a()); const e = sgn(b()); for (; down ? i >= e : i <= e; i += down ? -1 : 1) { K.V[id] = i >>> 0; yield* body(); } };
        }
    }
    E_(`unsupported testbench statement (${n.k})`, n.l);
}

/* ------------------------------------------------------------ kernel */
function Kernel() {
    const K = { V: [], W: [], S: [], N: [], mem: [], procs: [], gens: [], nba: [], out: [], inits: [], mons: [], time: 0, cur: null, fin: false, warns: [], rec: null, wave: null };
    K.sig = (name, w, s, msz) => {
        if (w > 32) E_(`'${name}' is ${w} bits wide; at most 32 bits are supported`, 0);
        const i = K.V.length; K.V.push(0); K.W.push(w); K.S.push(!!s); K.N.push(name); K.mem.push(msz ? new Array(msz).fill(0) : null); return i;
    };
    K.print = t => K.out.push({ t: K.time, text: t });
    K.warn = t => { if (!K.warns.includes(t)) K.warns.push(t); };
    K.addProc = (run, rd, ed, watch, first) => {
        const items = []; (ed || []).forEach(x => items.push(x));
        if (rd) for (const i of rd) if (!items.some(x => x.i === i)) items.push({ i, e: 'a' });
        if (watch) for (const i of watch) if (!items.some(x => x.i === i)) items.push({ i, e: 'w' });
        const p = { run, items, last: items.map(x => K.V[x.i]), pv: null, pos: new Map(items.map((x, k) => [x.i, k])), first: !!first };
        K.procs.push(p); return p;
    };
    const chk = p => {
        let trig = p.first; p.first = false; const V = K.V, it = p.items;
        for (let k = 0; k < it.length; k++) {
            const cur = V[it[k].i], old = p.last[k];
            if (cur !== old) { const e = it[k].e; if (e === 'a' || (e === 'p' && (old & 1) === 0 && (cur & 1) === 1) || (e === 'n' && (old & 1) === 1 && (cur & 1) === 0)) trig = true; }
        }
        if (trig) p.pv = p.last.slice();
        for (let k = 0; k < it.length; k++) p.last[k] = V[it[k].i];
        return trig;
    };
    K.settle = () => {
        let any = false;
        for (let n = 0; ; n++) {
            let ran = false;
            for (const p of K.procs) if (chk(p)) { K.cur = p; p.run(); ran = true; }
            if (K.nba.length) { const q = K.nba; K.nba = []; for (const f of q) f(); ran = true; }
            if (!ran) break; any = true;
            if (n > 400) { K.warn('combinational loop: the design did not settle'); break; }
        }
        return any;
    };
    const ready = g => {
        const d = g.d; if (!d) return false;
        if (d.t !== undefined) return K.time >= g.at;
        let trig = false;
        if (d.ev) {
            const V = K.V;
            for (let k = 0; k < d.ev.length; k++) {
                const cur = V[d.ev[k].i], old = g.last[k];
                if (cur !== old) { const e = d.ev[k].e; if (e === 'a' || (e === 'p' && (old & 1) === 0 && (cur & 1) === 1) || (e === 'n' && (old & 1) === 1 && (cur & 1) === 0)) trig = true; }
            }
            if (trig) g.pv = g.last.slice();
            for (let k = 0; k < d.ev.length; k++) g.last[k] = V[d.ev[k].i];
            if (!trig && !(d.c && !d.ev.length)) return false;
            if (d.cond) { K.cur = g; return d.cond() !== 0; }
            if (d.c) { K.cur = g; return d.c() !== 0; }
            return true;
        }
        K.cur = g; return d.c() !== 0;
    };
    const arm = (g, d) => {
        g.d = d;
        if (d.t !== undefined) g.at = K.time + d.t;
        else if (d.ev) { g.last = d.ev.map(x => K.V[x.i]); g.pv = null; g.pos = new Map(d.ev.map((x, k) => [x.i, k])); }
    };
    const step = g => { K.cur = g; const r = g.it.next(); if (r.done) { g.done = true; g.d = null; } else arm(g, r.value); };
    K.start = () => {
        for (const f of K.inits) f();
        K.settle();
        for (const g of K.gens) { g.it = g.mk(); step(g); }
    };
    K.recordAll = () => {
        if (!K.rec) return;
        for (const [name, i] of K.rec) { let w = K.wave.get(name); if (!w) { w = { w: K.W[i], t: [], v: [] }; K.wave.set(name, w); } const v = K.V[i]; if (!w.t.length || w.v[w.v.length - 1] !== v) { w.t.push(K.time); w.v.push(v); } }
    };
    K.run = maxT => {
        K.start(); K.recordAll();
        for (let it = 0; it < 2e6; it++) {
            for (let guard = 0; guard < 20000; guard++) {
                let prog = false;
                for (const g of K.gens) if (!g.done && ready(g)) { step(g); prog = true; }
                if (K.settle()) prog = true;
                if (!prog) break;
                if (guard === 19999) K.warn('delta-cycle limit reached at ' + K.time + ' ns');
            }
            K.recordAll();
            for (const m of K.mons) { const s = m.run(); if (s !== m.last) { m.last = s; K.print(s); } }
            if (K.fin) break;
            let nt = Infinity; for (const g of K.gens) if (!g.done && g.d && g.d.t !== undefined && g.at < nt) nt = g.at;
            if (nt === Infinity || nt > maxT) break;
            K.time = nt;
        }
        return K.time;
    };
    return K;
}

/* ------------------------------------------------------------ elaboration */
function netType(d, sc) {
    const cvv = n => cv(n, sc);
    if (d.ty) {
        const t = d.ty;
        if (t.t === 'bit') return { w: 1, s: false, hi: 0, lo: 0, rev: false };
        if (t.t === 'vec') { let hi = cvv(t.hi), lo = cvv(t.lo); if (hi < lo) [hi, lo] = [lo, hi]; return { w: hi - lo + 1, s: t.s, hi, lo, rev: !!t.rev }; }
        if (t.t === 'int') { if (t.lo && t.hi) { const lo = cvv(t.lo), hi = cvv(t.hi); return lo >= 0 ? { w: Math.max(1, clog2(hi + 1)), s: false, hi: 0, lo: 0 } : { w: 32, s: true, hi: 0, lo: 0 }; } return { w: 32, s: !t.lo, hi: 0, lo: 0 }; }
        if (t.t === 'named') {
            const def = sc.types.get(t.n); if (!def) E_(`unknown type '${t.n}'`, t.l);
            if (def.enum) return { w: Math.max(1, clog2(def.enum.length)), s: false, hi: 0, lo: 0 };
            if (def.sub) return netType({ ty: def.sub }, sc);
            if (def.arr) { const e = netType({ ty: def.elem }, sc); const a = cvv(def.arr.a), b = def.arr.b ? cvv(def.arr.b) : 0; return Object.assign({}, e, { mem: Math.abs(a - b) + 1 }); }
        }
        E_('unsupported type', 0);
    }
    if (!d.rng) return { w: 1, s: !!d.s, hi: 0, lo: 0, rev: false };
    let hi = cvv(d.rng.hi), lo = cvv(d.rng.lo), rev = false; if (hi < lo) { [hi, lo] = [lo, hi]; rev = true; }
    return { w: hi - lo + 1, s: !!d.s, hi, lo, rev };
}
const allParams = M => M.params.concat(M.items.filter(i => i.k === 'param' && !i.loc));
function elabModule(M, K, pfx, ovr, mods, depth) {
    if (depth > 24) E_('module instantiation is too deep (recursive?)', M.l);
    const ctx = { K, vh: M.lang === 'h', rd: null, watch: null, edge: false };
    const sc = newScope(ctx, null, pfx);
    for (const p of M.params) sc.vars.set(p.n, { c: ovr && ovr.has(p.n) ? ovr.get(p.n) : cv(p.e, sc) });
    declare(M.items, sc, ovr, true);
    const ports = [];
    for (const pt of M.ports) {
        const ty = netType(pt, sc), id = K.sig(pfx + pt.n, ty.w, ty.s);
        sc.vars.set(pt.n, Object.assign({ sig: id }, ty)); ports.push({ n: pt.n, dir: pt.dir, w: ty.w, idx: id, s: ty.s });
    }
    declare(M.items, sc, ovr, false);
    behave(M.items, sc, mods, depth);
    return { sc, ports };
}
function declare(items, sc, ovr, first) {
    const { K } = sc.ctx;
    for (const it of items) {
        if (first) {
            if (it.k === 'param') { if (!sc.vars.has(it.n) || it.loc) sc.vars.set(it.n, { c: (!it.loc && ovr && ovr.has(it.n)) ? ovr.get(it.n) : cv(it.e, sc) }); }
            else if (it.k === 'type') {
                if (it.enum) { sc.types.set(it.n, { enum: it.enum }); it.enum.forEach((e, i) => sc.vars.set(e, { c: i, w: 0 })); }
                else sc.types.set(it.n, it);
            }
        } else if (it.k === 'net') {
            if (sc.vars.has(it.n) && sc.vars.get(it.n).sig !== undefined && sc.vars.get(it.n).depth === sc) E_(`'${it.n}' is declared twice`, it.l);
            const ty = netType(it, sc); let msz = ty.mem || 0;
            if (it.mem) msz = Math.abs(cv(it.mem.a, sc) - cv(it.mem.b, sc)) + 1;
            const id = K.sig(sc.pfx + it.n, ty.w, ty.s, msz);
            sc.vars.set(it.n, Object.assign({ sig: id, depth: sc }, ty, { mem: msz || 0 }));
            const init = it.init || (it.ty && it.k === 'net' ? it.init : null);
            if (init && !msz) { K.V[id] = msk(ty.w)(E(init, ty.w, sc).f()); }
        }
    }
}
function behave(items, sc, mods, depth) {
    const { K, vh } = sc.ctx; const ctx = sc.ctx;
    const withRd = fn => { const sv = [ctx.rd, ctx.watch, ctx.edge]; ctx.rd = new Set(); ctx.watch = new Set(); ctx.edge = false; try { const r = fn(); return { r, rd: ctx.rd, watch: ctx.watch, edge: ctx.edge }; } finally { [ctx.rd, ctx.watch, ctx.edge] = sv; } };
    const sigOfExpr = (x, s2) => { let b = x; while (b && (b.k === 'x' || b.k === 's' || b.k === 'f')) b = b.b || (b.a && b.a[0]); if (!b || b.k !== 'i') E_('bad sensitivity entry', x.l); const r = s2.look(b.n); if (!r || r.sig === undefined) E_(`undefined signal '${b.n}'`, x.l); return r.sig; };
    for (const it of items) {
        switch (it.k) {
            case 'assign': {
                if (it.after) { const L = LV(it.l, sc), R = E(it.r, L.w, sc), f = fitF(R, L.w), d = E(it.after, 0, sc).f; K.gens.push({ mk: function* () { for (;;) { const v = f(); yield { t: d() }; L.set(v); } }, done: false }); break; }
                const { r, rd } = withRd(() => { const L = LV(it.l, sc), R = E(it.r, L.w, sc); const f = fitF(R, L.w); return () => L.set(f()); });
                K.addProc(r, rd, null, null, true); break;
            }
            case 'prim': {
                const op = it.op, ins = (op === 'not' || op === 'buf') ? [it.a[it.a.length - 1]] : it.a.slice(1), outs = (op === 'not' || op === 'buf') ? it.a.slice(0, -1) : [it.a[0]];
                let e = ins[0]; const o2 = { and: '&', nand: '&', or: '|', nor: '|', xor: '^', xnor: '^' }[op];
                if (o2) for (let k = 1; k < ins.length; k++) e = { k: 'b', op: o2, a: e, b: ins[k], l: it.l };
                if (op === 'not' || op === 'nand' || op === 'nor' || op === 'xnor') e = { k: 'u', op: '~', a: e, l: it.l };
                for (const o of outs) { const { r, rd } = withRd(() => { const L = LV(o, sc), R = E({ k: 'b', op: '&', a: e, b: { k: 'n', v: 1, w: 1 } }, 1, sc); return () => L.set(R.f()); }); K.addProc(r, rd, null, null, true); }
                break;
            }
            case 'always': {
                if (it.vh) {
                    const cs = child(sc); declare(it.decls.map(d => d.k === 'param' ? d : d), cs, null, true); declare(it.decls, cs, null, false);
                    if (it.sens === null && !it.comb) { K.gens.push({ mk: G_({ k: 'fv', b: it.body }, cs), done: false }); break; }
                    const { r, rd, watch, edge } = withRd(() => S(it.body, cs));
                    const ed = (it.sens || []).map(x => ({ i: sigOfExpr(x, cs), e: 'a' }));
                    K.addProc(r, edge ? null : rd, ed, watch, true); break;
                }
                // Verilog
                if (it.ev === null) { if (!timed(it.body)) E_("an 'always' block without @(...) needs a delay (e.g. always #5 clk = ~clk;)", it.l); const g = G_({ k: 'fv', b: it.body }, sc); K.gens.push({ mk: g, done: false }); break; }
                const tm = timed(it.body);
                if (tm) { const g = G_({ k: 'fv', b: { k: 'blk', s: [{ k: 'ev', ev: it.ev, s: it.body }] } }, sc); K.gens.push({ mk: g, done: false }); break; }
                const { r, rd } = withRd(() => S(it.body, sc));
                if (it.ev === 'star') K.addProc(r, rd, null, null, true);
                else {
                    const ed = it.ev.map(x => ({ i: sigOfExpr(x.x, sc), e: x.e }));
                    const lvl = it.ev.every(x => x.e === 'a');
                    K.addProc(r, null, ed, null, lvl); // clocked blocks do not run at time 0
                }
                break;
            }
            case 'init': {
                if (timed(it.body)) K.gens.push({ mk: G_(it.body, sc), done: false });
                else K.inits.push(S(it.body, sc));
                break;
            }
            case 'inst': {
                const cm = mods.get(it.m); if (!cm) E_(`unknown module '${it.m}'`, it.l);
                const ap = allParams(cm), ov = new Map();
                it.params.forEach((p, i) => { const nme = p.n || (ap[i] && ap[i].n); if (nme && p.e) ov.set(nme, cv(p.e, sc)); });
                const ch = elabModule(cm, K, sc.pfx + it.name + '.', ov, mods, depth + 1);
                it.conns.forEach((c, i) => {
                    const pn = c.n || (cm.ports[i] && cm.ports[i].n); if (!pn || !c.e) return;
                    const port = ch.ports.find(p => p.n === pn); if (!port) E_(`module '${cm.name}' has no port '${pn}'`, it.l);
                    if (port.dir === 'output') { const L = LV(c.e, sc); K.addProc(() => L.set(K.V[port.idx]), new Set([port.idx]), null, null, true); }
                    else { const { r, rd } = withRd(() => { const R = E(c.e, port.w, sc), f = fitF(R, port.w), m = msk(port.w); return () => { K.V[port.idx] = m(f()); }; }); K.addProc(r, rd, null, null, true); }
                });
                break;
            }
            case 'gfor': {
                const vname = it.v || it.init.l.n; let val = it.v ? cv(it.a, sc) : cv(it.init.r, sc), g = 0;
                for (;;) {
                    const cs = child(sc); cs.vars.set(vname, { c: val }); cs.pfx = sc.pfx + vname + val + '.';
                    if (it.v) { const e = cv(it.b, sc); if (it.down ? val < e : val > e) break; } else if (cv(it.c, cs) === 0) break;
                    if (++g > 4096) E_('generate loop is too long', it.l);
                    declare(it.items, cs, null, true); declare(it.items, cs, null, false); behave(it.items, cs, mods, depth);
                    if (it.v) val += it.down ? -1 : 1; else val = cv(it.step.r, cs);
                }
                break;
            }
            case 'gif': {
                const br = cv(it.c, sc) !== 0 ? it.t : it.e; const cs = child(sc);
                declare(br, cs, null, true); declare(br, cs, null, false); behave(br, cs, mods, depth); break;
            }
        }
    }
}

/* ------------------------------------------------------------ public API */
function instantiated(M, set) { const w = items => { for (const it of items) { if (it.k === 'inst') set.add(it.m); if (it.items) w(it.items); if (it.t) w(it.t); if (it.e && Array.isArray(it.e)) w(it.e); } }; w(M.items); }
function compile(src, lang) {
    const res = { ok: false, errors: [], mods: null, tops: [], lang };
    try {
        const list = lang === 'vhdl' ? parseH(src) : parseV(src);
        const mods = new Map(list.map(m => [m.name, m])), used = new Set(); list.forEach(m => instantiated(m, used));
        res.mods = mods; res.tops = list.map(m => m.name).filter(n => !used.has(n)); if (!res.tops.length) res.tops = [list[list.length - 1].name];
        res.ok = true;
    } catch (e) { if (!e.hdl) { console.error(e); } res.errors.push({ line: e.line || 0, msg: e.message }); }
    return res;
}
function build(comp, top, params, rec) {
    const K = Kernel(); const M = comp.mods.get(top || comp.tops[comp.tops.length - 1]);
    if (!M) throw Object.assign(new Error(`module '${top}' not found`), { hdl: 1, line: 0 });
    const ov = params ? new Map(Object.entries(params)) : null;
    const { sc, ports } = elabModule(M, K, '', ov, comp.mods, 0);
    if (rec) { K.rec = []; K.wave = new Map(); K.N.forEach((n, i) => { if (!/\./.test(n) && !K.mem[i] && K.rec.length < 40) K.rec.push([n, i]); }); }
    const ins = [], outs = [];
    for (const p of ports) {
        for (let b = 0; b < p.w; b++) {
            const pin = { name: p.w > 1 ? p.n + b : p.n, port: p, bit: b };
            if (p.dir === 'output') outs.push(pin); else ins.push(pin);
        }
    }
    const inst = { K, ports, ins, outs, top: M.name, started: false, lastIn: null };
    inst.eval = (vals, t) => {
        if (!inst.started) { K.time = t || 0; K.start(); inst.started = true; }
        K.time = t || 0;
        const acc = new Map(); ins.forEach((pin, i) => { if (vals[i]) acc.set(pin.port, (acc.get(pin.port) || 0) + Math.pow(2, pin.bit)); });
        for (const p of ports) if (p.dir !== 'output') K.V[p.idx] = acc.get(p) || 0;
        K.settle();
        return outs.map(pin => Math.floor(K.V[pin.port.idx] / Math.pow(2, pin.bit)) % 2);
    };
    return inst;
}
function simulate(src, lang, opts) {
    opts = opts || {}; const r = { ok: false, errors: [], out: [], waves: {}, end: 0, warns: [] };
    const c = compile(src, lang); if (!c.ok) { r.errors = c.errors; return r; }
    try {
        let top = opts.top; if (!top) { const tb = c.tops.find(n => c.mods.get(n).ports.length === 0); top = tb || c.tops[c.tops.length - 1]; }
        const inst = build(c, top, null, true); const K = inst.K;
        r.end = K.run(opts.maxNs || 2000); r.out = K.out; r.warns = K.warns; r.top = top;
        for (const [n, w] of K.wave) r.waves[n] = w;
        r.ok = true;
    } catch (e) { r.errors.push({ line: e.line || 0, msg: e.message }); if (!e.hdl) console.error(e); }
    return r;
}
G.HDL = { compile, build, simulate, clog2 };
})(typeof window !== 'undefined' ? window : globalThis);
