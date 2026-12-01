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
}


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

    # ピースへ振り分け
    owner = np.full((H, W), -1, np.int16)
    for i, p in enumerate(spec['pieces']):
        if p['poly'] is None:
            continue
        m = np.zeros((H, W), np.uint8)
        cv2.fillPoly(m, [np.array([[x * W, y * H] for x, y in p['poly']], np.int32)], 1)
        owner[(m == 1) & (owner < 0)] = i
    owner[owner < 0] = len(spec['pieces']) - 1
    owner[fg == 0] = -1

    out = os.path.join(ROOT, 'assets', 'photo', key)
    os.makedirs(out, exist_ok=True)

    # 背景：前景を少し広めに消して、まわりの空の色で埋める
    hole = cv2.dilate(fg, np.ones((7, 7), np.uint8))
    bgimg = cv2.inpaint(img, hole, 9, cv2.INPAINT_TELEA)
    # 埋めた所が平板にならないよう、少しにじませて筆跡風のゆらぎを残す
    blur = cv2.GaussianBlur(bgimg, (0, 0), 6)
    bgimg = np.where(hole[..., None] == 1, (0.6 * blur + 0.4 * bgimg).astype(np.uint8), img)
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
