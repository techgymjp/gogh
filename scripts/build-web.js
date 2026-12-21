// Web ファイルを www/ にコピーする（Android / iOS アプリ用。Capacitor が www/ をアプリに同梱する）
//   npm run build     … Web 版と同じ中身をそのままコピーする
//   npm run build:app … アプリ用（APP_BUILD=1）。Web 版だけの部分（SNS への投稿リンク、デバッグ用の ?unlock・window.__gogh）を取り除く
// Web 版だけの部分は目印で囲む: HTML は <!-- web-only --> … <!-- /web-only -->、
// JS は // web-only:start … // web-only:end、CSS は /* web-only:start */ … /* web-only:end */
// (アプリの中に「アプリでは使わない機能」を残すと、App Store の審査で
//  「審査中に機能を隠している」(Guideline 5.6)と判断されることがあるため)
// Web 版（GitHub Pages）はリポジトリのファイルをそのまま公開しているので、このスクリプトは使わない
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const item of ['index.html', 'style.css', 'js', 'vendor', 'assets']) {
  fs.cpSync(path.join(root, item), path.join(out, item), {
    recursive: true,
    // 画像を作るための道具や説明書きはアプリに入れない
    filter: (src) => !/\.(py|md)$/.test(src) && !/_preview\.jpg$/.test(src),
  });
}

const APP = process.env.APP_BUILD === '1';
if (APP) {
  const strip = {
    '.html': /[ \t]*<!-- web-only -->[\s\S]*?<!-- \/web-only -->[ \t]*\n?/g,
    '.js': /[ \t]*\/\/ web-only:start[\s\S]*?\/\/ web-only:end[ \t]*\n?/g,
    '.css': /[ \t]*\/\* web-only:start \*\/[\s\S]*?\/\* web-only:end \*\/[ \t]*\n?/g,
  };
  // 取り除き忘れがあればビルドを止める
  const banned = [/play\.google\.com/i, /apps\.apple\.com/i, /web-only/, /__gogh/, /twitter\.com\/intent/, /sharer\.php/, /lineit/, /storeGet|storeName/];
  const problems = [];
  // js/ の下（言語ファイルの js/lang/ も）をすべて調べる
  const walk = (dir) => fs.readdirSync(path.join(out, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  const files = ['index.html', 'style.css', ...walk('js')];
  for (const name of files) {
    const file = path.join(out, name), re = strip[path.extname(name)];
    if (!re) continue;
    const text = fs.readFileSync(file, 'utf8').replace(re, '');
    fs.writeFileSync(file, text);
    for (const b of banned) if (b.test(text)) problems.push(`${name}: ${b}`);
  }
  if (problems.length) {
    console.error('アプリ用のビルドに Web 版だけの部分が残っています:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
}
// Google Play 用のビルドでは本番の広告を使う
const mode = process.env.ADMOB_MODE === 'production' ? 'production' : 'test';
fs.writeFileSync(path.join(out, 'js/ads-config.js'), `// ビルド時に生成\nwindow.AD_MODE = '${mode}';\n`);
// タイトル画面に出すバージョン（CI では VERSION_NAME / VERSION_CODE を使う）
const version = process.env.VERSION_CODE
  ? `v${process.env.VERSION_NAME || require('../package.json').version} (build ${process.env.VERSION_CODE})`
  : 'dev';
fs.writeFileSync(path.join(out, 'js/build-info.js'), `// ビルド時に生成\nwindow.APP_VERSION = '${version}';\n`);
console.log(`built web assets into www/ (${APP ? 'app' : 'web'}, ads: ${mode}, version: ${version})`);
