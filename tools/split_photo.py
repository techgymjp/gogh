#!/usr/bin/env python3
"""本物の絵の画像を「背景」と「ピース（切り抜き）」に分ける。

  python3 tools/split_photo.py almond

- 背景色（HSVの色相・彩度の範囲）に当てはまる画素を背景、それ以外を前景（ピース）とみなす
- 前景は、各ピースの多角形（割合座標）に入る画素ごとに振り分ける（どれにも入らなければ最後のピース）
- 背景は、前景のあった所をまわりの色で埋める（ピースを動かしても穴が開かない）
- 出力：assets/photo/<key>/bg.webp, p0.webp, p1.webp ...（透明つき）, meta.json, _preview.jpg（確認用）

必要なもの：numpy, opencv-python-headless
"""
import json
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 作品ごとの分け方。polys は [x, y]（幅・高さに対する割合）
SPECS = {
    'almond': {
        'src': 'assets/real/almond.jpg',
        'bg_hue': (172, 216),   # 青緑の空（度）
        'bg_sat': 0.16,
        'bg_val': (0.25, 0.95),
        'pieces': [
            {'name': '右上の枝', 'poly': [[0.36, 0], [1, 0], [1, 0.5], [0.8, 0.44], [0.6, 0.4], [0.5, 0.36], [0.36, 0.26]]},
            {'name': '左の枝', 'poly': [[0, 0], [0.36, 0], [0.36, 0.26], [0.42, 0.46], [0.36, 0.56], [0.3, 0.7], [0.36, 1], [0, 1]]},
            {'name': '幹と右下の枝', 'poly': None},
        ],
    },
    # 跳ね橋：空と川（青）を背景に。parts の mode は 'all'（多角形の中すべて）か 'key'（多角形の中の青くない所）
    'langlois': {
        'src': 'assets/real/langlois.jpg',
        'bg_hue': (178, 240),
        'bg_sat': 0.08,
        # 穴埋めの領域：空は空の色から、川（橋と葦の裏）は川の色から、左の岸は岸の色から
        'fill_regions': [
            {'poly': [[0, 0], [1, 0], [1, 0.36], [0, 0.36]], 'src': 'bg', 'stroke': 'diag'},
            {'poly': [[0.0, 0.36], [1, 0.36], [1, 1], [0.56, 1], [0.44, 0.78], [0.4, 0.62], [0.36, 0.5], [0.2, 0.44], [0, 0.42]], 'src': 'bg', 'stroke': 'horiz'},
            {'poly': None, 'src': 'fg', 'stroke': 'diag'},
        ],
        'bg_val': (0.28, 1.0),
        'pieces': [
            {'name': '小舟', 'parts': [{'mode': 'all', 'poly': [[0.395, 0.665], [0.445, 0.66], [0.6, 0.78], [0.75, 0.87], [0.755, 0.93], [0.66, 0.925], [0.56, 0.87], [0.43, 0.79], [0.39, 0.72]]}]},
            {'name': '洗濯女たち', 'parts': [{'mode': 'all', 'poly': [[0.215, 0.465], [0.27, 0.455], [0.33, 0.5], [0.39, 0.53], [0.45, 0.56], [0.49, 0.6], [0.47, 0.66], [0.43, 0.68], [0.4, 0.72], [0.3, 0.71], [0.24, 0.66], [0.21, 0.58]]}]},
            {'name': '右のポプラ', 'parts': [{'mode': 'key', 'poly': [[0.71, 0.0], [0.9, 0.0], [0.9, 0.285], [0.71, 0.285]]}]},
            {'name': '跳ね橋', 'parts': [
                {'mode': 'all', 'poly': [[0, 0.325], [0.375, 0.298], [0.383, 0.53], [0.25, 0.53], [0, 0.44]]},
                {'mode': 'all', 'poly': [[0.36, 0.272], [0.645, 0.272], [0.645, 0.345], [0.36, 0.345]]},
                {'mode': 'all', 'poly': [[0.54, 0.283], [1, 0.272], [1, 0.335], [0.95, 0.37], [0.88, 0.47], [0.83, 0.525], [0.66, 0.53], [0.54, 0.48]]},
                {'mode': 'key', 'poly': [[0.09, 0.05], [0.46, 0.05], [0.46, 0.31], [0.09, 0.31]]},
                {'mode': 'key', 'poly': [[0.46, 0.04], [0.81, 0.04], [0.81, 0.31], [0.46, 0.31]]},
            ]},
            {'name': '手前の葦', 'parts': [{'mode': 'key', 'poly': [[0.58, 0.76], [0.8, 0.72], [1, 0.7], [1, 1], [0.6, 1]]}]},
        ],
    },
}


