#!/usr/bin/env python3
"""Catch accidental removal of the focused Part 3 pages or Part 4 India layer.
Run with Python 3.9+; no external dependencies or downloads are required.
"""
import json
import math
import re
from pathlib import Path
from html.parser import HTMLParser

ROOT = Path(__file__).resolve().parents[1]
SCENARIOS = ('ssp126', 'ssp245', 'ssp370', 'ssp585')


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.elements = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, dict(attrs)))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(name):
    return (ROOT / name).read_text(encoding='utf-8')


def main():
    for place, script in [('brazil', 'brazil-focused.js'),
                          ('california', 'california-focused.js'),
                          ('india', 'india-heat-fire.js')]:
        name = f'part3/{place}.html'
        page = Page(text(name))
        scripts = {a.get('src', '').split('?')[0] for t, a in page.elements if t == 'script'}
        require({'co2-context.js', script, '../story-navigation.js'} <= scripts,
                f'{name}: the focused CO2/story/navigation integration was removed')
        require(sum(t == 'nav' and 'regional-return' in a.get('class', '').split()
                    for t, a in page.elements) == 1,
                f'{name}: expected one shared sticky return navigation')
        require(any('data-co2-series' in a for _, a in page.elements),
                f'{name}: missing atmospheric concentration chart')
        for source in scripts:
            require((ROOT / 'part3' / source).is_file(), f'{name}: missing script {source}')
    require(not any(t == 'input' and a.get('type') == 'file'
                    for t, a in Page(text('part3/brazil.html')).elements),
            'Brazil: the reader-facing data upload control was restored accidentally')
    for name in ('index.html', 'part3/index.html'):
        require(any('data-open-future' in attrs for _, attrs in Page(text(name)).elements),
                f'{name}: the explicit continuation to Part 4 was removed')

    code = text('part4/regional-outlook.js')
    require(re.search(r"id:\s*['\"]india['\"]", code) and
            re.search(r"keys:\s*\[\s*['\"]indiaBurnedArea['\"]", code),
            'Part 4: India is no longer registered as a selectable region')
    require(re.search(r'\bindiaBurnedArea\s*:\s*\{', code),
            'Part 4: the India metric definition was removed')
    index = json.loads(text('part4/outlook-cells/index.json'))
    require('india' in index['smallRegions'] and 'burnedArea' in index['ranges'],
            'Part 4: India geography or map scale is missing from the catalog')
    require('build_india_fire(cache, catalog=catalog)' in text('part4/build_outlook_cells.py'),
            'The full exporter must retain India when rebuilding the shared catalog')
    data = json.loads(text('part4/outlook-cells/indiaBurnedArea.json'))
    require(data['metadata']['unit'] == 'km²/year' and data['years'] == index['years'],
            'India units or years are incompatible with the UI')
    count, years = len(data['blocks']), len(index['years'])
    require(count > 0, 'India has no display blocks')
    for scenario in SCENARIOS:
        values = data['runs'].get(scenario, [])
        require(len(values) == count and all(len(row) == years for row in values),
                f'India {scenario}: missing block/year values')
        require(all(isinstance(v, (float, int)) and math.isfinite(v) and v >= 0
                    for row in values for v in row), f'India {scenario}: invalid burned areas')
    # Preserve the newer teammate indicators alongside India.
    for metric in ('amazonWetlands', 'congoTreeCover', 'borneoBurnedArea'):
        require(re.search(r'\b' + metric + r'\s*:\s*\{', code), f'Missing new metric {metric}')
        require(metric in index['ranges'], f'Missing catalog range {metric}')
        series = json.loads(text(f'part4/outlook-cells/{metric}.json'))
        require(len(series['blocks']) > 0 and all(s in series['runs'] for s in SCENARIOS),
                f'{metric}: missing blocks or pathways')
    print('PASS: focused Part 3, world-map continuation, Part 4 India and newer regional indicators coexist.')


if __name__ == '__main__':
    main()
