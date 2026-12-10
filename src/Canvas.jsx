import React, { useState, useEffect, useRef } from 'react';
import './canvas.css';

export default function Canvas({ currentTool, fillColor, strokeColor, strokeWidth,svgRef }) {
  const [shapes, setShapes] = useState([]);
  const [selectedShapeId, setSelectedShapeId] = useState(null);
  const [resizingShapeId, setResizingShapeId] = useState(null);
  const [draggingShapeId, setDraggingShapeId] = useState(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [rotatingShapeId, setRotatingShapeId] = useState(null);
  const [drawingPoints, setDrawingPoints] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isErasing, setIsErasing] = useState(false);
 
  const isDrawingRef = useRef(isDrawing);
  const drawingPointsRef = useRef(drawingPoints);
  const currentToolRef = useRef(currentTool);
  const isErasingRef = useRef(isErasing);

  useEffect(() => { isDrawingRef.current = isDrawing }, [isDrawing]);
  useEffect(() => { drawingPointsRef.current = drawingPoints }, [drawingPoints]);
  useEffect(() => { currentToolRef.current = currentTool }, [currentTool]);
  useEffect(() => { isErasingRef.current = isErasing }, [isErasing]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedShapeId !== null) {
        setShapes(prev => prev.filter(shape => shape.id !== selectedShapeId));
        setSelectedShapeId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedShapeId]);

  useEffect(() => {
    const pointToSegmentDistance = (px, py, x1, y1, x2, y2) => {
      const A = px - x1;
      const B = py - y1;
      const C = x2 - x1;
      const D = y2 - y1;

      const dot = A * C + B * D;
      const lenSq = C * C + D * D;
      let param = lenSq !== 0 ? dot / lenSq : -1;

      let xx, yy;
      if (param < 0) {
        xx = x1;
        yy = y1;
      } else if (param > 1) {
        xx = x2;
        yy = y2;
      } else {
        xx = x1 + param * C;
        yy = y1 + param * D;
      }

      const dx = px - xx;
      const dy = py - yy;
      return Math.sqrt(dx * dx + dy * dy);
    };

    const handleMouseMove = (e) => {
      const canvasRect = document.querySelector('.canvas').getBoundingClientRect();
      const mouseX = e.clientX - canvasRect.left;
      const mouseY = e.clientY - canvasRect.top;
      setMousePos({ x: mouseX, y: mouseY });

      if (resizingShapeId) {
        setShapes(prev =>
          prev.map(shape => {
            if (shape.id !== resizingShapeId) return shape;

            if (shape.shapeType === 'rectangle' || shape.shapeType === 'square') {
              return {
                ...shape,
                width: Math.max(20, mouseX - shape.x),
                height: Math.max(20, mouseY - shape.y),
              };
            } else if (shape.shapeType === 'circle') {
              const dx = mouseX - shape.x;
              const dy = mouseY - shape.y;
              return {
                ...shape,
                r: Math.max(10, Math.sqrt(dx * dx + dy * dy)),
              };
            } else if (shape.shapeType === 'triangle') {
              return {
                ...shape,
                size: Math.max(10, mouseY - shape.y),
              };
            }
            return shape;
          })
        );
      } else if (draggingShapeId) {
        setShapes(prev =>
          prev.map(shape => {
            if (shape.id !== draggingShapeId) return shape;
            return {
              ...shape,
              x: mouseX - dragOffset.x,
              y: mouseY - dragOffset.y,
            };
          })
        );
      } else if (rotatingShapeId) {
        setShapes(prev =>
          prev.map(shape => {
            if (shape.id !== rotatingShapeId) return shape;
            const dx = mouseX - shape.x;
            const dy = mouseY - shape.y;
            const angle = Math.atan2(dy, dx) * (180 / Math.PI);
            return { ...shape, rotation: angle };
          })
        );
      } else if (isDrawingRef.current && currentToolRef.current === 'pencil') {
        setDrawingPoints(prev => {
          const last = prev[prev.length - 1];
          if (!last || Math.hypot(mouseX - last.x, mouseY - last.y) > 2) {
            return [...prev, { x: mouseX, y: mouseY }];
          }
          return prev;
        });
      } else if (isErasingRef.current && currentToolRef.current === 'eraser') {
        const eraserRadius = 10;
        setShapes(prev =>
          prev.flatMap(shape => {
            if (shape.shapeType !== 'pencil') return [shape];

            const segments = [];
            let current = [];

            const pts = shape.points;

            for (let i = 0; i < pts.length - 1; i++) {
              const p1 = pts[i];
              const p2 = pts[i + 1];
              const dist = pointToSegmentDistance(mouseX, mouseY, p1.x, p1.y, p2.x, p2.y);

              if (dist > eraserRadius) {
                current.push(p1);
              } else {
                if (current.length >= 2) {
                  segments.push({ ...shape, id: Date.now() + Math.random(), points: [...current] });
                }
                current = [];
              }
            }

            if (current.length >= 1) {
              current.push(pts[pts.length - 1]);
              if (current.length >= 2) {
                segments.push({ ...shape, id: Date.now() + Math.random(), points: current });
              }
            }

            return segments;
          })
        );
      }
    };

    const handleMouseUp = () => {
      if (isDrawingRef.current && currentToolRef.current === 'pencil') {
        const newLine = {
          id: Date.now() + Math.random(),
          shapeType: 'pencil',
          points: drawingPointsRef.current.map(p => ({ x: p.x, y: p.y })),
          stroke: strokeColor,
          strokeWidth: strokeWidth,
        };
        setShapes(prev => [...prev, newLine]);
        setDrawingPoints([]);
        setIsDrawing(false);
      }
      setIsErasing(false);
      setResizingShapeId(null);
      setDraggingShapeId(null);
      setRotatingShapeId(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizingShapeId, draggingShapeId, dragOffset, rotatingShapeId, strokeColor, strokeWidth]);

  const handleDrop = (e) => {
    e.preventDefault();
    const shapeType = e.dataTransfer.getData('shapeType');
    if (shapeType === 'pencil' || shapeType === 'eraser') return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = Date.now() + Math.random();

    let newShape = { id, shapeType, x, y, 
                    fill: fillColor,
                    stroke: strokeColor,
                    strokeWidth: strokeWidth,
    };
    switch (shapeType) {
      case 'circle': newShape.r = 30; break;
      case 'rectangle': newShape.width = 80; newShape.height = 40; break;
      case 'square': newShape.width = 60; newShape.height = 60; break;
      case 'triangle': newShape.size = 60; break;
      default: return;
    }

    setShapes([...shapes, newShape]);
  };

  const handleMouseDown = (e) => {
    const canvasRect = document.querySelector('.canvas').getBoundingClientRect();
    const mouseX = e.clientX - canvasRect.left;
    const mouseY = e.clientY - canvasRect.top;

    if (currentTool === 'pencil') {
      setIsDrawing(true);
      setDrawingPoints([{ x: mouseX, y: mouseY }]);
    } else if (currentTool === 'eraser') {
      setIsErasing(true);
    }
  };

  const handleDragOver = (e) => e.preventDefault();

  const handleResizeStart = (e, id) => {
    e.stopPropagation();
    setResizingShapeId(id);
  };

  const handleRotateStart = (e, id) => {
    e.stopPropagation();
    setRotatingShapeId(id);
  };

  const handleDragStartInsideCanvas = (e, shape) => {
    e.stopPropagation();
    const canvasRect = document.querySelector('.canvas').getBoundingClientRect();
    const offsetX = e.clientX - canvasRect.left - shape.x;
    const offsetY = e.clientY - canvasRect.top - shape.y;
    setDraggingShapeId(shape.id);
    setDragOffset({ x: offsetX, y: offsetY });
  };
 
  return (
  <div className="canvas-wrapper">
    <div
      className="canvas"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onMouseDown={handleMouseDown}
    >
      <svg ref={svgRef} id="svg-canvas" width="100%" height="100%">
        {shapes.map(shape => {
          const isSelected = shape.id === selectedShapeId;
          const transform = `rotate(${shape.rotation || 0}, ${shape.x}, ${shape.y})`;

          return (
            <g
              key={shape.id}
              transform={transform}
              onClick={() => setSelectedShapeId(shape.id)}
              onMouseDown={(e) => {
                setSelectedShapeId(shape.id);
                handleDragStartInsideCanvas(e, shape);
              }}
              style={{ cursor: 'move' }}
            >
              {shape.shapeType === 'circle' && (
                <circle cx={shape.x} cy={shape.y} r={shape.r} fill={shape.fill} />
              )}
              {(shape.shapeType === 'rectangle' || shape.shapeType === 'square') && (
                <rect
                  x={shape.x}
                  y={shape.y}
                  width={shape.width}
                  height={shape.height}
                  fill={shape.fill}  // use shape.fill here
                  stroke={shape.stroke}
                  strokeWidth={shape.strokeWidth}
                />
              )}
              {shape.shapeType === 'triangle' && (() => {
                const size = shape.size;
                const points = `${shape.x},${shape.y} ${shape.x - size},${shape.y + size} ${shape.x + size},${shape.y + size}`;
                return <polygon points={points} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.strokeWidth} />;
              })()}
              {shape.shapeType === 'pencil' && (() => {
                const polylinePoints = shape.points.map(p => `${p.x},${p.y}`).join(' ');
                return (
                  <polyline
                    points={polylinePoints}
                    fill="none"
                    stroke={shape.stroke || 'black'}
                    strokeWidth={shape.strokeWidth || 2}
                  />
                );
              })()}

              {isSelected && shape.shapeType !== 'pencil' && (
                <>
                  <rect
                    x={(shape.shapeType === 'circle') ? (shape.x + shape.r - 5) : (shape.x + (shape.width || shape.size) - 5)}
                    y={(shape.shapeType === 'circle') ? (shape.y + shape.r - 5) : (shape.y + (shape.height || shape.size) - 5)}
                    width={10}
                    height={10}
                    fill={shape.fill}  // use shape.fill here
                    stroke={shape.stroke}
                    strokeWidth={shape.strokeWidth}
                    cursor="nwse-resize"
                    onMouseDown={(e) => handleResizeStart(e, shape.id)}
                  />
                  <circle
                    cx={shape.x}
                    cy={shape.y - ((shape.r || shape.height || shape.size) + 20)}
                    r={6}
                    fill={shape.fill}  // use shape.fill here
                    stroke={shape.stroke}
                    strokeWidth={shape.strokeWidth}
                    cursor="crosshair"
                    onMouseDown={(e) => handleRotateStart(e, shape.id)}
                  />
                </>
              )}
            </g>
          );
        })}

        {isDrawing && currentTool === 'pencil' && (
          <>
            <polyline
              points={drawingPoints.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray="4"
            />
            <circle cx={mousePos.x} cy={mousePos.y} r="4" fill="black" />
          </>
        )}

        {currentTool === 'eraser' && (
          <circle cx={mousePos.x} cy={mousePos.y} r="10" fill="white" stroke="black" strokeWidth="1" />
        )}
      </svg>
    </div>
     
    </div>
  );
}
