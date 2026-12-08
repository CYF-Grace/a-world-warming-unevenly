"""Add CESM2 India's burned-vegetation area cells to the existing Part 4 catalog.

Requires numpy, netCDF4, numcodecs, shapely>=2.1 and pyproj. Downloads bounded
OPeNDAP subsets, not full global NetCDFs. Never substitutes another variable,
member or experiment. Run: python part4/build_india_fire.py --cache PATH
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from netCDF4 import Dataset, num2date
from numcodecs import get_codec
from pyproj import Transformer
from shapely import box, intersection, intersects, make_valid, orient_polygons, transform, union_all
from shapely.geometry import shape, mapping

ROOT=Path(__file__).resolve().parent
PATHWAYS=('ssp126','ssp245','ssp370','ssp585')
YEARS=list(range(2015,2101))
MEMBER='r4i1p1f1'
VERSION='v20200528'
SPAN=('201501-206412','206501-210012')
SERVER='https://esgf-node.ornl.gov/thredds/dodsC/css03_data/CMIP6/ScenarioMIP/NCAR/CESM2'
AREA_STORE='https://storage.googleapis.com/cmip6/CMIP6/CMIP/NCAR/CESM2/historical/r1i1p1f1/fx/areacella/gn/v20190308'
EXPECTED=[(y,m) for y in YEARS for m in range(1,13)]


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def save(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix('.part')
    temp.write_text(json.dumps(data,separators=(',',':'),allow_nan=False)+'\n',encoding='utf-8')
    temp.replace(path)


def load_scenario(task):
    scenario,cache=task
    cache=Path(cache);cache.mkdir(parents=True,exist_ok=True)
    artifact=cache/f'india-burntFractionAll-{scenario}-{MEMBER}-{VERSION}.npz'
    meta_path=artifact.with_suffix('.json')
    if artifact.exists() and meta_path.exists():
        meta=json.loads(meta_path.read_text(encoding='utf-8'))
        if meta.get('cache_sha256')!=sha(artifact):raise ValueError('Cached India subset checksum mismatch.')
        print(scenario,'using verified source subset',flush=True)
        return str(artifact),meta
    timeline=[];arrays=[];sources=[];coordinates=None
    for span in SPAN:
        name=f'burntFractionAll_Lmon_CESM2_{scenario}_{MEMBER}_gn_{span}.nc'
        url=f'{SERVER}/{scenario}/{MEMBER}/Lmon/burntFractionAll/gn/{VERSION}/{name}'
        print(scenario,'reading',span,flush=True)
        with Dataset(url) as dataset:
            variable=dataset['burntFractionAll'];variable.set_auto_mask(False)
            assert dataset.source_id=='CESM2' and dataset.experiment_id==scenario and dataset.variant_label==MEMBER
            assert variable.dimensions==('time','lat','lon') and variable.units=='%'
            assert 'all fires' in variable.description.lower()
            lat=np.asarray(dataset['lat'][:]);lon=np.asarray(dataset['lon'][:]);latb=np.asarray(dataset['lat_bnds'][:]);lonb=np.asarray(dataset['lon_bnds'][:])
            # Include all cells intersecting the boundary's bounding box.
            rows=np.flatnonzero((latb[:,0]<37.1)&(latb[:,1]>6.7))
            cols=np.flatnonzero((lonb[:,0]<97.5)&(lonb[:,1]>68.0))
            rs=slice(int(rows[0]),int(rows[-1])+1);cs=slice(int(cols[0]),int(cols[-1])+1)
            current=(lat[rs],lon[cs],latb[rs],lonb[cs],rows,cols)
            if coordinates is None:coordinates=current
            else:
                for a,b in zip(coordinates,current):np.testing.assert_array_equal(a,b)
            time=dataset['time'];dates=num2date(time[:],time.units,time.calendar)
            assert time.calendar in ['noleap','365_day']
            timeline.extend((d.year,d.month) for d in dates)
            monthly=np.asarray(variable[:,rs,cs],dtype=np.float64)
            for key in ['_FillValue','missing_value']:
                if key in variable.ncattrs():monthly[monthly==float(variable.getncattr(key))]=np.nan
            monthly[abs(monthly)>1e10]=np.nan
            if np.any(np.isfinite(monthly)&((monthly<0)|(monthly>100))):raise ValueError('Monthly burned fraction outside 0–100%.')
            arrays.append(monthly)
            sources.append({'url':url,'tracking_id':dataset.tracking_id,'calendar':time.calendar,'units':variable.units,'description':variable.description,'cell_methods':variable.cell_methods,'license':getattr(dataset,'license','See CMIP6 Terms of Use')})
    assert timeline==EXPECTED,'Incomplete model monthly timeline.'
    monthly=np.concatenate(arrays)
    lat,lon,latb,lonb,rows,cols=coordinates
    np.savez_compressed(artifact,monthly_percent=monthly,lat=lat,lon=lon,lat_bounds=latb,lon_bounds=lonb,rows=rows,cols=cols)
    meta={'model':'CESM2','scenario':scenario,'member':MEMBER,'version':VERSION,'sources':sources,'cache_sha256':sha(artifact)}
    save(meta_path,meta)
    return str(artifact),meta


def source_area(cache,expected):
    meta_file=cache/'india-fire-areacella-metadata.json';chunk_file=cache/'india-fire-areacella-chunk.bin'
    if not meta_file.exists():meta_file.write_bytes(urlopen(AREA_STORE+'/.zmetadata',timeout=60).read())
    meta=json.loads(meta_file.read_text())['metadata'];config=meta['areacella/.zarray'];attrs=meta['areacella/.zattrs']
    assert attrs['units']=='m2' and config['shape']==[192,288] and config['chunks']==[192,288]
    if not chunk_file.exists():chunk_file.write_bytes(urlopen(AREA_STORE+'/areacella/0.0',timeout=60).read())
    payload=chunk_file.read_bytes();decoded=get_codec(config['compressor']).decode(payload) if config['compressor'] else payload
    array=np.frombuffer(decoded,dtype=config['dtype']).reshape(192,288)
    if np.any(~np.isfinite(array)) or np.any(array<=0):raise ValueError('Invalid native model cell areas.')
    coordinate_hashes={}
    for key,indices in [('lat',expected['rows']),('lon',expected['cols'])]:
        cached=cache/f'india-fire-areacella-{key}.bin'
        if not cached.exists():cached.write_bytes(urlopen(AREA_STORE+'/'+key+'/0',timeout=60).read())
        config=meta[key+'/.zarray'];payload=cached.read_bytes()
        decoded=get_codec(config['compressor']).decode(payload) if config['compressor'] else payload
        coords=np.frombuffer(decoded,dtype=config['dtype'])[:config['shape'][0]]
        np.testing.assert_allclose(coords[indices],expected[key],rtol=0,atol=4e-6)
        coordinate_hashes[key]=sha(cached)
    return array,{'url':AREA_STORE,'units':'m²','metadata_sha256':sha(meta_file),'chunk_sha256':sha(chunk_file),'coordinate_chunk_sha256':coordinate_hashes}


def smooth(annual):
    # Match the site's existing ten-year windows: year-4 through year+5.
    return np.stack([annual[max(0,i-4):min(len(YEARS),i+6)].mean(axis=0) for i in range(len(YEARS))])


def build(cache,catalog=None):
    cache=Path(cache);cache.mkdir(parents=True,exist_ok=True)
    original=ROOT.parent/'part3/india-data.json';india=json.loads(original.read_text(encoding='utf-8'))
    boundary=make_valid(shape(india['boundary']))
    if boundary.bounds[0]<68 or boundary.bounds[2]>98 or boundary.bounds[1]<6 or boundary.bounds[3]>38:raise ValueError('Unexpected India analysis boundary.')
    with ProcessPoolExecutor(max_workers=4) as pool:loaded=list(pool.map(load_scenario,[(s,str(cache)) for s in PATHWAYS]))
    stores={s:np.load(path) for s,(path,meta) in zip(PATHWAYS,loaded)}
    first=stores['ssp126']
    for store in stores.values():
        for k in ['lat','lon','lat_bounds','lon_bounds','rows','cols']:np.testing.assert_array_equal(first[k],store[k])
        assert store['monthly_percent'].shape==(1032,len(first['lat']),len(first['lon']))
    lon,lat=np.meshgrid(first['lon'],first['lat'])
    west,south=np.meshgrid(first['lon_bounds'][:,0],first['lat_bounds'][:,0])
    east,north=np.meshgrid(first['lon_bounds'][:,1],first['lat_bounds'][:,1])
    bounds=np.c_[west.ravel(),south.ravel(),east.ravel(),north.ravel()]
    cells=box(*bounds.T);selected=np.flatnonzero(intersects(boundary,cells))
    pieces=intersection(boundary,cells[selected])
    to_area=Transformer.from_crs('EPSG:4326','EPSG:6933',always_xy=True).transform
    overlap=np.array([transform(piece,to_area,interleaved=False).area for piece in pieces])
    full=np.array([transform(cell,to_area,interleaved=False).area for cell in cells[selected]])
    keep=overlap>1.0;selected=selected[keep];overlap=overlap[keep];full=full[keep]
    for store in stores.values():keep=np.isfinite(store['monthly_percent'].reshape(1032,-1)[:,selected]).all(axis=0);selected=selected[keep];overlap=overlap[keep];full=full[keep]
    if not len(selected):raise ValueError('No complete source cells within India.')
    area,area_source=source_area(cache,first)
    source_native_area=area[np.ix_(first['rows'],first['cols'])].ravel()[selected]
    clipped_km2=source_native_area*(overlap/full)/1e6
    annual={};runs={};raw={}
    for scenario,store in stores.items():
        monthly=store['monthly_percent'].reshape(1032,-1)[:,selected]
        burned=(monthly/100*clipped_km2).reshape(86,12,-1).sum(axis=1)
        assert np.isfinite(burned).all() and (burned>=0).all()
        annual[scenario]=burned
        raw[scenario]=np.round(burned.T,6).tolist()
        runs[scenario]=np.round(smooth(burned)[11:].T,4).tolist()
    # Match the current map's 3x3 display blocks. Areas are extensive values:
    # add native-cell burned areas, rather than taking an area-weighted mean.
    rr,cc=np.meshgrid(first['rows'],first['cols'],indexing='ij')
    groups=np.c_[rr.ravel(),cc.ravel()][selected]//3
    _,membership=np.unique(groups,axis=0,return_inverse=True)
    pieces=intersection(boundary,cells[selected])
    blocks=[];block_annual={s:[] for s in PATHWAYS}
    for group in np.unique(membership):
        members=np.flatnonzero(membership==group)
        footprint=make_valid(union_all(list(pieces[members]),grid_size=1e-5))
        if footprint.is_empty:raise ValueError('Empty India display block.')
        point=footprint.representative_point()
        blocks.append({'center':[round(point.x,3),round(point.y,3)],'members':len(members),'native_cell_indices':members.tolist(),'geometry':mapping(orient_polygons(footprint,exterior_cw=True))})
        for s in PATHWAYS:block_annual[s].append(annual[s][:,members].sum(axis=1))
    block_annual={s:np.stack(v,axis=1) for s,v in block_annual.items()}
    block_runs={s:np.round(smooth(v)[11:].T,4).tolist() for s,v in block_annual.items()}
    all_values=np.concatenate([np.array(v).ravel() for v in block_runs.values()]);upper=max(.001,float(np.percentile(all_values,99)))
    coverage=100*float(overlap.sum())/transform(boundary,to_area,interleaved=False).area
    target=ROOT/'outlook-cells';index=json.loads((target/'index.json').read_text(encoding='utf-8')) if catalog is None else catalog
    assert index['years']==list(range(2026,2101))
    index['ranges']['burnedArea']=[0,round(upper,4)]
    index.setdefault('smallRegions',{})['india']=mapping(orient_polygons(boundary.simplify(.025,preserve_topology=True),exterior_cw=True))
    result={'years':index['years'],'blocks':blocks,'runs':block_runs,
      'annual_years':YEARS,'annual_runs':{s:np.round(v.T,6).tolist() for s,v in block_annual.items()},
      'native_cells':{'centers':np.c_[lon.ravel(),lat.ravel()][selected].round(5).tolist(),'bounds':bounds[selected].round(5).tolist(),'annual_runs':raw,'clipped_cell_area_km2':clipped_km2.round(6).tolist()},
      'metadata':{'title':'Modelled annual burned vegetation area within each India display block','native_cell_count':len(selected),'displayed_block_count':len(blocks),'spatial_aggregation':'Sum native-cell burned areas within each 3x3 display block; coastal/border blocks may contain fewer cells. This is an area sum, not the weighted average used for intensive variables.','unit':'km²/year','model':'CESM2','member':MEMBER,'version':VERSION,'variable':'burntFractionAll','source_units':'%',
      'sources':{scenario:meta for scenario,(_,meta) in zip(PATHWAYS,loaded)},'native_area_source':area_source,
      'boundary':{'source':india['methods']['boundary_url'],'license':india['methods']['boundary_license'],'original_json_sha256':sha(original),'boundary_geometry_sha256':hashlib.sha256(json.dumps(india['boundary'],sort_keys=True).encode()).hexdigest(),'attribution':india['methods']['boundary_attribution'],'retained_geographic_area_percent':round(coverage,5)},
      'processing':'Annual burned area = sum of 12 monthly burntFractionAll percentages / 100 × native areacella × India-overlap fraction. India-overlap fraction uses EPSG:6933 clipped/native polygon area. Fraction is assumed spatially uniform within each coarse native cell. No land-fraction multiplier is applied because the published variable describes the fraction of the entire cell.',
      'smoothing':'Displayed trajectories average annual values from year−4 through year+5; windows shorten at 2015 and 2100. Display years 2026–2100. Annual unsmoothed values are retained separately.',
      'limits':['All vegetation/fire classes, including anthropogenic and land-use-change fires; not forest-only burned area.','Conditional simulation for one ensemble member, not observations or a forecast assigned a probability.','Coarse-grid estimate; no local fire prediction or individual-fire attribution.','Monthly burned areas are summed; repeated burning may be counted more than once, so this is not a deduplicated annual footprint.','Absolute burned area depends on cell size and clipped area; it is not a risk-per-hectare score.','Coastal and boundary allocations assume uniform burned fraction within the source cell; no additional spatial detail is inferred.','Cells with missing data in any scenario/month are omitted consistently; their area coverage is reported.'],
      'color_scale':'Fixed 0 to 99th percentile of all displayed India values across blocks, years and pathways; endpoint colors clip, while readouts retain actual values.',
      'attribution':'NCAR CESM2 ScenarioMIP, https://doi.org/10.22033/ESGF/CMIP6.2201; CMIP6 Terms of Use; geoBoundaries / William & Mary geoLab.'}}
    save(target/'indiaBurnedArea.json',result);save(target/'index.json',index)
    report={'native_cells':len(selected),'display_blocks':len(blocks),'coverage_percent':coverage,'range':[float(all_values.min()),float(all_values.max())],'color_upper':upper,'regional_totals_annual':{s:{str(y):round(float(annual[s][y-2015].sum()),2) for y in [2026,2050,2100]} for s in PATHWAYS}}
    print(json.dumps(report,indent=2),flush=True)
    return report

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--cache',type=Path,default=Path.home()/'.cache'/'part4-climate');options=parser.parse_args();build(options.cache)
