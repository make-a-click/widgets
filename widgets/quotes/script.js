const { first, second, third, pause } = window.mac.settings;
const quotes = [first, second, third].filter((text) => text.trim());
const box = document.getElementById('quote');
let current = 0;

box.textContent = quotes[0] || '';

if (quotes.length > 1) {
  setInterval(() => {
    box.classList.add('away');
    setTimeout(() => {
      current = (current + 1) % quotes.length;
      box.textContent = quotes[current];
      box.classList.remove('away');
    }, 400);
  }, pause * 1000);
}
