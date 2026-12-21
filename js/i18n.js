// ことばの切り替え。文言は言語ごとのファイル（js/lang/<言語>.js）にある
// 足りない文言は英語、それもなければ日本語を使う。アラビア語は右から左（dir="rtl"）
import ja from './lang/ja.js';
import en from './lang/en.js';
import es from './lang/es.js';
import pt from './lang/pt.js';
import de from './lang/de.js';
import fr from './lang/fr.js';
import it from './lang/it.js';
import nl from './lang/nl.js';
import ko from './lang/ko.js';
import zhTW from './lang/zh-TW.js';
import id from './lang/id.js';
import ru from './lang/ru.js';
import vi from './lang/vi.js';
import tr from './lang/tr.js';
import th from './lang/th.js';
import ar from './lang/ar.js';

const DATA = { ja, en, es, pt, de, fr, it, nl, ko, 'zh-TW': zhTW, id, ru, vi, tr, th, ar };
export const LANGS = Object.entries(DATA).map(([code, d]) => [code, d.name]);
const KEY = 'gogh-lang';

/** 端末の言語から、対応している言語を選ぶ */
function detect() {
  const list = (navigator.languages?.length ? navigator.languages : [navigator.language || 'en']).map((s) => s.toLowerCase());
  for (const n of list) {
    if (n.startsWith('zh')) { if (/(tw|hk|mo|hant)/.test(n)) return 'zh-TW'; continue; } // 簡体字は未対応なので次の候補へ
    if (n.startsWith('in')) return 'id'; // 古い Android はインドネシア語を in と名乗る
    const base = n.split(/[-_]/)[0];
    if (DATA[base]) return base;
  }
  return 'en';
}
let lang = (() => {
  try { const s = localStorage.getItem(KEY); if (s && DATA[s]) return s; } catch { /* 保存できない環境 */ }
  return detect();
})();
const cur = () => DATA[lang] ?? en;
function applyDir() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = cur().dir === 'rtl' ? 'rtl' : 'ltr';
}
applyDir();
export const getLang = () => lang;
export const isRTL = () => cur().dir === 'rtl';
export function setLang(l) { if (!DATA[l]) return; lang = l; try { localStorage.setItem(KEY, l); } catch { /* 保存できない環境 */ } applyDir(); }

/** 画面の文言。{name} のような差し込みを置き換える */
export function t(key, vars = {}) {
  let s = cur().ui[key] ?? en.ui[key] ?? ja.ui[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  // 右から左の言語でも「3 / 10」のような数字の並びは左から右に保つ
  if (cur().dir === 'rtl') s = s.replace(/\d+ \/ \d+/g, (m) => `\u2066${m}\u2069`);
  return s;
}
/** ピースの名前。「ひまわり（3）」のように番号の付いたものは、番号の前の名前を訳して番号を付け直す */
export function tn(name) {
  if (lang === 'ja') return name;
  const P = cur().pieces;
  if (P[name]) return P[name];
  const m = name.match(/^(.*)（(\d+)）$/);
  if (m && P[m[1]]) return `${P[m[1]]} (${m[2]})`;
  if (en.pieces[name]) return en.pieces[name];
  if (m && en.pieces[m[1]]) return `${en.pieces[m[1]]} (${m[2]})`;
  return name;
}
/** 複数のピース名を並べる */
export function tnames(list) { return list.map(tn).join(t('listSep')); }
/** 作品名 */
export function ttitle(meta) { return lang === 'ja' ? meta.title : (cur().titles[meta.key] ?? en.titles[meta.key] ?? meta.title); }
/** 作品名を文中で使う形（日本語・韓国語・中国語は《》、ロシア語・アラビア語は «» で囲む） */
export function tq(meta) { const q = cur().quote; return q ? `${q[0]}${ttitle(meta)}${q[1]}` : ttitle(meta); }
export function tmuseum(m) { return lang === 'ja' ? m : (cur().museums[m] ?? en.museums[m] ?? m); }
export function ttier(s) { return lang === 'ja' ? s : (cur().tiers[s] ?? en.tiers[s] ?? s); }
