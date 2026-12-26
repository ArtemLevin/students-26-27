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

function inclineModel({ mass, angle, staticCoefficient, kineticCoefficient, traction, initial }) {
  const radians = angle * Math.PI / 180;
  const normal = mass * 10 * Math.cos(radians);
  const parallel = mass * 10 * Math.sin(radians);
  const threshold = staticCoefficient * normal;
  const drive = traction - parallel;
  const resting = initial === 'rest' && Math.abs(drive) <= threshold + 1e-10;
  const slidingUp = initial === 'up' || (initial === 'rest' && drive > 0);
  const friction = resting ? -drive : (slidingUp ? -1 : 1) * kineticCoefficient * normal;
  const acceleration = resting ? 0 : (drive + friction) / mass;

  let explanation = 'Знак ускорения определяется суммой проекций тяги, тяжести и трения на Ox.';
  if (resting) {
    explanation = 'Трения покоя хватает для равновесия сил вдоль склона.';
  } else if (initial === 'rest') {
    explanation = 'Продольная результирующая без трения превышает предел трения покоя. Дальше действует трение скольжения.';
  } else if (slidingUp && Math.abs(acceleration) < 1e-10) {
    explanation = 'Тяга уравновешивает продольную составляющую тяжести и трение. Брусок движется вверх с постоянной скоростью.';
  } else if (slidingUp && acceleration < 0) {
    explanation = 'Брусок движется вверх и замедляется. При остановке понадобится заново проверить равновесие.';
  }
  return {
    radians, normal, parallel, threshold, friction, acceleration, traction,
    regime: resting ? 'Покой' : slidingUp ? 'Скольжение вверх' : 'Скольжение вниз',
    explanation
  };
}

function drawForces(canvas, { radians, friction, traction }) {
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
  if (traction > 1e-10) {
    arrow(x, y, 132 * cos, -132 * sin, 'Fт', color('--traction'));
  }
  arrow(379, 106, 49 * cos, -49 * sin, '+x', color('--muted'));
}

function startLab(canvas) {
  const element = id => document.getElementById(id);
  const mass = element('mass');
  const angle = element('angle');
  const staticCoefficient = element('static-coefficient');
  const kineticCoefficient = element('kinetic-coefficient');
  const traction = element('traction');
  const motion = element('initial-motion');
  const feedback = element('prediction-result');
  const format = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatControl = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const signed = value => (value > .0049 ? '+' : '') + format.format(Math.abs(value) < .005 ? 0 : value);
  let current;

  function update() {
    // Limit the sliding coefficient to the static coefficient for this dry-friction model.
    kineticCoefficient.max = staticCoefficient.value;
    traction.max = String(Number(mass.value) * 20);
    current = inclineModel({
      mass: Number(mass.value),
      angle: Number(angle.value),
      staticCoefficient: Number(staticCoefficient.value),
      kineticCoefficient: Number(kineticCoefficient.value),
      traction: Number(traction.value),
      initial: motion.value
    });
    element('mass-value').textContent = formatControl.format(Number(mass.value)) + ' кг';
    element('angle-value').textContent = formatControl.format(Number(angle.value)) + '°';
    element('static-value').textContent = format.format(Number(staticCoefficient.value));
    element('kinetic-value').textContent = format.format(Number(kineticCoefficient.value));
    element('traction-value').textContent = format.format(current.traction) + ' Н';
    element('traction-result').textContent = format.format(current.traction) + ' Н';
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
    { id: 'preset-up', degrees: 30, staticValue: .65, kineticValue: .2, initial: 'up' },
    { id: 'preset-pull', degrees: 30, staticValue: .65, kineticValue: .2, initial: 'up', balance: true },
    { id: 'preset-task-nine', degrees: Math.atan2(3, 4) * 180 / Math.PI, mass: 5,
      staticValue: .65, kineticValue: .25, force: 60, initial: 'up' }
  ];
  for (const preset of presets) {
    element(preset.id).addEventListener('click', () => {
      mass.value = String(preset.mass ?? 2);
      angle.value = String(preset.degrees);
      staticCoefficient.value = String(preset.staticValue);
      kineticCoefficient.max = staticCoefficient.value;
      kineticCoefficient.value = String(preset.kineticValue);
      motion.value = preset.initial;
      traction.max = String(Number(mass.value) * 20);
      traction.value = String(preset.force ?? 0);
      if (preset.balance) {
        const forces = inclineModel({
          mass: Number(mass.value),
          angle: preset.degrees,
          staticCoefficient: preset.staticValue,
          kineticCoefficient: preset.kineticValue,
          traction: 0,
          initial: preset.initial
        });
        traction.value = String(forces.parallel + preset.kineticValue * forces.normal);
      }
      update();
    });
  }
  for (const control of [mass, angle, staticCoefficient, kineticCoefficient, traction, motion]) {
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
