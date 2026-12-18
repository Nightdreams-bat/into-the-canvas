/** Accessible DOM markers projected over the canvas by the diorama. */
export function mountHotspots({ container, hotspots = [], diorama, onSelect }) {
  const layer = document.createElement('div');
  layer.className = 'hotspot-layer';
  layer.setAttribute('role', 'group');
  layer.setAttribute('aria-label', 'Painting hotspots');
  const entries = hotspots.map((spot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hotspot';
    button.setAttribute('aria-label', `${spot.label || 'Detail'}: ${spot.who_or_what || ''}`);
    button.dataset.hotspotId = spot.id || '';
    button.innerHTML = '<span class="hotspot-ring" aria-hidden="true"></span><span class="hotspot-label"></span>';
    button.querySelector('.hotspot-label').textContent = spot.label || 'Detail';
    button.addEventListener('click', () => onSelect?.(spot));
    layer.append(button);
    return { spot, button };
  });
  container.append(layer);

  function update() {
    for (const { spot, button } of entries) {
      const p = diorama.project(Number(spot.x), Number(spot.y));
      button.hidden = !p?.visible || !Number.isFinite(p.x) || !Number.isFinite(p.y);
      if (!button.hidden) {
        button.style.left = `${(p.x * 100).toFixed(3)}%`;
        button.style.top = `${(p.y * 100).toFixed(3)}%`;
        button.classList.toggle('label-left', p.x > 0.76);
      }
    }
  }
  update();
  return {
    update,
    setEnabled(ids) {
      layer.hidden = ids?.length === 0;
      for (const { spot, button } of entries) {
        button.disabled = ids !== null && !ids.includes(spot.id);
      }
    },
    highlight(id) {
      for (const { spot, button } of entries) button.classList.toggle('is-highlighted', Boolean(id) && spot.id === id);
    },
  };
}
