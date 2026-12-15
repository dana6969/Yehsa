import React from "react";
const host = (name) => function Host(props) {
  return React.createElement(name, props, props?.children);
};
export const KeyboardProvider = host("KeyboardProvider");
export const KeyboardAvoidingView = host("KeyboardAvoidingView");
export const KeyboardEvents = { addListener: () => ({ remove() {} }) };
export const useWindowDimensions = () => ({ width: 390, height: 844 });
