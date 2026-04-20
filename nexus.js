'use strict';

const os        = require('os');
const fs        = require('fs');
const path      = require('path');
const http      = require('http');
const https     = require('https');
const { exec }  = require('child_process');
const WebSocket = require('ws');

// ── Módulos opcionais ─────────────────────────────────────────────────────────
let Anthropic = null;
try { Anthropic = require('@anthropic-ai/sdk'); } catch(_) {}

let say = null;
try { say = require('say'); } catch(_) {}

// ── API Key (compatível com Node 25) ──────────────────────────────────────────
const env     = process.env;
const API_KEY = env['ANTHROPIC_API_KEY'] ? String(env['ANTHROPIC_API_KEY']) : '';

// ── Configuração ──────────────────────────────────────────────────────────────
const CONFIG = {
  apiKey:     API_KEY,
  wsPort:     8765,
  httpPort:   8080,
  language:   'pt-BR',
  maxResults: 5,
  homeDir:    os.homedir(),
};

// ── Cliente Anthropic ─────────────────────────────────────────────────────────
const nexusAI = (Anthropic && CONFIG.apiKey)
  ? new Anthropic({ apiKey: CONFIG.apiKey })
  : null;

const SYSTEM_PROMPT = [
  'Você é N.E.X.U.S. (Networked Executive Universal System), assistente de IA pessoal avançado.',
  'Seja direto, preciso e levemente formal.',
  'Responda SEMPRE em português do Brasil.',
  'Quando apresentar resultados de pesquisa, resuma de forma natural sem listar URLs.',
  'Mantenha respostas concisas (máximo 3-4 frases quando possível).',
].join('\n');

// ── Histórico ─────────────────────────────────────────────────────────────────
let chatHistory = [];

// ── Voz (TTS) ─────────────────────────────────────────────────────────────────
const Voice = {
  speak(text, onEnd) {
    console.log('[NEXUS] ' + text);
    if (!say) { if (onEnd) onEnd(); return; }
    try {
      say.speak(text, null, 1.0, function(err) {
        if (err) console.error('[TTS] ' + err.message);
        if (onEnd) onEnd();
      });
    } catch(e) {
      console.error('[TTS] ' + e.message);
      if (onEnd) onEnd();
    }
  }
};

// ── Pesquisa Web ──────────────────────────────────────────────────────────────
const WebSearch = {
  search: function(query) {
    return new Promise(function(resolve) {
      const encoded = encodeURIComponent(query);
      const options = {
        hostname: 'html.duckduckgo.com',
        path: '/html/?q=' + encoded,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      };
      let data = '';
      const req = https.request(options, function(res) {
        res.on('data', function(chunk) { data += chunk; });
        res.on('end', function() {
          try {
            const results  = [];
            const titleRe  = /class="result__title"[^>]*>[\s\S]*?>([\s\S]*?)<\/a>/g;
            const snipRe   = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
            const titles   = [];
            const snippets = [];
            let m;
            while ((m = titleRe.exec(data)) !== null)
              titles.push(m[1].replace(/<[^>]+>/g, '').trim());
            while ((m = snipRe.exec(data)) !== null)
              snippets.push(m[1].replace(/<[^>]+>/g, '').trim());
            const count = Math.min(CONFIG.maxResults, titles.length, snippets.length);
            for (let i = 0; i < count; i++) {
              if (titles[i] || snippets[i])
                results.push('• ' + titles[i] + ': ' + snippets[i]);
            }
            resolve(results.length ? results.join('\n') : 'Nenhum resultado encontrado.');
          } catch(e) { resolve('Erro ao processar: ' + e.message); }
        });
      });
      req.on('error', function(e) { resolve('Erro de rede: ' + e.message); });
      req.setTimeout(10000, function() { req.destroy(); resolve('Timeout na pesquisa.'); });
      req.end();
    });
  }
};

