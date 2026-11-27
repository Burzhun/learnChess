'use client';
import { useId } from 'react';
import { moveLabel, type Study, type StudyNode } from '@chess-coach/study-tree';
import { Button } from './ui/button';

export function MoveHistory({
  study,
  nodes,
  label = 'Move history',
  onSelect,
  disabled = false,
  onPlayFromHere,
  playDisabled = false,
}: {
  study: Study;
  nodes: readonly StudyNode[];
  label?: string;
  onSelect: (nodeId: string) => void;
  disabled?: boolean;
  onPlayFromHere?: () => void;
  playDisabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="move-history">
      <label htmlFor={id}>Moves</label>
      <select
        id={id}
        aria-label={label}
        size={5}
        // Path indices are stable across server/client rendering. Local study
        // UUIDs are generated separately and must not become option values.
        value={nodes.findIndex((node) => node.id === study.selectedNodeId)}
        disabled={disabled}
        onChange={(event) => {
          const node = nodes[Number(event.target.value)];
          if (node) onSelect(node.id);
        }}
      >
        {nodes.map((node, index) => (
          <option key={node.id} value={index}>
            {moveLabel(study, node)}
          </option>
        ))}
      </select>
      {onPlayFromHere && (
        <Button
          icon="play"
          variant="default"
          disabled={disabled || playDisabled}
          onClick={onPlayFromHere}
        >
          Play from here
        </Button>
      )}
    </div>
  );
}
