// Public land and hunting units for the Hunt map: the two switches (saved on the phone), the
// colored public land for what is on screen (online, then saved), and the unit outlines (built in
// for some states, downloaded on request for others). Also "what land and unit is this spot?".

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { gmuStorage, huntLayersSupported, publicLandCache, publicLandStorage } from "./hunt_layer_store";
import { PUBLIC_LAND_MIN_ZOOM, landAt, publicLandFillColor, publicLandGeoJson, publicLandNote } from "../../symbolic/hunt/public_land.js";
import { downloadUnits, gmuGeoJson, gmuSource, unitAt } from "../../symbolic/hunt/gmu.js";
import { bundledGmuPacks } from "../../symbolic/hunt/gmu_bundled.js";
import { viewBoxFrom } from "../../symbolic/map_view_box.js";

const KEY = "yehsa.huntLayers.v1";
const EMPTY = { type: "FeatureCollection", features: [] };
const FILL = publicLandFillColor();

export function useHuntLayers({ active = true } = {}) {
  const [publicLandOn, setPublicLandOn] = useState(false);
  const [gmuOn, setGmuOn] = useState(false);
  const [areas, setAreas] = useState([]);
  const [landText, setLandText] = useState("");
  const [landBusy, setLandBusy] = useState(false);
  const [packs, setPacks] = useState([]);
  const [gmuText, setGmuText] = useState("");
  const [gmuBusy, setGmuBusy] = useState("");
  const loaded = useRef(false);
  const view = useRef(null);
  const timer = useRef(null);
  const seq = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => {
      const saved = raw ? JSON.parse(raw) : null;
      if (saved && typeof saved.publicLand === "boolean") setPublicLandOn(saved.publicLand);
      if (saved && typeof saved.gmu === "boolean") setGmuOn(saved.gmu);
    }).catch(() => {}).finally(() => { loaded.current = true; });
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(KEY, JSON.stringify({ publicLand: publicLandOn, gmu: gmuOn })).catch(() => {});
  }, [publicLandOn, gmuOn]);

  // Units: the built-in packs plus any downloaded to this phone. Read once, when first needed.
  const loadPacks = useCallback(async () => {
    const built = await bundledGmuPacks().catch(() => []);
    const saved = [];
    for (const item of await gmuStorage.list().catch(() => [])) {
      const pack = await gmuStorage.get(item.key).catch(() => null);
      if (pack?.units?.length && gmuSource(pack.state)) saved.push(pack);
    }
    const next = [...built, ...saved];
    setPacks(next);
    return next;
  }, []);
  useEffect(() => { if (gmuOn && active && !packs.length) loadPacks(); }, [gmuOn, active, packs.length, loadPacks]);

  const loadLand = useCallback(async (box, zoom) => {
    const mine = ++seq.current;
    setLandBusy(true);
    try {
      const result = await publicLandCache.areasFor(box, { zoom, online: true });
      if (mine !== seq.current) return;
      setAreas(result.areas);
      setLandText(publicLandNote(result));
    } catch {
      if (mine === seq.current) setLandText("Public land could not load.");
    } finally {
      if (mine === seq.current) setLandBusy(false);
    }
  }, []);

  const onView = useCallback((event) => {
    const { width, height } = Dimensions.get("window");
    const next = viewBoxFrom(event, { width, height });
    if (!next) return;
    view.current = next;
    if (!publicLandOn || !active) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (next.zoom < PUBLIC_LAND_MIN_ZOOM) { setLandText("Zoom in to see public land."); return; }
      loadLand(next.box, next.zoom);
    }, 700);
  }, [publicLandOn, active, loadLand]);

  useEffect(() => {
    if (!publicLandOn) { setAreas([]); setLandText(""); return; }
    if (!active) return;
    const v = view.current;
    if (v && v.zoom >= PUBLIC_LAND_MIN_ZOOM) loadLand(v.box, v.zoom);
    else setLandText("Zoom in to see public land.");
  }, [publicLandOn, active, loadLand]);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function download(state) {
    const source = gmuSource(state);
    if (!source || source.mode !== "download") return;
    setGmuBusy(state);
    setGmuText(`Downloading ${source.name} units from ${source.agency}…`);
    const got = await downloadUnits(source);
    setGmuBusy("");
    if (!got.ok) { setGmuText(`Could not download ${source.name} units: ${got.error}.`); return; }
    await gmuStorage.put(source.state, { ...got.pack, usedAt: Date.now() });
    await loadPacks();
    setGmuText(`${source.name}: ${got.pack.units.length} units saved on this phone. They work offline.`);
  }

  async function removeUnits(state) {
    await gmuStorage.remove(state);
    await loadPacks();
    setGmuText("Downloaded units removed from this phone.");
  }

  // Saves public land for the box on screen, for use with no signal.
  async function saveLandHere() {
    const v = view.current;
    if (!v) { setLandText("Pan the map first."); return; }
    setLandBusy(true);
    setLandText("Saving public land for this view…");
    const result = await publicLandCache.saveBox(v.box).catch(() => ({ cells: 0, saved: 0, failed: ["error"] }));
    setLandBusy(false);
    setLandText(result.failed.length && !result.saved
      ? `Could not save public land (${result.failed[0]}).`
      : `Saved public land for ${result.saved} of ${result.cells} map cells. It works offline.`);
    if (v.zoom >= PUBLIC_LAND_MIN_ZOOM) loadLand(v.box, v.zoom);
  }

  // What land and unit hold a spot. Uses only what is already on the phone.
  async function infoAt(point) {
    const list = packs.length ? packs : await loadPacks();
    return { land: publicLandOn ? landAt(areas, point) : null, unit: unitAt(list, point) };
  }

  const have = useMemo(() => new Set(packs.filter((p) => !p.builtAt).map((p) => p.state)), [packs]);
  const landShape = useMemo(() => (publicLandOn && areas.length ? publicLandGeoJson(areas) : EMPTY), [publicLandOn, areas]);
  const gmuShape = useMemo(() => (gmuOn ? gmuGeoJson(packs) : { lines: EMPTY, labels: EMPTY }), [gmuOn, packs]);
  return {
    supported: huntLayersSupported,
    publicLandOn, setPublicLandOn, gmuOn, setGmuOn,
    publicLand: landShape,
    publicLandColor: FILL,
    landText, landBusy,
    gmu: gmuShape,
    gmuText, gmuBusy, downloaded: have,
    download, removeUnits, saveLandHere,
    clearLand: async () => { await publicLandStorage.clear(); setAreas([]); setLandText("Saved public land removed from this phone."); },
    onView, infoAt
  };
}
