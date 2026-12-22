// Stand-in view host so the real screens can render under react-test-renderer.
import React from "react";

function host(name) {
  return function Host(props) {
    const { children, ...rest } = props || {};
    const child = typeof children === "function" ? children({ pressed: false }) : children;
    return React.createElement(name, rest, child);
  };
}

export function SectionList({ sections, renderItem, renderSectionHeader, renderSectionFooter, ListHeaderComponent, ListFooterComponent }) {
  const header = typeof ListHeaderComponent === "function" ? React.createElement(ListHeaderComponent) : ListHeaderComponent;
  const footer = typeof ListFooterComponent === "function" ? React.createElement(ListFooterComponent) : ListFooterComponent;
  const body = (sections || []).flatMap((section) => [
    renderSectionHeader ? renderSectionHeader({ section }) : null,
    ...(section.data || []).map((item, index) => renderItem({ item, index, section })),
    renderSectionFooter ? renderSectionFooter({ section }) : null
  ]);
  return React.createElement("SectionList", null, header, body, footer);
}

export function FlatList({ data, renderItem, ListHeaderComponent, ListFooterComponent }) {
  const header = typeof ListHeaderComponent === "function" ? React.createElement(ListHeaderComponent) : ListHeaderComponent;
  const footer = typeof ListFooterComponent === "function" ? React.createElement(ListFooterComponent) : ListFooterComponent;
  return React.createElement("FlatList", null, header, (data || []).map((item, index) => renderItem({ item, index })), footer);
}

export const View = host("View");
export const Text = host("Text");
export const Pressable = host("Pressable");
export const ScrollView = host("ScrollView");
export const TextInput = host("TextInput");
export const Image = host("Image");
export const Switch = host("Switch");
export const ActivityIndicator = host("ActivityIndicator");
export const Modal = host("Modal");
export const Platform = { OS: "ios", Version: 17, select: (options) => options?.ios ?? options?.default, isPad: false };
export const StyleSheet = {
  create: (styles) => styles,
  hairlineWidth: 1,
  absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  flatten: (style) => style
};
export const Dimensions = {
  get: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
  addEventListener: () => ({ remove() {} })
};
export const useWindowDimensions = () => ({ width: 390, height: 844, scale: 2, fontScale: 1 });
export const AppState = { currentState: "active", addEventListener: () => ({ remove() {} }) };
export const Keyboard = { addListener: () => ({ remove() {} }), dismiss() {} };
export const BackHandler = { addEventListener: () => ({ remove() {} }) };
export const InteractionManager = { runAfterInteractions: (fn) => { fn?.(); return { cancel() {} }; } };
export const PanResponder = { create: () => ({ panHandlers: {} }) };
export const Alert = { alert() {} };
export const Linking = { openURL: async () => {}, addEventListener: () => ({ remove() {} }), canOpenURL: async () => false };
export const Share = {
  share: async (opts) => {
    globalThis.__yehsaShareText = opts;
    return { action: "sharedAction" };
  },
  dismissedAction: "dismissedAction",
  sharedAction: "sharedAction"
};
export const Vibration = { vibrate() {} };
export const PermissionsAndroid = { request: async () => "granted", PERMISSIONS: {}, RESULTS: { GRANTED: "granted" } };
export const NativeModules = {};
export const NativeEventEmitter = class { addListener() { return { remove() {} }; } };
export default { Platform, StyleSheet, View, Text };
