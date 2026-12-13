"""Serve only the locally built Leaflet assets and vector tiles."""
import re
import sqlite3
from contextlib import closing

ASSETS = {
    'leaflet.js': ('leaflet/dist/leaflet.js', 'text/javascript'),
    'leaflet.css': ('leaflet/dist/leaflet.css', 'text/css'),
    'protomaps.js': ('protomaps-leaflet/dist/protomaps-leaflet.js', 'text/javascript'),
}


def serve(handler, root):
    folder = root / 'map-build'
    db = folder / 'beijing.sqlite'
    key = handler.path[len('/map/'):]
    zipped = False
    if not db.is_file():
        return handler.send_error(404)
    if key in ASSETS:
        filename, mime = ASSETS[key]
        asset = folder / 'node_modules' / filename
        if not asset.is_file():
            return handler.send_error(404)
        body = asset.read_bytes()
    else:
        match = re.fullmatch(r'(8|9|1[0-3])/(\d{1,4})/(\d{1,4})\.pbf', key)
        if key == 'places':
            coords, mime = (-1, 0, 0), 'application/json'
        elif match:
            coords, mime = tuple(map(int, match.groups())), 'application/vnd.mapbox-vector-tile'
        else:
            return handler.send_error(404)
        with closing(sqlite3.connect(db.as_uri() + '?mode=ro', uri=True)) as con:
            row = con.execute('SELECT data FROM tiles WHERE z=? AND x=? AND y=?', coords).fetchone()
        body = row[0] if row else b''
        zipped = bool(row)
    handler.send_response(200)
    handler.send_header('Content-Type', mime)
    handler.send_header('Cache-Control', 'private, max-age=3600')
    handler.send_header('X-Content-Type-Options', 'nosniff')
    if zipped:
        handler.send_header('Content-Encoding', 'gzip')
    handler.send_header('Content-Length', str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)
