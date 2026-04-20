const fs = require('fs');
let c = fs.readFileSync('nexus.js', 'utf8');
c = c.replace(
  "const API_KEY = process.env['ANTHROPIC_API_KEY'] || '';",
  "const API_KEY = process.env['ANTHROPIC_API_KEY'] ? process.env['ANTHROPIC_API_KEY'] : '';"
);
fs.writeFileSync('nexus.js', c);
console.log('Corrigido!');