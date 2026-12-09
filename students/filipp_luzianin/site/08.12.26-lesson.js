'use strict';

const theme = document.querySelector('#theme');
theme.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', String(dark));
  theme.textContent = dark ? 'Светлая тема' : 'Тёмная тема';
});

const diagram = document.querySelector('#diagram');
if (diagram) startLab(diagram);

function inclineModel({ angle, staticCoefficient, kineticCoefficient, initial }) {
  const mass = 2;
  const radians = angle * Math.PI / 180;
  const normal = mass * 10 * Math.cos(radians);
  const parallel = mass * 10 * Math.sin(radians);
  const threshold = staticCoefficient * normal;
  const resting = initial === 'rest' && parallel <= threshold + 1e-10;
  const slidingUp = initial === 'up';
  const friction = resting ? parallel : (slidingUp ? -1 : 1) * kineticCoefficient * normal;
  const acceleration = resting ? 0 : (friction - parallel) / mass;

  return {
    radians, normal, parallel, threshold, friction, acceleration,
    regime: resting ? 'Покой' : slidingUp ? 'Скольжение вверх' : 'Скольжение вниз',
    explanation: resting
      ? 'Трение покоя уравновешивает составляющую силы тяжести вдоль склона.'
      : slidingUp
        ? 'При подъёме тяжесть вдоль склона и трение направлены вниз. При остановке понадобится заново проверить равновесие.'
        : initial === 'rest'
          ? 'Предела трения покоя не хватает. Брусок начинает скользить вниз, и действует трение скольжения.'
          : 'Брусок движется вниз, а трение скольжения направлено вверх. Знак ускорения определяется разностью сил.'
  };
}

function drawForces(canvas, { radians, friction }) {
  const ctx = canvas.getContext('2d');
  const styles = getComputedStyle(document.documentElement);
  const color = key => styles.getPropertyValue(key).trim();
  const width = canvas.width;
  const height = canvas.height;
  const x = 253;
  const y = 205;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  ctx.clearRect(0, 0, width, height);

  ctx.strokeStyle = color('--grid');
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let column = 20; column < width; column += 24) {
    ctx.moveTo(column, 0);
    ctx.lineTo(column, height);
  }
  for (let row = 20; row < height; row += 24) {
    ctx.moveTo(0, row);
    ctx.lineTo(width, row);
  }
  ctx.stroke();

  // The slope passes below the center of the rotated square by its half-height.
  const startX = x + 23 * sin;
  const startY = y + 23 * cos;
  ctx.strokeStyle = color('--muted');
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(startX - 115 * cos, startY + 115 * sin);
  ctx.lineTo(startX + 170 * cos, startY - 170 * sin);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-radians);
  ctx.fillStyle = color('--soft');
  ctx.fillRect(-26, -23, 52, 46);
  ctx.strokeStyle = color('--forest');
  ctx.lineWidth = 2;
  ctx.strokeRect(-26, -23, 52, 46);
  ctx.restore();

  function arrow(originX, originY, dx, dy, label, tint) {
    const endX = originX + dx;
    const endY = originY + dy;
    const head = Math.atan2(dy, dx);
    ctx.strokeStyle = tint;
    ctx.fillStyle = tint;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - 10 * Math.cos(head + .47), endY - 10 * Math.sin(head + .47));
    ctx.lineTo(endX - 10 * Math.cos(head - .47), endY - 10 * Math.sin(head - .47));
    ctx.closePath();
    ctx.fill();
    ctx.font = '650 19px system-ui, sans-serif';
    ctx.textAlign = dx < -2 ? 'right' : 'left';
    ctx.fillText(label, endX + (dx < -2 ? -7 : 7), endY + (dy > 2 ? 18 : -7));
  }

  arrow(x, y, 0, 92, 'mg', color('--ink'));
  arrow(x, y, -80 * sin, -80 * cos, 'N', color('--forest'));
  if (Math.abs(friction) > 1e-10) {
    const direction = Math.sign(friction);
    arrow(x, y, direction * 92 * cos, -direction * 92 * sin, 'Fтр', color('--amber'));
  }
  arrow(379, 106, 49 * cos, -49 * sin, '+x', color('--muted'));
}

function startLab(canvas) {
  const element = id => document.getElementById(id);
  const angle = element('angle');
  const staticCoefficient = element('static-coefficient');
  const kineticCoefficient = element('kinetic-coefficient');
  const motion = element('initial-motion');
  const feedback = element('prediction-result');
  const format = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = value => (value > .0049 ? '+' : '') + format.format(Math.abs(value) < .005 ? 0 : value);
  let current;

  function update() {
    // Limit the sliding coefficient to the static coefficient for this dry-friction model.
    kineticCoefficient.max = staticCoefficient.value;
    current = inclineModel({
      angle: Number(angle.value),
      staticCoefficient: Number(staticCoefficient.value),
      kineticCoefficient: Number(kineticCoefficient.value),
      initial: motion.value
    });
    element('angle-value').textContent = angle.value + '°';
    element('static-value').textContent = format.format(Number(staticCoefficient.value));
    element('kinetic-value').textContent = format.format(Number(kineticCoefficient.value));
    element('regime').textContent = current.regime;
    element('parallel').textContent = format.format(current.parallel) + ' Н';
    element('normal').textContent = format.format(current.normal) + ' Н';
    element('threshold').textContent = format.format(current.threshold) + ' Н';
    element('friction-result').textContent = signed(current.friction) + ' Н';
    element('acceleration').textContent = signed(current.acceleration) + ' м/с²';
    element('explanation').textContent = current.explanation;
    feedback.textContent = '';
    drawForces(canvas, current);
  }

  const presets = [
    { id: 'preset-rest', degrees: 30, staticValue: .65, kineticValue: .2, initial: 'rest' },
    { id: 'preset-slip', degrees: 45, staticValue: .45, kineticValue: .2, initial: 'rest' },
    { id: 'preset-up', degrees: 30, staticValue: .65, kineticValue: .2, initial: 'up' }
  ];
  for (const preset of presets) {
    element(preset.id).addEventListener('click', () => {
      angle.value = String(preset.degrees);
      staticCoefficient.value = String(preset.staticValue);
      kineticCoefficient.max = staticCoefficient.value;
      kineticCoefficient.value = String(preset.kineticValue);
      motion.value = preset.initial;
      update();
    });
  }
  for (const control of [angle, staticCoefficient, kineticCoefficient, motion]) {
    control.addEventListener('input', update);
  }
  element('prediction-choice').addEventListener('change', () => { feedback.textContent = ''; });
  theme.addEventListener('click', () => drawForces(canvas, current));
  element('prediction').addEventListener('submit', event => {
    event.preventDefault();
    const prediction = element('prediction-choice').value;
    if (!prediction) {
      feedback.textContent = 'Сначала выбери направление или нулевое ускорение.';
      return;
    }
    const direction = Math.abs(current.acceleration) < 1e-10 ? 'rest' : current.acceleration > 0 ? 'up' : 'down';
    feedback.textContent = direction === prediction
      ? 'Верно. Знак ускорения согласуется с суммой проекций.'
      : 'Проверь знак суммы проекций вдоль оси Ox.';
  });
  update();
}
