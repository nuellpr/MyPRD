"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  buildRoadmapFlow,
  type RoadmapFlowEdgeTone,
  type RoadmapFlowNode,
} from "@/lib/roadmap";
import type { ParsedTask, TaskStatus } from "@/lib/tasks";
import { IconCheck } from "../icons";
import { MarkdownView } from "../MarkdownView";

interface RoadmapCanvasProps {
  projectTitle: string;
  prd: string;
  tasks: ParsedTask[];
  saving?: boolean;
  onSavePrd: (nextPrd: string) => Promise<void>;
  onToggleTaskDone: (taskId: string, done: boolean) => Promise<void>;
  onOpenWiki: () => void;
  onOpenFeatureTasks: (featureTitle: string) => void;
}

interface ComputedConnector {
  id: string;
  from: string;
  to: string;
  tone: RoadmapFlowEdgeTone;
  d: string;
}

const PAD_X = 36;
const PAD_TOP = 64;
const PAD_BOTTOM = 44;

const EDGE_COLOR: Record<RoadmapFlowEdgeTone, string> = {
  failed: "#fb7185",
  done: "#34d399",
  in_progress: "#fbbf24",
  default: "#38bdf8",
};

export function RoadmapCanvas({
  projectTitle,
  prd,
  tasks,
  saving = false,
  onSavePrd,
  onToggleTaskDone,
  onOpenWiki,
  onOpenFeatureTasks,
}: RoadmapCanvasProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerMode, setDrawerMode] = useState<"preview" | "edit">("preview");
  const [drawerText, setDrawerText] = useState(prd);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: PAD_X, y: PAD_TOP });
  const [dragging, setDragging] = useState(false);
  const [smoothTransform, setSmoothTransform] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const zoomRef = useRef(zoom);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const dragMovedRef = useRef(false);
  const smoothTimerRef = useRef<number | null>(null);
  const fittedKeyRef = useRef<string>("");
  const viewportRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const nodeBoxRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [connectors, setConnectors] = useState<ComputedConnector[]>([]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    return () => {
      if (smoothTimerRef.current) window.clearTimeout(smoothTimerRef.current);
    };
  }, []);

  const triggerSmooth = useCallback(() => {
    if (smoothTimerRef.current) window.clearTimeout(smoothTimerRef.current);
    setSmoothTransform(true);
    smoothTimerRef.current = window.setTimeout(() => {
      setSmoothTransform(false);
      smoothTimerRef.current = null;
    }, 180);
  }, []);

  const flow = useMemo(
    () => buildRoadmapFlow(projectTitle, prd, tasks),
    [projectTitle, prd, tasks],
  );

  const allNodes = useMemo(
    () => [flow.root, ...flow.columns.flatMap((col) => col.nodes)],
    [flow],
  );

  const selectedNode = useMemo(
    () => (selectedNodeId ? allNodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [allNodes, selectedNodeId],
  );

  const featuresCount = flow.root.subItems.length;

  const clampPan = useCallback(
    (nextX: number, nextY: number, z = zoom) => {
      const vp = viewportRef.current;
      const tree = treeRef.current;
      const vpW = vp?.clientWidth ?? 900;
      const vpH = vp?.clientHeight ?? 600;
      const contentW = (tree?.offsetWidth ?? 900) * z;
      const contentH = (tree?.offsetHeight ?? 500) * z;

      let minX: number;
      let maxX: number;
      if (contentW + PAD_X * 2 <= vpW) {
        minX = PAD_X;
        maxX = vpW - contentW - PAD_X;
      } else {
        minX = vpW - contentW - PAD_X;
        maxX = PAD_X;
      }

      let minY: number;
      let maxY: number;
      if (contentH + PAD_TOP + PAD_BOTTOM <= vpH) {
        minY = PAD_TOP;
        maxY = vpH - contentH - PAD_BOTTOM;
      } else {
        minY = vpH - contentH - PAD_BOTTOM;
        maxY = PAD_TOP;
      }

      return {
        x: Math.round(Math.min(maxX, Math.max(minX, nextX))),
        y: Math.round(Math.min(maxY, Math.max(minY, nextY))),
      };
    },
    [zoom],
  );

  const applyZoom = useCallback(
    (deltaOrValue: number, mode: "delta" | "abs", smooth = false) => {
      const current = zoomRef.current;
      const raw = mode === "delta" ? current + deltaOrValue : deltaOrValue;
      const nextZoom = Math.min(1.5, Math.max(0.45, Number(raw.toFixed(2))));
      if (smooth) triggerSmooth();
      setZoom(nextZoom);
      setPan((prevPan) => clampPan(prevPan.x, prevPan.y, nextZoom));
    },
    [clampPan, triggerSmooth],
  );

  const fitToViewport = useCallback(
    (animate = true) => {
      const vp = viewportRef.current;
      const tree = treeRef.current;
      if (!vp || !tree) {
        setZoom(1);
        setPan({ x: PAD_X, y: PAD_TOP });
        return;
      }
      const vpW = vp.clientWidth;
      const vpH = vp.clientHeight;
      const contentW = Math.max(1, tree.offsetWidth);
      const contentH = Math.max(1, tree.offsetHeight);
      const nextZoom = Number(
        Math.min(
          1,
          Math.max(0.45, Math.min((vpW - 72) / contentW, (vpH - 112) / contentH)),
        ).toFixed(2),
      );
      const nextX = Math.round((vpW - contentW * nextZoom) / 2);
      const nextY = Math.round(
        PAD_TOP + Math.max(0, (vpH - PAD_TOP - PAD_BOTTOM - contentH * nextZoom) / 2),
      );
      if (animate) triggerSmooth();
      setZoom(nextZoom);
      setPan(clampPan(nextX, nextY, nextZoom));
    },
    [clampPan, triggerSmooth],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        applyZoom(e.deltaY < 0 ? 0.08 : -0.08, "delta", false);
        return;
      }
      setPan((prev) => clampPan(prev.x - e.deltaX, prev.y - e.deltaY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyZoom, clampPan]);

  useEffect(() => {
    if (flow.totalNodes === 0) return;
    const fitKey = `${projectTitle}:${flow.columns.length}:${flow.totalNodes}`;
    if (fittedKeyRef.current === fitKey) return;
    const raf = window.requestAnimationFrame(() => {
      const vp = viewportRef.current;
      const tree = treeRef.current;
      if (!vp || !tree || vp.clientWidth === 0 || tree.offsetWidth === 0) return;
      fittedKeyRef.current = fitKey;
      fitToViewport(false);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [projectTitle, flow.columns.length, flow.totalNodes, fitToViewport]);

  useLayoutEffect(() => {
    function computeConnectors() {
      const container = treeRef.current;
      if (!container) {
        setConnectors([]);
        return;
      }

      const paths: ComputedConnector[] = [];
      for (const edge of flow.edges) {
        const fromEl = nodeBoxRefs.current[edge.from];
        const toEl = nodeBoxRefs.current[edge.to];
        if (!fromEl || !toEl) continue;

        const fromPos = offsetRelativeTo(fromEl, container);
        const toPos = offsetRelativeTo(toEl, container);
        const x1 = fromPos.left + fromEl.offsetWidth;
        const y1 = fromPos.top + fromEl.offsetHeight / 2;
        const x2 = toPos.left - 4;
        const y2 = toPos.top + toEl.offsetHeight / 2;
        const dx = Math.max(42, Math.abs(x2 - x1) * 0.48);

        paths.push({
          id: edge.id,
          from: edge.from,
          to: edge.to,
          tone: edge.tone,
          d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
        });
      }
      setConnectors(paths);
    }

    computeConnectors();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(computeConnectors) : null;
    if (ro && treeRef.current) {
      ro.observe(treeRef.current);
    }
    window.addEventListener("resize", computeConnectors);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", computeConnectors);
    };
  }, [flow, drawerOpen]);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button, a, input, textarea, label, [data-interactive]")) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setHoveredNodeId(null);
    dragMovedRef.current = false;
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragMovedRef.current = true;
    }
    setPan(clampPan(dragOriginRef.current.panX + dx, dragOriginRef.current.panY + dy));
  }

  function stopDrag(e?: React.PointerEvent<HTMLDivElement>) {
    if (e && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    dragOriginRef.current = null;
  }

  async function saveDrawerPrd() {
    await onSavePrd(drawerText);
    setDrawerMode("preview");
  }

  const selectedColumn =
    selectedNode && selectedNode.column > 0 ? flow.columns[selectedNode.column - 1] ?? null : null;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* Collapsible Left Perencanaan Drawer */}
      {drawerOpen ? (
        <aside className="flex w-full shrink-0 flex-col border-r border-slate-800/80 bg-[#080d1b] md:w-[290px] xl:w-[320px]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#35d6ff]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Perencanaan
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/70 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDrawerMode("preview")}
                  className={`rounded px-2 py-0.5 transition ${
                    drawerMode === "preview" ? "bg-[#35d6ff]/20 text-[#7fe3ff]" : "text-slate-400"
                  }`}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerText(prd);
                    setDrawerMode("edit");
                  }}
                  className={`rounded px-2 py-0.5 font-mono transition ${
                    drawerMode === "edit" ? "bg-[#35d6ff]/20 text-[#7fe3ff]" : "text-slate-400"
                  }`}
                >
                  &lt;/&gt;
                </button>
              </div>
              <button
                type="button"
                onClick={onOpenWiki}
                title="Buka Wiki penuh"
                aria-label="Buka Wiki penuh"
                className="rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-300 transition hover:border-slate-600 hover:text-white"
              >
                ⤢
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                title="Tutup panel Perencanaan"
                aria-label="Tutup panel Perencanaan"
                className="rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-300 transition hover:border-slate-600 hover:text-white"
              >
                «
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3.5 [scrollbar-gutter:stable]">
            {drawerMode === "edit" ? (
              <div className="flex h-full flex-col gap-2">
                <textarea
                  value={drawerText}
                  onChange={(e) => setDrawerText(e.target.value)}
                  className="min-h-[380px] flex-1 rounded-xl border border-slate-800 bg-[#070a14] p-3 font-mono text-xs leading-relaxed text-slate-200 focus:border-[#35d6ff] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void saveDrawerPrd()}
                  disabled={saving}
                  className="rounded-lg bg-linear-to-r from-[#4f7cff] to-[#35d6ff] py-2 text-xs font-semibold text-slate-950 disabled:opacity-60"
                >
                  {saving ? "Menyimpan…" : "Simpan PRD"}
                </button>
              </div>
            ) : (
              <MarkdownView content={prd} className="text-xs" />
            )}
          </div>
        </aside>
      ) : null}

      {/* Right Interactive Dot-Grid Flow Mindmap */}
      <div
        ref={viewportRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onClick={(e) => {
          if (dragMovedRef.current) {
            dragMovedRef.current = false;
            return;
          }
          if (!(e.target as HTMLElement).closest("[data-interactive]")) {
            setSelectedNodeId(null);
          }
        }}
        style={{
          backgroundImage: "radial-gradient(rgba(148, 163, 184, 0.22) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
        className={`relative min-w-0 flex-1 overflow-hidden overscroll-none select-none bg-[#060912] ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        {/* Top Floating Controls */}
        <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            {!drawerOpen ? (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="rounded-xl border border-slate-700/80 bg-[#0d1326]/95 px-3 py-1.5 text-xs font-medium text-slate-200 shadow-lg transition hover:border-[#35d6ff]/60 hover:text-white"
              >
                Perencanaan »
              </button>
            ) : null}
            <span className="rounded-xl border border-slate-800/90 bg-[#0d1326]/90 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
              {featuresCount} fitur · {tasks.length} task · {flow.columns.length} fase
            </span>
          </div>

          <div className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-slate-800/90 bg-[#0d1326]/95 p-1 text-xs text-slate-300 shadow-lg backdrop-blur">
            <button
              type="button"
              onClick={() => applyZoom(-0.1, "delta", true)}
              aria-label="Zoom out roadmap"
              className="rounded-lg px-2.5 py-1 hover:bg-slate-800 hover:text-white"
            >
              −
            </button>
            <span className="min-w-[44px] text-center tabular-nums text-[11px] text-slate-400">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => applyZoom(0.1, "delta", true)}
              aria-label="Zoom in roadmap"
              className="rounded-lg px-2.5 py-1 hover:bg-slate-800 hover:text-white"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => fitToViewport(true)}
              className="rounded-lg px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Fit
            </button>
            <button
              type="button"
              onClick={() => {
                triggerSmooth();
                setZoom(1);
                setPan(clampPan(PAD_X, PAD_TOP, 1));
              }}
              className="rounded-lg px-2.5 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Multi-Column Left-to-Right Flow Graph */}
        <div className="relative h-full w-full">
          <div
            ref={treeRef}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: "top left",
              willChange: "transform",
            }}
            className={`relative inline-flex items-center gap-14 ${
              smoothTransform ? "transition-transform duration-150 ease-out" : ""
            }`}
          >
            {/* Dynamic SVG Bezier Connectors with Arrowheads */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                {(["default", "done", "failed", "in_progress"] as const).map((tone) => (
                  <marker
                    key={tone}
                    id={`arrow-${tone}`}
                    viewBox="0 0 10 10"
                    refX="6"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M 1 2 L 8 5 L 1 8 z" fill={EDGE_COLOR[tone]} />
                  </marker>
                ))}
                <marker
                  id="arrow-active"
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path d="M 1 2 L 8 5 L 1 8 z" fill="#7fe3ff" />
                </marker>
              </defs>

              {connectors.map((c) => {
                const isConnected = hoveredNodeId
                  ? c.from === hoveredNodeId || c.to === hoveredNodeId
                  : false;
                const stroke =
                  isConnected && c.tone === "default" ? "#7fe3ff" : EDGE_COLOR[c.tone];
                const markerEnd =
                  isConnected && c.tone === "default"
                    ? "url(#arrow-active)"
                    : `url(#arrow-${c.tone})`;

                return (
                  <path
                    key={c.id}
                    d={c.d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isConnected ? 2.2 : 1.5}
                    strokeOpacity={isConnected ? 0.98 : 0.65}
                    markerEnd={markerEnd}
                  />
                );
              })}
            </svg>

            {/* Column 0: Start Indicator + Root Node */}
            <div className="relative z-1 flex items-center gap-3">
              <div className="flex flex-col items-start gap-1 text-[10px] font-medium text-[#7fe3ff]">
                <span className="whitespace-nowrap">mulai · {tasks.length}</span>
                <svg
                  aria-hidden="true"
                  width="54"
                  height="12"
                  viewBox="0 0 54 12"
                  className="overflow-visible"
                >
                  <circle cx="4" cy="6" r="2.5" fill="none" stroke="#35d6ff" strokeWidth="1.5" />
                  <line x1="7" y1="6" x2="48" y2="6" stroke="#35d6ff" strokeWidth="1.5" />
                  <path d="M 45 3 L 52 6 L 45 9 z" fill="#35d6ff" />
                </svg>
              </div>

              <div className="w-[200px] shrink-0">
                <div className="mb-1 flex items-baseline gap-1.5 px-0.5 text-[11px]">
                  <span className="shrink-0 font-mono font-semibold text-white">/</span>
                  <span className="truncate text-slate-400">{flow.root.subtitle}</span>
                </div>

                <div
                  ref={(el) => {
                    if (el) nodeBoxRefs.current.root = el;
                    else delete nodeBoxRefs.current.root;
                  }}
                  data-interactive="true"
                  onMouseEnter={() => {
                    if (!dragging) setHoveredNodeId("root");
                  }}
                  onMouseLeave={() => {
                    if (!dragging) setHoveredNodeId(null);
                  }}
                  onClick={() => setSelectedNodeId("root")}
                  className={`cursor-pointer rounded-xl border bg-[#0c1224]/95 p-2.5 shadow-xl transition ${
                    selectedNodeId === "root" || hoveredNodeId === "root"
                      ? "border-[#35d6ff] ring-1 ring-[#35d6ff]/60 shadow-[#35d6ff]/15"
                      : flow.root.failedCount > 0
                        ? "border-rose-500/60"
                        : "border-slate-700/80 hover:border-slate-500"
                  }`}
                >
                  {/* Mini Wireframe Chrome */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
                    <div className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400/70" />
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400/70" />
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/70" />
                    </div>
                    <span className="rounded bg-[#35d6ff]/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#7fe3ff]">
                      Root
                    </span>
                  </div>

                  {/* Title + Mini Progress */}
                  <p className="mt-2 line-clamp-2 text-[12px] font-semibold leading-snug text-white">
                    {flow.root.title}
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        flow.root.failedCount > 0 ? "bg-rose-400" : "bg-emerald-400"
                      }`}
                      style={{
                        width: `${
                          flow.root.totalCount > 0
                            ? Math.round((flow.root.doneCount / flow.root.totalCount) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>

                  {/* Mini 3-column Metric Blocks */}
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    <div className="rounded-md border border-slate-800/80 bg-slate-950/70 px-1.5 py-1 text-center">
                      <p className="text-[10px] font-semibold tabular-nums text-sky-300">
                        {featuresCount}
                      </p>
                      <p className="text-[9px] text-slate-500">fitur</p>
                    </div>
                    <div className="rounded-md border border-slate-800/80 bg-slate-950/70 px-1.5 py-1 text-center">
                      <p className="text-[10px] font-semibold tabular-nums text-slate-200">
                        {flow.columns.length}
                      </p>
                      <p className="text-[9px] text-slate-500">fase</p>
                    </div>
                    <div className="rounded-md border border-slate-800/80 bg-slate-950/70 px-1.5 py-1 text-center">
                      <p className="text-[10px] font-semibold tabular-nums text-emerald-300">
                        {flow.root.doneCount}/{flow.root.totalCount}
                      </p>
                      <p className="text-[9px] text-slate-500">selesai</p>
                    </div>
                  </div>
                </div>

                <div className="mt-1 px-0.5 text-[10px]">
                  {flow.root.failedCount > 0 ? (
                    <span className="font-medium text-rose-400">
                      {flow.root.failedCount} gagal · {flow.root.doneCount}/{flow.root.totalCount}{" "}
                      selesai
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {flow.root.doneCount}/{flow.root.totalCount} selesai · {featuresCount} fitur
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Columns 1..K: Divided Phase / Dependency Graph */}
            {flow.columns.length === 0 ? (
              <div className="relative z-1 max-w-xs rounded-2xl border border-slate-800 bg-[#0d1326]/90 p-5 text-xs text-slate-400">
                Belum ada fitur atau task terstruktur di PRD. Gunakan{" "}
                <span className="text-slate-200">Workspace Agent</span> untuk membuat Roadmap.
              </div>
            ) : (
              flow.columns.map((col) => (
                <div key={col.id} className="relative z-1 flex flex-col gap-5">
                  <div className="flex items-center gap-2 px-0.5">
                    <span className="rounded-full border border-[#4f7cff]/40 bg-[#4f7cff]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      {col.title} · {col.nodes.length}
                    </span>
                    <span className="truncate text-[10px] text-slate-500">{col.hint}</span>
                  </div>

                  {col.nodes.map((node) => (
                    <FlowNodeCard
                      key={node.id}
                      node={node}
                      selected={selectedNodeId === node.id}
                      hovered={hoveredNodeId === node.id}
                      registerBox={(el) => {
                        if (el) nodeBoxRefs.current[node.id] = el;
                        else delete nodeBoxRefs.current[node.id];
                      }}
                      onHoverChange={(hover) => {
                        if (!dragging) setHoveredNodeId(hover ? node.id : null);
                      }}
                      onSelect={() => setSelectedNodeId(node.id)}
                      onToggleDone={(done) => void onToggleTaskDone(node.id, done)}
                    />
                  ))}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Floating Node Detail Inspector */}
        {selectedNode ? (
          <div
            data-interactive="true"
            className="absolute right-3 bottom-3 z-20 w-[300px] max-w-[calc(100%-24px)] rounded-2xl border border-slate-700/90 bg-[#0d1326]/95 p-3.5 shadow-2xl backdrop-blur"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md border border-[#4f7cff]/40 bg-[#4f7cff]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                  {selectedColumn?.title ?? "Root"}
                </span>
                <span className="max-w-[165px] truncate rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {selectedNode.routeLabel}
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup detail node"
                onClick={() => setSelectedNodeId(null)}
                className="rounded-md px-1.5 py-0.5 text-xs text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                ×
              </button>
            </div>

            <h4 className="mt-2 text-xs font-semibold leading-snug text-white">
              {selectedNode.kind === "task" ? `${selectedNode.id} — ` : ""}
              {selectedNode.title}
            </h4>

            {selectedNode.featureTitle && selectedNode.kind === "task" ? (
              <span className="mt-1.5 inline-block rounded-full border border-slate-700 bg-slate-900/80 px-2 py-0.5 text-[10px] text-slate-300">
                {selectedNode.featureTitle}
              </span>
            ) : null}

            {selectedNode.files.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-1">
                {selectedNode.files.map((file) => (
                  <span
                    key={file}
                    className="rounded border border-slate-800 bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                  >
                    {file}
                  </span>
                ))}
              </div>
            ) : null}

            {selectedNode.depends.length > 0 ? (
              <p className="mt-2 text-[11px] text-slate-400">
                Syarat:{" "}
                <span className="font-mono text-slate-200">{selectedNode.depends.join(", ")}</span>
              </p>
            ) : null}

            {selectedNode.kind !== "task" && selectedNode.subItems.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-1">
                {selectedNode.subItems.map((item) => (
                  <span
                    key={item}
                    className="rounded-full border border-slate-800 bg-slate-950/70 px-2 py-0.5 text-[10px] text-slate-300"
                  >
                    {item}
                  </span>
                ))}
              </div>
            ) : null}

            {selectedNode.kind === "task" || selectedNode.featureTitle ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5">
                {selectedNode.kind === "task" ? (
                  <button
                    type="button"
                    onClick={() =>
                      void onToggleTaskDone(selectedNode.id, selectedNode.status !== "done")
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      selectedNode.status === "done"
                        ? "border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                        : "bg-emerald-400/90 text-slate-950 hover:bg-emerald-300"
                    }`}
                  >
                    {selectedNode.status === "done" ? "Tandai Belum" : "Tandai Selesai"}
                  </button>
                ) : null}
                {selectedNode.featureTitle ? (
                  <button
                    type="button"
                    onClick={() => onOpenFeatureTasks(selectedNode.featureTitle!)}
                    className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-[#7fe3ff] transition hover:border-[#35d6ff]/60 hover:bg-slate-800"
                  >
                    Buka di Kanban &gt;
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface FlowNodeCardProps {
  node: RoadmapFlowNode;
  selected: boolean;
  hovered: boolean;
  registerBox: (el: HTMLDivElement | null) => void;
  onHoverChange: (hovered: boolean) => void;
  onSelect: () => void;
  onToggleDone: (done: boolean) => void;
}

function FlowNodeCard({
  node,
  selected,
  hovered,
  registerBox,
  onHoverChange,
  onSelect,
  onToggleDone,
}: FlowNodeCardProps) {
  const isDone = node.status === "done";
  const isFailed = node.status === "failed";
  const isInProgress = node.status === "in_progress";

  const statusBorderClass =
    selected || hovered
      ? "border-[#35d6ff]/70 ring-1 ring-[#35d6ff]/60 shadow-[#35d6ff]/15"
      : isFailed
        ? "border-rose-500/70 bg-rose-950/20 shadow-rose-500/10"
        : isDone
          ? "border-emerald-500/50 bg-emerald-950/15 shadow-emerald-500/10"
          : isInProgress
            ? "border-amber-400/60 bg-amber-950/15 shadow-amber-500/10"
            : "border-slate-700/80 bg-[#0c1224]/95 hover:border-slate-600";

  const accentBarColor = isFailed
    ? "bg-rose-400/60"
    : isDone
      ? "bg-emerald-400/60"
      : isInProgress
        ? "bg-amber-400/60"
        : "bg-sky-400/55";

  return (
    <div className="w-[216px] shrink-0">
      {/* Header Label Above Box */}
      <div className="mb-1 flex items-baseline gap-1.5 px-0.5 text-[11px]">
        <span className="max-w-[115px] shrink-0 truncate font-mono font-semibold text-white">
          {node.routeLabel}
        </span>
        <span className="truncate text-slate-400">{node.subtitle}</span>
      </div>

      {/* Inner Blueprint Wireframe Box */}
      <div
        ref={registerBox}
        data-interactive="true"
        onMouseEnter={() => onHoverChange(true)}
        onMouseLeave={() => onHoverChange(false)}
        onClick={onSelect}
        className={`cursor-pointer rounded-xl border p-2.5 shadow-lg transition ${statusBorderClass}`}
      >
        {/* Top Wireframe Chrome */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
            </div>
            <span className="font-mono text-[10px] font-semibold text-slate-300">
              {node.kind === "task" ? node.id : node.subtitle}
            </span>
            {node.complexity && node.complexity !== "?" ? (
              <span className="rounded bg-slate-800/90 px-1 py-0.5 font-mono text-[9px] text-slate-400">
                {node.complexity}
              </span>
            ) : null}
          </div>

          {node.kind === "task" ? (
            <button
              type="button"
              aria-label={`Ubah status ${node.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleDone(!isDone);
              }}
              className={`grid h-4 w-4 shrink-0 place-items-center rounded border transition ${
                isDone
                  ? "border-emerald-400 bg-emerald-400 text-slate-950"
                  : isFailed
                    ? "border-rose-400/70 bg-rose-950/60 hover:border-rose-300"
                    : "border-slate-600 bg-slate-900 hover:border-[#35d6ff]"
              }`}
            >
              {isDone ? <IconCheck className="h-3 w-3" /> : null}
            </button>
          ) : (
            <StatusDot status={node.status} />
          )}
        </div>

        {/* Crisp 2-Line Title */}
        <p
          className={`mt-2 line-clamp-2 text-[12px] font-medium leading-snug ${
            isDone ? "text-slate-400 line-through" : "text-slate-100"
          }`}
        >
          {node.title}
        </p>

        {/* Miniature Wireframe Block Preview */}
        <div className="mt-2 rounded-lg border border-slate-800/80 bg-slate-950/75 p-1.5">
          <div className="flex items-center gap-1">
            <span className={`h-1.5 w-8 rounded-full ${accentBarColor}`} />
            <span className="h-1.5 flex-1 rounded-full bg-slate-800" />
            <span className={`h-2 w-2 rounded-full ${accentBarColor}`} />
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1">
            <div className="h-2.5 rounded bg-slate-800/90" />
            <div className="h-2.5 rounded bg-slate-800/70" />
            <div className="h-2.5 rounded bg-slate-900" />
          </div>
        </div>
      </div>

      {/* Footer Label Below Box */}
      <div className="mt-1 flex items-center gap-1 px-0.5 text-[10px]">
        {isFailed ? (
          <span className="font-medium text-rose-400">Gagal di sini · {node.id}</span>
        ) : isInProgress ? (
          <span className="font-medium text-amber-300">
            Dikerjakan · {node.complexity ?? "?"}
          </span>
        ) : isDone ? (
          <span className="font-medium text-emerald-400">Selesai · {node.id}</span>
        ) : (
          <span className="text-slate-400">
            {node.depends.length > 0 ? `${node.depends.length} syarat` : "Siap mulai"} ·{" "}
            {node.dependentCount} lanjutan
          </span>
        )}
      </div>
    </div>
  );
}

function offsetRelativeTo(el: HTMLElement, ancestor: HTMLElement) {
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor && ancestor.contains(node)) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { left, top };
}

function StatusDot({ status }: { status: TaskStatus }) {
  const color =
    status === "done"
      ? "bg-emerald-400"
      : status === "in_progress"
        ? "bg-amber-400"
        : status === "failed"
          ? "bg-rose-400"
          : "bg-slate-600";
  return <span className={`h-2 w-2 shrink-0 rounded-full ${color}`} title={status} />;
}
