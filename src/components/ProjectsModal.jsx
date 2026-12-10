import React, { useMemo, useState } from 'react';
import { serializeDocumentToSvg } from '../utils/svgCodec';

export default function ProjectsModal({
  open,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
}) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('updated_desc');
  const [newName, setNewName] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = projects.filter((p) => !q || (p.name || '').toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'updated_asc') return new Date(a.updatedAt) - new Date(b.updatedAt);
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });
  }, [projects, search, sortBy]);

  if (!open) return null;

  const handleCreate = (e) => {
    e.preventDefault();
    const title = newName.trim() || 'Untitled Design';
    onCreateProject(title);
    setNewName('');
  };

  return (
    <div className="vf-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="projects-modal-title">
      <div className="vf-modal vf-modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="vf-modal-header">
          <div>
            <h2 id="projects-modal-title" className="vf-modal-title">Projects Workspace</h2>
            <p className="vf-modal-subtitle">Create, search, duplicate, or switch vector designs</p>
          </div>
          <button type="button" className="vf-btn vf-btn-ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <form className="vf-projects-create" onSubmit={handleCreate}>
          <input
            type="text"
            placeholder="New design name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            aria-label="New design name"
          />
          <button type="submit" className="vf-btn vf-btn-primary">
            + New Design
          </button>
        </form>

        <div className="vf-projects-controls">
          <input
            type="search"
            placeholder="Search projects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search projects"
          />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort projects">
            <option value="updated_desc">Recently Updated</option>
            <option value="updated_asc">Oldest Updated</option>
            <option value="name_asc">Name (A–Z)</option>
          </select>
        </div>

        <div className="vf-projects-grid">
          {filtered.length === 0 ? (
            <div className="vf-empty-state">No matching projects found.</div>
          ) : (
            filtered.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              const thumbDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(
                serializeDocumentToSvg(proj.document),
              )}`;
              return (
                <div key={proj.id} className={`vf-project-card ${isCurrent ? 'is-current' : ''}`}>
                  <button
                    type="button"
                    className="vf-project-thumb"
                    onClick={() => onSelectProject(proj.id)}
                    title={`Open ${proj.name}`}
                  >
                    <img src={thumbDataUri} alt={`${proj.name} preview`} />
                  </button>
                  <div className="vf-project-meta">
                    <div className="vf-project-title">{proj.name}</div>
                    <div className="vf-project-date">
                      {new Date(proj.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="vf-project-card-actions">
                    <button
                      type="button"
                      className="vf-btn vf-btn-secondary vf-btn-xs"
                      onClick={() => onSelectProject(proj.id)}
                    >
                      {isCurrent ? 'Active' : 'Open'}
                    </button>
                    <button
                      type="button"
                      className="vf-btn vf-btn-ghost vf-btn-xs"
                      onClick={() => onDuplicateProject(proj.id)}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className="vf-btn vf-btn-ghost vf-btn-xs is-danger-text"
                      onClick={() => onDeleteProject(proj.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
