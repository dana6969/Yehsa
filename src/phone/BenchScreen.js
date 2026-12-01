// About > Developer > AI speed test. Runs the fixed question set through the real offline Ask core
// and Yehsa's integrated answer on this phone, and shows the clock readings: cold start (first
// question after launch, models loading), time to first useful answer, full-answer time, memory,
// storage, and accuracy. Turn on airplane mode first; any network request during the run is
// refused and counted. Results are kept on this phone and can be copied as text.
import React, { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system";
import { Action, Prose, Quiet, ScreenHeader, themedStyles } from "./ui.js";
import { BENCH_QUESTIONS } from "../../symbolic/integrated/bench_questions.js";
import { runBench } from "../../symbolic/integrated/bench_core.js";
import { benchIo, blockNetwork, readMemory, reasonBenchIo, storageReport } from "./bench_io.js";
import { REASON_BENCH, reasonBenchText, runReasonBench } from "../../symbolic/reason/bench_reason.js";
import { meaningState } from "./meaning_provider";
import { benchFusion } from "./bench_fusion";

const RESULTS = `${FileSystem.documentDirectory || ""}yehsa-bench.json`;

export function benchSummaryText(r) {
  if (!r) return "";
  const f = r.fusion;
  const lines = [
    `Yehsa AI speed test ${r.version} - ${r.when}`,
    `Phone: RAM ${r.totalRamMB ?? "?"} MB, free at start ${r.availMB ?? "?"} MB. Models warm at start: ${r.warmAtStart ? "yes (not a cold start)" : "no (cold)"}`,
    `Network requests during run: ${r.networkRequests} (must be 0)`,
    `Cold: first answer ${r.coldFirstMs} ms, full ${r.coldFullMs} ms`,
    `Warm first answer: median ${r.warmFirstMedianMs} ms, p90 ${r.warmFirstP90Ms} ms`,
    `Warm full answer: median ${r.warmFullMedianMs} ms, p90 ${r.warmFullP90Ms} ms, max ${r.maxFullMs} ms`,
    `Full answer within 2 s: ${r.under2s}/${r.questions}`,
    `Core answer correct: ${r.coreCorrect}/${r.questions}`,
    `Library passages: ${r.passagesAdded} added on ${r.withLibraryPassage} questions, ${r.passagesOnTopic} on topic, ${r.passagesWrong} off topic, ${r.passagesVerified} verified word for word`,
    `Memory: app ${r.startRssMB ?? "?"} MB at start, peak ${r.peakRssMB ?? "?"} MB`,
    `Storage: free ${r.freeMB ?? "?"} MB; the integrated answer adds no files (it reuses the meaning model and indexes already in the app)`
  ];
  if (f) {
    lines.push(`Small model (${r.fuseModel}): load ${r.fuseLoadMs ?? "?"} ms, file ${r.fuseFileMB ?? "?"} MB, first token median ${f.firstTokenMedianMs} ms, total median ${f.totalMedianMs} ms, p90 ${f.totalP90Ms} ms, grounded ${f.keptGrounded}/${f.runs}, dropped sentences ${f.droppedSentences}`);
  }
  if (r.reasoning) lines.push(reasonBenchText(r.reasoning));
  return lines.join("\n");
}

export default function BenchScreen({ onBack, backLabel }) {
  const [state, setState] = useState({ running: false, progress: "", result: null, note: "" });
  useEffect(() => {
    FileSystem.readAsStringAsync(RESULTS).then((text) => setState((s) => ({ ...s, result: s.result || JSON.parse(text) }))).catch(() => {});
  }, []);

  async function run({ fuse = false } = {}) {
    const net = blockNetwork();
    setState({ running: true, progress: "Starting...", result: null, note: "" });
    try {
      const warmAtStart = meaningState().embedder;
      await readMemory();
      let fusion = null;
      if (fuse) {
        setState((s) => ({ ...s, progress: "Loading the small model..." }));
        fusion = await benchFusion();
        if (!fusion?.ok) {
          setState({ running: false, progress: "", result: null, note: fusion?.reason || "The small model is not in this build." });
          return;
        }
      }
      const io = { ...benchIo({ fuse: fusion?.fuse || null }), network: net.count };
      const result = await runBench(BENCH_QUESTIONS, io, {
        fuse,
        onRow: (row, i, n) => setState((s) => ({ ...s, progress: `${i}/${n}: ${row.q} - ${row.fullMs} ms` }))
      });
      const reasoning = await runReasonBench(reasonBenchIo(), {
        onRow: (row, i, n) => setState((s) => ({ ...s, progress: `Reasoning ${i}/${n}: ${row.q} - ${row.ms} ms` }))
      });
      const storage = await storageReport();
      const full = {
        ...result,
        reasoning,
        when: new Date().toISOString(),
        warmAtStart,
        freeMB: storage.freeBytes ? Math.round(storage.freeBytes / 1048576) : null,
        fuseModel: fusion?.model || null,
        fuseLoadMs: fusion?.loadMs ?? null,
        fuseFileMB: fusion?.fileMB ?? null
      };
      await FileSystem.writeAsStringAsync(RESULTS, JSON.stringify(full)).catch(() => {});
      setState({ running: false, progress: "", result: full, note: "" });
    } catch (err) {
      setState({ running: false, progress: "", result: null, note: `The test stopped: ${err?.message || err}` });
    } finally {
      net.restore();
      await (async () => {})();
    }
  }

  const r = state.result;
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="AI speed test" lead="Real clock readings on this phone. Turn on airplane mode first." onBack={onBack} backLabel={backLabel} />
      <Prose>{`${BENCH_QUESTIONS.length} fixed questions go through the same offline Ask and the integrated library answer, then ${REASON_BENCH.length} reasoning cases (ordinary answers and questions that compare or connect sources). For a true cold start, close Yehsa fully, reopen it, and come straight here before asking anything.`}</Prose>
      <View style={styles.row}>
        <Action label={state.running ? "Running..." : "Run speed test"} disabled={state.running} onPress={() => run()} />
        {benchFusion.available ? <Action label="Run with small model" tone="quiet" disabled={state.running} onPress={() => run({ fuse: true })} /> : null}
      </View>
      {state.progress ? <Quiet live>{state.progress}</Quiet> : null}
      {state.note ? <Quiet live>{state.note}</Quiet> : null}
      {r ? (
        <View style={styles.card}>
          <Text selectable style={styles.mono}>{benchSummaryText(r)}</Text>
          <Action label="Copy results" tone="quiet" onPress={() => Clipboard.setStringAsync(`${benchSummaryText(r)}\n\n${r.rows.map((x) => `${x.id}: first ${x.firstMs} ms, full ${x.fullMs} ms, core ${x.coreOk ? "ok" : "MISS"}, passages ${x.onTopic}/${x.added}${x.fused ? `, model ${Math.round(x.fused.totalMs)} ms` : ""}`).join("\n")}${r.reasoning ? `\n${r.reasoning.rows.map((x) => `${x.id} (${x.group}, pass ${x.pass}): ${x.ms} ms, quotes ${x.quotes}, analysis ${x.analysis}, ${x.confidence || (x.answered ? "answered" : "no answer")}`).join("\n")}` : ""}`)} />
          {r.rows.map((x) => (
            <View key={x.id} style={styles.item}>
              <Text style={styles.q}>{`${x.q}`}</Text>
              <Text style={styles.small}>{`first ${x.firstMs} ms · full ${x.fullMs} ms · core ${x.coreOk ? "correct" : "missed"} · passages ${x.onTopic}/${x.added}${x.rssMB ? ` · ${x.rssMB} MB` : ""}`}</Text>
              {x.quotes.map((line) => <Text key={line} style={styles.small}>{`  ${line}`}</Text>)}
              {x.fused ? <Text style={styles.small}>{`  model ${Math.round(x.fused.totalMs)} ms (first token ${Math.round(x.fused.firstTokenMs ?? 0)} ms): ${x.fused.checked?.text || "(nothing grounded kept)"}`}</Text> : null}
            </View>
          ))}
          {r.reasoning?.rows?.map((x) => (
            <View key={`r-${x.pass}-${x.id}`} style={styles.item}>
              <Text style={styles.q}>{`${x.q}`}</Text>
              <Text style={styles.small}>{`${x.group} · pass ${x.pass} · ${x.ms} ms · ${x.group === "complex" ? `${x.quotes} quotes from ${x.sources} sources, ${x.analysis} analysis lines, ${x.confidence || "no answer"}` : (x.answered ? "answered" : "no answer")}`}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = themedStyles((c) => ({
  scroll: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: 180, gap: 10 },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  card: { borderWidth: 1, borderColor: c.line, borderRadius: 14, backgroundColor: c.surface, padding: 12, gap: 8 },
  mono: { color: c.ink, fontSize: 13, lineHeight: 19 },
  item: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6, gap: 2 },
  q: { color: c.ink, fontSize: 14, fontWeight: "600" },
  small: { color: c.muted, fontSize: 12, lineHeight: 17 }
}));
