import React, { useState } from 'react';
import {
  CANVAS_PRESETS,
  findShapeById,
  getShapeBounds,
  resizeShapeToBounds,
  roundNum,
  translateShape,
} from '../model/document';
import { EyeIcon, GroupIcon, LockIcon, TrashIcon } from './Icons';

function LayerRow({
  shape,
  depth = 0,
  selectedIds,
  indexInTopOrder,
  totalTopCount,
  onSelect,
  onToggleVisible,
  onToggleLock,
  onRename,
  onReorder,
  onDelete,
}) {
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(shape.name || shape.type);
  const [expanded, setExpanded] = useState(true);
  const isSelected = selectedIds.includes(shape.id);
  const isTopLevel = depth === 0;

  const commitRename = () => {
    setRenaming(false);
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== shape.name) {
      onRename(shape.id, trimmed);
    } else {
      setNameDraft(shape.name || shape.type);
    }
  };

  return (
    <>
      <div
        className={`vf-layer-row ${isSelected ? 'is-selected' : ''} ${shape.visible === false ? 'is-hidden' : ''}`}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={(e) => onSelect(e, shape.id)}
        onDoubleClick={() => {
          setNameDraft(shape.name || shape.type);
          setRenaming(true);
        }}
        role="option"
        aria-selected={isSelected}
      >
        {shape.type === 'group' ? (
          <button
            type="button"
            className="vf-layer-caret"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            aria-label={expanded ? 'Collapse group' : 'Expand group'}
          >
            {expanded ? '▾' : '▸'}
          </button>
        ) : (
          <span className="vf-layer-type-dot" aria-hidden="true" />
        )}

        {renaming ? (
          <input
            type="text"
            className="vf-layer-rename-input"
            value={nameDraft}
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') setRenaming(false);
            }}
            aria-label="Layer name"
          />
        ) : (
          <span className="vf-layer-name" title={`${shape.name || shape.type} (${shape.type}) — Double-click to rename`}>
            {shape.name || shape.type}
          </span>
        )}

        <div className="vf-layer-actions" onClick={(e) => e.stopPropagation()}>
          {isTopLevel && (
            <>
              <button
                type="button"
                className="vf-mini-btn"
                disabled={indexInTopOrder === 0}
                onClick={() => onReorder(shape.id, 'forward')}
                title="Bring Forward"
                aria-label="Bring Forward"
              >
                ↑
              </button>
              <button
                type="button"
                className="vf-mini-btn"
                disabled={indexInTopOrder === totalTopCount - 1}
                onClick={() => onReorder(shape.id, 'backward')}
                title="Send Backward"
                aria-label="Send Backward"
              >
                ↓
              </button>
            </>
          )}
          <button
            type="button"
            className="vf-mini-btn"
            onClick={() => onToggleVisible(shape)}
            title={shape.visible === false ? 'Show layer' : 'Hide layer'}
            aria-label={shape.visible === false ? 'Show layer' : 'Hide layer'}
          >
            <EyeIcon off={shape.visible === false} />
          </button>
          <button
            type="button"
            className="vf-mini-btn"
            onClick={() => onToggleLock(shape)}
            title={shape.locked ? 'Unlock layer' : 'Lock layer'}
            aria-label={shape.locked ? 'Unlock layer' : 'Lock layer'}
          >
            <LockIcon locked={Boolean(shape.locked)} />
          </button>
          {isTopLevel && (
            <button
              type="button"
              className="vf-mini-btn is-danger"
              onClick={() => onDelete(shape.id)}
              title="Delete layer"
              aria-label="Delete layer"
            >
              <TrashIcon />
            </button>
          )}
        </div>
      </div>

      {shape.type === 'group' &&
        expanded &&
        [...(shape.children || [])]
          .reverse()
          .map((child) => (
            <LayerRow
              key={child.id}
              shape={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              indexInTopOrder={0}
              totalTopCount={1}
              onSelect={onSelect}
              onToggleVisible={onToggleVisible}
              onToggleLock={onToggleLock}
              onRename={onRename}
              onReorder={onReorder}
              onDelete={onDelete}
            />
          ))}
    </>
  );
}

