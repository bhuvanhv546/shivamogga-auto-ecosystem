import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';

function createBadgeIcon(label, bgColor, textColor = '#ffffff') {
  return L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="
      width: 28px;
      height: 28px;
      border-radius: 9999px;
      background: ${bgColor};
      color: ${textColor};
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 13px;
      border: 2.5px solid #ffffff;
      box-shadow: 0 3px 10px rgba(15,23,42,0.35);
    ">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });
}

function createStandIcon() {
  return L.divIcon({
    className: 'custom-stand-pin',
    html: `<div style="
      width: 14px;
      height: 14px;
      border-radius: 9999px;
      background: #10b981;
      border: 2px solid #ffffff;
      box-shadow: 0 2px 6px rgba(15,23,42,0.3);
    "></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7]
  });
}

function createAutoIcon() {
  return L.divIcon({
    className: 'custom-auto-pin',
    html: `<div style="
      width: 20px;
      height: 20px;
      border-radius: 9999px;
      background: #0284c7;
      border: 2px solid #ffffff;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 800;
      box-shadow: 0 2px 8px rgba(2,132,199,0.45);
    ">A</div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
}

async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=17&addressdetails=1`,
      { headers: { Accept: 'application/json' } }
    );
    const data = await res.json();
    if (data?.display_name) {
      return data.display_name.split(',').slice(0, 3).join(', ').trim();
    }
  } catch {
    // fallback below
  }
  return `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
}

export default function MapView({
  stands = [],
  drivers = [],
  pickup = null,
  drop = null,
  routeCoords = [],
  onPickupChange,
  onDropChange
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const routeLayerRef = useRef(null);
  const pickupMarkerRef = useRef(null);
  const dropMarkerRef = useRef(null);

  const onPickupChangeRef = useRef(onPickupChange);
  const onDropChangeRef = useRef(onDropChange);

  useEffect(() => {
    onPickupChangeRef.current = onPickupChange;
  }, [onPickupChange]);

  useEffect(() => {
    onDropChangeRef.current = onDropChange;
  }, [onDropChange]);

  const [locating, setLocating] = useState(false);

  // Initialize Leaflet Map once with ResizeObserver
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.9325, 75.5681],
      zoom: 13,
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);

    // Helper to build the interactive Pickup / Drop chooser popup
    const openChoicePopup = async (lat, lng) => {
      const wrap = document.createElement('div');
      wrap.style.minWidth = '190px';
      wrap.style.fontFamily = 'system-ui, sans-serif';

      const title = document.createElement('div');
      title.style.fontSize = '12px';
      title.style.fontWeight = '700';
      title.style.color = '#0f172a';
      title.style.marginBottom = '8px';
      title.textContent = 'Fetching place name...';

      const btnRow = document.createElement('div');
      btnRow.style.display = 'flex';
      btnRow.style.gap = '6px';

      const pickupBtn = document.createElement('button');
      pickupBtn.type = 'button';
      pickupBtn.textContent = 'Pickup (P)';
      pickupBtn.style.flex = '1';
      pickupBtn.style.padding = '6px 8px';
      pickupBtn.style.borderRadius = '8px';
      pickupBtn.style.border = 'none';
      pickupBtn.style.background = '#059669';
      pickupBtn.style.color = '#ffffff';
      pickupBtn.style.fontSize = '12px';
      pickupBtn.style.fontWeight = '700';
      pickupBtn.style.cursor = 'pointer';

      const dropBtn = document.createElement('button');
      dropBtn.type = 'button';
      dropBtn.textContent = 'Drop (D)';
      dropBtn.style.flex = '1';
      dropBtn.style.padding = '6px 8px';
      dropBtn.style.borderRadius = '8px';
      dropBtn.style.border = 'none';
      dropBtn.style.background = '#dc2626';
      dropBtn.style.color = '#ffffff';
      dropBtn.style.fontSize = '12px';
      dropBtn.style.fontWeight = '700';
      dropBtn.style.cursor = 'pointer';

      btnRow.appendChild(pickupBtn);
      btnRow.appendChild(dropBtn);
      wrap.appendChild(title);
      wrap.appendChild(btnRow);

      const popup = L.popup({ closeButton: true, offset: [0, -4] })
        .setLatLng([lat, lng])
        .setContent(wrap)
        .openOn(map);

      let resolvedName = null;

      const handlePick = (type) => {
        const setter = type === 'pickup' ? onPickupChangeRef.current : onDropChangeRef.current;
        if (!setter) return;
        const id = `pin-${Date.now()}`;
        const nameToUse = resolvedName || `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        setter({ id, name: nameToUse, lat, lng });
        map.closePopup(popup);
      };

      pickupBtn.onclick = (ev) => {
        ev.stopPropagation();
        handlePick('pickup');
      };

      dropBtn.onclick = (ev) => {
        ev.stopPropagation();
        handlePick('drop');
      };

      resolvedName = await reverseGeocode(lat, lng);
      title.textContent = resolvedName;
    };

    map.on('click', (e) => {
      openChoicePopup(e.latlng.lat, e.latlng.lng);
    });

    // Ensure tiles recalculate cleanly after CSS/3D card animations
    const t1 = setTimeout(() => map.invalidateSize(), 200);
    const t2 = setTimeout(() => map.invalidateSize(), 600);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    mapRef.current = map;

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render Stands & Verified Autos
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    stands.forEach((s) => {
      if (s.lat == null || s.lng == null) return;
      L.marker([s.lat, s.lng], { icon: createStandIcon() })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong>${s.name}</strong><br/>
            <span>Prepaid Auto Stand (${s.code || 'KA-14'})</span>
          </div>`
        )
        .addTo(group);
    });

    drivers.forEach((d) => {
      if (d.lat == null || d.lng == null) return;
      L.marker([d.lat, d.lng], { icon: createAutoIcon() })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong>${d.name}</strong> ✓<br/>
            <span>${d.vehicleNo || 'KA-14'} • Badge: ${d.badgeNo || 'Verified'}</span>
          </div>`
        )
        .addTo(group);
    });
  }, [stands, drivers]);

  // Render Draggable Pickup (P) & Drop (D) Markers with Reverse Geocoding
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickupMarkerRef.current) {
      map.removeLayer(pickupMarkerRef.current);
      pickupMarkerRef.current = null;
    }
    if (pickup?.lat != null && pickup?.lng != null) {
      const marker = L.marker([pickup.lat, pickup.lng], {
        icon: createBadgeIcon('P', '#059669'),
        draggable: true
      })
        .bindPopup(`<b>Pickup:</b> ${pickup.name}`)
        .addTo(map);

      marker.on('dragend', async (e) => {
        const { lat, lng } = e.target.getLatLng();
        if (!onPickupChangeRef.current) return;
        const id = pickup.id || 'pickup-pin';
        onPickupChangeRef.current({ id, name: 'Fetching place name...', lat, lng });
        const placeName = await reverseGeocode(lat, lng);
        onPickupChangeRef.current({ id, name: placeName, lat, lng });
      });
      pickupMarkerRef.current = marker;
    }

    if (dropMarkerRef.current) {
      map.removeLayer(dropMarkerRef.current);
      dropMarkerRef.current = null;
    }
    if (drop?.lat != null && drop?.lng != null) {
      const marker = L.marker([drop.lat, drop.lng], {
        icon: createBadgeIcon('D', '#dc2626'),
        draggable: true
      })
        .bindPopup(`<b>Drop:</b> ${drop.name}`)
        .addTo(map);

      marker.on('dragend', async (e) => {
        const { lat, lng } = e.target.getLatLng();
        if (!onDropChangeRef.current) return;
        const id = drop.id || 'drop-pin';
        onDropChangeRef.current({ id, name: 'Fetching place name...', lat, lng });
        const placeName = await reverseGeocode(lat, lng);
        onDropChangeRef.current({ id, name: placeName, lat, lng });
      });
      dropMarkerRef.current = marker;
    }
  }, [pickup?.lat, pickup?.lng, pickup?.name, drop?.lat, drop?.lng, drop?.name]);

  // Render Route Polyline & Fit Bounds
  useEffect(() => {
    const map = mapRef.current;
    const routeGroup = routeLayerRef.current;
    if (!map || !routeGroup) return;

    routeGroup.clearLayers();

    if (Array.isArray(routeCoords) && routeCoords.length > 1) {
      const line = L.polyline(routeCoords, {
        color: '#0284c7',
        weight: 5,
        opacity: 0.85
      }).addTo(routeGroup);
      map.fitBounds(line.getBounds(), { padding: [40, 40] });
    } else if (pickup?.lat != null && drop?.lat != null) {
      const bounds = L.latLngBounds(
        [pickup.lat, pickup.lng],
        [drop.lat, drop.lng]
      );
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
    }
  }, [routeCoords, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng]);

  const handleLocateMe = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        mapRef.current.setView([latitude, longitude], 15);
        if (onPickupChangeRef.current) {
          onPickupChangeRef.current({
            id: 'gps-pickup',
            name: 'Fetching place name...',
            lat: latitude,
            lng: longitude
          });
          const placeName = await reverseGeocode(latitude, longitude);
          onPickupChangeRef.current({
            id: 'gps-pickup',
            name: placeName,
            lat: latitude,
            lng: longitude
          });
        }
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="relative w-full h-[380px] sm:h-[430px] rounded-2xl overflow-hidden border border-slate-200 shadow-inner bg-slate-100">
        <div ref={containerRef} className="w-full h-full z-0" />

        <div className="absolute top-3 left-14 z-[400]">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 shadow text-xs font-bold text-slate-800 disabled:opacity-60"
          >
            <LocateFixed size={14} className="text-sky-600" />
            {locating ? 'Locating...' : 'Locate Me'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            {stands.length} Prepaid Stands
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" />
            {drivers.length} Verified Autos
          </span>
        </div>
        <span>Click any place on the map to choose Pickup (P) or Drop (D)</span>
      </div>
    </div>
  );
}
