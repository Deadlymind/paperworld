"use client";
import { FolderOpen, Link2, Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cleanText, limits, toCode } from "@/engine/design";
import { type Found, nothing, type Partners, partnersAt } from "@/engine/hit";
import { usualView } from "@/engine/table";
import { t } from "@/i18n";
import { type Command, copy, save, toast, useCommands, useIntake } from "@/kit";
import { useLocale } from "@/use-locale";
import { edgeText, shapeName } from "@/words";
import { plainLens, type Press } from "./Board";
import { fileOf, type Format, formats } from "./exports";
import type { Marked } from "./Lit";
import { type Memory, ModelView, type Stage } from "./ModelView";
import { PrintBar } from "./PrintBar";
import { PrintPages } from "./PrintPages";
import { type PanelId, Panels, panels } from "./panels/Panels";
import { SheetsView } from "./SheetsView";
import { type Steps, StepView } from "./StepView";
import { modelOf, useModel } from "./useModel";
import { type Arriving, useWork, type Work } from "./useWork";
import "./workshop.css";

const nobody: ReadonlySet<number> = new Set();

function Toolbar({ work, onPick }: { work: Work; onPick: () => void }) {
  const { design, history, draft, change } = work;
  const own = design.shape.kind === "own";
  const share = () => {
    const code = toCode(design);
    if (!code) {
      toast(t("A model from a file is too large for a link."), { description: t("Save it as OBJ or STL and pass the file on instead.") });
      return;
    }
    // Whoever gets it may still have the classic design, which cannot read it.
    void copy(`${location.origin}/editor/?look=new#m=${code}`, t("Copied a link to {name}", { name: design.title || shapeName(design.shape) }));
  };
  return (
    <div className="toolbar">
      <h1 className="unseen">Workshop</h1>
      <label className="model-name">
        <span className="unseen">Name of the model</span>
        <input
          type="text"
          data-user-content=""
          maxLength={limits.title}
          value={design.title ?? ""}
          placeholder={shapeName(design.shape)}
          onChange={(event) => {
            const title = cleanText(event.currentTarget.value, limits.title);
            change(({ title: _, ...rest }) => (title ? { ...rest, title } : rest), "title");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
          }}
        />
      </label>
      <p className="kept" data-refused={draft.refused || undefined}>
        {draft.refused ? null : draft.pending ? "Saving" : draft.savedAt ? "Kept in this browser" : null}
        {/* Only this is read out: the words above change with every step. */}
        <span role="status">{draft.refused ? "This browser does not keep your work. Save it as a file." : ""}</span>
      </p>
      <div className="tool-group">
        <button type="button" className="tool-button" aria-label="Undo" title="Undo" disabled={!history.canUndo} onClick={history.undo}>
          <Undo2 size={21} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="tool-button" aria-label="Redo" title="Redo" disabled={!history.canRedo} onClick={history.redo}>
          <Redo2 size={21} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="tool-button worded" onClick={onPick}>
          <FolderOpen size={20} strokeWidth={2} aria-hidden="true" />
          <span>Open file</span>
        </button>
        <button type="button" className="tool-button worded" aria-disabled={own || undefined} onClick={share}>
          <Link2 size={20} strokeWidth={2} aria-hidden="true" />
          <span>Copy link</span>
        </button>
      </div>
    </div>
  );
}

function Arrival({ arriving: { name, share }, onStop }: { arriving: Arriving; onStop: () => void }) {
  const percent = share === null ? null : Math.round(share * 100);
  return (
    <div className="arrival" role="status">
      <strong>{t("Opening {name}", { name })}</strong>
      <span>{percent === null ? "Reading the file" : t("Reducing it to faces that can be folded: {count} %", { count: percent })}</span>
      <progress max={100} value={percent ?? undefined} aria-label={t("Opening {name}", { name })} />
      <button type="button" className="button button-white" onClick={onStop}>
        Cancel
      </button>
    </div>
  );
}

