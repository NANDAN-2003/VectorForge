import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPathDataFromPoints,
  createShape,
  eraseFromPolylineShape,
  findShapeById,
  getSelectionBounds,
  getShapeBounds,
  getShapeCenter,
  mapShapesById,
  resizeShapeToBounds,
  roundNum,
  snapValue,
  translateShape,
} from '../model/document';
import ShapeNode from './ShapeNode';

const HANDLE_CURSORS = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

function computeNextBounds(startBounds, handle, dx, dy, keepAspect = false) {
  let { x, y, width, height } = startBounds;
  const minSize = 6;

  if (handle.includes('e')) width = Math.max(minSize, startBounds.width + dx);
  if (handle.includes('s')) height = Math.max(minSize, startBounds.height + dy);
  if (handle.includes('w')) {
    const nextW = Math.max(minSize, startBounds.width - dx);
    x = startBounds.x + (startBounds.width - nextW);
    width = nextW;
  }
  if (handle.includes('n')) {
    const nextH = Math.max(minSize, startBounds.height - dy);
    y = startBounds.y + (startBounds.height - nextH);
    height = nextH;
  }

  if (keepAspect && startBounds.width > 0 && startBounds.height > 0) {
    const ratio = startBounds.width / startBounds.height;
    if (width / height > ratio) {
      width = height * ratio;
    } else {
      height = width / ratio;
    }
  }

  return { x, y, width, height };
}

function Ruler({ orientation, length, zoom, offset }) {
  const step = zoom >= 1.5 ? 25 : zoom >= 0.6 ? 50 : 100;
  const ticks = [];
  const startCoord = Math.floor(-offset / zoom / step) * step;
  const endCoord = Math.ceil((length - offset) / zoom / step) * step;

  for (let val = startCoord; val <= endCoord; val += step) {
    const pos = val * zoom + offset;
    if (pos < -20 || pos > length + 20) continue;
    ticks.push({ val, pos });
  }

  return (
    <div className={`vf-ruler vf-ruler-${orientation}`} aria-hidden="true">
      {ticks.map((t) => (
        <div
          key={t.val}
          className="vf-ruler-tick"
          style={orientation === 'horizontal' ? { left: `${t.pos}px` } : { top: `${t.pos}px` }}
        >
          <span>{t.val}</span>
        </div>
      ))}
    </div>
  );
}

