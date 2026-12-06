import test from "node:test";
import assert from "node:assert/strict";
import { vendorWaypoint } from "../dist/vendor-waypoints.js";

test("copies the vetted Horde vendor route for a Gold Goal manual", () => {
  const place = vendorWaypoint({ id: 16112, vendorNpc: 999 });
  assert.equal(place.npc, 13476);
  assert.equal(place.command, "/way Dustwallow Marsh 36.5 30.4 Balai Lok'Wein");
});

test("uses the vendor catalog across other tabs, and never assigns a base vendor to a variant", () => {
  const catalog = { 13945: { npc: 8137 }, 14342: undefined, 123: { npc: 99999 } };
  assert.equal(vendorWaypoint({ id: 13945 }, catalog).command, "/way Tanaris 66.6 22.1 Gikkix");
  assert.equal(vendorWaypoint({ id: 13945, bkey: "bonus" }, catalog), null);
  assert.equal(vendorWaypoint({ id: 14342 }, catalog), null);
  assert.deepEqual(vendorWaypoint({ id: 123 }, catalog), { npc: 99999, name: null, zone: null, command: null });
});

test("shows the catalog NPC's actual name without inventing a waypoint", () => {
  assert.deepEqual(vendorWaypoint({ id: 255729 }, { 255729: { npc: 266901 } }), {
    npc: 266901, name: "Pexmit", zone: "Mount Hyjal", command: null
  });
  assert.deepEqual(vendorWaypoint({ id: 1 }, { 1: { npc: 222687 } }), {
    npc: 222687, name: "Quartermaster Valdane", zone: "Feralas", command: null
  });
});
