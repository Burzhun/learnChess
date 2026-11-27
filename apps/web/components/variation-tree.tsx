'use client';
import { useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  type Edge,
} from '@xyflow/react';
import { moveLabel, pathTo, type Study } from '@chess-coach/study-tree';
import { Button } from './ui/button';
import { useEvaluations } from '../features/evaluations';
import { usePreferences } from '../features/preferences';
import { formatScore } from '@chess-coach/stockfish-client';
import { coachingSettings } from '../features/strengths';

export function VariationTree({
  study,
  onSelect,
}: {
  study: Study;
  onSelect: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const evaluations = useEvaluations((state) => state.values);
  const preferences = usePreferences((state) => state.preferences);
  const settings = JSON.stringify(coachingSettings(preferences));
  const graph = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const selectedPath = new Set(pathTo(study).map((node) => node.id));
    let row = 0;
    function walk(id: string) {
      const node = study.nodes[id]!;
      const analysis = evaluations[id];
      const score =
        analysis?.fen === node.fen &&
        JSON.stringify(analysis.limit) === settings
          ? analysis.lines[0]?.score
          : undefined;
      nodes.push({
        id,
        position: { x: node.ply * 180, y: row++ * 65 },
        data: {
          label: `${moveLabel(study, node)}${score ? ` ${formatScore(score)}${analysis?.complete ? '' : '?'}` : ''}${node.origin === 'engine' ? ' ◇' : ''}${node.childIds.length > 1 ? ` (${node.childIds.length} branches)` : ''}${collapsed.has(id) ? ' [+]' : ''}`,
        },
        selected: id === study.selectedNodeId,
        style: {
          background:
            id === study.selectedNodeId ? 'var(--action-bg)' : 'var(--tree-bg)',
          color:
            id === study.selectedNodeId ? 'var(--action-text)' : 'var(--text)',
          border: selectedPath.has(id)
            ? '2px solid var(--accent)'
            : '1px solid var(--border)',
          borderRadius: 8,
        },
      });
      if (collapsed.has(id)) return;
      for (const child of node.childIds) {
        edges.push({
          id: `${id}-${child}`,
          source: id,
          target: child,
          style: {
            stroke: selectedPath.has(child) ? 'var(--accent)' : 'var(--border)',
          },
        });
        walk(child);
      }
    }
    walk(study.rootNodeId);
    return { nodes, edges };
  }, [study, collapsed, evaluations, settings]);
  return (
    <section className="panel tree-panel" aria-label="Variation tree">
      <p className="eyebrow">Your possibilities</p>
      <h2>One move. Many directions.</h2>
      <p className="subtle">
        Select a move to revisit it. Playing there keeps every other branch.
      </p>
      <div className="tree-canvas">
        <ReactFlow
          key={`${study.id}:${graph.nodes.length}`}
          nodes={graph.nodes}
          edges={graph.edges}
          onNodeClick={(_, node) => onSelect(node.id)}
          nodesDraggable={false}
          nodesConnectable={false}
          fitView
          fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
          maxZoom={1.2}
          minZoom={0.1}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <div className="controls">
        <Button
          disabled={!study.nodes[study.selectedNodeId]?.childIds.length}
          onClick={() =>
            setCollapsed((old) => {
              const next = new Set(old);
              if (next.has(study.selectedNodeId))
                next.delete(study.selectedNodeId);
              else next.add(study.selectedNodeId);
              return next;
            })
          }
        >
          {collapsed.has(study.selectedNodeId)
            ? 'Expand selected'
            : 'Collapse selected'}
        </Button>
      </div>
      <details>
        <summary>All variations (keyboard navigation)</summary>
        <div className="history">
          {Object.values(study.nodes).map((node) => (
            <Button
              key={node.id}
              aria-pressed={node.id === study.selectedNodeId}
              onClick={() => onSelect(node.id)}
            >
              {moveLabel(study, node)}
            </Button>
          ))}
        </div>
      </details>
    </section>
  );
}
