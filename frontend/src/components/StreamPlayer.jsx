import { useEffect, useRef, useState } from 'react';
import { api } from '../api.jsx';

export default function StreamPlayer({ camera, height = 175, notify, zone }) {
  const [playing, setPlaying] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      api.cameraStreamInfo(camera.id)
        .then((result) => { if (active) setInfo(result); })
        .catch((err) => { if (active) setError(err.message || 'Stream info unavailable'); });
    };
    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [camera.id]);

  useEffect(() => {
    setConnected(false);
    setError('');
  }, [camera.id, attempt]);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const reconnect = () => setAttempt((value) => value + 1);

  const snapshot = async () => {
    try {
      const response = await fetch(api.cameraSnapshotUrl(camera.id), { credentials: 'include' });
      if (!response.ok) throw new Error(`Snapshot failed (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${camera.name.replace(/[^a-z0-9]+/gi, '_')}.jpg`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(err.message || 'Snapshot unavailable');
    }
  };

  const fullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement === containerRef.current) {
      document.exitFullscreen().catch(() => {});
    } else if (containerRef.current.requestFullscreen) {
      containerRef.current.requestFullscreen().catch(() => notify('Fullscreen is not available'));
    }
  };

  const mode = info?.mode || 'idle';
  const isFallback = mode === 'video' || (mode !== 'live' && info?.fallbackVideo && !info?.reachable);
  const isLive = mode === 'live' || (mode === 'idle' && info?.configured && info?.reachable);
  const sourceLabel = !info
    ? 'CONNECTING'
    : isFallback
      ? 'OFFLINE STREAM'
      : isLive
        ? 'LIVE STREAM'
        : info.fallbackVideo
          ? 'OFFLINE STREAM'
          : info.configured
            ? 'CONNECTING'
            : 'DEMO FEED';
  const stateLabel = error ? 'OFFLINE' : connected ? sourceLabel : 'CONNECTING';
  const zonePoints = zone?.enabled && zone.points?.length >= 3 ? zone.points : null;

  return (
    <div className="stream-player" ref={containerRef}>
      <div className="stream-viewport" style={{ height }}>
        {playing ? (
          <img
            key={`${camera.id}-${attempt}`}
            className="stream-image"
            src={`${api.cameraStreamUrl(camera.id)}?attempt=${attempt}`}
            alt={`${camera.name} live feed`}
            onLoad={() => { setConnected(true); setError(''); }}
            onError={() => { setConnected(false); setError('Stream unavailable'); }}
          />
        ) : (
          <div className="stream-placeholder">Feed paused</div>
        )}
        <div className="stream-overlay">
          <span className={`stream-state ${connected && !error ? 'online' : ''}`}>
            <span className="dot-live" /> {stateLabel}
          </span>
          <span className="stream-clock">{new Date().toLocaleTimeString()}</span>
        </div>
        {zonePoints && (
          <svg className="stream-zone-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points={zonePoints.map((point) => `${point.x * 100},${point.y * 100}`).join(' ')} />
          </svg>
        )}
        {info?.fallbackVideo && isFallback && (
          <div className="stream-note">Camera offline · playing recorded MP4 loop</div>
        )}
        {info && !info.configured && !info.fallbackVideo && (
          <div className="stream-note">Set CAMERA_STREAM_{camera.id} to use the real camera feed</div>
        )}
        {error && <div className="stream-error">{error} <button onClick={reconnect}>Retry</button></div>}
        <div className="stream-controls">
          <button onClick={() => setPlaying((value) => !value)}>{playing ? 'Pause' : 'Play'}</button>
          <button onClick={reconnect}>Reconnect</button>
          <button onClick={snapshot}>Snapshot</button>
          <button onClick={fullscreen}>{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</button>
        </div>
      </div>
    </div>
  );
}
