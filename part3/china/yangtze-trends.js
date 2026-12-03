const d3 = window.d3;

export function drawTrend(svg, points, settings) {
  const { color, unit, focus, onYear, smooth = false } = settings;
  const [, , width, height] = svg.attr('viewBox').split(/\s+/).map(Number);
  const margin = { top: 23, right: 12, bottom: 22, left: 39 };
  const finite = points.filter(d => Number.isFinite(d.value));
  const x = d3.scaleLinear(d3.extent(points, d => d.year), [margin.left, width - margin.right]);
  const y = d3.scaleLinear(d3.extent(finite, d => d.value), [height - margin.bottom, margin.top]).nice(3);
  svg.selectAll('*').remove();
  svg.append('g').attr('class', 'grid-axis').attr('transform', `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(3).tickSize(-(width - margin.left - margin.right)));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('text').attr('class', 'plot-unit').attr('x', width - margin.right).attr('y', 13)
    .attr('text-anchor', 'end').text(unit);
  const line = d3.line().defined(d => Number.isFinite(d.value)).x(d => x(d.year)).y(d => y(d.value));
  svg.append('path').datum(points).attr('d', line).attr('class', 'series-line')
    .attr('stroke', color).attr('stroke-width', smooth ? 1.15 : 2.4).attr('opacity', smooth ? 0.45 : 1);
  if (smooth) {
    const trend = points.slice(7, -7).map((point, i) => ({
      year: point.year,
      value: d3.mean(points.slice(i, i + 15), d => d.value),
    }));
    svg.append('path').datum(trend).attr('d', line).attr('class', 'series-line')
      .attr('stroke', color).attr('stroke-width', 2.6);
  }
  const point = Number.isFinite(focus) ? points.find(d => d.year === focus) : null;
  if (point && Number.isFinite(point.value)) {
    const markerX = x(point.year);
    svg.append('line').attr('class', 'chart-focus').attr('x1', markerX).attr('x2', markerX)
      .attr('y1', margin.top).attr('y2', height - margin.bottom);
    svg.append('circle').attr('cx', markerX).attr('cy', y(point.value)).attr('r', 3.8)
      .attr('fill', color).attr('stroke', '#fff');
  }
  if (onYear) {
    svg.append('rect').attr('class', 'chart-hitbox').attr('x', margin.left).attr('y', margin.top)
      .attr('width', width - margin.left - margin.right).attr('height', height - margin.top - margin.bottom)
      .on('click', event => {
        const [plotX] = d3.pointer(event, svg.node());
        onYear(points[d3.bisector(d => d.year).center(points, x.invert(plotX))].year);
      });
  }
}
