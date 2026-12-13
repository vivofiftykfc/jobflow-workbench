"""Extract named places and features from a Beijing OpenStreetMap PBF."""
import json
import osmium

class Extract(osmium.SimpleHandler):
    def __init__(self, output):
        super().__init__()
        self.output = output

    def emit(self, kind, name, coords):
        self.output.write(json.dumps([kind, name, coords], ensure_ascii=False, separators=(',', ':')) + '\n')

    def node(self, n):
        t = n.tags
        name = t.get('name:zh') or t.get('name')
        if not name:
            return
        if t.get('railway') in ('station', 'halt') or t.get('station') == 'subway':
            kind = 'station'
        elif t.get('place') in ('suburb', 'town', 'neighbourhood', 'quarter', 'village', 'city_district'):
            kind = 'place'
        elif 'amenity' in t or 'tourism' in t or 'office' in t or 'shop' in t:
            kind = 'poi'
        else:
            return
        self.emit(kind, name, [n.location.lon, n.location.lat])

    def way(self, w):
        t = w.tags
        road = t.get('highway', '').replace('_link', '')
        name = t.get('name:zh') or t.get('name', '')
        if road in ('motorway','trunk','primary','secondary','tertiary','residential','service','unclassified','living_street','pedestrian','footway','cycleway','path','steps'):
            kind = road
        elif t.get('railway') in ('subway','rail','light_rail'):
            kind = 'rail'
        elif t.get('natural') == 'water' or t.get('landuse') == 'reservoir':
            kind = 'water'
        elif t.get('waterway') in ('river', 'stream', 'canal'):
            kind = 'river'
        elif t.get('leisure') in ('park','garden','pitch') or t.get('landuse') in ('grass','forest','recreation_ground') or t.get('natural') == 'wood':
            kind = 'green'
        elif 'building' in t:
            kind = 'building'
        elif t.get('landuse') in ('residential','commercial','industrial','retail') or 'amenity' in t:
            kind = 'block'
        else:
            return
        pts = [[n.lon, n.lat] for n in w.nodes if n.location.valid()]
        if len(pts) >= 2:
            self.emit(kind, name, pts)

with open('features.jsonl', 'w', encoding='utf8') as f:
    Extract(f).apply_file('beijing.osm.pbf', locations=True)
