import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create } from "react-test-renderer";
import { LocalProfile, useLocalProfile } from "./src/phone/LocalProfile.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test("personalization controls persist per installation and reset only after confirmation", async () => {
  let tree, profile;
  function Screen({ id }) {
    profile = useLocalProfile({ recognized: true, installId: id.repeat(32) });
    return React.createElement(LocalProfile, { profile, styles: {} });
  }
  const show = async id => act(async () => {
    const el = React.createElement(Screen,{ id });
    if (tree) tree.update(el);
    else tree = create(el);
  });
  const find = label => tree.root.findAll(node => typeof node.type === "string" && node.props.accessibilityLabel === label)[0];
  const press = label => act(async () => { find(label).props.onPress(); });
  await show("a");
  await act(async () => { find("Name your Yehsa").props.onChangeText("Cedar"); });
  await press("Save names");
  await press("Learn from my choices");
  await press("Listen first");
  assert.equal(profile.value.style,"listen");
  assert.equal(profile.value.learning,true);
  await show("b");
  assert.equal(profile.value.name,"");
  await show("a");
  assert.equal(profile.value.name,"Cedar");
  await press("Reset names and preferences");
  await press("Cancel");
  assert.equal(profile.value.name,"Cedar");
  await press("Reset names and preferences");
  await press("Confirm reset names and preferences");
  assert.equal(profile.value.name,"");
  assert.equal(profile.value.learning,false);
  await act(async () => tree.unmount());
});
