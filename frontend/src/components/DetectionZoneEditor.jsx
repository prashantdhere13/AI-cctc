import { useEffect, useRef, useState } from 'react';
import { api } from '../api.jsx';
import { Switch } from './UI.jsx';

const DEFAULT_ZONE = { enabled: false, points: [] };

function clamp(value) {
  return Math.min(1, Math.max(0, value));
}

function normalizeZone(value) {
  if (!value || !Array.isArray(value.points)) return DEFAULT_ZONE;
  const points = value.points
    .filter((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y))
    .map((point) => ({ x: clamp(point.x), y: clamp(point.y) }));
  return { enabled: Boolean(value.enabled) && points.length >= 3, points };
}

export default function DetectionZoneEditor({ camera, zone, onClose, onSaved, notify }) {
  const [enabled, setEnabled] = useState(false);
  const [points, setPoints] = useState([]);
  const [saving, setSaving] = useState(false);
  const [snapshotAttempt, setSnapshotAttempt] = useState(0);
  const [dragIndex, setDragIndex] = useState(null);
  const surfaceRef = useRef(null);

  useEffect(() => {
    const current = normalizeZone(zone);
    setEnabled(current.enabled);
    setPoints(current.points);
  }, [camera.id, zone]);

  const pointFromPointer = (event) => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  };

  const addPoint = (event) => {
    if (event.button !== 0) return;
    const point = pointFromPointer(event);
    if (point) setPoints((current) => [...current, point]);
  };

  const startDrag = (event, index) => {
    event.stopPropagation();
    event.preventDefault();
    setDragIndex(index);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const dragPoint = (event, index) => {
    if (dragIndex !== index) return;
    const point = pointFromPointer(event);
    if (point) setPoints((current) => current.map((item, position) => (position === index ? point : item)));
  };

  const stopDrag = (event) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragIndex(null);
  };

  const save = async () => {
    if (enabled && points.length < 3) {
      notify('Add at least 3 points before enabling the detection zone');
      return;
    }
    setSaving(true);
    try {
      const saved = await api.updateCameraDetectionZone(camera.id, { enabled, points });
      onSaved(normalizeZone(saved));
      notify(saved.enabled ? `Detection zone enabled for ${camera.name}` : `Detection zone saved for ${camera.name}`);
    } catch (error) {
      notify(error.message || 'Could not save detection zone');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-card zone-editor-modal" role="dialog" aria-modal="true" aria-labelledby="zone-editor-title">
        <div className="modal-header">
          <div>
            <h2 id="zone-editor-title">Detection zone — {camera.name}</h2>
            <p>Click the snapshot to add corners, then drag the handles to fine-tune the area.</p>
          </div>
          <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div className="zone-editor-toolbar">
          <div className="zone-editor-toggle">
            <Switch checked={enabled} onChange={setEnabled} label="Enable detection zone" />
            <strong>Enable detection zone</strong>
          </div>
          <div className="zone-editor-toolbar-actions">
            <button className="btn btn-sm" type="button" disabled={!points.length} onClick={() => setPoints((current) => current.slice(0, -1))}>Undo point</button>
            <button className="btn btn-sm" type="button" disabled={!points.length} onClick={() => setPoints([])}>Clear</button>
          </div>
        </div>

        <div ref={surfaceRef} className="zone-editor-surface" onPointerDown={addPoint}>
          <img
            className="zone-editor-image"
            src={`${api.cameraSnapshotUrl(camera.id)}?attempt=${snapshotAttempt}`}
            alt={`${camera.name} snapshot`}
            draggable="false"
          />
          <svg className="zone-editor-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon className={enabled ? 'active' : ''} points={points.map((point) => `${point.x * 100},${point.y * 100}`).join(' ')} />
          </svg>
          {points.map((point, index) => (
            <button
              key={index}
              type="button"
              className="zone-editor-handle"
              style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
              aria-label={`Detection zone point ${index + 1}`}
              title="Drag to move"
              onPointerDown={(event) => startDrag(event, index)}
              onPointerMove={(event) => dragPoint(event, index)}
              onPointerUp={stopDrag}
              onPointerCancel={stopDrag}
              onClick={(event) => event.stopPropagation()}
            />
          ))}
          {!points.length && <div className="zone-editor-hint">Click anywhere on the feed to add the first corner</div>}
        </div>

        <div className="zone-editor-footer">
          <small>{points.length} point{points.length === 1 ? '' : 's'} selected · at least 3 needed to enable</small>
          <div className="zone-editor-footer-actions">
            <button className="btn btn-sm" type="button" onClick={() => setSnapshotAttempt((value) => value + 1)}>Refresh snapshot</button>
            <button className="btn" type="button" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" type="button" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save zone'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
