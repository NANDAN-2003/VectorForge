/**
 * Core VectorForge document schema, shape factories, geometry utilities,
 * snapping, alignment/distribution, and polyline/path manipulation helpers.
 */

export const CANVAS_PRESETS = [
  { label: 'Default (960 × 640)', width: 960, height: 640 },
  { label: 'HD (1280 × 720)', width: 1280, height: 720 },
  { label: 'Full HD (1920 × 1080)', width: 1920, height: 1080 },
  { label: 'Square (1080 × 1080)', width: 1080, height: 1080 },
  { label: 'Icon (512 × 512)', width: 512, height: 512 },
];

export const DEFAULT_CANVAS_SETTINGS = {
  width: 960,
  height: 640,
  background: '#ffffff',
  showGrid: true,
  gridSize: 20,
  snapToGrid: false,
  showRulers: true,
};

export function generateId(prefix = 'node') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyDocument(name = 'Untitled Design') {
  return {
    schemaVersion: 1,
    name,
    canvas: { ...DEFAULT_CANVAS_SETTINGS },
    shapes: [],
  };
}

export function createShape(type, params = {}, defaults = {}) {
  const fill = params.fill ?? defaults.fill ?? '#3b82f6';
  const stroke = params.stroke ?? defaults.stroke ?? '#0f172a';
  const strokeWidth = params.strokeWidth ?? defaults.strokeWidth ?? 2;
  const opacity = params.opacity ?? defaults.opacity ?? 1;

  const base = {
    id: params.id || generateId(type),
    type,
    name: params.name || formatDefaultName(type),
    rotation: params.rotation ?? 0,
    opacity,
    visible: params.visible ?? true,
    locked: params.locked ?? false,
  };

  switch (type) {
    case 'rectangle':
      return {
        ...base,
        x: params.x ?? 100,
        y: params.y ?? 100,
        width: Math.max(4, params.width ?? 120),
        height: Math.max(4, params.height ?? 72),
        rx: params.rx ?? 0,
        fill,
        stroke,
        strokeWidth,
      };
    case 'square':
      return {
        ...base,
        x: params.x ?? 100,
        y: params.y ?? 100,
        width: Math.max(4, params.width ?? 80),
        height: Math.max(4, params.height ?? 80),
        rx: params.rx ?? 0,
        fill,
        stroke,
        strokeWidth,
      };
    case 'circle':
      return {
        ...base,
        cx: params.cx ?? 140,
        cy: params.cy ?? 140,
        r: Math.max(2, params.r ?? 40),
        fill,
        stroke,
        strokeWidth,
      };
    case 'ellipse':
      return {
        ...base,
        cx: params.cx ?? 160,
        cy: params.cy ?? 140,
        rx: Math.max(2, params.rx ?? 60),
        ry: Math.max(2, params.ry ?? 36),
        fill,
        stroke,
        strokeWidth,
      };
    case 'triangle':
      return {
        ...base,
        x: params.x ?? 100,
        y: params.y ?? 100,
        width: Math.max(4, params.width ?? 90),
        height: Math.max(4, params.height ?? 80),
        fill,
        stroke,
        strokeWidth,
      };
    case 'polygon':
      return {
        ...base,
        cx: params.cx ?? 160,
        cy: params.cy ?? 160,
        r: Math.max(4, params.r ?? 48),
        sides: Math.max(3, Math.min(24, Math.round(params.sides ?? 6))),
        fill,
        stroke,
        strokeWidth,
      };
    case 'line':
      return {
        ...base,
        x1: params.x1 ?? 80,
        y1: params.y1 ?? 80,
        x2: params.x2 ?? 200,
        y2: params.y2 ?? 160,
        fill: 'none',
        stroke,
        strokeWidth,
      };
    case 'pencil':
      return {
        ...base,
        points: Array.isArray(params.points) ? params.points : [],
        fill: 'none',
        stroke,
        strokeWidth,
      };
    case 'path':
      return {
        ...base,
        points: Array.isArray(params.points) ? params.points : null,
        closed: Boolean(params.closed),
        d: params.d || '',
        tx: params.tx ?? 0,
        ty: params.ty ?? 0,
        sx: params.sx ?? 1,
        sy: params.sy ?? 1,
        baseBounds: params.baseBounds || null,
        fill: params.fill ?? (params.closed ? fill : 'none'),
        stroke,
        strokeWidth,
      };
    case 'text':
      return {
        ...base,
        x: params.x ?? 120,
        y: params.y ?? 140,
        text: params.text ?? 'VectorForge',
        fontSize: params.fontSize ?? 28,
        fontFamily: params.fontFamily ?? 'Inter, system-ui, sans-serif',
        fontWeight: params.fontWeight ?? '600',
        fill: params.fill ?? '#0f172a',
        stroke: params.stroke ?? 'none',
        strokeWidth: params.strokeWidth ?? 0,
      };
    case 'group':
      return {
        ...base,
        children: Array.isArray(params.children) ? params.children : [],
      };
    default:
      throw new Error(`Unsupported shape type: ${type}`);
  }
}

