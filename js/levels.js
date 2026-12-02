// 遊ぶ順番：ピース（レイヤー）の少ない絵から多い絵へ。最後は《星月夜》
// 現実の3D空間として組み立てられない絵（空と枝だけ、畑と鳥だけ など）は入れない
// real.files は Wikimedia Commons のファイル名候補、real.search は見つからないときの検索語

export const LEVELS = [
  { key: 'sunflowers', type: 'world', pieces: 15, title: 'ひまわり', year: 1889, size: [95, 73], museum: 'ファン・ゴッホ美術館（アムステルダム）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_Sunflowers_-_VGM_F458.jpg'], search: 'Van Gogh Sunflowers 1889 Van Gogh Museum F458' } },
  { key: 'langlois', type: 'world', pieces: 18, title: 'アルルの跳ね橋', year: 1888, size: [54, 65], museum: 'クレラー＝ミュラー美術館（オッテルロー）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_Langlois_Bridge_at_Arles_with_Women_Washing_-_Google_Art_Project.jpg'], search: 'Langlois Bridge at Arles with Women Washing Van Gogh' } },
  { key: 'yellowhouse', type: 'world', pieces: 15, title: '黄色い家', year: 1888, size: [72, 91.5], museum: 'ファン・ゴッホ美術館（アムステルダム）', music: 'day',
    real: { files: ["Vincent_van_Gogh_-_The_yellow_house_('The_street')_-_Google_Art_Project.jpg"], search: 'Van Gogh The Yellow House The Street 1888' } },
  { key: 'auvers', type: 'world', pieces: 12, title: 'オーヴェルの教会', year: 1890, size: [94, 74], museum: 'オルセー美術館（パリ）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_The_Church_in_Auvers-sur-Oise,_View_from_the_Chevet_-_Google_Art_Project.jpg'], search: 'Van Gogh Church at Auvers 1890' } },
  { key: 'cypresses', type: 'world', pieces: 14, title: '糸杉のある麦畑', year: 1889, size: [73, 93.4], museum: 'メトロポリタン美術館（ニューヨーク）', music: 'day',
    real: { urls: ['https://images.metmuseum.org/CRDImages/ep/web-large/DT1567.jpg'], files: ['Wheat_Field_with_Cypresses_MET_DT1567.jpg', 'Wheat-Field-with-Cypresses-(1889)-Vincent-van-Gogh-Met.jpg'], search: 'Van Gogh Wheat Field with Cypresses 1889 Metropolitan' } },
  { key: 'rhone', type: 'world', pieces: 12, title: 'ローヌ川の星月夜', year: 1888, size: [72.5, 92], museum: 'オルセー美術館（パリ）', music: 'night',
    real: { files: ['Starry_Night_Over_the_Rhone.jpg'], search: 'Van Gogh Starry Night Over the Rhone' } },
  { key: 'cafeterrace', type: 'world', pieces: 15, title: '夜のカフェテラス', year: 1888, size: [80.7, 65.3], museum: 'クレラー＝ミュラー美術館（オッテルロー）', music: 'night',
    real: { files: ['Vincent_Willem_van_Gogh_015.jpg'], search: 'Van Gogh Cafe Terrace at Night 1888' } },
  { key: 'nightcafe', type: 'world', pieces: 16, title: '夜のカフェ', year: 1888, size: [72.4, 92.1], museum: 'イェール大学美術館（ニューヘイヴン）', music: 'night',
    real: { files: ['Vincent_Willem_van_Gogh_076.jpg'], search: 'Van Gogh The Night Cafe 1888 Yale' } },
  { key: 'bedroom', type: 'world', pieces: 18, title: 'アルルの寝室', year: 1889, size: [73.6, 92.3], museum: 'シカゴ美術館', music: 'day',
    real: { aic: 28560, files: ['Vincent_van_Gogh_-_The_Bedroom_-_Google_Art_Project.jpg'], search: 'Van Gogh The Bedroom 1889 Art Institute of Chicago' } },
  { key: 'starry', type: 'world', pieces: 16, title: '星月夜', year: 1889, size: [73.7, 92.1], museum: 'ニューヨーク近代美術館', music: 'night',
    real: { files: ['Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg'], search: 'Van Gogh The Starry Night 1889 MoMA' } },
];

export function tierOf(i) {
  if (i < 2) return '初級';
  if (i < 5) return '中級';
  if (i < LEVELS.length - 2) return '上級';
  if (i < LEVELS.length - 1) return '達人';
  return '最終';
}
