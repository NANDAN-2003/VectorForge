import React, { useState } from 'react';

export default function VersionHistoryPanel({
  isCloudProject,
  versions,
  loading,
  inspectedVersion,
  onCreateSnapshot,
  onInspectVersion,
  onRestoreVersion,
  onRefresh,
}) {
  const [label, setLabel] = useState('');

  if (!isCloudProject) {
    return (
      <div className="vf-empty-state">
        Sign in to enable PostgreSQL version history, named snapshots, and safe version restore.
      </div>
    );
  }

  const handleSaveSnapshot = (e) => {
    e.preventDefault();
    onCreateSnapshot(label.trim());
    setLabel('');
  };

  return (
    <div className="vf-inspector-section">
      <div className="vf-inspector-header">
        <h3 className="vf-section-title">Version History</h3>
        <button type="button" className="vf-btn vf-btn-ghost vf-btn-xs" onClick={onRefresh} disabled={loading}>
          Refresh
        </button>
      </div>

      <form className="vf-snapshot-form" onSubmit={handleSaveSnapshot}>
        <input
          type="text"
          placeholder="Snapshot label (optional)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          aria-label="Snapshot label"
        />
        <button type="submit" className="vf-btn vf-btn-primary vf-btn-xs">
          Save
        </button>
      </form>

      {inspectedVersion && (
        <div className="vf-version-preview">
          <div className="vf-version-preview-head">
            <strong>Inspecting v{inspectedVersion.version_number}</strong>
            <span>{inspectedVersion.document_data?.shapes?.length || 0} shapes</span>
          </div>
          <div className="vf-version-preview-meta">
            {inspectedVersion.label || 'Snapshot'} · {new Date(inspectedVersion.created_at).toLocaleString()}
          </div>
          <button
            type="button"
            className="vf-btn vf-btn-primary vf-btn-xs"
            onClick={() => onRestoreVersion(inspectedVersion)}
          >
            Restore v{inspectedVersion.version_number}
          </button>
        </div>
      )}

      {loading ? (
        <div className="vf-empty-state">Loading versions...</div>
      ) : versions.length === 0 ? (
        <div className="vf-empty-state">No saved snapshots yet.</div>
      ) : (
        <div className="vf-version-list">
          {versions.map((ver) => (
            <div key={ver.id} className="vf-version-item">
              <div className="vf-version-item-info">
                <div className="vf-version-title">
                  v{ver.version_number} — {ver.label || 'Snapshot'}
                </div>
                <div className="vf-version-date">
                  {new Date(ver.created_at).toLocaleString()}
                </div>
              </div>
              <div className="vf-inline-actions">
                <button
                  type="button"
                  className="vf-btn vf-btn-ghost vf-btn-xs"
                  onClick={() => onInspectVersion(ver.id)}
                >
                  Inspect
                </button>
                <button
                  type="button"
                  className="vf-btn vf-btn-secondary vf-btn-xs"
                  onClick={() => onRestoreVersion(ver)}
                >
                  Restore
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
