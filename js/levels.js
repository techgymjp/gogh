// 遊ぶ順番：ピース（レイヤー）の少ない絵から多い絵へ。最後は数百の破片に砕けた《星月夜》
// real.files は Wikimedia Commons のファイル名候補、real.search は見つからないときの検索語

export const LEVELS = [
  { key: 'almond', type: 'diorama', pieces: 3, title: '花咲くアーモンドの木の枝', year: 1890, size: [73.3, 92.4], museum: 'ファン・ゴッホ美術館（アムステルダム）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_Almond_blossom_-_Google_Art_Project.jpg'], search: 'Van Gogh Almond blossom 1890' } },
  { key: 'sunflowers', type: 'diorama', pieces: 4, title: 'ひまわり', year: 1888, size: [92.1, 73], museum: 'ナショナル・ギャラリー（ロンドン）', music: 'day',
    real: { files: ['Vincent_Willem_van_Gogh_127.jpg'], search: 'Van Gogh Sunflowers 1888 National Gallery' } },
  { key: 'sower', type: 'diorama', pieces: 4, title: '種まく人', year: 1888, size: [64, 80.5], museum: 'クレラー＝ミュラー美術館（オッテルロー）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_The_Sower_-_Google_Art_Project.jpg'], search: 'Van Gogh The Sower 1888 Kröller-Müller' } },
  { key: 'langlois', type: 'diorama', pieces: 5, title: 'アルルの跳ね橋', year: 1888, size: [54, 65], museum: 'クレラー＝ミュラー美術館（オッテルロー）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_Langlois_Bridge_at_Arles_with_Women_Washing_-_Google_Art_Project.jpg'], search: 'Langlois Bridge at Arles with Women Washing Van Gogh' } },
  { key: 'yellowhouse', type: 'diorama', pieces: 5, title: '黄色い家', year: 1888, size: [72, 91.5], museum: 'ファン・ゴッホ美術館（アムステルダム）', music: 'day',
    real: { files: ["Vincent_van_Gogh_-_The_yellow_house_('The_street')_-_Google_Art_Project.jpg"], search: 'Van Gogh The Yellow House The Street 1888' } },
  { key: 'auvers', type: 'diorama', pieces: 5, title: 'オーヴェルの教会', year: 1890, size: [94, 74], museum: 'オルセー美術館（パリ）', music: 'day',
    real: { files: ['Vincent_van_Gogh_-_The_Church_in_Auvers-sur-Oise,_View_from_the_Chevet_-_Google_Art_Project.jpg'], search: 'Van Gogh Church at Auvers 1890' } },
  { key: 'crows', type: 'diorama', pieces: 6, title: 'カラスのいる麦畑', year: 1890, size: [50.5, 103], museum: 'ファン・ゴッホ美術館（アムステルダム）', music: 'day',
    real: { files: ['Vincent_Van_Gogh_-_Wheatfield_with_Crows.jpg'], search: 'Van Gogh Wheatfield with Crows 1890' } },
  { key: 'cypresses', type: 'diorama', pieces: 6, title: '糸杉のある麦畑', year: 1889, size: [73, 93.4], museum: 'メトロポリタン美術館（ニューヨーク）', music: 'day',
    real: { files: ['Wheat-Field-with-Cypresses-(1889)-Vincent-van-Gogh-Met.jpg'], search: 'Van Gogh Wheat Field with Cypresses 1889 Metropolitan' } },
  { key: 'rhone', type: 'diorama', pieces: 6, title: 'ローヌ川の星月夜', year: 1888, size: [72.5, 92], museum: 'オルセー美術館（パリ）', music: 'night',
    real: { files: ['Starry_Night_Over_the_Rhone.jpg'], search: 'Van Gogh Starry Night Over the Rhone' } },
  { key: 'cafeterrace', type: 'diorama', pieces: 7, title: '夜のカフェテラス', year: 1888, size: [80.7, 65.3], museum: 'クレラー＝ミュラー美術館（オッテルロー）', music: 'night',
    real: { files: ['Vincent_Willem_van_Gogh_015.jpg'], search: 'Van Gogh Cafe Terrace at Night 1888' } },
  { key: 'nightcafe', type: 'diorama', pieces: 7, title: '夜のカフェ', year: 1888, size: [72.4, 92.1], museum: 'イェール大学美術館（ニューヘイヴン）', music: 'night',
    real: { files: ['Vincent_Willem_van_Gogh_076.jpg'], search: 'Van Gogh The Night Cafe 1888 Yale' } },
  { key: 'bedroom', type: 'bedroom', pieces: 9, title: 'アルルの寝室', year: 1889, size: [73.6, 92.3], museum: 'シカゴ美術館', music: 'day',
    real: { aic: 28560, files: ['Vincent_van_Gogh_-_The_Bedroom_-_Google_Art_Project.jpg'], search: 'Van Gogh The Bedroom 1889 Art Institute of Chicago' } },
  { key: 'starry', type: 'starry', pieces: 0, title: '星月夜', year: 1889, size: [73.7, 92.1], museum: 'ニューヨーク近代美術館', music: 'night',
    real: { files: ['Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg'], search: 'Van Gogh The Starry Night 1889 MoMA' } },
];

export function tierOf(i) {
  if (i < 3) return '初級';
  if (i < 7) return '中級';
  if (i < 11) return '上級';
  if (i < LEVELS.length - 1) return '達人';
  return '最終';
}