export default function RightSidebar({
  doc,
  selectedIds,
  dispatch,
  extraTabs = null,
}) {
  const [activeTab, setActiveTab] = useState('design');

  const singleShape = selectedIds.length === 1 ? findShapeById(doc.shapes, selectedIds[0]) : null;
  const singleBounds = singleShape ? getShapeBounds(singleShape) : null;
  const reversedLayers = [...doc.shapes].reverse();

  const updateSelectedPatch = (patch) => {
    dispatch({ type: 'UPDATE_SHAPES_BY_ID', ids: selectedIds, patch });
  };

  const updateSingleGeometry = (field, rawVal) => {
    if (!singleShape || !singleBounds || singleShape.locked) return;
    const val = Number(rawVal);
    if (!Number.isFinite(val)) return;

    dispatch({
      type: 'UPDATE_SHAPE_FN',
      ids: [singleShape.id],
      updater: (shape) => {
        const b = getShapeBounds(shape);
        if (field === 'x') return translateShape(shape, val - b.x, 0);
        if (field === 'y') return translateShape(shape, 0, val - b.y);
        if (field === 'width') {
          return resizeShapeToBounds(shape, b, { ...b, width: Math.max(4, val) });
        }
        if (field === 'height') {
          return resizeShapeToBounds(shape, b, { ...b, height: Math.max(4, val) });
        }
        return shape;
      },
    });
  };

  const handleLayerSelect = (e, id) => {
    if (e.shiftKey) {
      const next = selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id];
      dispatch({ type: 'SET_SELECTION', ids: next });
    } else {
      dispatch({ type: 'SET_SELECTION', ids: [id] });
    }
  };

  return (
    <aside className="vf-right-sidebar" aria-label="Properties and layers">
      <div className="vf-sidebar-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'design'}
          className={`vf-tab-btn ${activeTab === 'design' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('design')}
        >
          Properties
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'layers'}
          className={`vf-tab-btn ${activeTab === 'layers' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('layers')}
        >
          Layers ({doc.shapes.length})
        </button>
        {extraTabs &&
          extraTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`vf-tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
      </div>

      {activeTab === 'design' && (
        <div className="vf-panel-scroll">
          {selectedIds.length === 0 && (
            <div className="vf-inspector-section">
              <h3 className="vf-section-title">Canvas Document</h3>

              <label className="vf-field">
                <span>Preset</span>
                <select
                  value={`${doc.canvas.width}x${doc.canvas.height}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number);
                    if (w && h) dispatch({ type: 'UPDATE_CANVAS', patch: { width: w, height: h } });
                  }}
                >
                  {CANVAS_PRESETS.map((p) => (
                    <option key={p.label} value={`${p.width}x${p.height}`}>
                      {p.label}
                    </option>
                  ))}
                  {!CANVAS_PRESETS.some(
                    (p) => p.width === doc.canvas.width && p.height === doc.canvas.height,
                  ) && (
                    <option value={`${doc.canvas.width}x${doc.canvas.height}`}>
                      Custom ({doc.canvas.width} × {doc.canvas.height})
                    </option>
                  )}
                </select>
              </label>

              <div className="vf-field-row">
                <label className="vf-field">
                  <span>Width</span>
                  <input
                    type="number"
                    min={64}
                    max={4096}
                    value={doc.canvas.width}
                    onChange={(e) =>
                      dispatch({
                        type: 'UPDATE_CANVAS',
                        patch: { width: Math.max(64, Math.min(4096, Number(e.target.value) || 960)) },
                      })
                    }
                  />
                </label>
                <label className="vf-field">
                  <span>Height</span>
                  <input
                    type="number"
                    min={64}
                    max={4096}
                    value={doc.canvas.height}
                    onChange={(e) =>
                      dispatch({
                        type: 'UPDATE_CANVAS',
                        patch: { height: Math.max(64, Math.min(4096, Number(e.target.value) || 640)) },
                      })
                    }
                  />
                </label>
              </div>

              <div className="vf-field">
                <span>Background</span>
                <div className="vf-bg-options">
                  <button
                    type="button"
                    className={`vf-chip ${doc.canvas.background === '#ffffff' ? 'is-active' : ''}`}
                    onClick={() => dispatch({ type: 'UPDATE_CANVAS', patch: { background: '#ffffff' } })}
                  >
                    White
                  </button>
                  <button
                    type="button"
                    className={`vf-chip ${doc.canvas.background === 'transparent' ? 'is-active' : ''}`}
                    onClick={() => dispatch({ type: 'UPDATE_CANVAS', patch: { background: 'transparent' } })}
                  >
                    Transparent
                  </button>
                  <input
                    type="color"
                    aria-label="Custom canvas background color"
                    value={doc.canvas.background === 'transparent' ? '#ffffff' : doc.canvas.background}
                    onChange={(e) => dispatch({ type: 'UPDATE_CANVAS', patch: { background: e.target.value } })}
                  />
                </div>
              </div>

              <h3 className="vf-section-title" style={{ marginTop: 16 }}>
                Grid &amp; Guides
              </h3>
              <label className="vf-check-field">
                <input
                  type="checkbox"
                  checked={Boolean(doc.canvas.showGrid)}
                  onChange={(e) => dispatch({ type: 'UPDATE_CANVAS', patch: { showGrid: e.target.checked } })}
                />
                <span>Show Grid</span>
              </label>
              <label className="vf-check-field">
                <input
                  type="checkbox"
                  checked={Boolean(doc.canvas.snapToGrid)}
                  onChange={(e) => dispatch({ type: 'UPDATE_CANVAS', patch: { snapToGrid: e.target.checked } })}
                />
                <span>Snap to Grid</span>
              </label>
              <label className="vf-check-field">
                <input
                  type="checkbox"
                  checked={Boolean(doc.canvas.showRulers)}
                  onChange={(e) => dispatch({ type: 'UPDATE_CANVAS', patch: { showRulers: e.target.checked } })}
                />
                <span>Show Rulers</span>
              </label>
              <label className="vf-field">
                <span>Grid Size (px)</span>
                <input
                  type="number"
                  min={4}
                  max={100}
                  value={doc.canvas.gridSize}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CANVAS',
                      patch: { gridSize: Math.max(4, Math.min(100, Number(e.target.value) || 20)) },
                    })
                  }
                />
              </label>
            </div>
          )}

          {singleShape && singleBounds && (
            <div className="vf-inspector-section">
              <div className="vf-inspector-header">
                <h3 className="vf-section-title">{singleShape.type.toUpperCase()}</h3>
                <div className="vf-inline-actions">
                  <button
                    type="button"
                    className="vf-mini-btn"
                    onClick={() => updateSelectedPatch({ visible: singleShape.visible === false })}
                    title={singleShape.visible === false ? 'Show' : 'Hide'}
                  >
                    <EyeIcon off={singleShape.visible === false} />
                  </button>
                  <button
                    type="button"
                    className="vf-mini-btn"
                    onClick={() => updateSelectedPatch({ locked: !singleShape.locked })}
                    title={singleShape.locked ? 'Unlock' : 'Lock'}
                  >
                    <LockIcon locked={Boolean(singleShape.locked)} />
                  </button>
                  {singleShape.type === 'group' && (
                    <button
                      type="button"
                      className="vf-btn vf-btn-ghost vf-btn-xs"
                      onClick={() => dispatch({ type: 'UNGROUP_SELECTED' })}
                    >
                      Ungroup
                    </button>
                  )}
                </div>
              </div>

              <label className="vf-field">
                <span>Name</span>
                <input
                  type="text"
                  value={singleShape.name || ''}
                  onChange={(e) => updateSelectedPatch({ name: e.target.value })}
                />
              </label>

              <div className="vf-field-row">
                <label className="vf-field">
                  <span>X</span>
                  <input
                    type="number"
                    value={roundNum(singleBounds.x)}
                    disabled={Boolean(singleShape.locked)}
                    onChange={(e) => updateSingleGeometry('x', e.target.value)}
                  />
                </label>
                <label className="vf-field">
                  <span>Y</span>
                  <input
                    type="number"
                    value={roundNum(singleBounds.y)}
                    disabled={Boolean(singleShape.locked)}
                    onChange={(e) => updateSingleGeometry('y', e.target.value)}
                  />
                </label>
              </div>

              <div className="vf-field-row">
                <label className="vf-field">
                  <span>W</span>
                  <input
                    type="number"
                    min={4}
                    value={roundNum(singleBounds.width)}
                    disabled={Boolean(singleShape.locked)}
                    onChange={(e) => updateSingleGeometry('width', e.target.value)}
                  />
                </label>
                <label className="vf-field">
                  <span>H</span>
                  <input
                    type="number"
                    min={4}
                    value={roundNum(singleBounds.height)}
                    disabled={Boolean(singleShape.locked)}
                    onChange={(e) => updateSingleGeometry('height', e.target.value)}
                  />
                </label>
              </div>

              <div className="vf-field-row">
                <label className="vf-field">
                  <span>Rotation (°)</span>
                  <input
                    type="number"
                    value={roundNum(singleShape.rotation || 0)}
                    disabled={Boolean(singleShape.locked)}
                    onChange={(e) => updateSelectedPatch({ rotation: Number(e.target.value) || 0 })}
                  />
                </label>
                <label className="vf-field">
                  <span>Opacity (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={Math.round((singleShape.opacity ?? 1) * 100)}
                    onChange={(e) =>
                      updateSelectedPatch({
                        opacity: Math.max(0, Math.min(1, (Number(e.target.value) || 0) / 100)),
                      })
                    }
                  />
                </label>
              </div>

              {singleShape.type !== 'group' && (
                <>
                  <h3 className="vf-section-title" style={{ marginTop: 14 }}>
                    Appearance
                  </h3>

                  {singleShape.type !== 'line' && singleShape.type !== 'pencil' && (
                    <div className="vf-field">
                      <span>Fill</span>
                      <div className="vf-color-row">
                        <input
                          type="color"
                          disabled={singleShape.fill === 'none'}
                          value={singleShape.fill && singleShape.fill !== 'none' ? singleShape.fill : '#3b82f6'}
                          onChange={(e) => updateSelectedPatch({ fill: e.target.value })}
                        />
                        <button
                          type="button"
                          className={`vf-chip ${singleShape.fill === 'none' ? 'is-active' : ''}`}
                          onClick={() =>
                            updateSelectedPatch({
                              fill: singleShape.fill === 'none' ? '#3b82f6' : 'none',
                            })
                          }
                        >
                          {singleShape.fill === 'none' ? 'No Fill' : 'None'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="vf-field-row">
                    <div className="vf-field">
                      <span>Stroke</span>
                      <div className="vf-color-row">
                        <input
                          type="color"
                          disabled={singleShape.stroke === 'none'}
                          value={singleShape.stroke && singleShape.stroke !== 'none' ? singleShape.stroke : '#0f172a'}
                          onChange={(e) => updateSelectedPatch({ stroke: e.target.value })}
                        />
                        <button
                          type="button"
                          className={`vf-chip ${singleShape.stroke === 'none' ? 'is-active' : ''}`}
                          onClick={() =>
                            updateSelectedPatch({
                              stroke: singleShape.stroke === 'none' ? '#0f172a' : 'none',
                            })
                          }
                        >
                          None
                        </button>
                      </div>
                    </div>
                    <label className="vf-field">
                      <span>Width</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        step={0.5}
                        value={singleShape.strokeWidth ?? 0}
                        onChange={(e) =>
                          updateSelectedPatch({ strokeWidth: Math.max(0, Number(e.target.value) || 0) })
                        }
                      />
                    </label>
                  </div>
                </>
              )}

              {(singleShape.type === 'rectangle' || singleShape.type === 'square') && (
                <label className="vf-field">
                  <span>Corner Radius</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={singleShape.rx || 0}
                    onChange={(e) => updateSelectedPatch({ rx: Math.max(0, Number(e.target.value) || 0) })}
                  />
                </label>
              )}

              {singleShape.type === 'polygon' && (
                <label className="vf-field">
                  <span>Sides</span>
                  <input
                    type="number"
                    min={3}
                    max={24}
                    value={singleShape.sides || 6}
                    onChange={(e) =>
                      updateSelectedPatch({ sides: Math.max(3, Math.min(24, Number(e.target.value) || 6)) })
                    }
                  />
                </label>
              )}

              {singleShape.type === 'text' && (
                <>
                  <label className="vf-field">
                    <span>Text Content</span>
                    <textarea
                      rows={2}
                      value={singleShape.text || ''}
                      onChange={(e) => updateSelectedPatch({ text: e.target.value })}
                    />
                  </label>
                  <div className="vf-field-row">
                    <label className="vf-field">
                      <span>Font Size</span>
                      <input
                        type="number"
                        min={8}
                        max={200}
                        value={singleShape.fontSize || 24}
                        onChange={(e) =>
                          updateSelectedPatch({ fontSize: Math.max(8, Number(e.target.value) || 24) })
                        }
                      />
                    </label>
                    <label className="vf-field">
                      <span>Weight</span>
                      <select
                        value={singleShape.fontWeight || '600'}
                        onChange={(e) => updateSelectedPatch({ fontWeight: e.target.value })}
                      >
                        <option value="400">Regular</option>
                        <option value="600">SemiBold</option>
                        <option value="700">Bold</option>
                      </select>
                    </label>
                  </div>
                </>
              )}
            </div>
          )}

          {selectedIds.length >= 2 && (
            <div className="vf-inspector-section">
              <h3 className="vf-section-title">{selectedIds.length} Objects Selected</h3>

              <div className="vf-align-grid" role="group" aria-label="Align objects">
                <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'ALIGN_SELECTED', alignment: 'left' })}>Align L</button>
                <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'ALIGN_SELECTED', alignment: 'center' })}>Align C</button>
                <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'ALIGN_SELECTED', alignment: 'right' })}>Align R</button>
                <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'ALIGN_SELECTED', alignment: 'top' })}>Align T</button>
                <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'ALIGN_SELECTED', alignment: 'middle' })}>Align M</button>
                <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'ALIGN_SELECTED', alignment: 'bottom' })}>Align B</button>
              </div>

              {selectedIds.length >= 3 && (
                <div className="vf-field-row" style={{ marginTop: 8 }}>
                  <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'DISTRIBUTE_SELECTED', axis: 'horizontal' })}>
                    Distribute H
                  </button>
                  <button type="button" className="vf-btn vf-btn-secondary vf-btn-xs" onClick={() => dispatch({ type: 'DISTRIBUTE_SELECTED', axis: 'vertical' })}>
                    Distribute V
                  </button>
                </div>
              )}

              <div className="vf-field-row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="vf-btn vf-btn-primary vf-btn-xs"
                  onClick={() => dispatch({ type: 'GROUP_SELECTED' })}
                >
                  <GroupIcon /> Group (Ctrl+G)
                </button>
                <button
                  type="button"
                  className="vf-btn vf-btn-secondary vf-btn-xs"
                  onClick={() => dispatch({ type: 'DUPLICATE_SELECTED' })}
                >
                  Duplicate
                </button>
              </div>

              <div className="vf-field" style={{ marginTop: 12 }}>
                <span>Common Fill</span>
                <input
                  type="color"
                  defaultValue="#3b82f6"
                  onChange={(e) => updateSelectedPatch({ fill: e.target.value })}
                />
              </div>
              <div className="vf-field">
                <span>Common Opacity (%)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  defaultValue={100}
                  onChange={(e) => updateSelectedPatch({ opacity: Number(e.target.value) / 100 })}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'layers' && (
        <div className="vf-panel-scroll">
          <div className="vf-layers-toolbar">
            <span>{doc.shapes.length} layer{doc.shapes.length === 1 ? '' : 's'}</span>
            {selectedIds.length >= 2 && (
              <button
                type="button"
                className="vf-btn vf-btn-ghost vf-btn-xs"
                onClick={() => dispatch({ type: 'GROUP_SELECTED' })}
              >
                Group
              </button>
            )}
          </div>

          {reversedLayers.length === 0 ? (
            <div className="vf-empty-state">
              No layers yet. Draw or import SVG elements to see your layer hierarchy here.
            </div>
          ) : (
            <div className="vf-layers-list" role="listbox" aria-label="Document layers">
              {reversedLayers.map((shape, idx) => (
                <LayerRow
                  key={shape.id}
                  shape={shape}
                  selectedIds={selectedIds}
                  indexInTopOrder={idx}
                  totalTopCount={reversedLayers.length}
                  onSelect={handleLayerSelect}
                  onToggleVisible={(s) =>
                    dispatch({
                      type: 'UPDATE_SHAPES_BY_ID',
                      ids: [s.id],
                      patch: { visible: s.visible === false },
                    })
                  }
                  onToggleLock={(s) =>
                    dispatch({
                      type: 'UPDATE_SHAPES_BY_ID',
                      ids: [s.id],
                      patch: { locked: !s.locked },
                    })
                  }
                  onRename={(id, name) =>
                    dispatch({ type: 'UPDATE_SHAPES_BY_ID', ids: [id], patch: { name } })
                  }
                  onReorder={(id, direction) =>
                    dispatch({ type: 'REORDER_LAYER', id, direction })
                  }
                  onDelete={(id) => dispatch({ type: 'DELETE_SELECTED', ids: [id] })}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {extraTabs &&
        extraTabs.map((tab) =>
          activeTab === tab.id ? (
            <div key={tab.id} className="vf-panel-scroll">
              {tab.render()}
            </div>
          ) : null,
        )}
    </aside>
  );
}
