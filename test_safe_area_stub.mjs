import React from "react";
const host = (name) => function Host(props) {
  return React.createElement(name, props, props?.children);
};
export const SafeAreaProvider = host("SafeAreaProvider");
export const SafeAreaView = host("SafeAreaView");
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
