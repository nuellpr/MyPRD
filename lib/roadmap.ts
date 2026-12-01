/**
 * Peta visual PRD: mengubah daftar task datar menjadi alur fase dan pohon fitur
 * (Project → Fitur → Sub-fitur → Tasks) yang mudah dibaca.
 */
import { orderTasks, taskStats, type ParsedTask, type TaskStats, type TaskStatus } from "./tasks.ts";

export interface RoadmapPhase {
  /** Urutan fase, dimulai dari 0. */
  index: number;
  id: string;
  /** Contoh: "Fase 1". */
  title: string;
  /** Deskripsi singkat peran fase. */
  hint: string;
  tasks: ParsedTask[];
  stats: TaskStats;
}

export interface Roadmap {
  phases: RoadmapPhase[];
  stats: TaskStats;
  /** Rantai dependensi terpanjang (task yang menentukan durasi total). */
  criticalPath: string[];
  /** id task → jumlah task lain yang menunggunya langsung. */
  dependents: Record<string, number>;
  /** Task yang perlu didahulukan: di jalur kritis atau membuka ≥2 task lain. */
  keyTasks: string[];
}

export interface FeatureNode {
  id: string;
  title: string;
  description: string;
  phaseLabel: string;
  subFeatures: string[];
  tasks: ParsedTask[];
  doneCount: number;
  totalCount: number;
}

const MIDDLE_HINTS = ["Fitur inti", "Integrasi & alur lanjutan", "Penyempurnaan", "Poles & tambahan"];

export function phaseHint(index: number, total: number): string {
  if (total <= 1) return "Semua task bisa dikerjakan sekaligus";
  if (index === 0) return "Fondasi & setup awal";
  if (index === total - 1) return "Penyelesaian & verifikasi";
  return MIDDLE_HINTS[(index - 1) % MIDDLE_HINTS.length];
}

/** Level topologis tiap task; siklus dependensi diputus supaya tidak menggantung. */
function computeLevels(tasks: ParsedTask[]): Map<string, number> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const levels = new Map<string, number>();

  const visit = (task: ParsedTask, guard: Set<string>): number => {
    const cached = levels.get(task.id);
    if (cached !== undefined) return cached;
    if (guard.has(task.id)) return 0;
    guard.add(task.id);
    let level = 0;
    for (const dep of task.depends) {
      const parent = byId.get(dep);
      if (parent) level = Math.max(level, visit(parent, guard) + 1);
    }
    guard.delete(task.id);
    levels.set(task.id, level);
    return level;
  };

  for (const task of tasks) visit(task, new Set());
  return levels;
}

/** Rantai dependensi terpanjang, diurutkan dari task paling awal. */
function longestChain(tasks: ParsedTask[]): string[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const memo = new Map<string, string[]>();

  const visit = (task: ParsedTask, guard: Set<string>): string[] => {
    const cached = memo.get(task.id);
    if (cached) return cached;
    if (guard.has(task.id)) return [task.id];
    guard.add(task.id);
    let best: string[] = [];
    for (const dep of task.depends) {
      const parent = byId.get(dep);
      if (!parent) continue;
      const chain = visit(parent, guard);
      if (chain.length > best.length) best = chain;
    }
    guard.delete(task.id);
    const result = [...best, task.id];
    memo.set(task.id, result);
    return result;
  };

  let best: string[] = [];
  for (const task of tasks) {
    const chain = visit(task, new Set());
    if (chain.length > best.length) best = chain;
  }
  // Siklus dependensi bisa mengulang id; buang duplikat tapi pertahankan urutan.
  return [...new Set(best)];
}

export function buildRoadmap(tasks: ParsedTask[]): Roadmap {
  const ordered = orderTasks(tasks);
  const levels = computeLevels(ordered);

  const grouped = new Map<number, ParsedTask[]>();
  for (const task of ordered) {
    const level = levels.get(task.id) ?? 0;
    const bucket = grouped.get(level);
    if (bucket) bucket.push(task);
    else grouped.set(level, [task]);
  }

  const levelKeys = [...grouped.keys()].sort((a, b) => a - b);
  const phases: RoadmapPhase[] = levelKeys.map((level, index) => {
    const phaseTasks = grouped.get(level) ?? [];
    return {
      index,
      id: `fase-${index + 1}`,
      title: `Fase ${index + 1}`,
      hint: phaseHint(index, levelKeys.length),
      tasks: phaseTasks,
      stats: taskStats(phaseTasks),
    };
  });

  const dependents: Record<string, number> = {};
  for (const task of ordered) {
    for (const dep of task.depends) {
      if (levels.has(dep)) dependents[dep] = (dependents[dep] ?? 0) + 1;
    }
  }

  const criticalPath = longestChain(ordered);
  const keyTasks = [...new Set([...criticalPath, ...Object.entries(dependents).filter(([, n]) => n >= 2).map(([id]) => id)])];

  return { phases, stats: taskStats(ordered), criticalPath, dependents, keyTasks };
}

