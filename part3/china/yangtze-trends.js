window.setupYangtzeTrends = function (frames, setYear) {
  const metrics = [
    { key: 'temperature', title: 'Near-surface air temperature', unit: '°C', color: '#a34931', digits: 2 },
    { key: 'precipitation', title: 'Rainfall', unit: 'mm', color: '#246e93', digits: 1 },
    { key: 'gpp', title: 'Gross photosynthetic carbon uptake', unit: 'g C/m²', color: '#366448', digits: 1 },
  ];
  const firstPeriod = frames.slice(0, 30);
  const lastPeriod = frames.slice(-30);
  const periodLabel = period => `${period[0].year}–${period.at(-1).year}`;
  const difference = key => d3.mean(lastPeriod, f => f.regional[key]) - d3.mean(firstPeriod, f => f.regional[key]);
  const x = d3.scaleLinear().domain(d3.extent(frames, f => f.year)).range([46, 340]);
  const top = 10;
  const bottom = 112;
  const series = frames.map((frame, index) => {
    const window = frames.slice(Math.max(0, index - 7), index + 8);
    const fullWindow = window.length === 15 && window.at(-1).year - window[0].year === 14;
    const average = fullWindow ? Object.fromEntries(metrics.map(({ key }) => [
      key, d3.mean(window, f => f.regional[key]),
    ])) : null;
    return { year: frame.year, average, regional: frame.regional };
  });

  const columns = d3.select('#trend-charts').selectAll('figure').data(metrics).join('figure').attr('class', 'trend-chart');
  const updates = [];
  columns.each(function ({ key, title, unit, color, digits }) {
    const figure = d3.select(this);
    const format = d3.format(`,.${digits}f`);
    const caption = figure.append('figcaption');
    caption.append('h4').text(title);
    caption.append('p').attr('class', 'trend-change').style('color', color)
      .text(`${d3.format(`+,.${digits}f`)(difference(key))} ${unit}`);
    caption.append('p').attr('class', 'caption').text(`${periodLabel(lastPeriod)} vs. ${periodLabel(firstPeriod)}`);

    const svg = figure.append('svg').attr('viewBox', '0 0 350 140').attr('role', 'img')
      .attr('aria-label', `${title} in ${unit} for each summer from ${frames[0].year} to ${frames.at(-1).year}, with a 15-year average`);
    const y = d3.scaleLinear().domain(d3.extent(series, f => f.regional[key])).nice(4).range([bottom, top]);
    svg.selectAll('.trend-window').data([firstPeriod, lastPeriod]).join('rect').attr('class', 'trend-window')
      .attr('x', p => x(p[0].year)).attr('width', p => x(p.at(-1).year) - x(p[0].year))
      .attr('y', top).attr('height', bottom - top);
    svg.append('g').attr('class', 'trend-gridlines').attr('transform', 'translate(46,0)')
      .call(d3.axisLeft(y).ticks(4).tickSize(-294).tickFormat(() => ''));
    svg.append('g').attr('class', 'axis').attr('transform', 'translate(46,0)')
      .call(d3.axisLeft(y).ticks(4).tickSizeOuter(0));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${bottom})`)
      .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format('d')).tickSizeOuter(0));

    const line = d3.line().x(f => x(f.year));
    svg.append('path').datum(series).attr('class', 'trend-annual').attr('stroke', color)
      .attr('d', line.y(f => y(f.regional[key])));
    svg.append('path').datum(series).attr('class', 'trend-average').attr('stroke', color)
      .attr('d', line.defined(f => f.average != null).y(f => y(f.average[key])));
    const marker = svg.append('line').attr('class', 'selected-guide').attr('y1', top).attr('y2', bottom);
    const dot = svg.append('circle').attr('class', 'trend-dot').attr('r', 4).attr('fill', color);
    const value = figure.append('p').attr('class', 'trend-year');

    svg.append('rect').attr('class', 'chart-hit').attr('fill', 'transparent')
      .attr('x', 46).attr('y', top).attr('width', 294).attr('height', bottom - top)
      .on('click', event => {
        const year = x.invert(d3.pointer(event, svg.node())[0]);
        setYear(d3.leastIndex(frames, f => Math.abs(f.year - year)));
      });

    updates.push(index => {
      const frame = frames[index];
      const position = x(frame.year);
      marker.attr('x1', position).attr('x2', position);
      dot.attr('cx', position).attr('cy', y(frame.regional[key]));
      value.text(`Summer ${frame.year} · ${format(frame.regional[key])} ${unit}`);
    });
  });

  const soilChange = difference('soil');
  const soilSummary = `Mean surface soil moisture also shifted by ${d3.format('+,.1f')(soilChange)} kg/m² between the two periods.`;
  const reading = difference('gpp') > 0
    ? 'Gross carbon uptake rose across the two periods. That long-term increase can coexist with lower photosynthesis in individual hot, dry summers. It also leaves open how much carbon the land retained after respiration and other losses.'
    : 'The long-term change in gross carbon uptake combines many influences. The series alone cannot isolate the effect of hot, dry summers or show how much carbon the land retained after respiration and other losses.';
  d3.select('#trend-reading').text(`${soilSummary} ${reading}`);
  return index => updates.forEach(update => update(index));
};