function formatDefaultName(type) {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export function snapValue(value, gridSize, enabled) {
  if (!enabled || !gridSize || gridSize <= 1) return value;
  return Math.round(value / gridSize) * gridSize;
}

export function getPolygonVertices(cx, cy, r, sides) {
  const vertices = [];
  const count = Math.max(3, sides || 6);
  for (let i = 0; i < count; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    vertices.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    });
  }
  return vertices;
}

export function buildPathDataFromPoints(points, closed = false) {
  if (!points || points.length === 0) return '';
  const cmds = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${roundNum(p.x)} ${roundNum(p.y)}`);
  if (closed && points.length >= 3) cmds.push('Z');
  return cmds.join(' ');
}

export function roundNum(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Computes the axis-aligned local bounding box { x, y, width, height } for any shape.
 */
export function getShapeBounds(shape) {
  if (!shape) return { x: 0, y: 0, width: 0, height: 0 };

  switch (shape.type) {
    case 'rectangle':
    case 'square':
    case 'triangle':
      return {
        x: shape.x,
        y: shape.y,
        width: Math.max(1, shape.width),
        height: Math.max(1, shape.height),
      };
    case 'circle':
      return {
        x: shape.cx - shape.r,
        y: shape.cy - shape.r,
        width: Math.max(2, shape.r * 2),
        height: Math.max(2, shape.r * 2),
      };
    case 'ellipse':
      return {
        x: shape.cx - shape.rx,
        y: shape.cy - shape.ry,
        width: Math.max(2, shape.rx * 2),
        height: Math.max(2, shape.ry * 2),
      };
    case 'polygon': {
      const pts = getPolygonVertices(shape.cx, shape.cy, shape.r, shape.sides);
      return getPointsBounds(pts);
    }
    case 'line': {
      const minX = Math.min(shape.x1, shape.x2);
      const minY = Math.min(shape.y1, shape.y2);
      return {
        x: minX,
        y: minY,
        width: Math.max(2, Math.abs(shape.x2 - shape.x1)),
        height: Math.max(2, Math.abs(shape.y2 - shape.y1)),
      };
    }
    case 'pencil':
      return getPointsBounds(shape.points);
    case 'path': {
      if (shape.points && shape.points.length > 0) {
        return getPointsBounds(shape.points);
      }
      if (shape.baseBounds) {
        const sx = shape.sx ?? 1;
        const sy = shape.sy ?? 1;
        return {
          x: shape.baseBounds.x * sx + (shape.tx ?? 0),
          y: shape.baseBounds.y * sy + (shape.ty ?? 0),
          width: Math.max(2, shape.baseBounds.width * Math.abs(sx)),
          height: Math.max(2, shape.baseBounds.height * Math.abs(sy)),
        };
      }
      return parsePathDApproximateBounds(shape.d);
    }
    case 'text': {
      const fontSize = shape.fontSize || 24;
      const textLen = (shape.text || ' ').length;
      const width = Math.max(24, textLen * fontSize * 0.58);
      const height = Math.max(16, fontSize * 1.2);
      return {
        x: shape.x,
        y: shape.y - fontSize * 0.9,
        width,
        height,
      };
    }
    case 'group': {
      if (!shape.children || shape.children.length === 0) {
        return { x: 0, y: 0, width: 0, height: 0 };
      }
      return mergeBounds(shape.children.map(getShapeBounds));
    }
    default:
      return { x: 0, y: 0, width: 0, height: 0 };
  }
}

export function getPointsBounds(points) {
  if (!points || points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(2, maxX - minX),
    height: Math.max(2, maxY - minY),
  };
}

export function mergeBounds(boundsList) {
  const valid = boundsList.filter((b) => b && (b.width > 0 || b.height > 0));
  if (valid.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of valid) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function getSelectionBounds(shapes, selectedIds) {
  if (!selectedIds || selectedIds.length === 0) return null;
  const selected = findShapesByIds(shapes, selectedIds);
  if (selected.length === 0) return null;
  return mergeBounds(selected.map(getShapeBounds));
}

/**
 * Parses numeric tokens in an SVG path `d` string to approximate bounding box
 * when imported from external SVG.
 */
export function parsePathDApproximateBounds(d) {
  if (!d) return { x: 0, y: 0, width: 40, height: 40 };
  const nums = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!nums || nums.length < 2) return { x: 0, y: 0, width: 40, height: 40 };
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = parseFloat(nums[i]);
    const y = parseFloat(nums[i + 1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push({ x, y });
    }
  }
  return pts.length > 0 ? getPointsBounds(pts) : { x: 0, y: 0, width: 40, height: 40 };
}

export function getShapeCenter(shape) {
  const b = getShapeBounds(shape);
  return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
}

export function translateShape(shape, dx, dy) {
  if (!shape || (dx === 0 && dy === 0)) return shape;
  switch (shape.type) {
    case 'rectangle':
    case 'square':
    case 'triangle':
    case 'text':
      return { ...shape, x: roundNum(shape.x + dx), y: roundNum(shape.y + dy) };
    case 'circle':
    case 'ellipse':
    case 'polygon':
      return { ...shape, cx: roundNum(shape.cx + dx), cy: roundNum(shape.cy + dy) };
    case 'line':
      return {
        ...shape,
        x1: roundNum(shape.x1 + dx),
        y1: roundNum(shape.y1 + dy),
        x2: roundNum(shape.x2 + dx),
        y2: roundNum(shape.y2 + dy),
      };
    case 'pencil':
      return {
        ...shape,
        points: shape.points.map((p) => ({ x: roundNum(p.x + dx), y: roundNum(p.y + dy) })),
      };
    case 'path':
      if (shape.points && shape.points.length > 0) {
        return {
          ...shape,
          points: shape.points.map((p) => ({ x: roundNum(p.x + dx), y: roundNum(p.y + dy) })),
        };
      }
      return {
        ...shape,
        tx: roundNum((shape.tx ?? 0) + dx),
        ty: roundNum((shape.ty ?? 0) + dy),
      };
    case 'group':
      return {
        ...shape,
        children: shape.children.map((c) => translateShape(c, dx, dy)),
      };
    default:
      return shape;
  }
}

/**
 * Resizes a shape from its initial bounds `fromBounds` to `toBounds`.
 */
export function resizeShapeToBounds(shape, fromBounds, toBounds) {
  const safeW = Math.max(4, toBounds.width);
  const safeH = Math.max(4, toBounds.height);
  const oldW = Math.max(1, fromBounds.width);
  const oldH = Math.max(1, fromBounds.height);
  const scaleX = safeW / oldW;
  const scaleY = safeH / oldH;

  switch (shape.type) {
    case 'rectangle':
    case 'triangle':
      return {
        ...shape,
        x: roundNum(toBounds.x),
        y: roundNum(toBounds.y),
        width: roundNum(safeW),
        height: roundNum(safeH),
      };
    case 'square': {
      const side = roundNum(Math.max(safeW, safeH));
      return {
        ...shape,
        x: roundNum(toBounds.x),
        y: roundNum(toBounds.y),
        width: side,
        height: side,
      };
    }
    case 'circle': {
      const r = roundNum(Math.max(4, Math.min(safeW, safeH) / 2));
      return {
        ...shape,
        cx: roundNum(toBounds.x + safeW / 2),
        cy: roundNum(toBounds.y + safeH / 2),
        r,
      };
    }
    case 'ellipse':
      return {
        ...shape,
        cx: roundNum(toBounds.x + safeW / 2),
        cy: roundNum(toBounds.y + safeH / 2),
        rx: roundNum(Math.max(2, safeW / 2)),
        ry: roundNum(Math.max(2, safeH / 2)),
      };
    case 'polygon':
      return {
        ...shape,
        cx: roundNum(toBounds.x + safeW / 2),
        cy: roundNum(toBounds.y + safeH / 2),
        r: roundNum(Math.max(4, Math.min(safeW, safeH) / 2)),
      };
    case 'line':
      return {
        ...shape,
        x1: roundNum(toBounds.x + (shape.x1 - fromBounds.x) * scaleX),
        y1: roundNum(toBounds.y + (shape.y1 - fromBounds.y) * scaleY),
        x2: roundNum(toBounds.x + (shape.x2 - fromBounds.x) * scaleX),
        y2: roundNum(toBounds.y + (shape.y2 - fromBounds.y) * scaleY),
      };
    case 'pencil':
      return {
        ...shape,
        points: shape.points.map((p) => ({
          x: roundNum(toBounds.x + (p.x - fromBounds.x) * scaleX),
          y: roundNum(toBounds.y + (p.y - fromBounds.y) * scaleY),
        })),
      };
    case 'path':
      if (shape.points && shape.points.length > 0) {
        return {
          ...shape,
          points: shape.points.map((p) => ({
            x: roundNum(toBounds.x + (p.x - fromBounds.x) * scaleX),
            y: roundNum(toBounds.y + (p.y - fromBounds.y) * scaleY),
          })),
        };
      }
      if (shape.baseBounds) {
        const baseW = Math.max(1, shape.baseBounds.width);
        const baseH = Math.max(1, shape.baseBounds.height);
        const nextSx = safeW / baseW;
        const nextSy = safeH / baseH;
        return {
          ...shape,
          sx: roundNum(nextSx),
          sy: roundNum(nextSy),
          tx: roundNum(toBounds.x - shape.baseBounds.x * nextSx),
          ty: roundNum(toBounds.y - shape.baseBounds.y * nextSy),
        };
      }
      return shape;
    case 'text': {
      const nextFontSize = roundNum(Math.max(10, Math.min(180, (shape.fontSize || 24) * scaleY)));
      return {
        ...shape,
        x: roundNum(toBounds.x),
        y: roundNum(toBounds.y + nextFontSize * 0.9),
        fontSize: nextFontSize,
      };
    }
    case 'group':
      return {
        ...shape,
        children: shape.children.map((child) => {
          const cb = getShapeBounds(child);
          const childTarget = {
            x: toBounds.x + (cb.x - fromBounds.x) * scaleX,
            y: toBounds.y + (cb.y - fromBounds.y) * scaleY,
            width: Math.max(2, cb.width * scaleX),
            height: Math.max(2, cb.height * scaleY),
          };
          return resizeShapeToBounds(child, cb, childTarget);
        }),
      };
    default:
      return shape;
  }
}

export function cloneShapeWithNewIds(shape) {
  const newId = generateId(shape.type);
  if (shape.type === 'group') {
    return {
      ...shape,
      id: newId,
      children: shape.children.map(cloneShapeWithNewIds),
    };
  }
  return {
    ...shape,
    id: newId,
    points: shape.points ? shape.points.map((p) => ({ ...p })) : shape.points,
  };
}

export function findShapesByIds(shapes, ids) {
  const idSet = new Set(ids);
  const found = [];
  for (const s of shapes) {
    if (idSet.has(s.id)) {
      found.push(s);
    } else if (s.type === 'group' && s.children) {
      found.push(...findShapesByIds(s.children, ids));
    }
  }
  return found;
}

export function findShapeById(shapes, id) {
  for (const s of shapes) {
    if (s.id === id) return s;
    if (s.type === 'group' && s.children) {
      const nested = findShapeById(s.children, id);
      if (nested) return nested;
    }
  }
  return null;
}

export function mapShapesById(shapes, idSet, updater) {
  return shapes.map((s) => {
    if (idSet.has(s.id)) {
      return updater(s);
    }
    if (s.type === 'group' && s.children) {
      return { ...s, children: mapShapesById(s.children, idSet, updater) };
    }
    return s;
  });
}

export function removeShapesById(shapes, idSet) {
  return shapes
    .filter((s) => !idSet.has(s.id))
    .map((s) => (s.type === 'group' && s.children ? { ...s, children: removeShapesById(s.children, idSet) } : s));
}

export function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
  const a = px - x1;
  const b = py - y1;
  const c = x2 - x1;
  const d = y2 - y1;
  const dot = a * c + b * d;
  const lenSq = c * c + d * d;
  const param = lenSq !== 0 ? Math.max(0, Math.min(1, dot / lenSq)) : 0;
  const xx = x1 + param * c;
  const yy = y1 + param * d;
  return Math.hypot(px - xx, py - yy);
}

/**
 * Splits a pencil polyline around an eraser circle (preserving original eraser behavior).
 */
export function eraseFromPolylineShape(shape, mouseX, mouseY, radius = 10) {
  if (shape.type !== 'pencil' || !shape.points || shape.points.length < 2) {
    return [shape];
  }
  const pts = shape.points;
  const segments = [];
  let current = [];
  let modified = false;

  for (let i = 0; i < pts.length - 1; i += 1) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const dist = pointToSegmentDistance(mouseX, mouseY, p1.x, p1.y, p2.x, p2.y);

    if (dist > radius) {
      current.push(p1);
    } else {
      modified = true;
      if (current.length >= 2) {
        segments.push({
          ...shape,
          id: generateId('pencil'),
          points: [...current],
        });
      }
      current = [];
    }
  }

  if (current.length >= 1) {
    current.push(pts[pts.length - 1]);
    if (current.length >= 2) {
      segments.push({
        ...shape,
        id: modified ? generateId('pencil') : shape.id,
        points: current,
      });
    }
  }

  return modified ? segments : [shape];
}

export function alignShapesList(shapes, selectedIds, alignment) {
  const targets = shapes.filter((s) => selectedIds.includes(s.id) && !s.locked);
  if (targets.length < 2) return shapes;
  const boundsMap = new Map(targets.map((s) => [s.id, getShapeBounds(s)]));
  const total = mergeBounds(Array.from(boundsMap.values()));

  const idSet = new Set(targets.map((s) => s.id));
  return shapes.map((s) => {
    if (!idSet.has(s.id)) return s;
    const b = boundsMap.get(s.id);
    let dx = 0;
    let dy = 0;
    if (alignment === 'left') dx = total.x - b.x;
    if (alignment === 'center') dx = total.x + total.width / 2 - (b.x + b.width / 2);
    if (alignment === 'right') dx = total.x + total.width - (b.x + b.width);
    if (alignment === 'top') dy = total.y - b.y;
    if (alignment === 'middle') dy = total.y + total.height / 2 - (b.y + b.height / 2);
    if (alignment === 'bottom') dy = total.y + total.height - (b.y + b.height);
    return translateShape(s, dx, dy);
  });
}

export function distributeShapesList(shapes, selectedIds, axis) {
  const targets = shapes.filter((s) => selectedIds.includes(s.id) && !s.locked);
  if (targets.length < 3) return shapes;

  const entries = targets.map((s) => ({ shape: s, bounds: getShapeBounds(s) }));
  if (axis === 'horizontal') {
    entries.sort((a, b) => a.bounds.x - b.bounds.x);
    const minLeft = entries[0].bounds.x;
    const maxRight = entries[entries.length - 1].bounds.x + entries[entries.length - 1].bounds.width;
    const sumWidths = entries.reduce((acc, e) => acc + e.bounds.width, 0);
    const gap = (maxRight - minLeft - sumWidths) / (entries.length - 1);
    let cursor = minLeft;
    const deltas = new Map();
    for (const e of entries) {
      deltas.set(e.shape.id, { dx: cursor - e.bounds.x, dy: 0 });
      cursor += e.bounds.width + gap;
    }
    return shapes.map((s) => {
      const d = deltas.get(s.id);
      return d ? translateShape(s, d.dx, d.dy) : s;
    });
  }

  entries.sort((a, b) => a.bounds.y - b.bounds.y);
  const minTop = entries[0].bounds.y;
  const maxBottom = entries[entries.length - 1].bounds.y + entries[entries.length - 1].bounds.height;
  const sumHeights = entries.reduce((acc, e) => acc + e.bounds.height, 0);
  const gap = (maxBottom - minTop - sumHeights) / (entries.length - 1);
  let cursor = minTop;
  const deltas = new Map();
  for (const e of entries) {
    deltas.set(e.shape.id, { dx: 0, dy: cursor - e.bounds.y });
    cursor += e.bounds.height + gap;
  }
  return shapes.map((s) => {
    const d = deltas.get(s.id);
    return d ? translateShape(s, d.dx, d.dy) : s;
  });
}
