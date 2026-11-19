const sharp = require('sharp');

async function testLiveOdo() {
  const svg = Buffer.from(`
    <svg width="800" height="400" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#030712"/>
      <rect x="150" y="120" width="500" height="160" rx="16" fill="#1e293b" stroke="#475569" stroke-width="4"/>
      <text x="200" y="170" font-family="monospace" font-size="24" fill="#38bdf8">TOTAL ODO</text>
      <text x="400" y="230" font-family="monospace" font-size="64" font-weight="bold" fill="#4ade80" text-anchor="middle">063412</text>
      <text x="580" y="230" font-family="sans-serif" font-size="28" fill="#38bdf8">km</text>
    </svg>
  `);
  
  const odoBytes = await sharp(svg).jpeg({ quality: 90 }).toBuffer();
  const blob = new Blob([odoBytes], { type: 'image/jpeg' });
  const form = new FormData();
  form.append('odometer_photo', blob, 'odo.jpg');
  
  const start = Date.now();
  const res = await fetch('http://localhost:3000/api/vehicles/read-odometer', {
    method: 'POST',
    body: form
  });
  
  console.log('Status:', res.status, 'Time:', Date.now() - start + 'ms');
  const data = await res.json();
  console.log('Response:', JSON.stringify(data, null, 2));
}

testLiveOdo().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
