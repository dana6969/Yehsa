import React, { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { createAdapter } from "./secure_adapter";
import { preferredMode, profileStore, subjectLabels } from "../../symbolic/converse/profile.js";
import { Action, Quiet, colors } from "./ui.js";

const storage = createAdapter("yehsa.companion");

export function useLocalProfile(owner) {
  const [state, setState] = useState(null);
  const id = owner?.recognized ? owner.installId : null;
  useEffect(() => {
    let live = true;
    const store = profileStore(storage, owner);
    if (!store) return;
    function failed() {
      if (live) setState(previous => ({ ...(previous?.id === id ? previous : { id }), error: "Profile storage is unavailable. Changes were not saved." }));
    }
    function publish(value) {
      if (live) setState({ id, value, apply });
    }
    function apply(event) {
      if (live) store.apply(event).then(publish, failed);
    }
    store.read().then(publish, failed);
    return () => { live = false; };
  }, [id]);
  return id && state?.id === id ? state : null;
}

export function LocalProfile({ profile, styles }) {
  if (!profile?.value) return <Quiet>{profile?.error || "Personalization needs a recognized installation."}</Quiet>;
  return <Editor key={profile.id} {...profile} styles={styles} />;
}

function Editor({ value, apply, error, styles }) {
  const [name, setName] = useState(value.name);
  const [user, setUser] = useState(value.user);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setName(value.name); setUser(value.user); }, [value.name, value.user]);
  return (
    <View style={styles.card}>
      <Text style={styles.label}>Your Yehsa</Text>
      <Quiet>These names stay on this phone. Pairing uses your existing keys.</Quiet>
      <TextInput accessibilityLabel="Name your Yehsa" placeholder="Name your Yehsa" placeholderTextColor={colors.muted} style={styles.input} maxLength={28} value={name} onChangeText={setName} />
      <TextInput accessibilityLabel="What to call you" placeholder="What to call you" placeholderTextColor={colors.muted} style={styles.input} maxLength={28} value={user} onChangeText={setUser} />
      <Action label="Save names" onPress={() => apply({ type: "names", name, user })} />
      <Quiet>When you talk about a hard day, how should I start?</Quiet>
      {Object.entries({ask:"Ask or follow learned preferences",listen:"Listen first",plan:"Offer a step first"}).map(([style,label]) =>
        <Action key={style} tone={value.style === style ? "brass" : "quiet"} label={label} onPress={() => apply({ type: "style", style })} />)}
      <Quiet>Learning keeps the last three choices per topic here. Two matching choices in a row set a preference. Pausing keeps the choices but stops learning and using them. Chat history is separate.</Quiet>
      <Action label={value.learning ? "Pause learning" : "Learn from my choices"} onPress={() => apply({type:"learning", enabled:!value.learning})} />
      {Object.entries(value.history).map(([key,row]) =>
        <View key={key}>
          <Quiet>{subjectLabels[key]} · {row.join(" → ")} · Next time, {preferredMode(value,key)}</Quiet>
          <Action label={"Forget " + subjectLabels[key]} tone="quiet" onPress={() => apply({type:"forget",key})} />
        </View>)}
      <Action label={confirm ? "Confirm reset names and preferences" : "Reset names and preferences"} tone="quiet" onPress={() => {
        if (confirm) { apply({type:"reset"}); setName(""); setUser(""); }
        setConfirm(!confirm);
      }} />
      {confirm ? <Action label="Cancel" onPress={() => setConfirm(false)} /> : null}
      {error ? <Quiet>{error}</Quiet> : null}
    </View>
  );
}
