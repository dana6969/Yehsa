import React, { useEffect, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import MapCredit from "./MapCredit.js";
import {
  Camera,
  CircleLayer,
  FillLayer,
  LineLayer,
  MapView,
  MarkerView,
  PointAnnotation,
  RasterLayer,
  RasterSource,
  ShapeSource,
  SymbolLayer
} from "@maplibre/maplibre-react-native";
import { AboutMapLink, ConePill, DragPin, MarkPin } from "./hunt_map_ui.js";
import { DestinationPin } from "./route/RoutePins.js";
import { createCameraController, isUserGesture, nativeStop, touchIsGesture } from "../../symbolic/map_camera.js";

// The maplibre native camera view, used directly (its view config is registered when the library's
// Camera module loads, which the import above guarantees). The library's Camera component moves the map with
// setNativeProps({ stop }), and on the New Architecture that stop is kept and sent again on every
// later clone of the view, so old moves replayed after each GPS tick. Here every move goes through
// createCameraController, which clears the kept stop right after each move. See symbolic/map_camera.js.
const NATIVE_CAMERA = "MLRNCamera";
void Camera;

// glyphs: the loopback URL for the road-name font, when the road layer is on.
function blankStyle(color, glyphs) {
  const style = {
    version: 8,
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": color } }]
  };
  if (glyphs) style.glyphs = glyphs;
  return style;
}

const NOT_TRACK = ["!=", ["get", "c"], "track"];
const IS_TRACK = ["==", ["get", "c"], "track"];

const WORLD = {
  type: "Feature",
  properties: {},
  geometry: { type: "Polygon", coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]] }
};

// Lines and single points from packs, as GeoJSON. Built once per set of shapes, not per render.
export function shapesToGeoJson(shapes) {
  const lines = [];
  const points = [];
  const land = [];
  for (const shape of shapes || []) {
    const coords = (shape.points || []).map((point) => [point.longitude, point.latitude]);
    if (shape.ring && coords.length >= 4) land.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } });
    if (shape.single && coords.length) points.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: coords[0] } });
    else if (coords.length >= 2) lines.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
  }
  return {
    lines: { type: "FeatureCollection", features: lines },
    points: { type: "FeatureCollection", features: points },
    land: { type: "FeatureCollection", features: land }
  };
}