export function Workshop() {
  const language = useLocale();
  // The work asks for another file after a bad one, and the file field hands files to the work.
  const asking = useRef<() => void>(() => undefined);
  const work = useWork(useCallback(() => asking.current(), []));
  const { design, history, change } = work;
  const intake = useIntake({ accept: ".obj,.stl", dropText: t("Drop to unfold it into paper"), onFiles: ([file]) => work.open(file) });
  useEffect(() => {
    asking.current = intake.pick;
  });
  const { model, busy } = useModel(design);
  // Until the visitor's own model is here, the table stays empty. See `waitForWork`.
  const here = work.settled && !busy;
  useLayoutEffect(() => {
    if (here) delete document.documentElement.dataset.fetching;
  }, [here]);

  const [panel, setPanel] = useState<PanelId>("shape");
  const [folded, setFolded] = useState(false);
  const [side, setSide] = useState<"model" | "sheets">("model");
  const [pointed, setPointed] = useState<Found>(nothing);
  const [pinned, setPinned] = useState<number | null>(null);
  const [selected, setSelected] = useState(nobody);
  const [step, setStep] = useState(0);
  const [making, setMaking] = useState<Format | null>(null);

  // Faces and edges of another solid are other faces and edges.
  const { solid, net } = model;
  const [of, setOf] = useState(solid);
  if (of !== solid) {
    setOf(solid);
    setPointed(nothing);
    setPinned(null);
    setSelected(nobody);
    setStep(0);
  }
  const at = Math.min(step, net.steps.length);
  const gluing = panel === "gluing";

  const stage = useRef<Stage>(null);
  const steps = useRef<Steps>(null);
  const memory = useRef<Memory>({ open: 0, apart: 0, view: usualView(design.shape), lens: plainLens });

  const current = gluing && at < net.steps.length ? net.seams[net.steps[at].seam].edge : null;
  const edge = pointed.edge ?? current ?? pinned;
  const lit = useMemo<Partners | undefined>(() => (edge === null ? undefined : partnersAt(model, edge)), [model, edge]);
  const marked = useMemo<Marked>(() => ({ lit, pointed: gluing || pointed.edge !== null ? null : pointed.face, selected: gluing ? nobody : selected }), [lit, pointed, selected, gluing]);

  const point = useCallback((found: Found | null) => setPointed((before) => (found && before.face === found.face && before.edge === found.edge ? before : (found ?? nothing))), []);
  const press = (found: Found, { more }: Press, from: "model" | "sheets") => {
    const partners = found.edge === null ? undefined : partnersAt(model, found.edge);
    if (gluing) {
      const next = net.steps.findIndex(({ seam }) => net.seams[seam].edge === found.edge);
      if (next >= 0) setStep(next);
      return;
    }
    if (partners && found.edge !== null) {
      const again = pinned === found.edge;
      setPinned(again ? null : found.edge);
      if (from === "sheets" && !again) stage.current?.show(partners.ends.map((end) => end.face));
      return;
    }
    const { face } = found;
    if (face === null) {
      setPinned(null);
      setSelected(nobody);
      return;
    }
    setPinned(null);
    const next = new Set(more ? selected : []);
    if (selected.has(face) && (more || selected.size === 1)) next.delete(face);
    else next.add(face);
    setSelected(next);
    if (from === "sheets" && next.has(face)) stage.current?.show([face]);
    setPanel("colour");
    setFolded(false);
  };
  const select = useCallback((faces: readonly number[]) => {
    setSelected(new Set(faces));
    stage.current?.show(faces);
  }, []);

  const make = async (format: Format): Promise<File> => fileOf(format, await modelOf(design), memory.current);
  const download = async (format: Format) => {
    if (making) return;
    setMaking(format);
    try {
      const file = await make(format);
      save(file, file.name);
    } catch {
      toast.error(t("The file could not be made."), { description: t("Try a smaller model, or close other tabs to give the browser more room.") });
    } finally {
      setMaking(null);
    }
  };
  const resetFaces = () =>
    change((now) => {
      const faces = { ...now.faces };
      for (const id of selected) delete faces[id];
      return { ...now, faces };
    });

  const [file, edit, view, board] = [t("File"), t("Edit"), t("View"), t("Model")];
  const commands: Command[] = [
    { id: "print", title: t("Print"), group: file, keys: "mod+p", run: () => window.print() },
    ...(Object.keys(formats) as Format[]).map((format): Command => ({ id: format, title: t(formats[format].title), group: file, keys: format === "pdf" ? "mod+s" : undefined, run: () => void download(format), also: formats[format].ending })),
    { id: "open", title: t("Open STL or OBJ"), group: file, keys: "mod+o", run: intake.pick },
    { id: "undo", title: t("Undo"), group: edit, keys: "mod+z", run: history.undo, when: history.canUndo, whileWriting: false },
    { id: "redo", title: t("Redo"), group: edit, keys: ["mod+shift+z", "mod+y"], run: history.redo, when: history.canRedo, whileWriting: false },
    { id: "clear", title: t("Select nothing"), group: edit, keys: "escape", when: selected.size > 0 || pinned !== null, run: () => {
      setSelected(nobody);
      setPinned(null);
    } },
    { id: "reset", title: t("Reset the selected faces"), group: edit, keys: ["delete", "backspace"], when: !gluing && [...selected].some((id) => design.faces[id]), run: resetFaces },
    { id: "toggle", title: gluing ? t("Glue the next edge") : t("Pull the model apart or close it"), group: view, keys: "space", run: () => (gluing ? steps.current?.forward() : stage.current?.toggle()) },
    { id: "scatter", title: t("Separate faces"), group: view, when: !gluing, run: () => stage.current?.scatter() },
    { id: "camera", title: t("Reset camera"), group: view, when: !gluing, run: () => stage.current?.reset() },
    ...panels.map(({ id, title }): Command => ({ id: `panel-${id}`, title: t("Go to {name}", { name: t(title) }), group: view, run: () => {
      setPanel(id);
      setFolded(false);
    } })),
  ];
  // The model answers these by itself while it has the focus. Here they are only listed.
  const onModel = [
    { id: "turn", title: t("Turn the model"), group: board, keys: ["left", "right", "up", "down"] },
    { id: "closer", title: t("Zoom in"), group: board, keys: "plus" },
    { id: "farther", title: t("Zoom out"), group: board, keys: "-" },
    { id: "straight", title: t("Reset camera"), group: board, keys: "0" },
  ];
  useCommands([...commands, ...onModel]);

  const note = useMemo(() => {
    void language;
    return lit ? edgeText(model, lit) : null;
  }, [model, lit, language]);

  return (
    <div className="workshop" data-side={side}>
      <Toolbar work={work} onPick={intake.pick} />
      <div className="workbench" data-busy={busy || undefined}>
        <div className="halves">
        <fieldset className="sides">
          <legend className="unseen">What to show</legend>
          <label>
            <input type="radio" name="side" checked={side === "model"} onChange={() => setSide("model")} />
            <span>Model</span>
          </label>
          <label>
            <input type="radio" name="side" checked={side === "sheets"} onChange={() => setSide("sheets")} />
            <span>Sheets</span>
          </label>
        </fieldset>
        <section className="half half-model" aria-label="Model">
          {gluing ? <StepView model={model} at={at} onStep={setStep} onPress={(found, how) => press(found, how, "model")} steps={steps} /> : <ModelView model={model} marked={marked} onPoint={point} onPress={(found, how) => press(found, how, "model")} stage={stage} memory={memory} />}
          {work.arriving ? <Arrival arriving={work.arriving} onStop={work.stop} /> : null}
        </section>
        <section className="half half-sheets" aria-label="Sheets">
          <SheetsView model={model} marked={marked} onPoint={point} onPress={(found, how) => press(found, how, "sheets")} follow={current ?? pinned}>
            <p className="edge-note" aria-live="polite">
              {note ? note.map((sentence) => <span key={sentence}>{sentence}</span>) : <span>Point at an edge, or tap it, to see what it is glued to.</span>}
            </p>
          </SheetsView>
        </section>
        </div>
      </div>
      <Panels work={work} model={model} panel={panel} onPanel={setPanel} folded={folded} onFold={setFolded} selected={selected} onSelect={select} at={at} onStep={setStep} onPick={intake.pick} />
      <PrintBar model={model} busy={busy} making={making} onPrint={() => window.print()} onSave={(format) => void download(format)} onSend={async () => [await make("pdf")]} />
      <PrintPages design={design} />
      {intake.field}
    </div>
  );
}
