"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "../..", file), "utf8");
const index = JSON.parse(read("assets/search-index.json"));
const script = read("assets/main.js");
const client = { window: { addEventListener() {} }, document: { addEventListener() {} } };
vm.runInNewContext(script.replace('  document.addEventListener("DOMContentLoaded"', '  globalThis.runSearch = runSearch; document.addEventListener("DOMContentLoaded"'), client);

test("mobile coverage uses one Ontario profile and keeps Montreal separate", () => {
  const records = index.listings.filter((item) => item.website.includes("pawznpolish.com/"));
  assert.equal(records.length, 2);
  assert.equal(records.filter((item) => item.provinceCode === "QC").length, 1);
  const mobile = records.find((item) => item.provinceCode === "ON");
  assert.equal(mobile.city, "Hamilton");
  assert.equal(mobile.address, "");
  assert.equal(mobile.lat, null);
  assert.equal(mobile.lng, null);
  const profile = read(mobile.url + "index.html");
  const schema = [...profile.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1])).find((entry) => entry["@type"] === "LocalBusiness");
  assert.deepEqual(schema.areaServed.map((area) => area.name), mobile.serviceAreas);
  for (const key of ["address", "geo", "hasMap", "openingHours", "aggregateRating"]) assert.ok(!(key in schema));
  assert.doesNotMatch(profile, /data-enquiry-event="directions_click"/);
  assert.equal(read("sitemap.xml").split(mobile.url).length - 1, 1);
  assert.equal(mobile.serviceAreas.length, 7);
  for (const name of mobile.serviceAreas) {
    const city = index.cities.find((item) => item.city === name && item.provinceCode === "ON");
    const page = read(city.url + "index.html");
    assert.equal(page.split(`class="listing-title" href="${mobile.url}"`).length - 1, 1, name);
    const search = client.runSearch(index, "", name + ", ON", { serviceSlug: "mobile-dog-grooming" });
    assert.equal(search.results.filter((item) => item.url === mobile.url).length, 1, name);
    assert.equal(client.runSearch(index, "PawznPolish", name).results[0].url, mobile.url);
  }
});

test("coverage needs an opt-in and a matching province, and does not imply physical proximity", () => {
  const mobile = index.listings.find((item) => item.includeServiceAreaCities);
  const cities = ["ON", "QC"].map((provinceCode) => ({ city: "Milton", provinceCode }));
  const search = (item, where) => client.runSearch({ cities, listings: [item] }, "", where).total;
  assert.equal(search(mobile, "Milton, ON"), 1);
  assert.equal(search(mobile, "Milton, QC"), 0);
  assert.equal(search({ ...mobile, includeServiceAreaCities: false }, "Milton, ON"), 0);
  assert.equal(search(mobile, "Milton"), 1);
});