// layers: from symbolic/map_layers.js. focus: { west, south, east, north } to look at when there is no GPS fix.
export default function OfflineMap({
  layers,
  fix,
  follow,
  headingDeg,
  focus,
  focusKey,
  initialCamera,
  onCamera,
  attribution,
  onFail,
  onPress,
  onLongPress,
  overlay,
  onMarkPress,
  onMarkDragEnd,
  onAbout,
  parcels,
  huntLayers = null,
  route = null,
  navOn = false,
  followCourse = false,
  recenterKey = 0,
  northKey = 0,
  onUserPan,
  fill = false
}) {
  const nativeCamera = useRef(null);
  const geo = useMemo(() => shapesToGeoJson(layers?.shapes), [layers?.shapes]);
  const land = layers?.hasLand ? layers.land : null;
  const roads = layers?.roads || null;
  const style = useMemo(() => blankStyle(land ? land.water : "#101611", layers?.glyphs), [land?.water, layers?.glyphs]);

  // One controller owns the camera. It moves only on explicit requests; GPS ticks, road reloads,
  // layer rebuilds and re-renders never move it, and a pan or pinch stops follow until Recenter.
  const controller = useRef(null);
  if (!controller.current) {
    controller.current = createCameraController({
      send: (stop) => nativeCamera.current?.setNativeProps?.({ stop: nativeStop(stop) }),
      clear: () => nativeCamera.current?.setNativeProps?.({ stop: null })
    });
  }
  useEffect(() => () => controller.current?.dispose(), []);
  useEffect(() => {
    controller.current.update({
      fix,
      follow,
      headingDeg,
      followCourse,
      focus,
      focusKey,
      firstFocus: layers?.firstFocus || null,
      hasInitialCamera: Boolean(initialCamera),
      initialZoom: initialCamera?.zoom ?? null,
      route: route ? { box: route.box, fitKey: route.fitKey } : null,
      navOn,
      recenterKey,
      northKey
    });
  });
  const userMoved = () => {
    controller.current.gesture();
    onUserPan?.();
  };
  const touch = useRef(null);

  // The route line and destination pin (regular Map). Built once per route, not per render.
  const routeShape = useMemo(() => {
    const line = route?.line;
    if (!line || line.length < 2) return null;
    return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line.map((p) => [p.longitude, p.latitude]) } };
  }, [route?.line]);
  const center = fix ? [fix.longitude, fix.latitude] : [-69, 45];
  // The first frame only (uncontrolled after that): where the user left the map, or the fix.
  const defaultStop = useMemo(() => nativeStop(initialCamera
    ? { centerCoordinate: initialCamera.center, zoomLevel: initialCamera.zoom, animationDuration: 0 }
    : { centerCoordinate: center, zoomLevel: fix ? 11 : 4, animationDuration: 0 }), []);
  const cameraView = useMemo(() => React.createElement(NATIVE_CAMERA, { ref: nativeCamera, defaultStop }), []);
  const paint = layers?.paint || {};
  const coneShape = useMemo(() => {
    const ring = overlay?.polygon;
    if (!ring || ring.length < 4) return null;
    return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring.map((p) => [p.longitude, p.latitude])] } };
  }, [overlay?.polygon]);
  return (
    <View
      style={fill ? { flex: 1 } : null}
      onTouchStart={(event) => {
        const e = event?.nativeEvent;
        touch.current = { x: e?.pageX, y: e?.pageY, moved: false };
        if (touchIsGesture(touch.current, event)) {
          touch.current.moved = true;
          userMoved();
        }
      }}
      onTouchMove={(event) => {
        if (!touch.current || touch.current.moved) return;
        if (touchIsGesture(touch.current, event)) {
          touch.current.moved = true;
          userMoved();
        }
      }}
      onTouchEnd={() => { touch.current = null; }}
    >
      <MapView
        style={fill ? { flex: 1, minHeight: 150 } : { height: 380 }}
        mapStyle={style}
        logoEnabled={false}
        attributionEnabled={false}
        compassEnabled={false}
        onDidFailLoadingMap={() => onFail?.()}
        onRegionWillChange={(event) => {
          if (isUserGesture(event)) userMoved();
        }}
        onRegionDidChange={(event) => {
          controller.current.region(event);
          onCamera?.(event);
        }}
        onPress={(event) => {
          const coords = event?.geometry?.coordinates || event?.coordinates;
          if (!coords) return;
          onPress?.({ longitude: coords[0], latitude: coords[1] });
        }}
        onLongPress={(event) => {
          const coords = event?.geometry?.coordinates || event?.coordinates;
          if (!coords) return;
          onLongPress?.({ longitude: coords[0], latitude: coords[1] });
        }}
      >
        {cameraView}
        {land ? (
          <ShapeSource id="land" shape={geo.land}>
            <FillLayer id="land-fill" style={{ fillColor: land.land }} />
          </ShapeSource>
        ) : null}
        {(layers?.rasters || []).map((raster) => (
          <RasterSource
            key={`${raster.id}-${raster.template}`}
            id={`src-${raster.id}`}
            tileUrlTemplates={[raster.template]}
            tileSize={raster.tileSize || 256}
            minZoomLevel={raster.minZoom}
            maxZoomLevel={raster.maxZoom}
          >
            <RasterLayer id={`layer-${raster.id}`} sourceID={`src-${raster.id}`} style={{ rasterOpacity: 1, ...paint }} />
          </RasterSource>
        ))}
        {layers?.tint ? (
          <ShapeSource id="tint" shape={WORLD}>
            <FillLayer id="tint-fill" style={{ fillColor: layers.tint.color, fillOpacity: layers.tint.opacity }} />
          </ShapeSource>
        ) : null}
        {roads ? (
          // OpenStreetMap roads from the built-in road graphs, above the terrain and below your marks.
          <ShapeSource id="roads-src" shape={roads.shape}>
            <LineLayer id="roads-casing" filter={NOT_TRACK} minZoomLevel={10} style={roads.specs.casing} />
            <LineLayer id="roads-line" filter={NOT_TRACK} style={roads.specs.line} />
            <LineLayer id="roads-track" filter={IS_TRACK} style={{ ...roads.specs.line, ...roads.specs.track }} />
            <SymbolLayer id="roads-label" minZoomLevel={roads.specs.labelMinZoom} style={roads.specs.label} />
          </ShapeSource>
        ) : null}
        {huntLayers?.publicLand?.features?.length ? (
          // Public land from USGS PAD-US, colored by who manages it. A see-through fill so the
          // terrain shows; the land's name and manager are in words when you tap it.
          <ShapeSource id="public-land" shape={huntLayers.publicLand}>
            <FillLayer id="public-land-fill" style={{ fillColor: huntLayers.publicLandColor, fillOpacity: 0.28 }} />
            <LineLayer id="public-land-edge" style={{ lineColor: huntLayers.publicLandColor, lineWidth: ["interpolate", ["linear"], ["zoom"], 10, 0.6, 15, 1.8], lineOpacity: 0.85 }} />
          </ShapeSource>
        ) : null}
        {parcels?.features?.length ? (
          // Property lines: outlines only, nothing else about the land. Approximate, not a survey.
          <ShapeSource id="parcel-lines" shape={parcels}>
            {/* A wider dark line underneath. Line layers have no halo paint in MapLibre 10.4. */}
            <LineLayer id="parcel-casing" minZoomLevel={12} style={{ lineColor: "#101611", lineWidth: ["interpolate", ["linear"], ["zoom"], 12, 4, 16, 5.6], lineOpacity: 1, lineCap: "round", lineJoin: "round" }} />
            <LineLayer id="parcel-line" minZoomLevel={12} style={{ lineColor: "#ffe56a", lineWidth: ["interpolate", ["linear"], ["zoom"], 12, 1.6, 16, 3.2], lineOpacity: 1, lineCap: "round", lineJoin: "round" }} />
          </ShapeSource>
        ) : null}
        {huntLayers?.gmu?.lines?.features?.length ? (
          // State hunting-unit boundaries, from each state wildlife agency. Labels need the map font.
          <ShapeSource id="gmu-lines" shape={huntLayers.gmu.lines}>
            <LineLayer id="gmu-line" style={{ lineColor: "#f08a5d", lineWidth: ["interpolate", ["linear"], ["zoom"], 6, 1, 12, 2.4], lineOpacity: 0.9, lineDasharray: [4, 2] }} />
          </ShapeSource>
        ) : null}
        {huntLayers?.gmu?.labels?.features?.length && layers?.glyphs ? (
          <ShapeSource id="gmu-labels" shape={huntLayers.gmu.labels}>
            <SymbolLayer id="gmu-label" minZoomLevel={6} style={{ textField: ["get", "label"], textFont: ["Noto Sans Regular"], textSize: 13, textColor: "#f08a5d", textHaloColor: "#101611", textHaloWidth: 1.6, textAllowOverlap: false }} />
          </ShapeSource>
        ) : null}
        <ShapeSource id="overlays" shape={geo.lines}>
          <LineLayer id="overlay-line" style={{ lineColor: land ? land.border : (layers?.rasters?.length ? "#8a2b14" : "#e2b15a"), lineWidth: land ? 1.2 : 2.5, lineOpacity: 0.95 }} />
        </ShapeSource>
        <ShapeSource id="overlay-points" shape={geo.points}>
          <CircleLayer id="overlay-point" style={{ circleRadius: 4, circleColor: "#9a6b1f", circleStrokeWidth: 1, circleStrokeColor: "#ffffff" }} />
        </ShapeSource>
        {coneShape ? (
          <ShapeSource id="scent-cone" shape={coneShape}>
            <FillLayer id="scent-cone-fill" style={{ fillColor: overlay.color, fillOpacity: 0.3 }} />
            <LineLayer id="scent-cone-line" style={{ lineColor: overlay.color, lineWidth: 2, lineOpacity: 0.95 }} />
          </ShapeSource>
        ) : null}
        {huntLayers?.trail?.features?.length ? (
          // Blood trail: the line from the shot site, each point by amount, last blood ringed,
          // and the numbered search pattern when it is shown.
          <ShapeSource id="blood-trail" shape={huntLayers.trail}>
            <LineLayer id="blood-trail-line" filter={["==", ["get", "part"], "trail"]} style={{ lineColor: "#d6453d", lineWidth: 3, lineOpacity: 0.95 }} />
            <LineLayer id="blood-search-line" filter={["==", ["get", "part"], "search"]} style={{ lineColor: "#f2d04b", lineWidth: 2, lineDasharray: [2, 2], lineOpacity: 0.9 }} />
            <CircleLayer id="blood-trail-point" filter={["==", ["get", "part"], "point"]} style={{ circleRadius: ["match", ["get", "amount"], "heavy", 7, "steady", 5, "light", 4, 4], circleColor: ["match", ["get", "kind"], "shot", "#ffffff", "sign", "#8a8f86", "#d6453d"], circleStrokeWidth: ["case", ["get", "last"], 4, 1.5], circleStrokeColor: ["case", ["get", "last"], "#f2d04b", "#141a16"] }} />
            <CircleLayer id="blood-search-point" filter={["==", ["get", "part"], "search-point"]} style={{ circleRadius: 4, circleColor: "#f2d04b", circleStrokeWidth: 1, circleStrokeColor: "#141a16" }} />
            {layers?.glyphs ? <SymbolLayer id="blood-search-n" filter={["==", ["get", "part"], "search-point"]} style={{ textField: ["get", "n"], textFont: ["Noto Sans Regular"], textSize: 12, textOffset: [0, -1.2], textColor: "#f2d04b", textHaloColor: "#101611", textHaloWidth: 1.4 }} /> : null}
          </ShapeSource>
        ) : null}
        {huntLayers?.partyTracks?.features?.length ? (
          <ShapeSource id="party-tracks" shape={huntLayers.partyTracks}>
            <LineLayer id="party-track-line" style={{ lineColor: "#7fb3e0", lineWidth: 3, lineDasharray: [1.5, 1], lineOpacity: 0.95 }} />
          </ShapeSource>
        ) : null}
        {routeShape ? (
          <ShapeSource id="route" shape={routeShape}>
            <LineLayer id="route-casing" style={{ lineColor: "#141a16", lineWidth: 9, lineOpacity: 0.9, lineCap: "round", lineJoin: "round" }} />
            <LineLayer id="route-line" style={{ lineColor: "#e2b15a", lineWidth: 5, lineOpacity: 1, lineCap: "round", lineJoin: "round" }} />
          </ShapeSource>
        ) : null}
        {route?.destination ? (
          <MarkerView coordinate={[route.destination.longitude, route.destination.latitude]} anchor={{ x: 0.5, y: 1 }} allowOverlap>
            <DestinationPin name={route.destination.name} />
          </MarkerView>
        ) : null}
        {fix ? (
          // A ring with a clear middle, so a place name under the dot stays readable.
          <ShapeSource id="me" shape={{ type: "Feature", geometry: { type: "Point", coordinates: center }, properties: {} }}>
            <CircleLayer id="me-dot" style={{ circleRadius: 9, circleColor: "#b7d0a4", circleOpacity: 0.12, circleStrokeWidth: 3, circleStrokeColor: "#141a16" }} />
            <CircleLayer id="me-ring" style={{ circleRadius: 6, circleColor: "#b7d0a4", circleOpacity: 0, circleStrokeWidth: 2, circleStrokeColor: "#b7d0a4" }} />
            <CircleLayer id="me-center" style={{ circleRadius: 2, circleColor: "#141a16" }} />
          </ShapeSource>
        ) : null}
        {(overlay?.markers || []).map((mark) => (mark.id === overlay?.dragId ? (
          // MarkerView cannot be dragged, so the mark being moved is a draggable PointAnnotation.
          // Press and hold, drag, and the new spot is saved on release (with Undo).
          <PointAnnotation
            key={`drag-${mark.id}`}
            id={`drag-${mark.id}`}
            coordinate={[mark.longitude, mark.latitude]}
            anchor={{ x: 0.5, y: 0.5 }}
            draggable
            onDragEnd={(payload) => {
              const coords = payload?.geometry?.coordinates;
              if (!coords) return;
              onMarkDragEnd?.(mark.id, { longitude: coords[0], latitude: coords[1] });
            }}
          >
            <DragPin mark={mark} />
          </PointAnnotation>
        ) : (
          <MarkerView key={mark.id} coordinate={[mark.longitude, mark.latitude]} anchor={{ x: 0.5, y: 0.3 }} allowOverlap>
            <MarkPin mark={mark} onPress={() => onMarkPress?.(mark.id)} />
          </MarkerView>
        )))}
        {overlay?.labelAt ? (
          <MarkerView coordinate={[overlay.labelAt.longitude, overlay.labelAt.latitude]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
            <ConePill text={overlay.label} />
          </MarkerView>
        ) : null}
      </MapView>
      {/* One short link under the map; the full credit is in About this map, said once. */}
      {onAbout ? <AboutMapLink onPress={onAbout} /> : <MapCredit text={attribution || layers?.attribution || ""} empty={layers?.empty === true} />}
    </View>
  );
}
