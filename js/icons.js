// 2D drawing helpers shared by banners (sprites) and the HUD unit cards.

export function drawFlag(ctx, faction, x, y, w, h) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (faction === 'france') {
    ctx.fillStyle = '#21409a'; ctx.fillRect(x, y, w / 3 + 1, h);
    ctx.fillStyle = '#f4f4f0'; ctx.fillRect(x + w / 3, y, w / 3 + 1, h);
    ctx.fillStyle = '#d02c2c'; ctx.fillRect(x + 2 * w / 3, y, w / 3 + 1, h);
  } else if (faction === 'britain') {
    ctx.fillStyle = '#1b2f7a'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = h * 0.2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.moveTo(x + w, y); ctx.lineTo(x, y + h); ctx.stroke();
    ctx.strokeStyle = '#c8202c'; ctx.lineWidth = h * 0.07;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.moveTo(x + w, y); ctx.lineTo(x, y + h); ctx.stroke();
    ctx.fillStyle = '#f4f4f0'; ctx.fillRect(x + w / 2 - h * 0.17, y, h * 0.34, h); ctx.fillRect(x, y + h / 2 - h * 0.17, w, h * 0.34);
    ctx.fillStyle = '#c8202c'; ctx.fillRect(x + w / 2 - h * 0.1, y, h * 0.2, h); ctx.fillRect(x, y + h / 2 - h * 0.1, w, h * 0.2);
  } else {
    ctx.fillStyle = '#f2f2f2'; ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

// Map-style unit symbols: infantry = crossed lines, cavalry = one diagonal, artillery = dot.
export function drawUnitIcon(ctx, icon, x, y, w, h, fg, bg) {
  ctx.save();
  ctx.fillStyle = bg || '#f3ead2'; ctx.strokeStyle = fg || '#1c1a16';
  ctx.lineWidth = Math.max(1.5, h * 0.09); ctx.lineJoin = 'round';
  ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
  ctx.beginPath();
  const elite = icon === 'guard' || icon === 'hcav';
  if (icon === 'inf' || icon === 'guard' || icon === 'light') {
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.moveTo(x + w, y); ctx.lineTo(x, y + h); ctx.stroke();
    if (icon === 'light') { ctx.fillStyle = bg || '#f3ead2'; ctx.fillRect(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4); ctx.strokeRect(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4); }
  } else if (icon === 'cav' || icon === 'hcav') {
    ctx.moveTo(x, y + h); ctx.lineTo(x + w, y); ctx.stroke();
  } else if (icon === 'art') {
    ctx.fillStyle = fg || '#1c1a16'; ctx.arc(x + w / 2, y + h / 2, h * 0.22, 0, 6.3); ctx.fill();
  } else if (icon === 'gen') {
    ctx.fillStyle = fg || '#1c1a16';
    const cx = x + w / 2, cy = y + h / 2, R = h * 0.4, r = h * 0.17;
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
    ctx.closePath(); ctx.fill();
  }
  if (elite) { ctx.fillStyle = fg || '#1c1a16'; ctx.fillRect(x, y, w, h * 0.2); }
  ctx.restore();
}
