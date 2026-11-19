const app = require('./server.js');
const http = require('http');

const server = http.createServer(app);
server.listen(3001, async () => {
  console.log('Test server running on port 3001');
  
  // Test reminders endpoint
  try {
    const res = await fetch('http://localhost:3001/api/vehicles/1/reminders');
    const data = await res.json();
    console.log('Reminders:', JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('Reminders error:', e.message);
  }
  
  // Test report endpoint
  try {
    const res = await fetch('http://localhost:3001/api/vehicles/1/report');
    const data = await res.json();
    console.log('Report:', JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('Report error:', e.message);
  }
  
  server.close();
  process.exit(0);
});