/*
 * UbiUp: VS Code の拡張機能パッケージ（.vsix = zip）から色テーマを取り出す
 *   - zip の展開はブラウザ標準の DecompressionStream('deflate-raw') を使う
 *   - package.json の contributes.themes に書かれたテーマを、include をたどって 1 つにまとめる
 */
(function (root) {
  'use strict';

  async function inflateRaw(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  const isZip = (b) => b && b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

  /** zip を読む。{ names, read(name) → Uint8Array | null } */
  function openZip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error('zip の形式ではありません');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const entries = new Map();
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) throw new Error('zip が壊れています');
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const nlen = dv.getUint16(off + 28, true);
      const xlen = dv.getUint16(off + 30, true);
      const clen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      const name = dec.decode(bytes.subarray(off + 46, off + 46 + nlen));
      entries.set(name, { method, csize, lho });
      off += 46 + nlen + xlen + clen;
    }
    return {
      names: [...entries.keys()],
      async read(name) {
        const e = entries.get(name);
        if (!e) return null;
        const l = e.lho;
        const start = l + 30 + dv.getUint16(l + 26, true) + dv.getUint16(l + 28, true);
        const data = bytes.subarray(start, start + e.csize);
        if (e.method === 0) return data;
        if (e.method === 8) return inflateRaw(data);
        throw new Error('対応していない圧縮形式です');
      }
    };
  }

  /** パスをつなげて ./ と ../ を解決する */
  function joinPath(dir, rel) {
    const out = [];
    for (const part of (dir ? dir + '/' : '').concat(rel).replace(/\\/g, '/').split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') out.pop();
      else out.push(part);
    }
    return out.join('/');
  }
  const dirOf = (p) => p.split('/').slice(0, -1).join('/');

  /**
   * .vsix から色テーマを取り出す
   *   U: UbiUp（parseJsonc を使う）
   *   戻り値: [{ name, type: 'dark'|'light'|'', theme }]（theme は include を解決した JSON）
   */
  async function readVsixThemes(bytes, U) {
    const zip = openZip(bytes);
    const dec = new TextDecoder();
    const readJson = async (p) => {
      const b = await zip.read(p);
      if (!b) throw new Error(`${p} が見つかりません`);
      return U.parseJsonc(dec.decode(b));
    };
    const pkgPath = zip.names.find((n) => /^extension\/package\.json$/i.test(n)) || zip.names.find((n) => /(^|\/)package\.json$/.test(n));
    if (!pkgPath) throw new Error('package.json が見つかりません（VS Code の拡張機能ではないようです）');
    const base = dirOf(pkgPath);
    const pkg = await readJson(pkgPath);
    const list = (pkg.contributes && pkg.contributes.themes) || [];
    if (!list.length) throw new Error('この拡張機能には色テーマが入っていません');
    // 表示名の %key% を package.nls.json で置き換える
    let nls = {};
    try { nls = await readJson(joinPath(base, 'package.nls.json')); } catch (e) { /* 無くてよい */ }
    const label = (s) => String(s || '').replace(/^%(.+)%$/, (m, k) => (typeof nls[k] === 'string' ? nls[k] : nls[k] && nls[k].message) || m);

    async function load(path, depth) {
      if (depth > 8) throw new Error('include が深すぎます');
      const json = await readJson(path);
      let colors = Object.assign({}, json.colors || {});
      let tokens = Array.isArray(json.tokenColors) ? json.tokenColors : [];
      if (typeof json.include === 'string') {
        try {
          const parent = await load(joinPath(dirOf(path), json.include), depth + 1);
          colors = Object.assign({}, parent.colors, colors);
          tokens = tokens.concat(parent.tokenColors); // 子のほうを先に（先に見つかったものを使うため）
        } catch (e) { /* include 先が無くても、手元の色だけで続ける */ }
      }
      return Object.assign({}, json, { colors, tokenColors: tokens });
    }

    const out = [];
    for (const t of list) {
      if (!t || !t.path) continue;
      const theme = await load(joinPath(base, t.path), 0);
      const ui = String(t.uiTheme || '');
      out.push({
        name: label(t.label) || theme.name || t.path.split('/').pop().replace(/\.json$/i, ''),
        type: /^(vs|hc-light)$/.test(ui) ? 'light' : ui ? 'dark' : '',
        theme
      });
    }
    if (!out.length) throw new Error('この拡張機能には色テーマが入っていません');
    return out;
  }

  const api = { isZip, openZip, readVsixThemes, joinPath };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.UbiUpVsix = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
