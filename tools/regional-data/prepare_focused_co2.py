"""Rebuild the Part 3 concentration context and slim Brazil data from frozen sources.
Run from anywhere: python tools/regional-data/prepare_focused_co2.py
No network needed. Raw source bytes and provenance travel with this script.
"""
from pathlib import Path
import csv,hashlib,json
ROOT=Path(__file__).resolve().parents[2]
SOURCE=Path(__file__).resolve().parent/'co2-sources'
OUT=ROOT/'part3'
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
context=json.loads((OUT/'co2-context-data.json').read_text(encoding='utf-8'))
historical=[float(s) for s in (SOURCE/'hist.txt').read_text(encoding='utf-8').split()]
future=[float(s) for s in (SOURCE/'ssp585.txt').read_text(encoding='utf-8').split()]
assert len(historical)==165 and len(future)==86
for name,values,start in [('historical',historical,1850),('ssp585',future,2015)]:
 context['series'][name]=[{'year':start+i,'ppm':v} for i,v in enumerate(values)]
rows=csv.DictReader(line for line in (SOURCE/'noaa.csv').read_text(encoding='utf-8').splitlines() if not line.startswith('#'))
context['series']['observed']=[{'year':int(r['year']),'ppm':float(r['mean']),'uncertainty':float(r['unc'])} for r in rows if 2002<=int(r['year'])<=2024]
assert len(context['series']['observed'])==23
for name in ['hist.txt','ssp585.txt','noaa.csv']:
 assert digest(SOURCE/name)==context['raw_sha256'][name],f'Source changed: {name}; review provenance before rebuilding.'
(OUT/'co2-context-data.json').write_text(json.dumps(context,indent=2)+'\n',encoding='utf-8')
original=OUT/'brazil-data.json';data=json.loads(original.read_text(encoding='utf-8'))
assert data['scenario']=='ssp585' and len(data['periods'])==67
temperature_origin=None
if 'context_temperature' not in data:
 frozen=json.loads((OUT/'brazil-process-data.json').read_text(encoding='utf-8'))
 assert data['national']==frozen['national'] and data['periods']==frozen['periods'], 'Brazil national values changed; review the temperature supplement before rebuilding.'
 data['context_temperature']=frozen['context_temperature']
 temperature_origin=frozen.get('derived_from')
small={k:data[k] for k in ['schema_version','periods','national','context_temperature']}
for k in ['model','scenario','member','units','methods','sources','region','calendar']:
 if k in data:small[k]=data[k]
small['derived_from']={'path':'brazil-data.json','sha256':digest(original),'processing':'Exact subset of original national arrays and temperature context; no spatial values, rescaling, interpolation or recomputation.'}
if temperature_origin is not None:
 small['derived_from']['temperature_supplement_origin']=temperature_origin
 small['derived_from']['processing']='Exact national/period subset of current brazil-data.json; independently sourced temperature context preserved from the reviewed frozen Brazil process dataset. No invented or rescaled climate values.'
(OUT/'brazil-process-data.json').write_text(json.dumps(small,separators=(',',':'))+'\n',encoding='utf-8')
print('Rebuilt concentration context and Brazil national subset from frozen sources.')