/**
 * Ambil daftar fitur dari bagian "Fitur Utama" di PRD (untuk strip ringkasan di peta).
 * Hanya baris daftar yang diambil; teks dirapikan dan dipotong agar tidak memenuhi layar.
 */
export function extractFeatureList(markdown: string, max = 12): string[] {
  const lines = markdown.split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^#{1,4}\s*.*fitur utama/i.test(lines[i])) {
      start = i + 1;
      break;
    }
  }
  if (start === -1) return [];

  const features: string[] = [];
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (/^#{1,4}\s+/.test(line)) break;
    const match = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (!match) continue;
    let text = match[1].replace(/\*\*/g, "").replace(/`/g, "").trim();
    const cut = text.search(/[—:]| - /);
    if (cut > 3) text = text.slice(0, cut).trim();
    text = text.replace(/[.,;]$/, "").trim();
    if (!text) continue;
    features.push(text.length > 90 ? `${text.slice(0, 87).trimEnd()}...` : text);
    if (features.length >= max) break;
  }
  return features;
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Bangun pohon fitur (Project -> Fitur -> Sub-fitur -> Tasks) untuk mindmap Roadmap. */
export function buildFeatureTree(markdown: string, tasks: ParsedTask[]): FeatureNode[] {
  const lines = markdown.split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^#{1,4}\s*.*fitur utama/i.test(lines[i])) {
      start = i + 1;
      break;
    }
  }

  const parsedFeatures: { title: string; description: string; subFeatures: string[] }[] = [];
  if (start !== -1) {
    for (let i = start; i < lines.length; i++) {
      const line = lines[i];
      if (/^#{1,2}\s+/.test(line)) break;
      if (/^###\s+/.test(line)) break;
      const match = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/);
      if (!match) continue;
      const raw = match[1].replace(/\*\*/g, "").replace(/`/g, "").trim();
      const [mainPart, ...metaParts] = raw.split("|").map((p) => p.trim());
      let subFeatures: string[] = [];
      for (const mp of metaParts) {
        const subMatch = mp.match(/^(?:sub|subfitur|sub-fitur)\s*:\s*(.+)$/i);
        if (subMatch) {
          subFeatures = subMatch[1]
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }
      const sepIdx = mainPart.search(/[—:]| - /);
      const title = (sepIdx > 2 ? mainPart.slice(0, sepIdx) : mainPart).trim().replace(/[.,;]$/, "");
      const description = sepIdx > 2 ? mainPart.slice(sepIdx + 1).replace(/^[—:\-\s]+/, "").trim() : "";
      if (title) {
        parsedFeatures.push({ title, description, subFeatures });
      }
    }
  }

  if (parsedFeatures.length === 0) {
    const roadmap = buildRoadmap(tasks);
    return roadmap.phases.map((phase) => ({
      id: phase.id,
      title: phase.hint,
      description: `${phase.stats.total} task pada ${phase.title}`,
      phaseLabel: phase.title.toUpperCase(),
      subFeatures: phase.tasks.slice(0, 3).map((t) => t.title),
      tasks: phase.tasks,
      doneCount: phase.stats.done,
      totalCount: phase.stats.total,
    }));
  }

  const assignedTaskIds = new Set<string>();
  const nodes: FeatureNode[] = parsedFeatures.map((feat, idx) => {
    const normFeat = normalizeName(feat.title);
    const matched = tasks.filter((t) => {
      if (!t.feature) return false;
      const normTaskFeat = normalizeName(t.feature);
      const isMatch = normTaskFeat === normFeat || normTaskFeat.includes(normFeat) || normFeat.includes(normTaskFeat);
      if (isMatch) assignedTaskIds.add(t.id);
      return isMatch;
    });
    const phaseNum = Math.min(4, Math.floor(idx / Math.max(1, Math.ceil(parsedFeatures.length / 4))) + 1);
    return {
      id: `feat-${idx + 1}`,
      title: feat.title,
      description: feat.description,
      phaseLabel: `FASE ${phaseNum}`,
      subFeatures: feat.subFeatures.length > 0 ? feat.subFeatures : [feat.title],
      tasks: matched,
      doneCount: matched.filter((t) => t.done).length,
      totalCount: matched.length,
    };
  });

  // Distribusikan task tanpa label `fitur` secara merata agar tidak ada task tersembunyi.
  const unassigned = tasks.filter((t) => !assignedTaskIds.has(t.id));
  unassigned.forEach((task, i) => {
    const target = nodes[i % nodes.length];
    target.tasks.push(task);
    target.totalCount += 1;
    if (task.done) target.doneCount += 1;
  });

  for (const node of nodes) {
    if (node.subFeatures.length === 1 && node.subFeatures[0] === node.title && node.tasks.length > 0) {
      node.subFeatures = node.tasks.slice(0, 3).map((t) => t.title);
    }
  }

  return nodes;
}

