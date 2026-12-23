# Response times

How fast the live dashboard answers, before and after the speed work of 2026-12-23. All times are in milliseconds, the middle one of several runs, measured in Chrome while signed in.

- Before: version `46d11ca`.
- After: version `61723f1`, the first round of changes.
- Second round: version `d7d4381`, made after that second test.

The network changes from hour to hour: one round trip took 114 ms in the "before" run and 173 ms in the "after" run. So compare the "over the network" columns, the time on top of a small static file. Long answers need more than one round trip, so a slow network still makes them look worse.

## Clicking in the menu

From the click until the new page shows, 5 times each. "Pointed at first" means the mouse was on the link for 200 ms before the click.

| To             | Before | Before, pointed at first | After | After, pointed at first |
| -------------- | -----: | -----------------------: | ----: | ----------------------: |
| GSC properties |    164 |                      163 |   194 |                      30 |
| Users          |    159 |                      157 |   195 |                      12 |
| Audit log      |    176 |                      174 |   229 |                      21 |
| Connections    |    159 |                      147 |   160 |                      20 |
| Overview       |    162 |                      193 |   175 |                      23 |

## Loading a whole page

A reload with files in the browser's cache, 3 times each. "Quiet" is when the last request ended.

| Page         |        | First byte | First paint | Quiet | Requests | Loaded ahead |
| ------------ | ------ | ---------: | ----------: | ----: | -------: | -----------: |
| GSC list     | Before |        175 |         248 | 1,294 |       46 |           25 |
|              | After  |        198 |         256 |   455 |       21 |            0 |
| GSC property | Before |        289 |         416 | 1,022 |       35 |           14 |
|              | After  |        387 |         468 |   784 |       21 |            0 |

## Asking for a page

What a click asks the server for, 8 times each. Sizes are before gzip.

| Page                    | Before | Over the network |   Size | After | Over the network |   Size |
| ----------------------- | -----: | ---------------: | -----: | ----: | ---------------: | -----: |
| Static file             |    114 |                0 |   4 KB |   173 |                0 |   4 KB |
| Overview                |    181 |               67 |  18 KB |   218 |               45 |  18 KB |
| Connections             |    140 |               26 |  12 KB |   208 |               35 |  12 KB |
| GSC list                |    150 |               36 |  12 KB |   207 |               34 |  12 KB |
| GA4 list                |    132 |               18 |  11 KB |   205 |               32 |  11 KB |
| Users                   |    135 |               21 |   9 KB |   194 |               21 |   9 KB |
| Audit log               |    140 |               26 |  27 KB |   225 |               52 |  27 KB |
| GSC property, 28 days   |    238 |              124 |  75 KB |   335 |              162 |  74 KB |
| GSC property, 12 months |    427 |              313 | 219 KB |   619 |              446 | 202 KB |
| GA4 property, 28 days   |    188 |               74 |  26 KB |   263 |               90 |  26 KB |

The first round did not make the Search Console property page faster on the live site. The second one did, in a run where the static file took 119 ms, close to the 114 of the "before" run:

| Page, over the network  | Before | First round | Second round |
| ----------------------- | -----: | ----------: | -----------: |
| GSC property, 28 days   |    124 |         162 |           58 |
| GSC property, 12 months |    313 |         446 |          155 |
| GA4 property, 28 days   |     74 |          90 |           51 |

## First byte of a Search Console property

This is for a reload or a link from outside, where the server also builds the page's HTML. It sends nothing until it has all the numbers. The times are over the network, 9 loads each, and the second round was measured twice in a row.

|                 | First round | Second round | Second round, again |
| --------------- | ----------: | -----------: | ------------------: |
| Sync and access |          39 |           44 |                  31 |
| 28 days         |         148 |          166 |                 104 |
| 3 months        |         300 |          282 |                 229 |
| 12 months       |         367 |          375 |                 309 |

The two runs differ as much as the change itself, so a reload is at best a little faster.

## First round

1. A link loads its page when the mouse, a finger or the keyboard reaches it, and a page loaded ahead is used for 30 seconds at most. Next used to ask the server twice about every link in view. These pages have no static part, so the answers were empty.
2. The top, rising and falling lists of a property come from one query and are sent as one list. It used to be three queries. This helps where there is a period before to compare with. Over 12 months the live property has none.
3. Idle database connections stay open for 10 minutes. They closed after 10 seconds, less than it takes to read a page.

## Second round

1. A property page first reads which days are saved, and everything else waits for that. It fetched one row per day and dataset, 17,000 for six search types over 16 months. It fetches one row per dataset now.
2. Without a period before to compare with, the lists no longer read that period anyway.
3. The number of saved rows is only counted on the sync tab, which shows it.

On a Mac, with a made-up property of 486 days and all six search types:

|           | First round | Second round |
| --------- | ----------: | -----------: |
| 28 days   |       51 ms |        33 ms |
| 3 months  |       67 ms |        50 ms |
| 12 months |       87 ms |        52 ms |

## Not done

A reload of a property still waits for the server to build the HTML of its long tables. Clicks inside the dashboard skip that.

Brotli or zstd in place of gzip would make files smaller still. That is a setting of the web server in front of Almanac, and it mostly helps a first visit, because the browser keeps the files.

## Running it again

Open `/admin` on a desktop-wide window, signed in, and wait until it is quiet. Paste this in the console and leave the tab in front for about two minutes. It only reads pages.

```js
window.speed = (async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const at = (list, part) =>
    Math.round(
      [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * part)],
    );
  const firstOf = async (list) => {
    const html = await (await fetch(list)).text();
    return html.match(new RegExp(`${list}/\\d+`))[0];
  };
  const gsc = await firstOf("/admin/gsc"),
    ga4 = await firstOf("/admin/ga4");
  const pages = {
    "static file": "/icon-192.png",
    overview: "/admin",
    connections: "/admin/connections",
    "GSC list": "/admin/gsc",
    "GA4 list": "/admin/ga4",
    users: "/admin/users",
    "audit log": "/admin/audit-log",
    "GSC property": gsc,
    "GSC property, 12 months": `${gsc}?days=364`,
    "GA4 property": ga4,
  };
  const out = { asked: {}, clicked: {} };
  const headers = { rsc: "1" };
  // Next answers the first ask with a redirect to an address with a checksum. Clicks go there directly.
  for (const [name, path] of Object.entries(pages)) {
    const answer = await fetch(path, {
      headers: name === "static file" ? {} : headers,
      cache: "no-store",
    });
    await answer.arrayBuffer();
    pages[name] = answer.url;
  }
  for (let round = 0; round < 8; round++) {
    for (const [name, url] of Object.entries(pages)) {
      const from = performance.now();
      const answer = await fetch(url, {
        headers: name === "static file" ? {} : headers,
        cache: "no-store",
      });
      const first = performance.now() - from;
      const size = (await answer.arrayBuffer()).byteLength;
      (out.asked[name] ??= []).push([first, performance.now() - from, size]);
    }
  }
  for (let round = 0; round < 10; round++) {
    const point = round > 4; // the last five rounds point at the link first, as a mouse does
    for (const path of [
      "/admin/gsc",
      "/admin/users",
      "/admin/audit-log",
      "/admin/connections",
      "/admin",
    ]) {
      const link = document.querySelector(`nav a[href="${path}"]`);
      if (point) {
        link.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        await wait(200);
      }
      const old = document.querySelector("h1").textContent;
      const from = performance.now();
      link.click();
      while (
        (document.querySelector("h1")?.textContent ?? old) === old &&
        performance.now() - from < 8000
      )
        await wait(4);
      const all = performance.now() - from;
      (out.clicked[`${path}${point ? ", pointed at first" : ""}`] ??= []).push([
        all,
        all,
      ]);
      await wait(600);
    }
  }
  const line = (name, list) =>
    `${name}: first ${at(
      list.map((x) => x[0]),
      0.5,
    )}, all ${at(
      list.map((x) => x[1]),
      0.5,
    )}, best ${at(
      list.map((x) => x[1]),
      0,
    )}, worst ${at(
      list.map((x) => x[1]),
      1,
    )}${list[0][2] ? `, ${Math.round(list[0][2] / 1024)} KB` : ""}`;
  return [
    ...Object.entries(out.asked).map(([name, list]) => line(name, list)),
    ...Object.entries(out.clicked).map(([path, list]) =>
      line(`click ${path}`, list),
    ),
  ];
})();
window.speed.then((lines) => {
  window.speedDone = lines;
  console.table(lines);
});
```

For a whole page: reload it, wait 3 seconds, then paste this.

```js
const page = performance.getEntriesByType("navigation")[0];
const files = performance.getEntriesByType("resource");
console.log({
  first: page.responseStart,
  paint: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
  quiet: Math.max(page.loadEventEnd, ...files.map((file) => file.responseEnd)),
  requests: files.length + 1,
  ahead: files.filter((file) => file.name.includes("_rsc")).length,
});
```

For the first byte of a property, open its page and paste this.

```js
const path = location.pathname;
const views = [
  "/icon-192.png",
  `${path}?view=sync`,
  path,
  `${path}?days=91`,
  `${path}?days=364`,
];
const times = {};
for (let i = 0; i < 9; i++) {
  for (const view of views) {
    const from = performance.now();
    const answer = await fetch(view, { cache: "no-store" });
    (times[view] ??= []).push(performance.now() - from);
    await answer.arrayBuffer();
  }
}
for (const view of views)
  console.log(view, Math.round(times[view].sort((a, b) => a - b)[4]));
```