def push_pull(img, hole):
    """穴（hole=1）を、まわりの色の段階的な平均で埋める"""
    known = (1 - hole).astype(np.float32)
    col = img.astype(np.float32) * known[..., None]
    pyr = [(col, known)]
    while min(pyr[-1][1].shape) > 2:
        c, k = pyr[-1]
        pyr.append((cv2.resize(c, (max(1, c.shape[1] // 2), max(1, c.shape[0] // 2)), interpolation=cv2.INTER_AREA),
                    cv2.resize(k, (max(1, k.shape[1] // 2), max(1, k.shape[0] // 2)), interpolation=cv2.INTER_AREA)))
    c, k = pyr[-1]
    fill = c / np.maximum(k, 1e-6)[..., None]
    for c, k in reversed(pyr[:-1]):
        up = cv2.resize(fill, (c.shape[1], c.shape[0]), interpolation=cv2.INTER_LINEAR)
        cur = c / np.maximum(k, 1e-6)[..., None]
        w = np.clip(k * 1.5, 0, 1)[..., None]
        fill = cur * w + up * (1 - w)
    return np.where(hole[..., None] == 1, fill, img).astype(np.float32)


def main(key):
    spec = SPECS[key]
    img = cv2.imread(os.path.join(ROOT, spec['src']), cv2.IMREAD_COLOR)
    H, W = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV_FULL).astype(np.float32)
    hue = hsv[..., 0] * 360 / 256
    sat = hsv[..., 1] / 255
    val = hsv[..., 2] / 255
    h0, h1 = spec['bg_hue']
    bg = (hue >= h0) & (hue <= h1) & (sat >= spec['bg_sat']) & (val >= spec['bg_val'][0]) & (val <= spec['bg_val'][1])

    fg = (~bg).astype(np.uint8)
    # 空の筆跡の小さな点々を消し、枝の切れ目をつなぐ
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    keep = np.zeros(n, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= (W * H) * 0.00025
    fg = keep[lab].astype(np.uint8)
    fg = cv2.dilate(fg, np.ones((3, 3), np.uint8))

    # ピースへ振り分け（上から順に。先に取った画素は後のピースに渡らない）
    def polymask(poly):
        m = np.zeros((H, W), np.uint8)
        cv2.fillPoly(m, [np.array([[x * W, y * H] for x, y in poly], np.int32)], 1)
        return m == 1
    owner = np.full((H, W), -1, np.int16)
    default = None
    for i, p in enumerate(spec['pieces']):
        if 'parts' in p:
            m = np.zeros((H, W), bool)
            for part in p['parts']:
                pm = polymask(part['poly'])
                m |= pm if part['mode'] == 'all' else (pm & (fg == 1))
        elif p.get('poly') is None:
            default = i
            continue
        else:
            m = polymask(p['poly']) & (fg == 1)
        owner[m & (owner < 0)] = i
    if default is not None:
        owner[(owner < 0) & (fg == 1)] = default
    fg = (owner >= 0).astype(np.uint8)

    out = os.path.join(ROOT, 'assets', 'photo', key)
    os.makedirs(out, exist_ok=True)

    # 背景：前景を少し広めに消して、まわりの色で埋める（粗い所から細かい所へ、まわりの色をなじませる）
    hole = cv2.dilate(fg, np.ones((7, 7), np.uint8))
    rng = np.random.default_rng(1)
    bgimg = img.astype(np.float32).copy()
    taken = np.zeros((H, W), bool)
    for reg in spec.get('fill_regions', [{'poly': None, 'src': 'bg', 'stroke': 'diag'}]):
        band = (np.ones((H, W), bool) if reg['poly'] is None else polymask(reg['poly'])) & ~taken
        taken |= band
        stroke = reg['stroke']
        # 'bg'：背景色（空・川）の画素だけを手がかりに / 'fg'：背景色でない画素（岸など）だけを
        src_ok = (~hole.astype(bool)) & band & (bg if reg['src'] == 'bg' else ~bg)
        filled = push_pull(img, (~src_ok).astype(np.uint8))
        # 筆跡風のすじ（帯ごとに向きを変える）
        n = rng.normal(0, 14, (H, W)).astype(np.float32)
        n = cv2.GaussianBlur(n, (0, 0), sigmaX=7, sigmaY=1.2) if stroke == 'horiz' else cv2.GaussianBlur(n, (0, 0), sigmaX=3, sigmaY=3)
        sel = (hole.astype(bool) & band)[..., None]
        bgimg = np.where(sel, np.clip(filled + n[..., None] * 1.6, 0, 255), bgimg)
    bgimg = bgimg.astype(np.uint8)
    cv2.imwrite(os.path.join(out, 'bg.webp'), bgimg, [cv2.IMWRITE_WEBP_QUALITY, 88])

    meta = {'W': W, 'H': H, 'pieces': []}
    for i, p in enumerate(spec['pieces']):
        m = (owner == i).astype(np.uint8)
        ys, xs = np.nonzero(m)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        pad = 6
        x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
        x1, y1 = min(W - 1, x1 + pad), min(H - 1, y1 + pad)
        a = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.8) * 255).clip(0, 255).astype(np.uint8)
        rgba = np.dstack([img, a])[y0:y1 + 1, x0:x1 + 1]
        cv2.imwrite(os.path.join(out, f'p{i}.webp'), rgba, [cv2.IMWRITE_WEBP_QUALITY, 90])
        meta['pieces'].append({'name': p['name'], 'file': f'p{i}.webp', 'crop': [int(x0), int(y0), int(x1 - x0 + 1), int(y1 - y0 + 1)], 'area': int(m.sum())})
    with open(os.path.join(out, 'meta.json'), 'w') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    # 確認用：ピースごとに色分け
    cols = np.array([[60, 60, 230], [60, 200, 60], [230, 120, 40], [200, 60, 200], [40, 200, 220]], np.uint8)
    prev = (img * 0.35).astype(np.uint8)
    for i in range(len(spec['pieces'])):
        prev[owner == i] = (0.5 * img[owner == i] + 0.5 * cols[i % len(cols)]).astype(np.uint8)
    cv2.imwrite(os.path.join(out, '_preview.jpg'), np.hstack([prev, bgimg]))  # 確認用（コミットしない）
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'almond')
