# Response times

How fast the live dashboard answers, before and after the speed work of 2026-12-23. All times are in milliseconds, the middle one of several runs, measured in Chrome while signed in.

- Before: version `46d11ca`, measured on 2026-12-23.
- After: filled in once the new version is deployed.

The same test ran several times that afternoon. One round trip to the server took 114 ms in the best runs and about 240 ms in others, with the same code, so a run only counts next to its own "static file" row. The numbers below are from the quietest run.

## Asking for a page

What a click asks the server for, 8 times each. "Over the network" is the time on top of the static file: the server's own work, plus sending the answer.

| Page                    | Before | Over the network | Size before | After | Over the network | Size after |
| ----------------------- | -----: | ---------------: | ----------: | ----: | ---------------: | ---------: |
| Static file             |    114 |                0 |        4 KB |       |                  |            |
| Overview                |    181 |               67 |       18 KB |       |                  |            |
| Connections             |    140 |               26 |       12 KB |       |                  |            |
| GSC list                |    150 |               36 |       12 KB |       |                  |            |
| GA4 list                |    132 |               18 |       11 KB |       |                  |            |
| Users                   |    135 |               21 |        9 KB |       |                  |            |
| Audit log               |    140 |               26 |       27 KB |       |                  |            |
| GSC property, 28 days   |    238 |              124 |       75 KB |       |                  |            |
| GSC property, 12 months |    427 |              313 |      219 KB |       |                  |            |
| GA4 property, 28 days   |    188 |               74 |       26 KB |       |                  |            |

Sizes are before gzip.

## Clicking in the menu

From the click until the new page shows, 5 times each.

| To             | Before | Before, pointed at first | After | After, pointed at first |
| -------------- | -----: | -----------------------: | ----: | ----------------------: |
| GSC properties |    164 |                      163 |       |                         |
| Users          |    159 |                      157 |       |                         |
| Audit log      |    176 |                      174 |       |                         |
| Connections    |    159 |                      147 |       |                         |
| Overview       |    162 |                      193 |       |                         |

"Pointed at first" means the mouse was on the link for 200 ms before the click.

## Loading a whole page

A reload with files in the browser's cache, 3 times each. "Quiet" is when the last request ended.

| Page         |        | First byte | First paint | Quiet | Requests | Loaded ahead |
| ------------ | ------ | ---------: | ----------: | ----: | -------: | -----------: |
| GSC list     | Before |        175 |         248 | 1,294 |       46 |           25 |
|              | After  |            |             |       |          |              |
| GSC property | Before |        289 |         416 | 1,022 |       35 |           14 |
|              | After  |            |             |       |          |              |

## What was slow

1. Most of the time is distance. One round trip costs more than the server's work on every page but the two longest.
2. A Search Console property's page read the same rows three times, for the top, rising and falling lists, then sent the lists separately although they mostly hold the same names.
3. Next asked the server twice about every link in view. These pages have no static part, so the answers were empty: 25 requests on the GSC list, and the click still had to wait for the real page.
4. Database connections closed after 10 idle seconds, less than it takes to read a page, so the next click opened up to 10 new ones.

## What changed

1. One query gives all three lists, sent as one. The property page also asks for its numbers, users and sync runs at the same time.
2. A link loads its page when the mouse, a finger or the keyboard reaches it. A page loaded ahead is used for 30 seconds at most.
3. Idle database connections stay open for 10 minutes.

Measured on a Mac, on a made-up property with 800 days, 1,970 queries and 570 pages:

|                                 |      Before |        After |
| ------------------------------- | ----------: | -----------: |
| 28 days, answer                 |       43 ms |        35 ms |
| 28 days, gzipped                |       58 KB |        25 KB |
| 12 months, answer               |      157 ms |        88 ms |
| 12 months, time in queries      |      556 ms |       144 ms |
| 12 months, gzipped              |       82 KB |        30 KB |
| Overview, after 11 idle seconds | 35 to 49 ms | not measured |

## Not done

Brotli or zstd in place of gzip would make files smaller still. That is a setting of the web server in front of Almanac, and it only helps a first visit much, because the browser keeps the files.

## Running it again

Open `/admin` on a desktop-wide window, signed in, and wait until it is quiet. Paste this in the console and leave the tab in front for about a minute. It only reads pages.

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
    const point = round % 2; // every other round points at the link first, as a mouse does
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
