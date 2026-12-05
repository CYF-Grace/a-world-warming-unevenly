"""Download public inputs only. No credentials, uploads or repository writes."""
from pathlib import Path
import urllib.request,hashlib,json
root=Path(__file__).resolve().parents[2]
cache=Path(__file__).resolve().parent/'cache';cache.mkdir(exist_ok=True)
metadata=json.loads((root/'part3/india-data.json').read_text())
files={'gwis.zip':metadata['sources']['fire']['file_url'],
       'temperature-grid.nc':metadata['sources']['temperature']['file_url'],
       'boundaries-open.geojson':metadata['sources']['boundaries']['file_url'],
       'boundary-metadata.json':metadata['sources']['boundaries']['file_url'].replace('_simplified.geojson','-metaData.json'),
       'owid-co2-data.csv':metadata['sources']['emissions']['file_url']}
for name,url in files.items():
 dest=cache/name
 if not dest.exists():
  print('Downloading',name,flush=True)
  temp=dest.with_suffix(dest.suffix+'.download')
  with urllib.request.urlopen(url,timeout=180) as response:temp.write_bytes(response.read())
  temp.replace(dest)
 actual=hashlib.sha256(dest.read_bytes()).hexdigest()
 expected=metadata['checks']['source_sha256'].get(name)
 print(name,actual,'MATCHES REVIEWED INPUT' if actual==expected else 'UPSTREAM VERSION DIFFERS; review before regenerating')
