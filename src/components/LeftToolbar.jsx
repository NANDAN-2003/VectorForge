import React from 'react';
import {
  CircleIcon,
  EllipseIcon,
  EraserIcon,
  HandIcon,
  LineIcon,
  PencilIcon,
  PenPathIcon,
  PolygonIcon,
  RectIcon,
  SelectIcon,
  SquareIcon,
  TextIcon,
  TriangleIcon,
} from './Icons';

const TOOL_ITEMS = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: SelectIcon, draggable: false },
  { id: 'pan', label: 'Pan (or Space+Drag)', shortcut: 'H', icon: HandIcon, draggable: false },
  { id: 'divider-1', type: 'divider' },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', icon: RectIcon, draggable: true },
  { id: 'square', label: 'Square', shortcut: 'S', icon: SquareIcon, draggable: true },
  { id: 'circle', label: 'Circle', shortcut: 'C', icon: CircleIcon, draggable: true },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'E', icon: EllipseIcon, draggable: true },
  { id: 'triangle', label: 'Triangle', shortcut: 'T', icon: TriangleIcon, draggable: true },
  { id: 'polygon', label: 'Polygon', shortcut: 'G', icon: PolygonIcon, draggable: true },
  { id: 'line', label: 'Line', shortcut: 'L', icon: LineIcon, draggable: true },
  { id: 'divider-2', type: 'divider' },
  { id: 'path', label: 'Pen Path', shortcut: 'P', icon: PenPathIcon, draggable: false },
  { id: 'pencil', label: 'Freehand Pencil', shortcut: 'B', icon: PencilIcon, draggable: false },
  { id: 'eraser', label: 'Vector Eraser', shortcut: 'K', icon: EraserIcon, draggable: false },
  { id: 'text', label: 'Text', shortcut: 'X', icon: TextIcon, draggable: true },
];

export default function LeftToolbar({
  currentTool,
  setCurrentTool,
  toolDefaults,
  setToolDefaults,
}) {
  const handleDragStart = (e, toolId) => {
    e.dataTransfer.setData('shapeType', toolId);
  };

  return (
    <aside className="vf-left-toolbar" aria-label="Drawing tools">
      <div className="vf-tool-list" role="toolbar" aria-orientation="vertical">
        {TOOL_ITEMS.map((item) => {
          if (item.type === 'divider') {
            return <div key={item.id} className="vf-tool-divider" role="separator" />;
          }
          const IconComponent = item.icon;
          const active = currentTool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`vf-tool-btn ${active ? 'is-active' : ''}`}
              onClick={() => setCurrentTool(item.id)}
              draggable={item.draggable}
              onDragStart={item.draggable ? (e) => handleDragStart(e, item.id) : undefined}
              title={`${item.label} (${item.shortcut})${item.draggable ? ' — Click or drag onto canvas' : ''}`}
              aria-label={item.label}
              aria-pressed={active}
            >
              <IconComponent />
            </button>
          );
        })}
      </div>

      <div className="vf-tool-swatches" title="Default fill & stroke for new shapes">
        <label className="vf-swatch-control" aria-label="Default fill color">
          <span className="vf-swatch-label">Fill</span>
          <input
            type="color"
            value={toolDefaults.fill === 'none' ? '#3b82f6' : toolDefaults.fill}
            onChange={(e) => setToolDefaults((prev) => ({ ...prev, fill: e.target.value }))}
          />
        </label>
        <label className="vf-swatch-control" aria-label="Default stroke color">
          <span className="vf-swatch-label">Line</span>
          <input
            type="color"
            value={toolDefaults.stroke === 'none' ? '#0f172a' : toolDefaults.stroke}
            onChange={(e) => setToolDefaults((prev) => ({ ...prev, stroke: e.target.value }))}
          />
        </label>
      </div>
    </aside>
  );
}
