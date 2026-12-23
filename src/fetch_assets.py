import json, urllib.request, io, os
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
UA = {'User-Agent': 'hessen-liner-build/1.0'}
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read()
TEX = {'asphalt': 'asphalt_02', 'grass': 'leafy_grass', 'paving': 'concrete_pavement', 'brick': 'red_brick', 'plaster': 'painted_plaster_wall',
       'roof': 'clay_roof_tiles_02', 'bark': 'bark_brown_02', 'fabric': 'fabric_pattern_07', 'leather': 'fabric_leather_01', 'concrete': 'concrete_floor_02'}
SKY = {'day': 'kloofendal_48d_partly_cloudy_puresky', 'sunset': 'belfast_sunset_puresky', 'overcast': 'kloofendal_overcast_puresky', 'night': 'qwantani_night_puresky'}
for name, pid in TEX.items():
    f = json.loads(get('https://api.polyhaven.com/files/' + pid))
    for key, suffix in (('Diffuse', 'col'), ('nor_gl', 'nor'), ('Rough', 'rgh')):
        k = key if key in f else next((x for x in f if x.lower().startswith(key.lower()[:4])), None)
        if not k: print('missing', name, key, list(f)); continue
        im = Image.open(io.BytesIO(get(f[k]['1k']['jpg']['url']))).convert('RGB')
        if suffix == 'rgh': im = im.resize((512, 512))
        im.save(f'{name}_{suffix}.jpg', quality=82)
for name, pid in SKY.items():
    f = json.loads(get('https://api.polyhaven.com/files/' + pid))
    open(f'sky_{name}.hdr', 'wb').write(get(f['hdri']['1k']['hdr']['url']))
    im = Image.open(io.BytesIO(get(f['tonemapped']['url']))).convert('RGB').resize((4096, 2048), Image.LANCZOS)
    im.save(f'sky_{name}.jpg', quality=80)
    print(name, 'ok')
