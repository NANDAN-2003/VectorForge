import React from 'react';
import {
  buildPathDataFromPoints,
  getPolygonVertices,
  getShapeCenter,
  roundNum,
} from '../model/document';

const ShapeNode = React.memo(function ShapeNode({
  shape,
  onPointerDown,
  onDoubleClick,
  onContextMenu,
  interactive = true,
}) {
  if (!shape || shape.visible === false) return null;

  const { cx, cy } = getShapeCenter(shape);
  const rotation = Number(shape.rotation) || 0;
  const transform = rotation !== 0 ? `rotate(${roundNum(rotation)} ${roundNum(cx)} ${roundNum(cy)})` : undefined;
  const opacity = shape.opacity ?? 1;

  const eventProps = interactive
    ? {
        onPointerDown: (e) => onPointerDown?.(e, shape),
        onDoubleClick: (e) => onDoubleClick?.(e, shape),
        onContextMenu: (e) => onContextMenu?.(e, shape),
        style: {
          cursor: shape.locked ? 'not-allowed' : 'move',
          pointerEvents: shape.locked ? 'visiblePainted' : 'auto',
        },
      }
    : {};

  switch (shape.type) {
    case 'rectangle':
    case 'square':
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <rect
            x={shape.x}
            y={shape.y}
            width={shape.width}
            height={shape.height}
            rx={shape.rx || 0}
            fill={shape.fill}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
          />
        </g>
      );

    case 'circle':
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <circle
            cx={shape.cx}
            cy={shape.cy}
            r={shape.r}
            fill={shape.fill}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
          />
        </g>
      );

    case 'ellipse':
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <ellipse
            cx={shape.cx}
            cy={shape.cy}
            rx={shape.rx}
            ry={shape.ry}
            fill={shape.fill}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
          />
        </g>
      );

    case 'triangle': {
      const p1 = `${roundNum(shape.x + shape.width / 2)},${roundNum(shape.y)}`;
      const p2 = `${roundNum(shape.x)},${roundNum(shape.y + shape.height)}`;
      const p3 = `${roundNum(shape.x + shape.width)},${roundNum(shape.y + shape.height)}`;
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <polygon
            points={`${p1} ${p2} ${p3}`}
            fill={shape.fill}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'polygon': {
      const pts = getPolygonVertices(shape.cx, shape.cy, shape.r, shape.sides)
        .map((p) => `${roundNum(p.x)},${roundNum(p.y)}`)
        .join(' ');
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <polygon
            points={pts}
            fill={shape.fill}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'line':
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          {/* Transparent wider hit target makes selecting thin lines effortless */}
          <line
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.x2}
            y2={shape.y2}
            stroke="transparent"
            strokeWidth={Math.max(12, (shape.strokeWidth || 2) + 8)}
            strokeLinecap="round"
          />
          <line
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.x2}
            y2={shape.y2}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
          />
        </g>
      );

    case 'pencil': {
      const pts = (shape.points || []).map((p) => `${roundNum(p.x)},${roundNum(p.y)}`).join(' ');
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <polyline
            points={pts}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(12, (shape.strokeWidth || 2) + 8)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={pts}
            fill="none"
            stroke={shape.stroke || '#0f172a'}
            strokeWidth={shape.strokeWidth || 2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    case 'path': {
      const d =
        shape.points && shape.points.length > 0
          ? buildPathDataFromPoints(shape.points, shape.closed)
          : shape.d || '';
      const innerTransform =
        shape.points && shape.points.length > 0
          ? undefined
          : `translate(${roundNum(shape.tx ?? 0)} ${roundNum(shape.ty ?? 0)}) scale(${roundNum(shape.sx ?? 1)} ${roundNum(shape.sy ?? 1)})`;

      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <g transform={innerTransform}>
            <path
              d={d}
              fill={shape.fill || 'none'}
              stroke={shape.stroke || '#0f172a'}
              strokeWidth={shape.strokeWidth ?? 2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      );
    }

    case 'text':
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          <text
            x={shape.x}
            y={shape.y}
            fontSize={shape.fontSize || 24}
            fontFamily={shape.fontFamily || 'Inter, system-ui, sans-serif'}
            fontWeight={shape.fontWeight || '600'}
            fill={shape.fill || '#0f172a'}
            stroke={shape.stroke || 'none'}
            strokeWidth={shape.strokeWidth || 0}
            style={{ userSelect: 'none' }}
          >
            {shape.text || ''}
          </text>
        </g>
      );

    case 'group':
      return (
        <g transform={transform} opacity={opacity} {...eventProps}>
          {(shape.children || []).map((child) => (
            <ShapeNode key={child.id} shape={child} interactive={false} />
          ))}
        </g>
      );

    default:
      return null;
  }
});

export default ShapeNode;