// ── Sistema de Arquivos ───────────────────────────────────────────────────────
const FileSystem = {
  listDir: function(dirPath) {
    dirPath = dirPath || CONFIG.homeDir;
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      const dirs    = entries.filter(function(e) { return e.isDirectory(); }).map(function(e) { return e.name; });
      const files   = entries.filter(function(e) { return e.isFile(); }).map(function(e) { return e.name; });
      return 'Pasta: ' + dirPath +
             '\nSubpastas (' + dirs.length + '): ' + dirs.slice(0,20).join(', ') +
             '\nArquivos (' + files.length + '): ' + files.slice(0,20).join(', ');
    } catch(e) { return 'Erro: ' + e.message; }
  },

  findFiles: function(pattern, basePath) {
    basePath = basePath || CONFIG.homeDir;
    const results = [];
    function walk(dir, depth) {
      if (depth > 4 || results.length > 20) return;
      try {
        fs.readdirSync(dir, { withFileTypes: true }).forEach(function(e) {
          const full = path.join(dir, e.name);
          if (e.isFile() && e.name.toLowerCase().includes(pattern.toLowerCase()))
            results.push(full);
          else if (e.isDirectory() && !e.name.startsWith('.'))
            walk(full, depth + 1);
        });
      } catch(_) {}
    }
    walk(basePath, 0);
    return results.length
      ? 'Encontrados ' + results.length + ':\n' + results.join('\n')
      : 'Nenhum arquivo com "' + pattern + '"';
  },

  readFile: function(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      return content.length > 5000 ? content.slice(0, 5000) + '\n[truncado]' : content;
    } catch(e) { return 'Erro ao ler: ' + e.message; }
  },

  diskInfo: function() {
    return new Promise(function(resolve) {
      exec('wmic logicaldisk get size,freespace,caption', function(err, out) {
        if (err) { resolve('Disco indisponível.'); return; }
        const lines = out.trim().split('\n').slice(1).filter(Boolean);
        const info  = lines.map(function(l) {
          const p = l.trim().split(/\s+/);
          if (p.length >= 3)
            return p[0] + ': Total ' + (parseInt(p[2])/1e9).toFixed(1) + 'GB | Livre ' + (parseInt(p[1])/1e9).toFixed(1) + 'GB';
          return null;
        }).filter(Boolean);
        resolve(info.join('\n') || 'Sem dados de disco.');
      });
    });
  },

  sysInfo: function() {
    const cpu = os.cpus();
    return [
      'OS: '         + os.type() + ' ' + os.release(),
      'CPU: '        + (cpu[0] ? cpu[0].model : 'N/A'),
      'Nucleos: '    + cpu.length,
      'RAM Total: '  + (os.totalmem()/1e9).toFixed(1) + ' GB',
      'RAM Livre: '  + (os.freemem()/1e9).toFixed(1) + ' GB',
      'Hostname: '   + os.hostname(),
      'Usuario: '    + os.userInfo().username,
      'Node.js: '    + process.version,
      'Hora: '       + new Date().toLocaleString('pt-BR'),
    ].join('\n');
  }
};

// ── Detecção de intenção ──────────────────────────────────────────────────────
function detectIntent(text) {
  const t = text.toLowerCase();
  if (/pesquis|busca|procura|o que|como funciona|me fale|noticia/.test(t)) {
    let q = text;
    const prefixes = ['pesquise sobre','pesquisa sobre','pesquise','busque','procure','me fale sobre'];
    for (let i = 0; i < prefixes.length; i++) {
      if (t.includes(prefixes[i])) {
        q = text.slice(t.indexOf(prefixes[i]) + prefixes[i].length).trim();
        break;
      }
    }
    return { intent: 'search', payload: q };
  }
  if (/list|listar|mostrar arquivo|ver arquivo/.test(t)) return { intent: 'list_dir',  payload: text };
  if (/encontr|buscar arquivo|procurar arquivo/.test(t)) return { intent: 'find_file', payload: text };
  if (/info.*sistema|disco|espaco|memoria|ram/.test(t))  return { intent: 'sys_info',  payload: text };
  if (/leia|ler arquivo|abrir arquivo/.test(t))          return { intent: 'read_file', payload: text };
  if (/que hora|horas|data|hoje/.test(t))                return { intent: 'datetime',  payload: text };
  return { intent: 'chat', payload: text };
}

