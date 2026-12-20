"use client";

import { useRef, useEffect } from "react";

const COLORS = {
  seed: "#cdd6f4",
  email: "#a6e3a1",
  username: "#a6e3a1",
  domain: "#f9e2af",
  ip: "#f9e2af",
  phone: "#a6e3a1",
  name: "#94e2d5",
  account: "#a6e3a1",
  host: "#f9e2af",
  org: "#fab387",
  breach: "#f38ba8",
  ref: "#cba6f7",
  variant: "#89b4fa",
};

const color = (t) => COLORS[t] || COLORS.ref;
const radius = (n) => (n.root ? 16 : n.id.startsWith("entity:") ? 12 : 7);

export default function Graph({ graph, onSelect, selectedId }) {
  const canvasRef = useRef(null);
  const sim = useRef({
    nodes: [],
    edges: [],
    t: { x: 0, y: 0, k: 1 },
    drag: null,
    pan: null,
    down: null,
    hover: null,
  });

  // Build simulation nodes when the graph data changes.
  useEffect(() => {
    const s = sim.current;
    const prev = new Map(s.nodes.map((n) => [n.id, n]));
    s.nodes = graph.nodes.map((n, i) => {
      const p = prev.get(n.id);
      const angle = (i / Math.max(graph.nodes.length, 1)) * Math.PI * 2;
      return {
        ...n,
        x: p ? p.x : Math.cos(angle) * 180 + (Math.random() - 0.5) * 40,
        y: p ? p.y : Math.sin(angle) * 180 + (Math.random() - 0.5) * 40,
        vx: 0,
        vy: 0,
      };
    });
    s.edges = graph.edges;
  }, [graph]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let raf;

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    function tick() {
      const s = sim.current;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const nodes = s.nodes;
      const byId = new Map(nodes.map((n) => [n.id, n]));

      // Repulsion (O(n^2); fine for < ~120 nodes).
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let d2 = dx * dx + dy * dy || 0.01;
          const f = 2600 / d2;
          const d = Math.sqrt(d2);
          const ux = dx / d;
          const uy = dy / d;
          a.vx += ux * f;
          a.vy += uy * f;
          b.vx -= ux * f;
          b.vy -= uy * f;
        }
      }
      // Springs on edges.
      for (const e of s.edges) {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const target = 90;
        const f = (d - target) * 0.012;
        const ux = dx / d;
        const uy = dy / d;
        a.vx += ux * f;
        a.vy += uy * f;
        b.vx -= ux * f;
        b.vy -= uy * f;
      }
      // Gravity toward centre (in world coords: 0,0) + integrate.
      for (const n of nodes) {
        n.vx += -n.x * 0.004;
        n.vy += -n.y * 0.004;
        if (s.drag && s.drag.id === n.id) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x += n.vx;
        n.y += n.vy;
      }

      // Render.
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.save();
      ctx.translate(cx + s.t.x, cy + s.t.y);
      ctx.scale(s.t.k, s.t.k);

      ctx.lineWidth = 1;
      for (const e of s.edges) {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        if (!a || !b) continue;
        ctx.strokeStyle =
          e.label === "variant"
            ? "#89b4fa88"
            : e.label === "pivot"
            ? "#a6e3a166"
            : "#45475a";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      for (const n of nodes) {
        const r = radius(n);
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = color(n.type);
        ctx.fill();
        if (n.id === selectedId || n.id === s.hover) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = "#cdd6f4";
          ctx.stroke();
        }
        // Label
        ctx.fillStyle = "#bac2de";
        ctx.font = `${n.root ? 13 : 11}px ui-monospace, monospace`;
        ctx.textAlign = "center";
        const label = n.label.length > 22 ? n.label.slice(0, 21) + "…" : n.label;
        ctx.fillText(label, n.x, n.y + r + 12);
      }
      ctx.restore();
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    // Interaction.
    const toWorld = (clientX, clientY) => {
      const s = sim.current;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      return {
        x: (clientX - rect.left - cx - s.t.x) / s.t.k,
        y: (clientY - rect.top - cy - s.t.y) / s.t.k,
      };
    };
    const nodeAt = (clientX, clientY) => {
      const w = toWorld(clientX, clientY);
      const s = sim.current;
      for (let i = s.nodes.length - 1; i >= 0; i--) {
        const n = s.nodes[i];
        const r = radius(n) + 4;
        if ((n.x - w.x) ** 2 + (n.y - w.y) ** 2 <= r * r) return n;
      }
      return null;
    };

    const onDown = (ev) => {
      const s = sim.current;
      const n = nodeAt(ev.clientX, ev.clientY);
      s.down = { x: ev.clientX, y: ev.clientY, moved: false, node: n };
      if (n) s.drag = n;
      else s.pan = { x: ev.clientX - s.t.x, y: ev.clientY - s.t.y };
    };
    const onMove = (ev) => {
      const s = sim.current;
      if (s.down) {
        const dd = Math.abs(ev.clientX - s.down.x) + Math.abs(ev.clientY - s.down.y);
        if (dd > 3) s.down.moved = true;
      }
      if (s.drag) {
        const w = toWorld(ev.clientX, ev.clientY);
        s.drag.x = w.x;
        s.drag.y = w.y;
      } else if (s.pan) {
        s.t.x = ev.clientX - s.pan.x;
        s.t.y = ev.clientY - s.pan.y;
      } else {
        const n = nodeAt(ev.clientX, ev.clientY);
        s.hover = n ? n.id : null;
        canvas.style.cursor = n ? "pointer" : "grab";
      }
    };
    const onUp = () => {
      const s = sim.current;
      if (s.down && !s.down.moved && s.down.node) {
        onSelect && onSelect(s.down.node);
      }
      s.drag = null;
      s.pan = null;
      s.down = null;
    };
    const onWheel = (ev) => {
      ev.preventDefault();
      const s = sim.current;
      const factor = ev.deltaY < 0 ? 1.1 : 0.9;
      s.t.k = Math.min(3, Math.max(0.25, s.t.k * factor));
    };

    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [onSelect, selectedId]);

  return <canvas ref={canvasRef} className="graph-canvas" />;
}
