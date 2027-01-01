import { useLocalProfile } from "./LocalProfile.js";
import { nextQuestion } from "../../symbolic/next_question.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  BackHandler,
  Platform,
  Pressable,
  PanResponder,
  ScrollView,
  StyleSheet,
  Switch,
  Image,
  Text,
  TextInput,
  View,
  InteractionManager
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { KEYBOARD_DEBUG_KEY, KeyboardDebugOverlay, KeyboardFrame, KeyboardHidden, onKeyboardChange, setKeyboardDebug, useBottomInset, useKeyboardDebugOn } from "./keyboard_inset";
import { parseSectionRef } from "../../symbolic/docs/section_ref.js";
import { CONSTITUTION_BOOK_ID } from "../../symbolic/docs/section_answer.js";
import books from "../../symbolic_memory/books_index.json";
import { askField } from "../../symbolic/phone_field.js";
import { expandParaphrase } from "../../symbolic/paraphrase.js";
import { parseQuestion } from "../../symbolic/question_parse.js";
import { routesToSpiritual } from "../../symbolic/spiritual_route.js";
import { loadScriptureIndex } from "./scripture_index";
import { prepareMeaning } from "./meaning_provider";
import { quoteSpiritual } from "../../symbolic/spiritual_quote.js";
import { phoneCorpusMeta, phoneLexical, phoneMedicalSize } from "../../symbolic/phone_corpus.js";
import { courseText, saveSessionWaypoint } from "../../symbolic/phone_land.js";
import {
  applyConnect,
  applyScan,
  attachOwner,
  initialMeshSession,
  meshScreenStatus,
  queueServiceText,
  rememberRadioPeer
} from "../../symbolic/phone_mesh.js";
import { applySatelliteReading } from "../../symbolic/position_adapter.js";
import {
  holdTypedFix,
  initialPosition,
  setConsent,
  shareAttempt,
  statusLabel,
  unlockPosition
} from "../../symbolic/phone_position.js";
import { EXPO_LOCK_ACCURACY_M } from "../../symbolic/position_fix.js";
import { chooseYehsaDevice, connectRemembered, scanWithPlatform, transmitNote } from "./ble_provider.js";
import { bindThisInstall } from "./install_owner.js";
import { readPlatformFix, watchPlatformGps } from "./location_provider.js";
import { openMic, probeVoice, silenceSpeakers, speakProse, stopProse } from "./speech_provider.js";
import {
  recognitionErrorNotice,
  reduceVoiceGesture,
  speakHint,
  submitHeard,
  voiceButtonLabel
} from "../../symbolic/voice_adapter.js";
import HuntHud from "./HuntHud.js";
import { useHuntMap } from "./hunt_map.js";
import { huntFocus } from "../../symbolic/hunt/marks.js";
import PartyScreen, { usePartyTicker } from "./PartyScreen.js";
import { FamilyCardScreen } from "./KitScreen.js";
import { loadHunt } from "./hunt_state.js";
import { Action, DisplayContext, Field, HoldTalk, Prose, Quiet, ScreenHeader, ShellContext, StatusPill, applyTheme, colors, themedStyles } from "./ui.js";
import { approveAction, declineAction, proposeAction, setActionEnabled, undoApproved } from "../../symbolic/action_gate.js";
import { readAssistant } from "../../symbolic/assistant_intent.js";
import {
  buildOutbound,
  deleteModelEntry,
  emptyModelSettings,
  labelModelAnswer,
  missModelOffer,
  packModelSettings,
  previewModelSend,
  rememberModelEntry,
  selectedProvider
} from "../../symbolic/model_link.js";
import { sendToModel } from "./model_client.js";
import { deleteModelKey, readModelKey, saveModelKey } from "./model_secrets.js";
import OfflineChat from "./OfflineChat.js";
import ModelsPane from "./ModelsPane.js";
import BenchScreen from "./BenchScreen.js";
import LearnedPane from "./LearnedPane.js";
import ConverseMemoryScreen from "./ConverseMemoryScreen.js";
import { emptyConverseState, hydrateConverse, prepareTurn, rememberAnswer, serializeConverse } from "../../symbolic/converse/turn.js";
import { AskTimeout, answerClock, checkDeadline, docMayOverride, structureReply, withDeadline } from "../../symbolic/production_ask.js";
import { DIAGNOSTICS_KEY, logDiagnostic } from "../../symbolic/diagnostics.js";
import { AnswerReview, LookupOffer, MISS_OFFER, liveAnswerText } from "./WebLearnCards.js";
import { DocumentResults } from "./DocumentCards.js";
import { documentIntent, documents, questionVector } from "./documents.js";
import { useWebLearn, webLearn } from "./web_learn.js";
import { outboundQuery, queryAllowed } from "../../symbolic/web/sources.js";
import { guessState } from "./radio_data.js";
import PictureGuide, { CorpusHealth } from "./PictureGuide.js";
import pictureManifest from "../../assets/pictures/manifest.json";
import { answerPictures, creditLine, friendlySource, imageHref, pictureSourceName } from "../../symbolic/picture_guide.js";
import { pictureSource } from "../../symbolic/picture_assets.js";
import { Ionicons } from "@expo/vector-icons";
import {
  approveLearned,
  emptyLearned,
  exportLearned,
  learnedShareText,
  markHelpful,
  markNotRight,
  openLearned,
  phraseFromFeedback,
  proposeLearned,
  recordLearnedAnswer,
  recordFeedback,
  recordModelAsk,
  rememberPhrase,
  saveHelpfulAnswer,
  savesAsLearned
} from "../../symbolic/learned_notes.js";
import { domainOf, mergeCompound, newThread, socialTurn, splitCompound, tripResult, voiceReply } from "../../symbolic/yehsa_voice.js";
import { answerWeatherQuestion, weatherIntent } from "./weather_ask.js";
import { getHunt } from "./hunt_state.js";
import { runAskChain } from "../../symbolic/ask_tools.js";
import { capabilitySummary, continueUtterance, isCapabilityQuestion, isFeedbackEligible, sourceChips } from "../../symbolic/chat_turn.js";
import { isLibraryQuestion, libraryAnswer } from "../../symbolic/library_answer.js";
import { loadAtpPack } from "./atp_pack.js";
import LandscapeMap from "./LandscapeMap.js";
import MapLayersSection from "./MapLayersSection.js";
import { useMapExtras } from "./map_extras.js";
import { useRoute } from "./route/useRoute.js";
import { routeIntent, routeIntentReply } from "../../symbolic/routing/route_intent.js";
import { preRoute, preRouteSkips } from "../../symbolic/intent/action_first.js";
import { docSearchNotice, documentQuery } from "../../symbolic/docs/doc_find.js";
import { SourcesFold, followUps } from "./parts/AskTidy.js";
import { NavBanner, RouteCard, RouteResults, RouteSearchBar, StepsSheet } from "./route/RoutePanel.js";
import { routeMapView } from "./route/route_view.js";
import {
  elevationNear,
  emptyPackStore,
  nearestWater,
  packShapes
} from "../../symbolic/map_packs.js";
import OfflineMap from "./OfflineMap";
import { startTileServer } from "./tile_server";
import MapPacksSheet from "./MapPacksSheet";
import useAreas from "./useAreas";
import usePackDownloads from "./usePackDownloads";
import { usePersistedPackStore } from "./map_pack_manager";
import { elevationFromAreas } from "./area_elevation";
import { mapAbout, mapLayers } from "../../symbolic/map_layers.js";
import { initialHost, mapViewKey, nextHost, rememberCamera, shouldMountMap } from "../../symbolic/map_host.js";
import { pinFix, recenterState } from "../../symbolic/map_camera.js";
import { mapWatchesGps, requestLocation, turnLocationOff } from "../../symbolic/location_setting.js";
import { confirmLocation } from "./location_prompt.js";
import MapRail from "./MapRail.js";
import PeerChat from "./PeerChat.js";
import LibraryScreen from "./LibraryScreen.js";
import { mapFreshness, nextSheetFraction } from "../../symbolic/map_chrome.js";
import PeerSecurity from "./PeerSecurity.js";
import FullBackupScreen from "./FullBackupScreen.js";
import EmergencyScreen from "./EmergencyScreen.js";
import ReaderScreen from "./ReaderScreen.js";
import { onLibraryRequest, openReader } from "./reader_store.js";
import { libraryEntriesNow, loadBook } from "./library_source.js";
import { pendingLine } from "../../symbolic/library/book_request.js";
import { libraryAnswer as bookAnswer } from "../../symbolic/library/library_answer.js";
import { relationAnswer, relationClarify } from "../../symbolic/reasoning/relation.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";
import { probePlan } from "../../symbolic/reason/plan.js";
import { probeSaysNone, singleSourceReads } from "../../symbolic/reason/reason.js";
import { isExactRef } from "../../symbolic/library/exact_ref.js";
import { compareAnswer } from "../../symbolic/reasoning/compare_sources.js";
import { reasonedAnswer, synthesize } from "../../symbolic/reasoning/doc_reasoner.js";
import { allSources, docSource, loadCompareSources, savedDocs } from "./reasoning_sources.js";
import { libraryPassages } from "./grounded_provider.js";
import { noteInteraction, wireIndexGate } from "./index_gate.js";
import { useLibraryPassagesSetting } from "./library_passages_setting.js";
import { REASONING_SETTING_LABEL, reasoningAcrossBooksOn, useReasoningSetting } from "./reasoning_setting.js";
import LibraryPassages from "./parts/LibraryPassages.js";
import { reasonMessage, reasonOnPhone } from "./reason_provider.js";
import { BackLayers, useBackLayer } from "./back_layers.js";
import { SETTINGS_CATEGORIES, TABS, destinationActions, settingsActions, backAction, backLabel, createBackLayers, initialNav, navReduce, topScreen } from "./nav_model.js";
import FieldPane from "./FieldPane.js";
import MorePane from "./MorePane.js";
import { BooksPane, DownloadArea, HotspotGuide, SatSosGuide, TrustScreen } from "./screens_index.js";
import { BuildScreen, DiagnosticsScreen, LicensesScreen, StorageScreen } from "./SettingsScreens.js";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CommandSheet from "./CommandSheet.js";
import DownloadedBooksPane from "./DownloadedBooksPane.js";
import Onboarding, { ONBOARDED_KEY } from "./Onboarding.js";
import { TRUST_EVAL, TRUST_LINES } from "./trust_copy.js";
import { DISPLAY_KEY, DISPLAY_MODES, NIGHT_TINTS, defaultDisplay, openDisplay, packDisplay, setMode, themeKeyFor } from "./display_model.js";
import {
  applyGpsSample,
  gpsStatusLabel,
  grantGpsConsent,
  initialGpsMap,
  markSignalLost,
  noteUserPan,
  recenterOnMe,
  revokeGpsConsent,
  startNavigation
} from "../../symbolic/gps_map.js";

const webPointer = Platform.OS === "web" ? { cursor: "pointer" } : null;



