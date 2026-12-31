const { title, zone, twelve, seconds } = window.mac.settings;

const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: zone,
  hour: twelve ? 'numeric' : '2-digit',
  minute: '2-digit',
  second: seconds ? '2-digit' : undefined,
  hour12: twelve,
});
const date = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' });

function show() {
  const now = new Date();
  document.getElementById('time').textContent = time.format(now);
  document.getElementById('date').textContent = date.format(now);
}

document.getElementById('title').textContent = title;
show();
setInterval(show, 1000);
