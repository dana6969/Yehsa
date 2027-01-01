import React from "react";
import { test } from "node:test";
import { create, act } from "react-test-renderer";
import assert from "node:assert/strict";
import "./test_render_setup.mjs";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test("Hunt keeps separate, verified, temporary party pins alongside saved marks", async t => {
  const now = Date.now();
  const members = ["Sam", "Pat", "Expired", "Unverified"].map((name, i) => ({
    name, verified: true, id: "M" + i, boxPublic: "box" + i, signPublic: "sign" + i
  }));
  const contacts = members.map((member, i) => ({
    ...member, verified: i !== 3,
    location: { latitude: 44 + i, longitude: -69, at: now, exp: i === 2 ? now : now + 120000 }
  }));
  let state = { contacts };
  const hunt = {
    roster: { members },
    spots: { marks: [{ kind: "stand", id: "s", name: "Oak", latitude: 44, longitude: -69 }] },
    sightings: { entries: [] }, wind: {}, manual: {}, saved: null
  };
  t.mock.module("./src/phone/online_link.js", { exports: { useOnline: () => ({ state }) } });
  t.mock.module("./src/phone/hunt_state.js", { exports: {
    getHunt: () => hunt, useHunt: () => hunt, setHunt: () => assert.fail("unexpected write")
  } });
  const { useHuntMap } = await import("./src/phone/hunt_map.js");
  let result, box, tree;
  function App({ on }) {
    result = useHuntMap({ on, onFocusBox: b => { box = b; } });
    return result.sheets;
  }
  const screen = on => React.createElement(App, { on });
  const names = () => result.overlay.markers.map(m => m.name);
  await act(async () => { tree = create(screen(true)); });
  t.after(async () => { await act(async () => tree.unmount()); });
  assert.deepEqual(names(), ["Oak", "Sam", "Pat"]);
  assert.equal(result.marks.length, 1);
  assert.equal(result.partyCount, 2);
  await act(async () => result.onMarkPress("hunter-M1"));
  const button = tree.root.findAllByType("Pressable").find(n => n.props.accessibilityLabel === "Show Pat on map");
  assert.ok(button);
  await act(async () => button.props.onPress());
  assert.ok(box.south < 45 && box.north > 45 && box.west < -69 && box.east > -69);
  state = { contacts: [contacts[0], { ...contacts[1], location: null }] };
  await act(async () => tree.update(screen(true)));
  assert.deepEqual(names(), ["Oak", "Sam"]);
  await act(async () => tree.update(screen(false)));
  assert.deepEqual(names(), []);
  await act(async () => tree.update(screen(true)));
  assert.deepEqual(names(), ["Oak", "Sam"]);
});