export type RoadmapFlowEdgeTone = "default" | "done" | "failed" | "in_progress";

export interface RoadmapFlowNode {
  id: string;
  kind: "root" | "task" | "feature";
  column: number;
  routeLabel: string;
  subtitle: string;
  title: string;
  status: TaskStatus;
  complexity?: ParsedTask["complexity"];
  priority?: ParsedTask["priority"];
  featureTitle?: string;
  files: string[];
  depends: string[];
  dependentCount: number;
  subItems: string[];
  doneCount: number;
  totalCount: number;
  failedCount: number;
}

export interface RoadmapFlowEdge {
  id: string;
  from: string;
  to: string;
  tone: RoadmapFlowEdgeTone;
}

export interface RoadmapFlowColumn {
  index: number;
  id: string;
  title: string;
  hint: string;
  nodes: RoadmapFlowNode[];
}

export interface RoadmapFlowGraph {
  root: RoadmapFlowNode;
  columns: RoadmapFlowColumn[];
  edges: RoadmapFlowEdge[];
  totalNodes: number;
}

function formatNodeRoute(task: ParsedTask): string {
  const first = task.files[0]?.trim().replace(/^\.?\/+/, "");
  if (!first) return task.id;
  if (/^app\/page\.(?:tsx|jsx|ts|js)$/i.test(first)) return "/";
  const routeMatch = first.match(/^app\/(.+)\/(?:page|route)\.(?:tsx|jsx|ts|js)$/i);
  if (routeMatch) return `/${routeMatch[1]}`;
  return first;
}

function slugifyFeatureRoute(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `/${slug || "fitur"}`;
}

function statusToTone(status: TaskStatus): RoadmapFlowEdgeTone {
  if (status === "failed") return "failed";
  if (status === "done") return "done";
  if (status === "in_progress") return "in_progress";
  return "default";
}

