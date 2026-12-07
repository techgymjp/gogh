// ことばの切り替え：日本語 / English / Nederlands
const KEY = 'gogh-lang';
export const LANGS = [['ja', '日本語'], ['en', 'English'], ['nl', 'Nederlands']];

let lang = (() => {
  try { const s = localStorage.getItem(KEY); if (s) return s; } catch { /* 保存できない環境 */ }
  const n = (navigator.language || 'ja').toLowerCase();
  return n.startsWith('ja') ? 'ja' : n.startsWith('nl') ? 'nl' : 'en';
})();
export const getLang = () => lang;
export function setLang(l) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* 保存できない環境 */ } document.documentElement.lang = l; }

/* ---------- 画面の文言 ---------- */
const UI = {
  pageTitle: { ja: 'ゴッホの世界 ― 3D絵画パズル', en: "Van Gogh's World — 3D Painting Puzzle", nl: 'De wereld van Van Gogh — 3D-schilderijpuzzel' },
  h1: { ja: 'ゴッホの世界', en: "Van Gogh's World", nl: 'De wereld van Van Gogh' },
  lead: {
    ja: 'ゴッホが描いた場所や物が、もし現実にあったら――。絵を3Dの空間として再現し、その中で散らばった物を元の場所へ戻すパズルです。<br>すべてが元に戻ったとき、「画家の目」から見た景色は、あの一枚の絵になります。',
    en: 'What if the places and things Van Gogh painted were real? Each painting is rebuilt as a 3D space, and you put the scattered objects back where they belong.<br>When everything is back, the view from <strong>the painter\'s eye</strong> becomes the painting.',
    nl: 'Wat als de plekken en dingen die Van Gogh schilderde echt bestonden? Elk schilderij is nagebouwd als 3D-ruimte, en jij zet de verspreide voorwerpen terug op hun plek.<br>Staat alles weer goed, dan wordt het uitzicht vanuit <strong>het oog van de schilder</strong> het schilderij.',
  },
  rule: {
    ja: 'ルール：初級の絵から一枚ずつ。完成させると次の絵が解放されます。ピースが多い絵ほど難しくなります。',
    en: 'Rules: one painting at a time, starting with the easiest. Finish a painting to unlock the next. More pieces means harder.',
    nl: 'Regels: één schilderij tegelijk, te beginnen met het makkelijkste. Maak er een af om het volgende te ontgrendelen. Meer stukken betekent moeilijker.',
  },
  note: {
    ja: '※ 原画はすべてパブリックドメインです。3Dの空間は、原画の構図をもとにした再現（オマージュ）です。プレイ中の「カンニング」で本物の絵を3秒だけ見られます。BGMと効果音はその場で合成しています。',
    en: '* All original paintings are in the public domain. The 3D spaces are reconstructions (an homage) based on their compositions. Use "Peek" while playing to see the real painting for 3 seconds. Music and sounds are synthesised live.',
    nl: '* Alle originele schilderijen zijn publiek domein. De 3D-ruimtes zijn reconstructies (een hommage) op basis van hun compositie. Gebruik tijdens het spelen "Spieken" om het echte schilderij 3 seconden te zien. Muziek en geluiden worden live gesynthetiseerd.',
  },
  start: { ja: 'はじめる', en: 'Start', nl: 'Beginnen' },
  continue: { ja: '続きから', en: 'Continue', nl: 'Verder' },
  allClear: { ja: 'すべてクリア！好きな絵をもう一度', en: 'All done! Replay any painting', nl: 'Alles klaar! Speel een schilderij opnieuw' },
  progress: { ja: '{n} / {total} 枚 復元', en: '{n} / {total} restored', nl: '{n} / {total} hersteld' },
  pieces: { ja: '{n}ピース', en: '{n} pieces', nl: '{n} stukken' },
  locked: { ja: 'ひとつ前の絵を完成させると解放', en: 'Finish the previous painting to unlock', nl: 'Maak het vorige schilderij af om te ontgrendelen' },
  restored: { ja: '✓ 復元済み', en: '✓ restored', nl: '✓ hersteld' },
  year: { ja: '{y}年', en: '{y}', nl: '{y}' },
  eye: { ja: '画家の目', en: "Painter's eye", nl: 'Oog van de schilder' },
  piecesShow: { ja: 'ピース一覧', en: 'Pieces', nl: 'Stukken' },
  piecesHide: { ja: '一覧を隠す', en: 'Hide list', nl: 'Lijst verbergen' },
  hint: { ja: 'ヒント', en: 'Hint', nl: 'Hint' },
  cheat: { ja: 'カンニング', en: 'Peek', nl: 'Spieken' },
  cheatTitle: { ja: '本物の絵を3秒だけ見る', en: 'See the real painting for 3 seconds', nl: 'Bekijk het echte schilderij 3 seconden' },
  gallery: { ja: 'ギャラリー', en: 'Gallery', nl: 'Galerij' },
  toGallery: { ja: 'ギャラリーへ', en: 'Gallery', nl: 'Galerij' },
  soundOn: { ja: '♪ 音あり', en: '♪ Sound on', nl: '♪ Geluid aan' },
  soundOff: { ja: '♪ 消音中', en: '♪ Muted', nl: '♪ Gedempt' },
  soundToggle: { ja: '音のオン・オフ', en: 'Sound on/off', nl: 'Geluid aan/uit' },
  match: { ja: '一致度', en: 'Match', nl: 'Overeenkomst' },
  cheatLabel: { ja: 'カンニング中 ― 本物の絵', en: 'Peeking — the real painting', nl: 'Spieken — het echte schilderij' },
  look: { ja: 'しばらく眺める', en: 'Look around', nl: 'Rondkijken' },
  share: { ja: 'シェア', en: 'Share', nl: 'Delen' },
  copyLink: { ja: 'リンクをコピー', en: 'Copy link', nl: 'Link kopiëren' },
  privacy: { ja: 'プライバシーポリシー', en: 'Privacy policy', nl: 'Privacybeleid' },
  adSettings: { ja: '広告の設定', en: 'Ad settings', nl: 'Advertentie-instellingen' },
  cheatAd: { ja: '▶ カンニング', en: '▶ Peek', nl: '▶ Spieken' },
  cheatAdTitle: { ja: '広告を見ると、本物の絵を3秒だけ見られます（1枚につき{n}回まで）', en: 'Watch an ad to see the real painting for 3 seconds (up to {n} times per painting)', nl: 'Bekijk een advertentie om het echte schilderij 3 seconden te zien (max. {n} keer per schilderij)' },
  cheatLimit: { ja: 'この絵のカンニングは{n}回までです', en: 'You can peek up to {n} times per painting', nl: 'Je kunt maximaal {n} keer per schilderij spieken' },
  adFail: { ja: '広告を読み込めませんでした。少し待ってからもう一度どうぞ', en: 'Could not load the ad. Please try again in a moment', nl: 'De advertentie kon niet worden geladen. Probeer het zo opnieuw' },
  backAgain: { ja: 'もう一度押すとギャラリーに戻ります', en: 'Press back again to return to the gallery', nl: 'Druk nogmaals op terug om naar de galerij te gaan' },
  shareCheats: { ja: '（カンニング {n} 回）', en: ' (peeked {n} times)', nl: ' ({n} keer gespiekt)' },
  toLandscape: { ja: '⟳ 横画面にする', en: '⟳ Landscape', nl: '⟳ Liggend' },
  toPortrait: { ja: '⟳ 縦画面にする', en: '⟳ Portrait', nl: '⟳ Staand' },
  cheatMore: { ja: '▶ 広告を見て、ずっと見る', en: '▶ Watch an ad to keep looking', nl: '▶ Bekijk een advertentie om te blijven kijken' },
  close: { ja: '閉じる', en: 'Close', nl: 'Sluiten' },
  pause: { ja: '一時停止', en: 'Pause', nl: 'Pauze' },
  paused: { ja: '一時停止', en: 'Paused', nl: 'Gepauzeerd' },
  pausedNote: { ja: '進み具合は保存されています。アプリを閉じても、続きから遊べます。', en: 'Your progress is saved. You can close the app and continue later.', nl: 'Je voortgang is opgeslagen. Je kunt de app sluiten en later verdergaan.' },
  resume: { ja: '再開する', en: 'Resume', nl: 'Hervatten' },
  resumed: { ja: '続きから再開します（{n} / {total}）', en: 'Continuing where you left off ({n} / {total})', nl: 'Verder waar je was gebleven ({n} / {total})' },
  // web-only:start
  storeGet: { ja: 'Android アプリ', en: 'GET IT ON', nl: 'ONTDEK HET OP' },
  storeName: { ja: 'Google Play でダウンロード', en: 'Google Play', nl: 'Google Play' },
  // web-only:end
  copied: { ja: 'リンクをコピーしました', en: 'Link copied', nl: 'Link gekopieerd' },
  shareText: { ja: 'ゴッホの《{t}》を3Dの世界から復元しました！', en: 'I restored Van Gogh\'s "{t}" from a 3D world!', nl: 'Ik heb Van Goghs "{t}" uit een 3D-wereld hersteld!' },
  again: { ja: 'もう一度', en: 'Play again', nl: 'Opnieuw' },
  next: { ja: '次の絵へ →', en: 'Next painting →', nl: 'Volgend schilderij →' },
  loadingSound: { ja: '音楽を読み込んでいます…', en: 'Loading music…', nl: 'Muziek wordt geladen…' },
  loadingPaint: { ja: '《{t}》を準備しています…', en: 'Preparing {t}…', nl: '{t} wordt voorbereid…' },
  loadingPart: { ja: '{name} を作っています', en: 'Building: {name}', nl: 'Bezig met: {name}' },
  loadFail: { ja: '描画に失敗しました：', en: 'Could not render: ', nl: 'Weergeven mislukt: ' },
  fetchingReal: { ja: '本物を取り寄せています…', en: 'Fetching the real painting…', nl: 'Het echte schilderij wordt opgehaald…' },
  realFail: { ja: '本物の画像を読み込めませんでした（ネットワークを確認してください）', en: 'Could not load the real painting (check your connection)', nl: 'Het echte schilderij kon niet worden geladen (controleer je verbinding)' },
  caption: {
    ja: 'フィンセント・ファン・ゴッホ《{t}》{y}年　油彩・カンヴァス　{h} × {w} cm　{m}',
    en: 'Vincent van Gogh, {t}, {y}. Oil on canvas, {h} × {w} cm. {m}',
    nl: 'Vincent van Gogh, {t}, {y}. Olieverf op doek, {h} × {w} cm. {m}',
  },
  introShow: { ja: 'これが本来の《{t}》。よく覚えておいて…', en: 'This is {t} as it should be. Remember it…', nl: 'Zo hoort {t} eruit te zien. Onthoud het goed…' },
  introGo: { ja: 'さあ、元通りに。摘むと正しい向きになります', en: 'Now put it back together. Picking a piece up turns it the right way', nl: 'Zet alles nu terug. Een opgepakt stuk draait vanzelf goed' },
  helpFree: {
    ja: '散らばった物を摘んで、青く光る場所へ運ぶとピタッとはまります。重なり合う物は奥から順に。空いた所をドラッグで見回し、ホイールで前後。「画家の目」（Space）で絵と同じ構図に。',
    en: 'Pick up a scattered object and bring it to the place glowing blue — it snaps in. Overlapping objects go back to front. Drag empty space to look around, scroll to move. "Painter\'s eye" (Space) shows the painting\'s view.',
    nl: 'Pak een verspreid voorwerp op en breng het naar de blauw oplichtende plek — het klikt vast. Overlappende voorwerpen van achter naar voor. Sleep in een lege plek om rond te kijken, scroll om te bewegen. "Oog van de schilder" (spatie) toont het beeld van het schilderij.',
  },
  helpFreeTouch: {
    ja: '散らばった物を摘んで、青く光る場所へ運ぶとピタッとはまります。重なり合う物は奥から順に。空いた所をドラッグで見回し、ピンチで前後。「画家の目」で絵と同じ構図に。',
    en: 'Pick up a scattered object and bring it to the place glowing blue — it snaps in. Overlapping objects go back to front. Drag empty space to look around, pinch to move. "Painter\'s eye" shows the painting\'s view.',
    nl: 'Pak een verspreid voorwerp op en breng het naar de blauw oplichtende plek — het klikt vast. Overlappende voorwerpen van achter naar voor. Sleep in een lege plek om rond te kijken, knijp om te bewegen. "Oog van de schilder" toont het beeld van het schilderij.',
  },
  helpFrameTouch: {
    ja: '摘むと正しい向きに。正しい場所へ近づけるとピタッとはまります。重なり合う物は奥から順に。空いた所をドラッグすると額縁の中をのぞき込めます。迷ったら「画家の目」。',
    en: 'Picking a piece up turns it the right way; bring it close to its place and it snaps in. Overlapping pieces go back to front. Drag empty space to peer into the frame. Lost? Use "Painter\'s eye".',
    nl: 'Een opgepakt stuk draait vanzelf goed; breng het bij zijn plek en het klikt vast. Overlappende stukken van achter naar voor. Sleep in een lege plek om in de lijst te kijken. Verdwaald? Gebruik "Oog van de schilder".',
  },
  helpFrame: {
    ja: '摘むと正しい向きに。正しい場所へ近づけるとピタッとはまります。重なり合う物は奥から順に。空いた所をドラッグすると額縁の中をのぞき込めます。迷ったら「画家の目」（Space）。',
    en: 'Picking a piece up turns it the right way; bring it close to its place and it snaps in. Overlapping pieces go back to front. Drag empty space to peer into the frame. Lost? Use "Painter\'s eye" (Space).',
    nl: 'Een opgepakt stuk draait vanzelf goed; breng het bij zijn plek en het klikt vast. Overlappende stukken van achter naar voor. Sleep in een lege plek om in de lijst te kijken. Verdwaald? Gebruik "Oog van de schilder" (spatie).',
  },
  waitFirst: { ja: '先に：{names}', en: 'First: {names}', nl: 'Eerst: {names}' },
  recalled: { ja: '「{name}」を手前に呼び出しました', en: '{name} brought to the front', nl: '{name} naar voren gehaald' },
  placeHereButFirst: { ja: '場所はここ。でも先に奥の「{names}」を置こう', en: 'This is the spot — but first place {names} behind it', nl: 'Dit is de plek — maar zet eerst {names} erachter' },
  snapped: { ja: '「{name}」がぴたりと収まった（残り {left}）', en: '{name} fits perfectly ({left} to go)', nl: '{name} past precies ({left} te gaan)' },
  allBack: { ja: 'すべて元の場所へ！', en: 'Everything is back in place!', nl: 'Alles staat weer op zijn plek!' },
  eyeFree: { ja: '画家の目：ゴッホが描いたのと同じ構図で見えます', en: "Painter's eye: the same view Van Gogh painted", nl: 'Oog van de schilder: hetzelfde beeld dat Van Gogh schilderde' },
  eyeFrame: { ja: '画家の目：ここからだけ、絵が正しく見える', en: "Painter's eye: only from here does the painting line up", nl: 'Oog van de schilder: alleen hiervandaan klopt het schilderij' },
  hintView: { ja: 'ヒント：「{name}」と、光っている正しい場所が見える所へ移りました。運んで重ねよう', en: 'Hint: now you can see {name} and its glowing spot — carry it over', nl: 'Hint: nu zie je {name} en de oplichtende plek — breng het erheen' },
  hintGlow: { ja: 'ヒント：「{name}」を手前に出しました。光っている場所へ運ぼう', en: 'Hint: {name} has been brought forward — carry it to the glowing spot', nl: 'Hint: {name} staat nu vooraan — breng het naar de oplichtende plek' },
  winStats: {
    ja: '{m}分{s}秒・操作 {moves} 回・ヒント {hints} 回・カンニング {cheats} 回。すべてのピースが、画家の目から見た一枚の絵に戻りました。',
    en: '{m} min {s} s · {moves} moves · {hints} hints · {cheats} peeks. Every piece is back — seen from the painter\'s eye, it is the painting again.',
    nl: '{m} min {s} s · {moves} zetten · {hints} hints · {cheats} keer gespiekt. Alles staat terug — vanuit het oog van de schilder is het weer het schilderij.',
  },
  winTitle: { ja: '完成 ―《{t}》', en: 'Complete — {t}', nl: 'Voltooid — {t}' },
  unlockedNext: { ja: '　次の絵《{t}》が解放されました。', en: ' Next painting unlocked: {t}.', nl: ' Volgend schilderij ontgrendeld: {t}.' },
  allDone: { ja: '　すべての絵を元に戻しました。おめでとう！', en: ' You restored every painting. Congratulations!', nl: ' Je hebt alle schilderijen hersteld. Gefeliciteerd!' },
  lookAround: { ja: 'ドラッグで見回せます', en: 'Drag to look around', nl: 'Sleep om rond te kijken' },
  orangeFirst: { ja: '先に奥の「{names}」を置こう（橙色に光っている場所）', en: 'First place {names} behind it (glowing orange)', nl: 'Zet eerst {names} erachter (oranje gloed)' },
  notYet: { ja: 'まだはまらない：先に「{names}」を置こう', en: "Doesn't fit yet: place {names} first", nl: 'Past nog niet: zet eerst {names}' },
  listSep: { ja: '」「', en: ', ', nl: ', ' },
};