// ── Processamento principal (renomeado para evitar conflito com process do Node) ──
async function handleInput(userInput, broadcast) {
  if (!userInput.trim()) return '';

  const { intent, payload } = detectIntent(userInput);
  let context = '';

  if (intent === 'search') {
    broadcast({ type: 'status', msg: 'Pesquisando na web...' });
    context = '[Resultados para "' + payload + '"]:\n' + await WebSearch.search(payload);

  } else if (intent === 'list_dir') {
    context = FileSystem.listDir();

  } else if (intent === 'find_file') {
    const parts = userInput.toLowerCase().split('arquivo');
    const pat   = parts.length > 1 ? parts[parts.length-1].trim().split(/\s+/)[0] : '';
    context = FileSystem.findFiles(pat || '');

  } else if (intent === 'sys_info') {
    context = FileSystem.sysInfo() + '\n' + await FileSystem.diskInfo();

  } else if (intent === 'read_file') {
    const words = userInput.split(/\s+/);
    let found = '';
    for (let i = 0; i < words.length; i++) {
      try { if (fs.statSync(words[i]).isFile()) { found = words[i]; break; } } catch(_) {}
    }
    context = found ? FileSystem.readFile(found) : 'Informe o caminho completo do arquivo.';

  } else if (intent === 'datetime') {
    const n = new Date();
    return 'Sao ' +
      n.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
      ' do dia ' +
      n.toLocaleDateString('pt-BR', { weekday:'long', day:'numeric', month:'long', year:'numeric' }) + '.';
  }

  // ── Chama Claude ──
  if (nexusAI) {
    const msgs = chatHistory.slice(-10).concat([{
      role: 'user',
      content: context ? userInput + '\n\nContexto:\n' + context : userInput
    }]);
    try {
      const resp = await nexusAI.messages.create({
        model:      'claude-sonnet-4-20250514',
        max_tokens: 512,
        system:     SYSTEM_PROMPT,
        messages:   msgs,
      });
      const answer = resp.content[0].text;
      chatHistory.push({ role: 'user',      content: userInput });
      chatHistory.push({ role: 'assistant', content: answer });
      return answer;
    } catch(e) { console.error('[AI] ' + e.message); }
  }

  return context || 'N.E.X.U.S. nao conseguiu processar. Verifique a chave da API.';
}

// ── WebSocket ─────────────────────────────────────────────────────────────────
function startWebSocket() {
  const wss = new WebSocket.Server({ port: CONFIG.wsPort });
  console.log('[WS] WebSocket na porta ' + CONFIG.wsPort);

  function broadcast(data) {
    const msg = JSON.stringify(data);
    wss.clients.forEach(function(client) {
      if (client.readyState === WebSocket.OPEN)
        client.send(msg, function(err) { if (err) console.warn('[WS] ' + err.message); });
    });
  }

  wss.on('connection', function(ws) {
    console.log('[WS] Cliente conectado');
    ws.on('message', async function(raw) {
      let data;
      try { data = JSON.parse(raw); } catch(_) { return; }
      if (data.type === 'text') {
        const answer = await handleInput(data.text, broadcast);
        broadcast({ type: 'response', text: answer, speaking: true });
        Voice.speak(answer, function() { broadcast({ type: 'speaking', speaking: false }); });
      }
    });
    ws.on('error', function(e) { console.warn('[WS] ' + e.message); });
  });

  return broadcast;
}

// ── Servidor HTTP ─────────────────────────────────────────────────────────────
function startHTTP() {
  const server = http.createServer(function(req, res) {
    const urlPath = (req.url === '/') ? '/nexus_ui.html' : req.url;
    const file    = path.join(__dirname, urlPath);
    const mime    = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    fs.readFile(file, function(err, data) {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'text/plain' });
      res.end(data);
    });
  });
  server.listen(CONFIG.httpPort, function() {
    console.log('[HTTP] http://localhost:' + CONFIG.httpPort);
  });
}

// ── CLI ───────────────────────────────────────────────────────────────────────
function runCLI(broadcast) {
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  console.log('\n' + '='.repeat(55));
  console.log('  N.E.X.U.S. — Networked Executive Universal System');
  console.log('  Digite "sair" para encerrar');
  console.log('='.repeat(55) + '\n');

  Voice.speak('N.E.X.U.S. online. Pronto para servir.');

  function prompt() {
    rl.question('Voce: ', async function(input) {
      input = input.trim();
      if (!input) { prompt(); return; }
      if (input.toLowerCase() === 'sair' || input.toLowerCase() === 'exit') {
        Voice.speak('Encerrando N.E.X.U.S. Ate logo.');
        setTimeout(function() { process.exit(0); }, 2000);
        rl.close();
        return;
      }
      const answer = await handleInput(input, broadcast);
      console.log('\nN.E.X.U.S.: ' + answer + '\n');
      Voice.speak(answer, prompt);
    });
  }
  prompt();
}

// ── Inicialização ─────────────────────────────────────────────────────────────
async function main() {
  console.log('\n================================================');
  console.log('  N.E.X.U.S. v1.0 — Iniciando...');
  console.log('================================================\n');

  if (!CONFIG.apiKey) console.warn('[AVISO] ANTHROPIC_API_KEY nao definida.');
  if (!nexusAI)       console.warn('[AVISO] IA desativada.');
  if (!say)           console.warn('[AVISO] Voz desativada (say nao instalado).');

  startHTTP();
  const broadcast = startWebSocket();

  exec('start http://localhost:' + CONFIG.httpPort + '/nexus_ui.html');

  setTimeout(function() { runCLI(broadcast); }, 500);
}

main().catch(function(e) { console.error('[FATAL] ' + e.message); });