function splitChunks<T>(items: T[], maxParts: number): T[][] {
  const parts = Math.max(1, Math.min(maxParts, items.length));
  const chunkSize = Math.ceil(items.length / parts);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Bangun graf alur horizontal kiri-ke-kanan (Root → Fase 1 → Fase 2 → ...)
 * beserta garis koneksi antar dependensi / fase untuk kanvas Roadmap.
 */
export function buildRoadmapFlow(
  projectTitle: string,
  prd: string,
  tasks: ParsedTask[],
): RoadmapFlowGraph {
  const features = buildFeatureTree(prd, tasks);
  const roadmap = buildRoadmap(tasks);

  const totalCount = tasks.length;
  const doneCount = tasks.filter((t) => t.done || t.status === "done").length;
  const failedCount = tasks.filter((t) => t.status === "failed").length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;

  const rootStatus: TaskStatus =
    failedCount > 0
      ? "failed"
      : totalCount > 0 && doneCount === totalCount
        ? "done"
        : inProgressCount > 0 || doneCount > 0
          ? "in_progress"
          : "todo";

  const root: RoadmapFlowNode = {
    id: "root",
    kind: "root",
    column: 0,
    routeLabel: "/",
    subtitle: projectTitle,
    title: projectTitle,
    status: rootStatus,
    files: [],
    depends: [],
    dependentCount: 0,
    subItems: features.slice(0, 4).map((f) => f.title),
    doneCount,
    totalCount,
    failedCount,
  };

  if (tasks.length === 0 && features.length === 0) {
    return { root, columns: [], edges: [], totalNodes: 0 };
  }

  const edges: RoadmapFlowEdge[] = [];
  const seenEdges = new Set<string>();
  const addEdge = (from: string, toNode: RoadmapFlowNode) => {
    const key = `${from}->${toNode.id}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    edges.push({ id: key, from, to: toNode.id, tone: statusToTone(toNode.status) });
  };

  if (tasks.length > 0) {
    const phaseBuckets =
      roadmap.phases.length === 1 && tasks.length >= 5
        ? splitChunks(
            roadmap.phases[0].tasks,
            Math.min(4, Math.max(2, Math.ceil(tasks.length / 3))),
          ).map((chunk, i, all) => ({
            id: `fase-${i + 1}`,
            title: `Fase ${i + 1}`,
            hint: phaseHint(i, all.length),
            tasks: chunk,
          }))
        : roadmap.phases;

    const nodeColById = new Map<string, number>();
    const columns: RoadmapFlowColumn[] = phaseBuckets.map((bucket, colIdx) => {
      const colNumber = colIdx + 1;
      const nodes: RoadmapFlowNode[] = bucket.tasks.map((t) => {
        nodeColById.set(t.id, colNumber);
        const normStatus: TaskStatus = t.done ? "done" : t.status;
        return {
          id: t.id,
          kind: "task",
          column: colNumber,
          routeLabel: formatNodeRoute(t),
          subtitle: t.feature ?? t.id,
          title: t.title,
          status: normStatus,
          complexity: t.complexity,
          priority: t.priority,
          ...(t.feature ? { featureTitle: t.feature } : {}),
          files: t.files,
          depends: t.depends,
          dependentCount: roadmap.dependents[t.id] ?? 0,
          subItems: t.files.slice(0, 3),
          doneCount: normStatus === "done" ? 1 : 0,
          totalCount: 1,
          failedCount: normStatus === "failed" ? 1 : 0,
        };
      });
      return {
        index: colIdx,
        id: bucket.id,
        title: bucket.title,
        hint: bucket.hint,
        nodes,
      };
    });

    for (let c = 0; c < columns.length; c++) {
      const colNodes = columns[c].nodes;
      for (let nodeIdx = 0; nodeIdx < colNodes.length; nodeIdx++) {
        const node = colNodes[nodeIdx];
        const validParents = node.depends.filter((dep) => {
          const parentCol = nodeColById.get(dep);
          return parentCol !== undefined && dep !== node.id && parentCol < node.column;
        });

        if (validParents.length > 0) {
          for (const parentId of validParents) addEdge(parentId, node);
        } else if (c === 0) {
          addEdge(root.id, node);
        } else {
          const prevNodes = columns[c - 1].nodes;
          const sameFeature = node.featureTitle
            ? prevNodes.find(
                (p) =>
                  p.featureTitle &&
                  normalizeName(p.featureTitle) === normalizeName(node.featureTitle!),
              )
            : undefined;
          const parent = sameFeature ?? prevNodes[nodeIdx % prevNodes.length];
          if (parent) addEdge(parent.id, node);
        }
      }
    }

    root.dependentCount = columns[0]?.nodes.length ?? 0;
    return {
      root,
      columns,
      edges,
      totalNodes: columns.reduce((sum, col) => sum + col.nodes.length, 0),
    };
  }

  // Branch B: belum ada task breakdown, kelompokkan fitur menurut fase.
  const groupedByPhase = new Map<number, FeatureNode[]>();
  for (const feat of features) {
    const num = Number.parseInt(feat.phaseLabel.match(/\d+/)?.[0] ?? "1", 10) || 1;
    const bucket = groupedByPhase.get(num);
    if (bucket) bucket.push(feat);
    else groupedByPhase.set(num, [feat]);
  }

  const phaseNumbers = [...groupedByPhase.keys()].sort((a, b) => a - b);
  const rawBuckets =
    phaseNumbers.length === 1 && features.length >= 4
      ? splitChunks(features, Math.min(3, Math.ceil(features.length / 2)))
      : phaseNumbers.map((num) => groupedByPhase.get(num) ?? []);

  const columns: RoadmapFlowColumn[] = rawBuckets
    .filter((b) => b.length > 0)
    .map((bucket, colIdx, all) => {
      const colNumber = colIdx + 1;
      const nodes: RoadmapFlowNode[] = bucket.map((feat) => {
        const status: TaskStatus =
          feat.totalCount > 0 && feat.doneCount === feat.totalCount
            ? "done"
            : feat.doneCount > 0
              ? "in_progress"
              : "todo";
        return {
          id: feat.id,
          kind: "feature",
          column: colNumber,
          routeLabel: slugifyFeatureRoute(feat.title),
          subtitle: feat.phaseLabel,
          title: feat.title,
          status,
          featureTitle: feat.title,
          files: [],
          depends: [],
          dependentCount: colIdx < all.length - 1 ? 1 : 0,
          subItems: feat.subFeatures.slice(0, 3),
          doneCount: feat.doneCount,
          totalCount: feat.totalCount,
          failedCount: 0,
        };
      });
      return {
        index: colIdx,
        id: `fase-${colNumber}`,
        title: `Fase ${colNumber}`,
        hint: phaseHint(colIdx, all.length),
        nodes,
      };
    });

  for (let c = 0; c < columns.length; c++) {
    const colNodes = columns[c].nodes;
    for (let idx = 0; idx < colNodes.length; idx++) {
      const node = colNodes[idx];
      if (c === 0) {
        addEdge(root.id, node);
      } else {
        const prevNodes = columns[c - 1].nodes;
        addEdge(prevNodes[idx % prevNodes.length].id, node);
      }
    }
  }

  root.dependentCount = columns[0]?.nodes.length ?? 0;
  return {
    root,
    columns,
    edges,
    totalNodes: columns.reduce((sum, col) => sum + col.nodes.length, 0),
  };
}
