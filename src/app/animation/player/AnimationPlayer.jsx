"use client";

import { useEffect, useRef, useState } from "react";

import SVGAnimationDialog from "@/components/animation/SVGAnimationDialog.jsx";
import { recordHTMLVideo, svgToPNG, downloadBlob } from "@/lib/video/export.js";

export default function AnimationPlayer({ runId }) {
  const [showDialog, setShowDialog] = useState(false);
  const [animationKind, setAnimationKind] = useState(null);
  const [exporting, setExporting] = useState(false);

  const frameRef = useRef(null);
  const [duration, setDuration] = useState(5);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const animationIdRef = useRef(null);

  // 加载动画内容
  useEffect(() => {
    if (!runId) {
      if (frameRef.current) {
        frameRef.current.srcdoc = '<body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;color:#666">缺少 runId 参数</body>';
      }
      return;
    }

    async function load() {
      try {
        // 获取会话信息
        const metaRes = await fetch(`/api/animation/agent?sessionId=${runId}`);
        if (!metaRes.ok) throw new Error("加载失败");

        const data = await metaRes.json();
        const kind = data.session?.kind;
        setAnimationKind(kind);
        setDuration(data.session?.duration || 5);

        // 加载对应文件
        const path = kind === "html" ? "index.html" : "animation.svg";
        const res = await fetch(`/api/animation/files?runId=${runId}&path=${path}`);
        if (!res.ok) throw new Error("加载失败");

        const content = await res.text();
        if (frameRef.current) {
          frameRef.current.srcdoc = content;
        }
      } catch (error) {
        if (frameRef.current) {
          frameRef.current.srcdoc = `<body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;color:#666">加载失败: ${error.message}</body>`;
        }
      }
    }

    load();
  }, [runId]);

  // 播放控制
  const play = () => {
    if (isPlaying) return;
    setIsPlaying(true);

    frameRef.current?.contentWindow?.postMessage({ type: "play", time: currentTime }, "*");

    const startTime = performance.now() - currentTime * 1000;

    function tick() {
      const elapsed = (performance.now() - startTime) / 1000;
      const newTime = Math.min(elapsed, duration);
      setCurrentTime(newTime);

      if (newTime >= duration) {
        pause();
      } else {
        animationIdRef.current = requestAnimationFrame(tick);
      }
    }

    animationIdRef.current = requestAnimationFrame(tick);
  };

  const pause = () => {
    setIsPlaying(false);

    if (animationIdRef.current) {
      cancelAnimationFrame(animationIdRef.current);
      animationIdRef.current = null;
    }

    frameRef.current?.contentWindow?.postMessage({ type: "pause" }, "*");
  };

  const restart = () => {
    pause();
    setCurrentTime(0);
    frameRef.current?.contentWindow?.postMessage({ type: "seek", time: 0 }, "*");
  };

  const seek = (time) => {
    const newTime = Math.max(0, Math.min(time, duration));
    setCurrentTime(newTime);
    frameRef.current?.contentWindow?.postMessage({ type: "seek", time: newTime }, "*");

    if (isPlaying) {
      pause();
      setTimeout(play, 50);
    }
  };

  const handleProgressClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    seek(percent * duration);
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  // 导出动画
  const handleExport = async () => {
    if (!frameRef.current || exporting) return;

    setExporting(true);

    try {
      if (animationKind === "html") {
        // 重新播放并录制
        restart();
        await new Promise((r) => setTimeout(r, 500));
        play();

        const blob = await recordHTMLVideo(frameRef.current, duration * 1000);
        downloadBlob(blob, `animation-${Date.now()}.webm`);
      } else if (animationKind === "svg") {
        const svgDoc = frameRef.current.contentDocument;
        const svgElement = svgDoc.querySelector("svg");

        if (!svgElement) throw new Error("未找到 SVG 元素");

        const blob = await svgToPNG(svgElement, 1920, 1080);
        downloadBlob(blob, `animation-${Date.now()}.png`);
      }
    } catch (err) {
      alert(`导出失败: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  // 键盘控制
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (isPlaying) pause();
        else play();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isPlaying]);

  return (
    <div className="player-container">
      <div className="video-stage">
        <iframe
          ref={frameRef}
          id="animation-frame"
          sandbox="allow-scripts"
          width={1280}
          height={720}
        />
      </div>

      <div className="controls">
        <button
          className="btn btn-primary"
          onClick={() => (isPlaying ? pause() : play())}
          aria-label="播放"
        >
          {isPlaying ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <button className="btn" onClick={restart} aria-label="重新开始">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
        </button>

        {animationKind === "svg" && (
          <button className="btn" onClick={() => setShowDialog(true)} aria-label="编辑">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </button>
        )}

        <button
          className="btn btn-export"
          onClick={handleExport}
          disabled={exporting}
          aria-label="导出"
        >
          {exporting ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="12" r="10" opacity="0.25" />
              <path d="M12 2a10 10 0 0 1 10 10" opacity="0.75">
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from="0 12 12"
                  to="360 12 12"
                  dur="1s"
                  repeatCount="indefinite"
                />
              </path>
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          )}
        </button>

        <div className="timeline">
          <span className="time-display">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          <div className="progress-track" onClick={handleProgressClick}>
            <div className="progress-bar" style={{ width: `${(currentTime / duration) * 100}%` }}>
              <div className="progress-handle"></div>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        .player-container {
          width: 100vw;
          height: 100vh;
          display: flex;
          flex-direction: column;
          background: #0a0a0a;
          color: #fff;
        }

        .video-stage {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #000;
          position: relative;
          overflow: hidden;
        }

        #animation-frame {
          border: none;
          background: #fff;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
        }

        .controls {
          height: 80px;
          background: linear-gradient(to top, #111, #1a1a1a);
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 0 24px;
          border-top: 1px solid #333;
        }

        .btn {
          width: 40px;
          height: 40px;
          border: none;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 50%;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
          color: #fff;
        }

        .btn:hover {
          background: rgba(255, 255, 255, 0.2);
          transform: scale(1.05);
        }

        .btn-primary {
          background: #3b82f6;
          width: 48px;
          height: 48px;
        }

        .btn-primary:hover {
          background: #2563eb;
        }

        .btn-export {
          background: #10b981;
        }

        .btn-export:hover:not(:disabled) {
          background: #059669;
        }

        .btn-export:disabled {
          background: #ccc;
          cursor: not-allowed;
        }

        .timeline {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .time-display {
          font-size: 13px;
          font-variant-numeric: tabular-nums;
          color: #999;
          min-width: 100px;
        }

        .progress-track {
          flex: 1;
          height: 6px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 3px;
          position: relative;
          cursor: pointer;
        }

        .progress-bar {
          height: 100%;
          background: #3b82f6;
          border-radius: 3px;
          transition: width 0.1s linear;
          position: relative;
        }

        .progress-handle {
          width: 14px;
          height: 14px;
          background: #fff;
          border-radius: 50%;
          position: absolute;
          right: -7px;
          top: 50%;
          transform: translateY(-50%);
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
          opacity: 0;
          transition: opacity 0.2s;
        }

        .progress-track:hover .progress-handle {
          opacity: 1;
        }

        @media (prefers-reduced-motion: reduce) {
          * {
            transition: none !important;
          }
        }
      `}</style>

      {showDialog && (
        <SVGAnimationDialog sessionId={runId} onClose={() => setShowDialog(false)} />
      )}
    </div>
  );
}
