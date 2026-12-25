// --- 1. Tło z animowanymi gwiazdami i konstelacjami ---
const canvas = document.getElementById('bg-canvas');
const ctx = canvas.getContext('2d');

let width, height;
const stars = [];
const STAR_COUNT = 75;

function resizeCanvas() {
  width = canvas.width = window.innerWidth;
  height = canvas.height = window.innerHeight;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

for (let i = 0; i < STAR_COUNT; i++) {
  stars.push({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() * 1.6 + 0.4,
    vx: (Math.random() - 0.5) * 0.25,
    vy: (Math.random() - 0.5) * 0.25,
  });
}

function drawStars() {
  ctx.clearRect(0, 0, width, height);

  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    s.x += s.vx;
    s.y += s.vy;

    if (s.x < 0 || s.x > width) s.vx *= -1;
    if (s.y < 0 || s.y > height) s.vy *= -1;

    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 225, 255, 0.75)';
    ctx.fill();

    // Linie konstelacji
    for (let j = i + 1; j < stars.length; j++) {
      const s2 = stars[j];
      const dx = s.x - s2.x;
      const dy = s.y - s2.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < 115) {
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.strokeStyle = `rgba(124, 131, 253, ${0.18 * (1 - dist / 115)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
  }

  requestAnimationFrame(drawStars);
}

drawStars();

// --- 2. Odliczanie do premiery ---
const targetDate = new Date();
targetDate.setDate(targetDate.getDate() + undefined);

function updateCountdown() {
  const now = new Date().getTime();
  const distance = targetDate.getTime() - now;

  if (distance <= 0) {
    document.getElementById('days').textContent = '00';
    document.getElementById('hours').textContent = '00';
    document.getElementById('minutes').textContent = '00';
    document.getElementById('seconds').textContent = '00';
    return;
  }

  const days = Math.floor(distance / (1000 * 60 * 60 * 24));
  const hours = Math.floor((distance / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((distance / (1000 * 60)) % 60);
  const seconds = Math.floor((distance / 1000) % 60);

  document.getElementById('days').textContent = String(days).padStart(2, '0');
  document.getElementById('hours').textContent = String(hours).padStart(2, '0');
  document.getElementById('minutes').textContent = String(minutes).padStart(2, '0');
  document.getElementById('seconds').textContent = String(seconds).padStart(2, '0');
}

updateCountdown();
setInterval(updateCountdown, 1000); 

// --- 3. Obsługa formularza powiadomień ---
const form = document.getElementById('notify-form');
const emailInput = document.getElementById('email-input');
const formMsg = document.getElementById('form-msg');

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = emailInput.value.trim();
  if (email) {
    formMsg.textContent = `Dzięki! Powiadomimy Cię na adres: ${email}`;
    emailInput.value = '';
  }
});