export default function YehsaApp() {
  const [nav, setNav] = useState(initialNav);
  // Edge-to-edge Android: the status bar and the system navigation bar overlay the app. Every
  // screen, overlay and the tab bar sit inside these insets, so nothing draws under them.
  const insets = useSafeAreaInsets();
  // The root already pads for the system nav. While the keyboard is open that inset is covered,
  // so leaving it on lifts the composer by a second gap.
  const bottomInset = useBottomInset(insets.bottom);
  const rootRef = useRef(null);
  const [display, setDisplay] = useState(defaultDisplay);
  const [onboarding, setOnboarding] = useState(false);
  const [huntRequest, setHuntRequest] = useState(0);
  const [windRequest, setWindRequest] = useState(0);
  const [routeRequest, setRouteRequest] = useState(null);
  const [partyRequest, setPartyRequest] = useState(0);
  // The theme is applied before any child renders, so colors.* and
  // themedStyles() lookups all follow the saved display mode.
  const themeKey = themeKeyFor(display);
  applyTheme(themeKey);
  const navRef = useRef(nav);
  navRef.current = nav;
  const layers = useMemo(() => createBackLayers(), []);
  const [pendingAsk, setPendingAsk] = useState(null);
  const tab = nav.tab;
  const screen = topScreen(nav);
  const visible = screen || tab;
  // R6: full-screen map hides the tabs; SOS stays on the map as a small button.
  const [mapFull, setMapFull] = useState(false);
  const fullMap = mapFull && visible === "map";
  useEffect(() => {
    if (visible !== "map") setMapFull(false);
  }, [visible]);
  function go(action) {
    setNav((current) => navReduce(current, action));
  }
  function setTab(id) {
    go({ type: "tab", tab: id });
  }
  function openScreen(id) {
    go({ type: "push", screen: id });
  }
  function popScreen() {
    go({ type: "pop" });
  }
  const back = backLabel(nav, TABS);

  useEffect(() => {
    // Android back: the emergency overlay closes first, then an open sheet or
    // subview, then the screen stack, then a non-home tab returns to Ask.
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      const current = navRef.current;
      if (!current.sos && !current.command && current.stack.length === 0 && layers.run()) return true;
      const next = backAction(current);
      if (next.handled) setNav(next.state);
      return next.handled;
    });
    return () => subscription?.remove?.();
  }, [layers]);
  const [position, setPosition] = useState(initialPosition);
  const [waypoints, setWaypoints] = useState([]);
  const [track, setTrack] = useState([]);
  const [mapTap, setMapTap] = useState(null);
  const [peopleChat, setPeopleChat] = useState(false);
  const [askSummary, setAskSummary] = useState(null);
  const [layersRequest, setLayersRequest] = useState(0);
  const [fieldRequest, setFieldRequest] = useState(null);
  const [scanRequest, setScanRequest] = useState(0);
  // Settings > Connectivity: open People on its contact list (Online and Nearby switches) or on Pair.
  const [peopleViewRequest, setPeopleViewRequest] = useState(null);
  const [mapPacks, setMapPacks] = usePersistedPackStore();
  const [actions, setActions] = useState(null);
  const [models, setModels] = useState(emptyModelSettings);
  const [learned, setLearned] = useState(emptyLearned);
  const [converse, setConverse] = useState(emptyConverseState);
  const [owner, setOwner] = useState(null);
  const profile = useLocalProfile(owner);
  const [mesh, setMesh] = useState(initialMeshSession);
  useEffect(() => { loadHunt(); }, []);
  const partyRoster = usePartyTicker({ position });
  const [modelTestNote, setModelTestNote] = useState("A connection test sends only the word ready, and only after Approve test.");

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem("yehsa.model.public.v1").then((raw) => {
      if (!live || !raw) return;
      const packed = packModelSettings(JSON.parse(raw));
      setModels(packed);
      return Promise.all(packed.providers.map(async (provider) => {
        if (provider.needsKey === false) return provider;
        const saved = await readModelKey(provider.id);
        return { ...provider, keySaved: Boolean(saved) };
      })).then((providers) => {
        if (live) setModels({ ...packed, providers });
      });
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function storeLearned(next) {
    const stamped = { ...next, deviceId: owner?.installId || next?.deviceId || null };
    setLearned(stamped);
    AsyncStorage.setItem("yehsa.learned.v1", exportLearned(stamped)).catch(() => {});
  }

  function storeConverse(next) {
    setConverse(next);
    AsyncStorage.setItem("yehsa.converse.v1", serializeConverse(next)).catch(() => {});
  }

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem("yehsa.converse.v1").then((raw) => {
      if (!live || !raw) return;
      setConverse(hydrateConverse(raw));
    }).catch(() => {});
    AsyncStorage.getItem("yehsa.learned.v1").then((raw) => {
      if (!live || !raw) return;
      const opened = openLearned(JSON.parse(raw), owner?.installId || null);
      setLearned(opened);
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, [owner?.installId]);

  function storeModels(next) {
    const packed = packModelSettings(next);
    setModels(packed);
    AsyncStorage.setItem("yehsa.model.public.v1", JSON.stringify(packed)).catch(() => {});
  }

  useEffect(() => {
    let live = true;
    bindThisInstall().then((bound) => {
      if (!live) return;
      setOwner(bound);
      setMesh((current) => attachOwner(current, bound));
    }).catch(() => {
      if (!live) return;
      const failed = { recognized: false, reason: "no phone identity; access refused", source: null, exterior: "deny" };
      setOwner(failed);
      setMesh((current) => attachOwner(current, failed));
    });
    return () => {
      live = false;
    };
  }, []);

  const session = useMemo(() => ({
    consent: position.consent === true,
    fix: position.status === "locked" ? position.fix : null,
    waypoints
  }), [position, waypoints]);

  function changeConsent(value) {
    const next = setConsent(position, value);
    setPosition(next);
    if (!next.consent) {
      setWaypoints([]);
      setTrack([]);
    }
  }

  const stackOpen = (id) => (nav.stack.includes(id) ? true : false);
  const chipVisible = !screen && tab !== "ask" && tab !== "map" && !(tab === "people" && peopleChat);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(DISPLAY_KEY).then((raw) => {
      if (live && raw) setDisplay(openDisplay(raw));
    }).catch(() => {});
    AsyncStorage.getItem(ONBOARDED_KEY).then((raw) => {
      if (live && raw !== "done") setOnboarding(true);
    }).catch(() => {});
    AsyncStorage.getItem(KEYBOARD_DEBUG_KEY).then((raw) => {
      if (live && raw === "on") setKeyboardDebug(true);
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function storeDisplay(next) {
    const opened = openDisplay(next);
    setDisplay(opened);
    AsyncStorage.setItem(DISPLAY_KEY, packDisplay(opened)).catch(() => {});
  }

  function finishOnboarding() {
    setOnboarding(false);
    AsyncStorage.setItem(ONBOARDED_KEY, "done").catch(() => {});
  }

  function goDestination(destination) {
    go({ type: "closeCommand" });
    for (const action of destinationActions(destination)) go(action);
    if (destination.id === "layers" || destination.request === "layers") setLayersRequest(Date.now());
    if (destination.id === "hunt") setHuntRequest(Date.now());
    if (destination.id === "scan" || destination.request === "scan") setScanRequest(Date.now());
    if (destination.request === "messages") setPeopleViewRequest({id:Date.now(),view:"list"});
    if (destination.request === "pair") setPeopleViewRequest({id:Date.now(),view:"pair"});
    if (destination.tile) setFieldRequest({ id: Date.now(), tile: destination.tile });
  }

  // Settings rows: a screen, a tab (with a Field tool or a tab sheet), or SOS.
  function openSettingsItem(item) {
    for (const action of settingsActions(item)) go(action);
    const target = item?.go || {};
    if (target.tile) setFieldRequest({ id: Date.now(), tile: target.tile });
    if (target.request === "layers") setLayersRequest(Date.now());
    if (target.request === "scan") setScanRequest(Date.now());
    if (target.request === "messages") setPeopleViewRequest({ id: Date.now(), view: "list" });
    if (target.request === "pair") setPeopleViewRequest({ id: Date.now(), view: "pair" });
  }

  function openFieldLibrary() {
    setTab("library");
  }

  // The reader's "Library" closes the book and opens Field > Library (one Library, not two lists).
  useEffect(() => onLibraryRequest(openFieldLibrary), []);
  // Background meaning indexing waits while the phone is in use (touch, keyboard), in the
  // background, and (by default) off the charger. See index_gate.js.
  useEffect(() => wireIndexGate(), []);

  function askFromAnywhere(text) {
    go({ type: "closeCommand" });
    setTab("ask");
    setPendingAsk({ id: Date.now(), text });
  }

  function sendMeshSos(message) {
    const queued = queueServiceText(mesh, message.text);
    setMesh(queued.session);
    if (!queued.ok) return queued.reason || "The SOS was not kept.";
    if (queued.session.link?.primary?.radio === true) {
      transmitNote(queued.item.text, queued.session.link.primary).catch(() => {});
      return "Sent to the held link where the peer accepts notes, and kept on this phone.";
    }
    return "No link is held, so the SOS is kept on this phone and goes out when a link is up.";
  }

  const shell = useMemo(() => ({
    openMore: () => go({ type: "push", screen: "more" }),
    openSearch: () => go({ type: "openCommand" }),
    modes: DISPLAY_MODES,
    mode: display.mode,
    setMode: (id) => storeDisplay(setMode(display, id))
  }), [display]);

  function pane(id) {
    const on = visible === id;
    return {
      style: [styles.pane, !on && styles.hidden],
      pointerEvents: on ? "auto" : "none",
      accessibilityElementsHidden: !on,
      importantForAccessibility: on ? "auto" : "no-hide-descendants"
    };
  }

  return (
    <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
    <BackLayers.Provider value={layers}>
    <DisplayContext.Provider value={display}>
    <ShellContext.Provider value={shell}>
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: bottomInset, paddingLeft: insets.left, paddingRight: insets.right }]} ref={rootRef} collapsable={false} onTouchStart={noteInteraction} onTouchEnd={noteInteraction}>
      <StatusBar style={themeKey === "sunlight" ? "dark" : "light"} />
      {/* R12: everything sits right on the system keyboard through react-native-keyboard-controller
          (KeyboardFrame is its avoiding view); every text box is inside this frame. */}
      <KeyboardFrame root={rootRef} style={styles.keyboardFrame}>
      <View style={styles.column}>
      <View style={styles.body}>
        <View {...pane("ask")}>
          <AskPane
            profile={profile}
            openProfile={() => openScreen("memory")}
            onOpenCommand={() => go({ type: "openCommand" })}
            onGo={(target) => {
              if (target && typeof target === "object") {
                if (target.sos) { go({ type: "openSos" }); return; }
                if (target.screen) openScreen(target.screen);
                if (target.tab) setTab(target.tab);
                if (target.tile) { setTab(target.tab || "field"); setFieldRequest({ id: Date.now(), tile: target.tile }); }
                if (target.request === "layers") { setTab("map"); setLayersRequest(Date.now()); }
                if (target.request === "hunt") { setTab("map"); setHuntRequest(Date.now()); }
                if (target.request === "pair") { setTab("people"); setPeopleViewRequest({ id: Date.now(), view: "pair" }); }
                if (target.request === "messages") { setTab("people"); setPeopleViewRequest({ id: Date.now(), view: "list" }); }
                if (target.request === "party") { setTab("people"); setPartyRequest(Date.now()); }
                return;
              }
              setTab("field");
              setFieldRequest({ id: Date.now(), tile: target });
            }}
            onRoute={(intent) => { setTab("map"); setRouteRequest({ id: Date.now(), query: intent.destination, profile: intent.profile }); }}
            session={session}
            owner={owner}
            active={visible === "ask"}
            screen={visible}
            pendingAsk={pendingAsk}
            position={position}
            setPosition={setPosition}
            waypoints={waypoints}
            setWaypoints={setWaypoints}
            setMesh={setMesh}
            mapTap={mapTap}
            mapPacks={mapPacks}
            models={models}
            setModels={storeModels}
            ownerId={owner?.installId || null}
            learned={learned}
            setLearned={storeLearned}
            converse={converse}
            setConverse={storeConverse}
            onActions={setActions}
            onSummary={setAskSummary}
          />
        </View>
        <View {...pane("map")}>
          <LandPane
            sharingPosition={!!partyRoster?.session && !partyRoster.session.stopped}
            active={visible === "map"}
            fullScreen={fullMap}
            onFullScreen={setMapFull}
            onSos={() => go({ type: "openSos" })}
            position={position}
            setPosition={setPosition}
            onConsent={changeConsent}
            waypoints={waypoints}
            track={track}
            onMapTap={setMapTap}
            mapPacks={mapPacks}
            setMapPacks={setMapPacks}
            layersRequest={layersRequest}
            huntRequest={huntRequest}
            windRequest={windRequest}
            routeRequest={routeRequest}
            display={display}
            onDisplay={storeDisplay}
            onParty={() => { setTab("people"); setPartyRequest(Date.now()); }}
            onBefore={() => { setTab("field"); setFieldRequest({ id: Date.now(), tile: "before" }); }}
            onOpenTool={(tile) => { setTab("field"); setFieldRequest({ id: Date.now(), tile }); }}
            onLogSighting={(prefill) => { setTab("field"); setFieldRequest({ id: Date.now(), tile: "sightings", prefill }); }}
          />
        </View>
        <View {...pane("field")}>
          <FieldPane
            position={position}
            mapPacks={mapPacks}
            waypoints={waypoints}
            onEmergency={() => go({ type: "openSos" })}
            openRequest={fieldRequest}
            onOpenLayers={() => { setTab("map"); setLayersRequest(Date.now()); }}
            onOpenMap={(which) => { setTab("map"); if (which === "layers") setLayersRequest(Date.now()); }}
            onOpenHunt={() => { setTab("map"); setHuntRequest(Date.now()); }}
            onOpenPeople={() => { setTab("people"); setPeopleViewRequest({ id: Date.now(), view: "list" }); }}
            onOpenScan={() => { setTab("people"); setPeopleViewRequest({ id: Date.now(), view: "connection" }); }}
            onOpenWind={() => { setTab("map"); setHuntRequest(Date.now()); setWindRequest(Date.now()); }}
            onOpenScreen={(id) => (id === "people" ? setTab("people") : openScreen(id))}
            onAsk={askFromAnywhere}
          />
        </View>
        <View {...pane("people")}>
          <PeoplePane
            mesh={mesh}
            setMesh={setMesh}
            owner={owner}
            position={position}
            onChatView={setPeopleChat}
            scanRequest={scanRequest}
            partyRequest={partyRequest}
            viewRequest={peopleViewRequest}
          />
        </View>
        <View {...pane("library")}>
          <LibraryScreen onOpenScreen={openScreen} onAsk={askFromAnywhere} />
        </View>
        {stackOpen("more") ? (
          <View {...pane("more")}>
            <MorePane onOpen={openSettingsItem} onBack={popScreen} backLabel={back} categories={SETTINGS_CATEGORIES} />
          </View>
        ) : null}
        {stackOpen("location") ? (
          <View {...pane("location")}>
            <PositionPane position={position} setPosition={setPosition} onConsent={changeConsent} onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("actions") ? (
          <View {...pane("actions")}>
            <ScrollView contentContainerStyle={styles.scroll}>
              <ScreenHeader title="What I may do" lead="Choose what I may ask to do. I still wait for Approve." onBack={popScreen} backLabel={back} />
            {(actions?.settings ? Object.keys(actions.settings) : []).map((type) => (
              <View key={type} style={styles.switchRow}>
                <Text style={styles.switchLabel}>{friendlySource(type)}</Text>
                <Switch
                  accessibilityLabel={`${type} ${actions.settings[type] ? "on" : "off"}`}
                  value={actions.settings[type] === true}
                  onValueChange={() => actions.toggle(type)}
                />
              </View>
            ))}
          </ScrollView>
          </View>
        ) : null}
        {stackOpen("did") ? (
          <View {...pane("did")}>
            <ScrollView contentContainerStyle={styles.scroll}>
              <ScreenHeader title="What Yehsa did" lead="Actions you approved, newest last, with Undo where it can." onBack={popScreen} backLabel={back} />
            {(actions?.log || []).filter((item) => item.status === "approved").length === 0 ? <Quiet>Nothing approved yet. Approved actions show here with Undo.</Quiet> : null}
            {(actions?.log || []).filter((item) => item.status === "approved").map((item) => (
              <View key={`${item.id}-${item.at || item.status}`} style={styles.card}>
                <Text style={styles.bubbleText}>{friendlySource(item.type)}</Text>
                {item.undo && item.undone !== true ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Undo" onPress={() => actions.undo(item.id)}>
                    <Text style={styles.undoLink}>Undo</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            </ScrollView>
          </View>
        ) : null}
        {stackOpen("display") ? (
          <View {...pane("display")}>
            <DisplayPane display={display} onChange={storeDisplay} onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("privacy") ? (
          <View {...pane("privacy")}>
            <ScrollView contentContainerStyle={styles.scroll}>
              <ScreenHeader title="Privacy" lead="Nothing leaves the phone unless you approve it." onBack={popScreen} backLabel={back} />
              <Prose>Questions, answers, learned notes, waypoints, and chats are kept on this phone.</Prose>
              <Quiet>Location stays off until you turn it on, and sharing it is a separate step each time.</Quiet>
              <Quiet>The radio scans only when you tap Scan. People chats are encrypted between paired phones.</Quiet>
              <Quiet>A model is off by default. If you connect one, Yehsa shows what would be sent and waits for Approve.</Quiet>
              <Quiet>Map packs and elevation download only after you approve them.</Quiet>
              <Quiet>No account, no ads, and no analytics.</Quiet>
            </ScrollView>
          </View>
        ) : null}
        {stackOpen("helpers") ? (
          <View {...pane("helpers")}>
            <HelpersPane
              position={position}
              onConsent={changeConsent}
              models={models}
              onOpen={openScreen}
              onBack={popScreen}
              backLabel={back}
            />
          </View>
        ) : null}
        {stackOpen("family") ? (
          <View {...pane("family")}>
            <FamilyCardScreen onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("keys") ? (
          <View {...pane("keys")}>
            <ScrollView contentContainerStyle={styles.scroll}>
              <ScreenHeader title="Chat keys" lead="The keys that keep People chats private." onBack={popScreen} backLabel={back} />
              <PeerSecurity />
            </ScrollView>
          </View>
        ) : null}
        {stackOpen("transfer") ? (
          <View {...pane("transfer")}>
            <FullBackupScreen
              onBack={popScreen}
              backLabel={back}
              onRestored={() => {
                AsyncStorage.getItem("yehsa.learned.v1").then((raw) => {
                  if (!raw) return;
                  setLearned(openLearned(JSON.parse(raw), owner?.installId || null));
                }).catch(() => {});
                AsyncStorage.getItem("yehsa.converse.v1").then((raw) => {
                  if (raw) setConverse(hydrateConverse(raw));
                }).catch(() => {});
              }}
            />
          </View>
        ) : null}
        {stackOpen("imports") ? (
          <View {...pane("imports")}>
            <BooksPane title="Import books" lead="Add EPUB or TXT books, or open a Kiwix ZIM file, from this phone. They show up in Field, Library." onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("storage") ? (
          <View {...pane("storage")}>
            <StorageScreen
              onBack={popScreen}
              backLabel={back}
              mapPacks={mapPacks}
              learned={learned}
              onOpenScreen={openScreen}
              onOpenMapPacks={() => { setTab("map"); setLayersRequest(Date.now()); }}
              onOpenLibrary={openFieldLibrary}
            />
          </View>
        ) : null}
        {stackOpen("build") ? (
          <View {...pane("build")}>
            <BuildScreen onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("licenses") ? (
          <View {...pane("licenses")}>
            <LicensesScreen onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("downloads") ? (
          <View {...pane("downloads")}>
            <DownloadedBooksPane onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("trust") ? (
          <View {...pane("trust")}>
            <TrustScreen onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("satsos") ? (
          <View {...pane("satsos")}>
            <SatSosGuide onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("hotspot") ? (
          <View {...pane("hotspot")}>
            <HotspotGuide onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("about") ? (
          <View {...pane("about")}>
            <ScrollView contentContainerStyle={styles.scroll}>
              <ScreenHeader title="About" lead="The trust pledge, the test results, and what stays on this phone." onBack={popScreen} backLabel={back} />
              <View style={styles.trust} accessibilityLabel="Trust">
                <Text style={styles.trustKicker}>TRUST</Text>
                <Text style={styles.trustBadge}>{TRUST_EVAL.badge}</Text>
                <Text style={styles.trustTitle}>A pledge, not a login</Text>
                {TRUST_LINES.map((line) => <Text key={line} style={styles.trustLine}>{`•  ${line}`}</Text>)}
                <Quiet>{TRUST_EVAL.summary}</Quiet>
              </View>
              <Quiet>{`${books.passages.length} field passages from ${(books.sources || []).length || "several"} packaged sources, plus the books and manuals in Field, Library.`}</Quiet>
              <Quiet>Yehsa answers from the notes on this phone. A model, a map pack, and GPS each stay off until you ask. A picture is not a safe identification. Nothing is shared unless you use a separate share action. Packaged dictionary: {phoneCorpusMeta.headwords} headwords and {phoneCorpusMeta.medicalNames} medical names. {phoneCorpusMeta.honest} This install is bound to this device. Exterior access is denied.</Quiet>
              <DeveloperRow onOpen={openScreen} />
            </ScrollView>
          </View>
        ) : null}
        {stackOpen("bench") ? (
          <View {...pane("bench")}>
            <BenchScreen onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("memory") ? (
          <View {...pane("memory")}>
            <ConverseMemoryScreen profile={profile} state={converse} onChange={storeConverse} onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        {stackOpen("diagnostics") ? (
          <View {...pane("diagnostics")}>
            <DiagnosticsScreen onBack={popScreen} backLabel={back} />
          </View>
        ) : null}
        <View {...pane("offlinechat")}>
          {visible === "offlinechat" && <OfflineChat store={learned} onBack={popScreen} backLabel={back} />}
        </View>
        <View {...pane("models")}>
          <ModelsPane
            onOffline={() => openScreen("offlinechat")}
            onBack={popScreen}
            backLabel={back}
            settings={models}
            onChange={storeModels}
            testNote={modelTestNote}
            onSaveKey={async (id, key) => {
              const saved = await saveModelKey(id, key);
              if (saved.ok) {
                storeModels({
                  ...models,
                  providers: models.providers.map((item) => item.id === id ? { ...item, keySaved: true } : item)
                });
              }
              return saved;
            }}
            onDeleteProvider={async (id) => {
              await deleteModelKey(id);
              storeModels({
                ...models,
                selectedId: models.selectedId === id ? null : models.selectedId,
                providers: models.providers.filter((item) => item.id !== id)
              });
            }}
            onTest={async (provider) => {
              const outbound = buildOutbound({ question: "Reply with the word ready." });
              const apiKey = provider.needsKey === false ? "" : await readModelKey(provider.id);
              const result = await sendToModel({
                provider,
                apiKey,
                outbound,
                approved: true,
                fetchImpl: globalThis.fetch
              });
              setModelTestNote(result.ok
                ? `${provider.name} answered the test, so the connection works.`
                : result.reason);
            }}
          />
        </View>
        <View {...pane("learned")}>
          <LearnedPane
            onBack={popScreen}
            backLabel={back}
            onOpenDid={() => openScreen("did")}
            onOpenLibrary={openFieldLibrary}
            store={learned}
            deviceId={owner?.installId || null}
            onChange={storeLearned}
            onShare={(note) => {
              const queued = queueServiceText(mesh, learnedShareText(note));
              setMesh(queued.session);
              return queued.ok
                ? "Held on this phone for the mesh. It was not uploaded, and position was not included."
                : (queued.reason || "The note was not queued.");
            }}
          />
        </View>
        {onboarding ? <Onboarding onDone={finishOnboarding} /> : null}
      </View>
      {chipVisible && !onboarding && !fullMap ? (
        <KeyboardHidden>
          <AskChip summary={askSummary} onPress={() => (askSummary?.pending ? setTab("ask") : go({ type: "openCommand" }))} />
        </KeyboardHidden>
      ) : null}
      <KeyboardHidden>
      <View style={[styles.tabs, fullMap && styles.hidden]} accessibilityRole="tablist" accessibilityElementsHidden={fullMap} importantForAccessibility={fullMap ? "no-hide-descendants" : "auto"}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="SOS emergency"
          accessibilityHint="Opens the emergency screen. Nothing is called or sent until you confirm."
          onPress={() => go({ type: "openSos" })}
          style={({ pressed }) => [styles.sos, webPointer, pressed && styles.sosPressed]}
        >
          <View style={styles.sosCap} />
          <Text style={styles.sosText}>SOS</Text>
        </Pressable>
        {peopleChat ? null : (
          <ScrollView horizontal showsHorizontalScrollIndicator style={styles.tabScroll} contentContainerStyle={styles.tabScrollContent} keyboardShouldPersistTaps="handled">
            {TABS.map((item) => {
              const selected = tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item.label}
                  onPress={() => setTab(item.id)}
                  style={[styles.tab, webPointer, selected && styles.tabOn]}
                >
                  <View style={[styles.tabMark, selected && styles.tabMarkOn]} />
                  <Ionicons name={selected ? item.icon : `${item.icon}-outline`} size={22} color={selected ? colors.brassText : colors.muted} />
                  <Text numberOfLines={1} style={[styles.tabText, selected && styles.tabTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
      </KeyboardHidden>
      </View>
      {nav.command && !nav.sos ? (
        <CommandSheet onGo={goDestination} onAsk={askFromAnywhere} onClose={() => go({ type: "closeCommand" })} />
      ) : null}
      <ReaderScreen />
      {nav.sos ? (
        <EmergencyScreen
          position={position}
          onClose={() => go({ type: "closeSos" })}
          onSendMeshSos={sendMeshSos}
          onFamily={() => { go({ type: "closeSos" }); openScreen("family"); }}
          onSatSos={() => { go({ type: "closeSos" }); openScreen("satsos"); }}
          onFirstAid={() => {
            go({ type: "closeSos" });
            setTab("ask");
            setPendingAsk({ id: Date.now(), text: "How do I stop heavy bleeding?" });
          }}
        />
      ) : null}
      </KeyboardFrame>
      <KeyboardDebugOverlay />
    </View>
    </ShellContext.Provider>
    </DisplayContext.Provider>
    </BackLayers.Provider>
    </KeyboardProvider>
  );
}

// Web answers already shown this session, by question (see lookUpLive).
const liveAnswers = new Map();
function sameQuestionKey(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\b(?:please|can|could|you|me|the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
}

function AskPane({ profile, openProfile, onOpenCommand, onGo, onRoute, pendingAsk, onSummary, session, owner, active, screen, position, setPosition, waypoints, setWaypoints, setMesh, mapTap, models, setModels, ownerId, learned, setLearned, converse, setConverse, mapPacks, onActions }) {
  // Loads the saved "Reasoning across books (experimental)" switch (off until loaded); runAsk reads it.
  useReasoningSetting();
  // Look it up: kept web answers, and the review cards for fresh ones.
  const web = useWebLearn();
  const [question, setQuestion] = useState("");
  const [phase, setPhase] = useState("idle");
  const [messages, setMessages] = useState([]);
  const [gate, setGate] = useState({ settings: { waypoint: true, measure: true, "position-hold": true, "position-unlock": true, "mesh-scan": true, calculate: true, speak: true, "field-note": true }, log: [], pending: null });
  useEffect(() => {
    AsyncStorage.getItem("yehsa.actions.gate.v1").then((raw) => {
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return;
      rememberGate({ ...gateRef.current, settings: { ...gateRef.current.settings, ...saved } });
    }).catch(() => {});
  }, []);
  const [notes, setNotes] = useState([]);
  const priorRef = useRef(null);
  const threadMem = useRef(newThread());
  const converseRef = useRef(converse);
  const asideRef = useRef("");
  converseRef.current = converse;
  function commitConverse(next) {
    converseRef.current = next;
    setConverse?.(next);
  }
  // The last document search results, so "summary of kubark" right after "download kubark" offers them.
  const lastFound = useRef(null);
  useEffect(() => {
    documents.load().catch(() => {});
  }, []);
  const [correction, setCorrection] = useState(null);
  const [credits, setCredits] = useState(null);
  const gateRef = useRef(gate);
  function rememberGate(next) {
    gateRef.current = next;
    setGate(next);
    AsyncStorage.setItem("yehsa.actions.gate.v1", JSON.stringify(next?.settings || {})).catch(() => {});
  }
  const [notice, setNotice] = useState(null);
  const [voicePlan, setVoicePlan] = useState(null);
  const [gesture, setGesture] = useState({ phase: "idle", pressedAt: null, action: "none" });
  const [voiceNote, setVoiceNote] = useState(null);
  const gestureRef = useRef(gesture);
  const phaseRef = useRef(phase);
  const heardRef = useRef("");
  const errorRef = useRef(null);
  const handleRef = useRef(null);
  const pendingStop = useRef(false);
  const startingRef = useRef(false);
  const finishing = useRef(false);
  const pointerUsed = useRef(false);
  const liveRef = useRef(true);
  // Mic callbacks can arrive after switching tabs or editing the draft.
  const micGen = useRef(0);
  const askGen = useRef(0);
  const threadRef = useRef(null);
  const activeRef = useRef(active);
  phaseRef.current = phase;
  activeRef.current = active;

  function setGestureBoth(next) {
    gestureRef.current = next;
    setGesture(next);
  }

  function abortMic() {
    micGen.current++;
    startingRef.current = false;
    finishing.current = false;
    const handle = handleRef.current;
    handleRef.current = null;
    pendingStop.current = false;
    setGestureBoth({ phase: "idle", pressedAt: null, action: "none" });
    try {
      handle?.abort?.();
    } catch {
      // The microphone is already closed.
    }
  }

  const abortRef = useRef(abortMic);
  abortRef.current = abortMic;

  useEffect(() => {
    let live = true;
    liveRef.current = true;
    probeVoice().then((plan) => {
      if (live) setVoicePlan(plan);
    }).catch(() => {
      if (live) setVoicePlan({ route: "none", onDevice: false, service: "none", speakRoute: "none", notice: "This screen has no speech recognizer. Type the question. The notes stay on this phone." });
    });
    return () => {
      live = false;
      liveRef.current = false;
      askGen.current++;
      abortRef.current();
      stopProse();
    };
  }, []);

  useEffect(() => {
    if (!mapTap) return undefined;
    const proposed = proposeAction(gateRef.current, {
      type: "waypoint",
      id: `act-${Date.now()}`,
      label: `Save waypoint at ${mapTap.latitude.toFixed(4)}, ${mapTap.longitude.toFixed(4)}`,
      payload: { name: "point", point: mapTap }
    });
    rememberGate(proposed.gate);
    if (proposed.card) {
      pushMessage({ role: "yehsa", text: "Want to save that spot as a waypoint? Tap Approve. Location needs to be on in Settings, Privacy & Security.", card: proposed.card });
    }
    return undefined;
  }, [mapTap]);

  const handledAsk = useRef(null);
  useEffect(() => {
    // Emergency first-aid and "Ask or go" hand a question to this thread.
    if (!active || !pendingAsk?.text || handledAsk.current === pendingAsk) return undefined;
    handledAsk.current = pendingAsk;
    setVoiceNote(null);
    runAsk(pendingAsk.text);
    return undefined;
  }, [active, pendingAsk]);

  useEffect(() => {
    if (active) return undefined;
    askGen.current++;
    setPhase(current => current === "loading" ? "idle" : current);
    setVoiceNote(null);
    abortRef.current();
    stopProse();
    return undefined;
  }, [active]);

  // R10: when the keyboard opens, the thread shrinks above it; keep the latest message in view.
  useEffect(() => {
    // R11: on the same keyboard store as the lift, after the frame has moved.
    let wasOpen = false;
    return onKeyboardChange(({ open }) => {
      if (open && !wasOpen) setTimeout(() => threadRef.current?.scrollToEnd?.({ animated: true }), 60);
      wasOpen = open;
    });
  }, []);

  const messageSeq = useRef(0);
  function pushMessage(message) {
    messageSeq.current += 1;
    const id = `m-${Date.now()}-${messageSeq.current}`;
    if (message?.role === "yehsa" && asideRef.current && message.text) {
      message = { ...message, aside: asideRef.current, text: `${asideRef.current} ${message.text}` };
      asideRef.current = "";
    }
    // Display the same acknowledgment that memory receives, even for rich answers.
    setMessages((current) => [...current, { id, ...message }]);
    if (message?.role === "yehsa" && message.text && !message.transient) {
      try { commitConverse(rememberAnswer(converseRef.current, String(message.text), { source: message.source, chips: message.chips, hits: message.hits })); } catch { /* the reply still shows */ }
      if (message.engine) noteDiagnostic({ stage: "answer", engine: message.engine, message: "answered" });
    }
    setTimeout(() => threadRef.current?.scrollToEnd?.({ animated: false }), 50);
    return id;
  }

  const diagnosticWrites = useRef(Promise.resolve());
  function diag(error) { noteDiagnostic({ stage: "prepare", engine: "converse", error }); }
  function noteDiagnostic(entry) {
    const row = logDiagnostic(entry);
    diagnosticWrites.current = diagnosticWrites.current.catch(() => {}).then(async () => {
      const raw = await AsyncStorage.getItem(DIAGNOSTICS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      list.push(row);
      await AsyncStorage.setItem(DIAGNOSTICS_KEY, JSON.stringify(list.slice(-40)));
    }).catch((err) => logDiagnostic({ stage: "store", engine: "ask", error: err }));
  }

function converseSnapshot() {
    const provider = selectedProvider(models);
    return {
      models: { loaded: [], bundled: ["bge-small-en-v1.5-int8"], enabledProvider: provider?.name || null },
      connectivity: {
        lookUpEnabled: web?.store?.enabled === true,
        askPath: web?.store?.enabled === true ? "offline until a missed question is looked up" : "offline",
        networkOnAsk: false,
        lastRoute: "local"
      },
      nearby: session,
      sensors: { location: position?.consent === true ? (position.status || "on") : "off" },
      permissions: gateRef.current?.settings || {},
      tasks: [],
      errors: errorRef.current ? [String(errorRef.current)] : []
    };
  }

  // The state for a link-only wildlife page, guessed on this phone from a held position. Nothing is sent.
  function homeStateNow() {
    const fix = position?.consent === true && position.status === "locked" ? position.fix : null;
    try {
      return fix ? guessState(fix.latitude, fix.longitude) || null : null;
    } catch {
      return null;
    }
  }

  function lookUpLive(text, id) {
    // The same question in one session gets the same web answer, not a fresh search with other quotes.
    const sameKey = sameQuestionKey(text);
    const cached = liveAnswers.get(sameKey);
    if (cached) {
      patchMessage(id, { text: liveAnswerText(cached.note), reviewNoteId: cached.note.id, reviewSent: cached.sent });
      return;
    }
    webLearn.lookUp(text, { homeState: homeStateNow() }).then((result) => {
      if (result.ok) {
        liveAnswers.set(sameKey, { note: result.note, sent: result.disclosure || result.sent });
        // Online: the answer shows here in the chat, quoted with its sources and date. Keep or Toss decides if it stays.
        patchMessage(id, { text: liveAnswerText(result.note), reviewNoteId: result.note.id, reviewSent: result.disclosure || result.sent });
      } else if (result.offline) {
        // Offline: only then does it wait in Look it up later.
        webLearn.saveForLater(text).then((saved) => patchMessage(id, {
          text: saved.ok ? "I couldn't reach the internet, so I saved this to Look it up later. I'll fetch it when you tap Fetch under Me, Learned." : result.reason,
          lookupDone: saved.ok ? "Saved to Look it up later, on this phone only." : null
        }));
      } else {
        patchMessage(id, { text: `${result.reason} Want it saved to try again later?`, lookupOffer: { question: text } });
      }
    }).catch(() => patchMessage(id, { text: MISS_OFFER, lookupOffer: { question: text } }));
  }

  function applyCard(card) {
    if (card.type === "waypoint") {
      if (position?.consent !== true) {
        return { ok: false, text: "Consent is still off, so I did not save a waypoint.", undo: null };
      }
      const point = card.payload.point;
      const pointText = point ? `${point.latitude}, ${point.longitude}` : "";
      const saved = saveSessionWaypoint(waypoints, {
        consent: true,
        name: card.payload.name || "point",
        pointText,
        altitudeText: ""
      });
      if (saved.ok) setWaypoints(saved.list);
      return { ok: saved.ok === true, text: saved.text, undo: saved.ok ? { type: "waypoint", name: card.payload.name || "point" } : null };
    }
    if (card.type === "position-unlock") {
      setPosition(unlockPosition(position));
      return { ok: true, text: "Unlocked. Consent stays on until you turn it off.", undo: null };
    }
    if (card.type === "position-hold") {
      if (position?.consent !== true) {
        return { ok: false, text: "Consent is still off. Approve does not turn that on.", undo: null };
      }
      return { ok: false, text: "There is no new satellite reading on this card. Use Try satellite lock in Settings, Location and consent.", undo: null };
    }
    if (card.type === "mesh-scan") {
      scanWithPlatform().then((report) => {
        setMesh((current) => applyScan(current, report));
      }).catch(() => {});
      return { ok: true, text: "Scan started. A peer is shown only if the radio hears one. Nothing is invented.", undo: null };
    }
    if (card.type === "speak") {
      const last = [...messages].reverse().find((item) => item.role === "yehsa" && item.text);
      if (!last) return { ok: false, text: "There is no answer to speak yet.", undo: null };
      speakProse(last.text, {});
      return { ok: true, text: "Speaking the last answer on this phone.", undo: null };
    }
    if (card.type === "field-note") {
      const note = { id: `note-${Date.now()}`, text: card.payload.text };
      setNotes((current) => [...current, note]);
      setLearned(approveLearned(learned, proposeLearned({
        id: note.id,
        title: "Field note",
        text: note.text,
        source: "your field log",
        question: note.text,
        tags: ["field"]
      })));
      return { ok: true, text: "Saved on this phone only. It was not sent. It can be retrieved later as a learned note.", undo: { type: "field-note", id: note.id } };
    }
    if (card.type === "measure") {
      const from = card.payload.from;
      const to = card.payload.to;
      if (!from || !to) {
        return { ok: false, text: "I still need two places before I can measure.", undo: null };
      }
      const report = courseText(`${from.latitude}, ${from.longitude}`, `${to.latitude}, ${to.longitude}`);
      return { ok: report.ok === true, text: report.text, undo: null };
    }
    if (card.type === "calculate") {
      return { ok: true, text: card.payload.text || "I had no calculation to keep.", undo: null };
    }
    if (card.type === "ask-model") {
      const provider = (models?.providers || []).find((item) => item.id === card.payload.providerId);
      if (!provider?.enabled) return { ok: false, text: "That model is no longer available. Nothing was sent.", undo: null };
      const apiKeyPromise = provider?.needsKey === false ? Promise.resolve("") : readModelKey(provider?.id);
      apiKeyPromise.then((apiKey) => sendToModel({
        provider,
        apiKey,
        outbound: card.payload.outbound,
        approved: true,
        fetchImpl: globalThis.fetch
      })).then((result) => {
        if (!/Nothing was sent/.test(result.reason || "")) setLearned(recordModelAsk(learned));
        if (!result.ok) {
          pushMessage({ role: "yehsa", text: result.reason || "Nothing was sent." });
          return;
        }
        const labeled = labelModelAnswer({
          providerName: provider?.name,
          text: result.text,
          offlineNote: card.payload.offlineNote || null
        });
        const entryId = `model-note-${Date.now()}`;
        const proposed = proposeAction(gateRef.current, {
          type: "save-model-note",
          id: `act-${Date.now()}`,
          label: `Save this as unverified from ${provider?.name || "the model"}`,
          payload: { id: entryId, question: card.payload.question, text: result.text, providerName: provider?.name }
        });
        rememberGate(proposed.gate);
        pushMessage({
          role: "yehsa",
          text: `${labeled.text} This came from ${provider?.name || "the model"}, not from Yehsa's notes. Save it if you want to keep it on this phone.`,
          card: proposed.card
        });
      }).catch(() => {
        pushMessage({ role: "yehsa", text: "No network, or the endpoint could not be reached. Nothing else was sent." });
      });
      return { ok: true, text: "Sending only the text shown on the card.", undo: null };
    }
    if (card.type === "map-query") {
      const from = position?.consent === true && position.status === "locked" ? position.fix : null;
      const answer = card.payload?.kind === "elevation" ? elevationNear(mapPacks, from) : nearestWater(mapPacks, from);
      return { ok: true, text: answer.text, undo: null };
    }
    if (card.type === "save-learned") {
      setLearned(approveLearned(learned, card.payload));
      return { ok: true, text: "Saved your correction on this phone. You can keep, edit, or forget it in What Yehsa has learned.", undo: { type: "learned", id: card.payload?.note?.id } };
    }
    if (card.type === "save-model-note") {
      const entryId = card.payload.id;
      setModels({
        ...models,
        unverified: rememberModelEntry(models?.unverified, { ...card.payload, id: entryId })
      });
      setLearned(approveLearned(learned, proposeLearned({
        id: entryId,
        title: String(card.payload.question || "Model answer").slice(0, 80),
        text: card.payload.text,
        source: card.payload.providerName || "a connected model",
        question: card.payload.question,
        tags: ["model"]
      })));
      return { ok: true, text: "Saved on this phone. It's marked as coming from the model, so it stays separate from Yehsa's own notes.", undo: { type: "model-note", id: entryId } };
    }
    return { ok: false, text: "That action is not available.", undo: null };
  }

  function onApprove(id) {
    const decision = approveAction(gateRef.current, id, applyCard);
    rememberGate(decision.gate);
    const undoId = decision.result?.undo ? id : null;
    pushMessage({ role: "yehsa", text: decision.result?.text || "Nothing ran.", undoId });
  }

  function onDecline(id) {
    const decision = declineAction(gateRef.current, id);
    rememberGate(decision.gate);
    pushMessage({ role: "yehsa", text: "All right. I left that alone." });
  }

  function onUndo(id) {
    const decision = undoApproved(gateRef.current, id);
    rememberGate(decision.gate);
    if (decision.undo?.type === "waypoint") {
      setWaypoints((current) => current.filter((item) => item.name !== decision.undo.name));
    }
    if (decision.undo?.type === "field-note") {
      setNotes((current) => current.filter((item) => item.id !== decision.undo.id));
    }
    if (decision.undo?.type === "model-note") {
      setModels({ ...models, unverified: deleteModelEntry(models?.unverified, decision.undo.id) });
    }
    pushMessage({ role: "yehsa", text: decision.undo ? "Undone on this phone." : "That one cannot be undone." });
  }

  // Compare two or more named sources (R8): a quotation from each, or a clear "not retrieved" line.
  function compareInto(msg, compare, effective, speak) {
    const names = compare.sources.map((s) => s.title).join(" and ");
    Promise.all([
      loadScriptureIndex().catch(() => null),
      loadCompareSources(compare.sources)
    ]).then(([index, docSources]) => {
      const got = compareAnswer(effective, {
        passages: index?.passages || [],
        docSources: docSources || [],
        entries: libraryEntriesNow()
      }, compare);
      patchMessage(msg, got
        ? { text: got.text, source: got.source, chips: sourceChips(got), hits: got.hits, reader: got.reader, feedbackEligible: false, resultKind: got.kind }
        : { text: `I couldn't retrieve a passage from ${names} on this phone for this.` });
      if (got && speak) speakProse(got.text, { onDone: () => setVoiceNote(null), onError: () => setVoiceNote(null) });
    }).catch(() => patchMessage(msg, { text: `I couldn't read ${names} on this phone just now.` }));
  }

  function runAsk(raw, { speak, skipReason = false, direct = false } = {}) {
    abortMic();
    const turnId = ++askGen.current;
    const said = String(raw ?? "").trim();
    if (!said) { setPhase("empty"); setNotice("Type a message first."); return; }
    let prep = null;
    try {
      // Only typed and spoken choices teach preferences. Incoming messages,
      // suggested chips and automatic retries cannot train the local profile.
      const snapshot = converseSnapshot();
      if (direct) snapshot.profile = profile?.value;
      prep = prepareTurn(said, converseRef.current, { snapshot });
      if (direct && prep.preferenceEvent) profile?.apply?.(prep.preferenceEvent);
      commitConverse(prep.state);
    } catch (e) { diag(e); prep = null; }
    asideRef.current = prep?.action === "reply" ? "" : (prep?.aside || "");
    if (prep?.action === "reply") {
      stopProse(); setQuestion(""); setNotice(null); setPhase("ready");
      pushMessage({ role: "you", text: said });
      pushMessage({ role: "yehsa", text: prep.text, transient: prep.transient, engine: "converse" });
      if (speak && !prep.transient) speakProse(prep.text, { onDone: () => setVoiceNote(null), onError: () => setVoiceNote(null) });
      return;
    }
    const typed = prep?.action === "rewrite" ? prep.text : said;
    const bound = preRoute(typed);
    if (bound?.family === "cannot" || bound?.family === "import") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      pushMessage({ role: "yehsa", text: bound.family === "import"
        ? `To bring in a file that is already on this phone, open Library and tap "Import a book or ZIM" (EPUB, TXT or a Kiwix ZIM file). To get a document from the web, say "download" and its title or number.`
        : "I can't translate on this phone. Yehsa has no offline translator yet, and I won't send your words to an online one. Nothing was sent." });
      return;
    }
    if (!preRouteSkips(bound, "map-query") && (/\b(nearest water|show water|where is water)\b/i.test(typed) || /\belevation here\b/i.test(typed))) {
      const kind = /\belevation\b/i.test(typed) ? "elevation" : "water";
      pushMessage({ role: "you", text: said });
      const proposed = proposeAction(gateRef.current, {
        type: "map-query",
        id: `act-${Date.now()}`,
        label: kind === "water"
          ? "Look for water in the map packs on this phone. Nothing is downloaded."
          : "Read elevation from the map packs on this phone. No elevation service is called.",
        payload: { kind }
      });
      rememberGate(proposed.gate);
      setPhase("ready");
      pushMessage({
        role: "yehsa",
        text: proposed.card
          ? "I will only use a pack that is already on this phone. Nothing is downloaded until you approve a pack, and I will not invent a place."
          : "That map question is switched off.",
        card: proposed.card
      });
      return;
    }
    if (correction) {
      const proposal = proposeLearned({
        title: String(correction.question || "Correction").slice(0, 80),
        text: typed,
        source: "your correction",
        question: correction.question || typed
      });
      setCorrection(null);
      pushMessage({ role: "you", text: said });
      const proposed = proposeAction(gateRef.current, {
        type: "save-learned",
        id: `act-${Date.now()}`,
        label: "Save your correction on this phone",
        payload: proposal
      });
      rememberGate(proposed.gate);
      setPhase("ready");
      pushMessage({
        role: "yehsa",
        text: proposed.card
          ? "Got it. Tap Approve to save your correction on this phone."
          : "Saving a correction is switched off, so I did not keep it.",
        card: proposed.card
      });
      return;
    }
    // A hello, a thanks, or a yes to my last offer. Anything else goes to the notes.
    const social = preRouteSkips(bound, "social") ? null : socialTurn(typed, threadMem.current);
    if (social && social.kind !== "ask") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      if (social.kind === "go") onGo?.(social.go);
      threadMem.current = { ...threadMem.current, turns: threadMem.current.turns + 1, offer: null };
      setPhase("ready");
      pushMessage({ role: "yehsa", text: social.text });
      return;
    }
    const effective = social?.kind === "ask" ? social.ask : typed;
    // "Directions to X", "how far to X", "take me to X": open the Map with X searched and a route ready.
    const wantsRoute = onRoute && !preRouteSkips(bound, "route") && !/\b(?:last|that|my) (?:point|waypoint|mark)\b/i.test(effective) ? (bound?.route || routeIntent(effective)) : null;
    if (wantsRoute) {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      pushMessage({ role: "yehsa", text: routeIntentReply(wantsRoute) });
      onRoute(wantsRoute);
      return;
    }
    // "Summary of kubark", "chapters of ATP 3-50.21", "chapter 2 of the Kybalion", "open the Bible":
    // answered from the book or document itself, never from a web search.
    // R17: "navigate to the X file" / "go to chapter 3 of X" is read as "open X" by the book routes.
    const effectiveForRoutes = bound?.family === "library" && bound.action === "route" ? `open ${bound.bare}` : effective;
    // Settings > "Reasoning across books (experimental)", on by default since v5: off, Ask is exactly the core
    // path it was before reasoning (no plan, no probe); on, reasoning runs in conservative mode.
    const reasoningOn = reasoningAcrossBooksOn();
    const routed = preRouteSkips(bound, "book-routes") ? null : routeAsk(effectiveForRoutes, { entries: libraryEntriesNow(), recentFound: lastFound.current, docs: savedDocs(), reasoning: reasoningOn });
    const route = skipReason && routed?.kind === "reason" ? null : routed;
    // nr2: one named source asked about one subject ("what does the Bible say about dinosaurs?"): check
    // that source first, and say "not enough evidence in your library" when it has nothing on it. When
    // it has something, the ordinary answer runs as before.
    // An explicit command that skips book-routes (download, calculate, navigate-to-a-place) must not
    // be turned into a library probe or a reasoning answer, even when the switch is on.
    const probe = reasoningOn && !skipReason && !preRouteSkips(bound, "book-routes") && (!route || (route.kind === "book" && route.book?.entry)) ? probePlan(effective, { entries: libraryEntriesNow() }) : null;
    if (probe) {
      reasonOnPhone(effective, probe).then((got) => {
        if (turnId !== askGen.current) return;
        // v5: a one-source subject question (any book, manual or saved document but the first-aid
        // manual) is answered by reading that source: its quotes, or "I couldn't find a passage".
        if (!probeSaysNone(got?.result) && !(singleSourceReads(probe) && got?.result?.answered)) {
          runAsk(raw, { speak, skipReason: true });
          return;
        }
        stopProse();
        setQuestion("");
        setNotice(null);
        pushMessage({ role: "you", text: said });
        setPhase("ready");
        pushMessage({ role: "yehsa", ...reasonMessage(got.result) });
        if (speak) speakProse(got.result.display, { onDone: () => setVoiceNote(null), onError: () => setVoiceNote(null) });
      }).catch(() => { if (turnId === askGen.current) runAsk(raw, { speak, skipReason: true }); });
      return;
    }
    const wantsBook = route?.kind === "book" ? route.book : null;
    if (wantsBook) {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      const { req } = wantsBook;
      if (wantsBook.ambiguous?.length) {
        // v5: two saved documents fit the name: ask which, never pick one by score.
        const titles = wantsBook.ambiguous.map((e) => `"${e.title}"`);
        pushMessage({ role: "yehsa", text: `"${req.target}" fits more than one saved document: ${titles.slice(0, -1).join(", ")} or ${titles[titles.length - 1]}. Which one do you mean? Ask again with its title.` });
        return;
      }
      if (wantsBook.entry) {
        const msg = pushMessage({ role: "yehsa", text: `Opening "${wantsBook.entry.title}"...` });
        loadBook(wantsBook.entry.id).then((book) => {
          const got = book ? bookAnswer(req, book) : null;
          if (!got) {
            patchMessage(msg, { text: `I couldn't open "${wantsBook.entry.title}" on this phone just now.` });
            return;
          }
          patchMessage(msg, bookMessage(got));
          if (got.reader?.auto) openReader(got.reader.bookId, got.reader.page);
        }).catch(() => patchMessage(msg, { text: `I couldn't open "${wantsBook.entry.title}" on this phone just now.` }));
        return;
      }
      if (wantsBook.offer) {
        pushMessage({ role: "yehsa", text: pendingLine(req, wantsBook.offer.query || req.target, wantsBook.offer), docFound: wantsBook.offer, pendingDoc: req });
        return;
      }
      const searchMsg = pushMessage({ role: "yehsa", text: `"${req.target}" isn't on this phone yet. Searching for it. Only the words "${documentQuery(wantsBook.search)}" leave this phone.` });
      documents.find(wantsBook.search).then((found) => {
        if (found.ok) lastFound.current = { ...found, query: found.query || req.target };
        patchMessage(searchMsg, found.ok
          ? { text: pendingLine(req, req.target, found), docFound: found, pendingDoc: req }
          : { text: `"${req.target}" isn't on this phone yet. ${found.reason || "I couldn't find a copy to download."} Nothing was downloaded.` });
      }).catch(() => patchMessage(searchMsg, { text: "I couldn't search for documents just now. Nothing was downloaded." }));
      return;
    }
    // R8: "using The Encyclopedia of World History you just read: ...", "use your saved encyclopedia":
    // answered from that saved document, part by part, before any note or learned-note lookup.
    const namedDoc = route?.kind === "named-doc" ? route.named : null;
    if (namedDoc) {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      const title = namedDoc.doc.title;
      const msg = pushMessage({ role: "yehsa", text: `Reading "${title}" for this...` });
      docSource(namedDoc.doc).then((source) => {
        if (!source || source.empty) {
          patchMessage(msg, { text: `"${title}" has no readable text on this phone. It may be scanned pictures of pages. Try downloading another copy of it.` });
          return;
        }
        const got = reasonedAnswer(effective, [source]);
        patchMessage(msg, got
          ? { text: got.text, source: got.source, chips: sourceChips(got), reader: got.reader, feedbackEligible: false, resultKind: got.kind }
          : { text: `I looked through "${title}" and didn't find passages that answer this. I won't guess from elsewhere and call it the encyclopedia.`, reader: { bookId: source.readerId, page: 1, title } });
      }).catch(() => patchMessage(msg, { text: `I couldn't open "${title}" just now.` }));
      return;
    }
    // R8: a broad, many-part question asking for analysis ("look across eras ... what patterns
    // emerge?") is answered by synthesis across everything on the phone, never by one saved note.
    if (route?.kind === "synthesis") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      const msg = pushMessage({ role: "yehsa", text: "Reading across the documents, books and notes on this phone. This can take a little while..." });
      allSources(books.passages).then((sources) => {
        const got = synthesize(effective, sources);
        patchMessage(msg, got
          ? { text: got.text, source: got.source, chips: sourceChips(got), reader: got.reader, feedbackEligible: false, resultKind: got.kind }
          : { text: "I couldn't find enough in what I've read to answer this honestly. Download a few documents on the topic first (for example \"find an encyclopedia of world history\")." });
      }).catch(() => patchMessage(msg, { text: "I couldn't read across the sources just now." }));
      return;
    }
    // R9: "Muslims and Romans": how the two relate, from what is on the phone; then the web if live look-ups are on;
    // otherwise one short clarifying question. Never random scripture lines for a book-title word.
    // R10: "what's my second amendment", "article 1 section 8", "the preamble": the exact text, quoted
    // first from a downloaded Constitution, else from the one bundled on the phone.
    if (route?.kind === "section") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      const msg = pushMessage({ role: "yehsa", text: `Finding ${route.section.label}...` });
      loadBook(CONSTITUTION_BOOK_ID).catch(() => null).then((book) => documents.section(effective, { constitutionPages: book?.pages || null })).then((got) => {
        if (got) {
          patchMessage(msg, { text: got.text, source: got.source, chips: sourceChips(got), reader: got.reader, feedbackEligible: false, resultKind: got.kind });
          if (speak) speakProse(got.text, { onDone: () => setVoiceNote(null), onError: () => setVoiceNote(null) });
          return;
        }
        patchMessage(msg, { text: `I couldn't find ${route.section.label} on this phone. Ask "download the Constitution from GovInfo" and I'll read it from there.` });
      }).catch(() => patchMessage(msg, { text: `I couldn't open the Constitution on this phone just now.` }));
      return;
    }
    if (route?.kind === "relation") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      const msg = pushMessage({ role: "yehsa", text: `Looking for what I've read about ${route.relation.labels.join(" and ")}...` });
      allSources(books.passages).then((sources) => {
        const got = relationAnswer(effective, sources, route.relation);
        if (got) {
          patchMessage(msg, { text: got.text, source: got.source, chips: sourceChips(got), reader: got.reader, feedbackEligible: false, resultKind: got.kind });
          return;
        }
        const query = `${route.relation.labels.join(" and ")} history`;
        if (web.store.enabled && queryAllowed(outboundQuery(query)).ok) {
          patchMessage(msg, { text: `Nothing on this phone names both. Searching the web now. Only the words "${webLearn.query(query, { homeState: homeStateNow() })}" leave this phone.` });
          lookUpLive(query, msg);
          return;
        }
        patchMessage(msg, { text: relationClarify(route.relation), lookupOffer: queryAllowed(outboundQuery(query)).ok ? { question: query } : null });
      }).catch(() => patchMessage(msg, { text: relationClarify(route.relation) }));
      return;
    }
    // R17: reasoning across named sources or the library (symbolic/reason): numbered quotes as written,
    // Yehsa's labeled analysis that cites them, and how sure. A comparison it can't ground falls back to
    // the side-by-side quotes below; any other reasoning question falls back to the ordinary answer.
    if (!skipReason && (route?.kind === "reason" || (route?.kind === "compare" && route.plan))) {
      stopProse();
      setQuestion("");
      setNotice(null);
      const youId = pushMessage({ role: "you", text: said });
      setPhase("ready");
      priorRef.current = { utterance: typed };
      const names = route.plan.sources.map((s) => s.title).join(" and ");
      const msg = pushMessage({ role: "yehsa", text: names ? `Reading ${names} and weighing what they say...` : "Reading across the books on this phone and weighing what they say..." });
      reasonOnPhone(effective, route.plan).then((got) => {
        if (got?.result?.answered) {
          patchMessage(msg, reasonMessage(got.result));
          if (speak) speakProse(got.result.display, { onDone: () => setVoiceNote(null), onError: () => setVoiceNote(null) });
          return;
        }
        if (route.kind === "compare") {
          compareInto(msg, route.compare, effective, speak);
          return;
        }
        // Nothing grounded to reason over: the ordinary answer instead, as if reasoning was never tried.
        setMessages((current) => current.filter((item) => item.id !== msg && item.id !== youId));
        runAsk(typed, { speak, skipReason: true });
      }).catch(() => (route.kind === "compare" ? compareInto(msg, route.compare, effective, speak) : patchMessage(msg, { text: `I couldn't read ${names || "the library"} on this phone just now.` })));
      return;
    }
    // Compare two or more named sources: a quotation from each, or a clear "not retrieved" line,
    // then a labeled interpretation. Exact chapter/verse lookup is left to the quote path.
    if (route?.kind === "compare") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      priorRef.current = { utterance: typed };
      const names = route.compare.sources.map((s) => s.title).join(" and ");
      const msg = pushMessage({ role: "yehsa", text: `Looking in ${names}...` });
      compareInto(msg, route.compare, effective, speak);
      return;
    }
    // "Download FM 21-76", "find the Maine hunting regulations PDF": search for documents; nothing downloads until a tap.
    // R17: an "open/read/navigate to" command for a document that is not on this phone: say so, send nothing.
    if (bound?.family === "library") {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      pushMessage({ role: "yehsa", text: bound.object === "part"
        ? `Which book or document? For example "open ${bound.bare} of the Kybalion". Nothing was sent.`
        : `"${bound.bare}" isn't on this phone. Say "download ${bound.bare}" and I'll search for it. Nothing was sent.` });
      return;
    }
    const wantsDoc = documentIntent(effective);
    if (bound?.family === "document" && !wantsDoc) {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      pushMessage({ role: "yehsa", text: "Which document should I look for? Say its title or its number. Nothing was sent." });
      return;
    }
    if (wantsDoc) {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("ready");
      const docMsg = pushMessage({ role: "yehsa", text: docSearchNotice(wantsDoc) });
      documents.find(wantsDoc).then((found) => patchMessage(docMsg, found.ok
        ? (lastFound.current = { ...found, query: found.query || wantsDoc.query }, { text: `Here's what I found for "${wantsDoc.query}". Catalog records open in the browser. A file is saved only if you tap Download.`, docFound: found })
        : { text: found.reason })).catch(() => patchMessage(docMsg, { text: "I couldn't search for documents just now. Nothing was downloaded." }));
      return;
    }
    const text = continueUtterance(effective, priorRef.current, { entries: libraryEntriesNow() });
    const held = position?.consent === true && position.status === "locked" ? position.fix : null;
    const origin = held || { latitude: 0, longitude: 0 };
    let here = mapTap || null;
    let hereLabel = mapTap ? "the last place you tapped" : "";
    if (!here && held) {
      here = held;
      hereLabel = "the place you are holding";
    }
    if (!here && screen === "map") {
      here = origin;
      hereLabel = "the center of this blank canvas, not a city";
    }
    const chainPreview = runAskChain(effective, { fix: held, now: Date.now() });
    if (chainPreview) {
      stopProse();
      setQuestion("");
      setNotice(null);
      pushMessage({ role: "you", text: said });
      setPhase("loading");
      const generation = ++askGen.current;
      (async () => {
        if (chainPreview.steps.some((step) => step.tool === "weather")) {
          const ask = chainPreview.steps.find((step) => step.tool === "weather")?.ask || effective;
          try { await answerWeatherQuestion(ask, { position }); } catch { /* the record stays as it is */ }
        }
        if (askGen.current !== generation) return;
        const chain = runAskChain(effective, { fix: held, now: Date.now(), hunt: getHunt() });
        setPhase("ready");
        pushMessage({ role: "yehsa", text: chain?.text || chainPreview.text });
        for (const step of (chain || chainPreview).steps) {
          if (step.route) onRoute?.(step.route);
          if (step.kind === "open" || step.kind === "confirm") onGo?.(step.go);
        }
      })();
      return;
    }
    const intent = preRouteSkips(bound, "assistant") ? { kind: "talk" } : readAssistant(effective, { here, hereLabel, held, waypoints });
    stopProse();
    setQuestion("");
    setNotice(null);
    pushMessage({ role: "you", text: said });
    if (intent.kind !== "talk" && intent.type !== "ask-model") {
      let card = null;
      if (intent.kind === "action") {
        const proposed = proposeAction(gateRef.current, {
          type: intent.type,
          label: intent.label,
          payload: intent.payload,
          id: `act-${Date.now()}`
        });
        rememberGate(proposed.gate);
        card = proposed.card;
      }
      const reply = intent.kind === "clarify"
        ? `${intent.understood} ${intent.question}`
        : intent.kind === "cannot"
          ? `${intent.understood} ${intent.reply}`
          : card
            ? `${intent.understood} Nothing runs until you tap Approve.`
            : `${intent.understood} That action is switched off, so I did not propose it.`;
      priorRef.current = { utterance: typed };
      setPhase("ready");
      pushMessage({ role: "yehsa", text: reply, card });
      return;
    }
    setPhase("loading");
    const generation = ++askGen.current;
    setTimeout(() => {
      if (askGen.current !== generation) return;
      const answerOne = async (text) => {
        // Weather questions go to the one weather service (live or saved copy, plus the barometer), not to the notes.
        if (bound?.family === "weather" || (!preRouteSkips(bound, "weather") && weatherIntent(text))) {
          try {
            return await answerWeatherQuestion(text, { position });
          } catch {
            // fall through to the notes if the weather service itself fails
          }
        }
        if (isCapabilityQuestion(text)) {
          return { answered: true, text: capabilitySummary({ ...phoneCorpusMeta, countedHeadwords: phoneLexical().size, countedMedical: phoneMedicalSize(), packCount: mapPacks?.packs?.length, bookCount: books.sources?.length, provider: selectedProvider(models)?.name, location: position?.consent === true, lookUpEnabled: web?.store?.enabled === true, permissions: gateRef.current?.settings || {} }), kind: "about", symbol: "capabilities", engine: "ask" };
        }
        // "What do you have for army manuals?" lists the library. It is never matched to a field note.
        if (isLibraryQuestion(text)) {
          const kept = (web.store?.notes || []).filter((note) => note.status !== "waiting").length;
          return libraryAnswer(await loadAtpPack(), { books: (books.sources || []).length, learned: kept });
        }
        const spiritual = routesToSpiritual(text, parseQuestion(expandParaphrase(text)));
        let spiritualIndex = spiritual ? await loadScriptureIndex() : null;
        const lexical = askField(text, books.passages, { session, spiritualIndex, learned });
        // R11: a rule answer (safety, calculator, field guide, how-to) never changes with meaning, so the
        // embedder is skipped for it. A named document still gets the question vector.
        if (lexical?.settled && lexical.answered && !documents.names(text)) return lexical;
        // Offline meaning matcher: loads on the first question, then checks or fills the lexical note.
        let meaning = null;
        try {
          meaning = await prepareMeaning(text, {
            replies: [
              lexical?.text,
              spiritualIndex ? quoteSpiritual(text, spiritualIndex.passages || spiritualIndex)?.hits?.[0]?.text : null
            ].filter(Boolean),
            spiritual,
            loadScripturePassages: loadScriptureIndex
          });
        } catch (err) {
          noteDiagnostic({ stage: "meaning", engine: "ask", error: err });
          meaning = null;
        }
        if (!meaning) return lexical;
        if (meaning.scripture && !spiritualIndex) spiritualIndex = await loadScriptureIndex();
        return askField(text, books.passages, { session, spiritualIndex, learned, meaning });
      };
      // Two jobs in one question ("a shelter and planning a trip") get both answered.
      const run = async () => {
        const parts = splitCompound(text);
        if (parts) {
          const answers = [];
          for (const part of parts) answers.push({ part, result: part.domain === "trip" ? null : await answerOne(part.text) });
          return mergeCompound(parts, answers, threadMem.current);
        }
        if (domainOf(text) === "trip") return tripResult();
        return answerOne(text);
      };
      // Downloaded documents answer after the notes miss, or when the question names one ("in the canning guide").
      const deadline = Date.now() + 20000;
      const runWithDocs = async () => {
        try {
          checkDeadline(deadline);
          const clock = answerClock(text, { now: new Date() });
          if (clock) return { answered: true, text: clock, engine: "date-time" };
          // R10: "what does section 3 of the canning guide say": that exact heading in a downloaded document.
          // An exact place in a Library book ("Tao Te Ching 59:2") is answered from that book, never from a
          // downloaded document's "Chapter 59".
          const partRef = isExactRef(text) ? null : parseSectionRef(text);
          if (partRef) {
            try {
              checkDeadline(deadline);
              const book = partRef.kind === "article" ? await withDeadline(() => loadBook(CONSTITUTION_BOOK_ID), deadline).catch((err) => { if (err?.name === "AskTimeout") throw err; noteDiagnostic({ stage: "section", engine: "docs", error: err }); return null; }) : null;
              const part = await withDeadline((signal) => documents.section(text, { constitutionPages: book?.pages || null, signal }), deadline);
              if (part) return { ...part, engine: "docs" };
            } catch (err) {
              if (err?.name === "AskTimeout") throw err;
              noteDiagnostic({ stage: "section", engine: "docs", error: err });
            }
          }
          checkDeadline(deadline);
          const found = await withDeadline(() => run(), deadline);
          if (found?.exact) return { ...found, engine: found.engine || "ask" };
          if (!found?.answered) {
            const reasoned = structureReply(text);
            if (reasoned) return { answered: true, text: reasoned.text, engine: "reason", scratch: reasoned.scratch };
          }
          try {
            checkDeadline(deadline);
            const fromDoc = await withDeadline((signal) => documents.answer(text, { queryVector: questionVector(text), notesAnswered: found?.answered === true, signal }), deadline);
            if (fromDoc && docMayOverride(text, found, fromDoc)) return { ...fromDoc, engine: "docs" };
          } catch (err) {
            if (err?.name === "AskTimeout") throw err;
            noteDiagnostic({ stage: "documents", engine: "docs", error: err });
          }
          return found?.answered ? { ...found, engine: found.engine || "ask" } : { ...(found || {}), answered: false, engine: "abstain" };
        } catch (err) {
          if (err instanceof AskTimeout || err?.name === "AskTimeout") {
            noteDiagnostic({ stage: "deadline", engine: "ask", error: err });
            return { answered: true, text: err.message, engine: "abstain" };
          }
          noteDiagnostic({ stage: "ask", engine: "ask", error: err });
          throw err;
        }
      };
      runWithDocs().then((found) => {
        if (askGen.current !== generation) return;
        // A kept "Learned, from ..." note answers offline when the field notes had nothing.
        const result = !found?.answered ? (webLearn.answer(text) || found) : found;
        const provider = selectedProvider(models);
        const askedModel = intent.type === "ask-model";
        const questionForModel = askedModel ? intent.payload.question : text;
        const standing = result?.answered && /contradicts that premise|last resort|do not rub|not drinking water/i.test(result.text || "")
          ? result.text
          : null;
        const wantsModel = askedModel || (!result?.answered && provider);
        if (wantsModel && provider) {
          const outbound = buildOutbound({
            question: questionForModel,
            include: models?.include,
            position: held,
            deviceId: ownerId,
            contacts: [],
            notes: models?.unverified
          });
          let offer = !result?.answered && !askedModel
            ? missModelOffer(provider, outbound)
            : previewModelSend(provider, outbound);
          if (models?.include?.contacts === true) {
            offer = `${offer} Contacts were ticked, but this phone has no contact list, so none are sent.`;
          }
          if (standing) {
            offer = `${standing} The offline note stands. The model will not replace it. ${offer}`;
          } else if (result?.answered) {
            offer = `${result.text} ${offer}`;
          }
          const proposed = proposeAction(gateRef.current, {
            type: "ask-model",
            id: `act-${Date.now()}`,
            label: offer,
            payload: { question: questionForModel, outbound, providerId: provider.id, offlineNote: standing }
          });
          rememberGate(proposed.gate);
          priorRef.current = { utterance: text };
          setPhase("ready");
          pushMessage({
            role: "yehsa",
            text: proposed.card ? offer : "That action is switched off, so I did not send anything.",
            feedbackEligible: false,
            chips: sourceChips(result),
            source: result?.source || null,
            hits: result?.hits || null,
            pictures: answerPictures(pictureManifest, result?.symbol).map((image) => ({
              id: image.id,
              href: imageHref(image.file),
              attribution: creditLine(image),
              sourceName: pictureSourceName(image),
              sourceUrl: image.sourceUrl || "",
              licenseUrl: image.licenseUrl || "",
              warning: image.warning
            })),
            card: proposed.card,
            question: text,
            symbol: result?.symbol || null,
            learnedId: result?.learnedId || null
          });
          return;
        }
        if (askedModel && !provider) {
          const reply = result?.text || "No model is connected, so nothing was sent. Add one under Me, Models. It stays off until you turn it on.";
          priorRef.current = { utterance: text };
          setPhase(result?.answered ? "ready" : "miss");
          pushMessage({ role: "yehsa", text: result?.text ? `${reply} No model is connected, so nothing was sent.` : reply, feedbackEligible: isFeedbackEligible(result), chips: sourceChips(result), source: result?.source || null, question: text, symbol: result?.symbol || null, learnedId: result?.learnedId || null });
          return;
        }
        if (result?.kind === "learned") setLearned(recordLearnedAnswer(learned));
        priorRef.current = { utterance: text };
        const voiced = voiceReply(result, text, threadMem.current);
        // Reuse the chat chips so a suggestion never executes by itself.
        const followUp = result?.answered && nextQuestion(text, result.text);
        threadMem.current = voiced.thread;
        if (!result?.answered && queryAllowed(outboundQuery(text)).ok) {
          // A miss offers Look it up. With live look-ups on, it looks right away; the answer still waits for Keep or Toss.
          setPhase("miss");
          if (web.store.enabled) {
            const id = pushMessage({ role: "yehsa", text: `Not enough evidence in your library to answer this offline. Live look-ups are on, so I'm searching the web now. Only the words "${webLearn.query(text, { homeState: homeStateNow() })}" leave this phone.`, question: text });
            lookUpLive(text, id);
          } else {
            const missId = pushMessage({ role: "yehsa", text: MISS_OFFER, lookupOffer: { question: text }, question: text });
            attachLibrary(missId, text, result, generation);
          }
          return;
        }
        setPhase(result?.answered ? "ready" : "miss");
        const answerId = pushMessage({
          role: "yehsa",
          text: voiced.text,
          parts: result?.kind === "about" || result?.kind === "calculator" ? null : voiced.parts,
          suggestions: followUp ? [{ label: followUp, ask: followUp }, ...(voiced.suggestions || [])] : voiced.suggestions,
          // Yes / Not quite shows only under a real answer to the user's own question.
          feedbackEligible: isFeedbackEligible(result),
          chips: sourceChips(result),
          source: result?.source || null,
          hits: result?.hits || null,
          engine: result?.engine || "ask",
          pictures: answerPictures(pictureManifest, result?.symbol).map((image) => ({
            id: image.id,
            href: imageHref(image.file),
            attribution: creditLine(image),
            sourceName: pictureSourceName(image),
            sourceUrl: image.sourceUrl || "",
            licenseUrl: image.licenseUrl || "",
            warning: image.warning
          })),
          question: text,
          symbol: result?.symbol || null,
          learnedId: result?.learnedId || null,
          resultKind: result?.kind || null,
          answerText: result?.text || null,
          reader: result?.reader || null
        });
        // Integrated answer: passages from other books on the phone join this same bubble (no second reply).
        attachLibrary(answerId, text, result, generation);
        if (speak && result?.text) {
          speakProse(voiced.spoken || result.text, {
            onDone: () => setVoiceNote(null),
            onError: () => setVoiceNote("Reading aloud isn't available here. The answer stays on screen.")
          });
        }
      }).catch((err) => {
        if (askGen.current !== generation) return;
        setPhase("error");
        pushMessage({ role: "yehsa", text: err?.message || "That question could not be read offline." });
      });
    }, 40);
  }

  function ask() {
    setVoiceNote(null);
    runAsk(question, { direct: true });
  }

  // A whole-book answer as a chat message: the text, its pages, and the reader button.
  function bookMessage(got) {
    return { text: got.text, source: got.source || null, chips: sourceChips(got), reader: got.reader || null, chapterLinks: got.chapterLinks || null, feedbackEligible: false };
  }

  // "Summary of X" asked before X was downloaded: answer as soon as the Download finishes.
  function answerPending(item, meta) {
    const req = item.pendingDoc;
    if (!req || !meta?.id) return;
    patchMessage(item.id, { pendingDoc: null });
    loadBook(`doc:${meta.id}`).then((book) => {
      const got = book ? bookAnswer(req, book) : null;
      if (got) pushMessage({ role: "yehsa", ...bookMessage(got) });
    }).catch(() => {});
  }

  function finishListen() {
    if (finishing.current) return;
    const sessionId = micGen.current;
    finishing.current = true;
    const handle = handleRef.current;
    handleRef.current = null;
    pendingStop.current = false;
    setGestureBoth({ phase: "idle", pressedAt: null, action: "none" });
    const afterStop = handle?.stop ? handle.stop() : Promise.resolve(heardRef.current);
    Promise.resolve(afterStop).then((stopped) => {
      if (sessionId !== micGen.current) return;
      finishing.current = false;
      if (!liveRef.current || activeRef.current === false) return;
      const text = stopped || heardRef.current;
      const decision = submitHeard(text, errorRef.current);
      if (!decision.submit) {
        if (decision.notice) setVoiceNote(decision.notice);
        return;
      }
      setVoiceNote(null);
      runAsk(decision.text, { speak: true, direct: true });
    }).catch(() => {
      if (sessionId !== micGen.current) return;
      finishing.current = false;
      if (!liveRef.current || !activeRef.current) return;
      const decision = submitHeard(heardRef.current, errorRef.current);
      if (decision.submit) runAsk(decision.text, { speak: true, direct: true });
      else if (decision.notice) setVoiceNote(decision.notice);
    });
  }

  function beginListen({ lock, pressedAt }) {
    if (startingRef.current || voicePlan?.route === "none" || voicePlan?.route == null || phaseRef.current === "loading") return;
    if (finishing.current) return;
    const sessionId = ++micGen.current;
    startingRef.current = true;
    pendingStop.current = false;
    errorRef.current = null;
    heardRef.current = "";
    silenceSpeakers();
    setGestureBoth({
      phase: lock ? "locked" : "arming",
      pressedAt: lock ? null : pressedAt,
      action: "start"
    });
    Promise.resolve(openMic({
      onDevice: voicePlan?.onDevice === true,
      onTranscript: (text) => {
        if (sessionId !== micGen.current || !activeRef.current) return;
        heardRef.current = text;
        if (liveRef.current) setQuestion(text);
      },
      onError: (code) => {
        if (sessionId !== micGen.current || !activeRef.current) return;
        errorRef.current = code;
      },
      onEnd: (text) => {
        if (sessionId !== micGen.current || !activeRef.current) return;
        if (text) heardRef.current = text;
        if (gestureRef.current.phase === "locked") finishListen();
      }
    })).then((handle) => {
      if (sessionId !== micGen.current || !liveRef.current || !activeRef.current) {
        try {
          handle?.abort?.();
        } catch {
          // The screen is gone.
        }
        return;
      }
      startingRef.current = false;
      if (!handle?.started) {
        setGestureBoth({ phase: "idle", pressedAt: null, action: "none" });
        setVoiceNote(handle?.reason || recognitionErrorNotice(handle?.code || "service-not-allowed"));
        return;
      }
      handleRef.current = handle;
      const released = pendingStop.current || (!lock && gestureRef.current.phase === "idle");
      if (released) {
        finishListen();
        return;
      }
      if (!lock && gestureRef.current.phase === "arming") {
        setGestureBoth(reduceVoiceGesture(gestureRef.current, { type: "hearing" }));
      }
    }).catch(() => {
      if (sessionId !== micGen.current) return;
      startingRef.current = false;
      setGestureBoth({ phase: "idle", pressedAt: null, action: "none" });
      setVoiceNote(recognitionErrorNotice("service-not-allowed"));
    });
  }

  function onMicIn() {
    if (voicePlan?.route !== "native-speech" && voicePlan?.route !== "web-speech") return;
    if (phaseRef.current === "loading") return;
    pointerUsed.current = true;
    const next = reduceVoiceGesture(gestureRef.current, { type: "press-in", at: Date.now() });
    if (next.action === "stop") {
      setGestureBoth(next);
      if (handleRef.current) finishListen();
      else pendingStop.current = true;
      return;
    }
    beginListen({ lock: false, pressedAt: next.pressedAt });
  }

  function onMicOut() {
    if (gestureRef.current.phase !== "arming" && gestureRef.current.phase !== "listening") return;
    const next = reduceVoiceGesture(gestureRef.current, { type: "press-out", at: Date.now() });
    setGestureBoth(next);
    if (next.action === "stop") {
      if (handleRef.current) finishListen();
      else pendingStop.current = true;
    }
  }

  function onMicPress() {
    if (pointerUsed.current) {
      pointerUsed.current = false;
      return;
    }
    if (voicePlan?.route !== "native-speech" && voicePlan?.route !== "web-speech") return;
    if (phaseRef.current === "loading") return;
    if (gestureRef.current.phase === "idle") {
      beginListen({ lock: true, pressedAt: null });
      return;
    }
    setGestureBoth({ phase: "idle", pressedAt: null, action: "stop" });
    if (handleRef.current) finishListen();
    else pendingStop.current = true;
  }

  const canListen = voicePlan?.route === "native-speech" || voicePlan?.route === "web-speech";
  const micLabel = voiceButtonLabel({
    gesture: gesture.phase,
    canListen,
    checked: voicePlan != null
  });
  const listening = gesture.phase === "arming" || gesture.phase === "listening" || gesture.phase === "locked";

  function patchMessage(id, patch) {
    setMessages((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
    if (patch?.text) {
      try {
        commitConverse(rememberAnswer(converseRef.current, String(patch.text), {
          source: patch.source,
          chips: patch.chips,
          hits: patch.hits,
          passages: patch.libraryPassages
        }));
      } catch { /* the reply still shows */ }
    }
  }

  // Yehsa's integrated answer: verified passages from the library, added to the answer already on
  // screen within a short budget, or not at all. Offline; skipped for safety, medical and number answers.
  function attachLibrary(id, question, result, generation) {
    // R16.1: starts only after the answer has rendered, steps aside between books, and stops the
    // moment a newer question is asked, so typing the next question never waits on it.
    const stale = () => askGen.current !== generation;
    libraryPassages(question, result, { isStale: stale, afterRender: () => new Promise((resolve) => InteractionManager.runAfterInteractions(() => resolve())) }).then((got) => {
      if (!got?.passages?.length || askGen.current !== generation) return;
      patchMessage(id, { libraryPassages: got.passages, libraryLead: got.lead });
    }).catch(() => {});
  }

  // Yes: saved quietly as a learned note, thanked in place. No new bubble.
  function onHelpful(item) {
    // R8: a Yes keeps the answer as a learned note only for the field notes' own answers. Web,
    // document, book and learned-note answers are already kept where they came from.
    const keep = !item.learnedId && savesAsLearned(item.resultKind);
    let next = item.learnedId ? markHelpful(learned, item.learnedId) : keep ? saveHelpfulAnswer(learned, {
      question: item.question,
      text: item.answerText || item.text,
      title: item.title,
      symbol: item.symbol
    }) : learned;
    const pair = phraseFromFeedback(item.question, item.symbol);
    if (pair) next = rememberPhrase(next, pair.from, pair.to);
    setLearned(next);
    patchMessage(item.id, { feedback: keep ? "thanks" : "thanks-only" });
  }

  // Not quite: opens the reason box under that answer. Nothing posts to the thread.
  function onNotRight(item) {
    patchMessage(item.id, { feedback: "asking", reason: null, detail: "" });
  }

  function sendNotRight(item) {
    let next = item.learnedId ? markNotRight(learned, item.learnedId) : learned;
    next = recordFeedback(next, { question: item.question, symbol: item.symbol, verdict: "not-quite", reason: item.reason || null });
    const detail = String(item.detail || "").trim();
    if (detail) {
      next = approveLearned(next, proposeLearned({
        title: String(item.question || "Your correction").slice(0, 80),
        text: detail,
        source: "your correction",
        question: item.question || ""
      }));
    }
    setLearned(next);
    patchMessage(item.id, { feedback: "thanks" });
  }

  useEffect(() => {
    if (!onActions) return;
    onActions({
      settings: gate.settings,
      log: gate.log,
      toggle(type) {
        rememberGate(setActionEnabled(gateRef.current, type, gateRef.current.settings?.[type] !== true));
      },
      undo(id) {
        onUndo(id);
      }
    });
  }, [gate, onActions]);

  const latest = messages.length ? messages[messages.length - 1] : null;
  const pendingCard = gate.pending ? true : false;
  useEffect(() => {
    // The compact Ask chip on other tabs shows only this summary. It never
    // opens a second thread.
    onSummary?.({ pending: pendingCard, busy: phase === "loading" });
  }, [messages, pendingCard, phase]);

  return (
    <View style={styles.chatWrap}>
      <ScreenHeader compact title={profile?.value?.name ? "Ask " + profile.value.name : "Ask"} />
      <ScrollView ref={threadRef} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
        {messages.length === 0 ? (
          <View style={styles.bubbleYehsa}>
            <Text style={styles.bubbleText}>{profile?.value?.user ? "Hi, " + profile.value.user + ". " : ""}I'm {profile?.value?.name || "Yehsa"}. I work on this phone, offline. Ask me something, and I'll check with you before I change a thing.</Text>
            <Action label="Personalize Yehsa" tone="quiet" onPress={openProfile} />
            <Action label="Browse all tools and settings" tone="quiet" onPress={onOpenCommand} />
            <View style={styles.chips}>
              {["I need shelter", "Stop heavy bleeding", "What's the weather trend?"].map((starter) => (
                <Pressable key={starter} accessibilityRole="button" accessibilityLabel={starter} onPress={() => runAsk(starter)} style={styles.suggestChip}>
                  <Text style={styles.suggestText}>{starter}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {messages.map((item) => (
          <View key={item.id} style={item.role === "you" ? styles.bubbleYou : item.docFound ? [styles.bubbleYehsa, styles.resultsBubble] : styles.bubbleYehsa}>
            {item.parts && item.aside ? <Text style={styles.bubbleText}>{item.aside}</Text> : null}
            {item.role === "yehsa" && item.parts ? <AnswerBody parts={item.parts} /> : <Text style={styles.bubbleText}>{item.text}</Text>}
            {item.role === "yehsa" && item.engine ? <Text accessibilityLabel={`Answered by ${item.engine}`} style={styles.engineTag}>{item.engine}</Text> : null}
            {item.reasoned && item.reasonResult ? (
              <View style={styles.answerChips} accessibilityRole="radiogroup" accessibilityLabel="Answer length">
                {[["concise", "Concise"], ["detailed", "Detailed"], ["deep", "Deep"]].map(([depth, label]) => {
                  const on = (item.reasonDepth || "concise") === depth;
                  return (
                    <Pressable key={depth} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => patchMessage(item.id, reasonMessage(item.reasonResult, depth))} style={[styles.suggestChip, on && styles.suggestOn]}>
                      <Text style={[styles.suggestText, on && styles.suggestTextOn]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {item.pictures?.length ? (
              <View style={styles.cardRow}>
                {item.pictures.map((picture) => (
                  <View key={picture.id}>
                    {pictureSource(picture.href.split("/").pop()) ? <Image accessibilityLabel={friendlySource(picture.id)} source={pictureSource(picture.href.split("/").pop())} style={styles.thumb} /> : <Text style={styles.bubbleText}>Picture not included</Text>}
                    <Pressable accessibilityRole="button" accessibilityLabel="Picture credits" onPress={() => setCredits(picture)} style={styles.info}>
                      <Ionicons name="information-circle" size={18} color={colors.brass} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            {item.role === "yehsa" && item.suggestions?.length ? (
              <View style={styles.answerChips}>
                {followUps(item.suggestions).map((chip) => (
                  <Pressable key={chip.label} accessibilityRole="button" accessibilityLabel={chip.label} onPress={() => (chip.go ? onGo?.(chip.go) : runAsk(chip.ask))} style={styles.suggestChip}>
                    <Text style={styles.suggestText}>{chip.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {item.role === "yehsa" && item.libraryPassages?.length ? <LibraryPassages passages={item.libraryPassages} lead={item.libraryLead !== false} kicker={item.libraryKicker || null} numbered={Boolean(item.libraryNumbered)} startOpen={item.reasonDepth !== "concise"} onOpen={openReader} /> : null}
            {item.role === "yehsa" ? <SourcesFold source={item.source ? `Source: ${item.source}` : ""} chips={item.chips} label={friendlySource} /> : (item.chips?.length ? <SourcesFold chips={item.chips} label={friendlySource} /> : null)}
            {item.role === "yehsa" && item.feedbackEligible === true ? (
              <FeedbackNote
                item={item}
                onYes={() => onHelpful(item)}
                onNotQuite={() => onNotRight(item)}
                onReason={(reason) => patchMessage(item.id, { reason: item.reason === reason ? null : reason })}
                onDetail={(detail) => patchMessage(item.id, { detail })}
                onSend={() => sendNotRight(item)}
                onCancel={() => patchMessage(item.id, { feedback: null, reason: null, detail: "" })}
              />
            ) : null}
            {item.role === "yehsa" && item.docFound ? <DocumentResults found={item.docFound} onSaved={item.pendingDoc ? (line, meta) => answerPending(item, meta) : undefined} /> : null}
            {item.role === "yehsa" && item.chapterLinks?.length ? (
              <View style={styles.answerChips}>
                {item.chapterLinks.slice(0, 24).map((c, i) => (
                  <Pressable key={`${i}-${c.page}`} accessibilityRole="button" accessibilityLabel={`Open ${c.label} in the reader`} onPress={() => openReader(c.bookId, c.page)} style={styles.suggestChip}>
                    <Text style={styles.suggestText}>{c.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {item.role === "yehsa" && item.reader ? (
              <View style={styles.cardRow}>
                <Action label={`Open in reader at page ${item.reader.page}`} tone="quiet" onPress={() => openReader(item.reader.bookId, item.reader.page)} />
              </View>
            ) : null}
            {item.role === "yehsa" && item.lookupOffer ? (
              <LookupOffer
                question={item.lookupOffer.question}
                done={item.lookupDone}
                live={false}
                onSaved={(note) => patchMessage(item.id, { lookupDone: note })}
              />
            ) : null}
            {item.role === "yehsa" && item.reviewNoteId ? (() => {
              const note = web.store.notes.find((entry) => entry.id === item.reviewNoteId && entry.status === "waiting");
              return note
                ? <AnswerReview note={note} sent={item.reviewSent} onDone={(note2) => patchMessage(item.id, { reviewDone: note2 })} />
                : <Quiet>{item.reviewDone || "Reviewed. See Me, Learned."}</Quiet>;
            })() : null}
            {item.card && gate.pending?.id === item.card.id ? (
              <View style={styles.card}>
                <Text style={styles.bubbleText}>{item.card.label}</Text>
                <View style={styles.cardRow}>
                  <Action label="Approve" onPress={() => onApprove(item.card.id)} />
                  <Action label="Edit" tone="quiet" onPress={() => setQuestion(item.card.label)} />
                  <Action label="Decline" tone="clay" onPress={() => onDecline(item.card.id)} />
                </View>
              </View>
            ) : null}
            {item.undoId ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Undo" onPress={() => onUndo(item.undoId)}>
                <Text style={styles.undoLink}>Undo</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {profile?.error ? <Quiet>{profile.error}</Quiet> : null}
        {phase === "loading" ? <Text style={styles.typing}>Looking through the notes…</Text> : null}
        {notice ? <Quiet>{notice}</Quiet> : null}
        {voiceNote ? <Quiet>{voiceNote}</Quiet> : null}
      </ScrollView>
      {notes.length ? <Quiet>{`${notes.length} note${notes.length === 1 ? "" : "s"} saved on this phone.`}</Quiet> : null}
      <View style={styles.composer}>
        <TextInput
          accessibilityLabel="Message"
          value={question}
          onChangeText={(draft) => {
            abortMic();
            setQuestion(draft);
          }}
          multiline autoCorrect={false} spellCheck={false}
          placeholder="Message Yehsa"
          placeholderTextColor={colors.muted}
          style={styles.composerInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={canListen ? "Mic" : micLabel}
          accessibilityHint="Hold to talk, or tap once to keep listening and tap again to ask."
          onPressIn={onMicIn}
          onPressOut={onMicOut}
          onPress={onMicPress}
          disabled={!canListen || phase === "loading"}
          style={styles.iconButton}
        >
          <Ionicons name="mic" size={22} color={listening ? colors.clay : colors.brassInk} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={ask} disabled={phase === "loading"} style={styles.iconButton}>
          <Ionicons name="send" size={20} color={colors.brassInk} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Hear the answer" onPress={() => {
          const last = [...messages].reverse().find((item) => item.role === "yehsa" && item.text);
          if (!last) return;
          speakProse(last.text, {
            onDone: () => setVoiceNote(null),
            onError: () => setVoiceNote("Reading aloud isn't available here. The answer stays on screen.")
          });
        }} style={styles.iconButtonQuiet}>
          <Ionicons name="volume-high" size={20} color={colors.ink} />
        </Pressable>
      </View>
      {credits ? (
        <View style={styles.credits}>
          <Text style={styles.bubbleText}>{credits.attribution}</Text>
          <Quiet>{credits.warning || `Picture credit. Source: ${credits.sourceName || "see the picture's source page"}. Resized and converted to WebP for this app.`}</Quiet>
          {credits.licenseUrl ? <Quiet>{`License: ${credits.licenseUrl}`}</Quiet> : null}
          {credits.sourceUrl ? <Quiet>{`Original: ${credits.sourceUrl}`}</Quiet> : null}
          <Action label="Close" tone="quiet" onPress={() => setCredits(null)} />
        </View>
      ) : null}
    </View>
  );
}

const FEEDBACK_REASONS = ["Didn't answer my question", "Too vague", "Something was wrong", "Missing a step"];

function FeedbackNote({ item, onYes, onNotQuite, onReason, onDetail, onSend, onCancel }) {
  if (item.feedback === "thanks") {
    return <Text accessibilityLiveRegion="polite" style={styles.feedbackThanks}>Thanks. I saved that on this phone.</Text>;
  }
  if (item.feedback === "thanks-only") {
    return <Text accessibilityLiveRegion="polite" style={styles.feedbackThanks}>Thanks.</Text>;
  }
  if (item.feedback === "asking") {
    return (
      <View style={styles.feedbackBox}>
        <Text style={styles.feedbackPrompt}>What was off? Optional.</Text>
        <View style={styles.feedbackReasons}>
          {FEEDBACK_REASONS.map((reason) => {
            const on = item.reason === reason;
            return (
              <Pressable
                key={reason}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => onReason(reason)}
                style={[styles.reasonChip, on && styles.reasonChipOn]}
              >
                <Text style={[styles.reasonText, on && styles.reasonTextOn]}>{reason}</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          accessibilityLabel="Anything else"
          value={item.detail || ""}
          onChangeText={onDetail}
          placeholder="Anything else? (optional)"
          placeholderTextColor={colors.muted}
          multiline
          style={styles.feedbackInput}
        />
        <View style={styles.cardRow}>
          <Action label="Send" onPress={onSend} />
          <Action label="Cancel" tone="quiet" onPress={onCancel} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.feedbackRow}>
      <Text style={styles.feedbackPrompt}>Was this useful?</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Yes, this was useful" onPress={onYes} style={styles.feedbackLink}>
        <Text style={styles.feedbackLinkText}>Yes</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Not quite" onPress={onNotQuite} style={styles.feedbackLink}>
        <Text style={styles.feedbackLinkClay}>Not quite</Text>
      </Pressable>
    </View>
  );
}

function ResultText({ result }) {
  if (!result?.text) return null;
  if (result.tone === "quiet") return <Quiet live>{result.text}</Quiet>;
  return <Prose live tone={result.tone === "warn" ? "warn" : undefined}>{result.text}</Prose>;
}

class MapBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail?.();
  }
  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

function LandPane({ sharingPosition, active, fullScreen = false, onFullScreen, onSos, position, setPosition, onConsent, waypoints, track, onMapTap, mapPacks, setMapPacks, layersRequest, huntRequest, windRequest, routeRequest, display, onDisplay, onParty, onBefore, onOpenTool, onLogSighting }) {
  const [layersOpen, setLayersOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [hunt, setHunt] = useState(false);
  const [fieldOpen, setFieldOpen] = useState(false);
  const [huntDetail, setHuntDetail] = useState("");
  useBackLayer(hunt, () => setHunt(false));
  useBackLayer(layersOpen, () => setLayersOpen(false));
  useBackLayer(aboutOpen, () => setAboutOpen(false));
  useEffect(() => {
    if (huntRequest) setHunt(true);
  }, [huntRequest]);
  useEffect(() => {
    if (layersRequest) setLayersOpen(true);
  }, [layersRequest]);
  const [declination, setDeclination] = useState("0");
  const [importNote, setImportNote] = useState("");
  const [mapFailed, setMapFailed] = useState(false);
  const [fixAt, setFixAt] = useState(0);
  const [sheetFrac, setSheetFrac] = useState(0.72);
  const sheetPan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8,
    onPanResponderRelease: (_, gesture) => setSheetFrac((current) => nextSheetFraction(current, gesture.dy))
  })).current;
  const [tilePort, setTilePort] = useState(null);
  const [elevNote, setElevNote] = useState("");
  const [mapStyle, setMapStyle] = useState("standard");
  useEffect(() => {
    AsyncStorage.getItem("yehsa.map.style.v1").then((raw) => {
      if (raw === "standard" || raw === "terrain" || raw === "simple" || raw === "night") setMapStyle(raw);
    }).catch(() => {});
  }, []);
  const storeMapStyle = (next) => {
    setMapStyle(next);
    AsyncStorage.setItem("yehsa.map.style.v1", String(next)).catch(() => {});
  };
  // Terrain shading (R7): a real switch on the relief drawn into the packs, kept on this phone.
  const [shading, setShading] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem("yehsa.map.shading.v1").then((raw) => { if (raw === "off") setShading(false); }).catch(() => {});
  }, []);
  const toggleShading = () => setShading((value) => {
    AsyncStorage.setItem("yehsa.map.shading.v1", value ? "off" : "on").catch(() => {});
    return !value;
  });
  const [focus, setFocus] = useState(null);
  const [focusKey, setFocusKey] = useState(0);
  const [host, setHost] = useState(initialHost);
  const camera = useRef(null);
  const areaState = useAreas();
  const downloads = usePackDownloads({ store: mapPacks, setStore: setMapPacks });
  // Built-in roads (offline) and property lines for the Hunt map (online, then saved).
  const extras = useMapExtras({ active: Boolean(active && hunt) });
  const [gps, setGps] = useState(initialGpsMap);
  // R6: one location setting. The map watches GPS only when Settings, Location is on.
  const [pinned, setPinned] = useState(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const [northKey, setNorthKey] = useState(0);
  const [courseUp, setCourseUp] = useState(true);
  const [mapHeading, setMapHeading] = useState(0);
  useBackLayer(fullScreen, () => onFullScreen?.(false));
  const [backgroundGps, setBackgroundGps] = useState(false);
  const consented = position?.consent === true;
  const origin = gps.follow && gps.fix
    ? gps.fix
    : (gps.fix || (consented && position.status === "locked" && position.fix ? position.fix : { latitude: 0, longitude: 0 }));
  const held = pinned || gps.fix || (consented && position.status === "locked" ? position.fix : null);
  const crumbs = gps.track.length ? gps.track : track;
  // Search, destination, route and Start (regular Map only; the Hunt view keeps its own taps).
  const routeOrigin = useMemo(() => (held ? { latitude: held.latitude, longitude: held.longitude, accuracy: gps.accuracyM } : null), [held?.latitude, held?.longitude, gps.accuracyM]);
  const nav = useRoute({
    origin: routeOrigin,
    nearFallback: () => (camera.current?.center ? { longitude: camera.current.center[0], latitude: camera.current.center[1] } : null)
  });
  const gpsWanted = mapWatchesGps({ consent: consented, active, navOn: Boolean(nav.nav?.on), background: backgroundGps, pinned: Boolean(pinned) });
  const turnOnLocation = () => requestLocation({ position, confirm: confirmLocation, onConsent });
  const locState = recenterState({ consent: consented, fix: held, follow: gps.follow, pinned: Boolean(pinned), navOn: Boolean(nav.nav?.on) });
  const fixKey = held ? `${Number(held.latitude).toFixed(4)},${Number(held.longitude).toFixed(4)}` : "";
  useEffect(() => { if (fixKey) setFixAt(Date.now()); }, [fixKey]);
  const fresh = mapFreshness({ consent: consented, status: pinned ? "locked" : (gps.status || position?.status), fixAt, now: Date.now(), tilesReady: Boolean(tilePort), mapFailed });
  function onLocationButton() {
    if (!consented) {
      turnOnLocation();
      return;
    }
    if (!pinned) setGps((current) => recenterOnMe(current));
    setRecenterKey((key) => key + 1);
  }
  const [stepsOpen, setStepsOpen] = useState(false);
  useBackLayer(stepsOpen, () => setStepsOpen(false));
  useBackLayer(Boolean(nav.results), () => nav.setResults(null));
  const routeView = useMemo(() => routeMapView(nav.route, nav.destination), [nav.route, nav.destination]);
  const routeViewThin = useMemo(() => routeMapView(nav.route, nav.destination, { maxPoints: 400 }), [nav.route, nav.destination]);
  useEffect(() => {
    if (!routeRequest?.query) return;
    setHunt(false);
    setLayersOpen(false);
    nav.runSearch(routeRequest.query, { autoPick: true, profile: routeRequest.profile });
    if (!consented) setImportNote("Turn on location so the route starts where you are.");
  }, [routeRequest?.id]);
  useEffect(() => {
    if (!nav.nav?.on) return;
    setGps((current) => recenterOnMe(current));
    setCourseUp(true);
    setRecenterKey((key) => key + 1);
  }, [nav.nav?.on]);
  // The native map view is built only while this screen shows, and fresh each time it shows again.
  useEffect(() => {
    setHost((current) => nextHost(current, Boolean(active)));
  }, [active]);
  const layers = useMemo(() => mapLayers({
    store: mapPacks,
    areas: areaState.areas,
    port: tilePort,
    style: mapStyle,
    mode: display?.mode || "field",
    night: display?.night || "red",
    roads: { on: extras.roadsOn, shape: extras.roadLines },
    shading
  }), [mapPacks, areaState.areas, tilePort, mapStyle, display?.mode, display?.night, extras.roadsOn, extras.roadLines, shading]);
  const about = useMemo(() => mapAbout({ store: mapPacks, areas: areaState.areas, roads: Boolean(layers.roads) }), [mapPacks, areaState.areas, layers.roads]);
  const [metersHere, setMetersHere] = useState(null);
  useEffect(() => {
    let live = true;
    if (!held || !areaState.areas.length) {
      setMetersHere(null);
      return undefined;
    }
    elevationFromAreas(areaState.areas.filter((area) => area.rendered), held.longitude, held.latitude)
      .then((meters) => live && setMetersHere(meters)).catch(() => {});
    return () => {
      live = false;
    };
  }, [held?.latitude, held?.longitude, areaState.areas]);

  useEffect(() => {
    let live = true;
    if (Platform.OS === "web") return undefined;
    startTileServer().then((next) => {
      if (live && next) setTilePort(next);
    }).catch(() => {
      if (live) setMapFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);

  function showBox(box) {
    if (!box) return;
    setFocus(box);
    setFocusKey((key) => key + 1);
    setLayersOpen(false);
  }

  // The scent cone, marks, and the Marks and Wind sheets for the Hunt view.
  const huntMap = useHuntMap({
    on: hunt,
    onParty,
    held,
    cameraCenter: () => (camera.current?.center ? { longitude: camera.current.center[0], latitude: camera.current.center[1] } : null),
    onFocusBox: box => { setGps(current => noteUserPan(current)); showBox(box); },
    onLogSighting
  });
  // Turning Hunt on frames you (or your first stand) closely instead of the whole pack.
  useEffect(() => {
    if (!hunt) return;
    const box = huntFocus(held, huntMap.marks);
    if (box) showBox(box);
  }, [hunt]);
  useEffect(() => {
    if (!windRequest) return;
    setHunt(true);
    setLayersOpen(false);
    huntMap.openWind();
  }, [windRequest]);

  useEffect(() => {
    if (!consented || !gpsWanted) {
      if (!consented) {
        setGps(revokeGpsConsent());
        setPinned(null);
      }
      return undefined;
    }
    let live = true;
    let stop = () => {};
    // Follow starts once, when location is first turned on. Coming back to the tab, or the watch
    // restarting, keeps the camera where the user left it.
    setGps((current) => (current.consent ? current : grantGpsConsent(initialGpsMap())));
    watchPlatformGps({
      consent: true,
      background: backgroundGps,
      stationaryUpdates: sharingPosition,
      onUpdate(coords) {
        if (!live) return;
        setGps((current) => {
          const base = current.consent ? current : grantGpsConsent(current);
          const next = applyGpsSample(base, coords);
          if (next.status === "locked") {
            setPosition((place) => place.consent === true
              ? { ...applySatelliteReading(place, { route: "expo-location", fix: coords }), sampleAt: next.seenAt }
              : place);
          }
          return next;
        });
      }
    }).then((handle) => {
      if (!live) {
        handle.stop();
        return;
      }
      stop = handle.stop;
      if (!handle.started && handle.reason) setImportNote(handle.reason);
    });
    const timer = setInterval(() => setGps((current) => markSignalLost(current, Date.now())), 5000);
    return () => {
      live = false;
      clearInterval(timer);
      stop();
    };
  }, [consented, gpsWanted, backgroundGps, setPosition, sharingPosition]);

  const layerRows = [
    { id: "location", label: "Location", on: consented, hint: "The same switch as Settings, Location. Turning it on asks first.", onToggle: () => (consented ? turnLocationOff({ onConsent }) : turnOnLocation()) },
    { id: "roads", label: "Roads and street names", on: extras.roadsOn, available: extras.roadsAvailable, onToggle: () => extras.setRoadsOn(!extras.roadsOn) },
    { id: "parcels", label: "Property lines", on: extras.parcelsOn, available: Boolean(hunt && extras.parcelsAvailable), why: hunt ? "Not on this phone" : "On the Hunt map", onToggle: () => extras.setParcelsOn(!extras.parcelsOn) },
    { id: "terrain", label: "Terrain shading", on: layers.terrain?.ok ? layers.terrain.shading : false, available: Boolean(layers.terrain?.ok), why: layers.terrain?.why, hint: "Hills and valleys from the relief in your map packs. Off makes the picture flat and light.", onToggle: toggleShading },
    { id: "hunt", label: "Hunt view", on: hunt, hint: "Scent cone, marks and property lines. Nothing is shared.", onToggle: () => setHunt((value) => !value) }
  ];

  return (
    <View style={[styles.mapPane, fullScreen && { paddingHorizontal: 0, paddingBottom: 0 }]}>
      {!fullScreen && !hunt ? <ScreenHeader compact title="Map" /> : null}
      {!fullScreen && !hunt ? (
      <View style={styles.mapStatus}>
        <StatusPill label={pinned ? "Position locked" : gpsStatusLabel(gps)} tone={pinned || gps.status === "locked" ? "good" : gps.status === "lost" ? "warn" : undefined} />
        <View style={styles.freshRow}>
          <Ionicons name={fresh.icon} size={16} color={colors.ink} />
          <StatusPill label={fresh.label} tone={fresh.key === "live" ? "good" : fresh.key === "stale" || fresh.key === "unavailable" ? "warn" : undefined} />
        </View>
        {!consented ? (
          <Action label="Turn on location" style={styles.mapGps} onPress={turnOnLocation} accessibilityHint="Asks first. This is the same switch as Settings, Location." />
        ) : null}
      </View>
      ) : null}
      {!hunt && !nav.nav?.on && !fullScreen ? <RouteSearchBar r={nav} /> : null}
      {hunt && !fullScreen ? (
        <View style={styles.huntBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.huntKicker}>HUNT</Text>
            <View style={styles.freshRow}>
              <Ionicons name={fresh.icon} size={14} color={colors.ink} />
              <Text style={styles.huntGps}>{fresh.label}{gps.accuracyM ? ` ${Math.round(gps.accuracyM)}m` : ""}</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="SOS emergency" accessibilityHint="Opens the emergency screen. Nothing is called or sent until you confirm." onPress={onSos} style={styles.huntSos}>
            <Text style={styles.huntSosText}>SOS</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Exit hunt mode" onPress={() => setHunt(false)} style={styles.huntExit}><Text style={styles.huntExitText}>Exit</Text></Pressable>
        </View>
      ) : null}
      <View style={styles.mapFill}>
        {shouldMountMap(host, layers) && !mapFailed ? (
          <MapBoundary onFail={() => setMapFailed(true)}>
            <OfflineMap
              key={mapViewKey(host)}
              fill
              layers={layers}
              fix={held}
              follow={gps.follow}
              headingDeg={gps.headingDeg}
              navOn={Boolean(nav.nav?.on)}
              followCourse={Boolean(nav.nav?.on && courseUp)}
              recenterKey={recenterKey}
              northKey={northKey}
              onUserPan={() => setGps((current) => (current.follow ? noteUserPan(current) : current))}
              focus={focus}
              focusKey={focusKey}
              initialCamera={camera.current}
              onCamera={(event) => {
                camera.current = rememberCamera(camera.current, event);
                extras.onView(event);
                const turn = Math.round(Number(event?.properties?.heading) || 0);
                setMapHeading((value) => (value === turn ? value : turn));
              }}
              parcels={hunt && extras.parcelsOn ? extras.parcels : null}
              attribution={layers.attribution}
              onFail={() => setMapFailed(true)}
              overlay={huntMap.overlay}
              route={hunt ? null : routeView}
              onMarkPress={huntMap.onMarkPress}
              onMarkDragEnd={huntMap.onMarkDragEnd}
              onLongPress={hunt ? huntMap.onMapLongPress : nav.dropPin}
              onAbout={() => { huntMap.closeSheets(); setLayersOpen(false); setAboutOpen(true); }}
              onPress={(point) => {
                if (hunt) huntMap.onMapPress(point);
                if (onMapTap) onMapTap(point);
                elevationFromAreas(areaState.areas.filter((area) => area.rendered), point.longitude, point.latitude)
                  .then((meters) => setElevNote(meters == null ? "No elevation for that spot yet." : `About ${Math.round(meters)} m at that spot.`))
                  .catch(() => {});
              }}
            />
          </MapBoundary>
        ) : layers.empty && !(hunt && huntMap.overlay.markers.length) && !(nav.route && !hunt) ? (
          <View style={styles.emptyMap} accessibilityLabel="No map pack yet">
            <Text accessibilityRole="header" style={styles.emptyTitle}>No map pack yet</Text>
            <Text style={styles.emptyBody}>Download a region to see land, water, and terrain. The map stays quiet until a pack is on this phone.</Text>
            <Action label="Layers and packs" onPress={() => setLayersOpen(true)} />
          </View>
        ) : (
        <LandscapeMap
          fill
          origin={hunt && !held && huntMap.overlay.markers.length ? huntMap.overlay.markers[0] : origin}
          focus={hunt ? focus : null}
          focusKey={focusKey}
          held={held}
          waypoints={waypoints}
          track={crumbs}
          features={packShapes(mapPacks || emptyPackStore())}
          declination={declination}
          follow={gps.follow}
          headingDeg={gps.headingDeg}
          accuracyM={gps.accuracyM}
          nav={gps.nav ? { ...gps.nav, name: gps.target?.name } : null}
          navTarget={gps.target}
          onRecenter={() => setGps((current) => recenterOnMe(current))}
          onUserPan={() => setGps((current) => noteUserPan(current))}
          overlay={huntMap.overlay}
          route={hunt ? null : routeViewThin}
          onMarkPress={huntMap.onMarkPress}
          onLongPress={hunt ? huntMap.onMapLongPress : nav.dropPin}
          onTap={hunt ? huntMap.onMapPress : undefined}
          onWaypoint={(point) => {
            if (onMapTap) onMapTap(point);
            setImportNote(`Point ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}. Open Ask and tap Approve to save it.`);
          }}
        />
        )}
        {huntMap.overlays}
        <MapRail
          top={hunt ? 8 : nav.nav?.on ? 132 : 10}
          full={fullScreen}
          onFull={(value) => onFullScreen?.(value)}
          loc={{ state: locState, onPress: onLocationButton }}
          canPin={consented && Boolean(held) && !nav.nav?.on}
          pinned={Boolean(pinned)}
          onPin={() => setPinned((current) => (current ? null : pinFix(held)))}
          heading={mapHeading}
          onNorth={() => { if (nav.nav?.on) setCourseUp(false); setNorthKey((key) => key + 1); }}
          hunt={hunt}
          compactHunt={hunt && !fullScreen}
          onWind={huntMap.openWind}
          onMarks={huntMap.openMarks}
          marksCount={huntMap.marks.length}
          layerRows={layerRows}
          onMoreLayers={() => setLayersOpen(true)}
          onSos={onSos}
        />
        {!hunt ? <NavBanner r={nav} onRecenter={onLocationButton} /> : null}
        {!hunt ? <RouteResults r={nav} /> : null}
      </View>
      {hunt && !fullScreen ? (
        <View style={styles.fieldSheet}>
          <HuntHud position={position} onOpenTool={onOpenTool} onOpenWind={huntMap.openWind} open={huntDetail} setOpen={(value) => { setFieldOpen(false); setHuntDetail(value); }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Field controls" accessibilityState={{ expanded: fieldOpen }} onPress={() => { setHuntDetail(""); setFieldOpen((value) => !value); }} style={styles.sheetGrab}>
            <Text style={styles.huntKicker}>{fieldOpen ? "Hide field controls" : "Field controls"}</Text>
          </Pressable>
          {fieldOpen ? (
            <View>
              <View style={styles.huntTools}>
                <Action label={huntMap.marks.length ? `Marks ${huntMap.marks.length}` : "Marks"} tone="quiet" style={styles.mapToolButton} onPress={huntMap.openMarks} accessibilityHint="Your stands, trails, bedding and sightings on the map." />
                <Action label={huntMap.partyCount ? `Party · ${huntMap.partyCount}` : "Party"} tone="quiet" style={styles.mapToolButton} onPress={huntMap.openParty} />
              </View>
              <View style={styles.huntTools}>
                <Action label="Prepare" tone="quiet" style={styles.mapToolButton} onPress={onBefore} accessibilityHint="Before you go." />
                <Action label="Packs" tone="quiet" style={styles.mapToolButton} onPress={() => setLayersOpen(true)} accessibilityHint="Map pack downloads and storage. Overlay toggles stay on Layers." />
              </View>
              {extras.parcelsOn && extras.parcelText ? <Text style={styles.aboutLine}>{extras.parcelText}</Text> : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {!hunt && !nav.nav?.on ? (
        <RouteCard
          r={nav}
          hasFix={Boolean(held)}
          onTurnOnGps={turnOnLocation}
          onShowSteps={() => setStepsOpen(true)}
        />
      ) : null}
      {!fullScreen && !hunt ? (
      <View style={styles.mapTools}>
        <Action label="Layers and packs" tone="quiet" style={styles.mapToolButton} onPress={() => setLayersOpen(true)} accessibilityHint="Map packs, elevation, declination, waypoints, and import." />
        <Action label="Hunt" tone="quiet" style={styles.mapToolSmall} onPress={() => setHunt(true)} accessibilityHint="Shows the hunt view on the map. Nothing is shared." />
      </View>
      ) : null}
      {huntMap.sheets}
      {stepsOpen && !hunt ? <StepsSheet route={nav.route} onClose={() => setStepsOpen(false)} /> : null}
      {aboutOpen ? (
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.sheetHead}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>About this map</Text>
            <Action label="Close" tone="quiet" style={styles.sheetClose} onPress={() => setAboutOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.sheetScroll}>
            {about.lines.map((line) => <Text key={line} style={styles.aboutLine}>{line}</Text>)}
            <Quiet>{about.credit}</Quiet>
            <Quiet>Search and routes use a road and place list built into Yehsa for the map-pack states: © OpenStreetMap contributors, ODbL 1.0. Online search and routes are on by default and can be turned off in the Map search (Photon by Komoot, OSM Nominatim, and OSRM on routing.openstreetmap.de). No traffic data. No owner names.</Quiet>
            {extras.parcelsOn ? <Quiet>Property lines (Hunt map): approximate, not a legal survey. From free state parcel services; see Layers and packs for each state's source and license.</Quiet> : null}
                      </ScrollView>
        </View>
      ) : null}
      {layersOpen ? (
        <View style={[styles.sheet, { maxHeight: `${Math.round(sheetFrac * 100)}%` }]} accessibilityViewIsModal>
          <View {...sheetPan.panHandlers} style={styles.sheetGrabRow}>
            <View style={styles.sheetGrab} accessibilityLabel="Drag to resize the sheet" />
          </View>
          <View style={styles.sheetHead}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>Layers and packs</Text>
            <Action label="Close" tone="quiet" style={styles.sheetClose} onPress={() => setLayersOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.sheetScroll} keyboardShouldPersistTaps="handled">
            <Action label="Before you go" tone="quiet" onPress={() => { setLayersOpen(false); onBefore?.(); }} />
            <MapLayersSection extras={extras} />
            <Text style={styles.sectionLabel}>Download this area</Text>
            <DownloadArea
              center={held || null}
              areas={areaState.areas}
              listRef={areaState.listRef}
              onCommit={areaState.commit}
              drawing={areaState.drawing}
              pending={areaState.pending}
              onRemove={areaState.remove}
              onUndo={areaState.undo}
              onShow={showBox}
            />
            {consented ? (
              <Action label={backgroundGps ? "Background GPS on" : "Foreground GPS only"} tone="quiet" onPress={() => setBackgroundGps((value) => !value)} />
            ) : null}
            {waypoints.map((point) => (
              <Action
                key={point.name}
                label={`Navigate to ${point.name}`}
                tone="quiet"
                onPress={() => setGps((current) => startNavigation(current, point))}
              />
            ))}
            <Field label="Declination from your map, east positive" value={declination} onChangeText={setDeclination} placeholder="0" />
            <Quiet>{metersHere == null ? elevationNear(mapPacks || emptyPackStore(), held).text : `About ${Math.round(metersHere)} m here.`}</Quiet>
            {elevNote ? <Quiet>{elevNote}</Quiet> : null}
            {importNote ? <Quiet>{importNote}</Quiet> : null}
            <MapPacksSheet
              store={mapPacks}
              setStore={setMapPacks}
              areas={areaState.areas}
              downloads={downloads}
              style={mapStyle}
              onStyle={storeMapStyle}
              onShowPack={showBox}
              onClose={() => setLayersOpen(false)}
            />
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function HudCard({ label, value, sub }) {
  return (
    <View style={styles.hudCard} accessibilityLabel={`${label}: ${value}. ${sub}`}>
      <Text style={styles.hudLabel}>{label.toUpperCase()}</Text>
      <Text style={styles.hudValue}>{value}</Text>
      <Text style={styles.hudSub}>{sub}</Text>
    </View>
  );
}

// Maintenance checks stay out of the field screens. Off until someone turns it on here.
function DeveloperRow({ onOpen }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem("yehsa.developer.checks.v1").then((raw) => { if (raw === "on") setOn(true); }).catch(() => {});
  }, []);
  const toggleDev = (value) => {
    setOn(value === true);
    AsyncStorage.setItem("yehsa.developer.checks.v1", value ? "on" : "off").catch(() => {});
  };
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
        <Text style={styles.bubbleText} accessibilityRole="header">Developer</Text>
        <Switch accessibilityLabel="Show developer checks" value={on} onValueChange={toggleDev} />
      </View>
      {on ? <CorpusHealth /> : <Quiet>Checks for the people who build Yehsa. Off by default.</Quiet>}
      {on && onOpen ? <Action label="AI speed test (airplane mode)" tone="quiet" onPress={() => onOpen("bench")} /> : null}
      <KeyboardDebugSwitch />
    </View>
  );
}

// R12: prints the keyboard numbers (source, keyboard height, window, frame, lift) at the top of the
// screen, so a screenshot shows why if a text box ever sits under the keyboard. Off by default; saved.
function KeyboardDebugSwitch() {
  const on = useKeyboardDebugOn();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
      <Text style={styles.bubbleText}>Show keyboard debug</Text>
      <Switch
        accessibilityLabel="Show keyboard debug"
        value={on}
        onValueChange={(next) => {
          setKeyboardDebug(next);
          AsyncStorage.setItem(KEYBOARD_DEBUG_KEY, next ? "on" : "off").catch(() => {});
        }}
      />
    </View>
  );
}

function DisplayPane({ display, onChange, onBack, backLabel }) {
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Display" lead="Saved on this phone. The chips at the top of each tab change it in one tap too." onBack={onBack} backLabel={backLabel} />
      <Text style={styles.sectionLabel}>Mode</Text>
      <ModeButtons display={display} onChange={onChange} />
      <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Night color</Text>
      <View style={styles.modeRow}>
        {NIGHT_TINTS.map((tint) => {
          const on = display.night === tint.id;
          return (
            <Pressable
              key={tint.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Night ${tint.label}`}
              onPress={() => onChange({ ...display, night: tint.id })}
              style={[styles.modeButton, webPointer, on && styles.modeButtonOn]}
            >
              <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={18} color={on ? colors.brassInk : colors.ink} />
              <Text style={[styles.modeText, on && styles.modeTextOn]}>{tint.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Quiet>Red keeps night vision best. Amber is easier to read for some color vision.</Quiet>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: display.largeText }}
        accessibilityLabel="Larger text"
        onPress={() => onChange({ ...display, largeText: !display.largeText })}
        style={[styles.switchRow, webPointer, { marginTop: 12 }]}
      >
        <Text style={styles.switchLabel}>Larger text</Text>
        <Ionicons name={display.largeText ? "checkbox" : "square-outline"} size={24} color={colors.ink} />
        <Text style={styles.switchState}>{display.largeText ? "On" : "Off"}</Text>
      </Pressable>
    </ScrollView>
  );
}

// Field, Sunlight, Night: each one tap. Word and icon, never color alone.
function ModeButtons({ display, onChange, compact }) {
  return (
    <View style={styles.modeRow}>
      {DISPLAY_MODES.map((mode) => {
        const on = display.mode === mode.id;
        return (
          <Pressable
            key={mode.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${mode.label} mode`}
            onPress={() => onChange(setMode(display, mode.id))}
            style={[styles.modeButton, compact && styles.modeButtonCompact, webPointer, on && styles.modeButtonOn]}
          >
            <Ionicons name={mode.icon} size={18} color={on ? colors.brassInk : colors.ink} />
            <Text style={[styles.modeText, on && styles.modeTextOn]}>{mode.label}</Text>
            {on ? <Ionicons name="checkmark" size={16} color={colors.brassInk} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function HelpersPane({ position, onConsent, models, onOpen, onBack, backLabel }) {
  const consented = position?.consent === true;
  const [passagesOn, setPassagesOn] = useLibraryPassagesSetting();
  const [reasoningOn, setReasoningOn] = useReasoningSetting();
  const modelOn = Boolean(models?.selectedId);
  const rows = [
    { id: "location", label: "Location", state: consented ? "On" : "Off", toggle: () => (consented ? onConsent(false) : requestLocation({ position, confirm: confirmLocation, onConsent })) },
    { id: "models", label: "Model", state: modelOn ? "On" : "Off", open: "models" },
    { id: "radio", label: "Radio scan", state: "Off until you tap Scan", open: null },
    { id: "voice", label: "Microphone", state: "Only while you hold Mic", open: null }
  ];
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Helpers" lead="Each helper shows whether it is on, and how to turn it off." onBack={onBack} backLabel={backLabel} />
      <View style={styles.helperRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.switchLabel}>Also in your library</Text>
          <Text style={styles.note}>{passagesOn ? "On: verified quotes from your books and documents can join an answer. Offline; no network." : "Off: answers show only Yehsa's core answer."}</Text>
        </View>
        <Switch accessibilityLabel="Also in your library passages" value={passagesOn} onValueChange={setPassagesOn} />
      </View>
      <View style={styles.helperRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.switchLabel}>{REASONING_SETTING_LABEL}</Text>
          <Text style={styles.note}>{reasoningOn ? "On: questions across books get numbered quotes, and a verdict only when a strict rule gives one. Offline; no network." : "Off: Ask answers as it always has, without reasoning across books."}</Text>
        </View>
        <Switch accessibilityLabel={REASONING_SETTING_LABEL} value={reasoningOn} onValueChange={setReasoningOn} />
      </View>
      {rows.map((row) => (
        <View key={row.id} style={styles.helperRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>{row.label}</Text>
            <Text style={styles.note}>{row.state}</Text>
          </View>
          {row.toggle ? (
            <Action label={consented ? "Turn off" : "Turn on"} tone="quiet" style={styles.helperAction} onPress={row.toggle} />
          ) : row.open ? (
            <Action label="Open" tone="quiet" style={styles.helperAction} onPress={() => onOpen(row.open)} />
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

// A scannable answer: a short opener, a bold summary, numbered steps, folded detail, then one offer.
function AnswerBody({ parts }) {
  const [open, setOpen] = useState({});
  return (
    <View style={{ gap: 8 }}>
      {parts.opener ? <Text style={styles.bubbleText}>{parts.opener}</Text> : null}
      {parts.sections.map((section, index) => {
        const shape = section.shape;
        return (
          <View key={index} style={{ gap: 6 }}>
            {section.title ? <Text accessibilityRole="header" style={styles.answerTitle}>{section.title}</Text> : null}
            {shape.summary ? <Text style={[styles.bubbleText, styles.answerSummary]}>{shape.summary}</Text> : null}
            {shape.steps.map((step, number) => (
              <View key={number} style={styles.stepRow}>
                <Text style={[styles.bubbleText, styles.stepNum]}>{number + 1}.</Text>
                <Text style={[styles.bubbleText, { flex: 1 }]}>{step}</Text>
              </View>
            ))}
            {shape.notes.map((note, n) => <Text key={n} style={styles.bubbleText}>{note}</Text>)}
            {shape.folded.map((fold) => {
              const key = `${index}-${fold.label}`;
              const on = open[key] === true;
              return (
                <View key={key}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={fold.label} onPress={() => setOpen((current) => ({ ...current, [key]: !on }))} style={styles.foldRow}>
                    <Text style={styles.foldText}>{fold.label}</Text>
                    <Ionicons name={on ? "chevron-up" : "chevron-down"} size={18} color={colors.brassText} />
                  </Pressable>
                  {on ? <Text style={[styles.bubbleText, { marginTop: 4 }]}>{fold.text}</Text> : null}
                </View>
              );
            })}
          </View>
        );
      })}
      {parts.offer ? <Text style={styles.bubbleText}>{parts.offer}</Text> : null}
    </View>
  );
}

function AskChip({ summary, onPress }) {
  const line = summary?.pending
    ? "An action is waiting for Approve in Ask"
    : summary?.busy
      ? "Looking through the notes…"
      : "Ask Yehsa anything...";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={summary?.pending ? "Open Ask. An action is waiting for Approve." : "Ask Yehsa anything"}
      onPress={onPress}
      style={({ pressed }) => [styles.askChip, webPointer, summary?.pending && styles.askChipPending, pressed && styles.sosPressed]}
    >
      <Ionicons name={summary?.pending ? "alert-circle-outline" : "chatbubble-ellipses-outline"} size={18} color={colors.ink} />
      <Text numberOfLines={1} style={styles.askChipText}>{line}</Text>
      {summary?.pending ? <Text style={styles.askChipGo}>Open</Text> : <Ionicons name="mic-outline" size={20} color={colors.muted} />}
    </Pressable>
  );
}

function heldPhrase(source) {
  if (source === "typed") return "typed coordinates";
  if (source === "gnss") return "a termux-location GPS fix";
  if (source === "expo-location") return "an Expo Location fix";
  return "a fix";
}

function PositionPane({ position, setPosition, onConsent, onBack, backLabel }) {
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [altitude, setAltitude] = useState("");
  const [shareNote, setShareNote] = useState("Share is a separate action. Nothing is sent when you lock.");
  const [listening, setListening] = useState(false);

  const label = statusLabel(position);
  const tone = position.status === "locked" ? "good" : position.status === "degraded" ? "warn" : undefined;

  async function trySatellite() {
    if (position.consent !== true) {
      setPosition(applySatelliteReading(position, { route: "none", fix: null }));
      return;
    }
    setListening(true);
    try {
      const reading = await readPlatformFix();
      setPosition((current) => (
        // A manual lock, unlock or consent change supersedes this pending fix.
        current === position && current.consent ? applySatelliteReading(current, reading) : current
      ));
    } finally {
      setListening(false);
    }
  }

  const consented = position.consent === true;

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader
        title="Location"
        lead="Your place stays off until you turn it on."
        onBack={onBack}
        backLabel={backLabel}
      />
      <View style={styles.statusBlock}>
        <StatusPill label={position.status === "degraded" ? "Couldn't get a fix" : position.status === "locked" ? "Holding a place" : consented ? "Ready when you ask" : "Place is off"} tone={tone} />
        <Text style={styles.note}>{position.note}</Text>
        {position.status === "locked" && position.fix ? (
          <Text style={styles.fixLine}>
            Held {heldPhrase(position.source)}: {position.fix.latitude.toFixed(5)}, {position.fix.longitude.toFixed(5)}
            {position.fix.altitude != null ? `, ${position.fix.altitude} m` : ""}
            {position.fix.accuracy != null ? `. Accuracy about ${Math.round(position.fix.accuracy)} m` : ""}. Not shared.
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Consent to hold a position"
        accessibilityHint="Turning this off clears the lock, the waypoints, and the track on this screen."
        accessibilityState={{ checked: consented }}
        onPress={() => onConsent(!consented)}
        style={[styles.consentRow, webPointer, consented && styles.consentOn]}
      >
        <View style={styles.consentCopy}>
          <Text style={styles.consentTitle}>I consent to hold a position on this device</Text>
          <Text style={styles.hint}>
            Turning this off clears the lock, the waypoints, and the track on this screen.
          </Text>
        </View>
        <Switch
          pointerEvents="none"
          importantForAccessibility="no"
          accessibilityElementsHidden
          value={consented}
          trackColor={{ false: colors.line, true: colors.moss }}
          thumbColor={consented ? colors.ink : "#d7ddd2"}
        />
      </Pressable>
      <Action
        label={listening ? "Listening for a fix…" : "Try satellite lock"}
        onPress={trySatellite}
        disabled={listening}
        accessibilityHint="Runs only when you tap, and only after consent. Uses termux-location when that bridge exists, otherwise Expo Location."
      />
      <Field label="Latitude" value={lat} onChangeText={setLat} placeholder="45.1" />
      <Field label="Longitude" value={lon} onChangeText={setLon} placeholder="-69.2" />
      <Field label="Altitude in meters (optional)" value={altitude} onChangeText={setAltitude} placeholder="" />
      <Action
        label="Hold these coordinates"
        tone="quiet"
        onPress={() => {
          const raw = { latitude: lat, longitude: lon };
          if (String(altitude).trim()) raw.altitude = altitude;
          setPosition(holdTypedFix(position, raw));
        }}
      />
      <Action label="Unlock" tone="quiet" onPress={() => setPosition(unlockPosition(position))} />
      <View style={styles.group}>
        <Text style={styles.sectionLabel}>Share, separately</Text>
        <Prose>{shareNote}</Prose>
        <Action
          label="Share position"
          tone="clay"
          style={styles.follow}
          onPress={() => {
            const attempt = shareAttempt(position);
            setPosition(attempt.state);
            setShareNote(attempt.message);
          }}
        />
      </View>
      <Text style={styles.foot}>Turn this on yourself. Nothing is shared from this screen.</Text>
    </ScrollView>
  );
}

function peerLabel(peer) {
  const id = peer.address || peer.id || "peer";
  const rssi = typeof peer.rssi === "number" ? `, ${peer.rssi} dBm` : "";
  return `${peer.name} — ${id}${rssi}`;
}

function MeshPane({ mesh, setMesh, owner, position, onBack }) {
  const status = meshScreenStatus(mesh);
  const tone = status.readiness === "linked" ? "good" : status.readiness === "degraded" ? "warn" : undefined;
  const [scanning, setScanning] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [note, setNote] = useState("");
  const [serviceNote, setServiceNote] = useState("The offline phone service does not wait for a position lock.");
  const bound = owner?.recognized === true;
  const positionOff = position?.status !== "locked";

  async function scan() {
    if (scanning) return;
    setScanning(true);
    try {
      const report = await scanWithPlatform();
      setChooser(report.route === "web-bluetooth-chooser");
      setMesh((current) => applyScan(current, report));
    } finally {
      setScanning(false);
    }
  }

  async function connect(peer) {
    const report = await connectRemembered(peer);
    setMesh((current) => applyConnect(current, peer.address || peer.id, report).session);
  }

  async function choose() {
    const result = await chooseYehsaDevice();
    if (!result?.peer || result.radio !== true) {
      setMesh((current) => attachOwner({
        ...current,
        scanned: true,
        degraded: true,
        invoked: false,
        reason: result?.reason || "No Yehsa device was chosen."
      }, current.owner));
      return;
    }
    setMesh((current) => rememberRadioPeer(current, result.peer, {
      radio: true,
      scanMode: "chooser",
      reason: null
    }).session);
  }

  async function keepNote() {
    const queued = queueServiceText(mesh, note);
    setMesh(queued.session);
    if (!queued.ok) {
      setServiceNote(queued.reason || "The note was not kept.");
      return;
    }
    setNote("");
    if (queued.session.link?.primary?.radio === true) {
      const sent = await transmitNote(queued.item.text, queued.session.link?.primary);
      if (sent.sent === true) {
        setMesh((current) => {
          const next = current.outbox.map((item) => (
            item.queuedAt === queued.item.queuedAt
              ? { ...item, transmitted: true, delivered: "queued-on-held-link", positionShared: false }
              : item
          ));
          return { ...current, outbox: next };
        });
        setServiceNote("Queued on the held link. No cipher is claimed. Position was not shared.");
        return;
      }
    }
    setServiceNote("Held on this phone. Not transmitted. A position lock is not required.");
  }

  const pill = !mesh.scanned
    ? "Not scanned yet"
    : status.readiness === "degraded"
      ? "No radio from here"
      : status.readiness === "linked"
        ? "Link held"
        : status.readiness === "heard"
          ? "Peers heard"
          : "No peers";

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader
        title="Scan and radio"
        lead="Look for other Yehsa phones when you ask."
        onBack={onBack}
        backLabel="People"
      />
      <Quiet>To message another Yehsa phone, pair in People, then turn on Nearby (Bluetooth, no internet) or Online on both phones. A Yehsa phone shows up in this scan only while its Nearby is on.</Quiet>
      <View style={styles.statusBlock}>
        <Text style={styles.sectionLabel}>{status.title}</Text>
        <StatusPill label={pill} tone={tone} />
        <Prose>{status.headline}</Prose>
        {status.detail && status.detail !== status.headline ? (
          <Text style={styles.note}>{status.detail}</Text>
        ) : null}
      </View>
      <View style={styles.facts}>
        {status.rows.map((row) => (
          <View key={row.label} style={styles.fact}>
            <Text style={styles.factLabel}>{row.label}</Text>
            <Text style={styles.factValue}>{row.value}</Text>
          </View>
        ))}
      </View>
      <Action
        label={scanning ? "Scanning…" : "Scan for Yehsa peers"}
        onPress={scan}
        disabled={scanning || !bound}
        accessibilityHint="Passive scan when the radio can do it. Does not disconnect a link already held."
      />
      {pill === "No radio from here" ? (
        <Action label="Fix it" tone="quiet" onPress={scan} disabled={scanning || !bound} accessibilityHint="Try the scan again. A missing radio stays unavailable." />
      ) : null}
      {chooser ? (
        <Action
          label="Choose a Yehsa device"
          tone="quiet"
          onPress={choose}
          disabled={!bound}
          accessibilityHint="Browser chooser filtered to Yehsa. Does not disconnect a link already held."
        />
      ) : null}
      <View style={styles.group}>
        <Text style={styles.sectionLabel}>Peers</Text>
        {status.peers.length === 0 ? (
          <Quiet>None remembered from a real scan.</Quiet>
        ) : status.peers.map((peer) => (
          <View key={peer.address || peer.id} style={styles.peer}>
            <Text style={styles.row}>{peerLabel(peer)}</Text>
            <Action
              label={`Connect ${peer.name}`}
              tone="quiet"
              onPress={() => connect(peer)}
              disabled={!bound}
            />
          </View>
        ))}
      </View>
      <View style={styles.group}>
        <Text style={styles.sectionLabel}>Offline phone</Text>
        <Prose>
          {positionOff
            ? "Position is Unlocked. You can still keep a short note here. It is not a call and it is not billed."
            : "Position is held. This note does not share it."}
        </Prose>
        <Text style={styles.note}>
          {mesh.link?.primary?.radio === true
            ? "A link is held. The note is written there only when that peer exposes the Yehsa note characteristic. Otherwise it stays on this phone."
            : "No link is held. The note stays on this phone."}
        </Text>
        <Field
          label="Note for the held link"
          value={note}
          onChangeText={setNote}
          placeholder="Short text. No call and no bill."
          multiline
        />
        <Action label="Keep note on this phone" onPress={keepNote} disabled={!bound} />
        <Text style={styles.note}>{serviceNote}</Text>
        {(mesh.outbox || []).length > 0 ? (
          <View style={styles.outbox}>
            {mesh.outbox.map((item) => (
              <Text key={item.queuedAt} style={styles.row}>
                {item.transmitted ? "Queued on the held link" : "Held on this phone"} — {item.text}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
      <Text style={styles.foot}>
        Termux still uses termux-bluetooth-scan and termux-bluetooth-connect. Android and iOS use the phone radio when this build includes it. The browser keeps Web Bluetooth. A missing radio stays Degraded. No cipher is claimed.
      </Text>
    </ScrollView>
  );
}

function PeoplePane({ mesh, setMesh, owner, position, onChatView, scanRequest, partyRequest, viewRequest }) {
  const [scan, setScan] = useState(false);
  const [party, setParty] = useState(false);
  useBackLayer(party, () => setParty(false));
  useEffect(() => {
    if (partyRequest) setParty(true);
  }, [partyRequest]);
  const [chatView, setChatView] = useState("list");
  useBackLayer(scan, () => setScan(false));
  useEffect(() => {
    if (scanRequest) setScan(true);
  }, [scanRequest]);
  useEffect(() => {
    if (!viewRequest) return;
    setScan(false);
    setParty(false);
  }, [viewRequest?.id]);
  useEffect(() => {
    onChatView?.(!scan && chatView === "chat");
  }, [scan, chatView]);
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.pane, scan && styles.hidden]}>
        <PeerChat
          includeLocation={position?.consent === true && position.status === "locked"}
          fix={position?.consent === true && position.status === "locked" ? position.fix : null}
          header={<ScreenHeader compact title="Connect" />}
          onOpenParty={() => setParty(true)}
          onView={setChatView}
          viewRequest={viewRequest}
          toolbar={(
            <>
              <Action label="Scan and radio" tone="quiet" onPress={() => setScan(true)} accessibilityHint="Look for Yehsa phones nearby. The radio stays off until you scan." />
              <Action label="Hunt party" tone="quiet" onPress={() => setParty(true)} />
            </>
          )}
        />
      </View>
      {party ? (
        <View style={[styles.pane, { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.bg }]}>
          <PartyScreen position={position} mesh={mesh} onBack={() => setParty(false)} />
        </View>
      ) : null}
      {scan ? <MeshPane mesh={mesh} setMesh={setMesh} owner={owner} position={position} onBack={() => setScan(false)} /> : null}
    </View>
  );
}

const styles = themedStyles((colors) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center"
  },
  keyboardFrame: {
    flex: 1,
    width: "100%",
    alignItems: "center"
  },
  column: {
    flex: 1,
    width: "100%",
    maxWidth: 480
  },
  body: {
    flex: 1,
    position: "relative"
  },
  askChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    marginHorizontal: 12,
    marginBottom: 16,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface
  },
  askChipPending: {
    borderColor: colors.brass
  },
  askChipText: {
    flex: 1,
    color: colors.ink,
    fontSize: 15
  },
  mapPane: {
    flex: 1,
    overflow: "hidden",
    paddingTop: Platform.OS === "ios" ? 52 : 8,
    paddingHorizontal: 0,
    paddingBottom: 0
  },
  mapStatus: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 10,
    paddingHorizontal: 16
  },
  sheetGrabRow: { alignItems: "center", paddingTop: 8, minHeight: 48, justifyContent: "center" },
  sheetGrab: {
    alignSelf: "center",
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.lineStrong,
    marginBottom: 8
  },
  mapGps: {
    marginBottom: 0,
    minHeight: 40,
    paddingVertical: 8
  },
  emptyMap: {
    flex: 1,
    margin: 16,
    padding: 20,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    gap: 12
  },
  emptyTitle: { color: colors.ink, fontSize: 20, fontWeight: "700", textAlign: "center" },
  emptyBody: { color: colors.muted, fontSize: 16, lineHeight: 23, textAlign: "center" },
  freshRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  huntBar: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, padding: 6, backgroundColor: colors.surface },
  huntTitle: { width: 72, height: 48, borderRadius: 12, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  huntSos: { minWidth: 52, minHeight: 48, borderRadius: 12, backgroundColor: colors.sos, alignItems: "center", justifyContent: "center" },
  huntSosText: { color: colors.sosInk, fontWeight: "900", fontSize: 14 },
  fieldSheet: { flexShrink: 1, paddingHorizontal: 8, paddingVertical: 4, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: colors.surface },
  sheetGrab: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  huntTools: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginTop: 6 },
  huntBanner: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.bg },
  huntKicker: { color: colors.brassText, fontSize: 12, fontWeight: "800", letterSpacing: 0.6 },
  huntGps: { flex: 1, color: colors.ink, fontSize: 13 },
  huntExit: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  huntExitText: { color: colors.ink, fontSize: 15, fontWeight: "600" },
  mapFill: {
    flex: 1,
    minHeight: 140,
    overflow: "hidden"
  },
  mapTools: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8
  },
  mapToolButton: {
    flex: 1,
    marginBottom: 0
  },
  mapToolSmall: {
    marginBottom: 0,
    minWidth: 96
  },
  hud: {
    marginBottom: 8,
    gap: 6
  },
  hudRow: { flexDirection: "row", gap: 6 },
  hudCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
    padding: 8
  },
  hudLabel: { color: colors.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  hudValue: { color: colors.ink, fontSize: 18, fontWeight: "700", marginTop: 2 },
  hudSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  hudNote: { color: colors.muted, fontSize: 12 },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "80%",
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: colors.lineStrong,
    zIndex: 10,
    elevation: 10
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line
  },
  sheetTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: "600"
  },
  sheetClose: {
    marginBottom: 0
  },
  aboutLine: { color: colors.ink, fontSize: 16, lineHeight: 23, marginBottom: 4 },
  sheetScroll: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 4
  },
  pane: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  },
  hidden: {
    display: "none"
  },
  scroll: {
    paddingTop: 22,
    paddingHorizontal: 22,
    paddingBottom: 40
  },
  answer: {
    marginTop: 8,
    paddingTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    marginBottom: 4
  },
  cue: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 14,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.lineStrong
  },
  hear: {
    marginTop: 16
  },
  idle: {
    marginTop: 6,
    marginBottom: 4
  },
  notice: {
    marginTop: 8,
    marginBottom: 8
  },
  noticeWarn: {
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.clay
  },
  foot: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line
  },
  row: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 24,
    fontVariant: ["tabular-nums"],
    paddingVertical: 4
  },
  note: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22
  },
  fixLine: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 24,
    fontVariant: ["tabular-nums"]
  },
  statusBlock: {
    marginBottom: 18,
    gap: 10
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600"
  },
  facts: {
    marginBottom: 8
  },
  fact: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    gap: 4
  },
  factLabel: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500"
  },
  factValue: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 23
  },
  group: {
    marginTop: 6,
    marginBottom: 8,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    gap: 10
  },
  follow: {
    marginTop: 4
  },
  peer: {
    marginTop: 8
  },
  outbox: {
    marginTop: 4,
    gap: 4
  },
  readout: {
    marginTop: 2,
    marginBottom: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line
  },
  readoutWarn: {
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.clay
  },
  consentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 72,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 18,
    backgroundColor: "transparent"
  },
  consentOn: {
    borderColor: colors.moss,
    backgroundColor: colors.surface
  },
  consentCopy: { flex: 1 },
  consentTitle: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600"
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4
  },
  speech: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14
  },
  liveNote: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    marginTop: -4,
    marginBottom: 14
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent"
  },
  chipOn: {
    backgroundColor: colors.brass,
    borderColor: colors.brass
  },
  chipText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: "600"
  },
  chipTextOn: { color: colors.brassInk },
  tabs: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
    backgroundColor: colors.bg,
    // The system navigation bar inset is already on the root (useSafeAreaInsets).
    paddingBottom: 6
  },
  // Capped safety-red plate with an ink outline. The word SOS is required:
  // under protanopia the red shifts toward gold, so color is not enough.
  sos: {
    minWidth: 72,
    paddingHorizontal: 8,
    minHeight: 64,
    margin: 4,
    marginRight: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.sos,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 10,
    paddingVertical: 6
  },
  sosCap: {
    width: 26,
    height: 6,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: colors.sosInk,
    marginBottom: 4
  },
  sosPressed: { opacity: 0.82 },
  sosText: {
    color: colors.sosInk,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 1
  },
  onboardHost: {},
  trust: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    marginBottom: 16
  },
  trustKicker: { color: colors.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2 },
  trustBadge: {
    alignSelf: "flex-start",
    color: colors.brassInk,
    backgroundColor: colors.brass,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 12,
    fontWeight: "700"
  },
  trustTitle: { color: colors.ink, fontSize: 18, fontWeight: "600" },
  trustLine: { color: colors.ink, fontSize: 16, lineHeight: 23 },
  modeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  modeButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.lineStrong
  },
  modeButtonCompact: { minHeight: 40, paddingHorizontal: 10 },
  modeButtonOn: { backgroundColor: colors.brass, borderColor: colors.ink, borderWidth: 2 },
  modeText: { color: colors.ink, fontSize: 15, fontWeight: "600" },
  modeTextOn: { color: colors.brassInk },
  switchState: { color: colors.muted, fontSize: 14, marginLeft: 8, minWidth: 28 },
  helperRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  helperAction: { marginBottom: 0, minHeight: 44, paddingVertical: 8 },
  askChipGo: { color: colors.brassText, fontSize: 15, fontWeight: "700" },
  tabScroll: { flex: 1 },
  tabScrollContent: { flexGrow: 1 },
  tab: {
    flexGrow: 1,
    flexShrink: 0,
    minWidth: 48,
    minHeight: 64,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 4
  },
  tabOn: {},
  tabMark: {
    width: 28,
    height: 3,
    borderRadius: 2,
    marginBottom: 6,
    backgroundColor: "transparent"
  },
  chatWrap: { flex: 1, paddingHorizontal: 14, paddingTop: Platform.OS === "ios" ? 52 : 22, paddingBottom: 12 },
  thread: { paddingBottom: 12, gap: 10 },
  bubbleYou: { alignSelf: "flex-end", maxWidth: "86%", backgroundColor: colors.youBubble, borderRadius: 16, padding: 12 },
  bubbleYehsa: { alignSelf: "flex-start", maxWidth: "86%", backgroundColor: colors.yehsaBubble, borderRadius: 16, padding: 12 },
  resultsBubble: { width: "100%", maxWidth: "100%", padding: 10 },
  bubbleText: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  engineTag: { color: colors.muted, fontSize: 11, marginTop: 6 },
  typing: { color: colors.brass, marginTop: 8 },
  answerTitle: { color: colors.ink, fontSize: 15, fontWeight: "700", marginTop: 4 },
  answerSummary: { fontWeight: "700" },
  stepRow: { flexDirection: "row", gap: 8 },
  stepNum: { width: 24, color: colors.brassText, fontWeight: "700" },
  foldRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  foldText: { color: colors.brassText, fontSize: 15, fontWeight: "600" },
  suggestChip: { paddingVertical: 9, minHeight: 48, maxWidth: "100%", justifyContent: "center", paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface, marginTop: 6, marginRight: 6 },
  suggestOn: { backgroundColor: colors.brass, borderColor: colors.brass },
  suggestText: { flexShrink: 1, color: colors.ink, fontSize: 14, fontWeight: "600" },
  suggestTextOn: { color: colors.brassInk },
  answerChips: { flexDirection: "row", flexWrap: "wrap", marginTop: 2 },
  thumb: { width: 88, height: 66, borderRadius: 10, backgroundColor: colors.field },
  info: { position: "absolute", right: 4, bottom: 4 },
  sourceChip: { color: colors.muted, fontSize: 12, marginRight: 8 },
  sourceLine: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 6 },
  undoLink: { color: colors.brass, fontSize: 15, marginTop: 6 },
  packCard: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 2, borderColor: colors.lineStrong, padding: 14, gap: 8, marginTop: 10 },
  packHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  packName: { color: colors.ink, fontSize: 16, fontWeight: "600", flex: 1 },
  packState: { color: colors.ink, fontSize: 12, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  packText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  packMeta: { color: colors.muted, fontSize: 13 },
  packBar: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: "hidden" },
  packBarFill: { height: 6, backgroundColor: colors.brass },
  packAbout: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  packAboutLink: { color: colors.brassText, fontSize: 14, fontWeight: "600" },
  feedbackRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.line },
  feedbackPrompt: { color: colors.muted, fontSize: 14, marginRight: 4 },
  feedbackLink: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  feedbackLinkText: { color: colors.brassText, fontSize: 15, fontWeight: "600" },
  feedbackLinkClay: { color: colors.clay, fontSize: 15, fontWeight: "600" },
  feedbackThanks: { color: colors.muted, fontSize: 14, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  feedbackBox: { gap: 10, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  feedbackReasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reasonChip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.lineStrong, justifyContent: "center" },
  reasonChipOn: { borderColor: colors.brass },
  reasonText: { color: colors.ink, fontSize: 14 },
  reasonTextOn: { color: colors.brassText },
  feedbackInput: { minHeight: 48, color: colors.ink, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  iconButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brass, alignItems: "center", justifyContent: "center" },
  iconButtonQuiet: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  credits: { backgroundColor: colors.surface, borderRadius: 16, padding: 12, gap: 8, marginTop: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  switchLabel: { color: colors.ink, fontSize: 16, flex: 1 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  composerInput: { flex: 1, minWidth: 0, paddingVertical: 10, maxHeight: 120, minHeight: 48, color: colors.ink, backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 12 },
  card: { marginTop: 8, gap: 8 },
  cardRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tabMarkOn: {
    backgroundColor: colors.brass
  },
  tabText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.2
  },
  tabTextOn: {
    color: colors.brassText
  }
}));
