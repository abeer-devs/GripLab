import { adjusted, LOCATIONS, ADC_MAX } from './study.mjs';

export const SERIES = ['#9b3c52', '#aa612d', '#36766a', '#62609a'];

const hand = new Path2D('M146 282 C144 256 139 243 126 229 C113 215 98 205 87 192 C76 179 65 171 64 160 C63 149 70 141 79 141 C91 141 105 151 115 162 L126 173 C131 178 137 175 138 168 C139 155 131 133 130 119 L121 77 C118 63 121 49 134 45 C146 41 155 49 158 63 L167 110 L171 126 C173 133 178 132 178 123 L176 71 L176 40 C176 25 182 16 194 15 C207 15 215 24 214 40 L213 83 L213 123 C213 130 220 131 222 123 L229 76 L232 55 C234 42 240 35 252 37 C263 39 268 48 265 62 L259 105 L255 137 C254 144 260 147 263 140 L272 105 C275 92 281 82 292 83 C304 84 310 94 307 107 L299 141 C294 160 291 170 291 183 C291 211 282 226 270 239 C260 251 255 263 254 282');
const folds = new Path2D('M126 185 C143 174 164 172 181 177 M135 200 C147 199 158 193 172 185 C178 182 188 180 196 180 M160 215 C179 209 199 192 220 188 C235 185 246 188 257 193 M170 235 C177 223 181 212 181 205 M204 220 C218 225 238 223 250 217 M149 254 C169 251 195 255 210 253 C224 251 240 252 250 254 M153 265 C184 261 228 263 248 265');
const joints = new Path2D('M83 171 Q95 174 105 161 M127 89 Q141 90 153 83 M131 111 Q143 110 157 105 M178 64 Q193 67 211 64 M180 88 Q195 92 210 89 M233 78 Q246 83 261 81 M229 102 Q244 107 258 104 M274 123 Q286 129 302 127 M268 144 Q281 150 297 148');
const heat = [[0, [230, 198, 171]], [.16, [225, 152, 91]], [.38, [176, 59, 64]], [1, [113, 37, 76]]];

function prepare(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const pixelsWide = Math.round(width * ratio);
  const pixelsHigh = Math.round(height * ratio);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function heatColor(value) {
  const level = Math.min(1, Math.max(0, value / ADC_MAX));
  const endIndex = heat.findIndex(([stop]) => stop >= level && stop > 0);
  const [start, dark] = heat[endIndex - 1];
  const [end, light] = heat[endIndex];
  const mix = (level - start) / (end - start);
  return dark.map((part, index) => Math.round(part + (light[index] - part) * mix));
}

export function drawHand(canvas, mapping, readings) {
  const { ctx, width, height } = prepare(canvas);
  const scale = Math.min((width - 17) / 267, (height - 14) / 278);
  ctx.save();
  ctx.translate(width / 2 - scale * 185, height / 2 - scale * 151);
  ctx.scale(scale, scale);
  const skin = ctx.createLinearGradient(110, 40, 265, 263);
  skin.addColorStop(0, '#fdf2e6');
  skin.addColorStop(.49, '#f9e7d8');
  skin.addColorStop(1, '#e6bdab');
  ctx.fillStyle = skin;
  ctx.fill(hand);
  ctx.save();
  ctx.clip(hand);
  const palmLight = ctx.createRadialGradient(192, 183, 5, 192, 183, 80);
  palmLight.addColorStop(0, 'rgba(255,253,248,.75)');
  palmLight.addColorStop(1, 'rgba(255,253,248,0)');
  ctx.fillStyle = palmLight;
  ctx.fillRect(110, 101, 164, 164);
  mapping.forEach((location, index) => {
    const value = readings?.[index];
    if (!value) return;
    const [x, y] = LOCATIONS[location];
    const radius = 16 + Math.sqrt(value / ADC_MAX) * 37;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    const color = heatColor(value).join(',');
    gradient.addColorStop(0, `rgba(${color},.93)`);
    gradient.addColorStop(.46, `rgba(${color},.6)`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  });
  ctx.restore();
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = '#aa7f70';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(hand);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(141,91,74,.37)';
  ctx.stroke(joints);
  ctx.stroke(folds);

  mapping.forEach((location, index) => {
    const [x, y] = LOCATIONS[location];
    const value = readings?.[index] ?? 0;
    if (value >= 15) {
      ctx.beginPath();
      ctx.arc(x, y, 14 + Math.sqrt(value / ADC_MAX) * 9, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${heatColor(value).join(',')},.55)`;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, 11.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fffcf6';
    ctx.strokeStyle = SERIES[index];
    ctx.lineWidth = 1.2;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = SERIES[index];
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`A${index}`, x, y + .5);
  });
  ctx.restore();
}

export function axisMax(value) {
  return [128, 256, 384, 512, 640, 768, 896, 1024].find((limit) => limit >= value * 1.08) ?? 1024;
}

export function drawTrace(canvas, samples, { start, end, limit, zero, rolling }) {
  const { ctx, width, height } = prepare(canvas);
  if (!width || !height) return;
  const plot = { left: 37, top: 14, right: width - 14, bottom: height - 27 };
  const x = (t) => plot.left + (t - start) / (end - start) * (plot.right - plot.left);
  const y = (value) => plot.bottom - value / limit * (plot.bottom - plot.top);
  ctx.font = '11px Consolas, monospace';
  ctx.fillStyle = '#6a5d54';
  ctx.lineWidth = 1;
  for (let index = 0; index <= 4; index++) {
    const value = limit * index / 4;
    const position = y(value);
    ctx.beginPath();
    ctx.moveTo(plot.left, Math.round(position) + .5);
    ctx.lineTo(plot.right, Math.round(position) + .5);
    ctx.strokeStyle = index === 0 ? '#cdbfb1' : '#e9e0d6';
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(value, plot.left - 7, position + 3);
  }
  for (let index = 0; index <= 4; index++) {
    const t = start + (end - start) * index / 4;
    const label = rolling ? (t - end) / 1000 : t / 1000;
    ctx.textAlign = index === 4 ? 'right' : index === 0 ? 'left' : 'center';
    ctx.fillText(`${Number(label.toFixed(2))}s`, x(t), plot.bottom + 18);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.left, plot.top, plot.right - plot.left + 1, plot.bottom - plot.top + 2);
  ctx.clip();
  const visible = samples.filter(({ t }) => t >= start && t <= end).map(({ t, raw }) => ({ t, values: adjusted(raw, zero) }));
  SERIES.forEach((color, index) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.65;
    ctx.lineJoin = 'round';
    let previous = -Infinity;
    for (const sample of visible) {
      const nextX = x(sample.t);
      const nextY = y(sample.values[index]);
      if (sample.t - previous > 400) ctx.moveTo(nextX, nextY);
      else ctx.lineTo(nextX, nextY);
      previous = sample.t;
    }
    ctx.stroke();
    const last = visible.at(-1);
    if (last) {
      ctx.beginPath();
      ctx.arc(x(last.t), y(last.values[index]), 2.6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  });
  ctx.restore();
}
