import fs from 'node:fs'
import readline from 'node:readline'
import {DatabaseSync} from 'node:sqlite'
import {gzipSync} from 'node:zlib'
import geojsonvt from 'geojson-vt'
import pbf from 'vt-pbf'
import coord from 'coordtransform'

const db=new DatabaseSync('map.tmp')
db.exec('DROP TABLE IF EXISTS tiles; CREATE TABLE tiles(z,x,y,data,PRIMARY KEY(z,x,y)) WITHOUT ROWID; BEGIN')
const insert=db.prepare('INSERT INTO tiles VALUES(?,?,?,?)')
const places=new Map(), features=[]
const groups={motorway:'major',trunk:'major',primary:'primary',secondary:'secondary',tertiary:'street',residential:'street',unclassified:'street',living_street:'street',service:'lane',pedestrian:'lane',footway:'path',cycleway:'path',steps:'path'}
function convert([x,y]){
 return coord.wgs84togcj02(x,y).map(v=>+v.toFixed(6))
}
for await(const line of readline.createInterface({input:fs.createReadStream('features.jsonl')})){
 const [kind,n,raw]=JSON.parse(line),k=groups[kind]||kind
 const pt=typeof raw[0]==='number', area=['green','block','water','building'].includes(k)
 const coords=pt?convert(raw):raw.map(convert)
 const center=pt?coords:coords[Math.floor(coords.length/2)]
 if(n){
  const key=n+'|'+center.map(v=>v.toFixed(2)).join(',')
  if(!places.has(key)||k==='station')places.set(key,[n,...center,k])
 }
 if(area&&(coords.length<4||String(coords[0])!==String(coords.at(-1))))continue
 const min=['major','primary','river','water','green','place'].includes(k)?8:['secondary','rail','station'].includes(k)?10:['street','block'].includes(k)?11:13
 features.push({type:'Feature',properties:{k,n},min,geometry:{type:pt?'Point':area?'Polygon':'LineString',coordinates:area?[coords]:coords}})
}
console.log(features.length,places.size)
insert.run(-1,0,0,gzipSync(JSON.stringify([...places.values()].sort((a,b)=>Number(b[3]==='station')-Number(a[3]==='station')))))
for(const z of [8,9,10,11,12,13]){
 const idx=geojsonvt({type:'FeatureCollection',features:features.filter(f=>f.min<=z)},{maxZoom:z,indexMaxZoom:z,indexMaxPoints:0,buffer:128,tolerance:3})
 for(const c of idx.tileCoords){
  if(c.z!==z)continue
  const tile=idx.getTile(z,c.x,c.y)
  if(tile?.features.length)insert.run(z,c.x,c.y,gzipSync(pbf.fromGeojsonVt({city:tile})))
 }
 console.log('level',z)
}
db.exec('COMMIT')
db.close()
fs.renameSync('map.tmp','beijing.sqlite')
