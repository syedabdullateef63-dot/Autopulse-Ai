const app = require('./server.js');
const http = require('http');

const server = http.createServer(app);
server.listen(3002, async () => {
  console.log('Test server running on port 3002');
  
  // Test symptoms endpoint
  try {
    const res = await fetch('http://localhost:3002/api/vehicles/1/symptoms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'engine making unusual noise and mileage decreased' })
    });
    const data = await res.json();
    console.log('Symptoms:', JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('Symptoms error:', e.message);
  }
  
  server.close();
  process.exit(0);
});