const TIERS = { 初級: { en: 'Beginner', nl: 'Beginner' }, 中級: { en: 'Intermediate', nl: 'Gemiddeld' }, 上級: { en: 'Advanced', nl: 'Gevorderd' }, 達人: { en: 'Master', nl: 'Meester' }, 最終: { en: 'Finale', nl: 'Finale' } };

const TITLES = {
  sunflowers: { en: 'Sunflowers', nl: 'Zonnebloemen' },
  langlois: { en: 'The Langlois Bridge at Arles', nl: 'De brug van Langlois in Arles' },
  yellowhouse: { en: 'The Yellow House', nl: 'Het gele huis' },
  auvers: { en: 'The Church at Auvers', nl: 'De kerk van Auvers' },
  cypresses: { en: 'Wheat Field with Cypresses', nl: 'Korenveld met cipressen' },
  rhone: { en: 'Starry Night Over the Rhône', nl: 'Sterrennacht boven de Rhône' },
  cafeterrace: { en: 'Café Terrace at Night', nl: 'Caféterras bij nacht' },
  nightcafe: { en: 'The Night Café', nl: 'Het nachtcafé' },
  bedroom: { en: 'The Bedroom', nl: 'De slaapkamer' },
  starry: { en: 'The Starry Night', nl: 'De sterrennacht' },
};
const MUSEUMS = {
  'ファン・ゴッホ美術館（アムステルダム）': { en: 'Van Gogh Museum, Amsterdam', nl: 'Van Gogh Museum, Amsterdam' },
  'クレラー＝ミュラー美術館（オッテルロー）': { en: 'Kröller-Müller Museum, Otterlo', nl: 'Kröller-Müller Museum, Otterlo' },
  'オルセー美術館（パリ）': { en: "Musée d'Orsay, Paris", nl: "Musée d'Orsay, Parijs" },
  'メトロポリタン美術館（ニューヨーク）': { en: 'The Metropolitan Museum of Art, New York', nl: 'Metropolitan Museum of Art, New York' },
  'イェール大学美術館（ニューヘイヴン）': { en: 'Yale University Art Gallery, New Haven', nl: 'Yale University Art Gallery, New Haven' },
  'シカゴ美術館': { en: 'The Art Institute of Chicago', nl: 'Art Institute of Chicago' },
  'ニューヨーク近代美術館': { en: 'The Museum of Modern Art, New York', nl: 'Museum of Modern Art, New York' },
};
const PIECES = {
  'ベッド': ['Bed', 'Bed'], '奥の椅子': ['Back chair', 'Achterste stoel'], '手前の椅子': ['Front chair', 'Voorste stoel'], '机と水差し': ['Table and jug', 'Tafel en kan'],
  '自画像': ['Self-portrait', 'Zelfportret'], '女性の肖像': ['Portrait of a woman', 'Portret van een vrouw'], '素描': ['Drawing', 'Tekening'], '風景画': ['Landscape painting', 'Landschapsschilderij'], '鏡': ['Mirror', 'Spiegel'], '窓枠': ['Window frame', 'Raamkozijn'], '左の窓': ['Left window', 'Linker raam'], '右の窓': ['Right window', 'Rechter raam'], '服掛け': ['Coat rack', 'Kapstok'], '青い上着': ['Blue coats', 'Blauwe jassen'], '麦わら帽子': ['Straw hat', 'Strohoed'], '左の扉': ['Left door', 'Linker deur'], '右の扉': ['Right door', 'Rechter deur'], '手ぬぐい': ['Towel', 'Handdoek'],
  '花瓶': ['Vase', 'Vaas'], 'ひまわり（1）': ['Sunflower (1)', 'Zonnebloem (1)'], 'ひまわり（2）': ['Sunflower (2)', 'Zonnebloem (2)'], 'ひまわり（3）': ['Sunflower (3)', 'Zonnebloem (3)'], 'ひまわり（4）': ['Sunflower (4)', 'Zonnebloem (4)'], 'ひまわり（5）': ['Sunflower (5)', 'Zonnebloem (5)'], 'ひまわり（6）': ['Sunflower (6)', 'Zonnebloem (6)'], 'ひまわり（7）': ['Sunflower (7)', 'Zonnebloem (7)'], 'ひまわり（8）': ['Sunflower (8)', 'Zonnebloem (8)'], 'ひまわり（9）': ['Sunflower (9)', 'Zonnebloem (9)'], 'ひまわり（10）': ['Sunflower (10)', 'Zonnebloem (10)'], 'ひまわり（11）': ['Sunflower (11)', 'Zonnebloem (11)'], 'ひまわり（12）': ['Sunflower (12)', 'Zonnebloem (12)'], 'ひまわり（13）': ['Sunflower (13)', 'Zonnebloem (13)'], 'ひまわり（14）': ['Sunflower (14)', 'Zonnebloem (14)'], '教会の身廊': ['Church nave', 'Kerkschip'], '教会の尖塔': ['Church spire', 'Kerkspits'], '左の家並み（1）': ['Houses on the left (1)', 'Huizen links (1)'], '左の家並み（2）': ['Houses on the left (2)', 'Huizen links (2)'], '中央の家並み（1）': ['Houses in the centre (1)', 'Huizen in het midden (1)'], '中央の家並み（2）': ['Houses in the centre (2)', 'Huizen in het midden (2)'], '右の家並み（1）': ['Houses on the right (1)', 'Huizen rechts (1)'], '右の家並み（2）': ['Houses on the right (2)', 'Huizen rechts (2)'], '奥の家並み（1）': ['Distant houses (1)', 'Huizen in de verte (1)'], '奥の家並み（2）': ['Distant houses (2)', 'Huizen in de verte (2)'], '上のひまわり': ['Top sunflowers', 'Bovenste zonnebloemen'], '左のひまわり': ['Left sunflowers', 'Linker zonnebloemen'], '右のひまわり': ['Right sunflowers', 'Rechter zonnebloemen'], '中央のひまわり': ['Centre sunflowers', 'Middelste zonnebloemen'],
  '跳ね橋': ['Drawbridge', 'Ophaalbrug'], '左の橋台': ['Left abutment', 'Linker landhoofd'], '右の橋台': ['Right abutment', 'Rechter landhoofd'], '左の門柱と腕': ['Left gantry and arms', 'Linker portaal en armen'], '右の門柱と腕': ['Right gantry and arms', 'Rechter portaal en armen'], '左の跳ね上げ床': ['Left bridge leaf', 'Linker brugdek'], '右の跳ね上げ床': ['Right bridge leaf', 'Rechter brugdek'], '農家': ['Farmhouse', 'Boerderij'], 'ポプラ（1）': ['Poplar (1)', 'Populier (1)'], '洗濯女（1）': ['Washerwoman (1)', 'Wasvrouw (1)'], 'ポプラ（2）': ['Poplar (2)', 'Populier (2)'], '洗濯女（2）': ['Washerwoman (2)', 'Wasvrouw (2)'], 'ポプラ（3）': ['Poplar (3)', 'Populier (3)'], '洗濯女（3）': ['Washerwoman (3)', 'Wasvrouw (3)'], 'ポプラ（4）': ['Poplar (4)', 'Populier (4)'], '洗濯女（4）': ['Washerwoman (4)', 'Wasvrouw (4)'], '右のポプラ': ['Poplars on the right', 'Populieren rechts'], '洗濯女たち': ['Washerwomen', 'Wasvrouwen'], '小舟': ['Small boat', 'Bootje'], '手前の葦': ['Reeds in front', 'Riet vooraan'],
  '汽車': ['Train', 'Trein'], '黄色い家': ['The yellow house', 'Het gele huis'], '日よけの店': ['Shop with awning', 'Winkel met luifel'], 'ピンクの家': ['Pink house', 'Roze huis'], '奥の高い家': ['Tall house behind', 'Hoog huis achteraan'], '右の家（1）': ['House on the right (1)', 'Huis rechts (1)'], '右の家（2）': ['House on the right (2)', 'Huis rechts (2)'], '右の家（3）': ['House on the right (3)', 'Huis rechts (3)'], '鉄道橋': ['Railway bridge', 'Spoorbrug'], '左の砂山': ['Sand pile on the left', 'Zandhoop links'], '右の砂山': ['Sand pile on the right', 'Zandhoop rechts'], '左の木': ['Tree on the left', 'Boom links'], '街灯': ['Street lamp', 'Straatlantaarn'], '道ゆく男': ['Man walking', 'Wandelende man'], '右の人々': ['People on the right', 'Mensen rechts'],
  '左の木立': ['Trees on the left', 'Bomen links'], '身廊': ['Nave', 'Schip'], '翼廊': ['Transept', 'Transept'], '後陣': ['Apse', 'Apsis'], '鐘楼': ['Bell tower', 'Klokkentoren'], '尖塔の屋根': ['Spire roof', 'Torendak'], '左の木（1）': ['Tree on the left (1)', 'Boom links (1)'], '左の木（2）': ['Tree on the left (2)', 'Boom links (2)'], '左の木（3）': ['Tree on the left (3)', 'Boom links (3)'], '右の茂み': ['Bush on the right', 'Struik rechts'], '歩く女性': ['Woman walking', 'Wandelende vrouw'], '手前の花（左）': ['Flowers in front (left)', 'Bloemen vooraan (links)'], '手前の花（右）': ['Flowers in front (right)', 'Bloemen vooraan (rechts)'],
  '大きな糸杉': ['Large cypress', 'Grote cipres'], '小さな糸杉': ['Small cypress', 'Kleine cipres'], 'オリーブの茂み': ['Olive bushes', 'Olijfstruiken'], '中景の木': ['Tree in the middle distance', 'Boom in het midden'], '手前のひなげし': ['Poppies in front', 'Klaprozen vooraan'],
  '帆柱の小舟': ['Boat with a mast', 'Bootje met mast'], '岸の小舟': ['Boat on the bank', 'Bootje op de oever'], '恋人たち': ['Lovers', 'Geliefden'], '係留杭': ['Mooring post', 'Meerpaal'], '岸辺の草むら': ['Grass on the bank', 'Gras op de oever'], '教会の塔': ['Church tower', 'Kerktoren'], '対岸の家並み（1）': ['Houses across the river (1)', 'Huizen aan de overkant (1)'], '対岸の家並み（2）': ['Houses across the river (2)', 'Huizen aan de overkant (2)'], '対岸の家並み（3）': ['Houses across the river (3)', 'Huizen aan de overkant (3)'], '対岸の家並み（4）': ['Houses across the river (4)', 'Huizen aan de overkant (4)'], '対岸の家並み（5）': ['Houses across the river (5)', 'Huizen aan de overkant (5)'], '遠くの木（1）': ['Distant tree (1)', 'Verre boom (1)'], '奥の茂み（1）': ['Hedge in the back (1)', 'Haag achteraan (1)'], '遠くの木（2）': ['Distant tree (2)', 'Verre boom (2)'], '奥の茂み（2）': ['Hedge in the back (2)', 'Haag achteraan (2)'], '遠くの木（3）': ['Distant tree (3)', 'Verre boom (3)'], '奥の茂み（3）': ['Hedge in the back (3)', 'Haag achteraan (3)'], '遠くの木（4）': ['Distant tree (4)', 'Verre boom (4)'], '奥の茂み（4）': ['Hedge in the back (4)', 'Haag achteraan (4)'],
  '手前のテーブル': ['Front table', 'Voorste tafel'], '中ほどのテーブル': ['Middle table', 'Middelste tafel'], '奥のテーブル': ['Back table', 'Achterste tafel'], '給仕': ['Waiter', 'Ober'], '日よけ': ['Awning', 'Luifel'], 'テラスの床': ['Terrace floor', 'Terrasvloer'], 'ランタン': ['Lantern', 'Lantaarn'], '通りの奥の建物': ['Building at the end of the street', 'Gebouw aan het eind van de straat'], '手前の椅子': ['Front chairs', 'Voorste stoelen'], '中ほどの椅子': ['Middle chairs', 'Middelste stoelen'], '奥の椅子': ['Back chairs', 'Achterste stoelen'], '帽子の紳士': ['Gentleman in a hat', 'Heer met hoed'], '赤い服の婦人': ['Lady in red', 'Dame in het rood'], '青い服の男': ['Man in blue', 'Man in het blauw'], '道ゆく人々': ['Passers-by', 'Voorbijgangers'], '馬車': ['Carriage', 'Rijtuig'], '右の木': ['Tree on the right', 'Boom rechts'],
  'ビリヤード台': ['Billiard table', 'Biljarttafel'], 'カウンター': ['Counter', 'Toonbank'], '白い服の主人': ['Owner in white', 'Eigenaar in het wit'], '左のランプ': ['Left lamp', 'Linker lamp'], '右のランプ': ['Right lamp', 'Rechter lamp'], '時計': ['Clock', 'Klok'], '奥の左のランプ': ['Back left lamp', 'Achterste linker lamp'], '奥の右のランプ': ['Back right lamp', 'Achterste rechter lamp'], '左の卓': ['Left table', 'Linker tafel'], '左の椅子': ['Left chair', 'Linker stoel'], '青い服の客': ['Guest in blue', 'Gast in het blauw'], '右の卓': ['Right table', 'Rechter tafel'], '右の椅子': ['Right chair', 'Rechter stoel'], 'うつぶせの客': ['Guest slumped over', 'Voorovergezakte gast'], '手前の卓': ['Front table', 'Voorste tafel'],
  '左の卓と客': ['Left table and guests', 'Linker tafel met gasten'], '右の卓と客': ['Right table and guest', 'Rechter tafel met gast'], '手前の卓と椅子': ['Front table and chairs', 'Voorste tafel en stoelen'],
  '教会': ['Church', 'Kerk'], '左の家並み': ['Houses on the left', 'Huizen links'], '中央の家並み': ['Houses in the centre', 'Huizen in het midden'], '右の家並み': ['Houses on the right', 'Huizen rechts'], '奥の家並み': ['Distant houses', 'Huizen in de verte'],
  '手前の木立': ['Trees in front', 'Bomen vooraan'], '村の木立': ['Village trees', 'Bomen in het dorp'], 'オリーブの林': ['Olive grove', 'Olijfgaard'],
};

/** 画面の文言。{name} のような差し込みを置き換える */
export function t(key, vars = {}) {
  const e = UI[key]; let s = e ? (e[lang] ?? e.ja) : key;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  return s;
}
/** ピースの名前 */
export function tn(name) { const e = PIECES[name]; return !e || lang === 'ja' ? name : e[lang === 'en' ? 0 : 1]; }
/** 複数のピース名を並べる（日本語は「A」「B」、ほかは A, B） */
export function tnames(list) { return list.map(tn).join(t('listSep')); }
/** 作品名（日本語は《》で囲んで使う） */
export function ttitle(meta) { return lang === 'ja' ? meta.title : (TITLES[meta.key]?.[lang] ?? meta.title); }
/** 作品名を文中で使う形（日本語は《》付き、英語・オランダ語は斜体の代わりにそのまま） */
export function tq(meta) { return lang === 'ja' ? `《${meta.title}》` : ttitle(meta); }
export function tmuseum(m) { return lang === 'ja' ? m : (MUSEUMS[m]?.[lang] ?? m); }
export function ttier(s) { return lang === 'ja' ? s : (TIERS[s]?.[lang] ?? s); }
