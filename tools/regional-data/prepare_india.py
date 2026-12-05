from pathlib import Path
import json,csv,unicodedata,hashlib,zipfile,io
import numpy as np
import xarray as xr
from shapely.geometry import shape,box,mapping
from shapely.ops import transform,unary_union
from pyproj import Transformer

SITE=Path(__file__).resolve().parents[2]
P=Path(__file__).resolve().parent/'cache'
def norm(s):return ''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c)).lower().replace('ā','a').replace('ī','i')
def canonical(s):
 s=norm(s)
 return {'nct of delhi':'delhi','andaman and nicobar':'andaman and nicobar islands','ladakh':'jammu and kashmir','dadra and nagar haveli':'dadra and nagar haveli and daman and diu','daman and diu':'dadra and nagar haveli and daman and diu'}.get(s,s)
features=json.loads((P/'boundaries-open.geojson').read_text())['features']
geoms={};names={}
for f in features:
 k=canonical(f['properties']['shapeName']);geoms.setdefault(k,[]).append(shape(f['geometry']).buffer(0));names[k]=unicodedata.normalize('NFKD',f['properties']['shapeName']).encode('ascii','ignore').decode()
names['jammu and kashmir']='Jammu and Kashmir (including Ladakh)'
geoms={k:unary_union(v) for k,v in geoms.items()}
with zipfile.ZipFile(P/'gwis.zip') as archive:
 with archive.open(archive.namelist()[0]) as stream:
  fire=[r for r in csv.DictReader(io.TextIOWrapper(stream,encoding='utf-8-sig')) if r['gid_0']=='IND']
fire_names=set(canonical(r['region']) for r in fire)
assert fire_names==set(geoms),(fire_names-set(geoms),set(geoms)-fire_names)
years=list(range(2002,2025));keys=sorted(geoms);idx={k:i for i,k in enumerate(keys)}
burn=np.zeros((23,12,len(keys)));seen={}
for r in fire:
 year=int(r['year']);month=int(r['month'])
 if year not in years:continue
 k=canonical(r['region']);v=float(r['forest']);assert v>=0
 ident=(r['gid_1'],year,month);assert ident not in seen;seen[ident]=True
 burn[year-2002,month-1,idx[k]]+=v/100 # source hectares -> km²
assert len(seen)==23*12*36
d=xr.open_dataset(P/'temperature-grid.nc')
t=d.time.values;yy=np.floor(t).astype(int);mm=np.floor((t-yy)*12+1e-4).astype(int)+1
select=np.where((yy>=2002)&(yy<=2024))[0]
assert len(select)==276 and np.array_equal(yy[select],np.repeat(years,12)) and np.array_equal(mm[select],np.tile(np.arange(1,13),23))
anomaly=d.temperature.isel(time=select).values.astype(float)
clim=d.climatology.values
absolute=anomaly+clim[mm[select]-1]
equal=Transformer.from_crs(4326,6933,always_xy=True).transform
weights=np.zeros((len(keys),d.latitude.size*d.longitude.size))
for i,k in enumerate(keys):
 g=geoms[k];bounds=g.bounds
 for y,lat in enumerate(d.latitude.values):
  if lat+.5<bounds[1] or lat-.5>bounds[3]:continue
  for x,lon in enumerate(d.longitude.values):
   if lon+.5<bounds[0] or lon-.5>bounds[2]:continue
   land=float(d.land_mask.values[y,x])
   if not np.isfinite(land) or land<=0:continue
   piece=g.intersection(box(lon-.5,lat-.5,lon+.5,lat+.5))
   if not piece.is_empty:weights[i,y*d.longitude.size+x]=transform(equal,piece).area*land
 if weights[i].sum()==0:print('unresolved temperature at this resolution:',k,flush=True)
 print('weighted',names[k],flush=True)
temp=np.full((276,len(keys)),np.nan)
flat=absolute.reshape(276,-1)
for i,k in enumerate(keys):
 valid=weights[i]>0
 if not valid.any():continue
 assert np.isfinite(flat[:,valid]).all(),k
 temp[:,i]=flat[:,valid]@weights[i,valid]/weights[i,valid].sum()
temp=temp.reshape(23,12,len(keys))
region_areas=np.array([transform(equal,geoms[k]).area/1e6 for k in keys])
national_weights=weights.sum(axis=0);valid=national_weights>0
national_temp=(flat[:,valid]@national_weights[valid]/national_weights[valid].sum()).reshape(23,12)
national_fire=burn.sum(axis=2)
emissions=[]
with (P/'owid-co2-data.csv').open() as f:
 for r in csv.DictReader(f):
  if r['iso_code']=='IND' and int(r['year']) in years:emissions.append({'year':int(r['year']),'co2_mt':float(r['co2']),'co2_per_capita':float(r['co2_per_capita'])})
