# A World Warming Unevenly · Team 404

Serve the repository root over HTTP, then open `index.html`. GitHub Pages can serve the project as a static site. For local development, run `python -m http.server 8000` in this directory.

| Section | Entry point | Content and responsibility |
|---|---|---|
| Main story | `index.html` | Yifei’s project entry point. The first two chapters and the region selector appear in a continuous reading sequence. |
| Part 1 | `index.html#part1` | Bill’s income-group and country comparisons. The underlying charts also have standalone pages under `part1/`. |
| Part 2 | `index.html#part2` | Bill’s industrial emissions map and emissions/warming comparison. The underlying charts also have standalone pages under `part2/`. |
| Part 3 | `index.html#part3` | Yifei’s hexagonal selector and Brazil, California, and India stories. Mianzhi’s Yangtze story is under `part3/china/`. Southeast Asia is a preview. |
| Part 4 | Bottom of each Part 3 page, or `part4/index.html` | Mianzhi’s global scenarios. All regional stories mount the shared `part4/experience.html` with the same starting year and pathway. |

The page loads the interactive figures as the reader approaches them. The home charts use snapshots of the same Our World in Data datasets for consumption-based CO₂ per person, national annual CO₂ emissions, and temperature anomalies. The files under `assets/` retain the selected countries and original years. `assets/climate-trace-2024.json` contains the existing 2024 Climate TRACE queries for 150 power and 150 manufacturing sources (CC BY 4.0). Chart notes link the charts to their data sources. The illustrative particles show emissions entering and moving through the air.

The bundles under `part3/` and `part4/` contain the data used by the regional stories and the global projections. Keep large raw NPZ files outside the repository.

## Team workflow

- Coordinate shared entry-point changes through a pull request.
- Keep each chart’s documentation and data together with its section.
- Preview through GitHub Pages or a local HTTP server.
