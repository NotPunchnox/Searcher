"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

/**
 * OpenStreetMap map with one marker per point.
 * @param {{ points: { lat: number, lon: number, title: string, lines?: string[] }[],
 *           height?: number }} props
 */
export default function MapView({ points, height = 420 }) {
  const el = useRef(null);
  const map = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Leaflet touches `window` on import: load it only in the browser.
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      if (!map.current) {
        map.current = L.map(el.current, { worldCopyJump: true }).setView([46.6, 2.4], 5);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 18,
          attribution: "&copy; contributeurs OpenStreetMap",
        }).addTo(map.current);
      }
      const m = map.current;
      m.eachLayer((layer) => {
        if (layer instanceof L.CircleMarker) m.removeLayer(layer);
      });
      const valid = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
      for (const p of valid) {
        const popup = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = p.title;
        popup.appendChild(strong);
        for (const line of p.lines || []) {
          const div = document.createElement("div");
          div.textContent = line;
          popup.appendChild(div);
        }
        L.circleMarker([p.lat, p.lon], {
          radius: 8,
          color: "#89b4fa",
          weight: 2,
          fillColor: "#89b4fa",
          fillOpacity: 0.6,
        })
          .bindPopup(popup)
          .addTo(m);
      }
      if (valid.length === 1) m.setView([valid[0].lat, valid[0].lon], 11);
      else if (valid.length > 1) {
        m.fitBounds(L.latLngBounds(valid.map((p) => [p.lat, p.lon])), { padding: [30, 30] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [points]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    []
  );

  return <div ref={el} className="map-view" style={{ height }} />;
}