assert len(emissions)==23
regions=[]
for i,k in enumerate(keys):
 geometry=geoms[k].simplify(.012,preserve_topology=True)
 regions.append({'id':i,'name':names[k],'source_key':k,'area_km2':round(region_areas[i],3),'geometry':mapping(geometry),'temperature':np.round(temp[:,:,i],4).tolist(),'forest_burned_km2':np.round(burn[:,:,i],5).tolist()})
data={'schema':'india-heat-fire-v1','years':years,'reference':[2002,2011],'window_years':10,'regions':regions,'national':{'temperature':np.round(national_temp,4).tolist(),'forest_burned_km2':np.round(national_fire,5).tolist()},'emissions':emissions,
 'sources':{'temperature':{'publisher':'Berkeley Earth','url':'https://berkeleyearth.org/data/','file_url':'https://storage.googleapis.com/berkeley-earth-temperature-hr/regional/gridded/South_Asia_TAVG_Gridded_1deg.nc','product':'High-resolution gridded monthly TAVG, 1-degree regional subset (beta)','file_creation':d.attrs.get('file_creation'),'license':'CC BY-NC 4.0, academic non-commercial use','method':'Monthly absolute temperature = gridded anomaly + corresponding 1951–1980 monthly climatology. Grid overlap with administrative geometry is projected to EPSG:6933 and weighted by source land fraction. All selected grid values are finite for 2002–2024. No daily heatwave statistics are inferred.'},
 'fire':{'publisher':'European Commission JRC / GWIS, NASA MODIS','url':'https://gwis.jrc.ec.europa.eu/apps/country.profile/downloads','file_url':'https://gwis.jrc.ec.europa.eu/downloads/country.profile/MCD64A1_burned_area_full_dataset_2002_2025.zip','product':'MCD64A1 monthly burned area, forest class only','unit':'km²','method':'Source forest hectares divided by 100. Sum source administrative rows; never sum croplands or other classes. Forest-class burning is not an independent wildfire count and satellite products can miss small/obscured burns. Zero means no burned forest area recorded by this product, not proof that no fire occurred.'},
 'boundaries':{'publisher':'geoBoundaries / William & Mary geoLab; DataMeet India community / Election Commission of India','url':'https://www.geoboundaries.org/','file_url':'https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/IND/ADM1/geoBoundaries-IND-ADM1_simplified.geojson','license':'Creative Commons Attribution 2.5 India (CC BY 2.5 IN)','metadata':json.loads((P/'boundary-metadata.json').read_text()),'harmonization':'Jammu and Kashmir and Ladakh are combined to match GWIS; Dadra and Nagar Haveli and Daman and Diu fire records are summed to match the combined boundary. 35 harmonized regions. Names/boundaries follow source datasets; simplified only for browser display.'},
 'emissions':{'publisher':'Global Carbon Budget / Our World in Data','url':'https://ourworldindata.org/co2-emissions','file_url':'https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv','method':'Annual territorial fossil-fuel and industrial CO₂ totals for India, excluding land-use change. OWID co2 is in million tonnes; co2_per_capita is tonnes/person/year. Not all greenhouse gases or consumption footprints.'}},
 'methods':{'time':'Reference 2002–2011; selected ten-year windows 2002–2011 through 2015–2024. Monthly points average the same calendar month over each ten-year window. Annual temperature uses Gregorian month-day weighting within each year, then equal weighting of years. Fire area is summed over twelve months within a year, then annual amounts averaged across the window. Maps use a common fixed non-linear sequential color scale of annual forest burned km²; labels/tooltip give actual values. Larger regions may burn more area; these maps are not rankings of fire risk or forest-area-normalized rates.','scope':'Observation-based monthly temperature reconstruction and satellite-derived burned area, not CESM2 projections. Geographic association and seasonal co-occurrence do not establish causal attribution. Climate change can affect fire weather; ignition, fuels and land management also matter.'},
 'checks':{'complete_source_fire_rows':len(seen),'months':276,'harmonized_regions':35,'source_sha256':{n:hashlib.sha256((P/n).read_bytes()).hexdigest() for n in ['gwis.zip','temperature-grid.nc','boundaries-open.geojson','boundary-metadata.json','owid-co2-data.csv']}}}
def clean(v):
 if isinstance(v,dict):return {k:clean(x) for k,x in v.items()}
 if isinstance(v,list):return [clean(x) for x in v]
 if isinstance(v,float) and not np.isfinite(v):return None
 return v
data=clean(data)
data['checks']['unresolved_temperature_regions']=[names[k] for i,k in enumerate(keys) if weights[i].sum()==0]
(SITE/'part3/india-data.json').write_text(json.dumps(data,separators=(',',':'),allow_nan=False))
print('DONE',len(json.dumps(data)), 'bytes')
for a in [0,13]:
 print(years[a],years[a+9],'forest km²/year',national_fire[a:a+10].sum(axis=1).mean(),'mean monthly temp',national_temp[a:a+10].mean())