export default function CanvasWorkspace({
  doc,
  selectedIds,
  currentTool,
  toolDefaults,
  viewport,
  setViewport,
  dispatch,
  onStatusToast,
}) {
  const containerRef = useRef(null);
  const interactionRef = useRef(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [cursorDocPos, setCursorDocPos] = useState({ x: 0, y: 0 });
  const [shapeDraft, setShapeDraft] = useState(null);
  const [pencilPoints, setPencilPoints] = useState([]);
  const [penPathPoints, setPenPathPoints] = useState([]);
  const [marquee, setMarquee] = useState(null);
  const [editingTextId, setEditingTextId] = useState(null);
  const [editingTextValue, setEditingTextValue] = useState('');
  const [contextMenu, setContextMenu] = useState(null);
  const [containerSize, setContainerSize] = useState({ width: 900, height: 600 });

  const { canvas, shapes } = doc;
  const effectiveTool = spacePressed ? 'pan' : currentTool;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Spacebar pan & Pen Enter/Escape handling
  useEffect(() => {
    const isInputFocused = (target) => {
      if (!target) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const handleKeyDown = (e) => {
      if (isInputFocused(e.target)) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
      }
      if (e.key === 'Enter' && currentTool === 'path' && penPathPoints.length >= 2) {
        e.preventDefault();
        const newPath = createShape(
          'path',
          { points: penPathPoints, closed: false, fill: 'none' },
          toolDefaults,
        );
        dispatch({ type: 'ADD_SHAPE', shape: newPath });
        setPenPathPoints([]);
      }
      if (e.key === 'Escape') {
        setPenPathPoints([]);
        setShapeDraft(null);
        setContextMenu(null);
        setEditingTextId(null);
      }
    };

    const handleKeyUp = (e) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [currentTool, penPathPoints, toolDefaults, dispatch]);

  const screenToDoc = useCallback(
    (clientX, clientY) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - viewport.panX) / viewport.zoom,
        y: (sy - viewport.panY) / viewport.zoom,
      };
    },
    [viewport],
  );

  const maybeSnap = useCallback(
    (pt) => ({
      x: snapValue(pt.x, canvas.gridSize, canvas.snapToGrid),
      y: snapValue(pt.y, canvas.gridSize, canvas.snapToGrid),
    }),
    [canvas.gridSize, canvas.snapToGrid],
  );

  const selectionBounds = useMemo(
    () => getSelectionBounds(shapes, selectedIds),
    [shapes, selectedIds],
  );

  const singleSelectedShape = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    return findShapeById(shapes, selectedIds[0]);
  }, [shapes, selectedIds]);

  const finishTextEdit = useCallback(() => {
    if (!editingTextId) return;
    const trimmed = editingTextValue.trim();
    if (trimmed) {
      dispatch({
        type: 'UPDATE_SHAPES_BY_ID',
        ids: [editingTextId],
        patch: { text: editingTextValue },
      });
    }
    setEditingTextId(null);
  }, [editingTextId, editingTextValue, dispatch]);

  // Global pointer move & pointer up while interacting
  useEffect(() => {
    const handlePointerMove = (e) => {
      const docPt = screenToDoc(e.clientX, e.clientY);
      setCursorDocPos(docPt);

      const active = interactionRef.current;
      if (!active) return;

      if (active.mode === 'pan') {
        const dx = e.clientX - active.startClientX;
        const dy = e.clientY - active.startClientY;
        setViewport((vp) => ({
          ...vp,
          panX: active.startPanX + dx,
          panY: active.startPanY + dy,
        }));
        return;
      }

      if (active.mode === 'drag') {
        const rawDx = docPt.x - active.startDocPt.x;
        const rawDy = docPt.y - active.startDocPt.y;
        const snappedOrigin = maybeSnap({
          x: active.startSelectionBounds.x + rawDx,
          y: active.startSelectionBounds.y + rawDy,
        });
        const dx = snappedOrigin.x - active.startSelectionBounds.x;
        const dy = snappedOrigin.y - active.startSelectionBounds.y;

        const idSet = new Set(active.targetIds);
        const nextShapes = mapShapesById(active.baselineShapes, idSet, (shape) =>
          shape.locked ? shape : translateShape(shape, dx, dy),
        );
        active.moved = active.moved || Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2;
        dispatch({ type: 'SET_SHAPES_TRANSIENT', shapes: nextShapes });
        return;
      }

      if (active.mode === 'resize') {
        const snappedPt = maybeSnap(docPt);
        const dx = snappedPt.x - active.startSnappedPt.x;
        const dy = snappedPt.y - active.startSnappedPt.y;
        const nextBounds = computeNextBounds(
          active.startBounds,
          active.handle,
          dx,
          dy,
          e.shiftKey || active.singleType === 'square' || active.singleType === 'circle',
        );
        const idSet = new Set(active.targetIds);
        const nextShapes = mapShapesById(active.baselineShapes, idSet, (shape) => {
          if (shape.locked) return shape;
          const sb = getShapeBounds(shape);
          const relX = (sb.x - active.startBounds.x) / Math.max(1, active.startBounds.width);
          const relY = (sb.y - active.startBounds.y) / Math.max(1, active.startBounds.height);
          const relW = sb.width / Math.max(1, active.startBounds.width);
          const relH = sb.height / Math.max(1, active.startBounds.height);
          const targetBounds = {
            x: nextBounds.x + relX * nextBounds.width,
            y: nextBounds.y + relY * nextBounds.height,
            width: Math.max(4, relW * nextBounds.width),
            height: Math.max(4, relH * nextBounds.height),
          };
          return resizeShapeToBounds(shape, sb, targetBounds);
        });
        active.moved = true;
        dispatch({ type: 'SET_SHAPES_TRANSIENT', shapes: nextShapes });
        return;
      }

      if (active.mode === 'rotate') {
        const { cx, cy } = active.center;
        let angle = (Math.atan2(docPt.y - cy, docPt.x - cx) * 180) / Math.PI + 90;
        if (e.shiftKey) angle = Math.round(angle / 15) * 15;
        const nextAngle = roundNum(angle);
        const idSet = new Set(active.targetIds);
        const nextShapes = mapShapesById(active.baselineShapes, idSet, (shape) =>
          shape.locked ? shape : { ...shape, rotation: nextAngle },
        );
        active.moved = true;
        dispatch({ type: 'SET_SHAPES_TRANSIENT', shapes: nextShapes });
        return;
      }

      if (active.mode === 'vertex') {
        const snapped = maybeSnap(docPt);
        const idSet = new Set([active.shapeId]);
        const nextShapes = mapShapesById(active.baselineShapes, idSet, (shape) => {
          if (shape.locked || !shape.points) return shape;
          const nextPts = shape.points.map((pt, idx) =>
            idx === active.vertexIndex ? { x: roundNum(snapped.x), y: roundNum(snapped.y) } : pt,
          );
          return { ...shape, points: nextPts };
        });
        active.moved = true;
        dispatch({ type: 'SET_SHAPES_TRANSIENT', shapes: nextShapes });
        return;
      }

      if (active.mode === 'drawShape') {
        const snapped = maybeSnap(docPt);
        setShapeDraft({
          tool: active.tool,
          start: active.startPt,
          current: snapped,
          shiftKey: e.shiftKey,
        });
        return;
      }

      if (active.mode === 'pencil') {
        setPencilPoints((prev) => {
          const last = prev[prev.length - 1];
          if (!last || Math.hypot(docPt.x - last.x, docPt.y - last.y) > 2) {
            const next = [...prev, { x: roundNum(docPt.x), y: roundNum(docPt.y) }];
            active.points = next;
            return next;
          }
          return prev;
        });
        return;
      }

      if (active.mode === 'eraser') {
        active.currentShapes = active.currentShapes.flatMap((shape) =>
          shape.locked ? [shape] : eraseFromPolylineShape(shape, docPt.x, docPt.y, 12),
        );
        active.moved = true;
        dispatch({ type: 'SET_SHAPES_TRANSIENT', shapes: active.currentShapes });
        return;
      }

      if (active.mode === 'marquee') {
        setMarquee({
          x: Math.min(active.startDocPt.x, docPt.x),
          y: Math.min(active.startDocPt.y, docPt.y),
          width: Math.abs(docPt.x - active.startDocPt.x),
          height: Math.abs(docPt.y - active.startDocPt.y),
        });
      }
    };

    const handlePointerUp = () => {
      const active = interactionRef.current;
      if (!active) return;
      interactionRef.current = null;

      if (
        (active.mode === 'drag' ||
          active.mode === 'resize' ||
          active.mode === 'rotate' ||
          active.mode === 'vertex' ||
          active.mode === 'eraser') &&
        active.moved
      ) {
        dispatch({ type: 'COMMIT_SHAPES_SNAPSHOT', baselineShapes: active.baselineShapes });
      } else if (active.mode === 'drawShape') {
        setShapeDraft((draft) => {
          const endPt = draft?.current || active.startPt;
          const dx = endPt.x - active.startPt.x;
          const dy = endPt.y - active.startPt.y;
          const dragged = Math.hypot(dx, dy) > 6;

          let newShape = null;
          if (active.tool === 'line') {
            newShape = createShape(
              'line',
              dragged
                ? { x1: active.startPt.x, y1: active.startPt.y, x2: endPt.x, y2: endPt.y }
                : { x1: active.startPt.x, y1: active.startPt.y, x2: active.startPt.x + 120, y2: active.startPt.y },
              toolDefaults,
            );
          } else {
            const x = dragged ? Math.min(active.startPt.x, endPt.x) : active.startPt.x - 45;
            const y = dragged ? Math.min(active.startPt.y, endPt.y) : active.startPt.y - 35;
            const rawW = dragged ? Math.abs(dx) : active.tool === 'rectangle' ? 120 : 80;
            const rawH = dragged ? Math.abs(dy) : active.tool === 'rectangle' ? 72 : 80;
            const side = Math.max(rawW, rawH);

            if (active.tool === 'rectangle') {
              newShape = createShape('rectangle', { x, y, width: rawW, height: rawH }, toolDefaults);
            } else if (active.tool === 'square') {
              newShape = createShape('square', { x, y, width: side, height: side }, toolDefaults);
            } else if (active.tool === 'triangle') {
              newShape = createShape('triangle', { x, y, width: rawW, height: rawH }, toolDefaults);
            } else if (active.tool === 'circle') {
              const r = Math.max(8, side / 2);
              newShape = createShape('circle', { cx: x + r, cy: y + r, r }, toolDefaults);
            } else if (active.tool === 'ellipse') {
              const rx = Math.max(8, rawW / 2);
              const ry = Math.max(8, rawH / 2);
              newShape = createShape('ellipse', { cx: x + rx, cy: y + ry, rx, ry }, toolDefaults);
            } else if (active.tool === 'polygon') {
              const r = Math.max(10, side / 2);
              newShape = createShape(
                'polygon',
                { cx: x + r, cy: y + r, r, sides: toolDefaults.polygonSides || 6 },
                toolDefaults,
              );
            }
          }

          if (newShape) {
            dispatch({ type: 'ADD_SHAPE', shape: newShape });
          }
          return null;
        });
      } else if (active.mode === 'pencil') {
        const pts = active.points || [];
        if (pts.length >= 2) {
          const stroke = createShape('pencil', { points: pts }, toolDefaults);
          dispatch({ type: 'ADD_SHAPE', shape: stroke });
        }
        setPencilPoints([]);
      } else if (active.mode === 'marquee') {
        setMarquee((box) => {
          if (box && (box.width > 4 || box.height > 4)) {
            const matched = shapes
              .filter((s) => s.visible !== false && !s.locked)
              .filter((s) => {
                const b = getShapeBounds(s);
                return (
                  b.x < box.x + box.width &&
                  b.x + b.width > box.x &&
                  b.y < box.y + box.height &&
                  b.y + b.height > box.y
                );
              })
              .map((s) => s.id);
            dispatch({
              type: 'SET_SELECTION',
              ids: active.shiftKey ? Array.from(new Set([...selectedIds, ...matched])) : matched,
            });
          } else if (!active.shiftKey) {
            dispatch({ type: 'SET_SELECTION', ids: [] });
          }
          return null;
        });
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [screenToDoc, maybeSnap, setViewport, dispatch, toolDefaults, shapes, selectedIds]);

  const handleCanvasPointerDown = (e) => {
    setContextMenu(null);
    if (editingTextId) finishTextEdit();

    if (e.button === 1 || effectiveTool === 'pan') {
      e.preventDefault();
      interactionRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: viewport.panX,
        startPanY: viewport.panY,
      };
      return;
    }

    if (e.button !== 0) return;

    const docPt = screenToDoc(e.clientX, e.clientY);
    const snapped = maybeSnap(docPt);

    if (effectiveTool === 'select') {
      interactionRef.current = {
        mode: 'marquee',
        startDocPt: docPt,
        shiftKey: e.shiftKey,
      };
      return;
    }

    if (effectiveTool === 'pencil') {
      const startPt = { x: roundNum(docPt.x), y: roundNum(docPt.y) };
      setPencilPoints([startPt]);
      interactionRef.current = { mode: 'pencil', points: [startPt] };
      return;
    }

    if (effectiveTool === 'eraser') {
      interactionRef.current = {
        mode: 'eraser',
        baselineShapes: shapes,
        currentShapes: shapes,
        moved: false,
      };
      return;
    }

    if (effectiveTool === 'text') {
      const textShape = createShape(
        'text',
        { x: roundNum(snapped.x), y: roundNum(snapped.y), text: 'Text' },
        toolDefaults,
      );
      dispatch({ type: 'ADD_SHAPE', shape: textShape });
      setEditingTextId(textShape.id);
      setEditingTextValue(textShape.text);
      return;
    }

    if (effectiveTool === 'path') {
      const first = penPathPoints[0];
      if (first && penPathPoints.length >= 3 && Math.hypot(snapped.x - first.x, snapped.y - first.y) < 10) {
        const closedPath = createShape(
          'path',
          { points: penPathPoints, closed: true },
          toolDefaults,
        );
        dispatch({ type: 'ADD_SHAPE', shape: closedPath });
        setPenPathPoints([]);
        return;
      }
      setPenPathPoints((prev) => [...prev, { x: roundNum(snapped.x), y: roundNum(snapped.y) }]);
      return;
    }

    if (['rectangle', 'square', 'circle', 'ellipse', 'triangle', 'polygon', 'line'].includes(effectiveTool)) {
      interactionRef.current = {
        mode: 'drawShape',
        tool: effectiveTool,
        startPt: snapped,
      };
      setShapeDraft({ tool: effectiveTool, start: snapped, current: snapped });
    }
  };

  const handleCanvasDoubleClick = () => {
    if (effectiveTool === 'path' && penPathPoints.length >= 2) {
      const newPath = createShape(
        'path',
        { points: penPathPoints, closed: false, fill: 'none' },
        toolDefaults,
      );
      dispatch({ type: 'ADD_SHAPE', shape: newPath });
      setPenPathPoints([]);
    }
  };

  const handleShapePointerDown = (e, shape) => {
    if (effectiveTool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    setContextMenu(null);
    if (editingTextId) finishTextEdit();

    if (shape.locked) {
      dispatch({ type: 'SET_SELECTION', ids: [shape.id] });
      onStatusToast?.('Layer is locked. Unlock it in Layers or Inspector to edit.');
      return;
    }

    let nextSelectedIds;
    if (e.shiftKey) {
      nextSelectedIds = selectedIds.includes(shape.id)
        ? selectedIds.filter((id) => id !== shape.id)
        : [...selectedIds, shape.id];
    } else {
      nextSelectedIds = selectedIds.includes(shape.id) ? selectedIds : [shape.id];
    }

    dispatch({ type: 'SET_SELECTION', ids: nextSelectedIds });

    const docPt = screenToDoc(e.clientX, e.clientY);
    const bounds = getSelectionBounds(shapes, nextSelectedIds);
    if (!bounds) return;

    interactionRef.current = {
      mode: 'drag',
      targetIds: nextSelectedIds,
      baselineShapes: shapes,
      startDocPt: docPt,
      startSelectionBounds: bounds,
      moved: false,
    };
  };

  const handleShapeDoubleClick = (e, shape) => {
    e.stopPropagation();
    if (shape.type === 'text' && !shape.locked) {
      setEditingTextId(shape.id);
      setEditingTextValue(shape.text || '');
    }
  };

  const handleResizeHandleDown = (e, handle) => {
    e.stopPropagation();
    if (!selectionBounds || selectedIds.length === 0) return;
    const docPt = screenToDoc(e.clientX, e.clientY);
    interactionRef.current = {
      mode: 'resize',
      handle,
      targetIds: selectedIds,
      baselineShapes: shapes,
      startBounds: selectionBounds,
      startSnappedPt: maybeSnap(docPt),
      singleType: singleSelectedShape?.type,
      moved: false,
    };
  };

  const handleRotateHandleDown = (e) => {
    e.stopPropagation();
    if (!selectionBounds || selectedIds.length === 0) return;
    const center = {
      cx: selectionBounds.x + selectionBounds.width / 2,
      cy: selectionBounds.y + selectionBounds.height / 2,
    };
    interactionRef.current = {
      mode: 'rotate',
      targetIds: selectedIds,
      baselineShapes: shapes,
      center,
      moved: false,
    };
  };

  const handleVertexDown = (e, shapeId, vertexIndex) => {
    e.stopPropagation();
    interactionRef.current = {
      mode: 'vertex',
      shapeId,
      vertexIndex,
      baselineShapes: shapes,
      moved: false,
    };
  };

  // Preserve original drag-and-drop shape placement from toolbar
  const handleDrop = (e) => {
    e.preventDefault();
    const shapeType = e.dataTransfer.getData('shapeType');
    if (!shapeType || shapeType === 'pencil' || shapeType === 'eraser' || shapeType === 'select' || shapeType === 'pan') {
      return;
    }
    const docPt = maybeSnap(screenToDoc(e.clientX, e.clientY));
    let newShape = null;
    if (shapeType === 'circle') {
      newShape = createShape('circle', { cx: docPt.x, cy: docPt.y, r: 36 }, toolDefaults);
    } else if (shapeType === 'ellipse') {
      newShape = createShape('ellipse', { cx: docPt.x, cy: docPt.y, rx: 56, ry: 34 }, toolDefaults);
    } else if (shapeType === 'rectangle') {
      newShape = createShape('rectangle', { x: docPt.x - 50, y: docPt.y - 28, width: 100, height: 56 }, toolDefaults);
    } else if (shapeType === 'square') {
      newShape = createShape('square', { x: docPt.x - 36, y: docPt.y - 36, width: 72, height: 72 }, toolDefaults);
    } else if (shapeType === 'triangle') {
      newShape = createShape('triangle', { x: docPt.x - 40, y: docPt.y - 35, width: 80, height: 70 }, toolDefaults);
    } else if (shapeType === 'polygon') {
      newShape = createShape('polygon', { cx: docPt.x, cy: docPt.y, r: 42, sides: toolDefaults.polygonSides || 6 }, toolDefaults);
    } else if (shapeType === 'line') {
      newShape = createShape('line', { x1: docPt.x - 50, y1: docPt.y, x2: docPt.x + 50, y2: docPt.y }, toolDefaults);
    } else if (shapeType === 'text') {
      newShape = createShape('text', { x: docPt.x, y: docPt.y, text: 'VectorForge' }, toolDefaults);
    }
    if (newShape) {
      dispatch({ type: 'ADD_SHAPE', shape: newShape });
    }
  };

  const handleWheel = (e) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        setViewport((vp) => {
          const nextZoom = Math.min(6, Math.max(0.15, Math.round(vp.zoom * factor * 100) / 100));
          const scale = nextZoom / vp.zoom;
          return {
            zoom: nextZoom,
            panX: mouseX - (mouseX - vp.panX) * scale,
            panY: mouseY - (mouseY - vp.panY) * scale,
          };
        });
      } else {
        setViewport((vp) => ({
          ...vp,
          panX: vp.panX - e.deltaX,
          panY: vp.panY - e.deltaY,
        }));
      }
    }
  };

  const handleContextMenu = (e, shape = null) => {
    e.preventDefault();
    e.stopPropagation();
    if (shape && !selectedIds.includes(shape.id)) {
      dispatch({ type: 'SET_SELECTION', ids: [shape.id] });
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setContextMenu({
      x: Math.min(rect.width - 190, Math.max(8, e.clientX - rect.left)),
      y: Math.min(rect.height - 260, Math.max(8, e.clientY - rect.top)),
      shapeId: shape?.id || null,
    });
  };

  const editingShape = editingTextId ? findShapeById(shapes, editingTextId) : null;

  const cursorStyle =
    effectiveTool === 'pan'
      ? 'grab'
      : effectiveTool === 'eraser'
        ? 'none'
        : effectiveTool === 'select'
          ? 'default'
          : 'crosshair';

  return (
    <div
      ref={containerRef}
      className={`vf-workspace ${canvas.showRulers ? 'has-rulers' : ''}`}
      onWheel={handleWheel}
      onDrop={handleDrop}
      onDragOver={(e) => e.preventDefault()}
      onPointerDown={handleCanvasPointerDown}
      onDoubleClick={handleCanvasDoubleClick}
      onContextMenu={(e) => handleContextMenu(e, null)}
      style={{ cursor: cursorStyle }}
      role="region"
      aria-label="Vector canvas workspace"
    >
      {canvas.showRulers && (
        <>
          <div className="vf-ruler-corner" aria-hidden="true">px</div>
          <Ruler orientation="horizontal" length={containerSize.width} zoom={viewport.zoom} offset={viewport.panX} />
          <Ruler orientation="vertical" length={containerSize.height} zoom={viewport.zoom} offset={viewport.panY} />
        </>
      )}

      {/* Transformed Artboard + Editor Overlay */}
      <div
        className="vf-viewport-transform"
        style={{
          transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
          transformOrigin: '0 0',
        }}
      >
        <div
          className={`vf-artboard-frame ${canvas.background === 'transparent' ? 'is-transparent' : ''}`}
          style={{
            width: `${canvas.width}px`,
            height: `${canvas.height}px`,
            backgroundColor: canvas.background === 'transparent' ? 'transparent' : canvas.background,
          }}
        >
          <svg
            id="svg-canvas"
            width={canvas.width}
            height={canvas.height}
            viewBox={`0 0 ${canvas.width} ${canvas.height}`}
            style={{ display: 'block', overflow: 'visible' }}
          >
            {canvas.showGrid && (
              <defs>
                <pattern
                  id="vf-grid-pattern"
                  width={canvas.gridSize}
                  height={canvas.gridSize}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${canvas.gridSize} 0 L 0 0 0 ${canvas.gridSize}`}
                    fill="none"
                    stroke="rgba(100, 116, 139, 0.22)"
                    strokeWidth={1 / viewport.zoom}
                  />
                </pattern>
              </defs>
            )}

            {canvas.showGrid && (
              <rect
                x={0}
                y={0}
                width={canvas.width}
                height={canvas.height}
                fill="url(#vf-grid-pattern)"
                pointerEvents="none"
              />
            )}

            {/* User vector objects */}
            {shapes.map((shape) => (
              <ShapeNode
                key={shape.id}
                shape={shape}
                onPointerDown={handleShapePointerDown}
                onDoubleClick={handleShapeDoubleClick}
                onContextMenu={handleContextMenu}
              />
            ))}

            {/* Empty state hint */}
            {shapes.length === 0 && !shapeDraft && penPathPoints.length === 0 && (
              <g pointerEvents="none" opacity={0.45}>
                <text
                  x={canvas.width / 2}
                  y={canvas.height / 2 - 8}
                  textAnchor="middle"
                  fontSize="16"
                  fontWeight="600"
                  fill="#475569"
                >
                  Drag a shape or pick a tool on the left to start designing
                </text>
                <text
                  x={canvas.width / 2}
                  y={canvas.height / 2 + 16}
                  textAnchor="middle"
                  fontSize="12"
                  fill="#64748b"
                >
                  Space+Drag to pan · Ctrl+Wheel to zoom · Ctrl+Z to undo
                </text>
              </g>
            )}

            {/* Shape Creation Preview */}
            {shapeDraft && (() => {
              const { tool, start, current } = shapeDraft;
              const x = Math.min(start.x, current.x);
              const y = Math.min(start.y, current.y);
              const w = Math.max(2, Math.abs(current.x - start.x));
              const h = Math.max(2, Math.abs(current.y - start.y));
              if (tool === 'line') {
                return (
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={current.x}
                    y2={current.y}
                    stroke="#2563eb"
                    strokeWidth={2 / viewport.zoom}
                    strokeDasharray="4"
                    pointerEvents="none"
                  />
                );
              }
              if (tool === 'circle') {
                const r = Math.max(w, h) / 2;
                return (
                  <circle
                    cx={x + r}
                    cy={y + r}
                    r={r}
                    fill="rgba(37,99,235,0.12)"
                    stroke="#2563eb"
                    strokeWidth={1.5 / viewport.zoom}
                    strokeDasharray="4"
                    pointerEvents="none"
                  />
                );
              }
              if (tool === 'ellipse') {
                return (
                  <ellipse
                    cx={x + w / 2}
                    cy={y + h / 2}
                    rx={w / 2}
                    ry={h / 2}
                    fill="rgba(37,99,235,0.12)"
                    stroke="#2563eb"
                    strokeWidth={1.5 / viewport.zoom}
                    strokeDasharray="4"
                    pointerEvents="none"
                  />
                );
              }
              return (
                <rect
                  x={x}
                  y={y}
                  width={tool === 'square' ? Math.max(w, h) : w}
                  height={tool === 'square' ? Math.max(w, h) : h}
                  fill="rgba(37,99,235,0.12)"
                  stroke="#2563eb"
                  strokeWidth={1.5 / viewport.zoom}
                  strokeDasharray="4"
                  pointerEvents="none"
                />
              );
            })()}

            {/* Pencil Preview */}
            {pencilPoints.length > 0 && (
              <polyline
                points={pencilPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={toolDefaults.stroke}
                strokeWidth={toolDefaults.strokeWidth}
                strokeDasharray="4"
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}

            {/* Pen Path Preview */}
            {penPathPoints.length > 0 && (
              <g pointerEvents="none">
                <path
                  d={`${buildPathDataFromPoints(penPathPoints)} L ${roundNum(cursorDocPos.x)} ${roundNum(cursorDocPos.y)}`}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={1.5 / viewport.zoom}
                  strokeDasharray="4"
                />
                {penPathPoints.map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r={(idx === 0 ? 5 : 3.5) / viewport.zoom}
                    fill={idx === 0 ? '#2563eb' : '#ffffff'}
                    stroke="#2563eb"
                    strokeWidth={1.5 / viewport.zoom}
                  />
                ))}
              </g>
            )}

            {/* Marquee Selection Box */}
            {marquee && (
              <rect
                x={marquee.x}
                y={marquee.y}
                width={marquee.width}
                height={marquee.height}
                fill="rgba(37, 99, 235, 0.1)"
                stroke="#2563eb"
                strokeWidth={1.25 / viewport.zoom}
                strokeDasharray="4"
                pointerEvents="none"
              />
            )}

            {/* Selection Bounding Box, Resize Handles, Rotation Handle & Path Vertices */}
            {selectionBounds && (() => {
              const { x, y, width, height } = selectionBounds;
              const inv = 1 / viewport.zoom;
              const hs = 8 * inv;
              const singleCenter = singleSelectedShape ? getShapeCenter(singleSelectedShape) : null;
              const singleRot = singleSelectedShape?.rotation || 0;
              const boxTransform =
                singleSelectedShape && singleRot !== 0
                  ? `rotate(${roundNum(singleRot)} ${roundNum(singleCenter.cx)} ${roundNum(singleCenter.cy)})`
                  : undefined;

              const handles = [
                { key: 'nw', hx: x, hy: y },
                { key: 'n', hx: x + width / 2, hy: y },
                { key: 'ne', hx: x + width, hy: y },
                { key: 'e', hx: x + width, hy: y + height / 2 },
                { key: 'se', hx: x + width, hy: y + height },
                { key: 's', hx: x + width / 2, hy: y + height },
                { key: 'sw', hx: x, hy: y + height },
                { key: 'w', hx: x, hy: y + height / 2 },
              ];

              return (
                <g transform={boxTransform}>
                  <rect
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={1.5 * inv}
                    pointerEvents="none"
                  />

                  {/* Rotation stem & handle */}
                  <line
                    x1={x + width / 2}
                    y1={y}
                    x2={x + width / 2}
                    y2={y - 22 * inv}
                    stroke="#2563eb"
                    strokeWidth={1.25 * inv}
                    pointerEvents="none"
                  />
                  <circle
                    cx={x + width / 2}
                    cy={y - 22 * inv}
                    r={5 * inv}
                    fill="#ffffff"
                    stroke="#2563eb"
                    strokeWidth={1.75 * inv}
                    style={{ cursor: 'grab' }}
                    onPointerDown={handleRotateHandleDown}
                  />

                  {/* 8 Resize handles */}
                  {handles.map((h) => (
                    <rect
                      key={h.key}
                      x={h.hx - hs / 2}
                      y={h.hy - hs / 2}
                      width={hs}
                      height={hs}
                      rx={1.5 * inv}
                      fill="#ffffff"
                      stroke="#2563eb"
                      strokeWidth={1.5 * inv}
                      style={{ cursor: HANDLE_CURSORS[h.key] }}
                      onPointerDown={(e) => handleResizeHandleDown(e, h.key)}
                    />
                  ))}

                  {/* Vertex handles for editable vector paths */}
                  {singleSelectedShape?.type === 'path' &&
                    Array.isArray(singleSelectedShape.points) &&
                    singleSelectedShape.points.map((pt, idx) => (
                      <circle
                        key={`v_${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={4.2 * inv}
                        fill="#f59e0b"
                        stroke="#ffffff"
                        strokeWidth={1.2 * inv}
                        style={{ cursor: 'pointer' }}
                        onPointerDown={(e) => handleVertexDown(e, singleSelectedShape.id, idx)}
                      />
                    ))}
                </g>
              );
            })()}

            {/* Eraser cursor */}
            {effectiveTool === 'eraser' && (
              <circle
                cx={cursorDocPos.x}
                cy={cursorDocPos.y}
                r={12}
                fill="rgba(255,255,255,0.65)"
                stroke="#0f172a"
                strokeWidth={1.25 / viewport.zoom}
                pointerEvents="none"
              />
            )}
          </svg>

          {/* Inline Text Editor Overlay */}
          {editingShape && (
            <input
              type="text"
              className="vf-inline-text-input"
              autoFocus
              value={editingTextValue}
              onChange={(e) => setEditingTextValue(e.target.value)}
              onBlur={finishTextEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') finishTextEdit();
                if (e.key === 'Escape') setEditingTextId(null);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                left: `${editingShape.x}px`,
                top: `${editingShape.y - (editingShape.fontSize || 24)}px`,
                fontSize: `${editingShape.fontSize || 24}px`,
                fontFamily: editingShape.fontFamily || 'Inter, sans-serif',
                fontWeight: editingShape.fontWeight || '600',
              }}
              aria-label="Edit text content"
            />
          )}
        </div>
      </div>

      {/* Bottom-left coordinate & status chip */}
      <div className="vf-canvas-coords" aria-live="polite">
        X: {Math.round(cursorDocPos.x)} · Y: {Math.round(cursorDocPos.y)} · {Math.round(viewport.zoom * 100)}%
        {currentTool === 'path' && penPathPoints.length > 0 && ' · Double-click or Enter to finish path'}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="vf-context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          role="menu"
        >
          {selectedIds.length > 0 && (
            <>
              <button type="button" onClick={() => { dispatch({ type: 'DUPLICATE_SELECTED' }); setContextMenu(null); }}>
                Duplicate <span>Ctrl+D</span>
              </button>
              <button type="button" onClick={() => { dispatch({ type: 'COPY_SELECTED' }); setContextMenu(null); }}>
                Copy <span>Ctrl+C</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => { dispatch({ type: 'PASTE_CLIPBOARD' }); setContextMenu(null); }}>
            Paste <span>Ctrl+V</span>
          </button>
          {selectedIds.length >= 2 && (
            <button type="button" onClick={() => { dispatch({ type: 'GROUP_SELECTED' }); setContextMenu(null); }}>
              Group <span>Ctrl+G</span>
            </button>
          )}
          {singleSelectedShape?.type === 'group' && (
            <button type="button" onClick={() => { dispatch({ type: 'UNGROUP_SELECTED' }); setContextMenu(null); }}>
              Ungroup <span>Ctrl+Shift+G</span>
            </button>
          )}
          {selectedIds.length === 1 && (
            <>
              <hr />
              <button type="button" onClick={() => { dispatch({ type: 'REORDER_LAYER', id: selectedIds[0], direction: 'front' }); setContextMenu(null); }}>
                Bring to Front
              </button>
              <button type="button" onClick={() => { dispatch({ type: 'REORDER_LAYER', id: selectedIds[0], direction: 'forward' }); setContextMenu(null); }}>
                Bring Forward
              </button>
              <button type="button" onClick={() => { dispatch({ type: 'REORDER_LAYER', id: selectedIds[0], direction: 'backward' }); setContextMenu(null); }}>
                Send Backward
              </button>
              <button type="button" onClick={() => { dispatch({ type: 'REORDER_LAYER', id: selectedIds[0], direction: 'back' }); setContextMenu(null); }}>
                Send to Back
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  dispatch({
                    type: 'UPDATE_SHAPES_BY_ID',
                    ids: [selectedIds[0]],
                    patch: { locked: !singleSelectedShape?.locked },
                  });
                  setContextMenu(null);
                }}
              >
                {singleSelectedShape?.locked ? 'Unlock Layer' : 'Lock Layer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch({
                    type: 'UPDATE_SHAPES_BY_ID',
                    ids: [selectedIds[0]],
                    patch: { visible: false },
                  });
                  dispatch({ type: 'SET_SELECTION', ids: [] });
                  setContextMenu(null);
                }}
              >
                Hide Layer
              </button>
            </>
          )}
          {selectedIds.length > 0 && (
            <>
              <hr />
              <button
                type="button"
                className="is-danger"
                onClick={() => {
                  dispatch({ type: 'DELETE_SELECTED' });
                  setContextMenu(null);
                }}
              >
                Delete <span>Del</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
