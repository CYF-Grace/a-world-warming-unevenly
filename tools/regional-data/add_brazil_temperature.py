from pathlib import Path
import json,urllib.request
import numpy as np
import zarr
P=Path(__file__).resolve().parent/'cache/brazil-temperature';P.mkdir(parents=True,exist_ok=True)
out=Path(__file__).resolve().parents[2]/'part3/brazil-data.json';data=json.loads(out.read_text());cells=data['spatial']['cells']
url='https://storage.googleapis.com/cmip6/CMIP6/ScenarioMIP/NCAR/CESM2/ssp585/r1i1p1f1/Amon/tas/gn/v20190730/'
def get(key):
 path=P/key
 if not path.exists():
  path.parent.mkdir(parents=True,exist_ok=True)
  with urllib.request.urlopen(url+key,timeout=90) as r:path.write_bytes(r.read())
get('.zmetadata');g=zarr.open_consolidated(str(P),mode='r')
for key in ['lat/0','lon/0']:get(key)
lat,lon=g.lat[:],g.lon[:]
rr=np.array([np.argmin(abs(lat-c['grid_lat'])) for c in cells]);cc=np.array([np.argmin(abs((lon-c['grid_lon']+180)%360-180)) for c in cells])
assert max(abs(lat[rr]-np.array([c['grid_lat'] for c in cells])))<1e-4
assert max(abs((lon[cc]-np.array([c['grid_lon'] for c in cells])+180)%360-180))<1e-4
a=g.tas;pieces=[]
for i in range((a.shape[0]+a.chunks[0]-1)//a.chunks[0]):
 print('Brazil temperature chunk',i+1,flush=True);get(f'tas/{i}.0.0');block=a.blocks[i,0,0];values=block[:,rr,cc].astype(float);del block;assert np.isfinite(values).all() and (abs(values)<1e10).all();pieces.append(values)
values=np.concatenate(pieces);assert values.shape==(1032,687)
w=np.array([c['weight'] for c in cells]);national=((values-273.15)@w).reshape(86,12)
data['context_temperature']={'unit':'°C','scope':'Brazil-wide retained native cells, same fixed area weights as water/carbon views','source':url,'months':[national[i:i+20].mean(axis=0).tolist() for i in range(67)]}
out.write_text(json.dumps(data,separators=(',',':'),allow_nan=False));print('DONE Brazil temperature',flush=True)
