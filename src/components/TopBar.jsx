import React, { useEffect, useRef, useState } from 'react';
import {
  BrandLogoIcon,
  DownloadIcon,
  FolderIcon,
  GridIcon,
  MagnetIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
  UploadIcon,
} from './Icons';

export default function TopBar({
  projectName,
  onRenameProject,
  saveStatus,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomChange,
  onFitView,
  showGrid,
  onToggleGrid,
  snapToGrid,
  onToggleSnap,
  onImportSvgFile,
  onExportSvg,
  onExportPng,
  onOpenProjects,
  onRequestClearCanvas,
  user,
  onOpenAuth,
  onRetrySave,
}) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setDraftName(projectName);
  }, [projectName]);

  const commitName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== projectName) {
      onRenameProject(trimmed);
    } else {
      setDraftName(projectName);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportSvgFile(file);
    }
    e.target.value = '';
  };

  return (
    <header className="vf-topbar" role="banner">
      <div className="vf-topbar-left">
        <div className="vf-brand" title="VectorForge Studio">
          <BrandLogoIcon size={22} />
          <span className="vf-brand-name">VectorForge</span>
        </div>

        <button
          type="button"
          className="vf-btn vf-btn-ghost"
          onClick={onOpenProjects}
          title="Manage Projects"
        >
          <FolderIcon />
          <span>Projects</span>
        </button>

        <div className="vf-sep" aria-hidden="true" />

        {editingName ? (
          <input
            type="text"
            className="vf-project-name-input"
            value={draftName}
            autoFocus
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraftName(projectName);
                setEditingName(false);
              }
            }}
            aria-label="Project name"
          />
        ) : (
          <button
            type="button"
            className="vf-project-name-btn"
            onClick={() => setEditingName(true)}
            title="Click to rename project"
          >
            {projectName}
          </button>
        )}

        <span className={`vf-save-pill status-${saveStatus.tone}`} title={saveStatus.detail || saveStatus.label}>
          {saveStatus.label}
        </span>
        {saveStatus.tone === 'error' && onRetrySave && (
          <button
            type="button"
            className="vf-btn vf-btn-danger vf-btn-xs"
            onClick={onRetrySave}
            title="Retry saving project"
          >
            Retry
          </button>
        )}
      </div>

      <div className="vf-topbar-center">
        <button
          type="button"
          className="vf-icon-btn"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          className="vf-icon-btn"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <RedoIcon />
        </button>

        <div className="vf-sep" aria-hidden="true" />

        <button
          type="button"
          className={`vf-icon-btn ${showGrid ? 'is-active' : ''}`}
          onClick={onToggleGrid}
          title="Toggle Grid"
          aria-label="Toggle Grid"
          aria-pressed={showGrid}
        >
          <GridIcon />
        </button>
        <button
          type="button"
          className={`vf-icon-btn ${snapToGrid ? 'is-active' : ''}`}
          onClick={onToggleSnap}
          title="Snap to Grid"
          aria-label="Snap to Grid"
          aria-pressed={snapToGrid}
        >
          <MagnetIcon />
        </button>

        <div className="vf-sep" aria-hidden="true" />

        <div className="vf-zoom-group" role="group" aria-label="Zoom controls">
          <button
            type="button"
            className="vf-btn vf-btn-ghost vf-btn-xs"
            onClick={() => onZoomChange(Math.max(0.15, Math.round((zoom - 0.15) * 100) / 100))}
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            −
          </button>
          <button
            type="button"
            className="vf-btn vf-btn-ghost vf-btn-xs vf-zoom-readout"
            onClick={() => onZoomChange(1)}
            title="Reset Zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="vf-btn vf-btn-ghost vf-btn-xs"
            onClick={() => onZoomChange(Math.min(6, Math.round((zoom + 0.15) * 100) / 100))}
            title="Zoom In"
            aria-label="Zoom In"
          >
            +
          </button>
          <button
            type="button"
            className="vf-btn vf-btn-ghost vf-btn-xs"
            onClick={onFitView}
            title="Fit Canvas to Viewport"
          >
            Fit
          </button>
        </div>
      </div>

      <div className="vf-topbar-right">
        <input
          ref={fileInputRef}
          type="file"
          accept=".svg,image/svg+xml"
          onChange={handleFileChange}
          style={{ display: 'none' }}
          aria-label="Import SVG file"
        />
        <button
          type="button"
          className="vf-btn vf-btn-secondary"
          onClick={() => fileInputRef.current?.click()}
          title="Import SVG file"
        >
          <UploadIcon />
          <span>Import SVG</span>
        </button>
        <button
          type="button"
          className="vf-btn vf-btn-secondary"
          onClick={onExportPng}
          title="Export PNG image"
        >
          <DownloadIcon />
          <span>PNG</span>
        </button>
        <button
          type="button"
          className="vf-btn vf-btn-primary"
          onClick={onExportSvg}
          title="Download SVG file"
        >
          <DownloadIcon />
          <span>Export SVG</span>
        </button>
        <button
          type="button"
          className="vf-icon-btn is-danger-subtle"
          onClick={onRequestClearCanvas}
          title="Clear Canvas"
          aria-label="Clear Canvas"
        >
          <TrashIcon />
        </button>

        <div className="vf-sep" aria-hidden="true" />

        <button
          type="button"
          className={`vf-btn ${user ? 'vf-btn-secondary' : 'vf-btn-ghost'}`}
          onClick={onOpenAuth}
          title={user ? `Signed in as ${user.email}` : 'Sign in or create account'}
        >
          <span>{user ? (user.display_name || user.email.split('@')[0]) : 'Sign In'}</span>
        </button>
      </div>
    </header>
  );
}
