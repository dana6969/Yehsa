// Scans one Yehsa pairing code with the back camera. The camera opens only while this is on screen,
// after the person tapped Scan, and the permission is asked for then, not before.
import React, { useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Action, Quiet } from "./ui.js";

export default function QrScan({ onCode, onCancel }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [asked, setAsked] = useState(false);
  const done = useRef(false);

  if (!permission?.granted) {
    const blocked = permission && permission.canAskAgain === false;
    return (
      <View style={styles.box}>
        <Quiet>{blocked
          ? "Camera access is off for Yehsa. Turn it on in Android Settings, Apps, Yehsa, Permissions, or paste their code instead."
          : "Yehsa needs the camera to read their code. It is used only on this screen."}</Quiet>
        {blocked
          ? <Action label="Open Android settings" onPress={() => Linking.openSettings().catch(() => {})} />
          : <Action label={asked ? "Ask again" : "Allow camera"} onPress={() => { setAsked(true); requestPermission(); }} />}
        <Action label="Cancel" tone="quiet" onPress={onCancel} />
      </View>
    );
  }
  return (
    <View style={styles.box}>
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={(result) => {
          if (done.current || !result?.data) return;
          done.current = true;
          // A code that did not read stays on screen with its reason; scanning resumes after a pause.
          Promise.resolve(onCode(String(result.data))).finally(() => setTimeout(() => { done.current = false; }, 1500));
        }}
      />
      <Quiet>Point at the code on their People, Pair screen.</Quiet>
      <Action label="Cancel" tone="quiet" onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, gap: 8 },
  camera: { width: "100%", aspectRatio: 1, maxHeight: 360 }
});
