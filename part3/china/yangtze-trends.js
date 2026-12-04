const d3 = window.d3;

export function fiveYearGroups(points) {
  const [first, last] = d3.extent(points, d => d.year);
  const byYear = new Map(points.map(d => [d.year, d.value]));
  const groups = [];
  for (let start = Math.ceil(first / 5) * 5; start + 4 <= last; start += 5) {
    const values = d3.range(start, start + 5).map(year => byYear.get(year));
    const value = values.every(Number.isFinite) ? d3.mean(values) : null;
    groups.push({ start, end: start + 4, year: start + 2, value });
  }
  return groups;
}

export function drawTrend(svg, groups, settings) {
  const { color, unit, focus, onYear, annual } = settings;
  const [, , width, height] = svg.attr('viewBox').split(/\s+/).map(Number);
  const margin = { top: 21, right: 12, bottom: 22, left: 39 };
  const years = d3.extent(annual, d => d.year);
  const finite = annual.filter(d => Number.isFinite(d.value));
  const x = d3.scaleLinear(years, [margin.left, width - margin.right]);
  const y = d3.scaleLinear(d3.extent(finite, d => d.value), [height - margin.bottom, margin.top]).nice(3);
  svg.selectAll('*').remove();
  svg.append('g').attr('class', 'grid-axis').attr('transform', `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(3).tickSize(-(width - margin.left - margin.right)));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('text').attr('class', 'plot-unit').attr('x', width - margin.right).attr('y', 13)
    .attr('text-anchor', 'end').text(unit);
  const line = d3.line().defined(d => Number.isFinite(d.value)).x(d => x(d.year)).y(d => y(d.value));
  svg.append('path').datum(annual).attr('d', line).attr('class', 'series-line annual-line')
    .attr('stroke', color).attr('stroke-width', 1.2).attr('opacity', 0.32);
  svg.append('path').datum(groups).attr('d', line).attr('class', 'series-line group-line')
    .attr('stroke', color).attr('stroke-width', 2);
  if (focus >= years[0] && focus <= years[1]) {
    const markerX = x(focus);
    svg.append('line').attr('class', 'chart-focus').attr('x1', markerX).attr('x2', markerX)
      .attr('y1', margin.top).attr('y2', height - margin.bottom);
  }
  const group = groups.find(d => d.start <= focus && focus <= d.end && Number.isFinite(d.value));
  svg.selectAll('circle.group-average').data(groups.filter(d => Number.isFinite(d.value))).join('circle')
    .attr('class', 'group-average').attr('cx', d => x(d.year)).attr('cy', d => y(d.value))
    .attr('r', d => d === group ? 3.6 : 1.75).attr('fill', color)
    .attr('stroke', d => d === group ? '#fff' : null)
    .append('title').text(d => `${d.start}–${d.end}: ${d3.format('.1f')(d.value)} ${unit}`);
  svg.append('rect').attr('class', 'chart-hitbox').attr('x', margin.left).attr('y', margin.top)
    .attr('width', width - margin.left - margin.right).attr('height', height - margin.top - margin.bottom)
    .on('click', event => {
      const [plotX] = d3.pointer(event, svg.node());
      onYear(Math.round(x.invert(plotX)));
    });
  return group;
}

export function setupUptakeTrajectory(svg, points, onYear) {
  const x = d3.scaleLinear(d3.extent(points, d => d.ppm), [47, 380]).nice(4);
  const y = d3.scaleLinear(d3.extent(points, d => d.gpp), [174, 26]).nice(4);
  const text = d3.select('#trajectory-year');
  const prompt = `Each dot is one summer, ${points[0].year}–${points.at(-1).year}. Select a dot to show that summer on the map.`;
  let selectedYear = null;

  function describe(point) {
    text.text(point
      ? `${point.year} · ${point.ppm.toFixed(1)} ppm CO₂ · ${point.gpp.toFixed(1)} g C/m² taken up`
      : prompt);
  }

  svg.append('g').attr('class', 'grid-axis').attr('transform', 'translate(47,0)')
    .call(d3.axisLeft(y).ticks(4).tickSize(-333));
  svg.append('g').attr('class', 'axis').attr('transform', 'translate(0,174)')
    .call(d3.axisBottom(x).ticks(4).tickSizeOuter(0));
  svg.append('text').attr('class', 'plot-unit').attr('x', 47).attr('y', 15)
    .text('Gross carbon uptake (g C/m² per summer)');
  svg.append('text').attr('class', 'plot-unit').attr('x', 213).attr('y', 213).attr('text-anchor', 'middle')
    .text('Atmospheric CO₂ (ppm)');
  const trajectory = d3.line().x(d => x(d.ppm)).y(d => y(d.gpp));
  svg.append('path').datum(points).attr('class', 'uptake-trajectory').attr('d', trajectory);
  const dots = svg.append('g').selectAll('circle').data(points, d => d.year).join('circle')
    .attr('class', 'trajectory-dot').attr('cx', d => x(d.ppm)).attr('cy', d => y(d.gpp))
    .attr('r', 3.1).attr('tabindex', 0).attr('role', 'button')
    .attr('aria-label', d => `Show summer ${d.year}, ${d.ppm.toFixed(1)} parts per million CO₂ and ${d.gpp.toFixed(1)} grams of carbon uptake per square meter`)
    .on('pointerenter focus', (_, d) => describe(d))
    .on('pointerleave blur', () => describe(points.find(d => d.year === selectedYear)))
    .on('click', (_, d) => onYear(d.year))
    .on('keydown', (event, d) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onYear(d.year);
      }
    });
  dots.append('title').text(d => `${d.year} · ${d.ppm.toFixed(1)} ppm · ${d.gpp.toFixed(1)} g C/m²`);

  return year => {
    selectedYear = year;
    const dot = points.find(d => d.year === year);
    dots.classed('is-selected', d => d === dot)
      .attr('r', d => d === dot ? 5.2 : 3.1)
      .attr('aria-pressed', d => String(d === dot));
    describe(dot);
  };
}
