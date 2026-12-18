# ตัดภาพแผ่นรวม (sheet.png จาก build.js) เป็น webp ทีละชิ้น + พิมพ์พิกัดลง mobile/src/config/frameArtLayers.ts
# ใช้: python slice.py <โฟลเดอร์ชั่วคราว> <mobile/>
import json, os, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
tmp, mobile = sys.argv[1:3]
meta = json.load(open(tmp + '/sheet.json'))
sheet = Image.open(tmp + '/sheet.png').convert('RGBA')
scale = sheet.width / (meta['cell'] * meta['cols'])
assets = mobile + '/assets/frames'
SOFT = {'aura', 'rays', 'glow', 'hot'}  # ไล่สีนุ่ม ย่อได้โดยไม่เห็นความต่าง
ts = ['// สร้างอัตโนมัติโดย design/frames/source/slice.py — อย่าแก้มือ',
      '// ชิ้นภาพของกรอบแบบภาพ (กรอบ 240×240 · ศูนย์กลาง 120,120) · x/y/w/h = ตำแหน่งชิ้นในกรอบนั้น',
      "import type { ImageSourcePropType } from 'react-native';", '',
      'export type ArtPiece = { src: ImageSourcePropType; x: number; y: number; w: number; h: number };', '']
frames, total = {}, 0
for i, (code, key) in enumerate(meta['cells']):
    c = meta['cell'] * scale
    cx, cy = (i % meta['cols']) * c, (i // meta['cols']) * c
    cell = sheet.crop((round(cx), round(cy), round(cx + c), round(cy + c)))
    box = cell.getchannel('A').point(lambda a: 255 if a > 2 else 0).getbbox()
    assert box, (code, key, 'empty')
    assert box[0] > 0 and box[1] > 0 and box[2] < cell.width and box[3] < cell.height, (code, key, 'clipped', box)
    img = cell.crop(box)
    x, y, w, h = [round(v / scale, 2) for v in (box[0], box[1], img.width, img.height)]
    def save(name, im):
        global total
        os.makedirs(f'{assets}/{code}', exist_ok=True)
        p = f'{assets}/{code}/{name}.webp'
        im.save(p, 'WEBP', quality=86, alpha_quality=90, method=6)
        total += os.path.getsize(p)
    out = {'still': [(key, img)]}.get(key, [(key, img)])
    if key in SOFT: img = img.resize((max(1, img.width // 2), max(1, img.height // 2)), Image.LANCZOS)
    save(key, img)
    frames.setdefault(code, []).append((key, x - meta['pad'], y - meta['pad'], w, h))
    if key == 'still':  # ขนาดในห้อง (อวาตาร์ ≤ 48) ใช้ภาพเล็ก ไม่ต้องถอดรหัสภาพใหญ่ต่อคน
        k = 1.0 / scale * 1.05
        save('stillSmall', img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS))
        frames[code].append(('stillSmall', x - meta['pad'], y - meta['pad'], w, h))
ts.append('export const FRAME_ART_LAYERS = {')
for code, ls in frames.items():
    ts.append(f'  {code}: {{')
    for k, x, y, w, h in ls:
        ts.append(f"    {k}: {{ src: require('../../assets/frames/{code}/{k}.webp') as ImageSourcePropType, x: {x:g}, y: {y:g}, w: {w:g}, h: {h:g} }},")
    ts.append('  },')
ts.append('} satisfies Record<string, Record<string, ArtPiece>>;')
open(mobile + '/src/config/frameArtLayers.ts', 'w', encoding='utf-8', newline='\n').write('\n'.join(ts) + '\n')
print('scale', round(scale, 2), 'total KB', total // 1024)
