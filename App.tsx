import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAxionetRuntimeGuarantee } from './src/hooks/useAxionetRuntimeGuarantee';
import YehsaApp from './src/phone/YehsaApp';

export default function App() {
  useAxionetRuntimeGuarantee();
  // Safe-area insets (status bar, navigation bar) for the edge-to-edge Android layout.
  return (
    <SafeAreaProvider>
      <YehsaApp />
    </SafeAreaProvider>
  );
}
