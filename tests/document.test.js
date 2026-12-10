import { describe, expect, it } from 'vitest';
import {
  alignShapesList,
  createEmptyDocument,
  createShape,
  eraseFromPolylineShape,
  getShapeBounds,
  resizeShapeToBounds,
  snapValue,
  translateShape,
} from '../src/model/document';
import { createInitialEditorState, editorReducer } from '../src/model/historyReducer';

describe('Document geometry, snapping, alignment, and history reducer', () => {
  it('computes accurate bounds and translates/resizes shapes including pencil strokes', () => {
    const rect = createShape('rectangle', { x: 10, y: 20, width: 100, height: 50 });
    expect(getShapeBounds(rect)).toEqual({ x: 10, y: 20, width: 100, height: 50 });

    const movedRect = translateShape(rect, 15, -5);
    expect(movedRect.x).toBe(25);
    expect(movedRect.y).toBe(15);

    const pencil = createShape('pencil', {
      points: [
        { x: 10, y: 10 },
        { x: 50, y: 40 },
      ],
    });
    expect(getShapeBounds(pencil)).toEqual({ x: 10, y: 10, width: 40, height: 30 });
    const movedPencil = translateShape(pencil, 20, 30);
    expect(movedPencil.points[0]).toEqual({ x: 30, y: 40 });
    expect(movedPencil.points[1]).toEqual({ x: 70, y: 70 });

    const resizedPencil = resizeShapeToBounds(
      movedPencil,
      getShapeBounds(movedPencil),
      { x: 30, y: 40, width: 80, height: 60 },
    );
    expect(resizedPencil.points[1]).toEqual({ x: 110, y: 100 });
  });

  it('splits pencil polylines cleanly with vector eraser', () => {
    const stroke = createShape('pencil', {
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 40, y: 0 },
        { x: 60, y: 0 },
        { x: 80, y: 0 },
      ],
    });
    const segments = eraseFromPolylineShape(stroke, 40, 0, 12);
    expect(segments.length).toBe(2);
    expect(segments[0].points.length).toBeGreaterThanOrEqual(2);
    expect(segments[1].points.length).toBeGreaterThanOrEqual(2);
  });

  it('supports undo, redo, grouping, ungrouping, copy/paste, and alignment', () => {
    let state = createInitialEditorState(createEmptyDocument('Test'));
    const r1 = createShape('rectangle', { id: 'r1', x: 10, y: 10, width: 40, height: 40 });
    const r2 = createShape('rectangle', { id: 'r2', x: 100, y: 80, width: 40, height: 40 });

    state = editorReducer(state, { type: 'ADD_SHAPE', shape: r1 });
    state = editorReducer(state, { type: 'ADD_SHAPE', shape: r2 });
    expect(state.present.shapes).toHaveLength(2);

    state = editorReducer(state, { type: 'SET_SELECTION', ids: ['r1', 'r2'] });
    state = editorReducer(state, { type: 'GROUP_SELECTED' });
    expect(state.present.shapes).toHaveLength(1);
    expect(state.present.shapes[0].type).toBe('group');

    state = editorReducer(state, { type: 'UNDO' });
    expect(state.present.shapes).toHaveLength(2);

    state = editorReducer(state, { type: 'REDO' });
    expect(state.present.shapes).toHaveLength(1);

    state = editorReducer(state, { type: 'SET_SELECTION', ids: [state.present.shapes[0].id] });
    state = editorReducer(state, { type: 'UNGROUP_SELECTED' });
    expect(state.present.shapes).toHaveLength(2);

    const aligned = alignShapesList(state.present.shapes, ['r1', 'r2'], 'left');
    expect(aligned[1].x).toBe(10);
    expect(snapValue(27, 20, true)).toBe(20);
  });
});
